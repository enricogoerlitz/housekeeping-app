-- Spec 0139 "Sport: Strecke und Laufen": the Strecke of a training (workouts.track). save_workout
-- reads it (a missing key keeps the stored one, AC-004; null clears it, AC-005), the database checks
-- the limits of WorkoutTrackSchema in packages/core (AC-002), updated_by follows a changed Strecke
-- (AC-042), and only members of the household read or write it (AC-006).
begin;
\ir _helpers.psql
select plan(28);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
grant execute on function tests.fx(text) to anon, authenticated;

insert into fx (key, id) values
  ('enrico', tests.create_user('sport0139-enrico@example.com', 'Sport0139 Enrico')),
  ('nadja', tests.create_user('sport0139-nadja@example.com', 'Sport0139 Nadja')),
  ('stranger', tests.create_user('sport0139-stranger@example.com', 'Sport0139 Fremd'));
insert into fx (key, id) values
  ('home', tests.create_household('Sport0139 Zuhause', array[tests.fx('enrico'), tests.fx('nadja')])),
  ('away', tests.create_household('Sport0139 Fremd', array[tests.fx('stranger')]));
insert into fx (key) values ('run'), ('doc'), ('foreign');

-- A finished run of Enrico; p_set overrides keys (also 'track').
create function tests.run_doc(p_key text, p_set jsonb default '{}')
returns jsonb language sql stable
as $$
  select jsonb_build_object(
    'id', tests.fx(p_key), 'household_id', tests.fx('home'), 'member_id', tests.fx('enrico'),
    'sport_key', 'running', 'name', 'Sport0139 Morgenlauf', 'date', current_date,
    'status', 'done', 'started_at', null, 'duration_s', 2790, 'note', null, 'capture', null,
    'exercises', '[]'::jsonb,
    'track', jsonb_build_object('distanceM', 8200, 'intensity', 'g1', 'avgHr', 148, 'maxHr', 171,
      'elevationM', 42, 'kcal', 612, 'cadence', 168, 'steps', 5400,
      'splits', jsonb_build_array(
        jsonb_build_object('distanceM', 1000, 'durationS', 352),
        jsonb_build_object('distanceM', 1000, 'durationS', 344))),
    'edited_at', now() - interval '50 minutes') || p_set
$$;
create function tests.track_sql(p_track jsonb) returns text language sql stable
as $$ select format('select public.save_workout(%L, %L::jsonb, false)', tests.fx('home'),
  tests.run_doc('doc', jsonb_build_object('track', p_track))) $$;
grant execute on function tests.run_doc(text, jsonb), tests.track_sql(jsonb) to anon, authenticated;

-- ===================== Saving and reading (AC-001, AC-004, AC-005) =====================
select tests.authenticate_as(tests.fx('enrico'));
select is(public.save_workout(tests.fx('home'), tests.run_doc('run'), false), 'saved', 'AC-001: Enrico saves a run with a Strecke');
select is((select track from public.workouts where id = tests.fx('run')), tests.run_doc('run') -> 'track',
  'AC-001: … stored as sent, the unknown scalar field included');
select is(public.save_workout(tests.fx('home'),
    tests.run_doc('run', jsonb_build_object('edited_at', now() - interval '40 minutes', 'note', 'Sport0139 alt'))
      - 'track', false),
  'saved', 'AC-004: a document without the key (older app) is saved');
select is((select track ->> 'distanceM' from public.workouts where id = tests.fx('run')), '8200',
  'AC-004: … and the stored Strecke stays');
select is(public.save_workout(tests.fx('home'),
    tests.run_doc('run', jsonb_build_object('edited_at', now() - interval '30 minutes', 'track', null)), false),
  'saved', 'AC-005: a document with track null is saved');
select is((select track from public.workouts where id = tests.fx('run')), null::jsonb,
  'AC-005: … and has no Strecke any more');
select is(public.save_workout(tests.fx('home'),
    tests.run_doc('run', jsonb_build_object('edited_at', now() - interval '20 minutes')), false),
  'saved', 'the Strecke comes back with the next document');

-- ===================== Limits (AC-002) =====================
select throws_ok(tests.track_sql('{"distanceM": 1000001}'), '22023', 'invalid_workout', 'AC-002: 1 000 001 m are refused');
select throws_ok(tests.track_sql('{"distanceM": 0}'), '22023', 'invalid_workout', 'AC-002: 0 m are refused');
select throws_ok(tests.track_sql('{"distanceM": 5200.5}'), '22023', 'invalid_workout', 'AC-002: half metres are refused');
select throws_ok(tests.track_sql('{"avgHr": 251}'), '22023', 'invalid_workout', 'AC-002: pulse 251 is refused');
select throws_ok(tests.track_sql('{"maxHr": "171"}'), '22023', 'invalid_workout', 'AC-002: pulse as text is refused');
select throws_ok(tests.track_sql('{"elevationM": 10001}'), '22023', 'invalid_workout', 'AC-002: 10 001 Hm are refused');
select throws_ok(tests.track_sql('{"kcal": -1}'), '22023', 'invalid_workout', 'AC-002: negative calories are refused');
select throws_ok(tests.track_sql('{"cadence": 401}'), '22023', 'invalid_workout', 'AC-002: cadence 401 is refused');
select throws_ok(tests.track_sql('{"intensity": "G1"}'), '22023', 'invalid_workout', 'AC-002: an intensity with capitals is refused');
select throws_ok(tests.track_sql('{"steps": {"deep": 1}}'), '22023', 'invalid_workout', 'AC-002: an object as unknown field is refused');
select throws_ok(tests.track_sql('[1]'), '22023', 'invalid_workout', 'AC-002: a Strecke that is no object is refused');
select throws_ok(tests.track_sql(jsonb_build_object('splits',
    (select jsonb_agg(jsonb_build_object('distanceM', 1000, 'durationS', 300)) from generate_series(1, 101)))),
  '22023', 'invalid_workout', 'AC-002: 101 Teilstrecken are refused');
select throws_ok(tests.track_sql('{"splits": [{"distanceM": 1000, "durationS": 0}]}'), '22023', 'invalid_workout',
  'AC-002: a Teilstrecke of 0 s is refused');
select throws_ok(tests.track_sql('{"splits": [{"distanceM": 1000}]}'), '22023', 'invalid_workout',
  'AC-002: a Teilstrecke without time is refused');
select throws_ok(tests.track_sql(jsonb_build_object('note', repeat('x', 17000))), '22023', 'invalid_workout',
  'AC-002: a Strecke over 16 KB is refused');
select is(public.save_workout(tests.fx('home'), tests.run_doc('doc', jsonb_build_object('track',
    jsonb_build_object('distanceM', 1000000, 'splits',
      (select jsonb_agg(jsonb_build_object('distanceM', 100000, 'durationS', 86400)) from generate_series(1, 100)))
  )), false), 'saved', 'AC-002: the limits themselves are fine');

-- ===================== updated_by (AC-042) =====================
select tests.authenticate_as(tests.fx('nadja'));
select is(tests.affected(format('update public.workouts set track = %L::jsonb where id = %L',
    '{"distanceM": 8300}', tests.fx('run'))), 1, 'AC-042: Nadja changes the Strecke directly');
select is((select updated_by from public.workouts where id = tests.fx('run')), tests.fx('nadja'),
  'AC-042: … and updated_by is Nadja');

-- ===================== Other household, signed out (AC-006) =====================
select tests.authenticate_as(tests.fx('stranger'));
select throws_ok(format('select public.save_workout(%L, %L::jsonb, false)', tests.fx('home'),
    tests.run_doc('foreign')), '42501', 'not_member', 'AC-006: a stranger cannot save into the household');
select is(tests.affected(format('update public.workouts set track = null where id = %L', tests.fx('run'))), 0,
  'AC-006: … nor change the Strecke directly');
select tests.clear_authentication();
select throws_ok(format('select public.save_workout(%L, %L::jsonb, false)', tests.fx('home'),
    tests.run_doc('foreign')), '42501', null, 'AC-006: signed out nothing is saved');

select * from finish();
rollback;
