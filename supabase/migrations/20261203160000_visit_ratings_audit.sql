-- Spec 0079, findings of the security audit of PR 238 on 20261203150000 (functions only, no table and
-- no row changes; neither migration is released, so the signatures change without an overload).
--
-- * set_visit_rating and rate_occurrence take the target (kind and id) the device showed; another one
--   is refused with visit_changed, so stars never land on a recipe or place nobody rated.
-- * Locks: the target, then the entry, as the delete_* functions do (no deadlock), and the entry
--   `for no key update`, so two devices of one person rate one after the other.
-- * Rating or taking back forgets stars kept for "Rückgängig" of this entry.
-- * "Rückgängig" ties a rating at the entry to the visit only if it was not touched meanwhile.
-- * The triggers compare the kind together with the target.

drop function public.rate_occurrence(uuid, jsonb, uuid, numeric);
drop function public.set_visit_rating(uuid, numeric);
drop function private.set_visit_rating(uuid, numeric);

create function private.set_visit_rating(p_entry_id uuid, p_stars numeric, p_kind text, p_target_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household_id uuid;
  v_entry public.meal_plan_entries;
  v_today date;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  select e.household_id into v_household_id
  from public.meal_plan_entries e
  join public.household_members m on m.household_id = e.household_id and m.profile_id = auth.uid()
  where e.id = p_entry_id;
  if not found then
    raise exception 'entry_not_found' using errcode = 'P0002';
  end if;

  -- The target before the entry, in the order delete_recipe, delete_restaurant and delete_activity
  -- lock, or the two could wait for each other.
  if p_kind = 'recipe' then
    perform 1 from public.recipes t where t.household_id = v_household_id and t.id = p_target_id for key share;
  elsif p_kind = 'restaurant' then
    perform 1 from public.restaurants t where t.household_id = v_household_id and t.id = p_target_id for key share;
  elsif p_kind = 'activity' then
    perform 1 from public.activities t where t.household_id = v_household_id and t.id = p_target_id for key share;
  end if;
  -- One rating of an entry after the other, also from two devices of one person.
  select e.* into v_entry
  from public.meal_plan_entries e
  where e.household_id = v_household_id and e.id = p_entry_id
  for no key update of e;
  if not found then
    raise exception 'entry_not_found' using errcode = 'P0002';
  end if;
  -- The device showed another recipe, restaurant or activity than the entry stands for now.
  if v_entry.kind is distinct from p_kind
     or private.plan_entry_target(v_entry) is distinct from p_target_id then
    raise exception 'visit_changed' using errcode = 'P0001';
  end if;

  -- The entry is in use again: stars kept from before must not come back later.
  delete from private.deletions d
  where d.household_id = v_household_id and d.kind = 'visit' and d.target_id = v_entry.id;

  if p_stars is null then
    delete from public.visit_ratings r
    where r.household_id = v_entry.household_id and r.entry_id = v_entry.id and r.member_id = auth.uid();
    delete from public.recipe_ratings r
    where r.household_id = v_entry.household_id and r.from_entry_id = v_entry.id and r.member_id = auth.uid();
    delete from public.restaurant_ratings r
    where r.household_id = v_entry.household_id and r.from_entry_id = v_entry.id and r.member_id = auth.uid();
    delete from public.activity_ratings r
    where r.household_id = v_entry.household_id and r.from_entry_id = v_entry.id and r.member_id = auth.uid();
    return;
  end if;
  if not (p_stars between 0.5 and 5 and p_stars * 2 = trunc(p_stars * 2)) then
    -- Checked before the value meets numeric(2,1), which would round 4.25 to 4.3 silently.
    raise exception 'invalid_stars' using errcode = '22023';
  end if;

  select (now() at time zone h.timezone)::date into v_today
  from public.households h where h.id = v_entry.household_id;
  if v_entry.kind not in ('recipe', 'restaurant', 'activity') or v_entry.not_done
     or v_entry.date is null or v_entry.date > v_today then
    raise exception 'visit_not_ratable' using errcode = '22023';
  end if;
  if cardinality(v_entry.eater_ids) > 0 and not auth.uid() = any (v_entry.eater_ids) then
    raise exception 'not_there' using errcode = '42501';
  end if;

  insert into public.visit_ratings (household_id, entry_id, member_id, stars)
  values (v_entry.household_id, v_entry.id, auth.uid(), p_stars)
  on conflict (household_id, entry_id, member_id) do update set stars = excluded.stars;

  -- The first rating is also the one at the entry and follows this visit; one set by hand or taken
  -- over from another visit stays (REQ-002).
  if v_entry.kind = 'recipe' then
    insert into public.recipe_ratings as r (household_id, recipe_id, member_id, stars, from_entry_id)
    values (v_entry.household_id, v_entry.recipe_id, auth.uid(), p_stars, v_entry.id)
    on conflict (household_id, recipe_id, member_id) do update
      set stars = excluded.stars
      where r.from_entry_id = excluded.from_entry_id;
  elsif v_entry.kind = 'restaurant' then
    insert into public.restaurant_ratings as r (household_id, restaurant_id, member_id, stars, from_entry_id)
    values (v_entry.household_id, v_entry.restaurant_id, auth.uid(), p_stars, v_entry.id)
    on conflict (household_id, restaurant_id, member_id) do update
      set stars = excluded.stars
      where r.from_entry_id = excluded.from_entry_id;
  else
    insert into public.activity_ratings as r (household_id, activity_id, member_id, stars, from_entry_id)
    values (v_entry.household_id, v_entry.activity_id, auth.uid(), p_stars, v_entry.id)
    on conflict (household_id, activity_id, member_id) do update
      set stars = excluded.stars
      where r.from_entry_id = excluded.from_entry_id;
  end if;
end
$$;

create function public.set_visit_rating(entry_id uuid, stars numeric, kind text, target_id uuid)
returns void
language sql
set search_path = ''
as $$ select private.set_visit_rating($1, $2, $3, $4) $$;

-- The ops of "Übernehmen" (new entry, exception of the series), checked by apply_changes under the
-- caller's RLS, then the stars; both or nothing.
create function public.rate_occurrence(
  p_household_id uuid, p_ops jsonb, p_entry_id uuid, p_stars numeric, p_kind text, p_target_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform public.apply_changes(p_household_id, p_ops);
  perform private.set_visit_rating(p_entry_id, p_stars, p_kind, p_target_id);
end
$$;

revoke all on function private.set_visit_rating(uuid, numeric, text, uuid) from public, anon;
revoke all on function public.set_visit_rating(uuid, numeric, text, uuid) from public, anon;
revoke all on function public.rate_occurrence(uuid, jsonb, uuid, numeric, text, uuid) from public, anon;
grant execute on function private.set_visit_rating(uuid, numeric, text, uuid) to authenticated;
grant execute on function public.set_visit_rating(uuid, numeric, text, uuid) to authenticated;
grant execute on function public.rate_occurrence(uuid, jsonb, uuid, numeric, text, uuid) to authenticated;

-- Before an entry goes or stops standing for its target (20261203150000); new: the kind counts too.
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
           'member_id', r.member_id, 'stars', r.stars,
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
  from public.visit_ratings r
  where r.household_id = old.household_id and r.entry_id = old.id;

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

-- The same entry with the same target is back (20261203150000); new: the kind counts too, and a rating
-- changed meanwhile is never tied to the visit.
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

  insert into public.visit_ratings (household_id, entry_id, member_id, stars)
  select new.household_id, new.id, x.member_id, x.stars
  from jsonb_to_recordset(v_snapshot -> 'ratings') x (member_id uuid, stars numeric)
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
