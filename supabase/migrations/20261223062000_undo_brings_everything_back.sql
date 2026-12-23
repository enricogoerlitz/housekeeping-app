-- Spec 0225: "Rückgängig" brings back everything a deletion took along. Additive only
-- (30-database): no signature, table, policy or grant for members changes; released apps go on.
--
-- * Visits: the triggers of 20261203160000 did not know visit_ratings.comment (20261207120000).
-- * Trips: trips_keep_ratings and trips_restore_ratings do for trip_ratings what those do for
--   visit_ratings: the server keeps stars, comments and their persons when the trip goes, and puts
--   them back when the person who deleted it inserts it again within an hour. The device never
--   sends them, so nobody can write in another name.
-- * Recipes, restaurants, activities: the snapshot also takes their comments (item_comments) and the
--   Notizen of the Termine of their series (activity_series_notes); restore_* puts them back
--   (restore_item_extras), and the end times (ends_at) of a series and its exceptions, too.
-- Snapshots from before have none of the new keys and restore as they did.

-- ---------------------------------------------------------------------------------------------
-- Visits: the comment, read under a row lock (otherwise unchanged from 20261203160000)
-- ---------------------------------------------------------------------------------------------

create or replace function private.meal_plan_entries_keep_visit_ratings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ratings jsonb;
begin
  if tg_op = 'UPDATE' and new.kind = old.kind
     and private.plan_entry_target(new) is not distinct from private.plan_entry_target(old) then
    return new;
  end if;
  select jsonb_agg(jsonb_build_object(
           'member_id', r.member_id, 'stars', r.stars, 'comment', r.comment,
           'taken_over',
             exists (select 1 from public.recipe_ratings x
                     where x.household_id = old.household_id and x.from_entry_id = old.id
                       and x.member_id = r.member_id)
             or exists (select 1 from public.restaurant_ratings x
                        where x.household_id = old.household_id and x.from_entry_id = old.id
                          and x.member_id = r.member_id)
             or exists (select 1 from public.activity_ratings x
                        where x.household_id = old.household_id and x.from_entry_id = old.id
                          and x.member_id = r.member_id)))
  into v_ratings
  from (select v.* from public.visit_ratings v
        where v.household_id = old.household_id and v.entry_id = old.id
        -- Waits for a comment being changed or withdrawn right now, so its old text is not kept. The
        -- entry is locked already; the cascade of the delete takes the same locks in the same order.
        for update) r;

  -- Not while the household itself goes, and only for a person who can undo it.
  if v_ratings is not null and auth.uid() is not null
     and exists (select 1 from public.households h where h.id = old.household_id) then
    insert into private.deletions as d (household_id, kind, target_id, deleted_by, deleted_at, snapshot)
    values (old.household_id, 'visit', old.id, auth.uid(), now(),
            jsonb_build_object('entry_kind', old.kind, 'target', private.plan_entry_target(old), 'ratings', v_ratings))
    on conflict (household_id, kind, target_id) do update
      set deleted_by = excluded.deleted_by, deleted_at = excluded.deleted_at, snapshot = excluded.snapshot;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  if v_ratings is not null then
    update public.recipe_ratings r set from_entry_id = null
    where r.household_id = old.household_id and r.from_entry_id = old.id;
    update public.restaurant_ratings r set from_entry_id = null
    where r.household_id = old.household_id and r.from_entry_id = old.id;
    update public.activity_ratings r set from_entry_id = null
    where r.household_id = old.household_id and r.from_entry_id = old.id;
    delete from public.visit_ratings r where r.household_id = old.household_id and r.entry_id = old.id;
  end if;
  return new;
end
$$;

create or replace function private.meal_plan_entries_restore_visit_ratings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_snapshot jsonb;
  v_deleted_at timestamptz;
begin
  if private.plan_entry_target(new) is null then
    return null;
  end if;
  delete from private.deletions d
  where d.household_id = new.household_id and d.kind = 'visit' and d.target_id = new.id
    and d.deleted_by = auth.uid() and d.deleted_at > now() - interval '1 hour'
    and d.snapshot ->> 'entry_kind' = new.kind
    and (d.snapshot ->> 'target')::uuid = private.plan_entry_target(new)
  returning d.snapshot, d.deleted_at into v_snapshot, v_deleted_at;
  if not found then
    return null;
  end if;

  insert into public.visit_ratings (household_id, entry_id, member_id, stars, comment)
  select new.household_id, new.id, x.member_id, x.stars, x.comment
  from jsonb_to_recordset(v_snapshot -> 'ratings') x (member_id uuid, stars numeric, comment text)
  where exists (select 1 from public.household_members m
                where m.household_id = new.household_id and m.profile_id = x.member_id)
  on conflict do nothing;

  -- Tied again only if untouched since (letting go of the visit set updated_at to deleted_at), or put
  -- back by restore_recipe, restore_restaurant or restore_activity in this transaction (REQ-004).
  if new.kind = 'recipe' then
    update public.recipe_ratings r
    set from_entry_id = new.id
    from jsonb_to_recordset(v_snapshot -> 'ratings') x (member_id uuid, stars numeric, taken_over boolean)
    where r.household_id = new.household_id and r.recipe_id = new.recipe_id and r.member_id = x.member_id
      and x.taken_over and r.from_entry_id is null and r.stars = x.stars
      and (r.updated_at <= v_deleted_at or r.updated_at = now());
  elsif new.kind = 'restaurant' then
    update public.restaurant_ratings r
    set from_entry_id = new.id
    from jsonb_to_recordset(v_snapshot -> 'ratings') x (member_id uuid, stars numeric, taken_over boolean)
    where r.household_id = new.household_id and r.restaurant_id = new.restaurant_id and r.member_id = x.member_id
      and x.taken_over and r.from_entry_id is null and r.stars = x.stars
      and (r.updated_at <= v_deleted_at or r.updated_at = now());
  else
    update public.activity_ratings r
    set from_entry_id = new.id
    from jsonb_to_recordset(v_snapshot -> 'ratings') x (member_id uuid, stars numeric, taken_over boolean)
    where r.household_id = new.household_id and r.activity_id = new.activity_id and r.member_id = x.member_id
      and x.taken_over and r.from_entry_id is null and r.stars = x.stars
      and (r.updated_at <= v_deleted_at or r.updated_at = now());
  end if;
  return null;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- Trips
-- ---------------------------------------------------------------------------------------------

alter table private.deletions
  drop constraint deletions_kind_known,
  add constraint deletions_kind_known check (kind in ('recipe', 'restaurant', 'activity', 'chore', 'visit', 'trip'));

create function private.trips_keep_ratings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ratings jsonb;
begin
  -- An older snapshot never brings back what the trip no longer had.
  delete from private.deletions d
  where d.household_id = old.household_id and d.kind = 'trip' and d.target_id = old.id;
  select jsonb_agg(jsonb_build_object('member_id', r.member_id, 'stars', r.stars, 'comment', r.comment))
  into v_ratings
  from public.trip_ratings r
  where r.household_id = old.household_id and r.trip_id = old.id;

  -- Not while the household itself goes, and only for a person who can undo it: someone whose own
  -- trip goes because she leaves or deletes her account (trip_members_last_gone) cannot.
  if v_ratings is not null
     and exists (select 1 from public.households h where h.id = old.household_id)
     and exists (select 1 from public.household_members m
                 where m.household_id = old.household_id and m.profile_id = auth.uid()) then
    insert into private.deletions (household_id, kind, target_id, deleted_by, snapshot)
    values (old.household_id, 'trip', old.id, auth.uid(), jsonb_build_object('ratings', v_ratings));
  end if;
  return old;
end
$$;

create function private.trips_restore_ratings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_snapshot jsonb;
begin
  delete from private.deletions d
  where d.household_id = new.household_id and d.kind = 'trip' and d.target_id = new.id
    and d.deleted_by = auth.uid() and d.deleted_at > now() - interval '1 hour'
  returning d.snapshot into v_snapshot;
  if not found then
    return null;
  end if;
  insert into public.trip_ratings (household_id, trip_id, member_id, stars, comment)
  select new.household_id, new.id, x.member_id, x.stars, x.comment
  from jsonb_to_recordset(v_snapshot -> 'ratings') x (member_id uuid, stars numeric, comment text)
  where exists (select 1 from public.household_members m
                where m.household_id = new.household_id and m.profile_id = x.member_id);
  return null;
end
$$;

revoke all on function private.trips_keep_ratings() from public, anon, authenticated;
revoke all on function private.trips_restore_ratings() from public, anon, authenticated;

create trigger trips_keep_ratings before delete on public.trips
  for each row execute function private.trips_keep_ratings();
create trigger trips_restore_ratings after insert on public.trips
  for each row execute function private.trips_restore_ratings();

-- ---------------------------------------------------------------------------------------------
-- Recipes, restaurants, activities: comments and the Notizen of their series
-- ---------------------------------------------------------------------------------------------

-- delete_recipe, delete_restaurant and delete_activity write the snapshot before the rows go and
-- while they hold the lock of the object, so no comment is added in between; `for update` waits for
-- one being changed or deleted right now, so its withdrawn text is not kept.
create function private.deletions_keep_item_extras()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.snapshot := new.snapshot || jsonb_build_object(
    'comments', (
      select coalesce(jsonb_agg(to_jsonb(c)), '[]')
      from (select i.* from public.item_comments i
            where i.household_id = new.household_id
              and new.target_id = case new.kind when 'recipe' then i.recipe_id
                                                when 'restaurant' then i.restaurant_id else i.activity_id end
            for update) c),
    'series_notes', (
      select coalesce(jsonb_agg(to_jsonb(n)), '[]')
      from public.activity_series_notes n
      join public.activity_series s on s.household_id = n.household_id and s.id = n.series_id
      where s.household_id = new.household_id
        and new.target_id = case new.kind when 'recipe' then s.recipe_id
                                          when 'restaurant' then s.restaurant_id else s.activity_id end));
  return new;
end
$$;

create trigger deletions_keep_item_extras before insert on private.deletions
  for each row when (new.kind in ('recipe', 'restaurant', 'activity'))
  execute function private.deletions_keep_item_extras();

-- Called by restore_* after the object and its series are back.
create function private.restore_item_extras(p_household_id uuid, p_snapshot jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_comment_ids uuid[];
begin
  perform pg_catalog.set_config('housekeeping.keep_created_at', 'on', true);
  with restored as (
    insert into public.item_comments (id, household_id, recipe_id, restaurant_id, activity_id, text, created_at)
    select c.id, p_household_id, c.recipe_id, c.restaurant_id, c.activity_id, c.text, c.created_at
    from jsonb_populate_recordset(null::public.item_comments, coalesce(p_snapshot -> 'comments', '[]')) c
    on conflict (id) do nothing
    returning id
  )
  select array_agg(r.id) into v_comment_ids from restored r;
  perform pg_catalog.set_config('housekeeping.keep_created_at', 'off', true);

  -- The insert trigger wrote the caller as author. Only for the rows just inserted: a comment that
  -- took one of the ids meanwhile keeps its own author. Someone who left stays without a name.
  update public.item_comments i
  set author_id = (select m.profile_id from public.household_members m
                   where m.household_id = p_household_id and m.profile_id = c.author_id)
  from jsonb_populate_recordset(null::public.item_comments, coalesce(p_snapshot -> 'comments', '[]')) c
  where i.household_id = p_household_id and i.id = c.id and i.id = any (v_comment_ids);

  insert into public.activity_series_notes (id, household_id, series_id, on_date, notes)
  select n.id, p_household_id, n.series_id, n.on_date, n.notes
  from jsonb_populate_recordset(null::public.activity_series_notes, coalesce(p_snapshot -> 'series_notes', '[]')) n
  where exists (select 1 from public.activity_series s where s.household_id = p_household_id and s.id = n.series_id)
  on conflict do nothing;
end
$$;

revoke all on function private.deletions_keep_item_extras() from public, anon, authenticated;
revoke all on function private.restore_item_extras(uuid, jsonb) from public, anon, authenticated;

-- restore_recipe, restore_restaurant, restore_activity: new are ends_at (series and exceptions) and
-- restore_item_extras, otherwise unchanged (last in 20261130085359 and 20261211100801).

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

  -- Spec 0071, REQ-007: its series come back with their exceptions.
  insert into public.activity_series (id, household_id, recipe_id, rule, starts_on, ends_on, slot_id, starts_at,
                                      ends_at, note, eater_ids, guests, reminder_day_offset, reminder_at, reminder_text)
  select s.id, v_household_id, p_recipe_id, s.rule, s.starts_on, s.ends_on, s.slot_id, s.starts_at, s.ends_at, s.note,
         array(select u.id from unnest(s.eater_ids) with ordinality u (id, ord)
               where exists (select 1 from public.household_members m
                             where m.household_id = v_household_id and m.profile_id = u.id)
               order by u.ord),
         s.guests, s.reminder_day_offset, s.reminder_at, s.reminder_text
  from jsonb_populate_recordset(null::public.activity_series, coalesce(v_snapshot -> 'series', '[]')) s
  where exists (select 1 from public.households h, jsonb_array_elements(h.meal_slots) x
                where h.id = v_household_id and (x ->> 'id')::uuid = s.slot_id)
  on conflict (id) do nothing;

  insert into public.activity_series_exceptions (id, household_id, series_id, on_date, moved_to, slot_id, starts_at,
                                                 ends_at)
  select x.id, v_household_id, x.series_id, x.on_date, x.moved_to,
         case when exists (select 1 from public.households h, jsonb_array_elements(h.meal_slots) y
                           where h.id = v_household_id and (y ->> 'id')::uuid = x.slot_id) then x.slot_id end,
         x.starts_at, x.ends_at
  from jsonb_populate_recordset(null::public.activity_series_exceptions, coalesce(v_snapshot -> 'exceptions', '[]')) x
  where exists (select 1 from public.activity_series s where s.household_id = v_household_id and s.id = x.series_id)
  on conflict (id) do nothing;

  perform private.restore_item_extras(v_household_id, v_snapshot);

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

create or replace function private.restore_restaurant(p_restaurant_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deletion private.deletions := private.my_deletion('restaurant', p_restaurant_id);
  v_snapshot jsonb := v_deletion.snapshot;
  v_household_id uuid := v_deletion.household_id;
  v_existing_household_id uuid;
begin
  select r.household_id into v_existing_household_id from public.restaurants r where r.id = p_restaurant_id;
  if v_existing_household_id = v_household_id then
    return false;
  elsif v_existing_household_id is not null then
    raise exception 'restaurant_not_restorable' using errcode = 'P0002';
  end if;

  perform pg_catalog.set_config('housekeeping.keep_created_at', 'on', true);
  insert into public.restaurants (id, household_id, name, address, lat, lng, maps_url, cuisine, price_level, tags,
                                  notes, website_url, photo_path, created_at)
  select r.id, v_household_id, r.name, r.address, r.lat, r.lng, r.maps_url, r.cuisine, r.price_level, r.tags,
         r.notes, r.website_url, r.photo_path, r.created_at
  from jsonb_populate_record(null::public.restaurants, v_snapshot -> 'restaurant') r;
  perform pg_catalog.set_config('housekeeping.keep_created_at', 'off', true);

  insert into public.restaurant_ratings (household_id, restaurant_id, member_id, stars)
  select v_household_id, p_restaurant_id, x.member_id, x.stars
  from jsonb_to_recordset(v_snapshot -> 'ratings') x (member_id uuid, stars numeric)
  where exists (select 1 from public.household_members m
                where m.household_id = v_household_id and m.profile_id = x.member_id);

  insert into public.restaurant_favorites (household_id, restaurant_id, member_id)
  select v_household_id, p_restaurant_id, f.member_id::uuid
  from jsonb_array_elements_text(v_snapshot -> 'favorites') f (member_id)
  where exists (select 1 from public.household_members m
                where m.household_id = v_household_id and m.profile_id = f.member_id::uuid);

  -- Spec 0071, REQ-007: its series come back with their exceptions.
  insert into public.activity_series (id, household_id, restaurant_id, rule, starts_on, ends_on, slot_id, starts_at,
                                      ends_at, note, eater_ids, guests, reminder_day_offset, reminder_at, reminder_text)
  select s.id, v_household_id, p_restaurant_id, s.rule, s.starts_on, s.ends_on, s.slot_id, s.starts_at, s.ends_at, s.note,
         array(select u.id from unnest(s.eater_ids) with ordinality u (id, ord)
               where exists (select 1 from public.household_members m
                             where m.household_id = v_household_id and m.profile_id = u.id)
               order by u.ord),
         s.guests, s.reminder_day_offset, s.reminder_at, s.reminder_text
  from jsonb_populate_recordset(null::public.activity_series, coalesce(v_snapshot -> 'series', '[]')) s
  where exists (select 1 from public.households h, jsonb_array_elements(h.meal_slots) x
                where h.id = v_household_id and (x ->> 'id')::uuid = s.slot_id)
  on conflict (id) do nothing;

  insert into public.activity_series_exceptions (id, household_id, series_id, on_date, moved_to, slot_id, starts_at,
                                                 ends_at)
  select x.id, v_household_id, x.series_id, x.on_date, x.moved_to,
         case when exists (select 1 from public.households h, jsonb_array_elements(h.meal_slots) y
                           where h.id = v_household_id and (y ->> 'id')::uuid = x.slot_id) then x.slot_id end,
         x.starts_at, x.ends_at
  from jsonb_populate_recordset(null::public.activity_series_exceptions, coalesce(v_snapshot -> 'exceptions', '[]')) x
  where exists (select 1 from public.activity_series s where s.household_id = v_household_id and s.id = x.series_id)
  on conflict (id) do nothing;

  perform private.restore_item_extras(v_household_id, v_snapshot);

  perform private.restore_plan_entries(v_household_id, v_snapshot -> 'removed');
  perform private.restore_converted_entries(v_household_id, v_snapshot -> 'converted');

  delete from private.deletions d
  where d.household_id = v_household_id and d.kind = 'restaurant' and d.target_id = p_restaurant_id;
  return true;
end
$$;

create or replace function private.restore_activity(p_activity_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deletion private.deletions := private.my_deletion('activity', p_activity_id);
  v_snapshot jsonb := v_deletion.snapshot;
  v_household_id uuid := v_deletion.household_id;
  v_existing_household_id uuid;
  v_created_by uuid := (v_snapshot -> 'activity' ->> 'created_by')::uuid;
begin
  select a.household_id into v_existing_household_id from public.activities a where a.id = p_activity_id;
  if v_existing_household_id = v_household_id then
    return false;
  elsif v_existing_household_id is not null then
    raise exception 'activity_not_restorable' using errcode = 'P0002';
  end if;

  perform pg_catalog.set_config('housekeeping.keep_created_at', 'on', true);
  insert into public.activities (id, household_id, name, name_key, description, photo_path, place_name, address, lat,
                                 lng, maps_url, website_url, created_at, kind_id, icon, remembered, sport_keys)
  select a.id, v_household_id, a.name, a.name_key, a.description, a.photo_path, a.place_name, a.address, a.lat,
         a.lng, a.maps_url, a.website_url, a.created_at,
         case when exists (select 1 from public.activity_kinds k
                           where k.household_id = v_household_id and k.id = a.kind_id) then a.kind_id end,
         a.icon, coalesce(a.remembered, true),
         -- Spec 0130, AC-023: the Sportarten come back (a snapshot from before has none).
         coalesce(a.sport_keys, '{}')
  from jsonb_populate_record(null::public.activities, v_snapshot -> 'activity') a;
  perform pg_catalog.set_config('housekeeping.keep_created_at', 'off', true);
  update public.activities a
  set created_by = case when exists (select 1 from public.household_members m
                                     where m.household_id = v_household_id and m.profile_id = v_created_by)
                        then v_created_by end
  where a.household_id = v_household_id and a.id = p_activity_id;

  insert into public.activity_ratings (household_id, activity_id, member_id, stars)
  select v_household_id, p_activity_id, x.member_id, x.stars
  from jsonb_to_recordset(v_snapshot -> 'ratings') x (member_id uuid, stars numeric)
  where exists (select 1 from public.household_members m
                where m.household_id = v_household_id and m.profile_id = x.member_id);

  insert into public.activity_favorites (household_id, activity_id, member_id)
  select v_household_id, p_activity_id, f.member_id::uuid
  from jsonb_array_elements_text(v_snapshot -> 'favorites') f (member_id)
  where exists (select 1 from public.household_members m
                where m.household_id = v_household_id and m.profile_id = f.member_id::uuid);

  insert into public.activity_series (id, household_id, activity_id, rule, starts_on, ends_on, slot_id, starts_at,
                                      ends_at, note, eater_ids, guests, reminder_day_offset, reminder_at, reminder_text)
  select s.id, v_household_id, p_activity_id, s.rule, s.starts_on, s.ends_on, s.slot_id, s.starts_at, s.ends_at, s.note,
         array(select u.id from unnest(s.eater_ids) with ordinality u (id, ord)
               where exists (select 1 from public.household_members m
                             where m.household_id = v_household_id and m.profile_id = u.id)
               order by u.ord),
         s.guests, s.reminder_day_offset, s.reminder_at, s.reminder_text
  from jsonb_populate_recordset(null::public.activity_series, coalesce(v_snapshot -> 'series', '[]')) s
  where exists (select 1 from public.households h, jsonb_array_elements(h.meal_slots) x
                where h.id = v_household_id and (x ->> 'id')::uuid = s.slot_id)
  on conflict (id) do nothing;

  insert into public.activity_series_exceptions (id, household_id, series_id, on_date, moved_to, slot_id, starts_at,
                                                 ends_at)
  select x.id, v_household_id, x.series_id, x.on_date, x.moved_to,
         case when exists (select 1 from public.households h, jsonb_array_elements(h.meal_slots) y
                           where h.id = v_household_id and (y ->> 'id')::uuid = x.slot_id) then x.slot_id end,
         x.starts_at, x.ends_at
  from jsonb_populate_recordset(null::public.activity_series_exceptions, coalesce(v_snapshot -> 'exceptions', '[]')) x
  where exists (select 1 from public.activity_series s where s.household_id = v_household_id and s.id = x.series_id)
  on conflict (id) do nothing;

  perform private.restore_item_extras(v_household_id, v_snapshot);

  perform private.restore_plan_entries(v_household_id, v_snapshot -> 'removed');
  perform private.restore_converted_entries(v_household_id, v_snapshot -> 'converted');

  delete from private.deletions d
  where d.household_id = v_household_id and d.kind = 'activity' and d.target_id = p_activity_id;
  return true;
end
$$;
