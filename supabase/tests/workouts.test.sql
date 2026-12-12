-- Spec 0111 "Sport: Trainings eintragen, auch ohne Netz", ADR-0024: the table workouts (one
-- document per Trainingseinheit) and its two offline-queue RPCs save_workout and delete_workout.
-- One test per row of the rule table (ADR-0024, section 3) and per permanent rejection; negative
-- tests: foreign household, signed out, invalid input, a former member's training, direct writes.
begin;
\ir _helpers.psql
select plan(107);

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
insert into fx (key) values ('iso'), ('w1'), ('w2'), ('w3'), ('w4'), ('w5'), ('w_lea'), ('w_ben'),
  ('w_new'), ('w_limits'), ('w_future');

-- A valid document of the household "home" for Enrico, edited an hour ago; p_set overrides keys.
create function tests.doc(p_key text, p_set jsonb default '{}') returns jsonb language sql stable
as $$
  select jsonb_build_object(
    'id', tests.fx(p_key), 'household_id', tests.fx('home'), 'member_id', tests.fx('enrico'),
    'sport_key', 'strength', 'name', 'Oberkörper', 'date', current_date, 'duration_s', 3480,
    'note', 'Schulter ok', 'exercises', '[]'::jsonb, 'edited_at', now() - interval '1 hour') || p_set
$$;
create function tests.save(p_household text, p_doc jsonb, p_restore boolean default false) returns text
language sql
as $$ select public.save_workout(tests.fx(p_household), p_doc, p_restore) $$;
create function tests.save_sql(p_household text, p_doc jsonb, p_restore boolean default false) returns text
language sql stable
as $$ select format('select public.save_workout(%L, %L::jsonb, %L)', tests.fx(p_household), p_doc, p_restore) $$;
create function tests.del(p_household text, p_key text, p_edited_at timestamptz default now()) returns text
language sql
as $$ select public.delete_workout(tests.fx(p_household), tests.fx(p_key), p_edited_at) $$;
create function tests.w(p_key text) returns public.workouts language sql stable
as $$ select w from public.workouts w where w.id = tests.fx(p_key) $$;
create function tests.tombstones(p_key text) returns int language sql stable
as $$ select count(*)::int from public.deleted_records
      where table_name = 'workouts' and record_id = tests.fx(p_key)::text $$;
grant execute on function tests.doc(text, jsonb), tests.save(text, jsonb, boolean),
  tests.save_sql(text, jsonb, boolean), tests.del(text, text, timestamptz), tests.w(text),
  tests.tombstones(text) to anon, authenticated;

select has_table('public', 'workouts', 'REQ-001: a Trainingseinheit is a row of workouts');
select ok(
  exists (select 1 from pg_catalog.pg_indexes
          where schemaname = 'public' and tablename = 'workouts'
            and indexdef like '%(household_id, date DESC)%'),
  'Daten: workouts has the index (household_id, date desc)');

-- ===================== Isolation of the table (AC-030, AC-031) =====================
select * from tests.tenant_isolation('workouts',
  jsonb_build_object('id', tests.fx('iso'), 'household_id', tests.fx('home'), 'member_id', tests.fx('enrico'),
    'sport_key', 'running', 'date', current_date, 'duration_s', 2700, 'edited_at', now()),
  jsonb_build_object('duration_s', 3000),
  tests.fx('enrico'), tests.fx('ben'));

-- ===================== Rule table, row 1: create =====================
select tests.authenticate_as(tests.fx('enrico'));
select is(tests.save('home', tests.doc('w1')), 'saved',
  'ADR-0024 rule 1, AC-001: an unknown id without a tombstone is created');
select is(
  (select jsonb_build_object('household_id', w.household_id, 'member_id', w.member_id, 'sport_key', w.sport_key,
     'name', w.name, 'date', w.date, 'duration_s', w.duration_s, 'note', w.note, 'exercises', w.exercises)
   from tests.w('w1') w),
  jsonb_build_object('household_id', tests.fx('home'), 'member_id', tests.fx('enrico'), 'sport_key', 'strength',
     'name', 'Oberkörper', 'date', current_date, 'duration_s', 3480, 'note', 'Schulter ok', 'exercises', '[]'::jsonb),
  'ADR-0024 rule 1: … with every field of the document and the device''s id');
select is((tests.w('w1')).edited_at, now() - interval '1 hour', 'ADR-0024 rule 1: … and the device''s edited_at');
select is(tests.save('home', tests.doc('w2', jsonb_build_object('member_id', tests.fx('nadja'), 'sport_key', 'running',
    'name', null, 'note', null, 'duration_s', 2700))), 'saved',
  'AC-005: a member saves a training for another member; name and note may be empty');
select tests.authenticate_as(tests.fx('nadja'));
select is((select count(*)::int from public.workouts where id in (tests.fx('w1'), tests.fx('w2'))), 2,
  'AC-001: Nadja reads both trainings of the household');

-- ===================== Rule table, rows 2 and 3: replace or stale (AC-018, AC-019) =====================
-- AC-019: Nadja changed at 18:30 (stored), Enrico's offline change of 19:00 arrives later: his
-- whole document wins.
select tests.authenticate_as(tests.fx('enrico'));
select is(tests.save('home', tests.doc('w1', jsonb_build_object('duration_s', 3720, 'note', null, 'name', 'Rücken',
    'edited_at', now() - interval '30 minutes'))), 'saved',
  'ADR-0024 rule 2, AC-019: a document edited later than the stored one replaces it');
select is(
  (select jsonb_build_object('name', w.name, 'duration_s', w.duration_s, 'note', w.note, 'edited_at', w.edited_at)
   from tests.w('w1') w),
  jsonb_build_object('name', 'Rücken', 'duration_s', 3720, 'note', null, 'edited_at', now() - interval '30 minutes'),
  'ADR-0024 rule 2, AC-019: … as a whole (the note is gone, not merged)');
-- AC-018: Enrico's offline change of 18:30 arrives after Nadja's online change of 19:00.
select is(tests.save('home', tests.doc('w1', jsonb_build_object('note', 'älter',
    'edited_at', now() - interval '45 minutes'))), 'stale',
  'ADR-0024 rule 3, AC-018: a document edited before the stored one is stale, no error');
select is((tests.w('w1')).note, null, 'AC-018: … and the newer stored state stays');
select is(tests.save('home', tests.doc('w1', jsonb_build_object('note', 'gleich',
    'edited_at', now() - interval '30 minutes'))), 'stale',
  'ADR-0024 rule 3: the same edited_at is stale too (sent twice)');
select is((tests.w('w1')).note, null, 'ADR-0024 rule 3: … nothing changes');

-- ===================== edited_at is capped to the server's time (AC-035) =====================
select is(tests.save('home', tests.doc('w_future', jsonb_build_object('edited_at', now() + interval '1 hour'))), 'saved',
  'AC-035: a document from a clock an hour ahead is saved');
select is((tests.w('w_future')).edited_at, now(), 'AC-035: … with edited_at capped to now()');
-- Time passes: the capped save happened ten minutes ago, a real change five minutes ago.
select tests.clear_authentication();
update public.workouts set edited_at = edited_at - interval '10 minutes' where id = tests.fx('w_future');
select tests.authenticate_as(tests.fx('nadja'));
select is(tests.save('home', tests.doc('w_future', jsonb_build_object('duration_s', 600,
    'edited_at', now() - interval '5 minutes'))), 'saved',
  'AC-035: a later real change wins against the capped one');
select is((tests.w('w_future')).duration_s, 600, 'AC-035: … its document is stored');

-- ===================== updated_at and the delta sync (AC-036) =====================
select tests.clear_authentication();
alter table public.workouts disable trigger workouts_set_timestamps;
update public.workouts set updated_at = now() - interval '1 day' where id = tests.fx('w2');
alter table public.workouts enable trigger workouts_set_timestamps;
select tests.authenticate_as(tests.fx('enrico'));
select is(tests.save('home', tests.doc('w2', jsonb_build_object('member_id', tests.fx('nadja'), 'duration_s', 2760,
    'edited_at', now() - interval '10 minutes'))), 'saved', 'AC-036: a change is saved');
select is((tests.w('w2')).updated_at, now(), 'AC-036: … and the server sets updated_at');
select is(
  (select count(*)::int from jsonb_array_elements(
     public.sync_pull(jsonb_build_object('households', jsonb_build_object(tests.fx('home'),
       jsonb_build_object('full', false, 'since', jsonb_build_object('workouts', now() - interval '1 minute')))))
     -> 'households' -> tests.fx('home')::text -> 'rows' -> 'workouts') e
   where e ->> 'id' = tests.fx('w2')::text and (e ->> 'duration_s')::int = 2760),
  1, 'AC-036: the delta of sync_pull carries the changed training');

-- ===================== Rule table, row 6: delete; row 4: tombstone wins (AC-020, AC-022) =====================
select is(tests.del('home', 'w2', now() - interval '2 days'), 'deleted',
  'ADR-0024 rule 6, AC-020: delete removes the training, whatever its edited_at');
select is((select count(*)::int from public.workouts where id = tests.fx('w2')), 0, 'AC-020: … the row is gone');
select is(tests.tombstones('w2'), 1, 'AC-036: … and leaves a tombstone');
select is(
  (select count(*)::int from jsonb_array_elements(
     public.sync_pull(jsonb_build_object('households', jsonb_build_object(tests.fx('home'),
       jsonb_build_object('full', false, 'since', jsonb_build_object('workouts', now() - interval '1 minute')))))
     -> 'households' -> tests.fx('home')::text -> 'tombstones') t
   where t ->> 'table' = 'workouts' and t ->> 'id' = tests.fx('w2')::text),
  1, 'AC-036: sync_pull sends the deletion to the other devices');
select tests.authenticate_as(tests.fx('nadja'));
select is(tests.save('home', tests.doc('w2', jsonb_build_object('member_id', tests.fx('nadja'), 'note', 'offline',
    'edited_at', now()))), 'deleted',
  'ADR-0024 rule 4, AC-022: a later offline change of a deleted training answers deleted, no error');
select is((select count(*)::int from public.workouts where id = tests.fx('w2')), 0,
  'AC-022: … and the training stays deleted');

-- ===================== Rule table, row 7: delete of a missing training =====================
select is(tests.del('home', 'w2'), 'deleted', 'ADR-0024 rule 7: deleting it again is no error');
select is(tests.tombstones('w2'), 1, 'ADR-0024 rule 7: … and changes nothing');
select is(tests.del('home', 'w_new'), 'deleted', 'ADR-0024 rule 7: deleting a training that never arrived is no error');
select is(tests.tombstones('w_new'), 0, 'ADR-0024 rule 7: … and leaves no tombstone');

-- ===================== Rule table, row 5: "Rückgängig" restores (AC-021) =====================
-- The deletion happened a minute ago (in a real session restore runs in a later transaction).
select tests.clear_authentication();
update public.deleted_records set deleted_at = now() - interval '1 minute'
where table_name = 'workouts' and record_id = tests.fx('w2')::text;
select tests.authenticate_as(tests.fx('enrico'));
select is(tests.save('home', tests.doc('w2', jsonb_build_object('member_id', tests.fx('nadja'), 'duration_s', 2760,
    'edited_at', now() - interval '10 minutes')), true), 'saved',
  'ADR-0024 rule 5, AC-021: "Rückgängig" (restore) brings a deleted training back');
select is((select (w.id, w.duration_s)::text from tests.w('w2') w), (tests.fx('w2'), 2760)::text,
  'AC-021: … with the same id and its document');
select ok(
  (select (e ->> 'updated_at')::timestamptz > (t ->> 'deletedAt')::timestamptz
   from (select public.sync_pull(jsonb_build_object('households', jsonb_build_object(tests.fx('home'),
           jsonb_build_object('full', false, 'since', jsonb_build_object('workouts', now() - interval '2 minutes')))))
           -> 'households' -> tests.fx('home')::text as h) p,
        jsonb_array_elements(p.h -> 'rows' -> 'workouts') e,
        jsonb_array_elements(p.h -> 'tombstones') t
   where e ->> 'id' = tests.fx('w2')::text and t ->> 'id' = tests.fx('w2')::text),
  'AC-021: a device that pulled the deletion gets the row back: it is newer than the tombstone');
select is(tests.save('home', tests.doc('w2', jsonb_build_object('member_id', tests.fx('nadja'), 'duration_s', 2820,
    'edited_at', now() - interval '5 minutes'))), 'saved',
  'AC-021: after the restore a normal change saves again (the old tombstone does not block it)');
select is(tests.save('home', tests.doc('w_new', jsonb_build_object('sport_key', 'tennis')), true), 'saved',
  'ADR-0024: restore of an id that was never deleted simply creates it');
select is(tests.save('home', tests.doc('w1', jsonb_build_object('note', 'zurück',
    'edited_at', now() - interval '50 minutes')), true), 'stale',
  'ADR-0024: restore of an existing training follows rules 2 and 3');

-- ===================== Foreign household (AC-030, AC-032) =====================
select tests.authenticate_as(tests.fx('ben'));
select throws_ok(tests.save_sql('home', tests.doc('w3', jsonb_build_object('member_id', tests.fx('ben')))),
  '42501', 'not_member', 'AC-030: a member of another household cannot save into it');
select throws_ok(format('select public.delete_workout(%L, %L, now())', tests.fx('home'), tests.fx('w1')),
  '42501', 'not_member', 'AC-030: … nor delete in it');
select is((select count(*)::int from public.workouts where household_id = tests.fx('home')), 0,
  'AC-030: … nor read its trainings');
select is(public.delete_workout(tests.fx('other'), tests.fx('w1'), now()), 'deleted',
  'AC-030: deleting a foreign id through her own household finds nothing');
-- Security check 0111: the direct grants (PostgREST) stop at the household too.
select throws_ok(format(
  'insert into public.workouts (id, household_id, member_id, sport_key, date, duration_s, edited_at) '
  'values (gen_random_uuid(), %L, %L, ''running'', current_date, 600, now())',
  tests.fx('home'), tests.fx('enrico')),
  '42501', null, 'AC-030: … nor insert into it directly');
select is(tests.affected(format('update public.workouts set duration_s = 61 where id = %L', tests.fx('w1'))), 0,
  'AC-030: … nor change its training directly');
select is(tests.affected(format('delete from public.workouts where id = %L', tests.fx('w1'))), 0,
  'AC-030: … nor delete it directly');
select throws_ok(
  tests.save_sql('other', tests.doc('w1', jsonb_build_object('household_id', tests.fx('other'),
    'member_id', tests.fx('ben'), 'edited_at', now()))),
  '23505', 'workout_id_taken', 'AC-032: an id of another household''s training is refused');
select tests.clear_authentication();
select is(
  (select (w.household_id, w.member_id, w.duration_s, w.note)::text from tests.w('w1') w),
  (tests.fx('home'), tests.fx('enrico'), 3720, null::text)::text,
  'AC-030, AC-032: the foreign training is untouched');
select tests.authenticate_as(tests.fx('ben'));
select throws_ok(tests.save_sql('other', tests.doc('w_ben', jsonb_build_object('member_id', tests.fx('ben')))),
  '22023', 'invalid_workout', 'AC-032: a document naming another household than the call is refused');
select is(tests.save('other', tests.doc('w_ben', jsonb_build_object('household_id', tests.fx('other'),
    'member_id', tests.fx('ben')))), 'saved', 'AC-030: Ben saves in his own household');

-- ===================== Signed out (AC-031) =====================
select tests.authenticate_as_anon();
select throws_ok('select * from public.workouts', '42501', null, 'AC-031: anon cannot read workouts');
select throws_ok(tests.save_sql('home', tests.doc('w3')), '42501', null, 'AC-031: anon cannot call save_workout');
select throws_ok(format('select public.delete_workout(%L, %L, now())', tests.fx('home'), tests.fx('w1')),
  '42501', null, 'AC-031: anon cannot call delete_workout');

-- ===================== Person and sport (AC-012, AC-033) =====================
select tests.authenticate_as(tests.fx('enrico'));
select throws_ok(tests.save_sql('home', tests.doc('w3', jsonb_build_object('sport_key', 'padel'))),
  '22023', 'invalid_workout', 'AC-012: an unknown sport key is refused');
select throws_ok(
  format('insert into public.workouts (id, household_id, member_id, sport_key, date, duration_s, edited_at) '
         'values (%L, %L, %L, ''padel'', current_date, 600, now())', tests.fx('w3'), tests.fx('home'), tests.fx('enrico')),
  '23514', null, 'AC-012: … also when written directly (check constraint)');
select throws_ok(tests.save_sql('home', tests.doc('w3', jsonb_build_object('member_id', tests.fx('ben')))),
  '23503', 'invalid_member', 'AC-033: a person who is not a member of the household is refused');
select throws_ok(tests.save_sql('home', tests.doc('w3', jsonb_build_object('member_id', null))),
  '23503', 'invalid_member', 'AC-033: a new training needs a person');
select throws_ok(tests.save_sql('home', tests.doc('w1', jsonb_build_object('member_id', tests.fx('ben'),
    'edited_at', now()))),
  '23503', 'invalid_member', 'AC-033: … also when a change moves a training to a non-member');
select is((select count(*)::int from public.workouts where id = tests.fx('w3')), 0, 'AC-033: nothing was saved');

-- ===================== Limits (AC-034) =====================
select throws_ok(tests.save_sql('home', tests.doc('w_limits', '{"duration_s": 0}')),
  '22023', 'invalid_workout', 'AC-034: duration 0 is refused');
select throws_ok(tests.save_sql('home', tests.doc('w_limits', '{"duration_s": 59}')),
  '22023', 'invalid_workout', 'AC-034: duration under a minute is refused');
select throws_ok(tests.save_sql('home', tests.doc('w_limits', '{"duration_s": 86401}')),
  '22023', 'invalid_workout', 'AC-034: duration over a day is refused');
select throws_ok(tests.save_sql('home', tests.doc('w_limits', '{"duration_s": 60.5}')),
  '22023', 'invalid_workout', 'AC-034: duration must be whole seconds');
select throws_ok(tests.save_sql('home', tests.doc('w_limits', jsonb_build_object('name', repeat('x', 81)))),
  '22023', 'invalid_workout', 'AC-034: a name over 80 characters is refused');
select throws_ok(tests.save_sql('home', tests.doc('w_limits', jsonb_build_object('name', '   '))),
  '22023', 'invalid_workout', 'AC-034: a blank name is refused (empty is null)');
select throws_ok(tests.save_sql('home', tests.doc('w_limits', jsonb_build_object('note', repeat('x', 2001)))),
  '22023', 'invalid_workout', 'AC-034: a note over 2000 characters is refused');
select throws_ok(tests.save_sql('home', tests.doc('w_limits', '{"exercises": {}}')),
  '22023', 'invalid_workout', 'AC-034: exercises that are not an array are refused');
select throws_ok(tests.save_sql('home', tests.doc('w_limits', jsonb_build_object('exercises',
    (select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'name', 'Bankdrücken', 'sets', '[]'::jsonb))
     from generate_series(1, 51))))),
  '22023', 'invalid_workout', 'AC-034: 51 exercises are refused');
select throws_ok(tests.save_sql('home', tests.doc('w_limits', jsonb_build_object('exercises',
    (select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'name', 'x', 'pad', repeat('x', 1400),
       'sets', '[]'::jsonb))
     from generate_series(1, 50))))),
  '22023', 'invalid_workout', 'AC-034: a document over 64 KB is refused');
-- The boundary of packages/core/src/workouts.test.ts: name, note and exercises are 65,536 bytes.
-- Spec 0132: an exercise name has at most 60 characters, so a field "pad" of a newer version
-- fills the size ("pad": "…" with 1,153 characters is as long as a name of 1,165).
select throws_ok(tests.save_sql('home', tests.doc('w_limits', jsonb_build_object('note', repeat('x', 26), 'exercises',
    (select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'name', 'x', 'pad', repeat('x', 1153), 'sets',
       jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'reps', 8, 'weightKg', 60))))
     from generate_series(1, 50))))),
  '22023', 'invalid_workout', 'AC-034: one byte over 64 KB is refused, as WorkoutSchema counts it');
select is(tests.save('home', tests.doc('w5', jsonb_build_object('note', repeat('x', 25), 'exercises',
    (select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'name', 'x', 'pad', repeat('x', 1153), 'sets',
       jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'reps', 8, 'weightKg', 60))))
     from generate_series(1, 50))))),
  'saved', 'AC-034: exactly 64 KB is allowed, as WorkoutSchema counts it');
select throws_ok(tests.save_sql('home', tests.doc('w_limits', jsonb_build_object('date', current_date + 368))),
  '22023', 'invalid_workout', 'Spec 0148: a date more than UTC day + 366 (server clock) is refused');
select throws_ok(tests.save_sql('home', tests.doc('w_limits', '{"date": "today"}')),
  '22023', 'invalid_workout', 'AC-034: a date must be an ISO date');
select throws_ok(tests.save_sql('home', tests.doc('w_limits', '{"edited_at": null}')),
  '22023', 'invalid_workout', 'AC-034: edited_at is required');
select throws_ok(tests.save_sql('home', tests.doc('w_limits', '{"id": "kein-uuid"}')),
  '22023', 'invalid_workout', 'AC-034: the id must be a uuid');
select throws_ok(tests.save_sql('home', tests.doc('w_limits', jsonb_build_object('note', 'a' || chr(7) || 'b'))),
  '22023', 'invalid_workout', 'AC-034: control characters in the note are refused');
select throws_ok(
  format('insert into public.workouts (id, household_id, member_id, sport_key, date, duration_s, edited_at) '
         'values (%L, %L, %L, ''running'', current_date, 0, now())', tests.fx('w_limits'), tests.fx('home'), tests.fx('enrico')),
  '23514', null, 'AC-034: duration 0 is refused when written directly (check constraint)');
select throws_ok(
  format('insert into public.workouts (id, household_id, member_id, sport_key, date, duration_s, edited_at) '
         'values (%L, %L, %L, ''running'', current_date + 368, 600, now())', tests.fx('w_limits'), tests.fx('home'), tests.fx('enrico')),
  '22023', 'invalid_workout', 'Spec 0148: a date more than a year ahead is refused when written directly');
select is(tests.save('home', tests.doc('w_limits', jsonb_build_object('date', (now() at time zone 'utc')::date + 366, 'duration_s', 86400,
    'name', repeat('x', 80), 'note', repeat('x', 1999) || E'\n',
    'exercises', (select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'name', 'Kniebeuge', 'sets',
       jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'reps', 8, 'weightKg', 60))))
     from generate_series(1, 50))))), 'saved',
  'AC-034, Entscheidung 7: the limits themselves are allowed (UTC day + 366, a day, 80, 2000 with a line break, 50)');
select is(tests.save('home', tests.doc('w4', jsonb_build_object('duration_s', 60, 'name', 'x'))), 'saved',
  'AC-034: one minute and a one-letter name are allowed');

-- ===================== A member leaves (AC-037, AC-040, AC-041, Entscheidung 5) =====================
select tests.authenticate_as(tests.fx('lea'));
select is(tests.save('home', tests.doc('w_lea', jsonb_build_object('member_id', tests.fx('lea'), 'sport_key', 'running',
    'name', null, 'duration_s', 2700))), 'saved', 'AC-037: Lea saves "Laufen · 45 min"');
select tests.clear_authentication();
alter table public.workouts disable trigger workouts_set_timestamps;
update public.workouts set updated_at = now() - interval '1 day' where id = tests.fx('w_lea');
alter table public.workouts enable trigger workouts_set_timestamps;
delete from public.household_members where household_id = tests.fx('home') and profile_id = tests.fx('lea');
select is((tests.w('w_lea')).member_id, null, 'AC-037: when Lea leaves, her training stays without a person');
select is((tests.w('w_lea')).updated_at, now(), 'AC-037: … with a new updated_at, so every device gets it');
select is((tests.w('w_lea')).duration_s, 2700, 'AC-037: … and its document');

select tests.authenticate_as(tests.fx('enrico'));
select throws_ok(tests.save_sql('home', tests.doc('w_lea', jsonb_build_object('member_id', null, 'sport_key', 'running',
    'duration_s', 3000, 'edited_at', now()))),
  'P0001', 'workout_member_left', 'AC-040: an offline change of a former member''s training is refused');
select throws_ok(tests.save_sql('home', tests.doc('w_lea', jsonb_build_object('sport_key', 'running',
    'duration_s', 3000, 'edited_at', now()))),
  'P0001', 'workout_member_left', 'AC-041: assigning it to a current member is refused');
select is(tests.affected(format('update public.workouts set duration_s = 3000 where id = %L', tests.fx('w_lea'))), 0,
  'AC-041: … also when written directly (RLS)');
select is((tests.w('w_lea')).duration_s, 2700, 'AC-040, AC-041: the training is unchanged');
select tests.authenticate_as(tests.fx('nadja'));
select is(tests.del('home', 'w_lea'), 'deleted', 'AC-039: every member may delete a former member''s training');
select is((select count(*)::int from public.workouts where id = tests.fx('w_lea')), 0, 'AC-039: … it is gone');
select tests.authenticate_as(tests.fx('lea'));
select throws_ok(tests.save_sql('home', tests.doc('w5', jsonb_build_object('member_id', tests.fx('lea')))),
  '42501', 'not_member', 'AC-030: after leaving, Lea cannot save in the household');

-- ===================== Only through the RPCs (Daten) =====================
select tests.authenticate_as(tests.fx('enrico'));
select throws_ok(
  format('select public.apply_changes(%L, %L::jsonb)', tests.fx('home'),
    jsonb_build_array(jsonb_build_object('kind', 'delete', 'table', 'workouts', 'id', tests.fx('w1')))),
  '22023', 'invalid_change', 'Daten: workouts is not in the allowlist of apply_changes');
select throws_ok(format('select public.delete_workout(%L, null, now())', tests.fx('home')),
  '22023', 'invalid_workout', 'delete_workout: an id is required');
select throws_ok(
  format('update public.workouts set household_id = %L where id = %L', tests.fx('other'), tests.fx('w1')),
  '42501', null, 'AC-030: a training cannot move to another household');
select is(
  (select array_agg(p.proname::text order by p.proname) from pg_catalog.pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('save_workout', 'delete_workout') and p.prosecdef),
  null, 'ADR-0024: save_workout and delete_workout are security invoker (RLS decides)');

select * from finish();
rollback;
