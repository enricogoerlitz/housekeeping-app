-- Spec 0223 "Gemeinsames Training: Sätze gehen nicht verloren" (ADR-0024, Nachtrag 2026-12-23).
-- Additive: save_workout is replaced in place (same signature, still security invoker; grants and
-- policies stay), otherwise unchanged from 20261211144310 of spec 0148. No column, no sync change.
-- * New optional key `base_edited_at` in the document: the edited_at of the state the device built
--   on; null: it knows of no training with this id. Only that state is replaced, else `stale`: the
--   device pulls, merges and saves again (packages/core/src/sport/merge-workout.ts).
-- * The key missing (an app version before this, an entry already waiting on a device): the rule of
--   spec 0111, the later edited_at wins as a whole.
-- * Before this migration the function ignored the key, so app and database may arrive in any order.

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
  v_base_given boolean;
  v_base_edited_at timestamptz;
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
     or coalesce(jsonb_typeof(p_workout -> 'base_edited_at'), 'null') not in ('string', 'null')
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
    v_base_edited_at := (p_workout ->> 'base_edited_at')::timestamptz;
  exception when others then
    raise exception 'invalid_workout' using errcode = '22023';
  end;
  v_sport_key := p_workout ->> 'sport_key';
  v_name := p_workout ->> 'name';
  v_note := p_workout ->> 'note';
  v_capture := p_workout ->> 'capture';
  v_status := coalesce(p_workout ->> 'status', 'done');
  v_exercises := coalesce(p_workout -> 'exercises', '[]'::jsonb);
  -- Spec 0223: null says „no training there yet“, a missing key is a device without the rule.
  v_base_given := p_workout ? 'base_edited_at';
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
        -- Rules 2 and 3: with a base (spec 0223) only the state the device built on is replaced; the
        -- comparison is in the update itself, so nobody saves in between. Without one the later
        -- change wins as a whole. No link keys or no track key: no change.
        update public.workouts w
        set member_id = v_member_id, sport_key = v_sport_key, name = v_name, date = v_date,
            status = v_status, duration_s = v_duration_s, note = v_note,
            capture = v_capture, exercises = v_exercises,
            -- Always later than the state it replaces, also from a clock behind (0223).
            edited_at = case when v_base_given
              then greatest(v_edited_at, w.edited_at + interval '1 microsecond') else v_edited_at end,
            plan_entry_id = case when v_link_given then v_plan_entry_id else w.plan_entry_id end,
            series_id = case when v_link_given then v_series_id else w.series_id end,
            occurrence_date = case when v_link_given then v_occurrence_date else w.occurrence_date end,
            track = case when v_track_given then v_track else w.track end,
            routes = case when v_routes_given then v_routes else w.routes end,
            -- Spec 0143, Entscheidung 2: null keeps the stored group and origin.
            group_id = coalesce(v_group_id, w.group_id),
            copied_from_id = coalesce(v_copied_from_id, w.copied_from_id)
        where w.id = v_id and w.household_id = p_household_id
          and case when v_base_given then w.edited_at = v_base_edited_at else w.edited_at < v_edited_at end;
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
