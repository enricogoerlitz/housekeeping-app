-- Spec 0140 "Sport: Planen mit Soll und Ist". A training can be "geplant" (planned), its sets carry a
-- Soll, and an exercise of the catalogue has its own step and rule of the Fortschreibung.
--
-- Additive (expand only): the state check allows a third value, the document checks allow more, two
-- columns at exercises (nullable, or with a default) with their checks and grants. guard_workout and
-- save_workout are replaced in place (same signatures, otherwise unchanged from 20261211062516 of
-- spec 0139); workout_exercises_valid and workout_doc_valid likewise (unchanged from 20261211030603
-- but for the new rules). Released app versions do not read workouts or exercises (Sport collects on
-- feat/sport). Every stored row stays valid: the rules only allow more.
--
-- * workouts.status 'planned' (REQ-001, Entscheidung 2): no started_at, no duration_s; its day up to
--   the UTC day + 366 (a year ahead in the device's zone), also in the past (a missed plan stays
--   planned). Running and done trainings keep "at most tomorrow" (AC-003).
-- * A set's Soll (Entscheidung 1): targetReps and targetDurationS whole 0..999 / 0..86400,
--   targetWeightKg 0..1000, targetDistanceM 0..100000, the limits of the Ist, as WorkoutSetSchema in
--   packages/core checks them.
-- * exercises.progression_step (REQ-007, Entscheidung 4): "Steigern um", null = the standard of the
--   exercise, else 0.25..1000 in the unit of its Erfassungsart (kg, Wdh., s).
-- * exercises.progression_rule: 'increase' (the rules) or 'hold' (always the same Soll).

alter table public.workouts drop constraint workouts_status_known;
alter table public.workouts add constraint workouts_status_known
  check (status in ('running', 'done', 'planned'));

alter table public.exercises
  add column progression_step numeric
    constraint exercises_progression_step_valid check (progression_step between 0.25 and 1000),
  add column progression_rule text not null default 'increase'
    constraint exercises_progression_rule_valid check (progression_rule in ('increase', 'hold'));

-- Members write the catalogue directly (diff path, spec 0130); RLS is that of 0130.
grant insert (progression_step, progression_rule) on public.exercises to authenticated;
grant update (progression_step, progression_rule) on public.exercises to authenticated;

-- The shape of exercises: the rules of 20261211030603 and the Soll of a set.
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
        when 'restS' then jsonb_typeof(v_value) = 'number'
          and v_value::numeric = trunc(v_value::numeric) and v_value::numeric between 0 and 3600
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
          -- Spec 0140: the Soll, within the limits of the Ist.
          when 'targetReps' then jsonb_typeof(v_value) = 'number'
            and v_value::numeric = trunc(v_value::numeric) and v_value::numeric between 0 and 999
          when 'targetDurationS' then jsonb_typeof(v_value) = 'number'
            and v_value::numeric = trunc(v_value::numeric) and v_value::numeric between 0 and 86400
          when 'targetWeightKg' then jsonb_typeof(v_value) = 'number' and v_value::numeric between 0 and 1000
          when 'targetDistanceM' then jsonb_typeof(v_value) = 'number' and v_value::numeric between 0 and 100000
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

-- The whole document: the rules of 20261211030603, and "planned" without start and duration.
create or replace function private.workout_doc_valid(
  p_name text, p_status text, p_started_at timestamptz, p_duration_s integer, p_note text, p_capture text,
  p_exercises jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    (p_name is null or (btrim(p_name) <> '' and char_length(p_name) <= 80 and p_name !~ '[[:cntrl:]]'))
    and ((p_status = 'done' and p_duration_s between 60 and 86400)
         or (p_status = 'running' and p_duration_s is null and p_started_at is not null)
         or (p_status = 'planned' and p_duration_s is null and p_started_at is null))
    and (p_started_at is null or (isfinite(p_started_at) and p_started_at >= '2020-01-01 00:00:00+00'))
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

-- Before insert or update: the rules of 20261211062516, and a planned day up to a year ahead.
create or replace function private.guard_workout()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Spec 0140, Entscheidung 2: a plan up to a year ahead (the UTC day + 366), else at most tomorrow.
  if new.date > (now() at time zone 'UTC')::date + 1 + 365 * (new.status = 'planned')::integer
     or new.started_at > now() + interval '1 day' then
    raise exception 'invalid_workout' using errcode = '22023';
  end if;
  if new.series_id is null then
    new.occurrence_date := null;
  end if;
  if tg_op = 'INSERT'
     or row(new.sport_key, new.name, new.date, new.status, new.started_at, new.duration_s, new.note,
            new.capture, new.exercises, new.edited_at, new.track)
        is distinct from row(old.sport_key, old.name, old.date, old.status, old.started_at, old.duration_s,
            old.note, old.capture, old.exercises, old.edited_at, old.track)
     or (new.member_id is not null and new.member_id is distinct from old.member_id)
     or (new.plan_entry_id is not null and new.plan_entry_id is distinct from old.plan_entry_id)
     or (new.series_id is not null
         and row(new.series_id, new.occurrence_date) is distinct from row(old.series_id, old.occurrence_date)) then
    new.updated_by := (select auth.uid());
  end if;
  new.edited_at := least(new.edited_at, now());
  return new;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- save_workout with "planned" (otherwise unchanged from 20261211062516)
-- ---------------------------------------------------------------------------------------------

-- Saves a whole document (see 20261211022246, 20261211051400, 20261211062516); status may be
-- 'planned' (no started_at, no duration_s, a day up to a year ahead).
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
  v_started_at timestamptz;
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
     or coalesce(jsonb_typeof(p_workout -> 'started_at'), 'null') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_workout -> 'duration_s'), 'null') not in ('number', 'null')
     or coalesce(jsonb_typeof(p_workout -> 'plan_entry_id'), 'null') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_workout -> 'series_id'), 'null') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_workout -> 'occurrence_date'), 'null') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_workout -> 'track'), 'null') not in ('object', 'null')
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
    v_started_at := (p_workout ->> 'started_at')::timestamptz;
    v_duration := (p_workout ->> 'duration_s')::numeric;
    v_plan_entry_id := (p_workout ->> 'plan_entry_id')::uuid;
    v_series_id := (p_workout ->> 'series_id')::uuid;
    v_occurrence_date := (p_workout ->> 'occurrence_date')::date;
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
  -- AC-004, AC-005: a missing key keeps the stored Strecke, null clears it.
  v_track_given := p_workout ? 'track';
  v_track := case when jsonb_typeof(p_workout -> 'track') = 'object' then p_workout -> 'track' end;
  if v_duration is not null then
    if not (v_duration between 60 and 86400 and v_duration = trunc(v_duration)) then
      raise exception 'invalid_workout' using errcode = '22023';
    end if;
    v_duration_s := v_duration::integer;
  end if;
  if v_id is null or v_date is null or v_edited_at is null
     or (v_household_id is not null and v_household_id <> p_household_id)
     or v_status not in ('running', 'done', 'planned')
     or v_date > (now() at time zone 'UTC')::date + 1 + 365 * (v_status = 'planned')::integer
     or not private.is_sport_key(v_sport_key)
     or not private.workout_doc_valid(v_name, v_status, v_started_at, v_duration_s, v_note, v_capture, v_exercises)
     or not private.workout_track_valid(v_track)
     -- AC-008 (0136): one link at most, a Termin with its day, a day in range.
     or (v_plan_entry_id is not null and v_series_id is not null)
     or ((v_series_id is null) <> (v_occurrence_date is null))
     or v_occurrence_date not between '2020-01-01' and '2100-12-31' then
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
            status = v_status, started_at = v_started_at, duration_s = v_duration_s, note = v_note,
            capture = v_capture, exercises = v_exercises, edited_at = v_edited_at,
            plan_entry_id = case when v_link_given then v_plan_entry_id else w.plan_entry_id end,
            series_id = case when v_link_given then v_series_id else w.series_id end,
            occurrence_date = case when v_link_given then v_occurrence_date else w.occurrence_date end,
            track = case when v_track_given then v_track else w.track end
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
      insert into public.workouts (id, household_id, member_id, sport_key, name, date, status, started_at,
                                   duration_s, note, capture, exercises, edited_at, plan_entry_id, series_id,
                                   occurrence_date, track)
      values (v_id, p_household_id, v_member_id, v_sport_key, v_name, v_date, v_status, v_started_at,
              v_duration_s, v_note, v_capture, v_exercises, v_edited_at, v_plan_entry_id, v_series_id,
              v_occurrence_date, v_track)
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
