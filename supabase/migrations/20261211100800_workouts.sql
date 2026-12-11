-- Spec 0111 "Sport: Trainings eintragen, auch ohne Netz", ADR-0024 "Training ohne Netz".
-- Additive (expand only): a new table, its helpers, two RPCs and sync_pull with the new table.
-- Released app versions ignore all of it.
--
-- * workouts: one Trainingseinheit as one document (Entscheidung 1). The device supplies the id
--   (ADR-0024, 1). member_id is the person; a composite foreign key to household_members clears
--   only member_id when she leaves (Entscheidung 5). That is an update, so updated_at moves and
--   every device gets the row, shown as "Ehemaliges Mitglied". sport_key is one of the 18 stable
--   keys of SPORT_TYPES in packages/core/src/sport-types.ts (Entscheidung 6; a unit test keeps the
--   list in private.is_sport_key equal to it; a key is never renamed or reused, a new sport extends
--   the list in a new migration). date is the device's calendar day, at most tomorrow by the
--   server's clock (Entscheidung 7); duration_s 60..86400 (Entscheidung 8); exercises a JSON array
--   of at most 50 exercises (its inner shape is WorkoutSchema in packages/core and not checked
--   here, ADR-0024, 5); name, note and exercises at most 64 KB together. edited_at is the device's
--   time of the change, never later than the server's now() (AC-035).
-- * Written only through save_workout and delete_workout, the entries of the offline queue
--   (ADR-0024, 2); never through apply_changes (not in its allowlist). Both are security invoker:
--   RLS and the grants decide, as for every row a member writes (trust model of ADR-0011). A
--   training without a person (former member) may be deleted by every member but no longer
--   changed (REQ-009): the insert and update policies require a person.
-- * Permanent rejections (PostgREST answers 4xx; the queue keeps the entry as "abgelehnt",
--   ADR-0024, 5). The error message is the code:
--     not_authenticated 42501   no signed-in caller
--     not_member 42501          the caller is not a member of p_household_id
--     invalid_workout 22023     the document breaks a rule: shape, sport key, a limit, the date,
--                               or a household_id other than p_household_id
--     invalid_member 23503      the person is missing or not a member of the household
--     workout_id_taken 23505    the id belongs to another household's training (AC-032); that
--                               training stays untouched
--     workout_member_left P0001 the stored training has no person any more (AC-040, AC-041)

-- ---------------------------------------------------------------------------------------------
-- Rules of a document (used by the check constraints and by save_workout)
-- ---------------------------------------------------------------------------------------------

-- The sport keys (Entscheidung 6), in the order of SPORT_TYPES. Never rename or reuse a key.
create function private.is_sport_key(p_key text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_key = any (array[
    'strength', 'cardio', 'functional', 'mat', 'mobility', 'running', 'cycling', 'swimming', 'hiking',
    'walking', 'bouldering', 'climbing', 'tennis', 'table_tennis', 'badminton', 'yoga', 'class', 'other'])
$$;

-- Name: null or 1..80 characters, not blank, no control characters. Duration: 60..86400 seconds.
-- Note: null or 1..2000 characters, line breaks allowed, no other control or invisible characters
-- (as the Notiz of plan entries). Exercises: an array of at most 50. Together at most 64 KB.
create function private.workout_fields_valid(p_name text, p_duration_s integer, p_note text, p_exercises jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    (p_name is null or (btrim(p_name) <> '' and char_length(p_name) <= 80 and p_name !~ '[[:cntrl:]]'))
    and p_duration_s between 60 and 86400
    and (p_note is null or (
      char_length(p_note) between 1 and 2000
      and p_note !~ '[\u0001-\u0009\u000b-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]'))
    and case when jsonb_typeof(p_exercises) = 'array' then jsonb_array_length(p_exercises) <= 50 else false end
    and octet_length(p_exercises::text) + coalesce(octet_length(p_name), 0) + coalesce(octet_length(p_note), 0)
        <= 65536,
    false)
$$;

-- Check constraints run as the writing role.
grant execute on function private.is_sport_key(text) to authenticated;
grant execute on function private.workout_fields_valid(text, integer, text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- workouts
-- ---------------------------------------------------------------------------------------------

create table public.workouts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  member_id uuid,
  sport_key text not null constraint workouts_sport_key_known check (private.is_sport_key(sport_key)),
  name text,
  date date not null,
  duration_s integer not null,
  note text,
  exercises jsonb not null default '[]',
  edited_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint workouts_household_id_id_key unique (household_id, id),
  constraint workouts_fields_valid check (private.workout_fields_valid(name, duration_s, note, exercises)),
  constraint workouts_member_fkey foreign key (household_id, member_id)
    references public.household_members (household_id, profile_id) on delete set null (member_id)
);

-- "Zuletzt" and "Trainings" (newest day first), the delta queries, and the member's leaving.
create index workouts_household_id_date_idx on public.workouts (household_id, date desc);
create index workouts_household_id_updated_at_idx on public.workouts (household_id, updated_at);
create index workouts_member_idx on public.workouts (household_id, member_id);

-- Before insert or update: the date is at most tomorrow by the server's clock (UTC), and edited_at
-- never lies in the future, also for a member writing the table directly.
create function private.guard_workout()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.date > (now() at time zone 'UTC')::date + 1 then
    raise exception 'invalid_workout' using errcode = '22023';
  end if;
  new.edited_at := least(new.edited_at, now());
  return new;
end
$$;

create trigger workouts_guard before insert or update on public.workouts
  for each row execute function private.guard_workout();

alter table public.workouts enable row level security;
grant select, delete on public.workouts to authenticated;
grant insert (id, household_id, member_id, sport_key, name, date, duration_s, note, exercises, edited_at)
  on public.workouts to authenticated;
grant update (member_id, sport_key, name, date, duration_s, note, exercises, edited_at)
  on public.workouts to authenticated;
create policy workouts_select on public.workouts for select to authenticated
  using (household_id in (select private.my_household_ids()));
create policy workouts_insert on public.workouts for insert to authenticated
  with check (household_id in (select private.my_household_ids()) and member_id is not null);
create policy workouts_update on public.workouts for update to authenticated
  using (household_id in (select private.my_household_ids()) and member_id is not null)
  with check (household_id in (select private.my_household_ids()) and member_id is not null);
create policy workouts_delete on public.workouts for delete to authenticated
  using (household_id in (select private.my_household_ids()));
select private.attach_sync_triggers('public.workouts');

-- ---------------------------------------------------------------------------------------------
-- RPCs of the offline queue (ADR-0024, rule table in section 3)
-- ---------------------------------------------------------------------------------------------

-- Saves a whole document (snake_case keys as the columns: id, household_id (optional, must equal
-- p_household_id), member_id, sport_key, name, date "YYYY-MM-DD", duration_s, note, exercises,
-- edited_at). Answers what happened; the queue entry is done in all three cases:
--   'saved'   created, re-created by p_restore, or replaced because the stored edited_at is older
--   'stale'   the stored edited_at is the same or newer: nothing changes
--   'deleted' the id has a tombstone of this household and p_restore is false: it stays deleted
--
-- "Rückgängig" (p_restore) and the delta sync (AC-021): the tombstone of the deletion stays. The
-- re-created row gets updated_at = now() of its own, later transaction, so it is newer than the
-- tombstone's deleted_at, and every device keeps the later event (core applyPull): a device that
-- already applied the deletion takes the row back with the same id on its next pull, one that gets
-- both in one pull applies the tombstone and then the newer row, a full load likewise. Clearing the
-- tombstone would change nothing for the devices (and members have no grant to do it). It does not
-- block the restored training either: a stored row is looked at first, the tombstone only when the
-- row is missing, so later changes compare edited_at as usual and a later deletion adds a new one.
create function public.save_workout(p_household_id uuid, p_workout jsonb, p_restore boolean default false)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
  v_household_id uuid;
  v_member_id uuid;
  v_sport_key text;
  v_name text;
  v_date date;
  v_duration numeric;
  v_duration_s integer;
  v_note text;
  v_exercises jsonb;
  v_edited_at timestamptz;
  v_stored_member_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_household_id is null
     or not exists (select 1 from private.my_household_ids() h (id) where h.id = p_household_id) then
    raise exception 'not_member' using errcode = '42501';
  end if;

  -- The document: its shape, then the rules the table checks as well. The 64 KB limit counts what
  -- is stored (workout_fields_valid), as WorkoutSchema in packages/core does; other keys are ignored.
  if jsonb_typeof(p_workout) is distinct from 'object'
     or coalesce(jsonb_typeof(p_workout -> 'name'), 'null') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_workout -> 'note'), 'null') not in ('string', 'null')
     or jsonb_typeof(p_workout -> 'sport_key') is distinct from 'string'
     or jsonb_typeof(p_workout -> 'duration_s') is distinct from 'number'
     or coalesce(p_workout ->> 'date', '') !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'invalid_workout' using errcode = '22023';
  end if;
  begin
    v_id := (p_workout ->> 'id')::uuid;
    v_household_id := (p_workout ->> 'household_id')::uuid;
    v_member_id := (p_workout ->> 'member_id')::uuid;
    v_date := (p_workout ->> 'date')::date;
    v_edited_at := (p_workout ->> 'edited_at')::timestamptz;
    v_duration := (p_workout ->> 'duration_s')::numeric;
  exception when others then
    raise exception 'invalid_workout' using errcode = '22023';
  end;
  v_sport_key := p_workout ->> 'sport_key';
  v_name := p_workout ->> 'name';
  v_note := p_workout ->> 'note';
  v_exercises := coalesce(p_workout -> 'exercises', '[]'::jsonb);
  if v_duration between 60 and 86400 and v_duration = trunc(v_duration) then
    v_duration_s := v_duration::integer;
  end if;
  if v_id is null or v_date is null or v_edited_at is null or v_duration_s is null
     or (v_household_id is not null and v_household_id <> p_household_id)
     or v_date > (now() at time zone 'UTC')::date + 1
     or not private.is_sport_key(v_sport_key)
     or not private.workout_fields_valid(v_name, v_duration_s, v_note, v_exercises) then
    raise exception 'invalid_workout' using errcode = '22023';
  end if;
  -- AC-035: a clock ahead of the server never wins into the future.
  v_edited_at := least(v_edited_at, now());

  loop
    select w.member_id into v_stored_member_id
    from public.workouts w
    where w.id = v_id and w.household_id = p_household_id;
    if found then
      if v_stored_member_id is null then
        raise exception 'workout_member_left' using errcode = 'P0001';
      end if;
      if not exists (select 1 from public.household_members m
                     where m.household_id = p_household_id and m.profile_id = v_member_id) then
        raise exception 'invalid_member' using errcode = '23503';
      end if;
      -- Rules 2 and 3: the later change wins as a whole. Compared in the update itself, so a
      -- concurrent save is re-checked against the row it committed.
      update public.workouts w
      set member_id = v_member_id, sport_key = v_sport_key, name = v_name, date = v_date,
          duration_s = v_duration_s, note = v_note, exercises = v_exercises, edited_at = v_edited_at
      where w.id = v_id and w.household_id = p_household_id and w.edited_at < v_edited_at;
      return case when found then 'saved' else 'stale' end;
    end if;

    -- Rule 4: deleting wins against every save but "Rückgängig".
    if not p_restore and exists (
      select 1 from public.deleted_records d
      where d.household_id = p_household_id and d.table_name = 'workouts' and d.record_id = v_id::text
    ) then
      return 'deleted';
    end if;
    if not exists (select 1 from public.household_members m
                   where m.household_id = p_household_id and m.profile_id = v_member_id) then
      raise exception 'invalid_member' using errcode = '23503';
    end if;
    -- Rules 1 and 5: create, or re-create with the same id.
    insert into public.workouts (id, household_id, member_id, sport_key, name, date, duration_s, note,
                                 exercises, edited_at)
    values (v_id, p_household_id, v_member_id, v_sport_key, v_name, v_date, v_duration_s, v_note,
            v_exercises, v_edited_at)
    on conflict (id) do nothing;
    if found then
      return 'saved';
    end if;
    -- The id exists, but not in this household: another household's training, never touched. If
    -- it is this household's (a concurrent save won the race), the loop compares with it.
    if not exists (select 1 from public.workouts w where w.id = v_id and w.household_id = p_household_id) then
      raise exception 'workout_id_taken' using errcode = '23505';
    end if;
  end loop;
end
$$;

-- Deletes a training (rules 6 and 7): it goes whatever its edited_at ("Löschen gewinnt"), with a
-- tombstone from the delete trigger; a training that is gone or was never saved changes nothing.
-- Every member may delete, also a former member's training. p_edited_at is the device's time of
-- the deletion; the rule table does not compare it (a deletion wins against every older and newer
-- change), it is part of the call so the queue entry carries it like a save. Answers 'deleted'.
create function public.delete_workout(p_household_id uuid, p_id uuid, p_edited_at timestamptz)
returns text
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_household_id is null
     or not exists (select 1 from private.my_household_ids() h (id) where h.id = p_household_id) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  if p_id is null then
    raise exception 'invalid_workout' using errcode = '22023';
  end if;

  delete from public.workouts w where w.id = p_id and w.household_id = p_household_id;
  return 'deleted';
end
$$;

revoke all on function public.save_workout(uuid, jsonb, boolean) from public, anon;
revoke all on function public.delete_workout(uuid, uuid, timestamptz) from public, anon;
grant execute on function public.save_workout(uuid, jsonb, boolean) to authenticated;
grant execute on function public.delete_workout(uuid, uuid, timestamptz) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- sync_pull: workouts (otherwise unchanged from 20261210100907)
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
  -- item_comments spec 0098; trip_ratings spec 0099; saved_prompts spec 0101; shopping_runs spec 0108;
  -- workouts spec 0111). Small tables are listed separately below.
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
    'visit_ratings', 'item_comments', 'trip_ratings', 'saved_prompts', 'shopping_runs', 'workouts'];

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
