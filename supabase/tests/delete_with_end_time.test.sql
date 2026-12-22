-- Spec 0171, TF-21: deleting an activity or a restaurant turns its past and today's entries into
-- free text. An entry with an end time ("18:00–20:00", spec 0100 ends_at) must lose its end time
-- with its start time, or the free text breaks meal_plan_entries_ends_at_only_timed and the whole
-- deletion fails ("Hat nicht geklappt"). Undo gives the end time back.
begin;
\ir _helpers.psql
select plan(12);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
grant execute on function tests.fx(text) to anon, authenticated;

insert into fx (key, id) values
  ('anna', tests.create_user('anna@example.com', 'Anna')),
  ('ben', tests.create_user('ben@example.com', 'Ben'));
insert into fx (key, id) values ('home', tests.create_household('A', array[tests.fx('anna')]));
insert into fx (key) values ('slot'), ('act'), ('rest'), ('entry_act'), ('entry_rest');

update public.households h
set meal_slots = jsonb_build_array(jsonb_build_object('id', tests.fx('slot'), 'name', 'Abend', 'sort', 0))
where h.id = tests.fx('home');
insert into public.activities (id, household_id, name, name_key, created_by) values
  (tests.fx('act'), tests.fx('home'), 'Kino', 'kino', tests.fx('anna'));
insert into public.restaurants (id, household_id, name) values
  (tests.fx('rest'), tests.fx('home'), 'Da Enzo');
insert into public.meal_plan_entries (id, household_id, date, slot_id, kind, activity_id, restaurant_id, starts_at, ends_at) values
  (tests.fx('entry_act'), tests.fx('home'), current_date - 1, tests.fx('slot'), 'activity', tests.fx('act'), null, '18:00', '20:00'),
  (tests.fx('entry_rest'), tests.fx('home'), current_date - 1, tests.fx('slot'), 'restaurant', null, tests.fx('rest'), '19:00', '21:30');

select tests.authenticate_as(tests.fx('anna'));

-- ---------- Activity ----------
select lives_ok(
  format('select public.delete_activity(%L, current_date)', tests.fx('act')),
  'AC-027: an activity with a past entry 18:00–20:00 can be deleted');
select results_eq(
  format('select kind, starts_at, ends_at from public.meal_plan_entries where id = %L', tests.fx('entry_act')),
  $$ values ('text'::text, null::time, null::time) $$,
  'AC-027: the entry became free text without start and end time');
select lives_ok(
  format('select public.restore_activity(%L)', tests.fx('act')),
  'AC-027: undo of the activity works');
select results_eq(
  format('select kind, starts_at, ends_at from public.meal_plan_entries where id = %L', tests.fx('entry_act')),
  $$ values ('activity'::text, '18:00'::time, '20:00'::time) $$,
  'AC-027: undo gives the entry back with its start and end time');

-- ---------- Restaurant ----------
select lives_ok(
  format('select public.delete_restaurant(%L, current_date)', tests.fx('rest')),
  'AC-027: a restaurant with a past entry 19:00–21:30 can be deleted');
select results_eq(
  format('select kind, starts_at, ends_at from public.meal_plan_entries where id = %L', tests.fx('entry_rest')),
  $$ values ('text'::text, null::time, null::time) $$,
  'AC-027: the restaurant entry became free text without start and end time');
select lives_ok(
  format('select public.restore_restaurant(%L)', tests.fx('rest')),
  'AC-027: undo of the restaurant works');
select results_eq(
  format('select kind, starts_at, ends_at from public.meal_plan_entries where id = %L', tests.fx('entry_rest')),
  $$ values ('restaurant'::text, '19:00'::time, '21:30'::time) $$,
  'AC-027: undo gives the restaurant entry back with its start and end time');

-- ---------- Negative ----------
select tests.authenticate_as_anon();
select throws_ok(
  format('select public.delete_activity(%L, current_date)', tests.fx('act')),
  '42501', null, 'signed out: deleting is refused');
select tests.authenticate_as(tests.fx('ben'));
select throws_ok(
  format('select public.delete_activity(%L, current_date)', tests.fx('act')),
  'P0002', 'activity_not_found', 'a member of no household of it cannot delete the activity');
select throws_ok(
  format('select public.delete_restaurant(%L, current_date)', tests.fx('rest')),
  'P0002', 'restaurant_not_found', 'a member of no household of it cannot delete the restaurant');
select tests.authenticate_as(tests.fx('anna'));
select public.delete_activity(tests.fx('act'), current_date);
select tests.authenticate_as(tests.fx('ben'));
select throws_ok(
  format('select public.restore_activity(%L)', tests.fx('act')),
  'P0002', 'activity_not_restorable', 'a member of no household of it cannot undo the deletion');

select * from finish();
rollback;
