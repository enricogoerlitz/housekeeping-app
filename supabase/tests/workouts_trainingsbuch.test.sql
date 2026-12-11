-- Spec 0148 "Sport: Trainingsseite als Trainingsbuch": no running training any more (status only
-- 'planned' | 'done', no started_at, duration optional at both, a day up to a year ahead at both,
-- REQ-001), a Notiz at a set and an exercise and „Zusatzgewicht“ (REQ-002).
-- Negative tests: 'running', an invalid Notiz through save_workout and written directly, a day too
-- far ahead, a foreign household, signed out.
begin;
\ir _helpers.psql
select plan(19);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
grant execute on function tests.fx(text) to anon, authenticated;

insert into fx (key, id) values
  ('enrico', tests.create_user('sport0148-enrico@example.com', 'Sport0148 Enrico')),
  ('ben', tests.create_user('sport0148-ben@example.com', 'Sport0148 Ben'));
insert into fx (key, id) values
  ('home', tests.create_household('Sport0148 Zuhause', array[tests.fx('enrico')])),
  ('other', tests.create_household('Sport0148 Fremd', array[tests.fx('ben')]));
insert into fx (key) values ('book'), ('plan'), ('direct'), ('foreign');

-- Bankdrücken with a ticked set with a Notiz, an open planned set, the exercise's Notiz and
-- „Zusatzgewicht“; p_set and p_exercise override keys of the first set and of the exercise.
create function tests.book_exercises(p_set jsonb default '{}', p_exercise jsonb default '{}')
returns jsonb language sql stable
as $$
  select jsonb_build_array(jsonb_build_object(
    'id', '11111111-1111-4111-8111-111111111111', 'exerciseId', null, 'name', 'Bankdrücken',
    'logType', 'reps', 'addedWeight', true, 'note', 'eng greifen',
    'sets', jsonb_build_array(
      jsonb_build_object('id', '22222222-2222-4222-8222-222222222221', 'reps', 10, 'weightKg', 20,
                         'doneAt', '2026-12-11T18:00:00Z', 'note', 'Schulter zwickt') || p_set,
      jsonb_build_object('id', '22222222-2222-4222-8222-222222222222', 'reps', 8, 'weightKg', 50)))
    || p_exercise)
$$;
create function tests.book(p_key text, p_doc jsonb default '{}') returns jsonb language sql stable
as $$
  select jsonb_build_object(
    'id', tests.fx(p_key), 'household_id', tests.fx('home'), 'member_id', tests.fx('enrico'),
    'sport_key', 'strength', 'name', 'Sport0148 Push', 'date', current_date,
    'status', 'done', 'duration_s', null, 'note', null, 'capture', null,
    'exercises', tests.book_exercises(), 'edited_at', now() - interval '1 hour') || p_doc
$$;
create function tests.save(p_household text, p_doc jsonb) returns text language sql
as $$ select public.save_workout(tests.fx(p_household), p_doc, false) $$;
create function tests.save_sql(p_household text, p_doc jsonb) returns text language sql stable
as $$ select format('select public.save_workout(%L, %L::jsonb, false)', tests.fx(p_household), p_doc) $$;
grant execute on function tests.book_exercises(jsonb, jsonb), tests.book(text, jsonb),
  tests.save(text, jsonb), tests.save_sql(text, jsonb) to anon, authenticated;

-- ===================== The columns (REQ-001) =====================
select hasnt_column('public', 'workouts', 'started_at', 'AC-003: workouts has no started_at any more');
select throws_ok(
  format('insert into public.workouts (id, household_id, member_id, sport_key, edited_at, date, status) '
    'values (%L, %L, %L, ''strength'', now(), current_date, ''running'')',
    tests.fx('direct'), tests.fx('home'), tests.fx('enrico')),
  '23514', null, 'AC-003: the status "running" is refused by the table');

select tests.authenticate_as(tests.fx('enrico'));

-- ===================== Saving (REQ-001, REQ-002) =====================
select is(tests.save('home', tests.book('book')), 'saved',
  'AC-001, AC-005: a done training without duration, with notes and Zusatzgewicht is saved');
select is(
  (select jsonb_build_object('status', w.status, 'duration_s', w.duration_s, 'exercises', w.exercises)
   from public.workouts w where w.id = tests.fx('book')),
  jsonb_build_object('status', 'done', 'duration_s', null, 'exercises', tests.book_exercises()),
  'AC-005: … stored as sent, notes at the set and the exercise');
select is(tests.save('home', tests.book('plan', jsonb_build_object(
    'status', 'planned', 'duration_s', 2700, 'date', current_date + 366))), 'saved',
  'AC-004, Entscheidung 2: a planned training with a duration a year ahead is saved');
select is(tests.save('home', tests.book('book', jsonb_build_object(
    'date', current_date + 30, 'edited_at', now() - interval '30 minutes'))), 'saved',
  'Entscheidung 2: a done training may lie ahead too (the status follows the content)');
select is(tests.save('home', tests.book('book', jsonb_build_object(
    'started_at', now(), 'edited_at', now() - interval '20 minutes'))), 'saved',
  'AC-003: a started_at key of an older device is ignored');
select throws_ok(tests.save_sql('home', tests.book('book', jsonb_build_object('status', 'running'))),
  '22023', 'invalid_workout', 'AC-003: save_workout refuses "running"');
select throws_ok(tests.save_sql('home', tests.book('book', jsonb_build_object('date', current_date + 368))),
  '22023', 'invalid_workout', 'Entscheidung 2: more than a year ahead is refused');
select throws_ok(tests.save_sql('home', tests.book('book', jsonb_build_object('duration_s', 0))),
  '22023', 'invalid_workout', 'AC-004: a duration of 0 is refused');

-- ===================== Notes (REQ-002) =====================
select throws_ok(tests.save_sql('home', tests.book('book', jsonb_build_object(
    'exercises', tests.book_exercises(jsonb_build_object('note', repeat('x', 501)))))),
  '22023', 'invalid_workout', 'AC-006: a set note of 501 characters is refused');
select throws_ok(tests.save_sql('home', tests.book('book', jsonb_build_object(
    'exercises', tests.book_exercises('{}', jsonb_build_object('note', E'a\u0007b'))))),
  '22023', 'invalid_workout', 'AC-006: an exercise note with a control character is refused');
select throws_ok(tests.save_sql('home', tests.book('book', jsonb_build_object(
    'exercises', tests.book_exercises(jsonb_build_object('note', ''))))),
  '22023', 'invalid_workout', 'AC-006: an empty set note is refused (no note is no key)');
select throws_ok(tests.save_sql('home', tests.book('book', jsonb_build_object(
    'exercises', tests.book_exercises('{}', jsonb_build_object('addedWeight', false))))),
  '22023', 'invalid_workout', 'Entscheidung 6: addedWeight is true or absent');
select is(tests.save('home', tests.book('book', jsonb_build_object(
    'exercises', tests.book_exercises(jsonb_build_object('note', E'Zeile 1\nZeile 2')),
    'edited_at', now() - interval '10 minutes'))), 'saved',
  'AC-006: a note with a line break is saved');
select throws_ok(
  format('update public.workouts set exercises = %L::jsonb where id = %L',
    tests.book_exercises(jsonb_build_object('note', repeat('x', 501))), tests.fx('book')),
  '23514', null, 'AC-006: written directly, an invalid note is refused by the table');

-- ===================== Isolation =====================
select throws_ok(tests.save_sql('other', tests.book('foreign', jsonb_build_object('household_id', tests.fx('other')))),
  '42501', 'not_member', 'a member of another household cannot save into it');
select tests.authenticate_as(tests.fx('ben'));
select is((select count(*)::int from public.workouts where id = tests.fx('book')), 0,
  'a member of another household does not see the training with its notes');
select tests.clear_authentication();
select throws_ok(tests.save_sql('home', tests.book('foreign')), '42501', 'not_authenticated',
  'signed out: nothing is saved');

select * from finish();
rollback;
