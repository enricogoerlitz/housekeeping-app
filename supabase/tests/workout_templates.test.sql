-- Spec 0142 "Sport: Vorlagen": workout_templates. A template belongs to the household; every member
-- reads, changes and deletes every template (Entscheidung 1); the server sets who created it; name
-- and exercises change, sport and creator never (Entscheidung 5). Negative tests: foreign
-- household, signed out, invalid values, a forged creator, moving to another household.
begin;
\ir _helpers.psql
select plan(52);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
grant execute on function tests.fx(text) to anon, authenticated;

insert into fx (key, id) values
  ('enrico', tests.create_user('enrico@example.com', 'Enrico')),
  ('nadja', tests.create_user('nadja@example.com', 'Nadja')),
  ('lea', tests.create_user('lea@example.com', 'Lea')),
  ('ben', tests.create_user('ben@example.com', 'Ben'));
insert into fx (key, id) values
  ('home', tests.create_household('Enrico & Nadja', array[tests.fx('enrico'), tests.fx('nadja'), tests.fx('lea')])),
  ('other', tests.create_household('B', array[tests.fx('ben')]));
insert into fx (key) values ('iso'), ('upper'), ('legs'), ('lea_t'), ('ex'), ('set');

-- Bankdrücken 1 × Soll 8 × 75 as the app writes it.
create function tests.bench() returns jsonb language sql stable
as $$ select jsonb_build_array(jsonb_build_object('id', tests.fx('ex'), 'exerciseId', null, 'name', 'Bankdrücken',
  'logType', 'weight_reps', 'sets', jsonb_build_array(jsonb_build_object('id', tests.fx('set'), 'targetReps', 8,
  'targetWeightKg', 75)))) $$;
create function tests.ops_sql(p_ops jsonb) returns text language sql stable
as $$ select format('select public.apply_changes(%L, %L)', tests.fx('home'), p_ops) $$;
-- A direct insert of a template "Oberkörper A" in "home" (p_set overrides columns).
create function tests.t_sql(p_set jsonb) returns text language sql stable
as $$ select format(
  'insert into public.workout_templates (id, household_id, name, sport_key, exercises) '
  'select id, household_id, name, sport_key, exercises from jsonb_populate_record(null::public.workout_templates, %L::jsonb)',
  jsonb_build_object('id', gen_random_uuid(), 'household_id', tests.fx('home'), 'name', 'Oberkörper A',
    'sport_key', 'strength', 'exercises', tests.bench()) || p_set) $$;
grant execute on function tests.bench(), tests.ops_sql(jsonb), tests.t_sql(jsonb) to anon, authenticated;

select has_table('public', 'workout_templates', 'REQ-008: a template is a row of workout_templates');

-- ===================== Isolation: foreign household, signed out (AC-028) =====================
select * from tests.tenant_isolation('workout_templates',
  jsonb_build_object('id', tests.fx('iso'), 'household_id', tests.fx('home'), 'name', 'Iso',
    'sport_key', 'strength', 'exercises', tests.bench()),
  jsonb_build_object('name', 'Iso 2'),
  tests.fx('enrico'), tests.fx('ben'));

-- ===================== Saving, reading, changing through apply_changes (AC-001, AC-009, AC-010, AC-030) =====================
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.ops_sql(jsonb_build_array(
  jsonb_build_object('kind', 'insert', 'table', 'workout_templates', 'row', jsonb_build_object(
    'id', tests.fx('upper'), 'name', 'Oberkörper A', 'sport_key', 'strength', 'exercises', tests.bench(),
    'created_by', tests.fx('nadja'))))),
  'AC-001: Enrico saves "Oberkörper A" through apply_changes');
select is((select created_by from public.workout_templates where id = tests.fx('upper')), tests.fx('enrico'),
  'AC-030: the server sets the creator, a forged created_by is overwritten');
select tests.authenticate_as(tests.fx('nadja'));
select is((select name from public.workout_templates where id = tests.fx('upper')), 'Oberkörper A',
  'Entscheidung 1: Nadja reads Enrico''s template');
select lives_ok(tests.ops_sql(jsonb_build_array(jsonb_build_object('kind', 'patch', 'table', 'workout_templates',
    'id', tests.fx('upper'), 'changes', jsonb_build_object('name', 'Oberkörper B',
      'exercises', tests.bench() || jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'name', 'Latzug',
        'sets', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'targetReps', 12, 'targetWeightKg', 50))))))
  )), 'AC-009, AC-010: Nadja renames it and adds Latzug 12 × 50');
select is((select jsonb_array_length(exercises) from public.workout_templates where id = tests.fx('upper')), 2,
  'AC-009: the template has two exercises');
select is((select created_by from public.workout_templates where id = tests.fx('upper')), tests.fx('enrico'),
  'AC-030: Enrico stays the creator');

-- ===================== Nobody changes sport, creator or household (AC-028, AC-030) =====================
select throws_ok(format('update public.workout_templates set sport_key = %L where id = %L', 'running',
    tests.fx('upper')), '42501', null, 'Entscheidung 5: the sport never changes (no grant)');
select throws_ok(format('update public.workout_templates set created_by = %L where id = %L', tests.fx('nadja'),
    tests.fx('upper')), '42501', null, 'AC-030: the creator never changes (no grant)');
select throws_ok(format('update public.workout_templates set household_id = %L where id = %L', tests.fx('other'),
    tests.fx('upper')), '42501', null, 'AC-028: a template never moves to another household');
select throws_ok(tests.ops_sql(jsonb_build_array(jsonb_build_object('kind', 'patch', 'table', 'workout_templates',
    'id', tests.fx('upper'), 'changes', jsonb_build_object('sport_key', 'running')))), '22023', 'invalid_change',
  'Entscheidung 5: apply_changes refuses to patch the sport');
select throws_ok(tests.ops_sql(jsonb_build_array(jsonb_build_object('kind', 'insert', 'table', 'workout_templates',
    'row', jsonb_build_object('id', gen_random_uuid(), 'household_id', tests.fx('other'), 'name', 'X',
      'sport_key', 'strength', 'exercises', '[]'::jsonb)))),
  '22023', 'invalid_change', 'AC-028: apply_changes refuses a row for another household');

-- ===================== Foreign household and signed out through apply_changes (AC-028) =====================
select tests.authenticate_as(tests.fx('ben'));
select throws_ok(tests.ops_sql(jsonb_build_array(jsonb_build_object('kind', 'patch', 'table', 'workout_templates',
    'id', tests.fx('upper'), 'changes', jsonb_build_object('name', 'Ben')))), '42501', 'not_member',
  'AC-028: Ben cannot change the template through apply_changes');
select is(tests.affected(format('select 1 from public.workout_templates where id = %L', tests.fx('upper'))), 0,
  'AC-028: Ben sees no template of the household');
select tests.clear_authentication();
set local role anon;
select throws_ok(format('select 1 from public.workout_templates where id = %L', tests.fx('upper')), '42501', null,
  'AC-028: signed out nobody reads templates');
select throws_ok(tests.ops_sql('[]'::jsonb), '42501', null, 'AC-028: signed out nobody calls apply_changes');
reset role;

-- ===================== Invalid values (AC-004, AC-029) =====================
select tests.authenticate_as(tests.fx('enrico'));
select throws_ok(tests.t_sql(jsonb_build_object('name', '')), '23514', null, 'AC-004: an empty name is refused');
select throws_ok(tests.t_sql(jsonb_build_object('name', '   ')), '23514', null, 'AC-004: only spaces are refused');
select throws_ok(tests.t_sql(jsonb_build_object('name', repeat('x', 81))), '23514', null,
  'AC-004: 81 characters are refused');
select lives_ok(tests.t_sql(jsonb_build_object('id', tests.fx('legs'), 'name', repeat('x', 80))),
  'AC-004: 80 characters are allowed');
select throws_ok(tests.t_sql(jsonb_build_object('name', E'Ober\u0007')), '23514', null,
  'AC-004: a control character is refused');
select throws_ok(tests.t_sql(jsonb_build_object('name', null)), '23502', null, 'AC-004: a name is required');
select throws_ok(tests.t_sql(jsonb_build_object('sport_key', 'quidditch')), '23514', null,
  'AC-029: an unknown sport is refused');
select throws_ok(tests.t_sql(jsonb_build_object('exercises', '"Bankdrücken"'::jsonb)), '23514', null,
  'AC-029: exercises as text are refused');
select throws_ok(tests.t_sql(jsonb_build_object('exercises',
    (select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'name', 'Ü', 'sets', '[]'::jsonb))
     from generate_series(1, 51)))), '23514', null, 'AC-029: 51 exercises are refused');
select throws_ok(tests.t_sql(jsonb_build_object('exercises', jsonb_build_array(jsonb_build_object(
    'id', gen_random_uuid(), 'name', 'Bank', 'sets', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(),
    'reps', 1000)))))), '23514', null,
  'AC-029: 1 000 repetitions are refused (spec 0148: the Soll keys are gone, the value is limited)');
select throws_ok(tests.t_sql(jsonb_build_object('exercises', jsonb_build_array(jsonb_build_object(
    'id', gen_random_uuid(), 'name', 'Bank', 'note', repeat('x', 70000), 'sets', '[]'::jsonb)))), '23514', null,
  'AC-029: more than 64 KiB are refused');

-- ===================== updated_at, tombstones and sync_pull (AC-011, AC-031) =====================
select tests.clear_authentication();
alter table public.workout_templates disable trigger workout_templates_set_timestamps;
update public.workout_templates set updated_at = now() - interval '1 day' where id = tests.fx('upper');
alter table public.workout_templates enable trigger workout_templates_set_timestamps;
select tests.authenticate_as(tests.fx('enrico'));
update public.workout_templates set name = 'Oberkörper A' where id = tests.fx('upper');
select is((select updated_at from public.workout_templates where id = tests.fx('upper')), now(),
  'AC-031: the server sets updated_at on every change');
select ok(
  (public.sync_pull(jsonb_build_object('households', jsonb_build_object(tests.fx('home')::text, '{}'::jsonb)))
     -> 'households' -> tests.fx('home')::text -> 'rows' -> 'workout_templates') @> jsonb_build_array(
     jsonb_build_object('id', tests.fx('upper'), 'name', 'Oberkörper A')),
  'AC-031: sync_pull delivers workout_templates');
select lives_ok(tests.ops_sql(jsonb_build_array(jsonb_build_object('kind', 'delete', 'table', 'workout_templates',
    'id', tests.fx('upper')))), 'AC-011: Enrico deletes the template');
select is((select count(*)::int from public.deleted_records
           where table_name = 'workout_templates' and record_id = tests.fx('upper')::text), 1,
  'AC-031: the deletion leaves a tombstone');
select ok(
  (public.sync_pull(jsonb_build_object('households', jsonb_build_object(tests.fx('home')::text, '{}'::jsonb)))
     -> 'households' -> tests.fx('home')::text -> 'tombstones') @> jsonb_build_array(
     jsonb_build_object('table', 'workout_templates', 'id', tests.fx('upper'))),
  'AC-031: sync_pull delivers the deletion');
select lives_ok(tests.ops_sql(jsonb_build_array(jsonb_build_object('kind', 'insert', 'table', 'workout_templates',
    'row', jsonb_build_object('id', tests.fx('upper'), 'name', 'Oberkörper A', 'sport_key', 'strength',
      'exercises', tests.bench())))),
  'AC-011: "Rückgängig" inserts it again with the same id');

-- ===================== A member leaves (REQ-008) =====================
select tests.authenticate_as(tests.fx('lea'));
select lives_ok(tests.t_sql(jsonb_build_object('id', tests.fx('lea_t'), 'name', 'Leas Plan')),
  'REQ-008: Lea saves a template');
select tests.clear_authentication();
delete from public.household_members where household_id = tests.fx('home') and profile_id = tests.fx('lea');
select is((select created_by from public.workout_templates where id = tests.fx('lea_t')), null,
  'REQ-008: when Lea leaves, her template stays without a creator');
select tests.authenticate_as(tests.fx('nadja'));
select is(tests.affected(format('update public.workout_templates set name = %L where id = %L', 'Plan',
    tests.fx('lea_t'))), 1, 'Entscheidung 1: a former member''s template stays the household''s');

-- ===================== Grants =====================
select ok(not has_table_privilege('anon', 'public.workout_templates', 'select'),
  'AC-028: anon has no grant on workout_templates');

select * from finish();
rollback;
