-- Spec 0171 (TF-21): deleting an activity or a restaurant turns its plan entries into free text.
-- A timed entry with an end time ("18:00–20:00") then broke meal_plan_entries_ends_at_only_timed
-- (ends_at without starts_at), so the deletion failed. The deletion now clears ends_at with
-- starts_at and keeps it in the snapshot; the restore brings both back.
-- Additive: only function bodies change. Snapshots written before this migration have no
-- ends_at and restore it as null, as before.

create or replace function private.delete_activity(p_activity_id uuid, p_today date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household_id uuid := private.my_activity_household_id(p_activity_id);
  v_activity public.activities;
  v_converted jsonb;
  v_removed jsonb;
begin
  perform private.check_today(p_today);

  select a.* into v_activity
  from public.activities a
  where a.household_id = v_household_id and a.id = p_activity_id
  for update;
  if not found then
    raise exception 'activity_not_found' using errcode = 'P0002';
  end if;
  perform 1 from public.meal_plan_entries e
  where e.household_id = v_household_id and e.activity_id = p_activity_id
  for update;

  delete from private.deletions d
  where d.household_id = v_household_id and d.deleted_at <= now() - interval '1 hour';

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', e.id, 'kind', e.kind, 'restaurant_id', e.restaurant_id, 'activity_id', e.activity_id,
           'text', e.text, 'note', e.note, 'starts_at', e.starts_at, 'ends_at', e.ends_at,
           'new_text', v_activity.name || coalesce(' (' || nullif(e.note, '') || ')', ''))
           order by e.id), '[]')
  into v_converted
  from public.meal_plan_entries e
  where e.household_id = v_household_id and e.activity_id = p_activity_id and e.date <= p_today;

  select coalesce(jsonb_agg(to_jsonb(e) order by e.id), '[]')
  into v_removed
  from public.meal_plan_entries e
  where e.household_id = v_household_id and e.activity_id = p_activity_id
    and (e.date is null or e.date > p_today);

  insert into private.deletions as d (household_id, kind, target_id, deleted_by, deleted_at, snapshot)
  values (v_household_id, 'activity', p_activity_id, auth.uid(), now(), jsonb_build_object(
    'activity', to_jsonb(v_activity),
    'ratings', (select coalesce(jsonb_agg(jsonb_build_object('member_id', r.member_id, 'stars', r.stars)), '[]')
                from public.activity_ratings r
                where r.household_id = v_household_id and r.activity_id = p_activity_id),
    'favorites', (select coalesce(jsonb_agg(f.member_id), '[]')
                  from public.activity_favorites f
                  where f.household_id = v_household_id and f.activity_id = p_activity_id),
    'series', (select coalesce(jsonb_agg(to_jsonb(s) order by s.id), '[]')
               from public.activity_series s
               where s.household_id = v_household_id and s.activity_id = p_activity_id),
    'exceptions', (select coalesce(jsonb_agg(to_jsonb(x) order by x.id), '[]')
                   from public.activity_series_exceptions x
                   join public.activity_series s on s.household_id = x.household_id and s.id = x.series_id
                   where s.household_id = v_household_id and s.activity_id = p_activity_id),
    'converted', v_converted,
    'removed', v_removed))
  on conflict (household_id, kind, target_id) do update
    set deleted_by = excluded.deleted_by, deleted_at = excluded.deleted_at, snapshot = excluded.snapshot;

  update public.meal_plan_entries e
  set kind = 'text', activity_id = null, starts_at = null, ends_at = null, note = null, text = c.new_text
  from jsonb_to_recordset(v_converted) c (id uuid, new_text text)
  where e.household_id = v_household_id and e.id = c.id;

  delete from public.meal_plan_entries e
  where e.household_id = v_household_id
    and e.id in (select (x ->> 'id')::uuid from jsonb_array_elements(v_removed) x);

  delete from public.activities a where a.household_id = v_household_id and a.id = p_activity_id;

  return jsonb_build_object('converted', jsonb_array_length(v_converted), 'removed', jsonb_array_length(v_removed));
end
$$;

create or replace function private.delete_restaurant(p_restaurant_id uuid, p_today date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household_id uuid := private.my_restaurant_household_id(p_restaurant_id);
  v_restaurant public.restaurants;
  v_converted jsonb;
  v_removed jsonb;
begin
  perform private.check_today(p_today);

  select r.* into v_restaurant
  from public.restaurants r
  where r.household_id = v_household_id and r.id = p_restaurant_id
  for update;
  if not found then
    raise exception 'restaurant_not_found' using errcode = 'P0002';
  end if;
  perform 1 from public.meal_plan_entries e
  where e.household_id = v_household_id and e.restaurant_id = p_restaurant_id
  for update;

  delete from private.deletions d
  where d.household_id = v_household_id and d.deleted_at <= now() - interval '1 hour';

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', e.id, 'kind', e.kind, 'restaurant_id', e.restaurant_id, 'activity_id', e.activity_id,
           'text', e.text, 'note', e.note, 'starts_at', e.starts_at, 'ends_at', e.ends_at,
           'new_text', v_restaurant.name || coalesce(' (' || nullif(e.note, '') || ')', ''))
           order by e.id), '[]')
  into v_converted
  from public.meal_plan_entries e
  where e.household_id = v_household_id and e.restaurant_id = p_restaurant_id and e.date <= p_today;

  select coalesce(jsonb_agg(to_jsonb(e) order by e.id), '[]')
  into v_removed
  from public.meal_plan_entries e
  where e.household_id = v_household_id and e.restaurant_id = p_restaurant_id
    and (e.date is null or e.date > p_today);

  insert into private.deletions as d (household_id, kind, target_id, deleted_by, deleted_at, snapshot)
  values (v_household_id, 'restaurant', p_restaurant_id, auth.uid(), now(), jsonb_build_object(
    'restaurant', to_jsonb(v_restaurant),
    'ratings', (select coalesce(jsonb_agg(jsonb_build_object('member_id', r.member_id, 'stars', r.stars)), '[]')
                from public.restaurant_ratings r
                where r.household_id = v_household_id and r.restaurant_id = p_restaurant_id),
    'favorites', (select coalesce(jsonb_agg(f.member_id), '[]')
                  from public.restaurant_favorites f
                  where f.household_id = v_household_id and f.restaurant_id = p_restaurant_id),
    'converted', v_converted,
    'removed', v_removed,
    'series', (select coalesce(jsonb_agg(to_jsonb(s) order by s.id), '[]')
               from public.activity_series s
               where s.household_id = v_household_id and s.restaurant_id = p_restaurant_id),
    'exceptions', (select coalesce(jsonb_agg(to_jsonb(x) order by x.id), '[]')
                   from public.activity_series_exceptions x
                   join public.activity_series s on s.household_id = x.household_id and s.id = x.series_id
                   where s.household_id = v_household_id and s.restaurant_id = p_restaurant_id)))
  on conflict (household_id, kind, target_id) do update
    set deleted_by = excluded.deleted_by, deleted_at = excluded.deleted_at, snapshot = excluded.snapshot;

  update public.meal_plan_entries e
  set kind = 'text', restaurant_id = null, starts_at = null, ends_at = null, note = null, text = c.new_text
  from jsonb_to_recordset(v_converted) c (id uuid, new_text text)
  where e.household_id = v_household_id and e.id = c.id;

  delete from public.meal_plan_entries e
  where e.household_id = v_household_id
    and e.id in (select (x ->> 'id')::uuid from jsonb_array_elements(v_removed) x);

  delete from public.restaurants r where r.household_id = v_household_id and r.id = p_restaurant_id;

  return jsonb_build_object('converted', jsonb_array_length(v_converted), 'removed', jsonb_array_length(v_removed));
end
$$;

create or replace function private.restore_converted_entries(p_household_id uuid, p_converted jsonb)
returns void
language sql
set search_path = ''
as $$
  update public.meal_plan_entries e
  set kind = c.kind, restaurant_id = c.restaurant_id, activity_id = c.activity_id, text = c.text, note = c.note,
      starts_at = c.starts_at, ends_at = c.ends_at
  from jsonb_populate_recordset(null::public.meal_plan_entries, p_converted) c,
       jsonb_to_recordset(p_converted) n (id uuid, new_text text)
  where n.id = c.id and e.household_id = p_household_id and e.id = c.id
    and e.kind = 'text' and e.recipe_id is null and e.restaurant_id is null and e.activity_id is null
    and e.text = n.new_text and e.note is null;
$$;
