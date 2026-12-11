-- Spec 0136 "Sport: Kalender und Aktivitäten": a training links to a single calendar entry or to a
-- Termin of a series (REQ-001); deleting the entry, the series or the activity leaves the training
-- and clears the link (REQ-002); the server's rules for the link, its tenancy and older documents
-- (REQ-003).
begin;
\ir _helpers.psql
select plan(39);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
grant execute on function tests.fx(text) to anon, authenticated;

insert into fx (key, id) values
  ('enrico', tests.create_user('sport0136-enrico@example.com', 'Sport0136 Enrico')),
  ('nadja', tests.create_user('sport0136-nadja@example.com', 'Sport0136 Nadja')),
  ('ben', tests.create_user('sport0136-ben@example.com', 'Sport0136 Ben'));
insert into fx (key, id) values
  ('home', tests.create_household('Sport0136 Zuhause', array[tests.fx('enrico'), tests.fx('nadja')])),
  ('other', tests.create_household('Sport0136 Fremd', array[tests.fx('ben')]));
insert into fx (key) values
  ('slot'), ('mcfit'), ('reed'), ('entry'), ('series'), ('reed_series'), ('other_slot'), ('other_act'),
  ('other_entry'), ('other_series'), ('w_series'), ('w_nadja'), ('w_entry'), ('w_reed'), ('w_old'), ('w_x');

update public.households
set meal_slots = jsonb_build_array(jsonb_build_object('id', tests.fx('slot'), 'name', 'Abend', 'sort', 0))
where id = tests.fx('home');
update public.households
set meal_slots = jsonb_build_array(jsonb_build_object('id', tests.fx('other_slot'), 'name', 'Abend', 'sort', 0))
where id = tests.fx('other');
insert into public.activities (id, household_id, name, name_key, sport_keys) values
  (tests.fx('mcfit'), tests.fx('home'), 'Sport0136 McFit', 'sport0136 mcfit', array['strength']),
  (tests.fx('reed'), tests.fx('home'), 'Sport0136 John Reed', 'sport0136 john reed', array['strength', 'cardio']),
  (tests.fx('other_act'), tests.fx('other'), 'Sport0136 Fremd', 'sport0136 fremd', array['strength']);
insert into public.meal_plan_entries (id, household_id, date, slot_id, kind, activity_id) values
  (tests.fx('entry'), tests.fx('home'), current_date, tests.fx('slot'), 'activity', tests.fx('mcfit')),
  (tests.fx('other_entry'), tests.fx('other'), current_date, tests.fx('other_slot'), 'activity', tests.fx('other_act'));
insert into public.activity_series (id, household_id, activity_id, rule, starts_on, slot_id) values
  (tests.fx('series'), tests.fx('home'), tests.fx('mcfit'), '{"type": "weekly", "every": 1, "weekdays": [2]}',
   '2026-12-01', tests.fx('slot')),
  (tests.fx('reed_series'), tests.fx('home'), tests.fx('reed'), '{"type": "weekly", "every": 1, "weekdays": [4]}',
   '2026-12-01', tests.fx('slot')),
  (tests.fx('other_series'), tests.fx('other'), tests.fx('other_act'), '{"type": "weekly", "every": 1, "weekdays": [2]}',
   '2026-12-01', tests.fx('other_slot'));

-- A valid finished document of `p_member`; p_set overrides keys (the link among them). Each one is
-- a second later than the one before, so a later save wins inside this one transaction.
create sequence tests.edits;
grant usage on sequence tests.edits to anon, authenticated;
create function tests.doc(p_key text, p_set jsonb default '{}', p_member text default 'enrico')
returns jsonb language sql volatile
as $$
  select jsonb_build_object(
    'id', tests.fx(p_key), 'household_id', tests.fx('home'), 'member_id', tests.fx(p_member),
    'sport_key', 'strength', 'name', 'Sport0136 Oberkörper', 'date', current_date,
    'status', 'done', 'started_at', now() - interval '2 hours', 'duration_s', 3600,
    'note', null, 'capture', null, 'exercises', '[]'::jsonb,
    'edited_at', now() - interval '1 day' + nextval('tests.edits') * interval '1 second') || p_set
$$;
create function tests.save_sql(p_doc jsonb) returns text language sql stable
as $$ select format('select public.save_workout(%L, %L::jsonb, false)', tests.fx('home'), p_doc) $$;
create function tests.at_series(p_series text, p_day date default '2026-12-08') returns jsonb language sql stable
as $$ select jsonb_build_object('plan_entry_id', null, 'series_id', tests.fx(p_series), 'occurrence_date', p_day) $$;
create function tests.at_entry(p_entry text) returns jsonb language sql stable
as $$ select jsonb_build_object('plan_entry_id', tests.fx(p_entry), 'series_id', null, 'occurrence_date', null) $$;
create function tests.link(p_key text) returns text language sql stable
as $$ select concat_ws('|', w.plan_entry_id::text, w.series_id::text, w.occurrence_date::text)
      from public.workouts w where w.id = tests.fx(p_key) $$;
grant execute on all functions in schema tests to anon, authenticated;

-- ===================== Columns =====================
select has_column('public', 'workouts', 'plan_entry_id', 'REQ-001: a training links to a single entry');
select has_column('public', 'workouts', 'series_id', 'REQ-001: … or to a series');
select has_column('public', 'workouts', 'occurrence_date', 'REQ-001: … with the day of its Termin');

-- ===================== Linking (AC-001) =====================
select tests.authenticate_as(tests.fx('enrico'));
select is(public.save_workout(tests.fx('home'), tests.doc('w_series', tests.at_series('series')), false), 'saved',
  'AC-001: Enrico saves his training at the Termin of 08.12.');
select is(tests.link('w_series'), tests.fx('series')::text || '|2026-12-08', 'AC-001: … it carries series and day');
select tests.authenticate_as(tests.fx('nadja'));
select is(public.save_workout(tests.fx('home'), tests.doc('w_nadja', tests.at_series('series'), 'nadja'), false), 'saved',
  'AC-001: Nadja saves her own at the same Termin');
select is((select count(*)::int from public.workouts
           where series_id = tests.fx('series') and occurrence_date = '2026-12-08'), 2,
  'AC-001: both trainings hang at the Termin');
select is(public.save_workout(tests.fx('home'), tests.doc('w_entry', tests.at_entry('entry'), 'nadja'), false), 'saved',
  'AC-001: a training at a single entry');
select is(tests.link('w_entry'), tests.fx('entry')::text, 'AC-001: … carries the entry');

-- ===================== Rules of the link (AC-008) =====================
select throws_ok(tests.save_sql(tests.doc('w_x', tests.at_entry('entry') || jsonb_build_object(
    'series_id', tests.fx('series'), 'occurrence_date', '2026-12-08'))), '22023', 'invalid_workout',
  'AC-008: entry and series together are refused');
select throws_ok(tests.save_sql(tests.doc('w_x', jsonb_build_object('series_id', tests.fx('series')))), '22023',
  'invalid_workout', 'AC-008: a series without its day is refused');
select throws_ok(tests.save_sql(tests.doc('w_x', jsonb_build_object('occurrence_date', '2026-12-08'))), '22023',
  'invalid_workout', 'AC-008: a day without a series is refused');
select throws_ok(tests.save_sql(tests.doc('w_x', tests.at_series('series') || '{"occurrence_date": "2026-13-08"}')),
  '22023', 'invalid_workout', 'AC-008: an invalid day is refused');
select throws_ok(tests.save_sql(tests.doc('w_x', tests.at_series('series') || '{"occurrence_date": "1999-12-08"}')),
  '22023', 'invalid_workout', 'AC-008: a day before 2020 is refused');
select throws_ok(tests.save_sql(tests.doc('w_x', '{"plan_entry_id": "mcfit"}')), '22023', 'invalid_workout',
  'AC-008: an entry id that is no uuid is refused');
select throws_ok(tests.save_sql(tests.doc('w_x', '{"plan_entry_id": 5}')), '22023', 'invalid_workout',
  'AC-008: an entry id that is no text is refused');

-- ===================== Missing, foreign and older documents (AC-006, AC-007, AC-009) =====================
select is(public.save_workout(tests.fx('home'), tests.doc('w_x', jsonb_build_object(
    'plan_entry_id', gen_random_uuid(), 'series_id', null, 'occurrence_date', null)), false), 'saved',
  'AC-006: a training at an entry that is gone is saved, not refused');
select is(tests.link('w_x'), '', 'AC-006: … without a link');
select is(public.save_workout(tests.fx('home'), tests.doc('w_x', tests.at_entry('other_entry')), false), 'saved',
  'AC-007: a training at another household''s entry is saved');
select is(tests.link('w_x'), '', 'AC-007: … without the foreign link');
select is(public.save_workout(tests.fx('home'), tests.doc('w_x', tests.at_series('other_series')), false), 'saved',
  'AC-007: a training at another household''s series is saved');
select is(tests.link('w_x'), '', 'AC-007: … without the foreign series and day');
select is(public.save_workout(tests.fx('home'), (tests.doc('w_series') - 'plan_entry_id' - 'series_id' - 'occurrence_date')
    || '{"note": "Sport0136 alte App"}', false), 'saved',
  'AC-009: an older app saves the training without the link fields');
select is(tests.link('w_series'), tests.fx('series')::text || '|2026-12-08', 'AC-009: … the link stays');
select is(public.save_workout(tests.fx('home'), (tests.doc('w_old') - 'plan_entry_id' - 'series_id' - 'occurrence_date'),
    false), 'saved', 'A new training in the format of spec 0132 is saved');
select is(tests.link('w_old'), '', '… without a link');

-- ===================== Who linked it =====================
select tests.authenticate_as(tests.fx('nadja'));
select is(tests.affected(format('update public.workouts set plan_entry_id = %L where id = %L',
    tests.fx('entry'), tests.fx('w_old'))), 1, 'Nadja links Enrico''s training directly');
select is((select updated_by from public.workouts where id = tests.fx('w_old')), tests.fx('nadja'),
  '… updated_by is Nadja');

-- ===================== Tenancy (AC-010) =====================
select tests.authenticate_as(tests.fx('ben'));
select is((select count(*)::int from public.workouts where id in (tests.fx('w_series'), tests.fx('w_entry'))), 0,
  'AC-010: a member of another household sees no linked training');
select throws_ok(tests.save_sql(tests.doc('w_x', tests.at_series('series'))), '42501', 'not_member',
  'AC-010: … and cannot save one into the household');
select throws_ok(format('insert into public.workouts (household_id, member_id, sport_key, date, duration_s, edited_at,
    plan_entry_id) values (%L, %L, ''strength'', current_date, 3600, now(), %L)',
    tests.fx('other'), tests.fx('ben'), tests.fx('entry')), '23503', null,
  'AC-007: a direct insert linking another household''s entry is refused by the foreign key');
select tests.authenticate_as_anon();
select throws_ok(tests.save_sql(tests.doc('w_x', tests.at_series('series'))), '42501', null,
  'AC-010: signed out cannot save a linked training');
select tests.clear_authentication();

-- ===================== Deleting leaves the training (AC-004, AC-005) =====================
update public.workouts set updated_at = now() - interval '1 hour' where id = tests.fx('w_entry');
-- A member deletes, as in the app: under RLS, with her auth.uid() in guard_workout.
select tests.authenticate_as(tests.fx('enrico'));
delete from public.meal_plan_entries where id = tests.fx('entry');
select tests.clear_authentication();
select is((select count(*)::int from public.workouts where id = tests.fx('w_entry') and duration_s = 3600), 1,
  'AC-004: the entry is deleted, the training stays');
select is(tests.link('w_entry'), '', 'AC-004: … its link is empty');
select ok((select updated_at > now() - interval '1 minute' from public.workouts where id = tests.fx('w_entry')),
  'AC-004: … and updated_at moved, so every device gets it');
select is((select updated_by from public.workouts where id = tests.fx('w_entry')), tests.fx('nadja'),
  'AC-004: … clearing the link is no change of the person who changed it last');
select tests.authenticate_as(tests.fx('enrico'));
delete from public.activity_series where id = tests.fx('series');
select tests.clear_authentication();
select is((select count(*)::int from public.workouts where id in (tests.fx('w_series'), tests.fx('w_nadja'))
             and series_id is null and occurrence_date is null), 2,
  'AC-005: the series is deleted, both trainings stay without series and day');
select tests.authenticate_as(tests.fx('enrico'));
select is(public.save_workout(tests.fx('home'), tests.doc('w_reed', tests.at_series('reed_series', '2026-12-10')), false),
  'saved', 'A training at the Termin of John Reed');
select tests.clear_authentication();
delete from public.activities where id = tests.fx('reed');
select is(tests.link('w_reed'), '', 'AC-005: the activity is deleted with its series, the training stays unlinked');

select * from finish();
rollback;
