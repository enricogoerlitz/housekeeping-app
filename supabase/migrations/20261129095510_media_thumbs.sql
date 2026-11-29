-- Spec 0071, REQ-001, decision 4: next to a photo <uuid>.jpg lies its preview <uuid>.thumb.jpg in
-- the same folder of household-media (~480 px, for lists and cards). Additive: released apps keep
-- working, they only never ask for a preview.
--
-- * private.media_household_id also accepts <uuid>.thumb.jpg, so the policies of the photo hold for
--   its preview unchanged (a member reads, uploads, deletes; nobody else). Rows still name only the
--   photo (the photo_path checks are unchanged).
-- * private.media_orphans treats a preview as its photo: it goes exactly when its photo would go
--   (nobody names the photo, no snapshot can bring it back, older than one day).

create or replace function private.media_household_id(p_name text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/(activities|recipes|restaurants)/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\.thumb)?\.jpg$'
      then split_part(p_name, '/', 1)::uuid
  end
$$;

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
      select 1 from public.recipes r
      where r.household_id = private.media_household_id(o.name)
        and r.videos @> jsonb_build_array(jsonb_build_object('poster', p.photo)))
    and not exists (
      select 1 from private.deletions d
      where d.household_id = private.media_household_id(o.name)
        and (d.snapshot -> d.kind ->> 'photo_path' = p.photo
             or (d.kind = 'recipe'
                 and d.snapshot -> 'recipe' -> 'videos' @> jsonb_build_array(jsonb_build_object('poster', p.photo)))))
  order by o.created_at, o.name
  limit 500
$$;
revoke all on function private.media_orphans(timestamptz) from public, anon, authenticated;
