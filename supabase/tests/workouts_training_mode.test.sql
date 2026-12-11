-- Spec 0132 "Sport: Trainingsmodus": a training is "läuft" (running, with a start, without a
-- duration) or "fertig" (done, with a duration); it carries the Mitschrift (capture); the database
-- checks the shape of the exercises (Entscheidung 13) and sets updated_by itself (Entscheidung 19).
-- Negative tests: invalid documents through save_workout and written directly, a forged
-- updated_by, a foreign household, signed out.
begin;
\ir _helpers.psql
select plan(64);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
grant execute on function tests.fx(text) to anon, authenticated;

insert into fx (key, id) values
  ('enrico', tests.create_user('sport0132-enrico@example.com', 'Sport0132 Enrico')),
  ('nadja', tests.create_user('sport0132-nadja@example.com', 'Sport0132 Nadja')),
  ('lea', tests.create_user('sport0132-lea@example.com', 'Sport0132 Lea')),
  ('ben', tests.create_user('sport0132-ben@example.com', 'Sport0132 Ben'));
insert into fx (key, id) values
  ('home', tests.create_household('Sport0132 Zuhause', array[tests.fx('enrico'), tests.fx('nadja'), tests.fx('lea')])),
  ('other', tests.create_household('Sport0132 Andere', array[tests.fx('ben')]));
insert into fx (key) values ('run'), ('old'), ('bad'), ('direct'), ('lea_run'), ('loose'), ('edge');

-- One exercise "Bankdrücken" with two sets, the first ticked off.
create function tests.bench() returns jsonb language sql stable
as $$
  select jsonb_build_array(jsonb_build_object(
    'id', '11111111-1111-4111-8111-111111111111', 'exerciseId', null, 'name', 'Bankdrücken',
    'logType', 'weight_reps', 'restS', 90,
    'sets', jsonb_build_array(
      jsonb_build_object('id', '22222222-2222-4222-8222-222222222222', 'reps', 8, 'weightKg', 75,
                         'doneAt', now() - interval '40 minutes'),
      jsonb_build_object('id', '33333333-3333-4333-8333-333333333333', 'reps', 6, 'weightKg', 77.5))))
$$;
-- A valid running document of "home" for Enrico, started an hour ago; p_set overrides keys.
create function tests.running(p_key text, p_set jsonb default '{}') returns jsonb language sql stable
as $$
  select jsonb_build_object(
    'id', tests.fx(p_key), 'household_id', tests.fx('home'), 'member_id', tests.fx('enrico'),
    'sport_key', 'strength', 'name', 'Sport0132 Oberkörper', 'date', current_date,
    'status', 'running', 'started_at', now() - interval '1 hour', 'duration_s', null,
    'note', null, 'capture', E'bank 2x8 75\nrudern 3x12 50', 'exercises', tests.bench(),
    'edited_at', now() - interval '50 minutes') || p_set
$$;
create function tests.save(p_household text, p_doc jsonb) returns text language sql
as $$ select public.save_workout(tests.fx(p_household), p_doc, false) $$;
create function tests.save_sql(p_household text, p_doc jsonb) returns text language sql stable
as $$ select format('select public.save_workout(%L, %L::jsonb, false)', tests.fx(p_household), p_doc) $$;
-- A direct insert (PostgREST) of a training with the given extra columns.
create function tests.insert_sql(p_key text, p_columns text, p_values text) returns text language sql stable
as $$
  select format(
    'insert into public.workouts (id, household_id, member_id, sport_key, date, edited_at, %s) '
    'values (%L, %L, %L, ''strength'', current_date, now(), %s)',
    p_columns, tests.fx(p_key), tests.fx('home'), tests.fx('enrico'), p_values)
$$;
create function tests.w(p_key text) returns public.workouts language sql stable
as $$ select w from public.workouts w where w.id = tests.fx(p_key) $$;
grant execute on function tests.bench(), tests.running(text, jsonb), tests.save(text, jsonb),
  tests.save_sql(text, jsonb), tests.insert_sql(text, text, text), tests.w(text) to anon, authenticated;

-- ===================== Columns (Daten) =====================
select has_column('public', 'workouts', 'status', 'Entscheidung 1: workouts has status');
select has_column('public', 'workouts', 'started_at', 'Entscheidung 1: workouts has started_at');
select has_column('public', 'workouts', 'capture', 'Entscheidung 18: the Mitschrift is workouts.capture');
select has_column('public', 'workouts', 'updated_by', 'Entscheidung 19: workouts has updated_by');
select col_is_null('public', 'workouts', 'duration_s', 'Entscheidung 1: a running training has no duration');
select col_default_is('public', 'workouts', 'status', 'done', 'Daten: existing trainings are done');
select is(
  (select c.confdeltype::text from pg_catalog.pg_constraint c
   where c.conrelid = 'public.workouts'::regclass and c.contype = 'f'
     and c.confrelid = 'public.profiles'::regclass),
  'n', 'Entscheidung 19: updated_by points to profiles and is cleared when the profile goes');
select hasnt_function('private', 'workout_fields_valid', 'Daten: workouts_doc_valid replaces workout_fields_valid');
select ok(not has_column_privilege('authenticated', 'public.workouts', 'updated_by', 'INSERT'),
  'AC-052: members cannot insert updated_by');
select ok(not has_column_privilege('authenticated', 'public.workouts', 'updated_by', 'UPDATE'),
  'AC-052: members cannot update updated_by');
select ok(has_column_privilege('authenticated', 'public.workouts', 'status', 'UPDATE')
          and has_column_privilege('authenticated', 'public.workouts', 'started_at', 'INSERT')
          and has_column_privilege('authenticated', 'public.workouts', 'capture', 'UPDATE'),
  'Daten: members may write status, started_at and capture');

-- ===================== A running training, then done (REQ-001, REQ-010) =====================
select tests.authenticate_as(tests.fx('enrico'));
select is(tests.save('home', tests.running('run')), 'saved', 'AC-001: a running training is saved');
select is(
  (select jsonb_build_object('status', w.status, 'duration_s', w.duration_s, 'started_at', w.started_at,
     'capture', w.capture, 'exercises', w.exercises) from tests.w('run') w),
  jsonb_build_object('status', 'running', 'duration_s', null, 'started_at', now() - interval '1 hour',
     'capture', E'bank 2x8 75\nrudern 3x12 50', 'exercises', tests.bench()),
  'AC-001, AC-035: … with its state, start, Mitschrift and sets');
select is((tests.w('run')).updated_by, tests.fx('enrico'), 'AC-052: … and updated_by is the caller');
select is(tests.save('home', tests.running('run', jsonb_build_object('status', 'done', 'duration_s', 3300,
    'note', 'Schulter ok', 'edited_at', now() - interval '5 minutes'))), 'saved',
  'AC-038: "Fertig" saves the training as done with its duration');
select is((select (w.status, w.duration_s, w.note)::text from tests.w('run') w), ('done', 3300, 'Schulter ok')::text,
  'AC-038: … it is done with 55 min and the note');
select is(tests.save('home', jsonb_build_object(
    'id', tests.fx('old'), 'household_id', tests.fx('home'), 'member_id', tests.fx('enrico'),
    'sport_key', 'tennis', 'name', null, 'date', current_date, 'duration_s', 5400, 'note', null,
    'exercises', '[]'::jsonb, 'edited_at', now() - interval '1 hour')), 'saved',
  'Risiken: a document in the format of spec 0111 (no status, start, Mitschrift) still saves');
select is((select (w.status, w.started_at, w.capture)::text from tests.w('old') w),
  ('done', null::timestamptz, null::text)::text, 'Risiken: … as a done training without start and Mitschrift');
select is(tests.save('home', tests.running('loose', jsonb_build_object('exercises', jsonb_build_array(
    jsonb_build_object('id', gen_random_uuid(), 'name', 'Latzug', 'targetReps', 12, 'sets', jsonb_build_array(
      jsonb_build_object('id', gen_random_uuid(), 'reps', 12, 'targetWeightKg', 57.5))))))), 'saved',
  'AC-054, Entscheidung 12: unknown scalar fields at exercise and set are kept');
select is(tests.save('home', tests.running('edge', jsonb_build_object('capture', repeat('x', 3999) || E'\n'))),
  'saved', 'AC-051: a Mitschrift of 4000 characters with a line break is allowed');

-- ===================== Invalid documents through save_workout (AC-051) =====================
select throws_ok(tests.save_sql('home', tests.running('bad', '{"started_at": null}')),
  '22023', 'invalid_workout', 'AC-051: running without a start is refused');
select throws_ok(tests.save_sql('home', tests.running('bad', '{"duration_s": 600}')),
  '22023', 'invalid_workout', 'AC-051: running with a duration is refused');
select throws_ok(tests.save_sql('home', tests.running('bad', '{"status": "done"}')),
  '22023', 'invalid_workout', 'AC-051: done without a duration is refused');
select throws_ok(tests.save_sql('home', tests.running('bad', '{"status": "done"}') - 'duration_s'),
  '22023', 'invalid_workout', 'AC-051: done with the duration missing is refused');
select throws_ok(tests.save_sql('home', tests.running('bad', '{"status": "planned"}')),
  '22023', 'invalid_workout', 'AC-051: an unknown state is refused');
select throws_ok(tests.save_sql('home', tests.running('bad', '{"started_at": "gestern"}')),
  '22023', 'invalid_workout', 'AC-051: a start that is no time is refused');
select throws_ok(tests.save_sql('home', tests.running('bad', jsonb_build_object('capture', repeat('x', 4001)))),
  '22023', 'invalid_workout', 'AC-051: a Mitschrift of 4001 characters is refused');
select throws_ok(tests.save_sql('home', tests.running('bad', jsonb_build_object('capture', 'a' || chr(7) || 'b'))),
  '22023', 'invalid_workout', 'AC-051: a control character in the Mitschrift is refused');
select throws_ok(tests.save_sql('home', tests.running('bad', jsonb_build_object('exercises', jsonb_build_array(
    jsonb_build_object('id', gen_random_uuid(), 'name', 'Bankdrücken', 'sets',
      (select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'reps', 8)) from generate_series(1, 51))))))),
  '22023', 'invalid_workout', 'AC-051: an exercise with 51 sets is refused');
select throws_ok(tests.save_sql('home', tests.running('bad', jsonb_build_object('exercises', jsonb_build_array(
    jsonb_build_object('id', gen_random_uuid(), 'name', 'Bankdrücken', 'sets', jsonb_build_array(
      jsonb_build_object('id', gen_random_uuid(), 'reps', jsonb_build_object('a', 1)))))))),
  '22023', 'invalid_workout', 'AC-051: a set with an object as value is refused');
select throws_ok(tests.save_sql('home', tests.running('bad', '{"exercises": ["Bankdrücken"]}')),
  '22023', 'invalid_workout', 'AC-051: an exercise that is no object is refused');
select throws_ok(tests.save_sql('home', tests.running('bad', jsonb_build_object('exercises', jsonb_build_array(
    jsonb_build_object('id', gen_random_uuid(), 'name', 'Bankdrücken', 'tags', '[[1]]'::jsonb, 'sets', '[]'::jsonb))))),
  '22023', 'invalid_workout', 'AC-051: a nested array in a field of an exercise is refused');
select throws_ok(tests.save_sql('home', tests.running('bad', jsonb_build_object('exercises', jsonb_build_array(
    jsonb_build_object('id', gen_random_uuid(), 'name', 'Bankdrücken'))))),
  '22023', 'invalid_workout', 'AC-051: an exercise without sets is refused');
select throws_ok(tests.save_sql('home', tests.running('bad', jsonb_build_object('exercises', jsonb_build_array(
    jsonb_build_object('id', gen_random_uuid(), 'name', 'Bankdrücken', 'sets', '["8x75"]'::jsonb))))),
  '22023', 'invalid_workout', 'AC-051: a set that is no object is refused');
-- The 64 KB of spec 0111 (exactly 65,536 bytes with a note of 25 characters) count the Mitschrift too.
select throws_ok(tests.save_sql('home', tests.running('bad', jsonb_build_object('note', repeat('x', 25),
    'capture', 'x', 'exercises',
    (select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'name', repeat('x', 1165), 'sets',
       jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'reps', 8, 'weightKg', 60))))
     from generate_series(1, 50))))),
  '22023', 'invalid_workout', 'AC-051: the Mitschrift counts into the 64 KB');
select is((select count(*)::int from public.workouts where id = tests.fx('bad')), 0, 'AC-051: nothing was saved');

-- ===================== Invalid documents written directly (check constraint) =====================
select throws_ok(tests.insert_sql('direct', 'status, duration_s', '''running'', null'),
  '23514', null, 'AC-051: running without a start is refused when written directly');
select throws_ok(tests.insert_sql('direct', 'status, started_at, duration_s', '''running'', now(), 600'),
  '23514', null, 'AC-051: running with a duration is refused when written directly');
select throws_ok(tests.insert_sql('direct', 'status, duration_s', '''done'', null'),
  '23514', null, 'AC-051: done without a duration is refused when written directly');
select throws_ok(tests.insert_sql('direct', 'status, started_at, capture', format('''running'', now(), %L', repeat('x', 4001))),
  '23514', null, 'AC-051: a Mitschrift of 4001 characters is refused when written directly');
select throws_ok(tests.insert_sql('direct', 'status, started_at, exercises', format('''running'', now(), %L::jsonb',
    jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'name', 'Bankdrücken', 'sets',
      (select jsonb_agg(jsonb_build_object('id', gen_random_uuid())) from generate_series(1, 51)))))),
  '23514', null, 'AC-051: 51 sets are refused when written directly');
select throws_ok(tests.insert_sql('direct', 'status, started_at, exercises', format('''running'', now(), %L::jsonb',
    jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'name', 'Bankdrücken', 'sets',
      jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'weightKg', '[75]'::jsonb)))))),
  '23514', null, 'AC-051: a set with an array as value is refused when written directly');
select lives_ok(tests.insert_sql('direct', 'status, started_at, capture', '''running'', now(), ''Sport0132'''),
  'AC-051: a valid running training may be written directly');

-- ===================== updated_by (AC-052, Entscheidung 19) =====================
select is((tests.w('direct')).updated_by, tests.fx('enrico'), 'AC-052: a direct insert gets the caller as updated_by');
select tests.authenticate_as(tests.fx('nadja'));
select is(tests.save('home', tests.running('run', jsonb_build_object('status', 'done', 'duration_s', 3360,
    'updated_by', tests.fx('enrico'), 'edited_at', now() - interval '1 minute'))), 'saved',
  'AC-052: Nadja changes Enrico''s training, the document claims Enrico');
select is((tests.w('run')).updated_by, tests.fx('nadja'), 'AC-052: … updated_by is Nadja');
select is(tests.save('home', tests.running('run', jsonb_build_object('status', 'done', 'duration_s', 60,
    'edited_at', now() - interval '2 hours'))), 'stale', 'AC-052: an older document is stale');
select tests.authenticate_as(tests.fx('enrico'));
select is(tests.save('home', tests.running('run', jsonb_build_object('status', 'done', 'duration_s', 60,
    'edited_at', now() - interval '2 hours'))), 'stale', 'AC-052: … also from Enrico');
select is((tests.w('run')).updated_by, tests.fx('nadja'), 'AC-052: … and a stale save leaves updated_by');
select throws_ok(format('update public.workouts set updated_by = %L where id = %L', tests.fx('lea'), tests.fx('run')),
  '42501', null, 'AC-052: a member cannot write updated_by directly');
select is(tests.affected(format('update public.workouts set duration_s = 3420, edited_at = now() where id = %L',
    tests.fx('run'))), 1, 'AC-052: Enrico changes the training directly');
select is((tests.w('run')).updated_by, tests.fx('enrico'), 'AC-052: … and updated_by becomes Enrico');

-- A member leaves: her training loses its person, not its updated_by.
select tests.authenticate_as(tests.fx('lea'));
select is(tests.save('home', tests.running('lea_run', jsonb_build_object('member_id', tests.fx('lea')))), 'saved',
  'Entscheidung 19: Lea starts a training');
select tests.clear_authentication();
delete from public.household_members where household_id = tests.fx('home') and profile_id = tests.fx('lea');
select is((select (w.member_id, w.updated_by)::text from tests.w('lea_run') w), (null::uuid, tests.fx('lea'))::text,
  'Entscheidung 19: after leaving the training has no person but keeps updated_by');

-- ===================== Foreign household and signed out (AC-053) =====================
select tests.authenticate_as(tests.fx('ben'));
select is((select count(*)::int from public.workouts where id = tests.fx('direct')), 0,
  'AC-053: a member of another household does not see a running training');
select throws_ok(tests.save_sql('home', tests.running('direct', jsonb_build_object('member_id', tests.fx('ben'),
    'edited_at', now()))), '42501', 'not_member', 'AC-053: … cannot save it');
select throws_ok(format('select public.delete_workout(%L, %L, now())', tests.fx('home'), tests.fx('direct')),
  '42501', 'not_member', 'AC-053: … cannot delete it');
select is(tests.affected(format('update public.workouts set status = ''done'', duration_s = 600 where id = %L',
    tests.fx('direct'))), 0, 'AC-053: … cannot change it directly');
select tests.authenticate_as_anon();
select throws_ok('select * from public.workouts', '42501', null, 'AC-053: anon cannot read workouts');
select throws_ok(tests.save_sql('home', tests.running('direct')), '42501', null, 'AC-053: anon cannot save');
select throws_ok(format('select public.delete_workout(%L, %L, now())', tests.fx('home'), tests.fx('direct')),
  '42501', null, 'AC-053: anon cannot delete');
select tests.clear_authentication();
select is((select (w.status, w.member_id)::text from tests.w('direct') w), ('running', tests.fx('enrico'))::text,
  'AC-053: the running training is untouched');

-- ===================== Sync and existing rows =====================
select tests.authenticate_as(tests.fx('nadja'));
select is(
  (select jsonb_build_object('status', e ->> 'status', 'capture', e ->> 'capture', 'updated_by', e ->> 'updated_by')
   from jsonb_array_elements(
     public.sync_pull(jsonb_build_object('households', jsonb_build_object(tests.fx('home'),
       jsonb_build_object('full', true))))
     -> 'households' -> tests.fx('home')::text -> 'rows' -> 'workouts') e
   where e ->> 'id' = tests.fx('direct')::text),
  jsonb_build_object('status', 'running', 'capture', 'Sport0132', 'updated_by', tests.fx('enrico')::text),
  'AC-036 (0111): sync_pull carries state, Mitschrift and updated_by to the other devices');
select tests.clear_authentication();
select is((select count(*)::int from public.workouts w
           where not private.workout_doc_valid(w.name, w.status, w.started_at, w.duration_s, w.note, w.capture,
                                               w.exercises)), 0,
  'Risiken: every stored training is valid under the new rule');

select * from finish();
rollback;
