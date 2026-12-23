-- Spec 0161 "Sport: Bouldern als Verlauf, Laufen auf einen Blick": the new values of a Strecke
-- (watts, strideCm, goal) and a route's note, checked by private.workout_track_valid and
-- private.workout_routes_valid with the limits of track-schema.ts and route-schema.ts (AC-031,
-- AC-032); a stranger or a signed-out caller still saves nothing (AC-033). Spec 0232, AC-020: the
-- Abschnitte of a run (track.laps) are one text the checks take without a change; a list is refused.
begin;
\ir _helpers.psql
select plan(25);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
grant execute on function tests.fx(text) to anon, authenticated;

insert into fx (key, id) values
  ('enrico', tests.create_user('sport0161-enrico@example.com', 'Sport0161 Enrico')),
  ('stranger', tests.create_user('sport0161-stranger@example.com', 'Sport0161 Fremd'));
insert into fx (key, id) values
  ('home', tests.create_household('Sport0161 Zuhause', array[tests.fx('enrico')])),
  ('away', tests.create_household('Sport0161 Fremd', array[tests.fx('stranger')]));
insert into fx (key) values ('run'), ('boulder'), ('doc'), ('r1'), ('laps');

-- A finished training of Enrico; p_set overrides keys.
create function tests.doc(p_key text, p_sport text, p_set jsonb default '{}')
returns jsonb language sql stable
as $$
  select jsonb_build_object(
    'id', tests.fx(p_key), 'household_id', tests.fx('home'), 'member_id', tests.fx('enrico'),
    'sport_key', p_sport, 'name', 'Sport0161', 'date', current_date, 'status', 'done',
    'started_at', null, 'duration_s', 1710, 'note', null, 'capture', null,
    'exercises', '[]'::jsonb, 'edited_at', now() - interval '50 minutes') || p_set
$$;
create function tests.track_sql(p_track jsonb) returns text language sql stable
as $$ select format('select public.save_workout(%L, %L::jsonb, false)', tests.fx('home'),
  tests.doc('doc', 'running', jsonb_build_object('track', p_track))) $$;
create function tests.route_sql(p_route jsonb) returns text language sql stable
as $$ select format('select public.save_workout(%L, %L::jsonb, false)', tests.fx('home'),
  tests.doc('doc', 'bouldering', jsonb_build_object('routes', jsonb_build_array(
    jsonb_build_object('id', tests.fx('r1'), 'attempts', 0) || p_route)))) $$;
grant execute on function tests.doc(text, text, jsonb), tests.track_sql(jsonb), tests.route_sql(jsonb)
  to anon, authenticated;

-- ===================== Saving (AC-031) =====================
select tests.authenticate_as(tests.fx('enrico'));
select is(public.save_workout(tests.fx('home'), tests.doc('run', 'running', jsonb_build_object('track',
    jsonb_build_object('distanceM', 5200, 'watts', 240, 'strideCm', 105, 'goal', 'Ø 7''30'''' 5km'))), false),
  'saved', 'AC-031: a run with Watt, Schrittlänge and Ziel is saved');
select is((select track from public.workouts where id = tests.fx('run')),
  '{"distanceM": 5200, "watts": 240, "strideCm": 105, "goal": "Ø 7''30'''' 5km"}'::jsonb,
  'AC-031: … and stored as sent');
select is(public.save_workout(tests.fx('home'), tests.doc('boulder', 'bouldering', jsonb_build_object('routes',
    jsonb_build_array(jsonb_build_object('id', tests.fx('r1'), 'color', 'yellow', 'attempts', 2,
      'note', 'Überhang links')))), false),
  'saved', 'AC-031: a route with a Notiz is saved');
select is((select routes -> 0 ->> 'note' from public.workouts where id = tests.fx('boulder')), 'Überhang links',
  'AC-031: … and keeps it');
select is(public.save_workout(tests.fx('home'), tests.doc('doc', 'running', jsonb_build_object('track',
    jsonb_build_object('watts', 0, 'strideCm', 300, 'goal', repeat('x', 80)))), false),
  'saved', 'AC-031: the limits themselves are fine');

-- ===================== Abschnitte (spec 0232, AC-020) =====================
select is(public.save_workout(tests.fx('home'), tests.doc('laps', 'running', jsonb_build_object('track',
    jsonb_build_object('distanceM', 3000, 'laps', 'w2000/750 l400/105 r200/80 l400/'))), false),
  'saved', '0232 AC-020: a run with Abschnitte is saved');
select is((select track ->> 'laps' from public.workouts where id = tests.fx('laps')),
  'w2000/750 l400/105 r200/80 l400/', '0232 AC-020: … and stored as sent');
select throws_ok(tests.track_sql('{"laps": [{"distanceM": 400}]}'), '22023', 'invalid_workout',
  '0232 AC-020: a list of Abschnitte is refused');

-- ===================== Limits (AC-032) =====================
select throws_ok(tests.track_sql('{"watts": 2001}'), '22023', 'invalid_workout', 'AC-032: 2 001 W are refused');
select throws_ok(tests.track_sql('{"watts": 240.5}'), '22023', 'invalid_workout', 'AC-032: half watts are refused');
select throws_ok(tests.track_sql('{"watts": "240"}'), '22023', 'invalid_workout', 'AC-032: watts as text are refused');
select throws_ok(tests.track_sql('{"strideCm": 29}'), '22023', 'invalid_workout', 'AC-032: a stride of 29 cm is refused');
select throws_ok(tests.track_sql('{"strideCm": 301}'), '22023', 'invalid_workout', 'AC-032: a stride of 301 cm is refused');
select throws_ok(tests.track_sql('{"goal": ""}'), '22023', 'invalid_workout', 'AC-032: an empty goal is refused');
select throws_ok(tests.track_sql('{"goal": "   "}'), '22023', 'invalid_workout', 'AC-032: a blank goal is refused');
select throws_ok(tests.track_sql(jsonb_build_object('goal', 'a' || chr(10) || 'b')), '22023', 'invalid_workout',
  'AC-032: a goal with a line break is refused');
select throws_ok(tests.track_sql(jsonb_build_object('goal', repeat('x', 81))), '22023', 'invalid_workout',
  'AC-032: a goal of 81 characters is refused');
select throws_ok(tests.track_sql('{"goal": 5}'), '22023', 'invalid_workout', 'AC-032: a goal as number is refused');
select throws_ok(tests.route_sql(jsonb_build_object('note', repeat('x', 121))), '22023', 'invalid_workout',
  'AC-032: a route Notiz of 121 characters is refused');
select throws_ok(tests.route_sql('{"note": " "}'), '22023', 'invalid_workout', 'AC-032: a blank route Notiz is refused');
select throws_ok(tests.route_sql(jsonb_build_object('note', 'a' || chr(8203) || 'b')), '22023', 'invalid_workout',
  'AC-032: a route Notiz with an invisible character is refused');

-- ===================== Other household, signed out (AC-033) =====================
select tests.authenticate_as(tests.fx('stranger'));
select throws_ok(format('select public.save_workout(%L, %L::jsonb, false)', tests.fx('home'),
    tests.doc('doc', 'running', '{"track": {"watts": 240}}')), '42501', 'not_member',
  'AC-033: a stranger cannot save a run into the household');
select is(tests.affected(format('update public.workouts set track = %L::jsonb where id = %L',
    '{"watts": 1}', tests.fx('run'))), 0, 'AC-033: … nor change the Strecke directly');
select throws_ok(format('select public.save_workout(%L, %L::jsonb, false)', tests.fx('home'),
    tests.doc('doc', 'running', '{"track": {"laps": "l400/105"}}')), '42501', 'not_member',
  '0232 AC-020: a stranger cannot save Abschnitte into the household');
select tests.clear_authentication();
select throws_ok(format('select public.save_workout(%L, %L::jsonb, false)', tests.fx('home'),
    tests.doc('doc', 'running', '{"track": {"watts": 240}}')), '42501', null,
  'AC-033: signed out nothing is saved');

select * from finish();
rollback;
