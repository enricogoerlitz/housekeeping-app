-- Spec 0132 "Sport: Trainingsmodus", findings of the security check on 20261211022246:
--
-- * updated_by follows every change of the document, also a direct update (PostgREST) that does
--   not move edited_at; before, such an update kept the old updated_by (AC-052). Clearing
--   member_id when a member leaves is still no change of the document (Entscheidung 19).
-- * started_at is a real point in time: finite, from 2020 on (check), at most a day ahead
--   (trigger, like date), so no device shows "NaN" or cannot finish a training.
-- * exercises keep the limits of WorkoutSchema in packages/core (AC-051): ids as uuid, name 1..60,
--   Erfassungsart 1..40, rest 0..3600 s; repetitions and attempts whole 0..999, weight 0..1000 kg,
--   time whole 0..86400 s, distance 0..100000 m, the tick a point in time. A document the server
--   takes is one every device can read, so no device writes its exercises back empty (ADR-0024,
--   5). Unknown keys stay allowed with scalar values (Entscheidung 12).
--
-- Replaces three functions in place (same signatures); no column, grant or data changes. Every
-- stored row is checked below before the stricter rule applies.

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
         or (p_status = 'running' and p_duration_s is null and p_started_at is not null))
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

create or replace function private.guard_workout()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.date > (now() at time zone 'UTC')::date + 1
     or new.started_at > now() + interval '1 day' then
    raise exception 'invalid_workout' using errcode = '22023';
  end if;
  if tg_op = 'INSERT'
     or row(new.sport_key, new.name, new.date, new.status, new.started_at, new.duration_s, new.note,
            new.capture, new.exercises, new.edited_at)
        is distinct from row(old.sport_key, old.name, old.date, old.status, old.started_at, old.duration_s,
            old.note, old.capture, old.exercises, old.edited_at)
     or (new.member_id is not null and new.member_id is distinct from old.member_id) then
    new.updated_by := (select auth.uid());
  end if;
  new.edited_at := least(new.edited_at, now());
  return new;
end
$$;

-- Every stored training must satisfy the stricter rule; a check constraint is not re-checked when
-- its function changes.
do $$
begin
  if exists (select 1 from public.workouts w
             where not private.workout_doc_valid(w.name, w.status, w.started_at, w.duration_s, w.note,
                                                 w.capture, w.exercises)) then
    raise exception 'workouts_training_guard: a stored training breaks the new limits';
  end if;
end
$$;
