-- Spec 0140 "Sport: Planen mit Soll und Ist": a training can be "geplant" (planned: no start, no
-- duration, a day up to a year ahead) and its sets carry a Soll (targetReps, targetWeightKg,
-- targetDurationS, targetDistanceM) within the limits of the Ist (REQ-001); an exercise of the
-- catalogue has its own step and rule of the Fortschreibung (REQ-007).
-- Negative tests: invalid documents through save_workout and written directly, a day too far
-- ahead, a foreign household, signed out, invalid catalogue values.
begin;
\ir _helpers.psql
select plan(41);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
grant execute on function tests.fx(text) to anon, authenticated;

insert into fx (key, id) values
  ('enrico', tests.create_user('sport0140-enrico@example.com', 'Sport0140 Enrico')),
  ('nadja', tests.create_user('sport0140-nadja@example.com', 'Sport0140 Nadja')),
  ('ben', tests.create_user('sport0140-ben@example.com', 'Sport0140 Ben'));
insert into fx (key, id) values
  ('home', tests.create_household('Sport0140 Zuhause', array[tests.fx('enrico'), tests.fx('nadja')])),
  ('other', tests.create_household('Sport0140 Fremd', array[tests.fx('ben')]));
insert into fx (key) values ('plan'), ('far'), ('bad'), ('direct'), ('done'), ('foreign'), ('ex'), ('ex2');

-- Bankdrücken with three Soll-Sätze 8 × 75 and no Ist.
create function tests.soll(p_set jsonb default '{}') returns jsonb language sql stable
as $$
  select jsonb_build_array(jsonb_build_object(
    'id', '11111111-1111-4111-8111-111111111111', 'exerciseId', null, 'name', 'Bankdrücken',
    'logType', 'weight_reps',
    'sets', jsonb_build_array(
      jsonb_build_object('id', '22222222-2222-4222-8222-222222222221', 'targetReps', 8, 'targetWeightKg', 75) || p_set,
      jsonb_build_object('id', '22222222-2222-4222-8222-222222222222', 'targetReps', 8, 'targetWeightKg', 75),
      jsonb_build_object('id', '22222222-2222-4222-8222-222222222223', 'targetDurationS', 60,
                         'targetDistanceM', 400.5))))
$$;
-- A valid planned document of "home" for Enrico, a week ahead; p_set overrides keys.
create function tests.planned(p_key text, p_set jsonb default '{}') returns jsonb language sql stable
as $$
  select jsonb_build_object(
    'id', tests.fx(p_key), 'household_id', tests.fx('home'), 'member_id', tests.fx('enrico'),
    'sport_key', 'strength', 'name', 'Sport0140 Oberkörper', 'date', current_date + 7,
    'status', 'planned', 'started_at', null, 'duration_s', null,
    'note', null, 'capture', null, 'exercises', tests.soll(),
    'edited_at', now() - interval '1 hour') || p_set
$$;
create function tests.save(p_household text, p_doc jsonb) returns text language sql
as $$ select public.save_workout(tests.fx(p_household), p_doc, false) $$;
create function tests.save_sql(p_household text, p_doc jsonb) returns text language sql stable
as $$ select format('select public.save_workout(%L, %L::jsonb, false)', tests.fx(p_household), p_doc) $$;
create function tests.insert_sql(p_key text, p_columns text, p_values text) returns text language sql stable
as $$
  select format(
    'insert into public.workouts (id, household_id, member_id, sport_key, edited_at, %s) '
    'values (%L, %L, %L, ''strength'', now(), %s)',
    p_columns, tests.fx(p_key), tests.fx('home'), tests.fx('enrico'), p_values)
$$;
create function tests.w(p_key text) returns public.workouts language sql stable
as $$ select w from public.workouts w where w.id = tests.fx(p_key) $$;
grant execute on function tests.soll(jsonb), tests.planned(text, jsonb), tests.save(text, jsonb),
  tests.save_sql(text, jsonb), tests.insert_sql(text, text, text), tests.w(text) to anon, authenticated;

-- ===================== A planned training (REQ-001) =====================
select tests.authenticate_as(tests.fx('enrico'));
select is(tests.save('home', tests.planned('plan')), 'saved', 'AC-001: a planned training a week ahead is saved');
select is(
  (select jsonb_build_object('status', w.status, 'started_at', w.started_at, 'duration_s', w.duration_s,
     'date', w.date, 'exercises', w.exercises) from tests.w('plan') w),
  jsonb_build_object('status', 'planned', 'started_at', null, 'duration_s', null, 'date', current_date + 7,
     'exercises', tests.soll()),
  'AC-001: … planned, without start and duration, with its Soll-Sätze');
select is(tests.save('home', tests.planned('far', jsonb_build_object('date', current_date + 366))), 'saved',
  'AC-002: a year ahead (UTC day + 366) is allowed');
select is(tests.save('home', tests.planned('done', jsonb_build_object('date', current_date - 3))), 'saved',
  'REQ-001: a plan of a past day (missed) is allowed');
select is(tests.save('home', tests.planned('plan', jsonb_build_object('status', 'running',
    'started_at', now() - interval '5 minutes', 'date', current_date,
    'edited_at', now() - interval '5 minutes'))), 'saved',
  'AC-009: starting it: running from now with today''s day');
select is((select (w.status, w.date)::text from tests.w('plan') w), ('running', current_date)::text,
  'AC-009: … it runs today');

-- ===================== Invalid planned documents through save_workout (AC-002, AC-003) =====================
select throws_ok(tests.save_sql('home', tests.planned('bad', jsonb_build_object('started_at', now()))),
  '22023', 'invalid_workout', 'AC-002: planned with a start is refused');
select throws_ok(tests.save_sql('home', tests.planned('bad', '{"duration_s": 3600}')),
  '22023', 'invalid_workout', 'AC-002: planned with a duration is refused');
select throws_ok(tests.save_sql('home', tests.planned('bad', jsonb_build_object('date', current_date + 368))),
  '22023', 'invalid_workout', 'AC-002: a plan more than a year ahead is refused');
select throws_ok(tests.save_sql('home', tests.planned('bad', jsonb_build_object('exercises', tests.soll('{"targetReps": 1000}')))),
  '22023', 'invalid_workout', 'AC-002: Soll repetitions 1000 are refused');
select throws_ok(tests.save_sql('home', tests.planned('bad', jsonb_build_object('exercises', tests.soll('{"targetReps": 7.5}')))),
  '22023', 'invalid_workout', 'AC-002: Soll repetitions that are not whole are refused');
select throws_ok(tests.save_sql('home', tests.planned('bad', jsonb_build_object('exercises', tests.soll('{"targetWeightKg": -5}')))),
  '22023', 'invalid_workout', 'AC-002: a Soll weight of −5 is refused');
select throws_ok(tests.save_sql('home', tests.planned('bad', jsonb_build_object('exercises', tests.soll('{"targetWeightKg": "75"}')))),
  '22023', 'invalid_workout', 'AC-002: a Soll weight as text is refused');
select throws_ok(tests.save_sql('home', tests.planned('bad', jsonb_build_object('exercises', tests.soll('{"targetDurationS": 86401}')))),
  '22023', 'invalid_workout', 'AC-002: a Soll time over a day is refused');
select throws_ok(tests.save_sql('home', tests.planned('bad', jsonb_build_object('exercises', tests.soll('{"targetDistanceM": 100001}')))),
  '22023', 'invalid_workout', 'AC-002: a Soll distance over 100 km is refused');
select throws_ok(tests.save_sql('home', tests.planned('bad', jsonb_build_object('status', 'done',
    'duration_s', 3600, 'date', current_date + 2))),
  '22023', 'invalid_workout', 'AC-003: a finished training the day after tomorrow is still refused');
select throws_ok(tests.save_sql('home', tests.planned('bad', jsonb_build_object('status', 'running',
    'started_at', now(), 'date', current_date + 2))),
  '22023', 'invalid_workout', 'AC-003: a running training the day after tomorrow is still refused');
select throws_ok(tests.save_sql('home', tests.planned('bad', '{"status": "geplant"}')),
  '22023', 'invalid_workout', 'AC-002: an unknown state is still refused');
select is((select count(*)::int from public.workouts where id = tests.fx('bad')), 0, 'AC-002: nothing was saved');

-- ===================== Written directly (check constraint and trigger) =====================
select throws_ok(tests.insert_sql('direct', 'date, status, started_at', 'current_date + 1, ''planned'', now()'),
  '23514', null, 'AC-002: planned with a start is refused when written directly');
select throws_ok(tests.insert_sql('direct', 'date, status, duration_s', 'current_date + 1, ''planned'', 600'),
  '23514', null, 'AC-002: planned with a duration is refused when written directly');
select throws_ok(tests.insert_sql('direct', 'date, status', 'current_date + 368, ''planned'''),
  '22023', 'invalid_workout', 'AC-002: a plan more than a year ahead is refused when written directly');
select throws_ok(tests.insert_sql('direct', 'date, status, exercises', format('current_date + 1, ''planned'', %L::jsonb',
    tests.soll('{"targetWeightKg": 1000.5}'))),
  '23514', null, 'AC-002: a Soll weight over 1000 kg is refused when written directly');
select throws_ok(tests.insert_sql('direct', 'date, status, duration_s', 'current_date + 2, ''done'', 600'),
  '22023', 'invalid_workout', 'AC-003: a finished training the day after tomorrow is refused when written directly');
select lives_ok(tests.insert_sql('direct', 'date, status', 'current_date + 30, ''planned'''),
  'AC-001: a valid planned training may be written directly');

-- ===================== Tenancy (AC-004) =====================
select tests.authenticate_as(tests.fx('nadja'));
select is((select count(*)::int from public.workouts where id = tests.fx('far')), 1,
  'AC-004: Nadja sees Enrico''s planned training');
select tests.authenticate_as(tests.fx('ben'));
select is((select count(*)::int from public.workouts where id in (tests.fx('far'), tests.fx('done'))), 0,
  'AC-004: a member of another household sees no planned training');
select throws_ok(tests.save_sql('home', tests.planned('foreign')),
  '42501', 'not_member', 'AC-004: … and cannot plan one in a foreign household');
select tests.clear_authentication();
select throws_ok(tests.save_sql('home', tests.planned('foreign')),
  '42501', null, 'AC-004: signed out nobody plans a training');

-- ===================== Step and rule per exercise (REQ-007) =====================
select tests.authenticate_as(tests.fx('enrico'));
select col_default_is('public', 'exercises', 'progression_rule', 'increase',
  'Entscheidung 4: an exercise increases by default');
insert into public.exercises (id, household_id, name, name_key, log_type, progression_step, progression_rule)
values (tests.fx('ex'), tests.fx('home'), 'Sport0140 Bank', 'sport0140 bank', 'weight_reps', 1.25, 'hold');
select is((select (e.progression_step, e.progression_rule)::text from public.exercises e where e.id = tests.fx('ex')),
  (1.25, 'hold')::text, 'AC-023, AC-024: a member sets the step and the rule of an exercise');
select is(tests.affected(format('update public.exercises set progression_step = null, progression_rule = %L where id = %L',
    'increase', tests.fx('ex'))), 1, 'AC-023: … and changes them back to the standard');
-- The app writes the catalogue on the diff path: apply_changes must let both columns through.
select lives_ok(format('select public.apply_changes(%L, %L)', tests.fx('home'), jsonb_build_array(
    jsonb_build_object('kind', 'insert', 'table', 'exercises', 'row', jsonb_build_object(
      'id', tests.fx('ex2'), 'name', 'Sport0140 Kniebeuge', 'name_key', 'sport0140 kniebeuge',
      'aliases', '{}'::text[], 'body_parts', array['legs'], 'log_type', 'weight_reps',
      'progression_step', 2.5, 'progression_rule', 'hold')))),
  'AC-023: the app creates an exercise with step and rule through apply_changes');
select is((select (e.progression_step, e.progression_rule)::text from public.exercises e where e.id = tests.fx('ex2')),
  (2.5, 'hold')::text, 'AC-023: … with both values');
select lives_ok(format('select public.apply_changes(%L, %L)', tests.fx('home'), jsonb_build_array(
    jsonb_build_object('kind', 'patch', 'table', 'exercises', 'id', tests.fx('ex2'), 'changes',
      jsonb_build_object('progression_step', 1.25, 'progression_rule', 'increase')))),
  'AC-023: the app changes step and rule through apply_changes');
select is((select (e.progression_step, e.progression_rule)::text from public.exercises e where e.id = tests.fx('ex2')),
  (1.25, 'increase')::text, 'AC-023: … to the new values');
select throws_ok(format('update public.exercises set progression_step = 0 where id = %L', tests.fx('ex')),
  '23514', null, 'AC-025: a step of 0 is refused');
select throws_ok(format('update public.exercises set progression_step = -1 where id = %L', tests.fx('ex')),
  '23514', null, 'AC-025: a step of −1 is refused');
select throws_ok(format('update public.exercises set progression_step = 1001 where id = %L', tests.fx('ex')),
  '23514', null, 'AC-025: a step of 1001 is refused');
select throws_ok(format('update public.exercises set progression_rule = %L where id = %L', 'auto', tests.fx('ex')),
  '23514', null, 'AC-025: an unknown rule is refused');
select tests.authenticate_as(tests.fx('ben'));
select is(tests.affected(format('update public.exercises set progression_step = 5 where id = %L', tests.fx('ex'))), 0,
  'AC-025: a member of another household cannot change the step');

select * from finish();
rollback;
