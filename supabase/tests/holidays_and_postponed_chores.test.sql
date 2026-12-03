-- Spec 0080: trips.kind ("Reise" or "Urlaub", REQ-001) and who moved a chore by hand, from which
-- day and when (chores.postponed_*, REQ-003). The three columns are the database's: set by a
-- trigger for a member's own change, cleared and brought back by the domain functions. Negative
-- paths: an invalid kind, a forged person, a foreign household, signed out.
begin;
\ir _helpers.psql
select plan(52);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;

create function tests.ops_sql(p_household text, p_ops jsonb) returns text language sql stable
as $$ select format('select public.apply_changes(%L, %L)', tests.fx(p_household), p_ops) $$;

create function tests.patch_sql(p_table text, p_key text, p_changes jsonb) returns text language sql stable
as $$ select tests.ops_sql('home', jsonb_build_array(jsonb_build_object(
  'kind', 'patch', 'table', p_table, 'id', tests.fx(p_key), 'changes', p_changes))) $$;

create function tests.trip_insert(p_key text, p_extra jsonb) returns text language sql stable
as $$ select tests.ops_sql('home', jsonb_build_array(
  jsonb_build_object('kind', 'insert', 'table', 'trips', 'row',
    jsonb_build_object('id', tests.fx(p_key), 'from_on', '2026-12-07', 'to_on', '2026-12-13') || p_extra),
  jsonb_build_object('kind', 'insert', 'table', 'trip_members', 'row',
    jsonb_build_object('id', gen_random_uuid(), 'trip_id', tests.fx(p_key), 'member_id', tests.fx('enrico'))))) $$;

-- "Später" to current_date + p_days.
create function tests.move_sql(p_chore text, p_days integer) returns text language sql stable
as $$ select tests.patch_sql('chores', p_chore, jsonb_build_object('next_due_on', current_date + p_days)) $$;

-- The complete_chore op with the state of the chore as the caller reads it.
create function tests.complete_sql(p_chore text, p_event text, p_kind text, p_next date) returns text
language sql stable
as $$
  select tests.ops_sql('home', jsonb_build_array(jsonb_build_object('kind', 'complete_chore', 'completion',
    jsonb_build_object(
      'chore_id', c.id, 'event_id', tests.fx(p_event), 'kind', p_kind, 'done_on', current_date,
      'done_by', tests.fx('enrico'), 'next_due_on', p_next,
      'seen', jsonb_build_object('next_due_on', c.next_due_on, 'last_done_on', c.last_done_on,
                                 'next_assignee_id', c.next_assignee_id,
                                 'latest_event_id', (select e.id from public.chore_events e where e.chore_id = c.id
                                                     order by e.created_at desc, e.id desc limit 1))))))
  from public.chores c where c.id = tests.fx(p_chore)
$$;

create function tests.undo_op(p_event text) returns jsonb language sql stable
as $$ select jsonb_build_object('kind', 'remove_chore_event', 'id', tests.fx(p_event)) $$;

-- "+1 nadja": the day before (from today on) and who moved it; null while not moved by hand.
create function tests.postponed(p_chore text) returns text language sql stable
as $$
  select '+' || (c.postponed_from - current_date)
         || ' ' || coalesce((select f.key from fx f where f.id = c.postponed_by), 'niemand')
         || case when c.postponed_at is null then ' ohne Zeit' else '' end
  from public.chores c where c.id = tests.fx(p_chore)
$$;
grant execute on all functions in schema tests to anon, authenticated;

insert into fx (key, id) values
  ('enrico', tests.create_user('enrico@example.com', 'Enrico')),
  ('nadja', tests.create_user('nadja@example.com', 'Nadja')),
  ('ben', tests.create_user('ben@example.com', 'Ben'));
insert into fx (key, id) values
  ('home', tests.create_household('Enrico & Nadja', array[tests.fx('enrico'), tests.fx('nadja')])),
  ('other', tests.create_household('B', array[tests.fx('ben')]));
insert into fx (key) values ('old_trip'), ('holiday'), ('bad_trip'), ('bath'), ('keller'), ('new'),
  ('ev1'), ('ev2'), ('ev3');

-- ===================== REQ-001: the kind of an entry =====================
select col_default_is('public', 'trips', 'kind', 'trip', 'AC-002: an entry without a kind is a trip');
select col_not_null('public', 'trips', 'kind', 'REQ-001: every entry has a kind');

select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.trip_insert('old_trip', '{}'), 'AC-002: version 2026.11.7 saves a trip without a kind');
select is((select kind from public.trips where id = tests.fx('old_trip')), 'trip', 'AC-002: … and it is a trip');
select lives_ok(tests.trip_insert('holiday', '{"kind": "holiday", "from_on": "2027-02-01", "to_on": "2027-02-07"}'),
  'AC-001: a member enters a holiday');
select is((select kind from public.trips where id = tests.fx('holiday')), 'holiday', 'AC-001: … stored as a holiday');
select lives_ok(tests.patch_sql('trips', 'holiday', '{"kind": "trip"}'), 'AC-009: a holiday becomes a trip');
select lives_ok(tests.patch_sql('trips', 'holiday', '{"kind": "holiday"}'), 'AC-009: … and a holiday again');
select lives_ok(tests.patch_sql('trips', 'holiday', '{"note": "Renovieren"}'),
  'AC-002: version 2026.11.7 patches a holiday without its kind');
select is((select kind from public.trips where id = tests.fx('holiday')), 'holiday', 'AC-002: … and the kind stays');
select throws_ok(tests.trip_insert('bad_trip', '{"kind": "sabbatical"}'), '23514', null,
  'REQ-001: an invalid kind is rejected on insert');
select throws_ok(tests.patch_sql('trips', 'holiday', '{"kind": "Urlaub"}'), '23514', null,
  'REQ-001: an invalid kind is rejected on patch');
select throws_ok(tests.patch_sql('trips', 'holiday', '{"kind": null}'), '23502', null,
  'REQ-001: an entry cannot lose its kind');

select tests.authenticate_as(tests.fx('ben'));
select throws_ok(tests.patch_sql('trips', 'holiday', '{"kind": "trip"}'), '42501', 'not_member',
  'REQ-001: a member of another household cannot change the kind');
update public.trips set kind = 'trip' where id = tests.fx('holiday');
select tests.authenticate_as_anon();
select throws_ok(tests.patch_sql('trips', 'holiday', '{"kind": "trip"}'), '42501', null,
  'REQ-001: a signed-out caller cannot change the kind');
select tests.clear_authentication();
select is((select kind from public.trips where id = tests.fx('holiday')), 'holiday',
  'REQ-001: … nor another household with a direct update');

-- REQ-002: the quiet rule of the database knows the kind.
select is(private.is_silent(tests.fx('home'), tests.fx('enrico'), '2026-12-11'), true, 'REQ-002: away on a trip');
select is(private.is_silent(tests.fx('home'), tests.fx('enrico'), '2027-02-03'), false,
  'REQ-002: a holiday makes nobody quiet');

-- ===================== REQ-003: moved by hand =====================
insert into public.chores (id, household_id, title, recurrence, assignment, next_due_on) values
  (tests.fx('bath'), tests.fx('home'), 'Bad putzen', '{"type": "weekly", "weekdays": [5], "everyWeeks": 1}',
   '{"type": "anyone"}', current_date + 1),
  (tests.fx('keller'), tests.fx('home'), 'Keller aufräumen',
   jsonb_build_object('type', 'once', 'date', current_date + 1), '{"type": "anyone"}', current_date + 1);
select is(tests.postponed('bath'), null, 'REQ-003: a new chore is not moved');

select tests.authenticate_as(tests.fx('nadja'));
select lives_ok(tests.move_sql('bath', 2), 'AC-007: Nadja moves the chore ("Später")');
select is(tests.postponed('bath'), '+1 nadja', 'AC-007: the old day, Nadja and the time are stored');
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.move_sql('bath', 3), 'Decision 3: Enrico moves it again');
select is(tests.postponed('bath'), '+1 enrico', 'Decision 3: the first day stays, the person is the last one');
select lives_ok(tests.patch_sql('chores', 'bath', '{"title": "Bad gründlich putzen"}'), 'REQ-003: another field changes');
select is(tests.postponed('bath'), '+1 enrico', 'REQ-003: … and the reason stays');
select lives_ok(tests.move_sql('bath', 1), 'AC-008: back on the old day, also "Rückgängig" of "Später"');
select is(tests.postponed('bath'), null, 'AC-008: … the reason is gone');

-- The day of a one-off chore stands in its rhythm too; moving it in the form is moving by hand.
select lives_ok(tests.patch_sql('chores', 'keller', jsonb_build_object('next_due_on', current_date + 4,
  'recurrence', jsonb_build_object('type', 'once', 'date', current_date + 4))), 'REQ-003: a new day in the form');
select is(tests.postponed('keller'), '+1 enrico', 'REQ-003: … is moved by hand');
-- A new rhythm gets a new date: nothing was moved by hand.
select lives_ok(tests.patch_sql('chores', 'bath', jsonb_build_object('next_due_on', current_date + 20,
  'recurrence', '{"type": "flexible", "everyDays": 14}'::jsonb)), 'REQ-003: a new rhythm');
select is(tests.postponed('bath'), null, 'REQ-003: … is no moving by hand');

-- ===================== AC-008: done, skipped and their "Rückgängig" =====================
select tests.authenticate_as(tests.fx('nadja'));
select lives_ok(tests.move_sql('bath', 21), 'AC-008: Nadja moves it');
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.complete_sql('bath', 'ev1', 'done', current_date + 14), 'AC-008: Enrico does it');
select is(tests.postponed('bath'), null, 'AC-008: … the reason is gone');
select lives_ok(tests.ops_sql('home', jsonb_build_array(tests.undo_op('ev1'))), 'AC-008: "Rückgängig" of "Erledigt"');
select is(tests.postponed('bath'), '+20 nadja', 'AC-008: … brings Nadja''s reason back');
select lives_ok(tests.complete_sql('bath', 'ev2', 'skipped', current_date + 14), 'AC-008: skipped');
select is(tests.postponed('bath'), null, 'AC-008: … the reason is gone');
select lives_ok(tests.move_sql('bath', 15), 'AC-008: moved after that');
select lives_ok((
  select tests.ops_sql('home', jsonb_build_array(jsonb_build_object('kind', 'change_chore_event_day', 'change',
    jsonb_build_object('event_id', tests.fx('ev2'), 'done_on', current_date - 1, 'next_due_on', current_date + 13,
      'seen', jsonb_build_object('next_due_on', c.next_due_on, 'last_done_on', c.last_done_on,
                                 'next_assignee_id', c.next_assignee_id, 'latest_event_id', tests.fx('ev2'))))))
  from public.chores c where c.id = tests.fx('bath')), 'AC-008: the entry moves to another day');
select is(tests.postponed('bath'), null, 'AC-008: … the date is computed again, the reason is gone');

-- A one-off chore disappears when done; "Rückgängig" inserts it again and removes the entry.
select lives_ok(tests.complete_sql('keller', 'ev3', 'done', null), 'AC-008: a moved one-off chore is done');
select lives_ok(tests.ops_sql('home', jsonb_build_array(
  jsonb_build_object('kind', 'insert', 'table', 'chores', 'row', jsonb_build_object(
    'id', tests.fx('keller'), 'title', 'Keller aufräumen', 'assignment', '{"type": "anyone"}'::jsonb, 'effort', 1,
    'remind_at_due_time', true, 'recurrence', jsonb_build_object('type', 'once', 'date', current_date + 4),
    'next_due_on', current_date + 4)),
  tests.undo_op('ev3'))), 'AC-008: "Rückgängig" brings it back');
select is(tests.postponed('keller'), '+1 enrico', 'AC-008: … with its reason');

-- ===================== Forged and foreign =====================
select throws_ok(tests.patch_sql('chores', 'keller', jsonb_build_object('postponed_by', tests.fx('nadja'))),
  '22023', 'invalid_change', 'Risk: apply_changes takes no postponed_by');
select throws_ok(format('update public.chores set postponed_by = %L where id = %L', tests.fx('nadja'), tests.fx('keller')),
  '42501', null, 'Risk: a direct update of postponed_by is refused');
select throws_ok(format($$ insert into public.chores (id, household_id, title, recurrence, assignment, postponed_by)
  values (%L, %L, 'Neu', '{"type": "asNeeded"}', '{"type": "anyone"}', %L) $$,
  tests.fx('new'), tests.fx('home'), tests.fx('nadja')), '42501', null, 'Risk: a direct insert of postponed_by is refused');
select tests.authenticate_as(tests.fx('ben'));
select throws_ok(tests.move_sql('keller', 9), '42501', 'not_member',
  'Risk: a member of another household cannot move our chore');
select is_empty(format('select postponed_by from public.chores where household_id = %L', tests.fx('home')),
  'Risk: … nor read who moved it');
select tests.authenticate_as_anon();
select throws_ok('select postponed_by from public.chores', '42501', null,
  'Risk: a signed-out caller cannot read who moved a chore');

-- ===================== Who moved it leaves the household =====================
select tests.authenticate_as(tests.fx('nadja'));
select lives_ok(tests.move_sql('keller', 6), 'REQ-003: Nadja moves the one-off chore');
select tests.authenticate_as(tests.fx('enrico'));
select public.delete_chore(tests.fx('keller'));
select tests.clear_authentication();
delete from public.household_members where household_id = tests.fx('home') and profile_id = tests.fx('nadja');
select tests.authenticate_as(tests.fx('enrico'));
select public.restore_chore(tests.fx('keller'));
select is(tests.postponed('keller'), '+1 niemand', 'REQ-003: "Rückgängig" of "Löschen" works without her, the day stays');

select * from finish();
rollback;
