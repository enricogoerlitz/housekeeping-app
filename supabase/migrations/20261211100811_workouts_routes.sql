-- Spec 0144 "Sport: Bouldern, Klettern und Matte". Additive (expand only): one column with a default,
-- its check, two column grants; guard_workout and save_workout are replaced in place (same
-- signatures, otherwise unchanged from 20261211063758 of spec 0140). Released app versions do not
-- read workouts (Sport collects on feat/sport). Existing rows get an empty list, so the new check
-- holds for them.
--
-- * workouts.routes: the Routen of a training as one jsonb array (Entscheidung 1), at most 100:
--   {id, grade?, color?, name?, attempts, result?}; unknown keys only with scalar values; at most
--   32 KB. The limits are those of WorkoutRouteSchema in packages/core (sport/route-schema.ts), so
--   every device can read what the server takes (spec 0132, Entscheidung 33: first the migration,
--   then the app).
-- * save_workout reads `routes`: the key missing keeps the stored Routen (an app version without
--   them, or a document stored in an offline queue before it, AC-004); null empties them (AC-038).
-- * guard_workout counts routes as content: changed Routen set updated_by (AC-037).

alter table public.workouts add column routes jsonb not null default '[]'::jsonb;

-- AC-002: the shape and limits of the Routen.
create function private.workout_routes_valid(p_routes jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  c_uuid constant text :=
    '^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}'
    '|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$';
  c_grade constant text := '^(1[0-2]|[1-9])([a-cA-C]\+?|[+-])?$';
  c_key constant text := '^[a-z_]{1,20}$';
  -- The Notiz rule of 20261211030603 (control, invisible and direction-changing characters), with
  -- the line break: a name is one line.
  c_not_in_name constant text := '[' || chr(1) || '-' || chr(31) || chr(127) || '-' || chr(159)
    || chr(173) || chr(1564) || chr(6158) || chr(8203) || '-' || chr(8207) || chr(8232) || '-'
    || chr(8238) || chr(8288) || '-' || chr(8303) || chr(65279) || ']';
  v_route jsonb;
  v_key text;
  v_value jsonb;
  v_ok boolean;
begin
  if jsonb_typeof(p_routes) is distinct from 'array' or jsonb_array_length(p_routes) > 100
     or octet_length(p_routes::text) > 32768 then
    return false;
  end if;
  for v_route in select r.value from jsonb_array_elements(p_routes) r loop
    if jsonb_typeof(v_route) <> 'object' or not (v_route ? 'id') or not (v_route ? 'attempts') then
      return false;
    end if;
    for v_key, v_value in select kv.key, kv.value from jsonb_each(v_route) kv loop
      v_ok := case v_key
        when 'id' then jsonb_typeof(v_value) = 'string' and (v_value #>> '{}') ~ c_uuid
        when 'grade' then jsonb_typeof(v_value) = 'string' and (v_value #>> '{}') ~ c_grade
        when 'color' then jsonb_typeof(v_value) = 'string' and (v_value #>> '{}') ~ c_key
        when 'result' then jsonb_typeof(v_value) = 'string' and (v_value #>> '{}') ~ c_key
        when 'name' then jsonb_typeof(v_value) = 'string'
          and char_length(v_value #>> '{}') between 1 and 40
          and btrim(v_value #>> '{}') <> ''
          and (v_value #>> '{}') !~ c_not_in_name
        when 'attempts' then private.workout_int_between(v_value, 0, 999)
        else jsonb_typeof(v_value) not in ('object', 'array')
      end;
      if not v_ok then
        return false;
      end if;
    end loop;
  end loop;
  return true;
end
$$;

-- Check constraints run as the writing role.
grant execute on function private.workout_routes_valid(jsonb) to authenticated;

alter table public.workouts add constraint workouts_routes_valid check (private.workout_routes_valid(routes));

-- Members write the Routen directly as well (trust model of ADR-0011); RLS is that of 0111.
grant insert (routes) on public.workouts to authenticated;
grant update (routes) on public.workouts to authenticated;

-- Before insert or update: the rules of 20261211063758, and the Routen count as content of the
-- document for updated_by (AC-037).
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
            new.capture, new.exercises, new.edited_at, new.track, new.routes)
        is distinct from row(old.sport_key, old.name, old.date, old.status, old.started_at, old.duration_s,
            old.note, old.capture, old.exercises, old.edited_at, old.track, old.routes)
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
-- save_workout with the Routen (otherwise unchanged from 20261211063758 of spec 0140)
-- ---------------------------------------------------------------------------------------------

-- Saves a whole document (see 20261211022246, 20261211051400, 20261211062516, 20261211063758) and
-- its Routen `routes` (a list, or null for none; missing: unchanged, AC-004, AC-038).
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
  v_routes_given boolean;
  v_routes jsonb;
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
     or coalesce(jsonb_typeof(p_workout -> 'routes'), 'null') not in ('array', 'null')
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
     or v_status not in ('running', 'done', 'planned')
     or v_date > (now() at time zone 'UTC')::date + 1 + 365 * (v_status = 'planned')::integer
     or not private.is_sport_key(v_sport_key)
     or not private.workout_doc_valid(v_name, v_status, v_started_at, v_duration_s, v_note, v_capture, v_exercises)
     or not private.workout_track_valid(v_track)
     or not private.workout_routes_valid(v_routes)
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
            track = case when v_track_given then v_track else w.track end,
            routes = case when v_routes_given then v_routes else w.routes end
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
                                   occurrence_date, track, routes)
      values (v_id, p_household_id, v_member_id, v_sport_key, v_name, v_date, v_status, v_started_at,
              v_duration_s, v_note, v_capture, v_exercises, v_edited_at, v_plan_entry_id, v_series_id,
              v_occurrence_date, v_track, v_routes)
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
