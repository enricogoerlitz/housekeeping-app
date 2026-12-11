-- Spec 0133 "Sport: Körperdaten und Gewicht": body_profiles and weight_entries. Health data: only
-- the household reads it, only the person herself writes it (Entscheidung 2), it stays without a
-- person when she leaves (Entscheidung 3). Negative tests: foreign household, signed out, another
-- member writing my data, invalid values, a former member's rows.
begin;
\ir _helpers.psql
select plan(92);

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
insert into fx (key) values ('iso_p'), ('iso_w'), ('p_enrico'), ('p_nadja'), ('p_lea'), ('w1'), ('w2'),
  ('w_lea'), ('w_bad'), ('p_bad'), ('w_ac');

create function tests.ops_sql(p_ops jsonb) returns text language sql stable
as $$ select format('select public.apply_changes(%L, %L)', tests.fx('home'), p_ops) $$;
-- An insert of a weight entry of Enrico in "home" (p_set overrides columns).
create function tests.w_sql(p_set jsonb) returns text language sql stable
as $$ select format(
  'insert into public.weight_entries (id, household_id, member_id, measured_on, weight_kg, body_fat_pct, waist_cm) '
  'select id, household_id, member_id, measured_on, weight_kg, body_fat_pct, waist_cm '
  'from jsonb_populate_record(null::public.weight_entries, %L::jsonb)',
  jsonb_build_object('id', gen_random_uuid(), 'household_id', tests.fx('home'), 'member_id', tests.fx('enrico'),
    'measured_on', current_date, 'weight_kg', 82.4) || p_set) $$;
-- An insert of a body profile of Enrico in "home".
create function tests.p_sql(p_set jsonb) returns text language sql stable
as $$ select format(
  'insert into public.body_profiles (id, household_id, member_id, height_cm, birth_year, sex, resting_pulse, '
  'max_pulse, experience, weight_reminder) '
  'select id, household_id, member_id, height_cm, birth_year, sex, resting_pulse, max_pulse, experience, '
  'coalesce(weight_reminder, true) from jsonb_populate_record(null::public.body_profiles, %L::jsonb)',
  jsonb_build_object('id', gen_random_uuid(), 'household_id', tests.fx('home'), 'member_id', tests.fx('enrico'))
    || p_set) $$;
grant execute on function tests.ops_sql(jsonb), tests.w_sql(jsonb), tests.p_sql(jsonb) to anon, authenticated;

select has_table('public', 'body_profiles', 'REQ-001: a Körperprofil is a row of body_profiles');
select has_table('public', 'weight_entries', 'REQ-003: a Gewichtseintrag is a row of weight_entries');

-- ===================== Isolation: foreign household, signed out (AC-032, AC-033, AC-035) =====================
select * from tests.tenant_isolation('body_profiles',
  jsonb_build_object('id', tests.fx('iso_p'), 'household_id', tests.fx('home'), 'member_id', tests.fx('enrico'),
    'height_cm', 181.5),
  jsonb_build_object('height_cm', 182),
  tests.fx('enrico'), tests.fx('ben'));
select * from tests.tenant_isolation('weight_entries',
  jsonb_build_object('id', tests.fx('iso_w'), 'household_id', tests.fx('home'), 'member_id', tests.fx('enrico'),
    'measured_on', current_date, 'weight_kg', 82.4),
  jsonb_build_object('weight_kg', 82.1),
  tests.fx('enrico'), tests.fx('ben'));

-- ===================== Writing the own data through apply_changes (AC-001, AC-009) =====================
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.ops_sql(jsonb_build_array(
  jsonb_build_object('kind', 'insert', 'table', 'body_profiles', 'row', jsonb_build_object(
    'id', tests.fx('p_enrico'), 'member_id', tests.fx('enrico'), 'height_cm', 181.5, 'birth_year', 1993,
    'sex', 'male', 'experience', 'intermediate', 'weight_reminder', true)),
  jsonb_build_object('kind', 'insert', 'table', 'weight_entries', 'row', jsonb_build_object(
    'id', tests.fx('w1'), 'member_id', tests.fx('enrico'), 'measured_on', current_date - 6, 'weight_kg', 82.4,
    'body_fat_pct', 18)))),
  'AC-001, AC-009: Enrico saves his profile and a weight through apply_changes');
select lives_ok(tests.ops_sql(jsonb_build_array(
  jsonb_build_object('kind', 'patch', 'table', 'weight_entries', 'id', tests.fx('w1'),
    'changes', jsonb_build_object('weight_kg', 81.9)),
  jsonb_build_object('kind', 'patch', 'table', 'body_profiles', 'id', tests.fx('p_enrico'),
    'changes', jsonb_build_object('height_cm', null, 'weight_reminder', false)))),
  'AC-002, AC-010, AC-027: he changes his weight, empties the height and switches the reminder off');
select tests.authenticate_as(tests.fx('nadja'));
select is(
  (select jsonb_build_object('height_cm', p.height_cm, 'birth_year', p.birth_year, 'sex', p.sex,
     'experience', p.experience, 'weight_reminder', p.weight_reminder)
   from public.body_profiles p where p.id = tests.fx('p_enrico')),
  jsonb_build_object('height_cm', null, 'birth_year', 1993, 'sex', 'male', 'experience', 'intermediate',
     'weight_reminder', false),
  'AC-001, AC-002: Nadja reads Enrico''s profile with the height emptied, the rest kept');
select is((select weight_kg from public.weight_entries where id = tests.fx('w1')), 81.9::numeric,
  'AC-009, AC-010: Nadja reads Enrico''s weight');

-- ===================== Another member writes my data (AC-003, AC-013, AC-034) =====================
select throws_ok(tests.w_sql(jsonb_build_object('id', tests.fx('w2'))), '42501', null,
  'AC-013: Nadja cannot add a weight entry for Enrico');
select throws_ok(tests.p_sql(jsonb_build_object('member_id', tests.fx('enrico'))), '42501', null,
  'AC-003: Nadja cannot create a profile for Enrico');
select is(tests.affected(format('update public.weight_entries set weight_kg = 70 where id = %L', tests.fx('w1'))), 0,
  'AC-013: Nadja cannot change Enrico''s weight');
select is(tests.affected(format('update public.body_profiles set birth_year = 1950 where id = %L', tests.fx('p_enrico'))),
  0, 'AC-003: Nadja cannot change Enrico''s profile');
select is(tests.affected(format('delete from public.weight_entries where id = %L', tests.fx('w1'))), 0,
  'AC-013: Nadja cannot delete Enrico''s weight');
select is(tests.affected(format('delete from public.body_profiles where id = %L', tests.fx('p_enrico'))), 0,
  'AC-013: Nadja cannot delete Enrico''s profile');
select throws_ok(tests.ops_sql(jsonb_build_array(jsonb_build_object('kind', 'patch', 'table', 'weight_entries',
    'id', tests.fx('w1'), 'changes', jsonb_build_object('weight_kg', 70)))), null, null,
  'AC-013: … also not through apply_changes');
select is((select weight_kg from public.weight_entries where id = tests.fx('w1')), 81.9::numeric,
  'AC-013: Enrico''s weight is unchanged');
select lives_ok(tests.p_sql(jsonb_build_object('id', tests.fx('p_nadja'), 'member_id', tests.fx('nadja'))),
  'REQ-001: Nadja creates her own profile');
select throws_ok(tests.p_sql(jsonb_build_object('member_id', tests.fx('nadja'))), '23505', null,
  'REQ-001: a person has one profile per household');
select throws_ok(format('update public.body_profiles set member_id = %L where id = %L', tests.fx('enrico'),
    tests.fx('p_nadja')), '42501', null,
  'AC-034: Nadja cannot hand her profile to Enrico (no grant on member_id)');
select throws_ok(format('update public.weight_entries set household_id = %L where id = %L', tests.fx('other'),
    tests.fx('w1')), '42501', null,
  'AC-034: a row cannot move to another household (no grant on household_id)');

-- ===================== Invalid values (AC-004, AC-012) =====================
select tests.authenticate_as(tests.fx('enrico'));
select throws_ok(tests.w_sql(jsonb_build_object('weight_kg', 19.9)), '23514', null, 'AC-012: 19,9 kg is refused');
select throws_ok(tests.w_sql(jsonb_build_object('weight_kg', 300.1)), '23514', null, 'AC-012: 300,1 kg is refused');
select throws_ok(tests.w_sql(jsonb_build_object('weight_kg', null)), '23502', null, 'AC-012: a weight is required');
select throws_ok(tests.w_sql(jsonb_build_object('body_fat_pct', 70)), '23514', null, 'AC-012: 70 % body fat is refused');
select throws_ok(tests.w_sql(jsonb_build_object('body_fat_pct', 2.9)), '23514', null, 'AC-012: 2,9 % body fat is refused');
select throws_ok(tests.w_sql(jsonb_build_object('waist_cm', 30)), '23514', null, 'AC-012: a waist of 30 cm is refused');
select throws_ok(tests.w_sql(jsonb_build_object('waist_cm', 200.1)), '23514', null, 'AC-012: a waist of 200,1 cm is refused');
select throws_ok(tests.w_sql(jsonb_build_object('measured_on', current_date + 2)), '22023', 'invalid_weight_entry',
  'AC-012: a day after tomorrow is refused');
select throws_ok(tests.w_sql(jsonb_build_object('measured_on', '1899-12-31')), '23514', null,
  'Entscheidung 6: a day before 1900 is refused');
select lives_ok(tests.w_sql(jsonb_build_object('id', tests.fx('w_ac'), 'weight_kg', 82.45, 'body_fat_pct', 3,
    'waist_cm', 200)),
  'Entscheidung 6: the limits are allowed (3 %, 200 cm); more decimals are stored rounded');
select is((select weight_kg from public.weight_entries where id = tests.fx('w_ac')), 82.5::numeric,
  'Entscheidung 6: … to one decimal (numeric(4,1))');
select throws_ok(tests.p_sql(jsonb_build_object('member_id', tests.fx('enrico'))), '23505', null,
  'REQ-001: Enrico has his profile already');
select tests.authenticate_as(tests.fx('lea'));
select throws_ok(tests.p_sql(jsonb_build_object('member_id', tests.fx('lea'), 'height_cm', 99.9)), '23514', null,
  'AC-004: a height of 99,9 cm is refused');
select throws_ok(tests.p_sql(jsonb_build_object('member_id', tests.fx('lea'), 'height_cm', 250.1)), '23514', null,
  'AC-004: a height of 250,1 cm is refused');
select throws_ok(tests.p_sql(jsonb_build_object('member_id', tests.fx('lea'),
    'birth_year', extract(year from now())::int + 1)), '22023', 'invalid_body_profile',
  'AC-004: a birth year in the future is refused');
select throws_ok(tests.p_sql(jsonb_build_object('member_id', tests.fx('lea'), 'birth_year', 1899)), '23514', null,
  'AC-004: a birth year before 1900 is refused');
select throws_ok(tests.p_sql(jsonb_build_object('member_id', tests.fx('lea'), 'resting_pulse', 24)), '23514', null,
  'AC-004: a resting pulse of 24 is refused');
select throws_ok(tests.p_sql(jsonb_build_object('member_id', tests.fx('lea'), 'resting_pulse', 121)), '23514', null,
  'AC-004: a resting pulse of 121 is refused');
select throws_ok(tests.p_sql(jsonb_build_object('member_id', tests.fx('lea'), 'max_pulse', 99)), '23514', null,
  'AC-004: a max pulse of 99 is refused');
select throws_ok(tests.p_sql(jsonb_build_object('member_id', tests.fx('lea'), 'max_pulse', 250)), '23514', null,
  'AC-004: a max pulse of 250 is refused');
select throws_ok(tests.p_sql(jsonb_build_object('member_id', tests.fx('lea'), 'sex', 'x')), '23514', null,
  'AC-004: an unknown sex is refused');
select throws_ok(tests.p_sql(jsonb_build_object('member_id', tests.fx('lea'), 'experience', 'pro')), '23514', null,
  'AC-004: an unknown experience is refused');
select lives_ok(tests.p_sql(jsonb_build_object('id', tests.fx('p_lea'), 'member_id', tests.fx('lea'), 'height_cm', 100,
    'birth_year', extract(year from now())::int, 'sex', 'diverse', 'resting_pulse', 25, 'max_pulse', 230,
    'experience', 'beginner')),
  'AC-004: Lea saves a profile at the limits');
select lives_ok(tests.w_sql(jsonb_build_object('id', tests.fx('w_lea'), 'member_id', tests.fx('lea'),
    'measured_on', current_date + 1, 'weight_kg', 20)),
  'AC-012: tomorrow and 20 kg are allowed');

-- ===================== updated_at and tombstones (AC-035) =====================
select tests.clear_authentication();
alter table public.weight_entries disable trigger weight_entries_set_timestamps;
update public.weight_entries set updated_at = now() - interval '1 day' where id = tests.fx('w1');
alter table public.weight_entries enable trigger weight_entries_set_timestamps;
select tests.authenticate_as(tests.fx('enrico'));
update public.weight_entries set weight_kg = 81.8 where id = tests.fx('w1');
select is((select updated_at from public.weight_entries where id = tests.fx('w1')), now(),
  'AC-035: the server sets updated_at on every change');

-- ===================== sync_pull (AC-035) =====================
select ok(
  (public.sync_pull(jsonb_build_object('households', jsonb_build_object(tests.fx('home')::text, '{}'::jsonb)))
     -> 'households' -> tests.fx('home')::text -> 'rows' -> 'weight_entries') @> jsonb_build_array(
     jsonb_build_object('id', tests.fx('w1'))),
  'AC-035: sync_pull delivers weight_entries');
select ok(
  (public.sync_pull(jsonb_build_object('households', jsonb_build_object(tests.fx('home')::text, '{}'::jsonb)))
     -> 'households' -> tests.fx('home')::text -> 'rows' -> 'body_profiles') @> jsonb_build_array(
     jsonb_build_object('id', tests.fx('p_enrico'))),
  'AC-035: sync_pull delivers body_profiles');
select tests.authenticate_as(tests.fx('ben'));
select is(
  public.sync_pull(jsonb_build_object('households', jsonb_build_object(tests.fx('home')::text, '{}'::jsonb)))
    -> 'households' -> tests.fx('home')::text, null,
  'AC-032: sync_pull gives a member of another household nothing of "home"');

-- ===================== "Rückgängig": deleting and re-inserting the own entry (AC-011) =====================
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.ops_sql(jsonb_build_array(jsonb_build_object('kind', 'delete', 'table', 'weight_entries',
    'id', tests.fx('w_ac')))), 'AC-011: Enrico deletes his entry');
select lives_ok(tests.ops_sql(jsonb_build_array(jsonb_build_object('kind', 'insert', 'table', 'weight_entries',
    'row', jsonb_build_object('id', tests.fx('w_ac'), 'member_id', tests.fx('enrico'), 'measured_on', current_date,
      'weight_kg', 82.5, 'body_fat_pct', 3, 'waist_cm', 200)))),
  'AC-011: "Rückgängig" inserts it again with the same id');
select is((select weight_kg from public.weight_entries where id = tests.fx('w_ac')), 82.5::numeric,
  'AC-011: … with the same values');

-- ===================== A member leaves (AC-029 to AC-031, Entscheidung 3) =====================
select tests.clear_authentication();
alter table public.body_profiles disable trigger body_profiles_set_timestamps;
update public.body_profiles set updated_at = now() - interval '1 day' where id = tests.fx('p_lea');
alter table public.body_profiles enable trigger body_profiles_set_timestamps;
delete from public.household_members where household_id = tests.fx('home') and profile_id = tests.fx('lea');
select is((select member_id from public.body_profiles where id = tests.fx('p_lea')), null,
  'AC-029: when Lea leaves, her profile stays without a person');
select is((select updated_at from public.body_profiles where id = tests.fx('p_lea')), now(),
  'AC-029: … with a new updated_at, so every device gets it');
select is((select member_id from public.weight_entries where id = tests.fx('w_lea')), null,
  'AC-029: … and her weight entry too');
select is((select weight_kg from public.weight_entries where id = tests.fx('w_lea')), 20::numeric,
  'AC-029: … with its values');

select tests.authenticate_as(tests.fx('enrico'));
select is(tests.affected(format('update public.weight_entries set weight_kg = 60 where id = %L', tests.fx('w_lea'))),
  0, 'AC-031: a former member''s entry cannot be changed');
select is(tests.affected(format('update public.body_profiles set height_cm = 170 where id = %L', tests.fx('p_lea'))),
  0, 'AC-031: a former member''s profile cannot be changed');
select throws_ok(format('update public.weight_entries set member_id = %L where id = %L', tests.fx('enrico'),
    tests.fx('w_lea')), '42501', null, 'AC-031: nobody takes a former member''s entry over');
select throws_ok(tests.w_sql(jsonb_build_object('member_id', null)), '42501', null,
  'Entscheidung 4: nobody creates an entry without a person');
select is(tests.affected(format('delete from public.weight_entries where id = %L', tests.fx('w_lea'))), 1,
  'AC-030: Enrico deletes a former member''s entry');
select is(tests.affected(format('delete from public.body_profiles where id = %L', tests.fx('p_lea'))), 1,
  'AC-030, Entscheidung 15: … and her profile');
select is((select count(*)::int from public.deleted_records
           where table_name in ('weight_entries', 'body_profiles')
             and record_id in (tests.fx('w_lea')::text, tests.fx('p_lea')::text)), 2,
  'AC-030: both deletions leave tombstones for the other devices');

-- ===================== Grants (Daten) =====================
select ok(not has_table_privilege('anon', 'public.weight_entries', 'select'), 'AC-033: anon has no grant on weight_entries');
select ok(not has_table_privilege('anon', 'public.body_profiles', 'select'), 'AC-033: anon has no grant on body_profiles');

select * from finish();
rollback;
