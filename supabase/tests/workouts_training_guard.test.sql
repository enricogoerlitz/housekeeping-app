-- Spec 0132, findings of the security check: updated_by follows every change of the document,
-- also a direct update without a new edited_at (AC-052); started_at is a real point in time; the
-- values of exercises and sets keep the limits of WorkoutSchema in packages/core (AC-051), so a
-- document the server takes is one every device can read (ADR-0024, 5).
begin;
\ir _helpers.psql
select plan(21);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
grant execute on function tests.fx(text) to anon, authenticated;

insert into fx (key, id) values
  ('enrico', tests.create_user('sport0132g-enrico@example.com', 'Sport0132 Enrico')),
  ('nadja', tests.create_user('sport0132g-nadja@example.com', 'Sport0132 Nadja'));
insert into fx (key, id) values
  ('home', tests.create_household('Sport0132 Zuhause', array[tests.fx('enrico'), tests.fx('nadja')]));
insert into fx (key) values ('run'), ('doc');

-- A valid running document of Enrico; p_set overrides keys, p_exercises the exercises.
create function tests.doc(p_key text, p_set jsonb default '{}', p_exercises jsonb default null)
returns jsonb language sql stable
as $$
  select jsonb_build_object(
    'id', tests.fx(p_key), 'household_id', tests.fx('home'), 'member_id', tests.fx('enrico'),
    'sport_key', 'strength', 'name', 'Sport0132 Oberkörper', 'date', current_date,
    'status', 'running', 'started_at', now() - interval '1 hour', 'duration_s', null,
    'note', null, 'capture', null,
    'exercises', coalesce(p_exercises, jsonb_build_array(jsonb_build_object(
      'id', '11111111-1111-4111-8111-111111111111', 'exerciseId', null, 'name', 'Bankdrücken',
      'logType', 'weight_reps', 'restS', 90, 'planned', 'x',
      'sets', jsonb_build_array(jsonb_build_object(
        'id', '22222222-2222-4222-8222-222222222222', 'reps', 8, 'weightKg', 77.5,
        'doneAt', '2026-12-11T18:52:00.000Z', 'plannedReps', 8))))),
    'edited_at', now() - interval '50 minutes') || p_set
$$;
-- One exercise whose key `p_key` is `p_value` (in the set when p_in_set).
create function tests.exercise_with(p_key text, p_value jsonb, p_in_set boolean default false)
returns jsonb language sql stable
as $$
  select jsonb_build_array(
    jsonb_build_object('id', '11111111-1111-4111-8111-111111111111', 'name', 'Bankdrücken',
      'sets', jsonb_build_array(jsonb_build_object('id', '22222222-2222-4222-8222-222222222222')
        || case when p_in_set then jsonb_build_object(p_key, p_value) else '{}'::jsonb end))
    || case when p_in_set then '{}'::jsonb else jsonb_build_object(p_key, p_value) end)
$$;
create function tests.save_sql(p_doc jsonb) returns text language sql stable
as $$ select format('select public.save_workout(%L, %L::jsonb, false)', tests.fx('home'), p_doc) $$;
grant execute on function tests.doc(text, jsonb, jsonb), tests.exercise_with(text, jsonb, boolean),
  tests.save_sql(jsonb) to anon, authenticated;

-- ===================== updated_by without a new edited_at (AC-052) =====================
select tests.authenticate_as(tests.fx('enrico'));
select is(public.save_workout(tests.fx('home'), tests.doc('run'), false), 'saved', 'Enrico starts a training');
select tests.authenticate_as(tests.fx('nadja'));
select is(tests.affected(format('update public.workouts set capture = ''Sport0132 von Nadja'' where id = %L',
    tests.fx('run'))), 1, 'AC-052: Nadja changes the Mitschrift directly, without edited_at');
select is((select updated_by from public.workouts where id = tests.fx('run')), tests.fx('nadja'),
  'AC-052: … updated_by is Nadja all the same');
select tests.authenticate_as(tests.fx('enrico'));
select is(tests.affected(format('update public.workouts set exercises = %L::jsonb where id = %L',
    tests.doc('run') -> 'exercises' || '[]'::jsonb, tests.fx('run'))), 1,
  'AC-052: an update that leaves the document as it is');
select is((select updated_by from public.workouts where id = tests.fx('run')), tests.fx('nadja'),
  'AC-052: … keeps updated_by');

-- ===================== started_at is a real point in time =====================
select throws_ok(tests.save_sql(tests.doc('doc', jsonb_build_object('started_at', 'infinity'))), '22023', 'invalid_workout',
  'started_at ''infinity'' is refused');
select throws_ok(tests.save_sql(tests.doc('doc', jsonb_build_object('started_at', '1900-01-01T00:00:00Z'))),
  '22023', 'invalid_workout', 'started_at in 1900 is refused');
select throws_ok(tests.save_sql(tests.doc('doc', jsonb_build_object('started_at', now() + interval '2 days'))),
  '22023', 'invalid_workout', 'started_at two days ahead is refused');

-- ===================== Limits of exercises and sets (AC-051) =====================
select throws_ok(tests.save_sql(tests.doc('doc', '{}', tests.exercise_with('reps', '5000', true))), '22023', 'invalid_workout',
  'AC-051: 5000 repetitions are refused');
select throws_ok(tests.save_sql(tests.doc('doc', '{}', tests.exercise_with('reps', '8.5', true))), '22023', 'invalid_workout',
  'AC-051: half a repetition is refused');
select throws_ok(tests.save_sql(tests.doc('doc', '{}', tests.exercise_with('weightKg', '1000.5', true))), '22023',
  'invalid_workout', 'AC-051: more than 1 000 kg are refused');
select throws_ok(tests.save_sql(tests.doc('doc', '{}', tests.exercise_with('doneAt', '"gestern"', true))), '22023',
  'invalid_workout', 'AC-051: a tick that is no point in time is refused');
select throws_ok(tests.save_sql(tests.doc('doc', '{}', tests.exercise_with('name', to_jsonb(repeat('x', 61))))),
  '22023', 'invalid_workout', 'AC-051: an exercise name of 61 characters is refused');
select throws_ok(tests.save_sql(tests.doc('doc', '{}', tests.exercise_with('restS', '3601'))), '22023', 'invalid_workout',
  'AC-051: a rest over an hour is refused');
select throws_ok(tests.save_sql(tests.doc('doc', '{}', tests.exercise_with('exerciseId', '"bank"'))), '22023', 'invalid_workout',
  'AC-051: a catalogue reference that is no uuid is refused');
select throws_ok(tests.save_sql(tests.doc('doc', '{}',
    jsonb_build_array(jsonb_build_object('id', 'abc', 'name', 'Bankdrücken', 'sets', '[]'::jsonb)))),
  '22023', 'invalid_workout', 'AC-051: an exercise id that is no uuid is refused');
select throws_ok(tests.save_sql(tests.doc('doc', '{}', tests.exercise_with('logType', to_jsonb(repeat('x', 41))))),
  '22023', 'invalid_workout', 'AC-051: an Erfassungsart of 41 characters is refused');
select throws_ok(format('update public.workouts set started_at = ''1900-01-01'' where id = %L', tests.fx('run')),
  '23514', null, 'started_at in 1900 written directly is refused');
select throws_ok(format('update public.workouts set exercises = %L::jsonb where id = %L',
    tests.exercise_with('reps', '5000', true), tests.fx('run')),
  '23514', null, 'AC-051: 5000 repetitions written directly are refused');
select is(public.save_workout(tests.fx('home'), tests.doc('doc'), false), 'saved',
  'AC-054: a document within the limits with unknown scalar fields is taken');
select is((select exercises -> 0 -> 'sets' -> 0 ->> 'plannedReps' from public.workouts where id = tests.fx('doc')),
  '8', 'AC-054: … and keeps them');

select tests.clear_authentication();
select * from finish();
rollback;
