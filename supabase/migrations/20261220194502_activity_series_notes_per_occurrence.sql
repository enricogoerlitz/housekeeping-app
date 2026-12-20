-- Spec 0162 "Notiz je Serientermin". Expand and migrate (rule 30-database); the contract step (drop
-- activity_series.notes) follows in a later release (Entscheidung 4).
--
-- * activity_series_notes: the Notiz of one Termin of a series, keyed by the series and the Termin's
--   own day (on_date, the day the rule gives it; a moved Termin keeps it, REQ-001). One per Termin.
--   The same text rules as meal_plan_entries.notes, at most 20 000 characters (REQ-004). Goes with
--   its series (composite foreign key, so a series of another household is never a target). The day
--   is never patched; series_id is, so "Serie bearbeiten" moves future Notizen to the new series of a
--   split (AC-005). Written through apply_changes; RLS, grants, sync triggers as every table.
-- * meal_plan_entries.notes and activity_series.notes: 1..20 000 characters instead of 1..1000
--   (Entscheidung 2). Widening only: every stored value still passes.
-- * The Notiz of every series moves once to its next Termin from the migration's day on, else to its
--   last one (Entscheidung 3); without any Termin it stays at the series. private.series_note_day
--   is the twin of seriesOccurrences / matchesRule in packages/core/src/activity-series.ts. Both
--   helpers stay (tested with an injected day) and are not executable by the API roles.
-- * Released app versions do not know the table; they still read and write activity_series.notes,
--   which stays in the allowlist and is no longer read by the new app.
-- * apply_changes and sync_pull get the table in the definition that is live (the pattern of
--   spec 0146 / 20261211100813_workout_templates.sql). Each step is idempotent.

-- ---------------------------------------------------------------------------------------------
-- 20 000 characters (REQ-004)
-- ---------------------------------------------------------------------------------------------

alter table public.meal_plan_entries
  drop constraint meal_plan_entries_notes_valid,
  add constraint meal_plan_entries_notes_valid check (
    char_length(notes) between 1 and 20000
    and notes !~ '[\u0001-\u0009\u000b-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]');

alter table public.activity_series
  drop constraint activity_series_notes_valid,
  add constraint activity_series_notes_valid check (
    char_length(notes) between 1 and 20000
    and notes !~ '[\u0001-\u0009\u000b-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]');

-- ---------------------------------------------------------------------------------------------
-- activity_series_notes (REQ-001)
-- ---------------------------------------------------------------------------------------------

create table public.activity_series_notes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  series_id uuid not null,
  on_date date not null
    constraint activity_series_notes_on_date_valid check (on_date between date '1900-01-01' and date '2999-12-31'),
  notes text not null
    constraint activity_series_notes_notes_valid check (
      char_length(notes) between 1 and 20000
      and notes !~ '[\u0001-\u0009\u000b-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint activity_series_notes_household_id_id_key unique (household_id, id),
  -- Also the index of the foreign key below (its columns lead).
  constraint activity_series_notes_one_per_occurrence unique (household_id, series_id, on_date),
  constraint activity_series_notes_series_fkey foreign key (household_id, series_id)
    references public.activity_series (household_id, id) on delete cascade
);

create index activity_series_notes_household_id_updated_at_idx
  on public.activity_series_notes (household_id, updated_at);

grant select, delete on public.activity_series_notes to authenticated;
grant insert (id, household_id, series_id, on_date, notes) on public.activity_series_notes to authenticated;
grant update (series_id, notes) on public.activity_series_notes to authenticated;
select private.attach_household_policies('public.activity_series_notes');
select private.attach_sync_triggers('public.activity_series_notes');

-- ---------------------------------------------------------------------------------------------
-- apply_changes: activity_series_notes in the allowlist (after the exceptions)
-- ---------------------------------------------------------------------------------------------

do $$
declare
  v_definition text := pg_catalog.pg_get_functiondef('public.apply_changes(uuid,jsonb)'::pg_catalog.regprocedure);
  v_marker constant text := '"trips":';
  v_entry constant text :=
    '"activity_series_notes": {"insert": ["id", "household_id", "series_id", "on_date", "notes"],'
    || E'\n                              "patch":  ["series_id", "notes"], "delete": true},\n    ';
begin
  if position('"activity_series_notes"' in v_definition) > 0 then
    return;
  end if;
  if (pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_marker, '')))
     / pg_catalog.length(v_marker) <> 1 then
    raise exception 'apply_changes: expected exactly one % in the allowlist', v_marker;
  end if;
  execute pg_catalog.replace(v_definition, v_marker, v_entry || v_marker);
end
$$;

-- ---------------------------------------------------------------------------------------------
-- sync_pull: activity_series_notes after the exceptions
-- ---------------------------------------------------------------------------------------------

do $$
declare
  v_definition text := pg_catalog.pg_get_functiondef('public.sync_pull(jsonb)'::pg_catalog.regprocedure);
  v_marker constant text := '''activity_series_exceptions''';
begin
  if position('''activity_series_notes''' in v_definition) > 0 then
    return;
  end if;
  if (pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_marker, '')))
     / pg_catalog.length(v_marker) <> 1 then
    raise exception 'sync_pull: expected exactly one % in the table list', v_marker;
  end if;
  execute pg_catalog.replace(v_definition, v_marker, v_marker || ', ''activity_series_notes''');
end
$$;

-- ---------------------------------------------------------------------------------------------
-- Moving the Notiz of every series to a Termin (REQ-002, Entscheidung 3)
-- ---------------------------------------------------------------------------------------------

-- Whether the rule gives a Termin on p_day, ignoring start and end (matchesRule).
create function private.series_rule_matches(p_rule jsonb, p_starts_on date, p_day date)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case p_rule ->> 'type'
    when 'weekly' then
      (p_rule -> 'weekdays') @> pg_catalog.to_jsonb(extract(isodow from p_day)::integer)
      and ((date_trunc('week', p_day)::date - date_trunc('week', p_starts_on)::date) / 7)
          % greatest((p_rule ->> 'every')::integer, 1) = 0
    when 'monthly' then
      extract(day from p_day)::integer = least(
        (p_rule ->> 'day')::integer,
        extract(day from date_trunc('month', p_day) + interval '1 month - 1 day')::integer)
    when 'monthlyWeekday' then
      extract(isodow from p_day)::integer = (p_rule ->> 'weekday')::integer
      and case (p_rule ->> 'ordinal')::integer
        when -1 then
          extract(day from p_day)::integer + 7
            > extract(day from date_trunc('month', p_day) + interval '1 month - 1 day')::integer
        else ceil(extract(day from p_day) / 7.0)::integer = (p_rule ->> 'ordinal')::integer
      end
    when 'yearly' then
      extract(month from p_day) = extract(month from p_starts_on)
      and (extract(day from p_day) = extract(day from p_starts_on)
           -- The 29th of February falls on the 28th in other years.
           or (extract(month from p_starts_on) = 2 and extract(day from p_starts_on) = 29
               and extract(day from p_day) = 28
               and extract(day from date_trunc('month', p_day) + interval '1 month - 1 day') = 28))
    else false
  end
$$;

-- The own day (on_date) of the Termin the series' Notiz moves to: the Termin standing next on or
-- after p_today, else the last one; null when the series has no Termin. Cancelled Termine are
-- skipped; a moved one counts by the day it stands on. The rule's days are searched up to 800 days
-- past p_today (as nextSeriesDay in core: a yearly Termin and "alle 52 Wochen" lie within).
create function private.series_note_day(p_series public.activity_series, p_today date)
returns date
language sql
stable
set search_path = ''
as $$
  with exceptions as (
    select x.on_date, x.moved_to
    from public.activity_series_exceptions x
    where x.household_id = p_series.household_id and x.series_id = p_series.id
  ),
  termine as (
    select d::date as on_date, d::date as stands_on
    from generate_series(
      p_series.starts_on::timestamp,
      least(p_series.ends_on, greatest(p_today, p_series.starts_on) + 800)::timestamp,
      interval '1 day') d
    where private.series_rule_matches(p_series.rule, p_series.starts_on, d::date)
      and not exists (select 1 from exceptions x where x.on_date = d::date)
    union all
    select x.on_date, x.moved_to
    from exceptions x
    where x.moved_to is not null
      and x.on_date >= p_series.starts_on
      and (p_series.ends_on is null or x.on_date <= p_series.ends_on)
      and private.series_rule_matches(p_series.rule, p_series.starts_on, x.on_date)
  )
  select coalesce(
    (select t.on_date from termine t where t.stands_on >= p_today order by t.stands_on, t.on_date limit 1),
    (select t.on_date from termine t order by t.stands_on desc, t.on_date desc limit 1))
$$;

-- Copies every series' Notiz to its Termin and clears it at the series only where it was copied.
-- p_today null = each household's own day (households.timezone). Returns how many moved. Running it
-- again moves nothing (no Notiz is left at those series).
create function private.move_series_notes(p_today date default null)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_moved integer;
begin
  with targets as (
    select s.household_id, s.id as series_id, s.notes,
           private.series_note_day(s, coalesce(p_today, (pg_catalog.now() at time zone h.timezone)::date)) as on_date
    from public.activity_series s
    join public.households h on h.id = s.household_id
    where s.notes is not null
  ),
  inserted as (
    insert into public.activity_series_notes (household_id, series_id, on_date, notes)
    select t.household_id, t.series_id, t.on_date, t.notes
    from targets t
    where t.on_date is not null
    on conflict (household_id, series_id, on_date) do nothing
    returning household_id, series_id
  )
  update public.activity_series s
  set notes = null
  from inserted i
  where s.household_id = i.household_id and s.id = i.series_id;
  get diagnostics v_moved = row_count;
  return v_moved;
end
$$;

revoke all on function private.series_rule_matches(jsonb, date, date) from public, anon, authenticated;
revoke all on function private.series_note_day(public.activity_series, date) from public, anon, authenticated;
revoke all on function private.move_series_notes(date) from public, anon, authenticated;

select private.move_series_notes();
