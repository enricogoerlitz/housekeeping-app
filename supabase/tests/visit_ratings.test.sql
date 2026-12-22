-- Spec 0079 "Jeden Besuch bewerten": visit_ratings with RLS, grants and sync triggers; set_visit_rating
-- for the caller only (foreign household, signed out, not among the eaters, future day, invalid
-- stars); the taken-over first rating (from_entry_id); rate_occurrence in one transaction; deletion
-- and "Rückgängig" of entries, recipes, restaurants and activities bring the stars back.
begin;
\ir _helpers.psql
select plan(69);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create temp table kept (row jsonb) on commit drop;
grant select, insert on kept to authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
grant execute on function tests.fx(text) to anon, authenticated;

insert into fx (key, id) values
  ('enrico', tests.create_user('enrico@example.com', 'Enrico')),
  ('nadja', tests.create_user('nadja@example.com', 'Nadja')),
  ('ben', tests.create_user('ben@example.com', 'Ben'));
insert into fx (key, id) values
  ('home_a', tests.create_household('A', array[tests.fx('enrico'), tests.fx('nadja')])),
  ('home_b', tests.create_household('B', array[tests.fx('ben')]));
insert into fx (key) values
  ('slot'), ('recipe'), ('mario'), ('pho'), ('bouldern'), ('series'),
  ('e_mario'), ('e_mario2'), ('e_hers'), ('e_today'), ('e_future'), ('e_noted'), ('e_off'), ('e_text'),
  ('e_recipe'), ('e_activity'), ('e_termin'), ('e_moved'), ('e_b'), ('mario_b');
update public.households set meal_slots = jsonb_build_array(
  jsonb_build_object('id', tests.fx('slot'), 'name', 'Abend', 'sort', 0));

insert into public.recipes (id, household_id, title, servings, course)
values (tests.fx('recipe'), tests.fx('home_a'), 'Pizza', 2, 'main');
insert into public.restaurants (id, household_id, name) values
  (tests.fx('mario'), tests.fx('home_a'), 'Mario'), (tests.fx('pho'), tests.fx('home_a'), 'Pho Saigon'),
  (tests.fx('mario_b'), tests.fx('home_b'), 'Mario');
insert into public.activities (id, household_id, name, name_key)
values (tests.fx('bouldern'), tests.fx('home_a'), 'Bouldern', 'bouldern');
insert into public.meal_plan_entries (id, household_id, date, slot_id, kind, restaurant_id, eater_ids, not_done) values
  (tests.fx('e_mario'), tests.fx('home_a'), current_date - 2, tests.fx('slot'), 'restaurant', tests.fx('mario'), '{}', false),
  (tests.fx('e_mario2'), tests.fx('home_a'), current_date - 1, tests.fx('slot'), 'restaurant', tests.fx('mario'), '{}', false),
  (tests.fx('e_hers'), tests.fx('home_a'), current_date - 1, tests.fx('slot'), 'restaurant', tests.fx('pho'), array[tests.fx('nadja')], false),
  (tests.fx('e_future'), tests.fx('home_a'), current_date + 2, tests.fx('slot'), 'restaurant', tests.fx('pho'), '{}', false),
  (tests.fx('e_noted'), tests.fx('home_a'), null, tests.fx('slot'), 'restaurant', tests.fx('pho'), '{}', false),
  (tests.fx('e_off'), tests.fx('home_a'), current_date - 1, tests.fx('slot'), 'restaurant', tests.fx('pho'), '{}', true),
  (tests.fx('e_b'), tests.fx('home_b'), current_date - 1, tests.fx('slot'), 'restaurant', tests.fx('mario_b'), '{}', false);
insert into public.meal_plan_entries (id, household_id, date, slot_id, kind, text)
values (tests.fx('e_text'), tests.fx('home_a'), current_date - 1, tests.fx('slot'), 'text', 'Essen bei Oma');
insert into public.meal_plan_entries (id, household_id, date, slot_id, kind, recipe_id, portions)
values (tests.fx('e_recipe'), tests.fx('home_a'), current_date - 1, tests.fx('slot'), 'recipe', tests.fx('recipe'), 2);
insert into public.meal_plan_entries (id, household_id, date, slot_id, kind, activity_id)
values (tests.fx('e_activity'), tests.fx('home_a'), current_date - 1, tests.fx('slot'), 'activity', tests.fx('bouldern'));
insert into public.activity_series (id, household_id, restaurant_id, rule, starts_on, slot_id)
values (tests.fx('series'), tests.fx('home_a'), tests.fx('pho'), '{"type": "yearly"}', current_date - 1, tests.fx('slot'));

-- The stars at the entry itself with where they come from, as "4.0 von Besuch" / "5.0".
create function tests.at_item(p_kind text, p_target uuid, p_member text) returns text
language plpgsql
as $$
declare
  v text;
begin
  execute format('select stars || case when from_entry_id is null then '''' else '' von Besuch'' end '
                 'from public.%I where %I = $1 and member_id = tests.fx($2)', p_kind || '_ratings', p_kind || '_id')
  into v using p_target, p_member;
  return v;
end
$$;
create function tests.at_visit(p_entry text) returns text language sql
as $$ select string_agg(r.stars::text, ', ' order by r.stars) from public.visit_ratings r where r.entry_id = tests.fx(p_entry) $$;

-- Rates as the app does: with the target the entry has for the caller.
create function tests.rate(p_entry text, p_stars numeric) returns void language plpgsql
as $$
declare
  v_kind text;
  v_target uuid;
begin
  select e.kind, coalesce(e.recipe_id, e.restaurant_id, e.activity_id) into v_kind, v_target
  from public.meal_plan_entries e where e.id = tests.fx(p_entry);
  perform public.set_visit_rating(tests.fx(p_entry), p_stars, v_kind, v_target);
end
$$;
grant execute on function tests.rate(text, numeric) to authenticated;
grant execute on function tests.at_item(text, uuid, text), tests.at_visit(text) to anon, authenticated;

-- ===================== Table, grants, policies =====================
select ok((select relrowsecurity from pg_class where oid = 'public.visit_ratings'::regclass),
  'REQ-001 visit_ratings: RLS is enabled');
select table_privs_are('public', 'visit_ratings', 'authenticated', array['SELECT'],
  'REQ-001 visit_ratings: signed-in people only read, writing goes through set_visit_rating');
select table_privs_are('public', 'visit_ratings', 'anon', array[]::text[],
  'REQ-001 visit_ratings: signed-out people have no privilege');
select ok(not has_function_privilege('anon', 'public.set_visit_rating(uuid, numeric, text, uuid)', 'execute')
          and not has_function_privilege('anon', 'public.rate_occurrence(uuid, jsonb, uuid, numeric, text, uuid)', 'execute')
          and not has_function_privilege('anon', 'private.set_visit_rating(uuid, numeric, text, uuid)', 'execute'),
  'REQ-001: signed-out people cannot call the rating functions');
select ok(not has_function_privilege('authenticated', 'private.meal_plan_entries_restore_visit_ratings()', 'execute')
          and not has_function_privilege('authenticated', 'private.meal_plan_entries_keep_visit_ratings()', 'execute'),
  'REQ-006: the trigger functions are not callable');

-- ===================== set_visit_rating =====================
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok($$ select tests.rate('e_mario', 4) $$,
  'AC-001: an eater (empty "Wer ist dabei?" = everyone) rates the visit');
select is(tests.at_visit('e_mario'), '4.0', 'AC-001: his stars stand at the visit');
select is(tests.at_item('restaurant', tests.fx('mario'), 'enrico'), '4.0 von Besuch',
  'AC-003: the first rating is taken over to the restaurant, with its visit');
select is(tests.at_item('restaurant', tests.fx('mario'), 'nadja'), null, 'AC-001: Nadja has not rated by that');

select tests.rate('e_mario2', 2);
select is(tests.at_item('restaurant', tests.fx('mario'), 'enrico'), '4.0 von Besuch',
  'AC-005: a second visit leaves the taken-over rating alone');
select tests.rate('e_mario', 3.5);
select is(tests.at_item('restaurant', tests.fx('mario'), 'enrico'), '3.5 von Besuch',
  'REQ-002: changing the visit changes the rating taken over from it');
select public.set_restaurant_rating(tests.fx('mario'), 5);
select is(tests.at_item('restaurant', tests.fx('mario'), 'enrico'), '5.0',
  'REQ-004: a rating set by hand lets go of the visit');
select tests.rate('e_mario', 3);
select is(tests.at_item('restaurant', tests.fx('mario'), 'enrico') || ' / ' || tests.at_visit('e_mario'), '5.0 / 3.0',
  'AC-004: with an own rating only the visit gets the stars');
select tests.rate('e_mario', null);
select is(tests.at_item('restaurant', tests.fx('mario'), 'enrico') || coalesce(tests.at_visit('e_mario'), ''), '5.0',
  'REQ-005: taking the stars back leaves a rating set by hand');

select tests.rate('e_recipe', 4);
select is(tests.at_item('recipe', tests.fx('recipe'), 'enrico'), '4.0 von Besuch', 'REQ-002: the same for a recipe');
select tests.rate('e_activity', 4.5);
select is(tests.at_item('activity', tests.fx('bouldern'), 'enrico'), '4.5 von Besuch', 'REQ-002: the same for an activity');
select tests.rate('e_activity', null);
select is(tests.at_item('activity', tests.fx('bouldern'), 'enrico'), null,
  'REQ-005: taking the stars back takes the rating taken over from them too');

-- ===================== Negative =====================
select throws_ok($$ select tests.rate('e_hers', 4) $$, '42501', 'not_there',
  'AC-009: who was not there cannot rate the visit');
select throws_ok($$ select tests.rate('e_future', 4) $$, '22023', 'visit_not_ratable',
  'REQ-001: a later day cannot be rated');
select throws_ok($$ select tests.rate('e_noted', 4) $$, '22023', 'visit_not_ratable',
  'REQ-001: an entry without a day cannot be rated');
select throws_ok($$ select tests.rate('e_off', 4) $$, '22023', 'visit_not_ratable',
  'REQ-006: "Nicht gemacht" cannot be rated');
select throws_ok($$ select tests.rate('e_text', 4) $$, '22023', 'visit_not_ratable',
  'Nicht-Ziele: free text has no rating');
select throws_ok($$ select tests.rate('e_mario', 4.25) $$, '22023', 'invalid_stars',
  'REQ-001: 4.25 stars are rejected, not rounded');
select throws_ok($$ select tests.rate('e_mario', 0) $$, '22023', 'invalid_stars',
  'REQ-001: 0 stars are rejected');
select throws_ok($$ select tests.rate('e_mario', 5.5) $$, '22023', 'invalid_stars',
  'REQ-001: 5.5 stars are rejected');
select throws_ok($$ select tests.rate('e_mario', 'NaN') $$, '22023', 'invalid_stars',
  'REQ-001: NaN is rejected');
select throws_ok($$ select public.set_visit_rating(gen_random_uuid(), 4, 'restaurant', tests.fx('mario')) $$, 'P0002', 'entry_not_found',
  'REQ-001: an unknown entry is rejected');
select throws_ok($$ select tests.rate('e_b', 4) $$, 'P0002', 'entry_not_found',
  'REQ-001: an entry of another household looks like an unknown one');
select throws_ok(
  $$ insert into public.visit_ratings (household_id, entry_id, member_id, stars)
     values (tests.fx('home_a'), tests.fx('e_mario'), tests.fx('nadja'), 1) $$, '42501', null,
  'REQ-001: nobody writes a rating for someone else directly');
select throws_ok($$ update public.visit_ratings set stars = 1 $$, '42501', null, 'REQ-001: no direct update');
select throws_ok($$ delete from public.visit_ratings $$, '42501', null, 'REQ-001: no direct delete');
select throws_ok(
  $$ update public.restaurant_ratings set from_entry_id = tests.fx('e_mario2') $$, '42501', null,
  'REQ-002: from_entry_id is not written directly');
select throws_ok(
  $$ select public.apply_changes(tests.fx('home_a'), jsonb_build_array(jsonb_build_object('kind', 'insert',
       'table', 'visit_ratings', 'row', jsonb_build_object('entry_id', tests.fx('e_mario'), 'stars', 5)))) $$,
  '22023', 'invalid_change', 'REQ-001: apply_changes does not take visit_ratings');
select tests.authenticate_as(tests.fx('ben'));
select is((select count(*)::int from public.visit_ratings), 0, 'REQ-001: another household sees no visit rating');
select throws_ok($$ select tests.rate('e_mario', 1) $$, 'P0002', 'entry_not_found',
  'REQ-001: another household cannot rate this visit');
select throws_ok($$ select tests.rate('e_mario2', null) $$, 'P0002', 'entry_not_found',
  'REQ-001: another household cannot take stars back');
select tests.authenticate_as_anon();
select throws_ok($$ select public.set_visit_rating(tests.fx('e_mario'), 1, 'restaurant', tests.fx('mario')) $$, '42501', null,
  'REQ-001: a signed-out caller cannot rate');
select throws_ok($$ select * from public.visit_ratings $$, '42501', null, 'REQ-001: a signed-out caller reads nothing');

-- ===================== Sync =====================
select tests.authenticate_as(tests.fx('enrico'));
select is(
  (select jsonb_array_length(public.sync_pull(jsonb_build_object('households', jsonb_build_object(
     tests.fx('home_a'), jsonb_build_object('full', true)))) -> 'households' -> tests.fx('home_a')::text -> 'rows' -> 'visit_ratings')),
  2, 'REQ-003: the pull brings the visit ratings of the household');
select ok(
  (select bool_and(r ->> 'id' = (r ->> 'entry_id') || ':' || (r ->> 'member_id'))
   from jsonb_array_elements(public.sync_pull(jsonb_build_object('households', jsonb_build_object(
     tests.fx('home_a'), jsonb_build_object('full', true)))) -> 'households' -> tests.fx('home_a')::text -> 'rows' -> 'visit_ratings') r),
  'spec 0079 sync: every row carries an id, or the sync of app versions up to 2026.11.7 would stop');
select tests.clear_authentication();
select ok(exists (select 1 from public.deleted_records where table_name = 'visit_ratings'
                  and record_id = tests.fx('e_mario') || ':' || tests.fx('enrico')),
  'REQ-005: stars taken back leave a tombstone keyed entry_id:member_id');
alter table public.visit_ratings disable trigger visit_ratings_set_timestamps;
update public.visit_ratings set updated_at = '2026-01-01T00:00:00Z';
alter table public.visit_ratings enable trigger visit_ratings_set_timestamps;
select tests.authenticate_as(tests.fx('enrico'));
select tests.rate('e_mario2', 2);
select ok((select updated_at > '2026-01-01T00:00:00Z' from public.visit_ratings where entry_id = tests.fx('e_mario2')),
  'REQ-001: rating again raises updated_at');

-- ===================== A Termin of a series =====================
select lives_ok($$ select public.rate_occurrence(tests.fx('home_a'), jsonb_build_array(
    jsonb_build_object('kind', 'insert', 'table', 'meal_plan_entries', 'row', jsonb_build_object(
      'id', tests.fx('e_termin'), 'date', current_date - 1, 'slot_id', tests.fx('slot'), 'kind', 'restaurant',
      'restaurant_id', tests.fx('pho'), 'sort', 0)),
    jsonb_build_object('kind', 'insert', 'table', 'activity_series_exceptions', 'row', jsonb_build_object(
      'id', gen_random_uuid(), 'series_id', tests.fx('series'), 'on_date', current_date - 1))),
    tests.fx('e_termin'), 4.5, 'restaurant', tests.fx('pho')) $$,
  'Entscheidung 5: a Termin becomes a plan entry and is rated in one call');
select is(tests.at_visit('e_termin') || ' / ' || tests.at_item('restaurant', tests.fx('pho'), 'enrico'),
  '4.5 / 4.5 von Besuch', 'Entscheidung 5: with its stars at the visit and at the restaurant');
select throws_ok($$ select public.rate_occurrence(tests.fx('home_a'), jsonb_build_array(
    jsonb_build_object('kind', 'insert', 'table', 'meal_plan_entries', 'row', jsonb_build_object(
      'id', tests.fx('e_today'), 'date', current_date - 1, 'slot_id', tests.fx('slot'), 'kind', 'restaurant',
      'restaurant_id', tests.fx('pho'), 'sort', 0))), tests.fx('e_today'), 4.2, 'restaurant', tests.fx('pho')) $$, '22023', 'invalid_stars',
  'Entscheidung 5: a refused rating…');
select is((select count(*)::int from public.meal_plan_entries where id = tests.fx('e_today')), 0,
  'Entscheidung 5: … leaves no plan entry behind');
select throws_ok($$ select public.rate_occurrence(tests.fx('home_b'), '[]', tests.fx('e_termin'), 4, 'restaurant', tests.fx('pho')) $$, '42501', 'not_member',
  'Entscheidung 5: not for another household');

-- ===================== Deletion and "Rückgängig" =====================
select tests.authenticate_as(tests.fx('nadja'));
select tests.rate('e_recipe', 2.5);
select tests.rate('e_mario2', 5);
select tests.authenticate_as(tests.fx('enrico'));
insert into kept
  select to_jsonb(e) - 'created_at' - 'updated_at' - 'updated_by' from public.meal_plan_entries e where id = tests.fx('e_termin');
delete from public.meal_plan_entries where id = tests.fx('e_termin');
select is(coalesce(tests.at_visit('e_termin'), '-') || ' / ' || tests.at_item('restaurant', tests.fx('pho'), 'enrico'),
  '- / 4.5', 'AC-011: the entry gone, its stars go, the restaurant keeps the rating as an own one');
select public.apply_changes(tests.fx('home_a'), (select jsonb_build_array(jsonb_build_object(
  'kind', 'insert', 'table', 'meal_plan_entries', 'row', row)) from kept));
select is(tests.at_visit('e_termin') || ' / ' || tests.at_item('restaurant', tests.fx('pho'), 'enrico'),
  '4.5 / 4.5 von Besuch', 'AC-010: "Rückgängig" brings the stars back and counts them once again');

delete from public.meal_plan_entries where id = tests.fx('e_termin');
select public.set_restaurant_rating(tests.fx('pho'), 1);
select public.apply_changes(tests.fx('home_a'), (select jsonb_build_array(jsonb_build_object(
  'kind', 'insert', 'table', 'meal_plan_entries', 'row', row || jsonb_build_object('restaurant_id', tests.fx('mario')))) from kept));
select is(tests.at_visit('e_termin'), null, 'REQ-006: the same id for another restaurant gets no stars');
select is(tests.at_item('restaurant', tests.fx('pho'), 'enrico'), '1.0', 'REQ-006: a rating changed meanwhile stays');

select public.delete_recipe(tests.fx('recipe'), current_date);
select is(tests.at_visit('e_recipe'), null, 'REQ-006: a deleted recipe takes the stars of its past times along');
select public.restore_recipe(tests.fx('recipe'));
select is(tests.at_visit('e_recipe') || ' / ' || tests.at_item('recipe', tests.fx('recipe'), 'enrico')
          || ' / ' || tests.at_item('recipe', tests.fx('recipe'), 'nadja'),
  '2.5, 4.0 / 4.0 von Besuch / 2.5 von Besuch', 'AC-010: undoing the deletion of a recipe brings everyone''s stars back');
select public.delete_restaurant(tests.fx('mario'), current_date);
select public.restore_restaurant(tests.fx('mario'));
select is(tests.at_visit('e_mario2') || ' / ' || tests.at_item('restaurant', tests.fx('mario'), 'enrico'), '2.0, 5.0 / 5.0',
  'AC-010: the same for a restaurant');
select tests.rate('e_activity', 3);
select public.delete_activity(tests.fx('bouldern'), current_date);
select public.restore_activity(tests.fx('bouldern'));
select is(tests.at_visit('e_activity') || ' / ' || tests.at_item('activity', tests.fx('bouldern'), 'enrico'),
  '3.0 / 3.0 von Besuch', 'AC-010: the same for an activity');

-- ===================== Security audit of PR 238 =====================
select tests.authenticate_as(tests.fx('enrico'));
select throws_ok(
  $$ select public.set_visit_rating(tests.fx('e_mario2'), 1, 'restaurant', tests.fx('pho')) $$, 'P0001', 'visit_changed',
  'audit 4: the entry stands for another target than the device showed: refused');
select throws_ok(
  $$ select public.set_visit_rating(tests.fx('e_mario2'), 1, 'recipe', tests.fx('mario')) $$, 'P0001', 'visit_changed',
  'audit 4, 7: … also when only the kind differs');
select throws_ok(
  $$ select public.set_visit_rating(tests.fx('e_mario2'), null, 'restaurant', tests.fx('pho')) $$, 'P0001', 'visit_changed',
  'audit 4: … also for taking stars back');
select throws_ok($$ select public.rate_occurrence(tests.fx('home_a'), jsonb_build_array(
    jsonb_build_object('kind', 'insert', 'table', 'meal_plan_entries', 'row', jsonb_build_object(
      'id', tests.fx('e_today'), 'date', current_date - 1, 'slot_id', tests.fx('slot'), 'kind', 'restaurant',
      'restaurant_id', tests.fx('pho'), 'sort', 0))), tests.fx('e_today'), 4, 'restaurant', tests.fx('mario')) $$,
  'P0001', 'visit_changed', 'audit 4: rate_occurrence refuses another target too');
select is(tests.at_visit('e_mario2'), '2.0, 5.0', 'audit 4: the stars stay as they were');

-- 1: the rating at the entry was set by hand, with the same stars, between deletion and "Rückgängig".
select tests.rate('e_activity', 3);
delete from public.meal_plan_entries where id = tests.fx('e_activity');
select tests.clear_authentication();
update private.deletions set deleted_at = now() - interval '10 minutes' where kind = 'visit' and target_id = tests.fx('e_activity');
alter table public.activity_ratings disable trigger activity_ratings_set_timestamps;
update public.activity_ratings set updated_at = now() - interval '5 minutes' where activity_id = tests.fx('bouldern');
alter table public.activity_ratings enable trigger activity_ratings_set_timestamps;
select tests.authenticate_as(tests.fx('enrico'));
insert into public.meal_plan_entries (id, household_id, date, slot_id, kind, activity_id)
values (tests.fx('e_activity'), tests.fx('home_a'), current_date - 1, tests.fx('slot'), 'activity', tests.fx('bouldern'));
select is(tests.at_visit('e_activity') || ' / ' || tests.at_item('activity', tests.fx('bouldern'), 'enrico'), '3.0 / 3.0',
  'audit 1, REQ-004: a rating set by hand meanwhile stays one, also with the same stars');

-- 2: the entry went on with another target and its stars were withdrawn; the old snapshot is gone.
insert into public.meal_plan_entries (id, household_id, date, slot_id, kind, restaurant_id)
values (tests.fx('e_moved'), tests.fx('home_a'), current_date - 1, tests.fx('slot'), 'restaurant', tests.fx('mario'));
select tests.rate('e_moved', 1.5);
update public.meal_plan_entries set restaurant_id = tests.fx('pho') where id = tests.fx('e_moved');
select tests.rate('e_moved', null);
update public.meal_plan_entries set restaurant_id = tests.fx('mario') where id = tests.fx('e_moved');
select is(tests.at_visit('e_moved'), null, 'audit 2: withdrawn stars do not come back from an old snapshot');

-- 7: a recipe with the id of a restaurant is another target.
select tests.clear_authentication();
insert into public.recipes (id, household_id, title, servings, course)
values (tests.fx('mario'), tests.fx('home_a'), 'Gleiche Id', 2, 'main');
select tests.authenticate_as(tests.fx('enrico'));
select tests.rate('e_moved', 1.5);
update public.meal_plan_entries set kind = 'recipe', recipe_id = tests.fx('mario'), restaurant_id = null
where id = tests.fx('e_moved');
select is(tests.at_visit('e_moved'), null, 'audit 7: the stars of a restaurant do not pass to a recipe with the same id');
update public.meal_plan_entries set kind = 'restaurant', recipe_id = null, restaurant_id = tests.fx('mario')
where id = tests.fx('e_moved');
select is(tests.at_visit('e_moved'), '1.5', 'audit 7: … and come back with the restaurant');

-- 3, 5: pgTAP runs in one transaction and cannot see its own row locks, so this reads the function.
select matches(prosrc, 'for no key update of e', 'audit 3: two devices of one person rate one after the other')
from pg_proc where oid = 'private.set_visit_rating(uuid, numeric, text, uuid)'::regprocedure;
select matches(prosrc, 'public\.recipes .*for key share.*public\.restaurants .*for key share.*public\.activities .*for key share.*for no key update of e',
  'audit 5: the target is locked before the entry, as delete_recipe does')
from pg_proc where oid = 'private.set_visit_rating(uuid, numeric, text, uuid)'::regprocedure;

-- Someone else's "Rückgängig" gets nothing: the snapshot belongs to who deleted.
delete from public.meal_plan_entries where id = tests.fx('e_activity');
select tests.authenticate_as(tests.fx('nadja'));
insert into public.meal_plan_entries (id, household_id, date, slot_id, kind, activity_id)
values (tests.fx('e_activity'), tests.fx('home_a'), current_date - 1, tests.fx('slot'), 'activity', tests.fx('bouldern'));
select is(tests.at_visit('e_activity'), null, 'REQ-006: only the person who deleted brings the stars back');

-- A member who leaves takes her stars along; a household goes with everything.
select tests.clear_authentication();
delete from public.household_members where household_id = tests.fx('home_a') and profile_id = tests.fx('nadja');
select is(tests.at_visit('e_recipe'), '4.0', 'REQ-003: the stars of a former member do not stay');
select tests.authenticate_as(tests.fx('enrico'));
select tests.clear_authentication();
select set_config('request.jwt.claims', jsonb_build_object('sub', tests.fx('enrico'), 'role', 'authenticated')::text, true);
select lives_ok($$ delete from public.households where id = tests.fx('home_a') $$,
  'REQ-006: deleting a household with rated visits works');

select * from finish();
rollback;
