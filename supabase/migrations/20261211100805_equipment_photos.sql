-- Spec 0134 "Sport: Gerät per Foto, KI-Gerätebild und Geräte-Galerie". Additive only (expand): two
-- new columns, one new RPC, new definitions of private.media_household_id and private.media_orphans.
-- Released app versions ignore all of it.
--
-- * equipment.image_path (Gerätebild, made by the AI from the own photo) and
--   equipment.source_photo_path (Ausgangsfoto, kept as the source): object names in household-media
--   <household_id>/equipment/<equipment id>/<uuid>.jpg, checked against the row's own household and
--   id like activities.photo_path. One Bild per device (Entscheidung 3).
-- * Written only through set_equipment_photos (Entscheidung 5): no column grants, so neither
--   PostgREST nor apply_changes reaches them (the allowlist of apply_changes stays unchanged). One
--   call sets both and answers the previous paths, so the app deletes exactly the replaced files.
--   The row moves updated_at (trigger) and reaches every device with the next pull.
-- * private.media_household_id accepts the folder `equipment`, so the storage.objects policies
--   hold for device files unchanged (a member reads, uploads and deletes in her households only).
-- * private.media_orphans keeps every file a device names; a replaced file or the files of a
--   deleted device go with the nightly sweep after a day (Entscheidung 8).

alter table public.equipment
  add column image_path text,
  add column source_photo_path text,
  add constraint equipment_image_path_valid check (
    image_path ~ ('^' || household_id::text || '/equipment/' || id::text
                  || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$')),
  add constraint equipment_source_photo_path_valid check (
    source_photo_path ~ ('^' || household_id::text || '/equipment/' || id::text
                         || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'));

-- ---------------------------------------------------------------------------------------------
-- set_equipment_photos
-- ---------------------------------------------------------------------------------------------

-- Sets Gerätebild and Ausgangsfoto of a device of p_household_id as given (null clears) and
-- returns the previous { image_path, source_photo_path }. Definer, because members have no update
-- grant on the two columns; it checks the membership itself and touches only this row and these
-- columns. A foreign or unknown device is row_not_found (P0002); a path of another household or
-- device fails the checks (23514).
create function private.set_equipment_photos(p_household_id uuid, p_equipment_id uuid, p_image_path text,
                                             p_source_photo_path text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before jsonb;
begin
  if p_household_id is null
     or not exists (select 1 from private.my_household_ids() h (id) where h.id = p_household_id) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  select jsonb_build_object('image_path', e.image_path, 'source_photo_path', e.source_photo_path)
  into v_before
  from public.equipment e
  where e.household_id = p_household_id and e.id = p_equipment_id
  for update;
  if v_before is null then
    raise exception 'row_not_found' using errcode = 'P0002';
  end if;
  update public.equipment e
  set image_path = p_image_path, source_photo_path = p_source_photo_path
  where e.household_id = p_household_id and e.id = p_equipment_id;
  return v_before;
end
$$;

revoke all on function private.set_equipment_photos(uuid, uuid, text, text) from public, anon;
grant execute on function private.set_equipment_photos(uuid, uuid, text, text) to authenticated;

create function public.set_equipment_photos(p_household_id uuid, p_equipment_id uuid, p_image_path text,
                                            p_source_photo_path text)
returns jsonb
language sql
set search_path = ''
as $$ select private.set_equipment_photos($1, $2, $3, $4) $$;

revoke all on function public.set_equipment_photos(uuid, uuid, text, text) from public, anon;
grant execute on function public.set_equipment_photos(uuid, uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- household-media: the folder `equipment` (unchanged from 20261129095510 except the folder)
-- ---------------------------------------------------------------------------------------------

create or replace function private.media_household_id(p_name text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/(activities|recipes|restaurants|equipment)/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\.thumb)?\.jpg$'
      then split_part(p_name, '/', 1)::uuid
  end
$$;

-- media_orphans: a file a device names (Bild or Ausgangsfoto) stays, with its preview. Otherwise
-- unchanged from 20261129120015.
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
