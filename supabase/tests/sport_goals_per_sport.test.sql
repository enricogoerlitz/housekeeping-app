-- Spec 0234: a goal for one Sportart and "Strecke in Zeit" (kind 'distance'). Negative tests:
-- foreign household, signed out, another member, a shared one, missing and invalid values.
begin;
\ir _helpers.psql
select plan(41);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
grant execute on function tests.fx(text) to anon, authenticated;

insert into fx (key, id) values
  ('enrico', tests.create_user('enrico@example.com', 'Enrico')),
  ('nadja', tests.create_user('nadja@example.com', 'Nadja')),
  ('ben', tests.create_user('ben@example.com', 'Ben'));
insert into fx (key, id) values
  ('home', tests.create_household('Enrico & Nadja', array[tests.fx('enrico'), tests.fx('nadja')])),
  ('other', tests.create_household('B', array[tests.fx('ben')]));
insert into fx (key) values ('iso'), ('g_run'), ('g_old'), ('g_5k'), ('exercise');

create function tests.ops_sql(p_ops jsonb) returns text language sql stable
as $$ select format('select public.apply_changes(%L, %L)', tests.fx('home'), p_ops) $$;
create function tests.insert_sql(p_row jsonb) returns text language sql stable
as $$ select tests.ops_sql(jsonb_build_array(jsonb_build_object('kind', 'insert', 'table', 'sport_goals', 'row',
  jsonb_build_object('id', gen_random_uuid(), 'member_id', tests.fx('enrico'), 'shared', false,
    'starts_on', '2026-12-21') || p_row))) $$;
-- "10 km Laufen pro Woche" and "5 km unter 25:00", p_set overrides values.
create function tests.km(p_set jsonb) returns text language sql stable
as $$ select tests.insert_sql(jsonb_build_object('kind', 'amount', 'period', 'week', 'metric', 'km', 'target', 10,
  'sport_key', 'running') || p_set) $$;
create function tests.dist(p_set jsonb) returns text language sql stable
as $$ select tests.insert_sql(jsonb_build_object('kind', 'distance', 'sport_key', 'running', 'distance_m', 5000,
  'target', 1500, 'ends_on', '2027-03-31') || p_set) $$;
grant execute on function tests.ops_sql(jsonb), tests.insert_sql(jsonb), tests.km(jsonb), tests.dist(jsonb)
  to anon, authenticated;

-- ===================== Foreign household, signed out (AC-011) =====================
select * from tests.tenant_isolation('sport_goals',
  jsonb_build_object('id', tests.fx('iso'), 'household_id', tests.fx('home'), 'member_id', tests.fx('enrico'),
    'kind', 'distance', 'sport_key', 'running', 'distance_m', 5000, 'target', 1500, 'starts_on', '2026-12-21',
    'ends_on', '2027-03-31'),
  jsonb_build_object('distance_m', 10000, 'target', 3300),
  tests.fx('enrico'), tests.fx('ben'));

-- ===================== Setting and changing (AC-001, AC-005, AC-010) =====================
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.km(jsonb_build_object('id', tests.fx('g_run'))), 'AC-001: "10 km Laufen pro Woche"');
select lives_ok(tests.km(jsonb_build_object('id', tests.fx('g_old')) || '{"sport_key": null}'),
  'AC-003: a goal without a Sportart is taken as before');
select lives_ok(tests.insert_sql('{"kind": "frequency", "period": "week", "target": 2, "sport_key": "yoga"}'),
  'AC-001: "2 × Yoga pro Woche"');
select lives_ok(tests.insert_sql('{"kind": "amount", "period": "month", "metric": "hours", "target": 5,
  "sport_key": "strength", "shared": true, "member_id": null}'), 'AC-001: a shared goal for one Sportart');
select lives_ok(tests.dist(jsonb_build_object('id', tests.fx('g_5k'))), 'AC-005: "5 km unter 25:00"');
select lives_ok(tests.ops_sql(jsonb_build_array(jsonb_build_object('kind', 'patch', 'table', 'sport_goals',
    'id', tests.fx('g_run'), 'changes', '{"sport_key": null}'::jsonb))), 'AC-001: back to every Sportart');
select tests.authenticate_as(tests.fx('nadja'));
select results_eq(
  format('select sport_key, distance_m, target::integer from public.sport_goals where id = %L', tests.fx('g_5k')),
  $$ values ('running'::text, 5000, 1500) $$, 'AC-005: Nadja reads Enrico''s goal');
select is(tests.affected(format('update public.sport_goals set target = 1200 where id = %L', tests.fx('g_5k'))), 0,
  'AC-011: Nadja cannot change it');
select throws_ok(tests.dist('{}'), '42501', null, 'AC-011: Nadja cannot set one for Enrico');

-- ===================== What a released app writes keeps the new columns (AC-012) =====================
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.ops_sql(jsonb_build_array(jsonb_build_object('kind', 'patch', 'table', 'sport_goals',
    'id', tests.fx('g_5k'), 'changes', '{"archived_on": "2026-12-23"}'::jsonb))), 'AC-012: a patch of an old column');
select is((select distance_m from public.sport_goals where id = tests.fx('g_5k')), 5000,
  'AC-012: the distance stays');

-- ===================== Invalid values (AC-010) =====================
select throws_ok(tests.dist('{"shared": true, "member_id": null}'), '23514', null, 'AC-010: never shared');
select throws_ok(tests.dist('{"sport_key": null}'), '23514', null, 'AC-010: a Sportart is needed');
select throws_ok(tests.dist('{"distance_m": null}'), '23514', null, 'AC-010: a distance is needed');
select throws_ok(tests.dist('{"distance_m": 99}'), '23514', null, 'AC-010: 99 m are refused');
select throws_ok(tests.dist('{"distance_m": 1000001}'), '23514', null, 'AC-010: more than 1 000 km are refused');
select throws_ok(tests.dist('{"target": 59}'), '23514', null, 'AC-010: under a minute is refused');
select throws_ok(tests.dist('{"target": 1500.5}'), '23514', null, 'AC-010: half a second is refused');
select throws_ok(tests.dist('{"ends_on": null}'), '23514', null, 'AC-010: a last day is needed');
select throws_ok(tests.dist('{"period": "week"}'), '23514', null, 'AC-010: it has no period');
select throws_ok(tests.dist('{"metric": "km"}'), '23514', null, 'AC-010: it has no metric');
select throws_ok(tests.dist('{"sport_key": "quidditch"}'), '23514', null, 'AC-010: an unknown Sportart is refused');
select throws_ok(tests.km('{"distance_m": 5000}'), '23514', null, 'AC-010: a Mengenziel has no distance');
select throws_ok(tests.insert_sql(jsonb_build_object('kind', 'performance', 'metric', 'weight', 'target', 90,
    'exercise_id', tests.fx('exercise'), 'exercise_name', 'Bankdrücken', 'ends_on', '2027-03-31',
    'sport_key', 'strength')), '23514', null, 'AC-010: a Leistungsziel has no Sportart');

-- ===================== sync_pull, signed out =====================
select ok(
  (public.sync_pull(jsonb_build_object('households', jsonb_build_object(tests.fx('home')::text, '{}'::jsonb)))
     -> 'households' -> tests.fx('home')::text -> 'rows' -> 'sport_goals') @> jsonb_build_array(
     jsonb_build_object('id', tests.fx('g_5k'), 'sport_key', 'running', 'distance_m', 5000)),
  'AC-005: sync_pull delivers Sportart and distance');
select tests.clear_authentication();
set local role anon;
select throws_ok(tests.dist('{}'), '42501', null, 'AC-011: signed out nobody sets a goal');
reset role;

select * from finish();
rollback;
