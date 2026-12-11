-- contract: exercises.progression_step und progression_rule entfallen mit dem Knopf „+2,5 kg“ (Spec 0157), Sport ist noch nicht produktiv, keine App liest diese Spalten, die Mindestversion bleibt; min_app_version: 2026.12.1
-- Spec 0157 "Sport: Feinschliff", REQ-001, REQ-002: the button „+2,5 kg“ on an exercise is gone, and
-- with it the only use of „Steigern um“ and „Fortschreibung“ of the catalogue (spec 0140, REQ-007).
--
-- Destructive on purpose: Sport is not released (no exercises migration of spec 0140 is on main),
-- so no app version reads or writes these columns; expand → migrate → contract applies to released
-- versions only.
--
-- * exercises.progression_step and progression_rule are dropped, with their checks and grants.
-- * apply_changes: the two columns leave the exercises allowlist of the live definition (patched
--   in place like 20261211100813, so later allowlist entries stay).

alter table public.exercises
  drop column progression_step,
  drop column progression_rule;

-- Patch the live definition instead of a full copy: later migrations (20261211100813
-- workout_templates) extended the allowlist in place, a copy of an older body would drop them.
do $$
declare
  v_definition text := pg_catalog.pg_get_functiondef('public.apply_changes(uuid,jsonb)'::pg_catalog.regprocedure);
  v_pattern constant text := ',\s*"progression_step", "progression_rule"\]';
  v_found int := (select pg_catalog.count(*) from pg_catalog.regexp_matches(v_definition, v_pattern, 'g'));
begin
  if v_found = 0 then
    return;
  end if;
  if v_found <> 2 then
    raise exception 'apply_changes: expected the progression columns twice (insert, patch), found %', v_found;
  end if;
  execute pg_catalog.regexp_replace(v_definition, v_pattern, ']', 'g');
end
$$;

-- Unchanged: no released app reads exercises' progression (Sport is not in production yet).
create or replace function public.min_app_version()
returns text
language sql
stable
set search_path = ''
as $$
  select '2026.12.1'::text
$$;
