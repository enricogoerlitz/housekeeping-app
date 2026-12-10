-- Spec 0108 "Einkaufsgang gemeinsam und gespeichert": one Einkaufsgang per household, shared by
-- every member and device, from opening "Einkaufen" until "Fertig" (before: device-only in the
-- tab's sessionStorage, spec 0102). Additive (expand only): a new table, a new nullable column,
-- three RPCs, sync_pull with the new table. Older app versions ignore all of it.
--
-- * shopping_runs: the running gang, at most one per household (shopping_runs_household_key).
--   Its start is created_at. Its items are not stored: an item counts while open or once checked
--   since the start (core inShoppingRun), so two people never merge a list of ids.
-- * shopping_items.later_run_id: "ein andermal" in this gang. Per item, so concurrent marks of
--   different items never conflict; for the same item the last call wins. Ending the gang clears
--   every mark (on delete set null), which also moves updated_at, so the devices get it.
-- * Store-queue RPCs (ADR-0008, Nachtrag 2026-12-10), all offline-capable and safe to replay:
--   start_shopping_run (client id; joins a running gang and answers with its id),
--   set_shopping_item_later, end_shopping_run. Security definer with an explicit membership check;
--   the table has a select grant only, later_run_id has no grant.

-- ---------------------------------------------------------------------------------------------
-- shopping_runs
-- ---------------------------------------------------------------------------------------------

create table public.shopping_runs (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shopping_runs_household_key unique (household_id),
  constraint shopping_runs_household_id_id_key unique (household_id, id)
);

-- The delta queries (household_id, updated_at); household_id alone is covered by the unique key.
create index shopping_runs_household_id_updated_at_idx on public.shopping_runs (household_id, updated_at);

-- Read by members (sync_pull, security invoker); written only through the RPCs below.
alter table public.shopping_runs enable row level security;
grant select on public.shopping_runs to authenticated;
create policy shopping_runs_select on public.shopping_runs for select to authenticated
  using (household_id in (select private.my_household_ids()));
select private.attach_sync_triggers('public.shopping_runs');

-- ---------------------------------------------------------------------------------------------
-- shopping_items.later_run_id
-- ---------------------------------------------------------------------------------------------

alter table public.shopping_items add column later_run_id uuid;
alter table public.shopping_items add constraint shopping_items_later_run_fkey
  foreign key (household_id, later_run_id) references public.shopping_runs (household_id, id)
  on delete set null (later_run_id);
create index shopping_items_household_id_later_run_id_idx on public.shopping_items (household_id, later_run_id)
  where later_run_id is not null;

-- ---------------------------------------------------------------------------------------------
-- RPCs of the store queue
-- ---------------------------------------------------------------------------------------------

-- Opening "Einkaufen" (REQ-001): starts the household's gang with the client's id, or joins the
-- one that runs. Returns {run_id, started_at} of the running gang; the device rewrites its id when
-- it differs. A replay of the same start is harmless. An id that another household's gang already
-- has is refused (23505, permanent), so a client id never joins or touches a foreign gang.
create function private.start_shopping_run(p_household_id uuid, p_run_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_household_id is null or p_run_id is null then
    raise exception 'invalid_value' using errcode = '22023';
  end if;
  if p_household_id not in (select private.my_household_ids()) then
    raise exception 'not_member' using errcode = '42501';
  end if;

  insert into public.shopping_runs (id, household_id) values (p_run_id, p_household_id)
  on conflict do nothing;
  select jsonb_build_object('run_id', r.id, 'started_at', r.created_at) into v_result
  from public.shopping_runs r
  where r.household_id = p_household_id;
  if v_result is null then
    raise exception 'run_id_taken' using errcode = '23505';
  end if;
  return v_result;
end
$$;

-- "Fertig" (REQ-002): ends this gang; its marks go with it. True when it ended now, false when it
-- had ended already (sent twice, or ended by someone else): never an error.
create function private.end_shopping_run(p_household_id uuid, p_run_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_household_id is null or p_run_id is null then
    raise exception 'invalid_value' using errcode = '22023';
  end if;
  if p_household_id not in (select private.my_household_ids()) then
    raise exception 'not_member' using errcode = '42501';
  end if;

  delete from public.shopping_runs r where r.id = p_run_id and r.household_id = p_household_id;
  return found;
end
$$;

-- "Ein andermal" (p_later true) or back (false) for one item in one gang (REQ-003). Marking needs
-- the gang to run in the item's household; taking back clears only the mark of this gang. Null
-- when the item or the gang is gone or not the caller's (a replayed queue entry is then done).
create function private.set_shopping_item_later(p_item_id uuid, p_run_id uuid, p_later boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item_id uuid;
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_run_id is null or p_later is null then
    raise exception 'invalid_value' using errcode = '22023';
  end if;

  v_item_id := (select r.item_id from private.resolve_store_item(p_item_id) r);
  if v_item_id is null then
    return null;
  end if;

  if p_later then
    update public.shopping_items i
    set later_run_id = p_run_id
    where i.id = v_item_id
      and exists (select 1 from public.shopping_runs r
                  where r.id = p_run_id and r.household_id = i.household_id)
    returning jsonb_build_object('item_id', i.id, 'later_run_id', i.later_run_id) into v_result;
  else
    update public.shopping_items i
    set later_run_id = null
    where i.id = v_item_id and i.later_run_id = p_run_id
    returning jsonb_build_object('item_id', i.id, 'later_run_id', i.later_run_id) into v_result;
  end if;
  return v_result;
end
$$;

revoke all on function private.start_shopping_run(uuid, uuid) from public, anon;
revoke all on function private.end_shopping_run(uuid, uuid) from public, anon;
revoke all on function private.set_shopping_item_later(uuid, uuid, boolean) from public, anon;
grant execute on function private.start_shopping_run(uuid, uuid) to authenticated;
grant execute on function private.end_shopping_run(uuid, uuid) to authenticated;
grant execute on function private.set_shopping_item_later(uuid, uuid, boolean) to authenticated;

create function public.start_shopping_run(p_household_id uuid, p_run_id uuid)
returns jsonb
language sql
set search_path = ''
as $$ select private.start_shopping_run($1, $2) $$;

create function public.end_shopping_run(p_household_id uuid, p_run_id uuid)
returns boolean
language sql
set search_path = ''
as $$ select private.end_shopping_run($1, $2) $$;

create function public.set_shopping_item_later(p_item_id uuid, p_run_id uuid, p_later boolean)
returns jsonb
language sql
set search_path = ''
as $$ select private.set_shopping_item_later($1, $2, $3) $$;

revoke all on function public.start_shopping_run(uuid, uuid) from public, anon;
revoke all on function public.end_shopping_run(uuid, uuid) from public, anon;
revoke all on function public.set_shopping_item_later(uuid, uuid, boolean) from public, anon;
grant execute on function public.start_shopping_run(uuid, uuid) to authenticated;
grant execute on function public.end_shopping_run(uuid, uuid) to authenticated;
grant execute on function public.set_shopping_item_later(uuid, uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- sync_pull: shopping_runs (otherwise unchanged from 20261207120000)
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
  -- recurring_items spec 0060; ai_chats spec 0066; selection_items spec 0070; visit_ratings spec 0079;
  -- item_comments spec 0098; trip_ratings spec 0099; saved_prompts spec 0101; shopping_runs spec 0108).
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
    'visit_ratings', 'item_comments', 'trip_ratings', 'saved_prompts', 'shopping_runs'];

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
