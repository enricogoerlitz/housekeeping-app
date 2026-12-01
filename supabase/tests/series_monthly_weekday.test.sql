-- Spec 0074, REQ-001: the rule "n-ter Wochentag im Monat" ({"type": "monthlyWeekday", "ordinal":
-- 1–4 | -1, "weekday": 1–7}) for series. Negative tests: ordinal 5, 0, 1.0, -0, 1e400, weekday 8, a text
-- instead of a number, an extra key, a Dauerposten with this rule, a member of another
-- household, signed out.
begin;
\ir _helpers.psql
select plan(13);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
create function tests.series_sql(p_id text, p_rule jsonb) returns text language sql stable
as $$ select format('select public.apply_changes(%L, %L)', tests.fx('home'),
  jsonb_build_array(jsonb_build_object('kind', 'insert', 'table', 'activity_series', 'row',
    jsonb_build_object('id', tests.fx(p_id), 'household_id', tests.fx('home'), 'rule', p_rule,
                       'recipe_id', tests.fx('pizza'), 'starts_on', '2026-12-04',
                       'slot_id', tests.fx('slot'))))) $$;
grant execute on all functions in schema tests to anon, authenticated;

insert into fx (key, id) values
  ('enrico', tests.create_user('enrico@example.com', 'Enrico')),
  ('ben', tests.create_user('ben@example.com', 'Ben'));
insert into fx (key, id) values
  ('home', tests.create_household('Enrico & Nadja', array[tests.fx('enrico')])),
  ('other', tests.create_household('WG', array[tests.fx('ben')]));
insert into fx (key) values
  ('slot'), ('pizza'), ('cola'), ('s_first'), ('s_last'), ('s_bad'), ('r_cola');

update public.households
set meal_slots = jsonb_build_array(jsonb_build_object('id', tests.fx('slot'), 'name', 'Abend', 'sort', 0))
where id = tests.fx('home');
insert into public.recipes (id, household_id, title) values (tests.fx('pizza'), tests.fx('home'), 'Pizza');
insert into public.articles (id, household_id, name, name_key)
values (tests.fx('cola'), tests.fx('home'), 'Cola', 'cola');

select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.series_sql('s_first', '{"type": "monthlyWeekday", "ordinal": 1, "weekday": 5}'),
  'AC-001: "Pizza" on the first Friday of every month is a series');
select lives_ok(tests.series_sql('s_last', '{"type": "monthlyWeekday", "ordinal": -1, "weekday": 2}'),
  'AC-003: … and on the last Tuesday');
select throws_ok(tests.series_sql('s_bad', '{"type": "monthlyWeekday", "ordinal": 5, "weekday": 2}'),
  '23514', null, 'AC-003: there is no fifth weekday');
select throws_ok(tests.series_sql('s_bad', '{"type": "monthlyWeekday", "ordinal": 0, "weekday": 2}'),
  '23514', null, 'an ordinal 0 is refused');
select throws_ok(tests.series_sql('s_bad', '{"type": "monthlyWeekday", "ordinal": 1, "weekday": 8}'),
  '23514', null, 'a weekday 8 is refused');
select throws_ok(tests.series_sql('s_bad', '{"type": "monthlyWeekday", "ordinal": "1", "weekday": 5}'),
  '23514', null, 'an ordinal as text is refused');
select throws_ok(tests.series_sql('s_bad', '{"type": "monthlyWeekday", "ordinal": 1.0, "weekday": 5}'),
  '23514', null, 'security check 01.12.: an ordinal 1.0 is refused');
select throws_ok(tests.series_sql('s_bad', '{"type": "monthlyWeekday", "ordinal": -0, "weekday": 5}'),
  '23514', null, 'security check 01.12.: an ordinal -0 is refused');
select throws_ok(tests.series_sql('s_bad', '{"type": "monthlyWeekday", "ordinal": 1e400, "weekday": 5}'),
  '23514', null, 'security check 01.12.: a huge ordinal is refused without an error');
select throws_ok(tests.series_sql('s_bad', '{"type": "monthlyWeekday", "ordinal": 1, "weekday": 5, "day": 4}'),
  '23514', null, 'an extra key is refused');
select throws_ok(format('select public.apply_changes(%L, %L)', tests.fx('home'),
  jsonb_build_array(jsonb_build_object('kind', 'insert', 'table', 'recurring_items', 'row',
    jsonb_build_object('id', tests.fx('r_cola'), 'article_id', tests.fx('cola'),
                       'rule', '{"type": "monthlyWeekday", "ordinal": 1, "weekday": 5}'::jsonb,
                       'starts_on', '2026-12-04')))),
  '23514', null, 'decision 1: a Dauerposten keeps its rhythms (no "n-ter Wochentag")');

select tests.authenticate_as(tests.fx('ben'));
select throws_ok(tests.series_sql('s_bad', '{"type": "monthlyWeekday", "ordinal": 1, "weekday": 5}'),
  '42501', 'not_member', 'a member of another household cannot plan a series here');

select tests.authenticate_as_anon();
select throws_ok(tests.series_sql('s_bad', '{"type": "monthlyWeekday", "ordinal": 1, "weekday": 5}'),
  '42501', null, 'signed out nobody plans a series');

select * from finish();
rollback;
