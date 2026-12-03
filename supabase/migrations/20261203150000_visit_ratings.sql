-- Spec 0079 "Jeden Besuch bewerten" (critical path: new synced table, RLS, sync, deletion).
-- Additive only: no existing rating is changed or removed.
--
-- * visit_ratings: stars of one member for one plan entry ("Besuchsbewertung"), read by the
--   household, written only through set_visit_rating for auth.uid().
-- * <kind>_ratings.from_entry_id: the visit a rating at the recipe, restaurant or activity was taken
--   over from (REQ-002), so the average counts it once (REQ-003); null = set by hand, as every
--   rating so far. set_<kind>_rating (also called by older app versions) clears it.
-- * A plan entry that is deleted, or turned into free text because its target is deleted, loses its
--   ratings; private.deletions keeps them for an hour, and the same entry with the same target
--   coming back ("Rückgängig" of the same person, every way) gets them back (REQ-006). A rating
--   taken over from it stays as one set by hand.
-- * rate_occurrence: a Termin of a series becomes a plan entry and is rated in one transaction
--   (Entscheidung 5).
-- * sync_pull: the new table (otherwise unchanged from 20261130113137).

-- ---------------------------------------------------------------------------------------------
-- visit_ratings
-- ---------------------------------------------------------------------------------------------

-- Keyed like the other rating tables. `id` is the key its tombstones and the devices use
-- ("entry:member"): app versions up to 2026.11.7 do not know the table, and their sync refuses a row
-- of an unknown table without an id.
create table public.visit_ratings (
  id text not null generated always as (entry_id::text || ':' || member_id::text) stored,
  household_id uuid not null references public.households (id) on delete cascade,
  entry_id uuid not null,
  member_id uuid not null,
  stars numeric(2,1) not null
    constraint visit_ratings_stars_valid check (stars between 0.5 and 5 and stars * 2 = trunc(stars * 2)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (household_id, entry_id, member_id),
  constraint visit_ratings_household_id_id_key unique (household_id, id),
  constraint visit_ratings_entry_fkey foreign key (household_id, entry_id)
    references public.meal_plan_entries (household_id, id) on delete cascade,
  constraint visit_ratings_member_fkey foreign key (household_id, member_id)
    references public.household_members (household_id, profile_id) on delete cascade
);

create index visit_ratings_household_id_updated_at_idx on public.visit_ratings (household_id, updated_at);
create index visit_ratings_household_id_member_id_idx on public.visit_ratings (household_id, member_id);

-- Like the other rating tables: reading for members, no write grants and no write policies.
alter table public.visit_ratings enable row level security;
grant select on public.visit_ratings to authenticated;
create policy visit_ratings_select on public.visit_ratings for select to authenticated
  using (household_id in (select private.my_household_ids()));
select private.attach_sync_triggers('public.visit_ratings', array['entry_id', 'member_id']);

-- ---------------------------------------------------------------------------------------------
-- The rating at the recipe, restaurant or activity: where it was taken over from
-- ---------------------------------------------------------------------------------------------

alter table public.recipe_ratings add column from_entry_id uuid;
alter table public.recipe_ratings add constraint recipe_ratings_from_entry_fkey
  foreign key (household_id, from_entry_id) references public.meal_plan_entries (household_id, id)
  on delete set null (from_entry_id);
create index recipe_ratings_household_id_from_entry_id_idx on public.recipe_ratings (household_id, from_entry_id);

alter table public.restaurant_ratings add column from_entry_id uuid;
alter table public.restaurant_ratings add constraint restaurant_ratings_from_entry_fkey
  foreign key (household_id, from_entry_id) references public.meal_plan_entries (household_id, id)
  on delete set null (from_entry_id);
create index restaurant_ratings_household_id_from_entry_id_idx on public.restaurant_ratings (household_id, from_entry_id);

alter table public.activity_ratings add column from_entry_id uuid;
alter table public.activity_ratings add constraint activity_ratings_from_entry_fkey
  foreign key (household_id, from_entry_id) references public.meal_plan_entries (household_id, id)
  on delete set null (from_entry_id);
create index activity_ratings_household_id_from_entry_id_idx on public.activity_ratings (household_id, from_entry_id);

-- A rating set by hand stands for itself from then on (REQ-004); otherwise unchanged.

create or replace function private.set_recipe_rating(p_recipe_id uuid, p_stars numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household_id uuid := private.my_recipe_household_id(p_recipe_id);
begin
  if p_stars is null then
    delete from public.recipe_ratings r
    where r.household_id = v_household_id and r.recipe_id = p_recipe_id and r.member_id = auth.uid();
  elsif not (p_stars between 0.5 and 5 and p_stars * 2 = trunc(p_stars * 2)) then
    -- Checked before the value meets numeric(2,1), which would round 4.25 to 4.3 silently.
    raise exception 'invalid_stars' using errcode = '22023';
  else
    insert into public.recipe_ratings as r (household_id, recipe_id, member_id, stars)
    values (v_household_id, p_recipe_id, auth.uid(), p_stars)
    on conflict (household_id, recipe_id, member_id) do update
      set stars = excluded.stars, from_entry_id = null;
  end if;
end
$$;

create or replace function private.set_restaurant_rating(p_restaurant_id uuid, p_stars numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household_id uuid := private.my_restaurant_household_id(p_restaurant_id);
begin
  if p_stars is null then
    delete from public.restaurant_ratings r
    where r.household_id = v_household_id and r.restaurant_id = p_restaurant_id and r.member_id = auth.uid();
  elsif not (p_stars between 0.5 and 5 and p_stars * 2 = trunc(p_stars * 2)) then
    -- Checked before the value meets numeric(2,1), which would round 4.25 to 4.3 silently.
    raise exception 'invalid_stars' using errcode = '22023';
  else
    insert into public.restaurant_ratings as r (household_id, restaurant_id, member_id, stars)
    values (v_household_id, p_restaurant_id, auth.uid(), p_stars)
    on conflict (household_id, restaurant_id, member_id) do update
      set stars = excluded.stars, from_entry_id = null;
  end if;
end
$$;

create or replace function private.set_activity_rating(p_activity_id uuid, p_stars numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household_id uuid := private.my_activity_household_id(p_activity_id);
begin
  if p_stars is null then
    delete from public.activity_ratings r
    where r.household_id = v_household_id and r.activity_id = p_activity_id and r.member_id = auth.uid();
  elsif not (p_stars between 0.5 and 5 and p_stars * 2 = trunc(p_stars * 2)) then
    -- Checked before the value meets numeric(2,1), which would round 4.25 to 4.3 silently.
    raise exception 'invalid_stars' using errcode = '22023';
  else
    insert into public.activity_ratings as r (household_id, activity_id, member_id, stars)
    values (v_household_id, p_activity_id, auth.uid(), p_stars)
    on conflict (household_id, activity_id, member_id) do update
      set stars = excluded.stars, from_entry_id = null;
  end if;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- set_visit_rating, rate_occurrence
-- ---------------------------------------------------------------------------------------------

-- Rates one visit for the caller; null takes her stars back (REQ-001, REQ-002, REQ-005). Taking back
-- is always possible; rating needs a visit up to today (the household's day) that was not "Nicht
-- gemacht" and where she was there (empty eater_ids = everyone). The entry is locked, so a deletion
-- or a change of the eaters at the same time comes before or after.
create function private.set_visit_rating(p_entry_id uuid, p_stars numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry public.meal_plan_entries;
  v_today date;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  select e.* into v_entry
  from public.meal_plan_entries e
  join public.household_members m on m.household_id = e.household_id and m.profile_id = auth.uid()
  where e.id = p_entry_id
  for share of e;
  if not found then
    raise exception 'entry_not_found' using errcode = 'P0002';
  end if;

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

create function public.set_visit_rating(entry_id uuid, stars numeric)
returns void
language sql
set search_path = ''
as $$ select private.set_visit_rating($1, $2) $$;

-- The ops of "Übernehmen" (new entry, exception of the series), checked by apply_changes under the
-- caller's RLS, then the stars; both or nothing.
create function public.rate_occurrence(p_household_id uuid, p_ops jsonb, p_entry_id uuid, p_stars numeric)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform public.apply_changes(p_household_id, p_ops);
  perform private.set_visit_rating(p_entry_id, p_stars);
end
$$;

revoke all on function private.set_visit_rating(uuid, numeric) from public, anon;
revoke all on function public.set_visit_rating(uuid, numeric) from public, anon;
revoke all on function public.rate_occurrence(uuid, jsonb, uuid, numeric) from public, anon;
grant execute on function private.set_visit_rating(uuid, numeric) to authenticated;
grant execute on function public.set_visit_rating(uuid, numeric) to authenticated;
grant execute on function public.rate_occurrence(uuid, jsonb, uuid, numeric) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Deletion and "Rückgängig" (REQ-006)
-- ---------------------------------------------------------------------------------------------

alter table private.deletions drop constraint deletions_kind_known;
alter table private.deletions add constraint deletions_kind_known
  check (kind in ('recipe', 'restaurant', 'activity', 'chore', 'visit'));

create function private.plan_entry_target(p_entry public.meal_plan_entries)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case p_entry.kind when 'recipe' then p_entry.recipe_id
                           when 'restaurant' then p_entry.restaurant_id
                           when 'activity' then p_entry.activity_id end
$$;

-- Before an entry goes or stops standing for its target: its ratings into private.deletions (kind
-- 'visit'). A delete cascades to them; an update removes them here and lets go of the ratings taken
-- over from it, as the foreign key does on delete.
create function private.meal_plan_entries_keep_visit_ratings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ratings jsonb;
begin
  if tg_op = 'UPDATE' and private.plan_entry_target(new) is not distinct from private.plan_entry_target(old) then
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
            jsonb_build_object('target', private.plan_entry_target(old), 'ratings', v_ratings))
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

-- The same entry with the same target is back, put there by the person who removed it, within an
-- hour: the ratings of today's members come back, and the ones taken over from it are tied to it
-- again unless they changed meanwhile.
create function private.meal_plan_entries_restore_visit_ratings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_snapshot jsonb;
begin
  if private.plan_entry_target(new) is null then
    return null;
  end if;
  delete from private.deletions d
  where d.household_id = new.household_id and d.kind = 'visit' and d.target_id = new.id
    and d.deleted_by = auth.uid() and d.deleted_at > now() - interval '1 hour'
    and (d.snapshot ->> 'target')::uuid = private.plan_entry_target(new)
  returning d.snapshot into v_snapshot;
  if not found then
    return null;
  end if;

  insert into public.visit_ratings (household_id, entry_id, member_id, stars)
  select new.household_id, new.id, x.member_id, x.stars
  from jsonb_to_recordset(v_snapshot -> 'ratings') x (member_id uuid, stars numeric)
  where exists (select 1 from public.household_members m
                where m.household_id = new.household_id and m.profile_id = x.member_id)
  on conflict do nothing;

  if new.kind = 'recipe' then
    update public.recipe_ratings r
    set from_entry_id = new.id
    from jsonb_to_recordset(v_snapshot -> 'ratings') x (member_id uuid, stars numeric, taken_over boolean)
    where r.household_id = new.household_id and r.recipe_id = new.recipe_id and r.member_id = x.member_id
      and x.taken_over and r.from_entry_id is null and r.stars = x.stars;
  elsif new.kind = 'restaurant' then
    update public.restaurant_ratings r
    set from_entry_id = new.id
    from jsonb_to_recordset(v_snapshot -> 'ratings') x (member_id uuid, stars numeric, taken_over boolean)
    where r.household_id = new.household_id and r.restaurant_id = new.restaurant_id and r.member_id = x.member_id
      and x.taken_over and r.from_entry_id is null and r.stars = x.stars;
  else
    update public.activity_ratings r
    set from_entry_id = new.id
    from jsonb_to_recordset(v_snapshot -> 'ratings') x (member_id uuid, stars numeric, taken_over boolean)
    where r.household_id = new.household_id and r.activity_id = new.activity_id and r.member_id = x.member_id
      and x.taken_over and r.from_entry_id is null and r.stars = x.stars;
  end if;
  return null;
end
$$;

revoke all on function private.plan_entry_target(public.meal_plan_entries) from public, anon, authenticated;
revoke all on function private.meal_plan_entries_keep_visit_ratings() from public, anon, authenticated;
revoke all on function private.meal_plan_entries_restore_visit_ratings() from public, anon, authenticated;

create trigger meal_plan_entries_keep_visit_ratings
  before delete or update of kind, recipe_id, restaurant_id, activity_id on public.meal_plan_entries
  for each row execute function private.meal_plan_entries_keep_visit_ratings();
create trigger meal_plan_entries_restore_visit_ratings
  after insert or update of kind, recipe_id, restaurant_id, activity_id on public.meal_plan_entries
  for each row execute function private.meal_plan_entries_restore_visit_ratings();

-- ---------------------------------------------------------------------------------------------
-- sync_pull: visit_ratings (otherwise unchanged from 20261130113137)
-- ---------------------------------------------------------------------------------------------

create or replace function public.sync_pull(p_request jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  -- The synced household tables (db-handoff T6, spec 0004; packing tables spec 0012; collection_recipes
  -- spec 0009; notification_settings spec 0013, where RLS returns only the caller's own row; trips and
  -- trip_members spec 0022; activity_kinds, activity_series, activity_series_exceptions spec 0041;
  -- recurring_items spec 0060; ai_chats spec 0066; selection_items spec 0070; visit_ratings spec 0079).
  -- Small tables are listed separately below.
  c_tables constant text[] := array[
    'areas', 'articles', 'stores',
    'recipes', 'recipe_favorites', 'recipe_ratings', 'collection_recipes',
    'restaurants', 'restaurant_favorites', 'restaurant_ratings',
    'activities', 'activity_favorites', 'activity_ratings',
    'activity_kinds', 'activity_series', 'activity_series_exceptions',
    'trips', 'trip_members', 'feedback', 'feedback_votes',
    'packing_bags', 'packing_bag_items', 'packing_list_bags', 'packing_items',
    'chores', 'chore_events', 'meal_plan_entries', 'notification_settings',
    'recurring_items', 'shopping_items', 'shopping_contributions', 'ai_chats', 'selection_items',
    'visit_ratings'];

  v_household_id uuid;
  v_request jsonb;
  v_full boolean;
  v_since jsonb;
  v_table text;
  v_table_rows jsonb;
  v_rows jsonb;
  v_tombstones jsonb;
  v_households jsonb := '{}';
begin
  if jsonb_typeof(p_request) is distinct from 'object'
     or jsonb_typeof(p_request -> 'households') is distinct from 'object' then
    raise exception 'invalid_request' using errcode = '22023';
  end if;

  for v_household_id, v_request in
    select h.id, r.value
    from jsonb_each(p_request -> 'households') r
    join private.my_household_ids() h (id) on h.id::text = lower(r.key)
  loop
    v_full := v_request ->> 'full' is distinct from 'false';
    v_since := case when not v_full and jsonb_typeof(v_request -> 'since') = 'object'
                    then v_request -> 'since' else '{}'::jsonb end;

    v_rows := '{}';
    foreach v_table in array c_tables loop
      execute format(
        'select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from public.%I t '
        'where t.household_id = $1 and ($2::timestamptz is null or t.updated_at > $2)',
        v_table)
      into v_table_rows
      using v_household_id, (v_since ->> v_table)::timestamptz;
      v_rows := v_rows || jsonb_build_object(v_table, v_table_rows);
    end loop;

    select coalesce(jsonb_agg(jsonb_build_object('table', d.table_name, 'id', d.record_id, 'deletedAt', d.deleted_at)
                              order by d.deleted_at), '[]'::jsonb)
    into v_tombstones
    from public.deleted_records d
    where d.household_id = v_household_id
      and d.table_name = any (c_tables)
      and (not v_since ? d.table_name or d.deleted_at > (v_since ->> d.table_name)::timestamptz);

    v_households := v_households || jsonb_build_object(v_household_id::text, jsonb_build_object(
      'full', v_full, 'rows', v_rows, 'tombstones', v_tombstones));
  end loop;

  return jsonb_build_object(
    'serverTime', now(),
    'small', jsonb_build_object(
      'profiles', (select coalesce(jsonb_agg(to_jsonb(p) order by p.id), '[]'::jsonb) from public.profiles p),
      'households', (select coalesce(jsonb_agg(to_jsonb(h) order by h.id), '[]'::jsonb) from public.households h),
      'household_members', (select coalesce(jsonb_agg(to_jsonb(m) order by m.household_id, m.profile_id), '[]'::jsonb)
                            from public.household_members m),
      'household_invitations', (select coalesce(jsonb_agg(to_jsonb(i) order by i.id), '[]'::jsonb)
                                from public.household_invitations i)),
    'households', v_households);
end
$$;
