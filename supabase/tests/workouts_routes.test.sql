-- Spec 0144 "Sport: Bouldern, Klettern und Matte": the Routen of a training (workouts.routes).
-- save_workout reads them (a missing key keeps the stored ones, AC-004; null empties them, AC-038),
-- the database checks the limits of WorkoutRouteSchema in packages/core (AC-002), updated_by follows
-- changed Routen (AC-037), and only members of the household read or write them (AC-005).
begin;
\ir _helpers.psql
select plan(33);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
grant execute on function tests.fx(text) to anon, authenticated;

insert into fx (key, id) values
  ('enrico', tests.create_user('sport0144-enrico@example.com', 'Sport0144 Enrico')),
  ('nadja', tests.create_user('sport0144-nadja@example.com', 'Sport0144 Nadja')),
  ('stranger', tests.create_user('sport0144-stranger@example.com', 'Sport0144 Fremd'));
insert into fx (key, id) values
  ('home', tests.create_household('Sport0144 Zuhause', array[tests.fx('enrico'), tests.fx('nadja')])),
  ('away', tests.create_household('Sport0144 Fremd', array[tests.fx('stranger')]));
insert into fx (key) values ('boulder'), ('doc'), ('foreign'), ('r1'), ('r2');

-- A finished bouldering session of Enrico; p_set overrides keys (also 'routes').
create function tests.boulder_doc(p_key text, p_set jsonb default '{}')
returns jsonb language sql stable
as $$
  select jsonb_build_object(
    'id', tests.fx(p_key), 'household_id', tests.fx('home'), 'member_id', tests.fx('enrico'),
    'sport_key', 'bouldering', 'name', 'Sport0144 Halle', 'date', current_date,
    'status', 'done', 'started_at', null, 'duration_s', 5400, 'note', null, 'capture', null,
    'exercises', '[]'::jsonb,
    'routes', jsonb_build_array(
      jsonb_build_object('id', tests.fx('r1'), 'grade', '6A', 'color', 'yellow', 'attempts', 1,
        'result', 'flash', 'wall', 'Überhang'),
      jsonb_build_object('id', tests.fx('r2'), 'grade', '6B+', 'color', 'black', 'name', 'Die Kante',
        'attempts', 4, 'result', 'project')),
    'edited_at', now() - interval '50 minutes') || p_set
$$;
create function tests.route_sql(p_route jsonb) returns text language sql stable
as $$ select format('select public.save_workout(%L, %L::jsonb, false)', tests.fx('home'),
  tests.boulder_doc('doc', jsonb_build_object('routes', jsonb_build_array(
    jsonb_build_object('id', tests.fx('r1'), 'attempts', 0) || p_route)))) $$;
grant execute on function tests.boulder_doc(text, jsonb), tests.route_sql(jsonb) to anon, authenticated;

-- ===================== Saving and reading (AC-001, AC-004, AC-038) =====================
select tests.authenticate_as(tests.fx('enrico'));
select is(public.save_workout(tests.fx('home'), tests.boulder_doc('boulder'), false), 'saved',
  'AC-001: Enrico saves a session with Routen');
select is((select routes from public.workouts where id = tests.fx('boulder')), tests.boulder_doc('boulder') -> 'routes',
  'AC-001: … stored as sent, in order, the unknown scalar field included');
select is(public.save_workout(tests.fx('home'),
    tests.boulder_doc('boulder', jsonb_build_object('edited_at', now() - interval '40 minutes', 'note', 'Sport0144 alt'))
      - 'routes', false),
  'saved', 'AC-004: a document without the key (older app) is saved');
select is((select jsonb_array_length(routes) from public.workouts where id = tests.fx('boulder')), 2,
  'AC-004: … and the stored Routen stay');
select is(public.save_workout(tests.fx('home'),
    tests.boulder_doc('boulder', jsonb_build_object('edited_at', now() - interval '30 minutes', 'routes', null)), false),
  'saved', 'AC-038: a document with routes null is saved');
select is((select routes from public.workouts where id = tests.fx('boulder')), '[]'::jsonb,
  'AC-038: … and has no Routen any more');
select is(public.save_workout(tests.fx('home'),
    tests.boulder_doc('boulder', jsonb_build_object('edited_at', now() - interval '20 minutes')), false),
  'saved', 'the Routen come back with the next document');
select is(public.save_workout(tests.fx('home'), tests.boulder_doc('foreign') - 'routes', false), 'saved',
  'a new training without the key gets no Routen');
select is((select routes from public.workouts where id = tests.fx('foreign')), '[]'::jsonb,
  '… but an empty list');

-- ===================== Limits (AC-002) =====================
select throws_ok(tests.route_sql('{"grade": "6Z"}'), '22023', 'invalid_workout', 'AC-002: grade 6Z is refused');
select throws_ok(tests.route_sql('{"grade": "13"}'), '22023', 'invalid_workout', 'AC-002: grade 13 is refused');
select throws_ok(tests.route_sql('{"grade": "7a-"}'), '22023', 'invalid_workout', 'AC-002: grade 7a- is refused');
select throws_ok(tests.route_sql('{"grade": 6}'), '22023', 'invalid_workout', 'AC-002: a grade as number is refused');
select throws_ok(tests.route_sql('{"attempts": 1000}'), '22023', 'invalid_workout', 'AC-002: 1 000 attempts are refused');
select throws_ok(tests.route_sql('{"attempts": 1.5}'), '22023', 'invalid_workout', 'AC-002: half attempts are refused');
select throws_ok(tests.route_sql('{"color": "Gelb"}'), '22023', 'invalid_workout', 'AC-002: a colour with capitals is refused');
select throws_ok(tests.route_sql('{"result": "top!"}'), '22023', 'invalid_workout', 'AC-002: a result key with a sign is refused');
select throws_ok(tests.route_sql(jsonb_build_object('name', repeat('x', 41))), '22023', 'invalid_workout',
  'AC-002: a name of 41 characters is refused');
select throws_ok(tests.route_sql('{"name": "   "}'), '22023', 'invalid_workout', 'AC-002: a blank name is refused');
select throws_ok(tests.route_sql(jsonb_build_object('name', E'a\nb')), '22023', 'invalid_workout',
  'AC-002: a name with a line break is refused');
select throws_ok(tests.route_sql('{"wall": {"side": "links"}}'), '22023', 'invalid_workout', 'AC-002: an object as unknown field is refused');
select throws_ok(format('select public.save_workout(%L, %L::jsonb, false)', tests.fx('home'),
    tests.boulder_doc('doc', jsonb_build_object('routes', jsonb_build_array(jsonb_build_object('attempts', 0))))),
  '22023', 'invalid_workout', 'AC-002: a route without id is refused');
select throws_ok(format('select public.save_workout(%L, %L::jsonb, false)', tests.fx('home'),
    tests.boulder_doc('doc', jsonb_build_object('routes', jsonb_build_array(jsonb_build_object('id', tests.fx('r1')))))),
  '22023', 'invalid_workout', 'AC-002: a route without attempts is refused');
select throws_ok(format('select public.save_workout(%L, %L::jsonb, false)', tests.fx('home'),
    tests.boulder_doc('doc', jsonb_build_object('routes', '{"id": 1}'::jsonb))),
  '22023', 'invalid_workout', 'AC-002: Routen that are no list are refused');
select throws_ok(format('select public.save_workout(%L, %L::jsonb, false)', tests.fx('home'),
    tests.boulder_doc('doc', jsonb_build_object('routes',
      (select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'attempts', 0)) from generate_series(1, 101))))),
  '22023', 'invalid_workout', 'AC-002: 101 Routen are refused');
select throws_ok(format('select public.save_workout(%L, %L::jsonb, false)', tests.fx('home'),
    tests.boulder_doc('doc', jsonb_build_object('routes',
      (select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'attempts', 0, 'note', repeat('ü', 200)))
       from generate_series(1, 100))))),
  '22023', 'invalid_workout', 'AC-002: Routen over 32 KB are refused');
select is(public.save_workout(tests.fx('home'), tests.boulder_doc('doc', jsonb_build_object('routes',
    (select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'grade', '11+', 'color', 'yellow',
       'name', repeat('€', 40), 'attempts', 999, 'result', 'project')) from generate_series(1, 100)))), false),
  'saved', 'AC-002: the limits themselves are fine');

-- ===================== updated_by (AC-037) =====================
select tests.authenticate_as(tests.fx('nadja'));
select is(tests.affected(format('update public.workouts set routes = %L::jsonb where id = %L',
    jsonb_build_array(jsonb_build_object('id', tests.fx('r1'), 'grade', '6A', 'attempts', 2, 'result', 'top')),
    tests.fx('boulder'))), 1, 'AC-037: Nadja changes the Routen directly');
select is((select updated_by from public.workouts where id = tests.fx('boulder')), tests.fx('nadja'),
  'AC-037: … and updated_by is Nadja');

-- ===================== Other household, signed out (AC-005) =====================
select tests.authenticate_as(tests.fx('stranger'));
select throws_ok(format('select public.save_workout(%L, %L::jsonb, false)', tests.fx('home'),
    tests.boulder_doc('foreign')), '42501', 'not_member', 'AC-005: a stranger cannot save into the household');
select is(tests.affected(format('update public.workouts set routes = %L::jsonb where id = %L', '[]', tests.fx('boulder'))), 0,
  'AC-005: … nor change the Routen directly');
select tests.authenticate_as_anon();
select throws_ok(format('select public.save_workout(%L, %L::jsonb, false)', tests.fx('home'),
    tests.boulder_doc('foreign')), '42501', null, 'AC-005: signed out nothing is saved');
select throws_ok(format('update public.workouts set routes = %L::jsonb where id = %L', '[]', tests.fx('boulder')),
  '42501', null, 'AC-005: … nor are the Routen changed directly');

select * from finish();
rollback;
