-- Spec 0229: a planned training stands on the day of its Termin, however the Termin is moved; a done
-- one keeps its day; "Rückgängig" of a deleted entry links its trainings again. Negative tests:
-- another household, signed out, the other person, after an hour, a day out of range.
begin;
\ir _helpers.psql
select plan(61);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;

insert into fx (key, id) values
  ('enrico', tests.create_user('sport0229-enrico@example.com', 'Sport0229 Enrico')),
  ('nadja', tests.create_user('sport0229-nadja@example.com', 'Sport0229 Nadja')),
  ('ben', tests.create_user('sport0229-ben@example.com', 'Sport0229 Ben'));
insert into fx (key, id) values
  ('home', tests.create_household('Sport0229 Zuhause', array[tests.fx('enrico'), tests.fx('nadja')])),
  ('other', tests.create_household('Sport0229 Fremd', array[tests.fx('ben')]));
insert into fx (key) values
  ('slot'), ('gym'), ('entry'), ('far'), ('series'), ('exception'), ('elsewhere'),
  ('w_enrico'), ('w_nadja'), ('w_done'), ('w_far'), ('w_series'), ('w_next'), ('w_late'), ('w_later'), ('w_gone'), ('ended'), ('w_ended'),
  ('other_act'), ('other_entry'), ('w_ben');

update public.households
set meal_slots = jsonb_build_array(jsonb_build_object('id', tests.fx('slot'), 'name', 'Abend', 'sort', 0))
where id in (tests.fx('home'), tests.fx('other'));
insert into public.activities (id, household_id, name, name_key, sport_keys) values
  (tests.fx('gym'), tests.fx('home'), 'Sport0229 Gym', 'sport0229 gym', array['strength']),
  (tests.fx('other_act'), tests.fx('other'), 'Sport0229 Fremd', 'sport0229 fremd', array['strength']);
insert into public.meal_plan_entries (id, household_id, date, slot_id, kind, activity_id) values
  (tests.fx('entry'), tests.fx('home'), current_date + 5, tests.fx('slot'), 'activity', tests.fx('gym')),
  (tests.fx('elsewhere'), tests.fx('home'), current_date + 9, tests.fx('slot'), 'activity', tests.fx('gym')),
  (tests.fx('far'), tests.fx('home'), current_date + 5, tests.fx('slot'), 'activity', tests.fx('gym')),
  (tests.fx('other_entry'), tests.fx('other'), current_date + 5, tests.fx('slot'), 'activity', tests.fx('other_act'));
insert into public.activity_series (id, household_id, activity_id, rule, starts_on, slot_id) values
  (tests.fx('series'), tests.fx('home'), tests.fx('gym'), '{"type": "weekly", "every": 1, "weekdays": [1,2,3,4,5,6,7]}',
   '2026-12-01', tests.fx('slot'));

create function tests.sets(p_done boolean) returns jsonb language sql volatile
as $$ select jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'name', 'Bankdrücken', 'sets',
        jsonb_build_array(
          jsonb_build_object('id', gen_random_uuid(), 'reps', 10)
            || case when p_done then jsonb_build_object('doneAt', now()) else '{}' end,
          jsonb_build_object('id', gen_random_uuid(), 'reps', 8)))) $$;
-- A training as save_workout takes it; p_set overrides keys.
create function tests.doc(p_key text, p_member text, p_status text, p_set jsonb) returns jsonb language sql volatile
as $$
  select jsonb_build_object(
    'id', tests.fx(p_key), 'household_id', tests.fx('home'), 'member_id', tests.fx(p_member),
    'sport_key', 'strength', 'name', 'Push', 'date', current_date + 5, 'status', p_status, 'duration_s', null,
    'note', null, 'capture', null, 'exercises', tests.sets(p_status = 'done'),
    'edited_at', now() - interval '1 hour',
    'plan_entry_id', null, 'series_id', null, 'occurrence_date', null) || p_set
$$;
create function tests.day(p_key text) returns integer language sql stable security definer
as $$ select w.date - current_date from public.workouts w where w.id = tests.fx(p_key) $$;
create function tests.link(p_key text) returns text language sql stable security definer
as $$ select coalesce((select f.key from fx f where f.id = coalesce(w.plan_entry_id, w.series_id)), '-')
      from public.workouts w where w.id = tests.fx(p_key) $$;
create function tests.edited(p_key text) returns interval language sql stable security definer
as $$ select w.edited_at - (now() - interval '1 hour') from public.workouts w where w.id = tests.fx(p_key) $$;
create function tests.move(p_entry text, p_days integer) returns void language sql
as $$ select public.apply_changes(tests.fx('home'), jsonb_build_array(jsonb_build_object(
        'kind', 'patch', 'table', 'meal_plan_entries', 'id', tests.fx(p_entry),
        'changes', jsonb_build_object('date', current_date + p_days)))) $$;
create function tests.remove(p_entry text) returns void language sql
as $$ select public.apply_changes(tests.fx('home'), jsonb_build_array(jsonb_build_object(
        'kind', 'delete', 'table', 'meal_plan_entries', 'id', tests.fx(p_entry)))) $$;
create function tests.bring_back(p_entry text, p_days integer) returns void language sql
as $$ select public.apply_changes(tests.fx('home'), jsonb_build_array(jsonb_build_object(
        'kind', 'insert', 'table', 'meal_plan_entries', 'row', jsonb_build_object('id', tests.fx(p_entry),
        'date', current_date + p_days, 'slot_id', tests.fx('slot'), 'kind', 'activity',
        'activity_id', tests.fx('gym'))))) $$;
create function tests.at(p_entry text) returns jsonb language sql stable
as $$ select jsonb_build_object('plan_entry_id', tests.fx(p_entry)) $$;
create function tests.at_series(p_days integer) returns jsonb language sql stable
as $$ select jsonb_build_object('series_id', tests.fx('series'), 'occurrence_date', current_date + p_days,
                                'date', current_date + p_days) $$;
grant execute on all functions in schema tests to anon, authenticated;

select tests.authenticate_as(tests.fx('enrico'));
select public.save_workout(tests.fx('home'), d, false) from (values
  (tests.doc('w_enrico', 'enrico', 'planned', tests.at('entry'))),
  (tests.doc('w_nadja', 'nadja', 'planned', tests.at('entry'))),
  (tests.doc('w_done', 'nadja', 'done', tests.at('entry'))),
  (tests.doc('w_far', 'enrico', 'planned', tests.at('far'))),
  (tests.doc('w_series', 'enrico', 'planned', tests.at_series(5))),
  (tests.doc('w_next', 'enrico', 'planned', tests.at_series(6)))) v (d);

-- ===================== A single Termin (AC-001, AC-002, AC-010) =====================
select tests.move('entry', 7);
select is(tests.day('w_enrico'), 7, 'AC-001: moving the Termin takes my plan along');
select is(tests.day('w_nadja'), 7, 'AC-001: … and the other person''s');
select is(tests.day('w_done'), 5, 'AC-010: a training with one ticked set of two keeps its day');
select is(tests.link('w_done'), 'entry', 'AC-010: … and its link, so „Rückgängig“ fits again');
select is(tests.edited('w_nadja'), interval '1 microsecond',
  'Entscheidung 2: a plan taken along counts as changed, by no more than a microsecond');
select is(tests.edited('w_done'), interval '0', 'AC-010: … the done one is untouched');
select is((select updated_by from public.workouts where id = tests.fx('w_nadja')), tests.fx('enrico'),
  'AC-001: changed by the person who moved the Termin');
select is(public.save_workout(tests.fx('home'), tests.doc('w_nadja', 'nadja', 'done', tests.at('entry')
    || jsonb_build_object('base_edited_at', now() - interval '1 hour')), false), 'stale',
  'AC-012: a device that built on the old day has to merge');
select is(tests.day('w_nadja'), 7, 'AC-012: … nothing written over');
select tests.move('entry', 5);
select is(tests.day('w_enrico'), 5, 'AC-002: moved back, the plan is back');
select is(tests.day('w_nadja'), 5, 'AC-002: … both are');

-- ===================== vorgemerkt and too far ahead (AC-005, AC-006) =====================
select public.apply_changes(tests.fx('home'), jsonb_build_array(jsonb_build_object('kind', 'patch',
  'table', 'meal_plan_entries', 'id', tests.fx('entry'), 'changes', '{"date": null}'::jsonb)));
select is(tests.day('w_enrico'), 5, 'AC-005: without a day of its Termin the plan keeps its own');
select tests.move('entry', 0);
select is(tests.day('w_enrico'), 0, 'AC-005: … and goes along once the Termin has one again');
select lives_ok($$ select tests.move('far', 800) $$, 'AC-006: a Termin more than a year ahead can be set');
select is(tests.day('w_far'), 5, 'AC-006: … the plan keeps its day');
select lives_ok($$ select public.save_workout(tests.fx('home'), tests.doc('w_far', 'enrico', 'planned',
    tests.at('far') || jsonb_build_object('date', current_date + 6, 'edited_at', now())), false) $$,
  'AC-006: … and can still be saved');
select is(tests.day('w_far'), 6, 'AC-006: … on its own day');

-- ===================== A plan written with an older day (AC-007) =====================
select is(public.save_workout(tests.fx('home'), tests.doc('w_late', 'enrico', 'planned', tests.at('elsewhere')), false),
  'saved', 'AC-007: a plan made offline for the old day of its Termin is taken');
select is(tests.day('w_late'), 9, 'AC-007: … and stands on the day of the Termin');
select is(tests.edited('w_late'), interval '1 microsecond', 'AC-007: … as a change the device has not seen');
select public.save_workout(tests.fx('home'), tests.doc('w_late', 'enrico', 'done', tests.at('elsewhere')
  || jsonb_build_object('date', current_date, 'edited_at', now() - interval '30 minutes')), false);
select is(tests.day('w_late'), 0, 'REQ-002: a done training is written with the day it was done');
select public.save_workout(tests.fx('home'), tests.doc('w_late', 'enrico', 'planned',
  jsonb_build_object('date', current_date + 3, 'edited_at', now() - interval '20 minutes')), false);
select is(tests.day('w_late'), 3, 'AC-007: a plan without a Termin keeps its day');

-- ===================== A Termin of a series (AC-003) =====================
insert into public.activity_series_exceptions (id, household_id, series_id, on_date, moved_to)
values (tests.fx('exception'), tests.fx('home'), tests.fx('series'), current_date + 5, current_date + 8);
select is(tests.day('w_series'), 8, 'AC-003: a single Termin of a series takes its plan along');
select is(tests.day('w_next'), 6, 'AC-003: … not that of the next one');
update public.activity_series_exceptions set moved_to = current_date + 2 where id = tests.fx('exception');
select is(tests.day('w_series'), 2, 'AC-003: … moved again as well');
update public.activity_series_exceptions set moved_to = null where id = tests.fx('exception');
select is(tests.day('w_series'), 2, 'AC-003: a cancelled Termin leaves the plan where it is');
delete from public.activity_series_exceptions where id = tests.fx('exception');
select is(tests.day('w_series'), 5, 'AC-003: put back, the plan is on the day of the rule');
insert into public.activity_series_exceptions (id, household_id, series_id, on_date, moved_to)
values (tests.fx('exception'), tests.fx('home'), tests.fx('series'), current_date + 5, current_date + 8);
delete from public.activity_series where id = tests.fx('series');
select is(tests.day('w_series'), 8, 'REQ-001: when the series goes, no plan jumps back');
select is(tests.link('w_series'), '-', 'REQ-001: … it only loses its link');

-- ===================== Removed and undone (AC-015 to AC-017) =====================
select tests.remove('entry');
select is(tests.link('w_enrico'), '-', 'AC-015: removing the Termin leaves the trainings');
select tests.bring_back('entry', 0);
select is(tests.link('w_enrico'), 'entry', 'AC-015: „Rückgängig“ links my plan again');
select is(tests.link('w_done'), 'entry', 'AC-015: … and the done training');
select is(tests.day('w_done'), 5, 'AC-015: … which keeps its day');

select tests.remove('entry');
select public.save_workout(tests.fx('home'), tests.doc('w_nadja', 'nadja', 'planned', tests.at('elsewhere')
  || jsonb_build_object('edited_at', now())), false);
select tests.bring_back('entry', 0);
select is(tests.link('w_nadja'), 'elsewhere', 'AC-016: a training that got another Termin keeps it');
select is(tests.link('w_enrico'), 'entry', 'AC-016: … the others come back');

select tests.remove('entry');
select tests.authenticate_as(tests.fx('nadja'));
select tests.bring_back('entry', 0);
select is(tests.link('w_enrico'), '-', 'AC-017: another person who enters this id gets nothing linked');
select tests.remove('entry');
select tests.authenticate_as(tests.fx('enrico'));
select tests.bring_back('entry', 0);
select is(tests.link('w_enrico'), '-', 'AC-017: … and what no longer hung there stays off');
select public.save_workout(tests.fx('home'), tests.doc('w_enrico', 'enrico', 'planned', tests.at('entry')
  || jsonb_build_object('edited_at', now())), false);
select tests.remove('entry');
select tests.clear_authentication();
update private.deletions set deleted_at = now() - interval '61 minutes' where kind = 'trainings';
select tests.authenticate_as(tests.fx('enrico'));
select tests.bring_back('entry', 0);
select is(tests.link('w_enrico'), '-', 'AC-017: after an hour nothing is linked');
-- A plan of someone who left: nobody's to move, but it hangs at its Termin again.
select tests.clear_authentication();
update public.workouts set plan_entry_id = tests.fx('entry'), date = current_date, member_id = null
where id = tests.fx('w_enrico');
select tests.authenticate_as(tests.fx('enrico'));
select tests.move('entry', 4);
select is(tests.day('w_enrico'), 0, 'REQ-001: the plan of a former member stays on its day');
select tests.remove('entry');
select tests.bring_back('entry', 4);
select is(tests.link('w_enrico') || ' ' || tests.day('w_enrico'), 'entry 0', 'AC-015: … also when it is linked again');
select throws_ok('select 1 from private.deletions', '42501', null, 'AC-017: nobody reads what the server kept');

-- ===================== A Termin whose series ended before it (AC-036) =====================
insert into public.activity_series (id, household_id, activity_id, rule, starts_on, slot_id)
values (tests.fx('ended'), tests.fx('home'), tests.fx('gym'),
        '{"type": "weekly", "every": 1, "weekdays": [1,2,3,4,5,6,7]}', '2026-12-01', tests.fx('slot'));
insert into public.activity_series_exceptions (household_id, series_id, on_date, moved_to)
values (tests.fx('home'), tests.fx('ended'), current_date + 5, current_date + 8);
select public.save_workout(tests.fx('home'), tests.doc('w_ended', 'enrico', 'planned', jsonb_build_object(
  'series_id', tests.fx('ended'), 'occurrence_date', current_date + 5)), false);
select is(tests.day('w_ended'), 8, 'AC-036: the plan stands on the moved day');
update public.activity_series set ends_on = current_date + 2 where id = tests.fx('ended');
delete from public.activity_series_exceptions where series_id = tests.fx('ended');
select is(tests.day('w_ended'), 8, 'AC-036: … and stays there when its Termin is no longer of the series');

-- ===================== Put on another day before „Rückgängig“ (AC-037) =====================
select public.save_workout(tests.fx('home'), tests.doc('w_later', 'enrico', 'planned', tests.at('elsewhere')), false);
select tests.remove('elsewhere');
update public.workouts set date = current_date + 3 where id = tests.fx('w_later');
select tests.bring_back('elsewhere', 9);
select is(tests.link('w_later') || ' ' || tests.day('w_later'), '- 3',
  'AC-037: a plan put on another day meanwhile keeps it');

-- ===================== delete_planned_workout (AC-034) =====================
select public.save_workout(tests.fx('home'), tests.doc('w_gone', 'nadja', 'planned', '{}'), false);
select is(public.delete_planned_workout(tests.fx('home'), tests.fx('w_done')), 'kept',
  'AC-034: a done training is kept');
select ok(tests.day('w_done') is not null, 'AC-034: … and there');
select is(public.delete_planned_workout(tests.fx('home'), tests.fx('w_gone')), 'deleted', 'AC-034: a plan goes');
select is(tests.day('w_gone'), null, 'AC-034: … really');
select is(public.delete_planned_workout(tests.fx('home'), tests.fx('w_gone')), 'deleted',
  'AC-034: sent again it is deleted still');
select throws_ok(format('select public.delete_planned_workout(%L, null)', tests.fx('home')), '22023', 'invalid_workout',
  'AC-034: no id is refused');
select tests.authenticate_as(tests.fx('ben'));
select throws_ok(format('select public.delete_planned_workout(%L, %L)', tests.fx('home'), tests.fx('w_later')),
  '42501', 'not_member', 'foreign: Ben deletes no plan of this household');
select is(public.delete_planned_workout(tests.fx('other'), tests.fx('w_later')), 'deleted',
  'foreign: under his own household it says nothing of ours');
select ok(tests.day('w_later') is not null, 'foreign: … and the plan is there');
select tests.clear_authentication();
set local role anon;
select throws_ok(format('select public.delete_planned_workout(%L, %L)', tests.fx('home'), tests.fx('w_later')),
  '42501', null, 'signed out: no deletion');
reset role;

-- ===================== Another household, signed out =====================
select tests.clear_authentication();
insert into public.workouts (id, household_id, member_id, sport_key, date, status, exercises, edited_at, plan_entry_id)
values (tests.fx('w_ben'), tests.fx('other'), tests.fx('ben'), 'strength', current_date + 5, 'planned', '[]',
        now() - interval '1 hour', tests.fx('other_entry'));
select tests.authenticate_as(tests.fx('enrico'));
select throws_ok($$ select public.apply_changes(tests.fx('other'), jsonb_build_array(jsonb_build_object('kind', 'patch',
    'table', 'meal_plan_entries', 'id', tests.fx('other_entry'),
    'changes', jsonb_build_object('date', current_date)))) $$, '42501', null, 'foreign: not through apply_changes');
update public.meal_plan_entries set date = current_date where id = tests.fx('other_entry');
select is(tests.day('w_ben'), 5, 'foreign: … nor directly; Ben''s plan stays');
select throws_ok($$ insert into public.meal_plan_entries (id, household_id, date, slot_id, kind, activity_id)
    values (tests.fx('other_entry'), tests.fx('other'), current_date, tests.fx('slot'), 'activity', tests.fx('other_act')) $$,
  '23503', 'invalid_slot', 'foreign: no entry in Ben''s household');
select tests.authenticate_as(tests.fx('ben'));
select lives_ok($$ delete from public.meal_plan_entries where id = tests.fx('other_entry') $$, 'foreign: Ben removes his');
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok($$ insert into public.meal_plan_entries (id, household_id, date, slot_id, kind, activity_id)
    values (tests.fx('other_entry'), tests.fx('home'), current_date, tests.fx('slot'), 'activity', tests.fx('gym')) $$,
  'foreign: Enrico takes the id of Ben''s removed Termin in his own household');
select is(tests.link('w_ben'), '-', 'foreign: … and gets none of his trainings');
select tests.clear_authentication();
set local role anon;
select throws_ok($$ update public.meal_plan_entries set date = current_date $$, '42501', null,
  'signed out: no Termin moves');

select * from finish();
rollback;
