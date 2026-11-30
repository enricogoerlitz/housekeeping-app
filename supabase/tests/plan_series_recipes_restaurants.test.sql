-- Spec 0071, REQ-007: series of recipes and restaurants (activity_series.recipe_id/restaurant_id,
-- exactly one target). Negative tests: two or no targets, a recipe of another household, the
-- target patched, a foreign member (also restoring), signed out; "Rückgängig" of a deleted recipe or restaurant
-- brings its series and their exceptions back.
begin;
\ir _helpers.psql
select plan(21);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
create function tests.series_sql(p_id text, p_target jsonb) returns text language sql stable
as $$ select format('select public.apply_changes(%L, %L)', tests.fx('home'),
  jsonb_build_array(jsonb_build_object('kind', 'insert', 'table', 'activity_series', 'row',
    jsonb_build_object('id', tests.fx(p_id), 'household_id', tests.fx('home'),
                       'rule', '{"type": "weekly", "every": 1, "weekdays": [5]}'::jsonb,
                       'starts_on', '2026-12-04', 'slot_id', tests.fx('slot')) || p_target))) $$;
create function tests.patch_sql(p_id text, p_changes jsonb) returns text language sql stable
as $$ select format('select public.apply_changes(%L, %L)', tests.fx('home'),
  jsonb_build_array(jsonb_build_object('kind', 'patch', 'table', 'activity_series',
                                       'id', tests.fx(p_id), 'changes', p_changes))) $$;
grant execute on all functions in schema tests to anon, authenticated;

insert into fx (key, id) values
  ('enrico', tests.create_user('enrico@example.com', 'Enrico')),
  ('ben', tests.create_user('ben@example.com', 'Ben'));
insert into fx (key, id) values
  ('home', tests.create_household('Enrico & Nadja', array[tests.fx('enrico')])),
  ('other', tests.create_household('WG', array[tests.fx('ben')]));
insert into fx (key) values
  ('slot'), ('pizza'), ('pizza_b'), ('enzo'), ('bouldern'),
  ('s_recipe'), ('s_rest'), ('s_both'), ('s_none'), ('s_foreign'), ('x_recipe');

update public.households
set meal_slots = jsonb_build_array(jsonb_build_object('id', tests.fx('slot'), 'name', 'Abend', 'sort', 0))
where id = tests.fx('home');
insert into public.recipes (id, household_id, title) values
  (tests.fx('pizza'), tests.fx('home'), 'Pizza'),
  (tests.fx('pizza_b'), tests.fx('other'), 'Pizza B');
insert into public.restaurants (id, household_id, name) values (tests.fx('enzo'), tests.fx('home'), 'Da Enzo');
insert into public.activities (id, household_id, name, name_key)
values (tests.fx('bouldern'), tests.fx('home'), 'Bouldern', 'bouldern');

select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.series_sql('s_recipe', jsonb_build_object('recipe_id', tests.fx('pizza'))),
  'REQ-007: "Pizza" every Friday is a series');
select lives_ok(tests.series_sql('s_rest', jsonb_build_object('restaurant_id', tests.fx('enzo'))),
  'REQ-007: "Da Enzo" every Friday is a series');
select throws_ok(tests.series_sql('s_both', jsonb_build_object('recipe_id', tests.fx('pizza'),
                                                               'activity_id', tests.fx('bouldern'))),
  '23514', null, 'REQ-007: a series has exactly one target, not two');
select throws_ok(tests.series_sql('s_none', '{}'::jsonb),
  '23514', null, 'REQ-007: a series without a target is refused');
select throws_ok(tests.series_sql('s_foreign', jsonb_build_object('recipe_id', tests.fx('pizza_b'))),
  '23503', null, 'REQ-007: a recipe of another household cannot be planned as a series');
select throws_ok(tests.patch_sql('s_recipe', jsonb_build_object('recipe_id', tests.fx('pizza_b'))),
  '22023', 'invalid_change', 'REQ-007: a series keeps its recipe');
select lives_ok(tests.patch_sql('s_recipe', '{"guests": 2}'::jsonb),
  'REQ-007: the series itself can be changed');
select lives_ok(format('select public.apply_changes(%L, %L)', tests.fx('home'), jsonb_build_array(
  jsonb_build_object('kind', 'insert', 'table', 'activity_series_exceptions', 'row', jsonb_build_object(
    'id', tests.fx('x_recipe'), 'household_id', tests.fx('home'), 'series_id', tests.fx('s_recipe'),
    'on_date', '2026-12-11')))),
  'REQ-007: one Termin of the recipe series is cancelled');

select lives_ok(format('select public.delete_recipe(%L, %L)', tests.fx('pizza'), current_date),
  'REQ-007: deleting "Pizza"');
select is((select count(*)::int from public.activity_series where id = tests.fx('s_recipe')), 0,
  'REQ-007: … takes its series with it');
select ok(exists (select 1 from public.deleted_records d
                  where d.table_name = 'activity_series' and d.record_id = tests.fx('s_recipe')::text),
  'REQ-007: … and the devices learn that the series is gone');
select lives_ok(format('select public.restore_recipe(%L)', tests.fx('pizza')),
  'REQ-007: "Rückgängig" of the recipe');
select is((select guests from public.activity_series where id = tests.fx('s_recipe') and recipe_id = tests.fx('pizza')), 2,
  'REQ-007: … brings its series back as it was');
select is((select count(*)::int from public.activity_series_exceptions where id = tests.fx('x_recipe')), 1,
  'REQ-007: … with the cancelled Termin');

select lives_ok(format('select public.delete_restaurant(%L, %L)', tests.fx('enzo'), current_date),
  'REQ-007: deleting "Da Enzo" takes its series');
select lives_ok(format('select public.restore_restaurant(%L)', tests.fx('enzo')),
  'REQ-007: "Rückgängig" of the restaurant');
select is((select count(*)::int from public.activity_series where id = tests.fx('s_rest') and restaurant_id = tests.fx('enzo')), 1,
  'REQ-007: … brings its series back');

select lives_ok(format('select public.delete_recipe(%L, %L)', tests.fx('pizza'), current_date),
  'REQ-007: "Pizza" deleted once more, its series with it');

select tests.authenticate_as(tests.fx('ben'));
select throws_ok(tests.series_sql('s_none', jsonb_build_object('recipe_id', tests.fx('pizza'))),
  '42501', 'not_member', 'REQ-007: a member of another household cannot plan a series here');
select throws_ok(format('select public.restore_recipe(%L)', tests.fx('pizza')),
  'P0002', 'recipe_not_restorable',
  'REQ-007 (security check 30.11.): a member of another household cannot bring "Pizza" and its series back');

select tests.authenticate_as_anon();
select throws_ok(tests.series_sql('s_none', jsonb_build_object('recipe_id', tests.fx('pizza'))),
  '42501', null, 'REQ-007 (security check 30.11.): signed out nobody plans a series');

select * from finish();
rollback;
