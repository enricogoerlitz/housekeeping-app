-- Spec 0096, REQ-001: "bis" (ends_at) of a restaurant or activity entry, a series and a moved
-- Termin, only to be shown; set and cleared through apply_changes (AC-001, AC-004, AC-005).
-- Negative tests: off the grid, not a time, a recipe entry, a cancelled Termin, foreign household,
-- signed out.
begin;
\ir _helpers.psql
select plan(15);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
grant execute on function tests.fx(text) to anon, authenticated;

create function tests.patch_sql(p_household text, p_table text, p_row text, p_changes jsonb) returns text
language sql stable
as $$
  select format('select public.apply_changes(%L, %L)', tests.fx(p_household),
                jsonb_build_array(jsonb_build_object('kind', 'patch', 'table', p_table,
                                                     'id', tests.fx(p_row), 'changes', p_changes)))
$$;
grant execute on function tests.patch_sql(text, text, text, jsonb) to anon, authenticated;

create function tests.insert_sql(p_household text, p_table text, p_row jsonb) returns text
language sql stable
as $$
  select format('select public.apply_changes(%L, %L)', tests.fx(p_household),
                jsonb_build_array(jsonb_build_object('kind', 'insert', 'table', p_table, 'row', p_row)))
$$;
grant execute on function tests.insert_sql(text, text, jsonb) to anon, authenticated;

insert into fx (key, id) values
  ('enrico', tests.create_user('enrico@example.com', 'Enrico')),
  ('ben', tests.create_user('ben@example.com', 'Ben'));
insert into fx (key, id) values
  ('home', tests.create_household('Enrico & Nadja', array[tests.fx('enrico')])),
  ('other', tests.create_household('B', array[tests.fx('ben')]));
insert into fx (key) values ('slot'), ('eislaufen'), ('pizza'), ('bouldern'), ('series'), ('moved'),
  ('cancelled'), ('new_entry'), ('lasagne');

update public.households
set meal_slots = jsonb_build_array(jsonb_build_object('id', tests.fx('slot'), 'name', 'Abend', 'sort', 0))
where id = tests.fx('home');
insert into public.activities (id, household_id, name, name_key, created_by) values
  (tests.fx('bouldern'), tests.fx('home'), 'Bouldern', 'bouldern', tests.fx('enrico'));
insert into public.recipes (id, household_id, title, servings) values
  (tests.fx('lasagne'), tests.fx('home'), 'Lasagne', 4);
insert into public.meal_plan_entries (id, household_id, date, slot_id, kind, activity_id, starts_at) values
  (tests.fx('eislaufen'), tests.fx('home'), '2026-12-05', tests.fx('slot'), 'activity', tests.fx('bouldern'), '10:00');
insert into public.meal_plan_entries (id, household_id, date, slot_id, kind, recipe_id) values
  (tests.fx('pizza'), tests.fx('home'), '2026-12-05', tests.fx('slot'), 'recipe', tests.fx('lasagne'));
insert into public.activity_series (id, household_id, activity_id, rule, starts_on, slot_id, starts_at) values
  (tests.fx('series'), tests.fx('home'), tests.fx('bouldern'), '{"type": "weekly", "every": 1, "weekdays": [3]}',
   '2026-12-02', tests.fx('slot'), '18:00');
insert into public.activity_series_exceptions (id, household_id, series_id, on_date, moved_to) values
  (tests.fx('moved'), tests.fx('home'), tests.fx('series'), '2026-12-09', '2026-12-10'),
  (tests.fx('cancelled'), tests.fx('home'), tests.fx('series'), '2026-12-16', null);

select has_column('public', 'meal_plan_entries', 'ends_at', 'REQ-001: plan entries have a "bis"');

select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.patch_sql('home', 'meal_plan_entries', 'eislaufen', '{"ends_at": "12:00"}'),
  'AC-001: "bis" 12:00 on "Eislaufen"');
select is((select ends_at from public.meal_plan_entries where id = tests.fx('eislaufen')), '12:00'::time,
  'AC-001: … is stored');
select is((select starts_at from public.meal_plan_entries where id = tests.fx('eislaufen')), '10:00'::time,
  'AC-001: … the time ("von") stays');
select lives_ok(tests.patch_sql('home', 'meal_plan_entries', 'eislaufen', '{"ends_at": "01:30"}'),
  'REQ-001: "bis" before "von" is allowed (past midnight)');
select lives_ok(tests.patch_sql('home', 'meal_plan_entries', 'eislaufen', '{"ends_at": null}'),
  'AC-004: "bis" can be removed');
select lives_ok(tests.insert_sql('home', 'meal_plan_entries', jsonb_build_object('id', tests.fx('new_entry'),
    'household_id', tests.fx('home'), 'date', '2026-12-06', 'slot_id', tests.fx('slot'), 'kind', 'activity',
    'activity_id', tests.fx('bouldern'), 'ends_at', '22:00')),
  'AC-002: a new entry with only "bis"');
select throws_ok(tests.patch_sql('home', 'meal_plan_entries', 'eislaufen', '{"ends_at": "12:03"}'),
  '23514', null, 'AC-005: a time off the five-minute grid is rejected');
select throws_ok(tests.patch_sql('home', 'meal_plan_entries', 'eislaufen', '{"ends_at": "abends"}'),
  '22007', null, 'AC-005: a text that is no time is rejected');
select throws_ok(tests.patch_sql('home', 'meal_plan_entries', 'pizza', '{"ends_at": "20:00"}'),
  '23514', null, 'Decision 2: a recipe entry has no "bis", as it has no "von"');
select lives_ok(tests.patch_sql('home', 'activity_series', 'series', '{"ends_at": "20:00"}'),
  'AC-006: a series "Bouldern" 18:00–20:00');
select lives_ok(tests.patch_sql('home', 'activity_series_exceptions', 'moved', '{"ends_at": "21:00"}'),
  'AC-006: a moved Termin carries its own "bis"');
select throws_ok(tests.patch_sql('home', 'activity_series_exceptions', 'cancelled', '{"ends_at": "21:00"}'),
  '23514', null, 'AC-006: a cancelled Termin has no "bis"');

select tests.authenticate_as(tests.fx('ben'));
select throws_ok(tests.patch_sql('home', 'meal_plan_entries', 'eislaufen', '{"ends_at": "23:00"}'),
  '42501', 'not_member', 'REQ-001: a member of another household cannot write "bis"');

select tests.authenticate_as_anon();
select throws_ok(tests.patch_sql('home', 'meal_plan_entries', 'eislaufen', '{"ends_at": "23:00"}'),
  '42501', null, 'REQ-001: a signed-out caller cannot write "bis"');

select * from finish();
rollback;
