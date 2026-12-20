-- Spec 0162, REQ-001, REQ-002, REQ-004: the Notiz of one Termin of a series (activity_series_notes),
-- keyed by series and the Termin's own day. Written through apply_changes; goes with its series.
-- The one-time move of a series' Notiz to its next (or last) Termin is tested with an injected day.
-- Negative tests: foreign household, signed out, a series of another household, invalid text.
begin;
\ir _helpers.psql
select plan(61);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
grant execute on function tests.fx(text) to anon, authenticated;

create function tests.ops_sql(p_household text, p_ops jsonb) returns text language sql stable
as $$ select format('select public.apply_changes(%L, %L)', tests.fx(p_household), p_ops) $$;
create function tests.note_sql(p_id text, p_series text, p_on date, p_notes text) returns text language sql stable
as $$ select tests.ops_sql('home', jsonb_build_array(jsonb_build_object('kind', 'insert', 'table', 'activity_series_notes',
  'row', jsonb_build_object('id', tests.fx(p_id), 'series_id', tests.fx(p_series), 'on_date', p_on, 'notes', p_notes)))) $$;
grant execute on function tests.ops_sql(text, jsonb), tests.note_sql(text, text, date, text) to anon, authenticated;

insert into fx (key, id) values
  ('enrico', tests.create_user('enrico@example.com', 'Enrico')),
  ('ben', tests.create_user('ben@example.com', 'Ben'));
insert into fx (key, id) values
  ('home', tests.create_household('Enrico & Nadja', array[tests.fx('enrico')])),
  ('other', tests.create_household('B', array[tests.fx('ben')]));
insert into fx (key) values ('slot'), ('other_slot'), ('plan'), ('other_plan'), ('yearly'), ('split'), ('ben_series'),
  ('iso'), ('n1'), ('n2'), ('n3'), ('long'), ('entry'),
  ('m_yearly'), ('m_weekly'), ('m_ended'), ('m_moved'), ('m_last_friday'), ('m_two_weeks'), ('m_leap'), ('m_none');

update public.households
set meal_slots = jsonb_build_array(jsonb_build_object('id', tests.fx('slot'), 'name', 'Abend', 'sort', 0))
where id = tests.fx('home');
update public.households
set meal_slots = jsonb_build_array(jsonb_build_object('id', tests.fx('other_slot'), 'name', 'Abend', 'sort', 0))
where id = tests.fx('other');
insert into public.activities (id, household_id, name, name_key, created_by) values
  (tests.fx('plan'), tests.fx('home'), 'Jahr planen', 'jahr planen', tests.fx('enrico')),
  (tests.fx('other_plan'), tests.fx('other'), 'Laufen', 'laufen', tests.fx('ben'));
insert into public.activity_series (id, household_id, activity_id, rule, starts_on, slot_id) values
  (tests.fx('yearly'), tests.fx('home'), tests.fx('plan'), '{"type": "yearly"}', '2027-01-01', tests.fx('slot')),
  (tests.fx('split'), tests.fx('home'), tests.fx('plan'), '{"type": "yearly"}', '2027-01-01', tests.fx('slot')),
  (tests.fx('ben_series'), tests.fx('other'), tests.fx('other_plan'), '{"type": "yearly"}', '2027-01-01',
   tests.fx('other_slot'));

select has_table('public', 'activity_series_notes', 'REQ-001: a Notiz per Termin is a row of activity_series_notes');

-- ===================== Isolation: foreign household, signed out (AC-007) =====================
select * from tests.tenant_isolation('activity_series_notes',
  jsonb_build_object('id', tests.fx('iso'), 'household_id', tests.fx('home'), 'series_id', tests.fx('yearly'),
    'on_date', '2030-01-01', 'notes', 'Iso'),
  jsonb_build_object('notes', 'Iso 2'),
  tests.fx('enrico'), tests.fx('ben'));

-- ===================== Writing through apply_changes (AC-001, AC-003, AC-005) =====================
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.note_sql('n1', 'yearly', '2027-01-01', E'Vorsätze\n- mehr Sport'),
  'AC-001: Enrico saves "Vorsätze" at the Termin 1.1.2027');
select is((select notes from public.activity_series_notes
           where series_id = tests.fx('yearly') and on_date = '2027-01-01'), E'Vorsätze\n- mehr Sport',
  'AC-001: the Termin 1.1.2027 has the Notiz');
select is((select count(*)::int from public.activity_series_notes
           where series_id = tests.fx('yearly') and on_date = '2028-01-01'), 0,
  'AC-001: the Termin 1.1.2028 has none');
select throws_ok(tests.note_sql('n2', 'yearly', '2027-01-01', 'zweite'), '23505', null,
  'REQ-001: one Notiz per Termin');
select lives_ok(tests.ops_sql('home', jsonb_build_array(jsonb_build_object('kind', 'patch',
    'table', 'activity_series_notes', 'id', tests.fx('n1'), 'changes', jsonb_build_object('notes', 'Vorsätze 2')))),
  'AC-001: the Notiz is changed');
select throws_ok(tests.ops_sql('home', jsonb_build_array(jsonb_build_object('kind', 'patch',
    'table', 'activity_series_notes', 'id', tests.fx('n1'), 'changes', jsonb_build_object('on_date', '2027-01-02')))),
  '22023', 'invalid_change', 'REQ-001: the day of a Notiz is never patched (it is the Termin''s own day)');
select lives_ok(tests.ops_sql('home', jsonb_build_array(jsonb_build_object('kind', 'patch',
    'table', 'activity_series_notes', 'id', tests.fx('n1'), 'changes', jsonb_build_object('series_id', tests.fx('split'))))),
  'AC-005: a Notiz moves to the new series of a split');
select is((select series_id from public.activity_series_notes where id = tests.fx('n1')), tests.fx('split'),
  'AC-005: … and belongs to it');
select lives_ok(tests.ops_sql('home', jsonb_build_array(jsonb_build_object('kind', 'delete',
    'table', 'activity_series_notes', 'id', tests.fx('n1')))),
  'AC-003: an emptied Notiz deletes its row');
select is((select count(*)::int from public.activity_series_notes where id = tests.fx('n1')), 0,
  'AC-003: the Termin has no Notiz any more');

-- ===================== Another household's series is never a target (Risiken) =====================
select lives_ok(tests.note_sql('n3', 'yearly', '2031-01-01', 'bleibt'),
  'Risiken: a Notiz to move');
select throws_ok(tests.ops_sql('home', jsonb_build_array(jsonb_build_object('kind', 'patch',
    'table', 'activity_series_notes', 'id', tests.fx('n3'), 'changes', jsonb_build_object('series_id', tests.fx('ben_series'))))),
  '23503', null, 'Risiken: a Notiz is never moved to a series of another household');
delete from public.activity_series_notes where id = tests.fx('n3');
select throws_ok(tests.note_sql('n2', 'ben_series', '2027-01-01', 'fremd'), '23503', null,
  'Risiken: a Notiz at a series of another household is refused (foreign key with household_id)');
select throws_ok(tests.ops_sql('home', jsonb_build_array(jsonb_build_object('kind', 'insert',
    'table', 'activity_series_notes', 'row', jsonb_build_object('id', tests.fx('n2'),
    'household_id', tests.fx('other'), 'series_id', tests.fx('ben_series'), 'on_date', '2027-01-01', 'notes', 'x')))),
  '22023', 'invalid_change', 'AC-007: apply_changes refuses a row for another household');
select tests.authenticate_as(tests.fx('ben'));
select throws_ok(tests.note_sql('n2', 'yearly', '2027-01-01', 'Ben'), '42501', 'not_member',
  'AC-007: Ben cannot write a Notiz of the household');
select tests.clear_authentication();
set local role anon;
select throws_ok(tests.note_sql('n2', 'yearly', '2027-01-01', 'anonym'), '42501', null,
  'AC-007: signed out nobody writes a Notiz');
reset role;

-- ===================== 20 000 characters (AC-013, AC-014) =====================
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.note_sql('long', 'yearly', '2027-01-01', repeat('a', 20000)),
  'AC-013: a Notiz of 20 000 characters is saved at a Termin');
select throws_ok(tests.note_sql('n2', 'yearly', '2029-01-01', repeat('a', 20001)), '23514', null,
  'AC-014: 20 001 characters are refused at a Termin');
select throws_ok(tests.note_sql('n2', 'yearly', '2029-01-01', E'a\u0007b'), '23514', null,
  'AC-014: a control character is refused at a Termin');
select throws_ok(tests.note_sql('n2', 'yearly', '2029-01-01', E'a\u202eb'), '23514', null,
  'AC-014: a direction-changing character is refused at a Termin');
select throws_ok(tests.note_sql('n2', 'yearly', '2029-01-01', ''), '23514', null,
  'AC-003: an empty Notiz is never stored (the row is deleted instead)');
select lives_ok(tests.ops_sql('home', jsonb_build_array(jsonb_build_object('kind', 'insert',
    'table', 'meal_plan_entries', 'row', jsonb_build_object('id', tests.fx('entry'), 'date', '2027-01-02',
    'slot_id', tests.fx('slot'), 'kind', 'text', 'text', 'Steuer', 'notes', repeat('b', 20000))))),
  'AC-013: a Notiz of 20 000 characters is saved at an entry');
select throws_ok(tests.ops_sql('home', jsonb_build_array(jsonb_build_object('kind', 'patch',
    'table', 'meal_plan_entries', 'id', tests.fx('entry'), 'changes', jsonb_build_object('notes', repeat('b', 20001))))),
  '23514', null, 'AC-014: 20 001 characters are refused at an entry');

-- ===================== sync_pull, deleting the series (AC-006) =====================
select ok(
  (public.sync_pull(jsonb_build_object('households', jsonb_build_object(tests.fx('home')::text, '{}'::jsonb)))
     -> 'households' -> tests.fx('home')::text -> 'rows' -> 'activity_series_notes') @> jsonb_build_array(
     jsonb_build_object('id', tests.fx('long'), 'series_id', tests.fx('yearly'), 'on_date', '2027-01-01')),
  'REQ-001: sync_pull delivers activity_series_notes');
select lives_ok(tests.ops_sql('home', jsonb_build_array(jsonb_build_object('kind', 'delete',
    'table', 'activity_series', 'id', tests.fx('yearly')))),
  'AC-006: Enrico deletes the series');
select is((select count(*)::int from public.activity_series_notes where id = tests.fx('long')), 0,
  'AC-006: its Notizen are gone with it');
select is((select count(*)::int from public.deleted_records
           where table_name = 'activity_series_notes' and record_id = tests.fx('long')::text), 1,
  'AC-006: the Notiz leaves a tombstone, so the devices drop it too');

-- ===================== One-time move of a series' Notiz (AC-008, AC-009, AC-010) =====================
select tests.clear_authentication();
insert into public.activity_series (id, household_id, activity_id, rule, starts_on, ends_on, slot_id, notes) values
  -- AC-008: yearly from 1.1.2027.
  (tests.fx('m_yearly'), tests.fx('home'), tests.fx('plan'), '{"type": "yearly"}', '2027-01-01', null,
   tests.fx('slot'), 'x'),
  -- AC-009: Tuesdays from 1.12.2026, the 22.12. cancelled.
  (tests.fx('m_weekly'), tests.fx('home'), tests.fx('plan'), '{"type": "weekly", "every": 1, "weekdays": [2]}',
   '2026-12-01', null, tests.fx('slot'), 'wöchentlich'),
  -- AC-010: Thursdays, the last Termin on 10.12.2026.
  (tests.fx('m_ended'), tests.fx('home'), tests.fx('plan'), '{"type": "weekly", "every": 1, "weekdays": [4]}',
   '2026-11-05', '2026-12-10', tests.fx('slot'), 'beendet'),
  -- The 5th of every month; the 5.1.2027 is moved to the 28.12.2026.
  (tests.fx('m_moved'), tests.fx('home'), tests.fx('plan'), '{"type": "monthly", "day": 5}',
   '2026-11-05', null, tests.fx('slot'), 'verschoben'),
  (tests.fx('m_last_friday'), tests.fx('home'), tests.fx('plan'),
   '{"type": "monthlyWeekday", "ordinal": -1, "weekday": 5}', '2026-11-01', null, tests.fx('slot'), 'Freitag'),
  -- Every second Monday from 30.11.2026: 30.11., 14.12., 28.12.
  (tests.fx('m_two_weeks'), tests.fx('home'), tests.fx('plan'), '{"type": "weekly", "every": 2, "weekdays": [1]}',
   '2026-11-30', null, tests.fx('slot'), 'zwei Wochen'),
  -- Born on 29.2.2024: in 2027 on the 28.2.
  (tests.fx('m_leap'), tests.fx('home'), tests.fx('plan'), '{"type": "yearly"}', '2024-02-29', null,
   tests.fx('slot'), 'Schaltjahr'),
  -- Mondays from Tuesday 1.12. to Wednesday 2.12.2026: no Termin at all.
  (tests.fx('m_none'), tests.fx('home'), tests.fx('plan'), '{"type": "weekly", "every": 1, "weekdays": [1]}',
   '2026-12-01', '2026-12-02', tests.fx('slot'), 'ohne Termin');
insert into public.activity_series_exceptions (household_id, series_id, on_date, moved_to) values
  (tests.fx('home'), tests.fx('m_weekly'), '2026-12-22', null),
  (tests.fx('home'), tests.fx('m_moved'), '2027-01-05', '2026-12-28');

select is(private.series_note_day(s, '2026-12-20'), '2027-01-01'::date,
  'AC-008: the next Termin of the yearly series is 1.1.2027')
from public.activity_series s where s.id = tests.fx('m_yearly');
select is(private.series_note_day(s, '2026-12-20'), '2026-12-29'::date,
  'AC-009: the cancelled 22.12. is skipped, the 29.12. is next')
from public.activity_series s where s.id = tests.fx('m_weekly');
select is(private.series_note_day(s, '2026-12-20'), '2026-12-10'::date,
  'AC-010: an ended series gets its last Termin')
from public.activity_series s where s.id = tests.fx('m_ended');
select is(private.series_note_day(s, '2026-12-20'), '2027-01-05'::date,
  'REQ-002: a moved Termin counts by the day it stands on and keeps its own day as the key')
from public.activity_series s where s.id = tests.fx('m_moved');
select is(private.series_note_day(s, '2026-12-20'), '2026-12-25'::date,
  'REQ-002: "am letzten Freitag" gives the 25.12.2026')
from public.activity_series s where s.id = tests.fx('m_last_friday');
select is(private.series_note_day(s, '2026-12-20'), '2026-12-28'::date,
  'REQ-002: "alle 2 Wochen" keeps its weeks (28.12., not 21.12.)')
from public.activity_series s where s.id = tests.fx('m_two_weeks');
select is(private.series_note_day(s, '2026-12-20'), '2027-02-28'::date,
  'REQ-002: a series of the 29.2. stands on the 28.2. in 2027')
from public.activity_series s where s.id = tests.fx('m_leap');
select is(private.series_note_day(s, '2026-12-20'), null,
  'Entscheidung 3: a series without any Termin has no day')
from public.activity_series s where s.id = tests.fx('m_none');

select is(private.move_series_notes('2026-12-20'), 7, 'REQ-002: seven Notizen move, one stays');
select is((select notes from public.activity_series_notes
           where series_id = tests.fx('m_yearly') and on_date = '2027-01-01'), 'x',
  'AC-008: the Termin 1.1.2027 has the Notiz "x"');
select is((select notes from public.activity_series where id = tests.fx('m_yearly')), null,
  E'AC-008: … and the series none');
select is((select on_date from public.activity_series_notes where series_id = tests.fx('m_weekly')),
  '2026-12-29'::date, 'AC-009: the Termin 29.12. gets the Notiz');
select is((select on_date from public.activity_series_notes where series_id = tests.fx('m_ended')),
  '2026-12-10'::date, 'AC-010: the Termin 10.12.2026 gets the Notiz');
select is((select notes from public.activity_series where id = tests.fx('m_ended')), null,
  E'AC-010: … and the series none');
select is((select notes from public.activity_series where id = tests.fx('m_none')), 'ohne Termin',
  'Entscheidung 3: without a Termin the Notiz stays at the series');
select is((select count(*)::int from public.activity_series_notes where series_id = tests.fx('m_none')), 0,
  E'Entscheidung 3: … and no Notiz row is made');
select is(private.move_series_notes('2026-12-20'), 0, 'REQ-002: running it again moves nothing');
select ok(not has_function_privilege('authenticated', 'private.move_series_notes(date)', 'execute'),
  'REQ-002: members cannot run the move');

select * from finish();
rollback;
