-- Spec 0130 "Sport: Katalog": the tables sport_types, equipment and exercises with the Startkatalog
-- of every household, activities.sport_keys and household_members.sport_color with set_sport_color.
-- Negative tests: foreign household, signed out, invalid input, foreign references, another
-- member's colour, deleting catalogue entries next to trainings.
begin;
\ir _helpers.psql
select plan(106);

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
  ('home', tests.create_household('Sport0130 Enrico & Nadja', array[tests.fx('enrico'), tests.fx('nadja')])),
  ('other', tests.create_household('Sport0130 B', array[tests.fx('ben')]));
insert into fx (key) values ('iso_type'), ('iso_eq'), ('iso_ex'), ('new_ex'), ('dup_ex'), ('bad'), ('workout'),
  ('mcfit'), ('wx');

-- Ids of catalogue rows by table, household and name key (as postgres).
create function tests.ex(p_household text, p_key text) returns uuid language sql stable
as $$ select id from public.exercises where household_id = tests.fx(p_household) and name_key = p_key $$;
create function tests.eq(p_household text, p_key text) returns uuid language sql stable
as $$ select id from public.equipment where household_id = tests.fx(p_household) and name_key = p_key $$;
create function tests.ops_sql(p_ops jsonb) returns text language sql stable
as $$ select format('select public.apply_changes(%L, %L)', tests.fx('home'), p_ops) $$;
create function tests.ex_sql(p_set jsonb) returns text language sql stable
as $$ select format(
  'insert into public.exercises (id, household_id, name, name_key, log_type, body_parts, aliases, equipment_id) '
  'select id, household_id, name, name_key, log_type, body_parts, aliases, equipment_id '
  'from jsonb_populate_record(null::public.exercises, %L::jsonb)',
  jsonb_build_object('id', gen_random_uuid(), 'household_id', tests.fx('home'), 'name', 'Sport0130 Übung',
    'name_key', 'sport0130 uebung', 'log_type', 'reps', 'body_parts', '{}'::text[], 'aliases', '{}'::text[]) || p_set) $$;
grant execute on function tests.ops_sql(jsonb), tests.ex_sql(jsonb), tests.ex(text, text), tests.eq(text, text)
  to authenticated;
-- Rows of the other household, read now as postgres (RLS hides them from Enrico later).
insert into fx (key, id) values ('other_matte', tests.eq('other', 'matte')), ('other_lh', tests.eq('other', 'langhantel'));

select has_table('public', 'sport_types', 'REQ-001: the Sportarten of a household are a table');
select has_table('public', 'equipment', 'REQ-002: the Trainingsgeräte of a household are a table');
select has_table('public', 'exercises', 'REQ-002: the Übungen of a household are a table');

-- ===================== Startkatalog (AC-001, AC-002, AC-005, AC-006) =====================
select is((select count(*)::int from public.sport_types where household_id = tests.fx('home')), 18,
  'AC-002: a new household has the 18 Sportarten');
select is((select count(*)::int from public.exercises where household_id = tests.fx('home')), 133,
  'AC-002: … the 133 Übungen of the Startkatalog');
select is((select count(*)::int from public.equipment where household_id = tests.fx('home')), 72,
  'AC-002: … and its 72 Geräte');
select is(
  (select array_agg(key order by sort) from public.sport_types where household_id = tests.fx('home')),
  array['strength', 'cardio', 'functional', 'mat', 'mobility', 'running', 'cycling', 'swimming', 'hiking',
    'walking', 'bouldering', 'climbing', 'tennis', 'table_tennis', 'badminton', 'yoga', 'class', 'other'],
  'AC-001: the Sportarten carry the stable keys of the fixed list, in its order');
select is(
  (select jsonb_build_object('name', name, 'icon', icon, 'log_form', log_form) from public.sport_types
   where household_id = tests.fx('home') and key = 'running'),
  jsonb_build_object('name', 'Laufen', 'icon', 'footprints', 'log_form', 'distance'),
  'AC-001: "Laufen" with its symbol and Grundform Strecke');
select is(
  (select count(*)::int from public.households h
   where (select count(*) from public.sport_types t where t.household_id = h.id) <> 18
      or (select count(*) from public.exercises e where e.household_id = h.id) < 1),
  0, 'AC-001, AC-005: every household of the database has Sportarten and Übungen (existing ones by the migration)');
select is(
  (select jsonb_build_object('name', e.name, 'log_type', e.log_type, 'body_parts', e.body_parts, 'aliases', e.aliases,
     'equipment', q.name)
   from public.exercises e join public.equipment q on q.id = e.equipment_id
   where e.id = tests.ex('home', 'bankdruecken')),
  jsonb_build_object('name', 'Bankdrücken', 'log_type', 'weight_reps', 'body_parts', array['chest'],
    'aliases', array['bank', 'bd', 'bench', 'bench press'], 'equipment', 'Langhantel'),
  'AC-005: "Bankdrücken": Gewicht × Wdh., Brust, Langhantel, with its aliases');
select is(
  (select jsonb_build_object('kind', kind, 'body_parts', body_parts) from public.equipment
   where id = tests.eq('home', 'beinpresse 45°')),
  jsonb_build_object('kind', 'machine_legs', 'body_parts', array['legs']),
  'AC-016: "Beinpresse 45°" is a Maschine Beine');
select lives_ok(format('select private.seed_sport_catalog(%L)', tests.fx('home')),
  'AC-006: the catalogue can be seeded again');
select is(
  (select count(*)::int from public.exercises where household_id = tests.fx('home'))
    + (select count(*)::int from public.equipment where household_id = tests.fx('home'))
    + (select count(*)::int from public.sport_types where household_id = tests.fx('home')),
  133 + 72 + 18, 'AC-006: … without a second "Bankdrücken"');

-- ===================== Isolation (AC-003, AC-030, AC-031, AC-033) =====================
select * from tests.rpc_only_isolation('sport_types',
  jsonb_build_object('id', tests.fx('iso_type'), 'household_id', tests.fx('home'), 'key', 'strength',
    'name', 'Kraft', 'icon', 'dumbbell', 'log_form', 'exercises', 'sort', 99),
  tests.fx('enrico'), tests.fx('ben'));
select is((select count(*)::int from public.sport_types where household_id = tests.fx('home')), 18,
  'AC-003: … the household keeps its 18 Sportarten');
select * from tests.tenant_isolation('equipment',
  jsonb_build_object('id', tests.fx('iso_eq'), 'household_id', tests.fx('home'), 'name', 'Sport0130 Gerät',
    'name_key', 'sport0130 geraet', 'aliases', '{}'::text[], 'kind', 'small', 'body_parts', array['core']),
  jsonb_build_object('name', 'Sport0130 Gerät 2', 'name_key', 'sport0130 geraet 2'),
  tests.fx('enrico'), tests.fx('ben'));
select * from tests.tenant_isolation('exercises',
  jsonb_build_object('id', tests.fx('iso_ex'), 'household_id', tests.fx('home'), 'name', 'Sport0130 Übung',
    'name_key', 'sport0130 uebung', 'aliases', array['s0130'], 'body_parts', array['legs'], 'log_type', 'reps',
    'equipment_id', tests.eq('home', 'matte')),
  jsonb_build_object('name', 'Sport0130 Übung 2', 'name_key', 'sport0130 uebung 2', 'log_type', 'time'),
  tests.fx('enrico'), tests.fx('ben'));
select tests.authenticate_as_anon();
select throws_ok('select public.set_sport_color(null, null)', '42501', null,
  'AC-031: signed out, set_sport_color is refused');
select tests.clear_authentication();

-- ===================== Writing through apply_changes (AC-010, AC-011, AC-012, AC-033) =====================
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.ops_sql(jsonb_build_array(jsonb_build_object('kind', 'insert', 'table', 'exercises',
  'row', jsonb_build_object('id', tests.fx('new_ex'), 'name', 'Landmine Press', 'name_key', 'landmine press',
    'aliases', '{}'::text[], 'body_parts', array['shoulders'], 'log_type', 'weight_reps',
    'equipment_id', tests.eq('home', 'landmine'))))),
  'AC-010: a member creates "Landmine Press" through apply_changes');
select tests.authenticate_as(tests.fx('nadja'));
select is((select name from public.exercises where id = tests.fx('new_ex')), 'Landmine Press',
  'AC-010: … and Nadja reads it');
select throws_ok(tests.ex_sql(jsonb_build_object('id', tests.fx('dup_ex'), 'name', 'Bankdrücken ',
    'name_key', 'bankdruecken')), '23505', null,
  'AC-011: a second exercise with the key of "Bankdrücken" is refused');
select lives_ok(tests.ops_sql(jsonb_build_array(jsonb_build_object('kind', 'patch', 'table', 'exercises',
  'id', tests.ex('home', 'butterfly'), 'changes', jsonb_build_object('name', 'Butterfly Maschine',
    'name_key', 'butterfly maschine', 'equipment_id', tests.eq('home', 'butterfly / reverse butterfly'))))),
  'AC-012: Nadja renames "Butterfly" and gives it its machine');
select is((select name from public.exercises where id = tests.ex('home', 'butterfly maschine')), 'Butterfly Maschine',
  'AC-012: … stored');
select throws_ok(tests.ops_sql(jsonb_build_array(jsonb_build_object('kind', 'insert', 'table', 'sport_types',
  'row', jsonb_build_object('key', 'other', 'name', 'Padel', 'icon', 'sparkles', 'log_form', 'simple', 'sort', 19)))),
  '22023', 'invalid_change', 'AC-003: apply_changes never writes Sportarten');
select tests.clear_authentication();

-- AC-033: an update moves updated_at; a deletion leaves a tombstone (the isolation helper checks it too).
alter table public.exercises disable trigger exercises_set_timestamps;
update public.exercises set updated_at = now() - interval '1 day' where id = tests.fx('new_ex');
alter table public.exercises enable trigger exercises_set_timestamps;
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.ops_sql(jsonb_build_array(jsonb_build_object('kind', 'patch', 'table', 'exercises',
  'id', tests.fx('new_ex'), 'changes', jsonb_build_object('aliases', array['landmine'])))),
  'AC-033: Enrico adds an alias');
select is((select updated_at from public.exercises where id = tests.fx('new_ex')), now(),
  'AC-033: … and the server sets updated_at');
select is(
  (select count(*)::int from jsonb_array_elements(
     public.sync_pull(jsonb_build_object('households', jsonb_build_object(tests.fx('home'),
       jsonb_build_object('full', false, 'since', jsonb_build_object('exercises', now() - interval '1 minute',
         'equipment', now() - interval '1 minute', 'sport_types', now() - interval '1 minute')))))
     -> 'households' -> tests.fx('home')::text -> 'rows' -> 'exercises') e
   where e ->> 'id' = tests.fx('new_ex')::text),
  1, 'AC-033: the delta of sync_pull carries the changed exercise');
select is(
  (select jsonb_array_length(
     public.sync_pull(jsonb_build_object('households', jsonb_build_object(tests.fx('home'), jsonb_build_object('full', true))))
     -> 'households' -> tests.fx('home')::text -> 'rows' -> 'sport_types')),
  18, 'AC-001: a full load carries the 18 Sportarten');

-- ===================== Invalid input (AC-015) =====================
select throws_ok(tests.ex_sql(jsonb_build_object('name', ' ', 'name_key', 'x1')), '23514', null,
  'AC-015: a blank name is refused');
select throws_ok(tests.ex_sql(jsonb_build_object('name', repeat('a', 61), 'name_key', 'x2')), '23514', null,
  'AC-015: a name of 61 characters is refused');
select throws_ok(tests.ex_sql(jsonb_build_object('name', E'Bank\u0007', 'name_key', 'x3')), '23514', null,
  'AC-015: a name with a control character is refused');
select throws_ok(tests.ex_sql(jsonb_build_object('log_type', 'swim', 'name_key', 'x4')), '23514', null,
  'AC-015: an unknown Erfassungsart is refused');
select throws_ok(tests.ex_sql(jsonb_build_object('body_parts', array['nose'], 'name_key', 'x5')), '23514', null,
  'AC-015: an unknown Körperteil is refused');
select throws_ok(tests.ex_sql(jsonb_build_object('body_parts', array['legs', 'legs'], 'name_key', 'x6')), '23514', null,
  'AC-015: a Körperteil twice is refused');
select throws_ok(tests.ex_sql(jsonb_build_object('aliases', (select array_agg('a' || n) from generate_series(1, 21) n),
    'name_key', 'x7')), '23514', null, 'AC-015: 21 aliases are refused');
select throws_ok(tests.ex_sql(jsonb_build_object('aliases', array[repeat('a', 41)], 'name_key', 'x8')), '23514', null,
  'AC-015: an alias of 41 characters is refused');
select throws_ok(tests.ex_sql(jsonb_build_object('aliases', array['Bank', 'bank'], 'name_key', 'x9')), '23514', null,
  'AC-015: the same alias twice (ignoring case) is refused');
select throws_ok(format(
  'insert into public.equipment (household_id, name, name_key, kind) values (%L, %L, %L, %L)',
  tests.fx('home'), 'Sport0130 Rad', 'sport0130 rad', 'bike'), '23514', null,
  'AC-015: an unknown Geräteart is refused');
select lives_ok(format(
  'insert into public.equipment (id, household_id, name, name_key) values (%L, %L, %L, %L)',
  tests.fx('bad'), tests.fx('home'), 'Sport0130 Ohne Art', 'sport0130 ohne art'),
  'Entscheidung 6: an own device may be without an Art');
select throws_ok(format(
  'insert into public.equipment (household_id, name, name_key) values (%L, %L, %L)',
  tests.fx('home'), 'matte', 'matte'), '23505', null, 'AC-018: a second "Matte" is refused');

-- ===================== References into another household (AC-032) =====================
select throws_ok(tests.ex_sql(jsonb_build_object('name_key', 'x10', 'equipment_id', tests.fx('other_matte'))),
  '23503', null, 'AC-032: an exercise cannot get a device of another household');
select throws_ok(format('update public.exercises set equipment_id = %L where id = %L',
    tests.fx('other_lh'), tests.ex('home', 'kniebeuge')), '23503', null,
  'AC-032: … not by an update either');
select throws_ok(format('update public.exercises set household_id = %L where id = %L',
    tests.fx('other'), tests.ex('home', 'kniebeuge')), '42501', null,
  'AC-032: an exercise cannot move to another household');
select tests.clear_authentication();

-- ===================== Deleting never breaks a training (AC-017, AC-019) =====================
insert into public.workouts (id, household_id, member_id, sport_key, date, duration_s, exercises, edited_at)
values (tests.fx('workout'), tests.fx('home'), tests.fx('enrico'), 'strength', current_date, 3600,
  jsonb_build_array(jsonb_build_object('id', tests.fx('wx'), 'exerciseId', tests.ex('home', 'bankdruecken'),
    'name', 'Bankdrücken', 'sets', '[]'::jsonb)), now());
alter table public.workouts disable trigger workouts_set_timestamps;
update public.workouts set updated_at = now() - interval '1 day' where id = tests.fx('workout');
alter table public.workouts enable trigger workouts_set_timestamps;
alter table public.exercises disable trigger exercises_set_timestamps;
update public.exercises set updated_at = now() - interval '1 day' where household_id = tests.fx('home');
alter table public.exercises enable trigger exercises_set_timestamps;
select is((select count(*)::int from public.exercises where equipment_id = tests.eq('home', 'langhantel')), 9,
  'AC-017: "Langhantel" has 9 exercises');
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.ops_sql(jsonb_build_array(jsonb_build_object('kind', 'delete', 'table', 'equipment',
  'id', tests.eq('home', 'langhantel')))), 'AC-017: Enrico deletes "Langhantel"');
select tests.clear_authentication();
select is((select equipment_id from public.exercises where id = tests.ex('home', 'bankdruecken')), null,
  'AC-017: "Bankdrücken" stays, without a device');
select is((select updated_at from public.exercises where id = tests.ex('home', 'bankdruecken')), now(),
  'AC-017: … with a new updated_at, so the other devices get it');
select is((select count(*)::int from public.deleted_records
           where table_name = 'equipment' and household_id = tests.fx('home')), 2,
  'AC-033: the deleted device leaves a tombstone (next to the one of the isolation test)');
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.ops_sql(jsonb_build_array(jsonb_build_object('kind', 'delete', 'table', 'exercises',
  'id', tests.ex('home', 'bankdruecken')))), 'AC-019: Enrico deletes "Bankdrücken" from the catalogue');
select tests.clear_authentication();
select is((select exercises -> 0 ->> 'name' from public.workouts where id = tests.fx('workout')), 'Bankdrücken',
  'AC-019: the training keeps its exercise with the copied name');
select is((select updated_at from public.workouts where id = tests.fx('workout')), now() - interval '1 day',
  'AC-019: … unchanged (the same updated_at)');

-- ===================== Sportarten at the activity (AC-021 to AC-024) =====================
insert into public.activities (id, household_id, name, name_key) values
  (tests.fx('mcfit'), tests.fx('home'), 'Sport0130 McFit', 'sport0130 mcfit');
select is((select sport_keys from public.activities where id = tests.fx('mcfit')), '{}'::text[],
  'REQ-006: an activity starts without Sportarten');
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.ops_sql(jsonb_build_array(jsonb_build_object('kind', 'patch', 'table', 'activities',
  'id', tests.fx('mcfit'), 'changes', jsonb_build_object('sport_keys', array['strength', 'cardio'])))),
  'AC-021, AC-022: Enrico gives "McFit" Krafttraining and Kardio');
select is((select sport_keys from public.activities where id = tests.fx('mcfit')), array['strength', 'cardio'],
  'AC-022: … both are stored');
select throws_ok(tests.ops_sql(jsonb_build_array(jsonb_build_object('kind', 'patch', 'table', 'activities',
  'id', tests.fx('mcfit'), 'changes', jsonb_build_object('sport_keys', array['padel'])))), '23514', null,
  'AC-024: an unknown key is refused');
select throws_ok(tests.ops_sql(jsonb_build_array(jsonb_build_object('kind', 'patch', 'table', 'activities',
  'id', tests.fx('mcfit'), 'changes', jsonb_build_object('sport_keys', array['strength', 'strength'])))), '23514', null,
  'AC-024: a key twice is refused');
select throws_ok(format('update public.activities set sport_keys = array[%L, null] where id = %L',
  'strength', tests.fx('mcfit')), '23514', null, 'AC-024: an empty entry is refused');
select throws_ok(format('update public.activities set sport_keys = null where id = %L', tests.fx('mcfit')),
  '23502', null, 'AC-024: no list at all is refused');
select lives_ok(format('select public.delete_activity(%L, current_date)', tests.fx('mcfit')),
  'AC-023: Enrico deletes "McFit"');
select is((select public.restore_activity(tests.fx('mcfit'))), true, 'AC-023: … and takes it back');
select is((select sport_keys from public.activities where id = tests.fx('mcfit')), array['strength', 'cardio'],
  'AC-023: "McFit" has its Sportarten again');

-- ===================== Personenfarbe (AC-028, AC-029) =====================
select is((select sport_color from public.household_members
           where household_id = tests.fx('home') and profile_id = tests.fx('enrico')), null,
  'REQ-007: without a choice the colour is empty (Standard by order)');
select lives_ok(format('select public.set_sport_color(%L, %L)', tests.fx('home'), 'orange'),
  'AC-027: Enrico chooses "Orange"');
select is((select sport_color from public.household_members
           where household_id = tests.fx('home') and profile_id = tests.fx('enrico')), 'orange',
  'AC-027: … stored on his membership');
select is((select sport_color from public.household_members
           where household_id = tests.fx('home') and profile_id = tests.fx('nadja')), null,
  'AC-028: Nadja''s colour stays untouched');
select throws_ok(format('select public.set_sport_color(%L, %L)', tests.fx('home'), 'red'), '22023', 'invalid_color',
  'AC-028: an unknown colour is refused');
select throws_ok(format('update public.household_members set sport_color = %L where household_id = %L',
  'pink', tests.fx('home')), '42501', null, 'AC-028: members cannot write household_members directly');
select throws_ok(format('select public.set_sport_color(%L, %L)', tests.fx('other'), 'pink'), '42501', 'not_member',
  'AC-028: not for a household she is not a member of');
select lives_ok(format('select public.set_sport_color(%L, null)', tests.fx('home')),
  'REQ-007: "Standard" takes the choice back');
select is((select sport_color from public.household_members
           where household_id = tests.fx('home') and profile_id = tests.fx('enrico')), null,
  'REQ-007: … the colour is empty again');
select tests.authenticate_as(tests.fx('ben'));
select lives_ok(format('select public.set_sport_color(%L, %L)', tests.fx('other'), 'lime'),
  'AC-028: Ben chooses in his own household');
select tests.clear_authentication();
select is((select count(*)::int from public.household_members
           where household_id = tests.fx('home') and sport_color is not null), 0,
  'AC-028: … and nothing changes in Enrico''s household');

select * from finish();
rollback;
