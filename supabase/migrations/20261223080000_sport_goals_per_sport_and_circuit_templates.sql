-- Spec 0234 "Sport: Laufziele und Zirkel überall". Additive (expand only); v2026.12.19 keeps working.
--
-- * sport_goals.sport_key: a Häufigkeits- or Mengenziel may count one Sportart only; null counts all
--   of them, as every goal so far does.
-- * sport_goals.kind 'distance' ("Strecke in Zeit", "5 km unter 25:00"): a Sportart, distance_m, the
--   time in seconds as target, and a last day. A released app skips a kind it does not know
--   (toSportGoal), so it needs no table of its own.
-- * circuit_templates: the Vorlagen of the Zirkel-Timer belong to the household. Every member reads,
--   changes and deletes every one; the server sets created_by, which is cleared when the person leaves
--   or deletes her account (composite foreign key). A name exists once per household, so two devices
--   that take over the same template at the same moment leave no double.
-- * apply_changes and sync_pull are changed in the definition that is live (the pattern of spec 0142),
--   because parallel specs redefine them too. Each step is idempotent.

-- ---------------------------------------------------------------------------------------------
-- sport_goals
-- ---------------------------------------------------------------------------------------------

alter table public.sport_goals
  add column sport_key text constraint sport_goals_sport_key_valid check (private.is_sport_key(sport_key)),
  add column distance_m integer constraint sport_goals_distance_m_valid check (distance_m between 100 and 1000000);

alter table public.sport_goals
  drop constraint sport_goals_kind_valid,
  drop constraint sport_goals_shared_valid,
  drop constraint sport_goals_kind_shape,
  add constraint sport_goals_kind_valid check (kind in ('frequency', 'amount', 'performance', 'distance')),
  -- A shared goal belongs to the household: only a Häufigkeits- or Mengenziel.
  add constraint sport_goals_shared_valid
    check (not shared or (member_id is null and kind in ('frequency', 'amount'))),
  -- coalesce: a missing value makes the case null, which a check would let pass.
  add constraint sport_goals_kind_shape check (coalesce(
    case kind
      when 'frequency' then
        period in ('week', 'month') and metric is null and exercise_id is null and exercise_name is null
        and distance_m is null
        and target = trunc(target) and target >= 1 and target <= case period when 'week' then 14 else 60 end
      when 'amount' then
        period is not null and exercise_id is null and exercise_name is null and distance_m is null
        and ((metric = 'km' and target between 1 and 9999) or (metric = 'hours' and target between 0.5 and 2000))
      when 'distance' then
        period is null and metric is null and exercise_id is null and exercise_name is null
        and sport_key is not null and distance_m is not null and ends_on is not null
        and target = trunc(target) and target between 60 and 86400
      else
        period is null and exercise_id is not null and exercise_name is not null and ends_on is not null
        and sport_key is null and distance_m is null
        and ((metric = 'weight' and target between 1 and 1000)
             or (metric = 'reps' and target = trunc(target) and target between 1 and 999)
             or (metric = 'time' and target = trunc(target) and target between 1 and 86400))
    end, false));

grant insert (sport_key, distance_m) on public.sport_goals to authenticated;
grant update (sport_key, distance_m) on public.sport_goals to authenticated;

-- ---------------------------------------------------------------------------------------------
-- circuit_templates
-- ---------------------------------------------------------------------------------------------

-- Names by station, from station 1; an empty one means none. Limits as in the app (CIRCUIT_LIMITS).
create function private.circuit_station_names_valid(p_names text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(pg_catalog.array_ndims(p_names), 1) = 1
     and pg_catalog.cardinality(p_names) <= 30
     and not exists (
       select 1 from pg_catalog.unnest(p_names) as station (name)
       where station.name is null or pg_catalog.char_length(station.name) > 40 or station.name ~ '[[:cntrl:]]'
     )
$$;
revoke all on function private.circuit_station_names_valid(text[]) from public, anon;
grant execute on function private.circuit_station_names_valid(text[]) to authenticated;

create table public.circuit_templates (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  created_by uuid,
  name text not null constraint circuit_templates_name_valid
    check (btrim(name) <> '' and char_length(name) <= 40 and name !~ '[[:cntrl:]]'),
  rounds integer not null constraint circuit_templates_rounds_valid check (rounds between 1 and 99),
  stations integer not null constraint circuit_templates_stations_valid check (stations between 1 and 30),
  work_s integer not null constraint circuit_templates_work_s_valid check (work_s between 5 and 3600),
  rest_s integer not null constraint circuit_templates_rest_s_valid check (rest_s between 0 and 3600),
  round_rest_s integer not null constraint circuit_templates_round_rest_s_valid check (round_rest_s between 0 and 3600),
  countdown_s integer not null constraint circuit_templates_countdown_s_valid check (countdown_s between 0 and 60),
  station_names text[] not null default '{}' constraint circuit_templates_station_names_valid
    check (private.circuit_station_names_valid(station_names)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint circuit_templates_household_id_id_key unique (household_id, id),
  constraint circuit_templates_created_by_fkey foreign key (household_id, created_by)
    references public.household_members (household_id, profile_id) on delete set null (created_by)
);

create index circuit_templates_household_id_updated_at_idx on public.circuit_templates (household_id, updated_at);
-- The member's leaving (foreign key).
create index circuit_templates_created_by_idx on public.circuit_templates (household_id, created_by);
create unique index circuit_templates_household_id_name_key
  on public.circuit_templates (household_id, lower(btrim(name)));

-- Before insert: the creator is the signed-in caller, whatever the client sent. Without a user
-- (seed, maintenance as postgres) the given value stays.
create function private.circuit_templates_set_created_by()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.created_by := coalesce(auth.uid(), new.created_by);
  return new;
end
$$;

create trigger circuit_templates_set_created_by before insert on public.circuit_templates
  for each row execute function private.circuit_templates_set_created_by();

alter table public.circuit_templates enable row level security;
grant select, delete on public.circuit_templates to authenticated;
grant insert (id, household_id, name, rounds, stations, work_s, rest_s, round_rest_s, countdown_s, station_names,
              created_by)
  on public.circuit_templates to authenticated;
grant update (name, rounds, stations, work_s, rest_s, round_rest_s, countdown_s, station_names)
  on public.circuit_templates to authenticated;
create policy circuit_templates_select on public.circuit_templates for select to authenticated
  using (household_id in (select private.my_household_ids()));
create policy circuit_templates_insert on public.circuit_templates for insert to authenticated
  with check (household_id in (select private.my_household_ids()));
create policy circuit_templates_update on public.circuit_templates for update to authenticated
  using (household_id in (select private.my_household_ids()))
  with check (household_id in (select private.my_household_ids()));
create policy circuit_templates_delete on public.circuit_templates for delete to authenticated
  using (household_id in (select private.my_household_ids()));
select private.attach_sync_triggers('public.circuit_templates');

-- ---------------------------------------------------------------------------------------------
-- apply_changes: the two columns of sport_goals, and circuit_templates
-- ---------------------------------------------------------------------------------------------

do $$
declare
  v_definition text := pg_catalog.pg_get_functiondef('public.apply_changes(uuid,jsonb)'::pg_catalog.regprocedure);
  v_marker constant text := '"activity_series":';
  v_entry constant text :=
    '"circuit_templates": {"insert": ["id", "household_id", "name", "rounds", "stations", "work_s", "rest_s",'
    || E'\n                                     "round_rest_s", "countdown_s", "station_names", "created_by"],'
    || E'\n                          "patch":  ["name", "rounds", "stations", "work_s", "rest_s", "round_rest_s",'
    || E'\n                                     "countdown_s", "station_names"], "delete": true},\n    ';
  v_goals text;
  v_goals_new text;
begin
  if position('"circuit_templates"' in v_definition) = 0 then
    if (pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_marker, '')))
       / pg_catalog.length(v_marker) <> 1 then
      raise exception 'apply_changes: expected exactly one % in the allowlist', v_marker;
    end if;
    v_definition := pg_catalog.replace(v_definition, v_marker, v_entry || v_marker);
  end if;
  v_goals := pg_catalog.substring(v_definition, '"sport_goals":[^}]*\}');
  if v_goals is null then
    raise exception 'apply_changes: expected sport_goals in the allowlist';
  end if;
  if position('"distance_m"' in v_goals) = 0 then
    v_goals_new := pg_catalog.replace(v_goals, '"exercise_name"', '"exercise_name", "sport_key", "distance_m"');
    -- Once in "insert", once in "patch".
    if (pg_catalog.length(v_goals_new) - pg_catalog.length(v_goals)) <> 2 * pg_catalog.length(', "sport_key", "distance_m"') then
      raise exception 'apply_changes: expected "exercise_name" twice at sport_goals';
    end if;
    v_definition := pg_catalog.replace(v_definition, v_goals, v_goals_new);
  end if;
  execute v_definition;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- sync_pull: circuit_templates after workout_templates
-- ---------------------------------------------------------------------------------------------

do $$
declare
  v_definition text := pg_catalog.pg_get_functiondef('public.sync_pull(jsonb)'::pg_catalog.regprocedure);
  v_marker constant text := '''workout_templates''';
begin
  if position('''circuit_templates''' in v_definition) > 0 then
    return;
  end if;
  if (pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_marker, '')))
     / pg_catalog.length(v_marker) <> 1 then
    raise exception 'sync_pull: expected exactly one % in the table list', v_marker;
  end if;
  execute pg_catalog.replace(v_definition, v_marker, v_marker || ', ''circuit_templates''');
end
$$;
