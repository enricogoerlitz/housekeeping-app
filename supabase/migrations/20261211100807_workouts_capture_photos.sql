-- Spec 0135 "Sport: Mitschrift mit Erkennung und KI". Additive only (expand): one column, one
-- check, one RPC, new definitions of private.media_household_id and private.media_orphans.
-- Released app versions ignore all of it.
--
-- * workouts.capture_photos: the pictures of the Mitschrift that were read, each only as its small
--   version (480 px) <household_id>/workouts/<workout id>/<uuid>.jpg in household-media; at most
--   10, each once, all of this row's household and id (Entscheidung 12, 14).
-- * Written only through add_workout_capture_photos (no column grant), which appends to the list
--   under a row lock, so two devices adding at once lose nothing. save_workout and guard_workout
--   stay as they are: save_workout never names the column, so no document of any app version
--   clears the pictures (AC-038), and the photos are no part of "changed by" (Entscheidung 19 of
--   0132 counts the document only). The row moves updated_at (trigger) and reaches every device
--   with the next pull.
-- * private.media_household_id accepts the folder `workouts`, so the storage.objects policies hold
--   for these files unchanged (a member reads, uploads and deletes in her households only).
-- * private.media_orphans keeps every file a training names; a file no training names (the
--   training was deleted) goes with the nightly sweep after a day. Otherwise unchanged from
--   20261211031047 (spec 0134).

alter table public.workouts
  add column capture_photos jsonb not null default '[]'::jsonb;

-- AC-036: a list of at most 10 distinct paths of this training's folder.
create function private.workout_capture_photos_valid(p_household_id uuid, p_id uuid, p_photos jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    jsonb_typeof(p_photos) = 'array'
    and jsonb_array_length(p_photos) <= 10
    and not exists (
      select 1 from jsonb_array_elements(p_photos) e
      where jsonb_typeof(e.value) <> 'string'
         or (e.value #>> '{}') !~ ('^' || p_household_id::text || '/workouts/' || p_id::text
                                   || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'))
    and (select count(distinct e.value) from jsonb_array_elements(p_photos) e) = jsonb_array_length(p_photos),
    false)
$$;
-- Check constraints run as the writing role.
grant execute on function private.workout_capture_photos_valid(uuid, uuid, jsonb) to authenticated;

alter table public.workouts add constraint workouts_capture_photos_valid
  check (private.workout_capture_photos_valid(household_id, id, capture_photos));

-- ---------------------------------------------------------------------------------------------
-- add_workout_capture_photos
-- ---------------------------------------------------------------------------------------------

-- Appends the paths (each once) to the pictures of a training of p_household_id and returns the
-- whole list. Definer, because members have no update grant on the column; it checks the
-- membership itself and touches only this row and this column. A foreign or unknown training is
-- row_not_found (P0002), a former member's training workout_member_left (P0001, REQ-009 of 0111),
-- a path of another training or household or an 11th picture fails the check (23514).
create function private.add_workout_capture_photos(p_household_id uuid, p_workout_id uuid, p_paths text[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_photos jsonb;
  v_member_id uuid;
  v_path text;
begin
  if (select auth.uid()) is null
     or p_household_id is null
     or not exists (select 1 from private.my_household_ids() h (id) where h.id = p_household_id) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  if p_paths is null or cardinality(p_paths) = 0 or array_position(p_paths, null) is not null then
    raise exception 'invalid_paths' using errcode = '22023';
  end if;
  select w.capture_photos, w.member_id into v_photos, v_member_id
  from public.workouts w
  where w.household_id = p_household_id and w.id = p_workout_id
  for update;
  if v_photos is null then
    raise exception 'row_not_found' using errcode = 'P0002';
  end if;
  if v_member_id is null then
    raise exception 'workout_member_left' using errcode = 'P0001';
  end if;
  foreach v_path in array p_paths loop
    if not v_photos @> jsonb_build_array(v_path) then
      v_photos := v_photos || jsonb_build_array(v_path);
    end if;
  end loop;
  update public.workouts w
  set capture_photos = v_photos
  where w.household_id = p_household_id and w.id = p_workout_id;
  return v_photos;
end
$$;

revoke all on function private.add_workout_capture_photos(uuid, uuid, text[]) from public, anon;
grant execute on function private.add_workout_capture_photos(uuid, uuid, text[]) to authenticated;

create function public.add_workout_capture_photos(p_household_id uuid, p_workout_id uuid, p_paths text[])
returns jsonb
language sql
set search_path = ''
as $$ select private.add_workout_capture_photos($1, $2, $3) $$;

revoke all on function public.add_workout_capture_photos(uuid, uuid, text[]) from public, anon;
grant execute on function public.add_workout_capture_photos(uuid, uuid, text[]) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- household-media: the folder `workouts` (unchanged from 20261211031047 except the folder)
-- ---------------------------------------------------------------------------------------------

create or replace function private.media_household_id(p_name text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/(activities|recipes|restaurants|equipment|workouts)/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\.thumb)?\.jpg$'
      then split_part(p_name, '/', 1)::uuid
  end
$$;

-- media_orphans: a picture a training names stays. Otherwise unchanged from 20261211031047.
create or replace function private.media_orphans(p_now timestamptz)
returns setof text
language sql
stable
set search_path = ''
as $$
  select o.name
  from storage.objects o
  cross join lateral (select regexp_replace(o.name, '\.thumb\.jpg$', '.jpg') as photo) p
  where o.bucket_id = 'household-media'
    and private.media_household_id(o.name) is not null
    and o.created_at < p_now - interval '1 day'
    and not exists (select 1 from public.recipes r where r.photo_path = p.photo)
    and not exists (select 1 from public.activities a where a.photo_path = p.photo)
    and not exists (select 1 from public.restaurants r where r.photo_path = p.photo)
    and not exists (
      select 1 from public.equipment e
      where e.household_id = private.media_household_id(o.name)
        and (e.image_path = p.photo or e.source_photo_path = p.photo))
    and not exists (
      select 1 from public.workouts w
      where w.household_id = private.media_household_id(o.name)
        and w.capture_photos @> jsonb_build_array(p.photo))
    and not exists (
      select 1 from public.recipes r
      where r.household_id = private.media_household_id(o.name)
        and r.videos @> jsonb_build_array(jsonb_build_object('poster', p.photo)))
    and not exists (
      select 1 from public.recipes r
      where r.household_id = private.media_household_id(o.name)
        and r.photos @> jsonb_build_array(p.photo))
    and not exists (
      select 1 from private.deletions d
      where d.household_id = private.media_household_id(o.name)
        and (d.snapshot -> d.kind ->> 'photo_path' = p.photo
             or (d.kind = 'recipe'
                 and (d.snapshot -> 'recipe' -> 'videos' @> jsonb_build_array(jsonb_build_object('poster', p.photo))
                      or d.snapshot -> 'recipe' -> 'photos' @> jsonb_build_array(p.photo)))))
  order by o.created_at, o.name
  limit 500
$$;
revoke all on function private.media_orphans(timestamptz) from public, anon, authenticated;
