-- Spec 0071, REQ-004 "Mehrere Fotos am Rezept": besides its cover (photo_path) a recipe keeps
-- further own photos in its gallery.
--
-- * recipes.photos: a list of object names <household_id>/recipes/<recipe id>/<uuid>.jpg in the
--   order they were added; at most 10, each once, never the cover, only for kind = 'recipe'
--   (recipes_photos_valid). Synced like every recipe column; restore_recipe brings it back.
-- * Written only through add_recipe_photo, remove_recipe_photo and set_recipe_cover (the app),
--   like the videos (spec 0046): security definer, each checks the caller's membership, touches
--   only the recipe of that household and changes the list in one statement, so two devices
--   adding at once lose nothing. No column grant, not in the allowlist of apply_changes.
-- * The nightly sweep keeps every photo a recipe or a restorable deletion names (and its preview,
--   spec 0071 decision 4).
-- Additive: released apps do not know the column and keep working.

create function private.recipe_photos_valid(p_photos jsonb, p_kind text, p_household_id uuid, p_recipe_id uuid,
                                            p_photo_path text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_photo jsonb;
  v_prefix text := p_household_id::text || '/recipes/' || p_recipe_id::text || '/';
begin
  if jsonb_typeof(p_photos) is distinct from 'array' or jsonb_array_length(p_photos) > 10 then
    return false;
  end if;
  if jsonb_array_length(p_photos) > 0 and p_kind is distinct from 'recipe' then
    return false;
  end if;
  for v_photo in select e.value from jsonb_array_elements(p_photos) e loop
    if jsonb_typeof(v_photo) is distinct from 'string'
       or left(v_photo #>> '{}', length(v_prefix)) is distinct from v_prefix
       or substr(v_photo #>> '{}', length(v_prefix) + 1)
          !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
       or (v_photo #>> '{}') is not distinct from p_photo_path then
      return false;
    end if;
  end loop;
  return (select count(distinct e.value) from jsonb_array_elements(p_photos) e) = jsonb_array_length(p_photos);
end
$$;
revoke all on function private.recipe_photos_valid(jsonb, text, uuid, uuid, text) from public, anon;
grant execute on function private.recipe_photos_valid(jsonb, text, uuid, uuid, text) to authenticated;

alter table public.recipes
  add column photos jsonb not null default '[]',
  add constraint recipes_photos_valid
    check (private.recipe_photos_valid(photos, kind, household_id, id, photo_path));

-- ---------------------------------------------------------------------------------------------
-- Writing the list
-- ---------------------------------------------------------------------------------------------

-- "Weiteres Foto": appends p_path; false when the recipe has it already (or as its cover) or the
-- caller cannot see the recipe. More than ten or a foreign name fail the check (23514).
create function private.add_recipe_photo(p_household_id uuid, p_recipe_id uuid, p_path text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_household_id is null
     or not exists (select 1 from private.my_household_ids() h (id) where h.id = p_household_id) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  update public.recipes r
  set photos = r.photos || jsonb_build_array(p_path)
  where r.household_id = p_household_id and r.id = p_recipe_id
    and not r.photos @> jsonb_build_array(p_path)
    and r.photo_path is distinct from p_path;
  return found;
end
$$;

-- "Entfernen": takes p_path out of the list; false when it was not there. The app deletes the file.
create function private.remove_recipe_photo(p_household_id uuid, p_recipe_id uuid, p_path text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_household_id is null
     or not exists (select 1 from private.my_household_ids() h (id) where h.id = p_household_id) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  update public.recipes r
  set photos = coalesce((
    select jsonb_agg(e.value order by e.n)
    from jsonb_array_elements(r.photos) with ordinality e (value, n)
    where e.value #>> '{}' is distinct from p_path), '[]')
  where r.household_id = p_household_id and r.id = p_recipe_id
    and r.photos @> jsonb_build_array(p_path);
  return found;
end
$$;

-- "Als Titelbild": the photo p_path of the list becomes the cover; the old cover takes its place in
-- the list (or it just leaves the list when there was none). False when p_path is not in the list.
create function private.set_recipe_cover(p_household_id uuid, p_recipe_id uuid, p_path text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_household_id is null
     or not exists (select 1 from private.my_household_ids() h (id) where h.id = p_household_id) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  update public.recipes r
  set photo_path = p_path,
      photos = coalesce((
        select jsonb_agg(case when e.value #>> '{}' = p_path then to_jsonb(r.photo_path) else e.value end order by e.n)
        from jsonb_array_elements(r.photos) with ordinality e (value, n)
        where e.value #>> '{}' is distinct from p_path or r.photo_path is not null), '[]')
  where r.household_id = p_household_id and r.id = p_recipe_id
    and r.photos @> jsonb_build_array(p_path);
  return found;
end
$$;

revoke all on function private.add_recipe_photo(uuid, uuid, text) from public, anon;
revoke all on function private.remove_recipe_photo(uuid, uuid, text) from public, anon;
revoke all on function private.set_recipe_cover(uuid, uuid, text) from public, anon;
grant execute on function private.add_recipe_photo(uuid, uuid, text) to authenticated;
grant execute on function private.remove_recipe_photo(uuid, uuid, text) to authenticated;
grant execute on function private.set_recipe_cover(uuid, uuid, text) to authenticated;

create function public.add_recipe_photo(p_household_id uuid, p_recipe_id uuid, p_path text)
returns boolean
language sql
set search_path = ''
as $$ select private.add_recipe_photo($1, $2, $3) $$;

create function public.remove_recipe_photo(p_household_id uuid, p_recipe_id uuid, p_path text)
returns boolean
language sql
set search_path = ''
as $$ select private.remove_recipe_photo($1, $2, $3) $$;

create function public.set_recipe_cover(p_household_id uuid, p_recipe_id uuid, p_path text)
returns boolean
language sql
set search_path = ''
as $$ select private.set_recipe_cover($1, $2, $3) $$;

revoke all on function public.add_recipe_photo(uuid, uuid, text) from public, anon;
revoke all on function public.remove_recipe_photo(uuid, uuid, text) from public, anon;
revoke all on function public.set_recipe_cover(uuid, uuid, text) from public, anon;
grant execute on function public.add_recipe_photo(uuid, uuid, text) to authenticated;
grant execute on function public.remove_recipe_photo(uuid, uuid, text) to authenticated;
grant execute on function public.set_recipe_cover(uuid, uuid, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- restore_recipe: the photos come back with the recipe. Unchanged from 20261126190624 except photos.
-- ---------------------------------------------------------------------------------------------

create or replace function private.restore_recipe(p_recipe_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deletion private.deletions := private.my_deletion('recipe', p_recipe_id);
  v_snapshot jsonb := v_deletion.snapshot;
  v_household_id uuid := v_deletion.household_id;
  v_existing_household_id uuid;
begin
  select r.household_id into v_existing_household_id from public.recipes r where r.id = p_recipe_id;
  if v_existing_household_id = v_household_id then
    return false;
  elsif v_existing_household_id is not null then
    raise exception 'recipe_not_restorable' using errcode = 'P0002';
  end if;

  perform pg_catalog.set_config('housekeeping.keep_created_at', 'on', true);
  insert into public.recipes (id, household_id, kind, title, photo, photo_path, description, servings, total_minutes,
                              course, cuisine, tags, variants, ingredients, steps, lead_time, notes, last_cooked_on,
                              cooked_count, links, videos, photos, created_at)
  select r.id, v_household_id, r.kind, r.title, r.photo, r.photo_path, r.description, r.servings, r.total_minutes,
         r.course, r.cuisine, r.tags, r.variants, r.ingredients, r.steps, r.lead_time, r.notes, r.last_cooked_on,
         r.cooked_count, r.links, coalesce(r.videos, '[]'), coalesce(r.photos, '[]'), r.created_at
  from jsonb_populate_record(null::public.recipes, v_snapshot -> 'recipe') r;
  perform pg_catalog.set_config('housekeeping.keep_created_at', 'off', true);

  insert into public.recipe_ratings (household_id, recipe_id, member_id, stars)
  select v_household_id, p_recipe_id, x.member_id, x.stars
  from jsonb_to_recordset(v_snapshot -> 'ratings') x (member_id uuid, stars numeric)
  where exists (select 1 from public.household_members m
                where m.household_id = v_household_id and m.profile_id = x.member_id);

  insert into public.recipe_favorites (household_id, recipe_id, member_id)
  select v_household_id, p_recipe_id, x.member_id
  from jsonb_array_elements_text(v_snapshot -> 'favorites') f (member_id_text)
  cross join lateral (select f.member_id_text::uuid as member_id) x
  where exists (select 1 from public.household_members m
                where m.household_id = v_household_id and m.profile_id = x.member_id);

  insert into public.collection_recipes (id, household_id, collection_id, recipe_id, servings, variant_id, sort)
  select c.id, v_household_id, c.collection_id, c.recipe_id, c.servings, c.variant_id, c.sort
  from jsonb_populate_recordset(null::public.collection_recipes, v_snapshot -> 'collection_recipes') c
  where exists (select 1 from public.recipes r
                where r.household_id = v_household_id
                  and r.id = case when c.collection_id = p_recipe_id then c.recipe_id else c.collection_id end)
  order by c.collection_id, c.sort, c.id
  on conflict (household_id, collection_id, recipe_id) do nothing;

  perform private.restore_plan_entries(v_household_id, v_snapshot -> 'removed');

  update public.meal_plan_entries e
  set kind = c.kind, recipe_id = c.recipe_id, text = c.text, variants = c.variants
  from jsonb_to_recordset(v_snapshot -> 'converted') c (id uuid, kind text, recipe_id uuid, text text, variants jsonb,
                                                        new_text text)
  where e.household_id = v_household_id and e.id = c.id
    and e.kind = 'text' and e.recipe_id is null and e.text = c.new_text;

  -- The ingredients taken off the list with the recipe come back (spec 0023, Decision 15).
  if jsonb_array_length(coalesce(v_snapshot -> 'list', '[]')) > 0 then
    perform private.restore_cleared_items(v_household_id, v_snapshot -> 'list');
  end if;

  delete from private.deletions d
  where d.household_id = v_household_id and d.kind = 'recipe' and d.target_id = p_recipe_id;
  return true;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- media_orphans: a photo of a recipe's list, or of a restorable deleted recipe's list, stays (and
-- its preview). Unchanged from 20261129095510 except the two photos conditions.
-- ---------------------------------------------------------------------------------------------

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
