-- Spec 0161 "Sport: Bouldern als Verlauf, Laufen auf einen Blick". Additive (expand only): the two
-- check functions of a training's Strecke and Routen are replaced in place (same signatures); no
-- column, grant, policy or sync change. Until now the new keys passed as unknown scalars; now they
-- have limits, the same as WorkoutTrackSchema (sport/track-schema.ts) and WorkoutRouteSchema
-- (sport/route-schema.ts) in packages/core (Entscheidung 6):
-- * track.watts: average power, whole watts 0..2000;
-- * track.strideCm: measured stride length, whole centimetres 30..300;
-- * track.goal: the run's goal as free text, 1..80 characters, one line, not blank;
-- * a route's note: 1..120 characters, one line, not blank.
-- Existing rows are not re-checked by create or replace; no released app wrote these keys.

create or replace function private.workout_track_valid(p_track jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  -- The Notiz rule of 20261211030603 (control, invisible and direction-changing characters), with
  -- the line break: a goal is one line.
  c_not_in_line constant text := '[' || chr(1) || '-' || chr(31) || chr(127) || '-' || chr(159)
    || chr(173) || chr(1564) || chr(6158) || chr(8203) || '-' || chr(8207) || chr(8232) || '-'
    || chr(8238) || chr(8288) || '-' || chr(8303) || chr(65279) || ']';
  v_key text;
  v_value jsonb;
  v_split jsonb;
  v_ok boolean;
begin
  if p_track is null then
    return true;
  end if;
  if jsonb_typeof(p_track) <> 'object' or octet_length(p_track::text) > 16384 then
    return false;
  end if;
  for v_key, v_value in select kv.key, kv.value from jsonb_each(p_track) kv loop
    v_ok := case v_key
      when 'distanceM' then private.workout_int_between(v_value, 1, 1000000)
      when 'intensity' then jsonb_typeof(v_value) = 'string' and (v_value #>> '{}') ~ '^[a-z0-9_]{1,20}$'
      when 'avgHr' then private.workout_int_between(v_value, 20, 250)
      when 'maxHr' then private.workout_int_between(v_value, 20, 250)
      when 'elevationM' then private.workout_int_between(v_value, 0, 10000)
      when 'kcal' then private.workout_int_between(v_value, 0, 20000)
      when 'cadence' then private.workout_int_between(v_value, 0, 400)
      when 'watts' then private.workout_int_between(v_value, 0, 2000)
      when 'strideCm' then private.workout_int_between(v_value, 30, 300)
      when 'goal' then jsonb_typeof(v_value) = 'string'
        and char_length(v_value #>> '{}') between 1 and 80
        and btrim(v_value #>> '{}') <> ''
        and (v_value #>> '{}') !~ c_not_in_line
      when 'splits' then jsonb_typeof(v_value) = 'array' and jsonb_array_length(v_value) <= 100
      else jsonb_typeof(v_value) not in ('object', 'array')
    end;
    if not v_ok then
      return false;
    end if;
  end loop;
  for v_split in select s.value from jsonb_array_elements(coalesce(p_track -> 'splits', '[]'::jsonb)) s loop
    if jsonb_typeof(v_split) <> 'object' or not (v_split ? 'distanceM') or not (v_split ? 'durationS') then
      return false;
    end if;
    for v_key, v_value in select kv.key, kv.value from jsonb_each(v_split) kv loop
      v_ok := case v_key
        when 'distanceM' then private.workout_int_between(v_value, 1, 100000)
        when 'durationS' then private.workout_int_between(v_value, 1, 86400)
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

create or replace function private.workout_routes_valid(p_routes jsonb)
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
        when 'note' then jsonb_typeof(v_value) = 'string'
          and char_length(v_value #>> '{}') between 1 and 120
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
