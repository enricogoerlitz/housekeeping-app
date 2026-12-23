-- Spec 0234 "Zirkel überall": circuit_templates. A Timer-Vorlage belongs to the household; every member
-- reads, changes and deletes every one; the server sets who made it. Negative tests: foreign household,
-- signed out, a forged creator, moving to another household, a second one of the same name, invalid values.
begin;
\ir _helpers.psql
select plan(47);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
grant execute on function tests.fx(text) to anon, authenticated;

insert into fx (key, id) values
  ('enrico', tests.create_user('enrico@example.com', 'Enrico')),
  ('nadja', tests.create_user('nadja@example.com', 'Nadja')),
  ('lea', tests.create_user('lea@example.com', 'Lea')),
  ('ben', tests.create_user('ben@example.com', 'Ben'));
insert into fx (key, id) values
  ('home', tests.create_household('Enrico & Nadja', array[tests.fx('enrico'), tests.fx('nadja'), tests.fx('lea')])),
  ('other', tests.create_household('B', array[tests.fx('ben')]));
insert into fx (key) values ('iso'), ('bauch'), ('lea_t');

-- "Bauch": 3 rounds of 6 stations, 45/15, 1:00 between rounds; p_set overrides values.
create function tests.circuit(p_set jsonb) returns jsonb language sql stable
as $$ select jsonb_build_object('id', gen_random_uuid(), 'name', 'Bauch', 'rounds', 3, 'stations', 6, 'work_s', 45,
  'rest_s', 15, 'round_rest_s', 60, 'countdown_s', 10, 'station_names', array['Plank', '', 'Käfer']) || p_set $$;
create function tests.ops_sql(p_ops jsonb) returns text language sql stable
as $$ select format('select public.apply_changes(%L, %L)', tests.fx('home'), p_ops) $$;
create function tests.c_sql(p_set jsonb) returns text language sql stable
as $$ select tests.ops_sql(jsonb_build_array(jsonb_build_object('kind', 'insert', 'table', 'circuit_templates',
  'row', tests.circuit(jsonb_build_object('name', gen_random_uuid()) || p_set)))) $$;
create function tests.patch_sql(p_changes jsonb) returns text language sql stable
as $$ select tests.ops_sql(jsonb_build_array(jsonb_build_object('kind', 'patch', 'table', 'circuit_templates',
  'id', tests.fx('bauch'), 'changes', p_changes))) $$;
grant execute on function tests.circuit(jsonb), tests.ops_sql(jsonb), tests.c_sql(jsonb), tests.patch_sql(jsonb)
  to anon, authenticated;

select has_table('public', 'circuit_templates', 'REQ-004: a Timer-Vorlage is a row of circuit_templates');

-- ===================== Isolation: foreign household, signed out (AC-019) =====================
select * from tests.tenant_isolation('circuit_templates',
  tests.circuit(jsonb_build_object('id', tests.fx('iso'), 'household_id', tests.fx('home'), 'name', 'Iso')),
  jsonb_build_object('rounds', 4),
  tests.fx('enrico'), tests.fx('ben'));

-- ===================== Saving, reading, changing (AC-013, AC-018) =====================
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.c_sql(jsonb_build_object('id', tests.fx('bauch'), 'name', 'Bauch', 'created_by', tests.fx('nadja'))),
  'AC-013: Enrico saves "Bauch"');
select is((select created_by from public.circuit_templates where id = tests.fx('bauch')), tests.fx('enrico'),
  'AC-018: the server sets the creator, a forged one is overwritten');
select tests.authenticate_as(tests.fx('nadja'));
select is((select station_names from public.circuit_templates where id = tests.fx('bauch')), array['Plank', '', 'Käfer'],
  'AC-013: Nadja reads it with its Stationsnamen');
select lives_ok(tests.patch_sql('{"rounds": 4, "station_names": ["Plank"]}'), 'AC-015: Nadja changes it');
select results_eq(format('select rounds, station_names, created_by from public.circuit_templates where id = %L', tests.fx('bauch')),
  format('values (4, array[''Plank''], %L::uuid)', tests.fx('enrico')), 'AC-015: Enrico stays its creator');

-- ===================== One name once per household (AC-017) =====================
select throws_ok(tests.c_sql('{"name": " bauch "}'), '23505', null, 'AC-017: a second "bauch" is refused');
select tests.authenticate_as(tests.fx('ben'));
select lives_ok(format('select public.apply_changes(%L, %L)', tests.fx('other'), jsonb_build_array(jsonb_build_object(
    'kind', 'insert', 'table', 'circuit_templates', 'row', tests.circuit('{}')))),
  'AC-017: another household has its own "Bauch"');

-- ===================== Foreign household, signed out, moving (AC-018, AC-019) =====================
select throws_ok(tests.patch_sql('{"name": "Ben"}'), '42501', 'not_member', 'AC-019: Ben cannot change it');
select throws_ok(tests.c_sql('{}'), '42501', 'not_member', 'AC-019: Ben cannot add one to a foreign household');
select tests.authenticate_as(tests.fx('enrico'));
select throws_ok(tests.c_sql(jsonb_build_object('household_id', tests.fx('other'))), '22023', 'invalid_change',
  'AC-019: apply_changes refuses a row for another household');
select throws_ok(tests.patch_sql(jsonb_build_object('created_by', tests.fx('nadja'))), '22023', 'invalid_change',
  'AC-018: the creator is never patched');
select throws_ok(format('update public.circuit_templates set household_id = %L where id = %L', tests.fx('other'),
    tests.fx('bauch')), '42501', null, 'AC-019: a template never moves to another household');
select throws_ok(format('update public.circuit_templates set created_by = %L where id = %L', tests.fx('nadja'),
    tests.fx('bauch')), '42501', null, 'AC-018: no grant on the creator');
select tests.clear_authentication();
set local role anon;
select throws_ok('select 1 from public.circuit_templates', '42501', null, 'AC-019: signed out nobody reads them');
select throws_ok(tests.c_sql('{}'), '42501', null, 'AC-019: signed out nobody writes them');
reset role;

-- ===================== Invalid values (AC-018) =====================
select tests.authenticate_as(tests.fx('enrico'));
select throws_ok(tests.c_sql('{"name": "  "}'), '23514', null, 'AC-018: a blank name is refused');
select throws_ok(tests.c_sql(jsonb_build_object('name', repeat('x', 41))), '23514', null, 'AC-018: 41 characters are refused');
select throws_ok(tests.c_sql('{"rounds": 0}'), '23514', null, 'AC-018: no round is refused');
select throws_ok(tests.c_sql('{"stations": 31}'), '23514', null, 'AC-018: 31 stations are refused');
select throws_ok(tests.c_sql('{"work_s": 4}'), '23514', null, 'AC-018: 4 s of work are refused');
select throws_ok(tests.c_sql('{"countdown_s": 61}'), '23514', null, 'AC-018: 61 s of Vorlauf are refused');
select throws_ok(tests.c_sql(jsonb_build_object('station_names', array[repeat('x', 41)])), '23514', null,
  'AC-018: a Stationsname of 41 characters is refused');
select throws_ok(tests.c_sql('{"station_names": ["Plank", null]}'), '23514', null, 'AC-018: a missing Stationsname is refused');
select throws_ok(tests.c_sql(jsonb_build_object('station_names', array_fill('x'::text, array[31]))), '23514', null,
  'AC-018: 31 Stationsnamen are refused');

-- ===================== updated_at, sync_pull, tombstone, "Rückgängig" (AC-016) =====================
select tests.clear_authentication();
alter table public.circuit_templates disable trigger circuit_templates_set_timestamps;
update public.circuit_templates set updated_at = now() - interval '1 day' where id = tests.fx('bauch');
alter table public.circuit_templates enable trigger circuit_templates_set_timestamps;
select tests.authenticate_as(tests.fx('enrico'));
update public.circuit_templates set rounds = 5 where id = tests.fx('bauch');
select is((select updated_at from public.circuit_templates where id = tests.fx('bauch')), now(),
  'AC-016: the server sets updated_at');
select ok(
  (public.sync_pull(jsonb_build_object('households', jsonb_build_object(tests.fx('home')::text, '{}'::jsonb)))
     -> 'households' -> tests.fx('home')::text -> 'rows' -> 'circuit_templates') @> jsonb_build_array(
     jsonb_build_object('id', tests.fx('bauch'), 'rounds', 5)), 'AC-013: sync_pull delivers it');
select lives_ok(tests.ops_sql(jsonb_build_array(jsonb_build_object('kind', 'delete', 'table', 'circuit_templates',
    'id', tests.fx('bauch')))), 'AC-016: Enrico deletes it');
select is((select count(*)::int from public.deleted_records
           where table_name = 'circuit_templates' and record_id = tests.fx('bauch')::text), 1,
  'AC-016: the deletion leaves a tombstone');
select lives_ok(tests.c_sql(jsonb_build_object('id', tests.fx('bauch'), 'name', 'Bauch')),
  'AC-016: "Rückgängig" inserts it again with the same id');

-- ===================== Leaving (AC-020) =====================
select tests.authenticate_as(tests.fx('lea'));
select lives_ok(tests.c_sql(jsonb_build_object('id', tests.fx('lea_t'), 'name', 'Leas Zirkel')), 'AC-020: Lea saves one');
select tests.clear_authentication();
delete from public.household_members where household_id = tests.fx('home') and profile_id = tests.fx('lea');
select results_eq(format('select name, created_by from public.circuit_templates where id = %L', tests.fx('lea_t')),
  $$ values ('Leas Zirkel'::text, null::uuid) $$, 'AC-020: when Lea leaves, hers stays without a creator');

select * from finish();
rollback;
