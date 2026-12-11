-- contract: workouts.started_at, der Status „running“ und die Soll-Felder entfallen (Spec 0148), Sport ist noch nicht produktiv, keine App liest diese Spalten, die Mindestversion bleibt; min_app_version: 2026.12.1
-- Spec 0148 "Sport: Trainingsseite als Trainingsbuch". Nothing runs any more: a training is
-- "planned" (nothing done yet) or "done", its status follows the content (the app sets it), a
-- planned set is a set with values and without doneAt, and sets and exercises carry a Notiz.
--
-- Destructive on purpose (spec 0148, Entscheidung 4): Sport is not released (no workouts migration
-- is on main), so no app version reads started_at, 'running', the Soll fields or restS; the rule
-- expand → migrate → contract applies to released versions only.
--
-- * Existing rows move first (the old document and status checks dropped just before): a running training becomes "done"
--   when something in it is done (a ticked set, a route with an attempt, or without exercises a
--   duration or a distance), else "planned" (AC-007). A set's Soll goes into its empty value, then
--   the Soll keys and an exercise's restS go, in trainings and templates (AC-008). The guard
--   trigger is off while moving, so updated_by ("Zuletzt geändert von") stays.
-- * workouts.started_at is dropped; status only 'planned' | 'done'; duration_s optional at both
--   (60..86400 when set, Entscheidung 3); the day up to a year ahead at both (Entscheidung 2).
-- * workout_exercises_valid: a set's and an exercise's note (1..500 characters, line breaks
--   allowed, no other control or invisible characters: the rule of a training's note) and an
--   exercise's addedWeight (true). restS and the Soll keys are no longer known keys; like every
--   unknown key they stay allowed as scalars (Entscheidung 12 of spec 0132).
-- * guard_workout and save_workout without started_at; otherwise unchanged from
--   20261211100814 / 20261211100812 (the later change wins, deleting wins but "Rückgängig",
--   ADR-0024).

-- ---------------------------------------------------------------------------------------------
-- Moving the stored rows
-- ---------------------------------------------------------------------------------------------

-- Exercises without restS, sets with the Soll as value where the value is empty, without Soll.
create function private.workout_exercises_0148(p_exercises jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    (e.value - 'restS') || jsonb_build_object('sets', coalesce((
      select jsonb_agg(
        (s.value - 'targetReps' - 'targetWeightKg' - 'targetDurationS' - 'targetDistanceM')
        || case when s.value ? 'targetReps' and not s.value ? 'reps'
                then jsonb_build_object('reps', s.value -> 'targetReps') else '{}'::jsonb end
        || case when s.value ? 'targetWeightKg' and not s.value ? 'weightKg'
                then jsonb_build_object('weightKg', s.value -> 'targetWeightKg') else '{}'::jsonb end
        || case when s.value ? 'targetDurationS' and not s.value ? 'durationS'
                then jsonb_build_object('durationS', s.value -> 'targetDurationS') else '{}'::jsonb end
        || case when s.value ? 'targetDistanceM' and not s.value ? 'distanceM'
                then jsonb_build_object('distanceM', s.value -> 'targetDistanceM') else '{}'::jsonb end
        order by s.ordinality)
      from jsonb_array_elements(e.value -> 'sets') with ordinality s), '[]'::jsonb))
    order by e.ordinality), '[]'::jsonb)
  from jsonb_array_elements(p_exercises) with ordinality e
$$;

-- Spec 0148, Entscheidung 1: something in it is done (the rule of settleStatus in packages/core).
create function private.workout_done_0148(
  p_exercises jsonb, p_routes jsonb, p_duration_s integer, p_track jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select exists (
           select 1 from jsonb_array_elements(p_exercises) e, jsonb_array_elements(e.value -> 'sets') s
           where s.value ? 'doneAt')
    or exists (
           select 1 from jsonb_array_elements(coalesce(p_routes, '[]'::jsonb)) r
           where jsonb_typeof(r.value -> 'attempts') = 'number' and (r.value ->> 'attempts')::numeric > 0)
    or (jsonb_array_length(p_exercises) = 0
        and (p_duration_s is not null
             or (jsonb_typeof(p_track -> 'distanceM') = 'number' and (p_track ->> 'distanceM')::numeric > 0)))
$$;

-- The old document rule ties "done" to a duration and "running" to a start; it goes first, the new
-- rules come below.
alter table public.workouts drop constraint workouts_doc_valid;
drop function private.workout_doc_valid(text, text, timestamptz, integer, text, text, jsonb);
alter table public.workouts drop constraint workouts_status_known;

alter table public.workouts disable trigger workouts_guard;

update public.workouts w
set exercises = private.workout_exercises_0148(w.exercises)
where w.exercises <> private.workout_exercises_0148(w.exercises);

update public.workouts w
set status = case when private.workout_done_0148(w.exercises, w.routes, w.duration_s, w.track)
                  then 'done' else 'planned' end
where w.status = 'running';

alter table public.workouts enable trigger workouts_guard;

update public.workout_templates t
set exercises = private.workout_exercises_0148(t.exercises)
where t.exercises <> private.workout_exercises_0148(t.exercises);

drop function private.workout_exercises_0148(jsonb);
drop function private.workout_done_0148(jsonb, jsonb, integer, jsonb);

-- ---------------------------------------------------------------------------------------------
-- The rules of a document
-- ---------------------------------------------------------------------------------------------

alter table public.workouts drop column started_at;
alter table public.workouts add constraint workouts_status_known check (status in ('planned', 'done'));

-- A Notiz at a set or an exercise (spec 0148, REQ-002): the rule of a training's note, 1..500.
create function private.workout_item_note_valid(p_value jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(p_value) = 'string'
    and char_length(p_value #>> '{}') between 1 and 500
    and (p_value #>> '{}') !~ '[\u0001-\u0009\u000b-\u001f\u007f-\u009f­؜᠎​-‏ -‮⁠-⁯﻿]'
$$;

-- The shape of exercises: the rules of 20261211100810 without Soll and restS, with the notes and
-- addedWeight.
create or replace function private.workout_exercises_valid(p_exercises jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  c_uuid constant text :=
    '^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}'
    '|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$';
  c_instant constant text :=
    '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$';
  v_exercise jsonb;
  v_set jsonb;
  v_key text;
  v_value jsonb;
  v_ok boolean;
begin
  if jsonb_typeof(p_exercises) is distinct from 'array' or jsonb_array_length(p_exercises) > 50 then
    return false;
  end if;
  for v_exercise in select e.value from jsonb_array_elements(p_exercises) e loop
    if jsonb_typeof(v_exercise) <> 'object'
       or jsonb_typeof(v_exercise -> 'sets') is distinct from 'array'
       or jsonb_array_length(v_exercise -> 'sets') > 50
       or not (v_exercise ? 'id') or not (v_exercise ? 'name') then
      return false;
    end if;
    for v_key, v_value in select kv.key, kv.value from jsonb_each(v_exercise) kv loop
      v_ok := case v_key
        when 'sets' then true
        when 'id' then jsonb_typeof(v_value) = 'string' and (v_value #>> '{}') ~ c_uuid
        when 'exerciseId' then jsonb_typeof(v_value) = 'null'
          or (jsonb_typeof(v_value) = 'string' and (v_value #>> '{}') ~ c_uuid)
        when 'name' then jsonb_typeof(v_value) = 'string'
          and char_length(v_value #>> '{}') between 1 and 60
        when 'logType' then jsonb_typeof(v_value) = 'string'
          and char_length(v_value #>> '{}') between 1 and 40
        -- Spec 0148: „Zusatzgewicht“ and the Notiz of the exercise.
        when 'addedWeight' then v_value = 'true'::jsonb
        when 'note' then private.workout_item_note_valid(v_value)
        else jsonb_typeof(v_value) not in ('object', 'array')
      end;
      if not v_ok then
        return false;
      end if;
    end loop;
    for v_set in select s.value from jsonb_array_elements(v_exercise -> 'sets') s loop
      if jsonb_typeof(v_set) <> 'object' or not (v_set ? 'id') then
        return false;
      end if;
      for v_key, v_value in select kv.key, kv.value from jsonb_each(v_set) kv loop
        v_ok := case v_key
          when 'id' then jsonb_typeof(v_value) = 'string' and (v_value #>> '{}') ~ c_uuid
          when 'reps' then jsonb_typeof(v_value) = 'number'
            and v_value::numeric = trunc(v_value::numeric) and v_value::numeric between 0 and 999
          when 'attempts' then jsonb_typeof(v_value) = 'number'
            and v_value::numeric = trunc(v_value::numeric) and v_value::numeric between 0 and 999
          when 'durationS' then jsonb_typeof(v_value) = 'number'
            and v_value::numeric = trunc(v_value::numeric) and v_value::numeric between 0 and 86400
          when 'weightKg' then jsonb_typeof(v_value) = 'number' and v_value::numeric between 0 and 1000
          when 'distanceM' then jsonb_typeof(v_value) = 'number' and v_value::numeric between 0 and 100000
          when 'doneAt' then jsonb_typeof(v_value) = 'string' and (v_value #>> '{}') ~ c_instant
          -- Spec 0148: the Notiz of the set.
          when 'note' then private.workout_item_note_valid(v_value)
          else jsonb_typeof(v_value) not in ('object', 'array')
        end;
        if not v_ok then
          return false;
        end if;
      end loop;
    end loop;
  end loop;
  return true;
end
$$;

-- The whole document: the rules of 20261211100810 without started_at; any duration is optional.
create function private.workout_doc_valid(
  p_name text, p_status text, p_duration_s integer, p_note text, p_capture text, p_exercises jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    (p_name is null or (btrim(p_name) <> '' and char_length(p_name) <= 80 and p_name !~ '[[:cntrl:]]'))
    and p_status in ('planned', 'done')
    and (p_duration_s is null or p_duration_s between 60 and 86400)
    and (p_note is null or (
      char_length(p_note) between 1 and 2000
      and p_note !~ '[\u0001-\u0009\u000b-\u001f\u007f-\u009f­؜᠎​-‏ -‮⁠-⁯﻿]'))
    and (p_capture is null or (
      char_length(p_capture) between 1 and 4000
      and p_capture !~ '[\u0001-\u0009\u000b-\u001f\u007f-\u009f­؜᠎​-‏ -‮⁠-⁯﻿]'))
    and private.workout_exercises_valid(p_exercises)
    and octet_length(p_exercises::text) + coalesce(octet_length(p_name), 0) + coalesce(octet_length(p_note), 0)
        + coalesce(octet_length(p_capture), 0) <= 65536,
    false)
$$;

-- Check constraints run as the writing role.
grant execute on function private.workout_item_note_valid(jsonb) to authenticated;
grant execute on function private.workout_doc_valid(text, text, integer, text, text, jsonb) to authenticated;

alter table public.workouts add constraint workouts_doc_valid
  check (private.workout_doc_valid(name, status, duration_s, note, capture, exercises));

-- Before insert or update: the rules of 20261211100814 without started_at; the day up to a year
-- ahead at every status (spec 0148, Entscheidung 2).
create or replace function private.guard_workout()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  c_uuid constant text :=
    '^([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}'
    '|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$';
begin
  if new.date > (now() at time zone 'UTC')::date + 1 + 365
     -- Spec 0143: the uuid rule of the app's schema (uuid text is always lower case).
     or new.group_id::text !~ c_uuid then
    raise exception 'invalid_workout' using errcode = '22023';
  end if;
  -- Spec 0143, Entscheidung 3: an origin that is no training of this household becomes none (its own
  -- id stays, so the check workouts_not_own_copy refuses it).
  if new.copied_from_id is not null
     and new.copied_from_id <> new.id
     and (tg_op = 'INSERT' or new.copied_from_id is distinct from old.copied_from_id)
     and not exists (
       select 1 from public.workouts c
       where c.household_id = new.household_id and c.id = new.copied_from_id
     ) then
    new.copied_from_id := null;
  end if;
  if new.series_id is null then
    new.occurrence_date := null;
  end if;
  if tg_op = 'INSERT'
     or row(new.sport_key, new.name, new.date, new.status, new.duration_s, new.note,
            new.capture, new.exercises, new.edited_at, new.track, new.routes)
        is distinct from row(old.sport_key, old.name, old.date, old.status, old.duration_s,
            old.note, old.capture, old.exercises, old.edited_at, old.track, old.routes)
     or (new.member_id is not null and new.member_id is distinct from old.member_id)
     or (new.plan_entry_id is not null and new.plan_entry_id is distinct from old.plan_entry_id)
     -- Spec 0143, AC-006: joining a group (or getting an origin) is a change of the training.
     or new.group_id is distinct from old.group_id
     or new.copied_from_id is distinct from old.copied_from_id
     or (new.series_id is not null
         and row(new.series_id, new.occurrence_date) is distinct from row(old.series_id, old.occurrence_date)) then
    new.updated_by := (select auth.uid());
  end if;
  new.edited_at := least(new.edited_at, now());
  return new;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- save_workout without started_at (otherwise unchanged from 20261211100812 of spec 0143)
-- ---------------------------------------------------------------------------------------------

-- Saves a whole document (see 20261211100812); status 'planned' or 'done' (missing: 'done'), a
-- day up to a year ahead, duration_s optional; a started_at key is ignored.
create or replace function public.save_workout(p_household_id uuid, p_workout jsonb, p_restore boolean default false)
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
  v_status text;
  v_duration numeric;
  v_duration_s integer;
  v_note text;
  v_capture text;
  v_exercises jsonb;
  v_edited_at timestamptz;
  v_stored_member_id uuid;
  v_link_given boolean;
  v_plan_entry_id uuid;
  v_series_id uuid;
  v_occurrence_date date;
  v_constraint text;
  v_track_given boolean;
  v_track jsonb;
  v_routes_given boolean;
  v_routes jsonb;
  v_group_id uuid;
  v_copied_from_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_household_id is null
     or not exists (select 1 from private.my_household_ids() h (id) where h.id = p_household_id) then
    raise exception 'not_member' using errcode = '42501';
  end if;

  -- The document: its shape, then the rules the table checks as well.
  if jsonb_typeof(p_workout) is distinct from 'object'
     or coalesce(jsonb_typeof(p_workout -> 'name'), 'null') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_workout -> 'note'), 'null') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_workout -> 'capture'), 'null') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_workout -> 'status'), 'null') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_workout -> 'duration_s'), 'null') not in ('number', 'null')
     or coalesce(jsonb_typeof(p_workout -> 'plan_entry_id'), 'null') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_workout -> 'series_id'), 'null') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_workout -> 'occurrence_date'), 'null') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_workout -> 'track'), 'null') not in ('object', 'null')
     or coalesce(jsonb_typeof(p_workout -> 'routes'), 'null') not in ('array', 'null')
     or coalesce(jsonb_typeof(p_workout -> 'group_id'), 'null') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_workout -> 'copied_from_id'), 'null') not in ('string', 'null')
     or coalesce(p_workout ->> 'occurrence_date', '2020-01-01') !~ '^\d{4}-\d{2}-\d{2}$'
     or jsonb_typeof(p_workout -> 'sport_key') is distinct from 'string'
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
    v_plan_entry_id := (p_workout ->> 'plan_entry_id')::uuid;
    v_series_id := (p_workout ->> 'series_id')::uuid;
    v_occurrence_date := (p_workout ->> 'occurrence_date')::date;
    v_group_id := (p_workout ->> 'group_id')::uuid;
    v_copied_from_id := (p_workout ->> 'copied_from_id')::uuid;
  exception when others then
    raise exception 'invalid_workout' using errcode = '22023';
  end;
  v_sport_key := p_workout ->> 'sport_key';
  v_name := p_workout ->> 'name';
  v_note := p_workout ->> 'note';
  v_capture := p_workout ->> 'capture';
  v_status := coalesce(p_workout ->> 'status', 'done');
  v_exercises := coalesce(p_workout -> 'exercises', '[]'::jsonb);
  v_link_given := p_workout ?| array['plan_entry_id', 'series_id', 'occurrence_date'];
  -- AC-004, AC-005 (0139): a missing key keeps the stored Strecke, null clears it.
  v_track_given := p_workout ? 'track';
  v_track := case when jsonb_typeof(p_workout -> 'track') = 'object' then p_workout -> 'track' end;
  -- Spec 0144, AC-004, AC-038: a missing key keeps the stored Routen, null empties them.
  v_routes_given := p_workout ? 'routes';
  v_routes := coalesce(case when jsonb_typeof(p_workout -> 'routes') = 'array' then p_workout -> 'routes' end,
                       '[]'::jsonb);
  if v_duration is not null then
    if not (v_duration between 60 and 86400 and v_duration = trunc(v_duration)) then
      raise exception 'invalid_workout' using errcode = '22023';
    end if;
    v_duration_s := v_duration::integer;
  end if;
  if v_id is null or v_date is null or v_edited_at is null
     or (v_household_id is not null and v_household_id <> p_household_id)
     or v_status not in ('planned', 'done')
     or v_date > (now() at time zone 'UTC')::date + 1 + 365
     or not private.is_sport_key(v_sport_key)
     or not private.workout_doc_valid(v_name, v_status, v_duration_s, v_note, v_capture, v_exercises)
     or not private.workout_track_valid(v_track)
     or not private.workout_routes_valid(v_routes)
     -- AC-008 (0136): one link at most, a Termin with its day, a day in range.
     or (v_plan_entry_id is not null and v_series_id is not null)
     or ((v_series_id is null) <> (v_occurrence_date is null))
     or v_occurrence_date not between '2020-01-01' and '2100-12-31'
     -- Spec 0143, AC-003: a training is never its own copy.
     or v_copied_from_id = v_id then
    raise exception 'invalid_workout' using errcode = '22023';
  end if;
  -- AC-035 (0111): a clock ahead of the server never wins into the future.
  v_edited_at := least(v_edited_at, now());

  loop
    -- AC-006, AC-007 (0136): a link to what is gone or not this household's becomes no link.
    if v_plan_entry_id is not null and not exists (
      select 1 from public.meal_plan_entries e where e.household_id = p_household_id and e.id = v_plan_entry_id
    ) then
      v_plan_entry_id := null;
    end if;
    if v_series_id is not null and not exists (
      select 1 from public.activity_series s where s.household_id = p_household_id and s.id = v_series_id
    ) then
      v_series_id := null;
      v_occurrence_date := null;
    end if;
    -- Spec 0143, AC-004: an origin that is no training of this household becomes none.
    if v_copied_from_id is not null and not exists (
      select 1 from public.workouts c where c.household_id = p_household_id and c.id = v_copied_from_id
    ) then
      v_copied_from_id := null;
    end if;

    begin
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
        -- Rules 2 and 3: the later change wins as a whole; no link keys or no track key: no change.
        update public.workouts w
        set member_id = v_member_id, sport_key = v_sport_key, name = v_name, date = v_date,
            status = v_status, duration_s = v_duration_s, note = v_note,
            capture = v_capture, exercises = v_exercises, edited_at = v_edited_at,
            plan_entry_id = case when v_link_given then v_plan_entry_id else w.plan_entry_id end,
            series_id = case when v_link_given then v_series_id else w.series_id end,
            occurrence_date = case when v_link_given then v_occurrence_date else w.occurrence_date end,
            track = case when v_track_given then v_track else w.track end,
            routes = case when v_routes_given then v_routes else w.routes end,
            -- Spec 0143, Entscheidung 2: null keeps the stored group and origin.
            group_id = coalesce(v_group_id, w.group_id),
            copied_from_id = coalesce(v_copied_from_id, w.copied_from_id)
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
      insert into public.workouts (id, household_id, member_id, sport_key, name, date, status,
                                   duration_s, note, capture, exercises, edited_at, plan_entry_id, series_id,
                                   occurrence_date, track, routes, group_id, copied_from_id)
      values (v_id, p_household_id, v_member_id, v_sport_key, v_name, v_date, v_status,
              v_duration_s, v_note, v_capture, v_exercises, v_edited_at, v_plan_entry_id, v_series_id,
              v_occurrence_date, v_track, v_routes, v_group_id, v_copied_from_id)
      on conflict (id) do nothing;
      if found then
        return 'saved';
      end if;
      if not exists (select 1 from public.workouts w where w.id = v_id and w.household_id = p_household_id) then
        raise exception 'workout_id_taken' using errcode = '23505';
      end if;
    exception when foreign_key_violation then
      -- The entry or series went between the check above and the write: save without the link.
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'workouts_plan_entry_fkey' then
        v_plan_entry_id := null;
      elsif v_constraint = 'workouts_series_fkey' then
        v_series_id := null;
        v_occurrence_date := null;
      else
        raise exception 'invalid_member' using errcode = '23503';
      end if;
    end;
  end loop;
end
$$;

-- Unchanged: no released app reads workouts (Sport is not in production yet).
create or replace function public.min_app_version()
returns text
language sql
stable
set search_path = ''
as $$
  select '2026.12.1'::text
$$;
