-- Spec 0132 "Sport: Trainingsmodus". A training is "läuft" or "fertig", carries the Mitschrift, and
-- the database checks the shape of its exercises and records who changed it last.
--
-- Additive except two relaxations: duration_s loses its "not null" (a running training has no
-- duration yet, Entscheidung 1), and the check workouts_fields_valid of 20261210214207 is replaced
-- by workouts_doc_valid (its old function is dropped; nothing else used it). No released app
-- version reads workouts yet (Sport collects on feat/sport), and every stored row is valid under
-- the new check: status defaults to 'done', and done rows have a duration.
--
-- * status 'running' | 'done' (default 'done'): running needs started_at and has no duration,
--   done has a duration of 60..86400 s (Entscheidung 1). 'planned' comes with phase 6 as a third
--   value in a later migration.
-- * started_at: when "Starten" was tapped on the device.
-- * capture: the Mitschrift (Entscheidung 18), null or 1..4000 characters, line breaks allowed,
--   no other control or invisible characters (the rule of the note).
-- * updated_by: who changed the training last (Entscheidung 19). Set by the trigger from
--   auth.uid() on insert and whenever edited_at changes, never from the document and without a
--   grant; a member leaving (the foreign key clears only member_id) keeps it. Cleared when the
--   profile goes.
-- * exercises: an array of at most 50 objects, each with "sets" as an array of at most 50
--   objects; the other values of an exercise and every value of a set are scalars (Entscheidung
--   13: no deeper nesting that would burden the other devices). Unknown keys are allowed, so a
--   newer app version's fields survive (Entscheidung 12). Name, note, Mitschrift and exercises
--   together at most 64 KB, as WorkoutSchema in packages/core counts them.
-- * save_workout reads the new keys status (missing: 'done'), started_at, capture and accepts a
--   null or missing duration_s; a document in the format of spec 0111 saves as before.

alter table public.workouts
  add column status text not null default 'done' constraint workouts_status_known check (status in ('running', 'done')),
  add column started_at timestamptz,
  add column capture text,
  add column updated_by uuid references public.profiles (id) on delete set null,
  alter column duration_s drop not null;

-- ---------------------------------------------------------------------------------------------
-- Rules of a document
-- ---------------------------------------------------------------------------------------------

-- The shape of exercises (Entscheidung 13).
create function private.workout_exercises_valid(p_exercises jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_exercise jsonb;
  v_set jsonb;
begin
  if jsonb_typeof(p_exercises) is distinct from 'array' or jsonb_array_length(p_exercises) > 50 then
    return false;
  end if;
  for v_exercise in select e.value from jsonb_array_elements(p_exercises) e loop
    if jsonb_typeof(v_exercise) <> 'object'
       or jsonb_typeof(v_exercise -> 'sets') is distinct from 'array'
       or jsonb_array_length(v_exercise -> 'sets') > 50 then
      return false;
    end if;
    if exists (select 1 from jsonb_each(v_exercise) kv
               where kv.key <> 'sets' and jsonb_typeof(kv.value) in ('object', 'array')) then
      return false;
    end if;
    for v_set in select s.value from jsonb_array_elements(v_exercise -> 'sets') s loop
      if jsonb_typeof(v_set) <> 'object'
         or exists (select 1 from jsonb_each(v_set) kv where jsonb_typeof(kv.value) in ('object', 'array')) then
        return false;
      end if;
    end loop;
  end loop;
  return true;
end
$$;

-- The whole document: name and note as in spec 0111, state with start and duration, Mitschrift,
-- exercises, and the 64 KB together.
create function private.workout_doc_valid(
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
grant execute on function private.workout_exercises_valid(jsonb) to authenticated;
grant execute on function private.workout_doc_valid(text, text, timestamptz, integer, text, text, jsonb)
  to authenticated;

alter table public.workouts drop constraint workouts_fields_valid;
alter table public.workouts add constraint workouts_doc_valid
  check (private.workout_doc_valid(name, status, started_at, duration_s, note, capture, exercises));
drop function private.workout_fields_valid(text, integer, text, jsonb);

-- Members write the new document fields directly as well (trust model of ADR-0011); updated_by
-- is the server's.
grant insert (status, started_at, capture) on public.workouts to authenticated;
grant update (status, started_at, capture) on public.workouts to authenticated;

-- Before insert or update: the rules of spec 0111, and updated_by from the caller whenever the
-- document changes (edited_at moves), not when only member_id is cleared by a member leaving.
create or replace function private.guard_workout()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.date > (now() at time zone 'UTC')::date + 1 then
    raise exception 'invalid_workout' using errcode = '22023';
  end if;
  if tg_op = 'INSERT' then
    new.updated_by := (select auth.uid());
  elsif new.edited_at is distinct from old.edited_at then
    new.updated_by := (select auth.uid());
  end if;
  new.edited_at := least(new.edited_at, now());
  return new;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- save_workout with the new fields (otherwise unchanged from 20261210214207)
-- ---------------------------------------------------------------------------------------------

-- Saves a whole document (snake_case keys as the columns: id, household_id (optional, must equal
-- p_household_id), member_id, sport_key, name, date "YYYY-MM-DD", status ('running' | 'done',
-- missing: 'done'), started_at, duration_s (null or missing only while running), note, capture,
-- exercises, edited_at). Other keys, updated_by among them, are ignored. Answers 'saved', 'stale'
-- or 'deleted' as before; the rule table and the permanent rejections are those of 20261210214207.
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
  exception when others then
    raise exception 'invalid_workout' using errcode = '22023';
  end;
  v_sport_key := p_workout ->> 'sport_key';
  v_name := p_workout ->> 'name';
  v_note := p_workout ->> 'note';
  v_capture := p_workout ->> 'capture';
  v_status := coalesce(p_workout ->> 'status', 'done');
  v_exercises := coalesce(p_workout -> 'exercises', '[]'::jsonb);
  if v_duration is not null then
    if not (v_duration between 60 and 86400 and v_duration = trunc(v_duration)) then
      raise exception 'invalid_workout' using errcode = '22023';
    end if;
    v_duration_s := v_duration::integer;
  end if;
  if v_id is null or v_date is null or v_edited_at is null
     or (v_household_id is not null and v_household_id <> p_household_id)
     or v_date > (now() at time zone 'UTC')::date + 1
     or not private.is_sport_key(v_sport_key)
     or v_status not in ('running', 'done')
     or not private.workout_doc_valid(v_name, v_status, v_started_at, v_duration_s, v_note, v_capture, v_exercises) then
    raise exception 'invalid_workout' using errcode = '22023';
  end if;
  -- AC-035 (0111): a clock ahead of the server never wins into the future.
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
      -- Rules 2 and 3: the later change wins as a whole.
      update public.workouts w
      set member_id = v_member_id, sport_key = v_sport_key, name = v_name, date = v_date,
          status = v_status, started_at = v_started_at, duration_s = v_duration_s, note = v_note,
          capture = v_capture, exercises = v_exercises, edited_at = v_edited_at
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
                                 duration_s, note, capture, exercises, edited_at)
    values (v_id, p_household_id, v_member_id, v_sport_key, v_name, v_date, v_status, v_started_at,
            v_duration_s, v_note, v_capture, v_exercises, v_edited_at)
    on conflict (id) do nothing;
    if found then
      return 'saved';
    end if;
    if not exists (select 1 from public.workouts w where w.id = v_id and w.household_id = p_household_id) then
      raise exception 'workout_id_taken' using errcode = '23505';
    end if;
  end loop;
end
$$;
