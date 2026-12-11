-- Spec 0138 "Sport: Ziele": sport_goals. Everyone in the household reads every goal; an own goal
-- only the person writes, a shared one ("Gemeinsam") every member (Entscheidung 3); a former
-- member's goal stays without a person and is only deleted (Entscheidung 16). Negative tests:
-- foreign household, signed out, another member writing my goal, invalid values, a former member's
-- goal, moving a goal to another person, household or to "Gemeinsam".
begin;
\ir _helpers.psql
select plan(85);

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
insert into fx (key) values ('iso'), ('g_freq'), ('g_perf'), ('g_shared'), ('g_lea'), ('g_tmp'), ('exercise');

create function tests.ops_sql(p_ops jsonb) returns text language sql stable
as $$ select format('select public.apply_changes(%L, %L)', tests.fx('home'), p_ops) $$;
-- An insert of Enrico's goal "3 × pro Woche" in "home" (p_set overrides columns).
create function tests.g_sql(p_set jsonb) returns text language sql stable
as $$ select format(
  'insert into public.sport_goals (id, household_id, member_id, shared, kind, period, metric, exercise_id, '
  'exercise_name, target, starts_on, ends_on, archived_on) '
  'select id, household_id, member_id, coalesce(shared, false), kind, period, metric, exercise_id, exercise_name, '
  'target, starts_on, ends_on, archived_on from jsonb_populate_record(null::public.sport_goals, %L::jsonb)',
  jsonb_build_object('id', gen_random_uuid(), 'household_id', tests.fx('home'), 'member_id', tests.fx('enrico'),
    'kind', 'frequency', 'period', 'week', 'target', 3, 'starts_on', '2026-12-07') || p_set) $$;
-- A performance goal of Enrico: Bankdrücken 90 kg bis 31.03.2027.
create function tests.perf(p_set jsonb) returns text language sql stable
as $$ select tests.g_sql(jsonb_build_object('kind', 'performance', 'period', null, 'metric', 'weight',
  'exercise_id', tests.fx('exercise'), 'exercise_name', 'Bankdrücken', 'target', 90, 'starts_on', '2026-12-09',
  'ends_on', '2027-03-31') || p_set) $$;
grant execute on function tests.ops_sql(jsonb), tests.g_sql(jsonb), tests.perf(jsonb) to anon, authenticated;

select has_table('public', 'sport_goals', 'REQ-001: a goal is a row of sport_goals');

-- ===================== Isolation: foreign household, signed out (AC-040, AC-041, AC-043) =====================
select * from tests.tenant_isolation('sport_goals',
  jsonb_build_object('id', tests.fx('iso'), 'household_id', tests.fx('home'), 'member_id', tests.fx('enrico'),
    'kind', 'frequency', 'period', 'week', 'target', 3, 'starts_on', '2026-12-07'),
  jsonb_build_object('target', 4),
  tests.fx('enrico'), tests.fx('ben'));

-- ===================== Setting goals through apply_changes (AC-001, AC-003, AC-006, AC-010) =====================
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.ops_sql(jsonb_build_array(
  jsonb_build_object('kind', 'insert', 'table', 'sport_goals', 'row', jsonb_build_object(
    'id', tests.fx('g_freq'), 'member_id', tests.fx('enrico'), 'shared', false, 'kind', 'frequency',
    'period', 'week', 'target', 3, 'starts_on', '2026-12-07')),
  jsonb_build_object('kind', 'insert', 'table', 'sport_goals', 'row', jsonb_build_object(
    'id', tests.fx('g_perf'), 'member_id', tests.fx('enrico'), 'shared', false, 'kind', 'performance',
    'metric', 'weight', 'exercise_id', tests.fx('exercise'), 'exercise_name', 'Bankdrücken', 'target', 90,
    'starts_on', '2026-12-09', 'ends_on', '2027-03-31')),
  jsonb_build_object('kind', 'insert', 'table', 'sport_goals', 'row', jsonb_build_object(
    'id', tests.fx('g_shared'), 'member_id', null, 'shared', true, 'kind', 'amount', 'period', 'year',
    'metric', 'km', 'target', 400, 'starts_on', '2027-01-01', 'ends_on', '2027-12-31')))),
  'AC-001, AC-006, AC-010: Enrico sets "3 × pro Woche", a Leistungsziel and a shared goal');
select lives_ok(tests.ops_sql(jsonb_build_array(
  jsonb_build_object('kind', 'patch', 'table', 'sport_goals', 'id', tests.fx('g_freq'),
    'changes', jsonb_build_object('target', 4)))),
  'AC-012: he changes his goal to 4');
select tests.authenticate_as(tests.fx('nadja'));
select is((select target from public.sport_goals where id = tests.fx('g_freq')), 4::numeric,
  'AC-001, AC-012: Nadja reads Enrico''s goal with the new value');
-- The isolation check above deleted its own row again: Enrico's three goals are left.
select is((select count(*)::int from public.sport_goals where household_id = tests.fx('home')), 3,
  'REQ-015: Nadja reads every goal of the household');

-- ===================== Another member writes my goal (AC-014) =====================
select throws_ok(tests.g_sql('{}'::jsonb), '42501', null, 'AC-014: Nadja cannot set a goal for Enrico');
select is(tests.affected(format('update public.sport_goals set target = 1 where id = %L', tests.fx('g_freq'))), 0,
  'AC-014: Nadja cannot change Enrico''s goal');
select is(tests.affected(format('update public.sport_goals set archived_on = current_date where id = %L',
    tests.fx('g_freq'))), 0, 'AC-014: … nor archive it');
select is(tests.affected(format('delete from public.sport_goals where id = %L', tests.fx('g_freq'))), 0,
  'AC-014: Nadja cannot delete Enrico''s goal');
select throws_ok(tests.ops_sql(jsonb_build_array(jsonb_build_object('kind', 'patch', 'table', 'sport_goals',
    'id', tests.fx('g_freq'), 'changes', jsonb_build_object('target', 1)))), null, null,
  'AC-014: … also not through apply_changes');
select is((select target from public.sport_goals where id = tests.fx('g_freq')), 4::numeric,
  'AC-014: Enrico''s goal is unchanged');
select lives_ok(tests.g_sql(jsonb_build_object('id', tests.fx('g_tmp'), 'member_id', tests.fx('nadja'))),
  'REQ-001: Nadja sets her own goal');

-- ===================== A shared goal belongs to every member (AC-010, REQ-004) =====================
select is(tests.affected(format('update public.sport_goals set target = 500 where id = %L', tests.fx('g_shared'))), 1,
  'AC-010: Nadja changes the shared goal');
select is(tests.affected(format('update public.sport_goals set archived_on = current_date where id = %L',
    tests.fx('g_shared'))), 1, 'REQ-006: … and archives it');
select is(tests.affected(format('update public.sport_goals set archived_on = null where id = %L',
    tests.fx('g_shared'))), 1, 'REQ-006: … and takes it up again');
select throws_ok(tests.g_sql(jsonb_build_object('member_id', null, 'shared', true, 'kind', 'performance',
    'period', null, 'metric', 'weight', 'exercise_id', tests.fx('exercise'), 'exercise_name', 'Bankdrücken',
    'target', 90, 'ends_on', '2027-03-31')), '23514', null, 'AC-011: no shared Leistungsziel');
select throws_ok(tests.g_sql(jsonb_build_object('member_id', tests.fx('nadja'), 'shared', true)), '42501', null,
  'Entscheidung 2: a shared goal has no person (RLS refuses it before the check)');
select throws_ok(tests.g_sql(jsonb_build_object('member_id', null, 'shared', false)), '42501', null,
  'Entscheidung 16: nobody creates a goal without a person that is not shared');

-- ===================== Moving a goal (AC-042) =====================
select tests.authenticate_as(tests.fx('enrico'));
select throws_ok(format('update public.sport_goals set member_id = %L where id = %L', tests.fx('nadja'),
    tests.fx('g_freq')), '42501', null, 'AC-042: a goal never changes its person (no grant on member_id)');
select throws_ok(format('update public.sport_goals set shared = true where id = %L', tests.fx('g_freq')), '42501',
  null, 'AC-042: … never becomes shared (no grant on shared)');
select throws_ok(format('update public.sport_goals set household_id = %L where id = %L', tests.fx('other'),
    tests.fx('g_freq')), '42501', null, 'AC-042: … never moves to another household');
select throws_ok(format('update public.sport_goals set kind = %L where id = %L', 'amount', tests.fx('g_freq')),
  '42501', null, 'Entscheidung 3: … never changes its kind');
select throws_ok(tests.ops_sql(jsonb_build_array(jsonb_build_object('kind', 'patch', 'table', 'sport_goals',
    'id', tests.fx('g_freq'), 'changes', jsonb_build_object('shared', true)))), '22023', 'invalid_change',
  'AC-042: apply_changes refuses to patch shared');
select throws_ok(tests.ops_sql(jsonb_build_array(jsonb_build_object('kind', 'insert', 'table', 'sport_goals',
    'row', jsonb_build_object('id', gen_random_uuid(), 'household_id', tests.fx('other'), 'member_id',
      tests.fx('enrico'), 'kind', 'frequency', 'period', 'week', 'target', 3, 'starts_on', '2026-12-07')))),
  '22023', 'invalid_change', 'AC-040: apply_changes refuses a row for another household');

-- ===================== Invalid values (AC-002, AC-005, AC-008) =====================
select throws_ok(tests.g_sql(jsonb_build_object('target', 0)), '23514', null, 'AC-002: 0 × pro Woche is refused');
select throws_ok(tests.g_sql(jsonb_build_object('target', 15)), '23514', null, 'AC-002: 15 × pro Woche is refused');
select lives_ok(tests.g_sql(jsonb_build_object('target', 14)), 'AC-002: 14 × pro Woche is allowed');
select throws_ok(tests.g_sql(jsonb_build_object('period', 'month', 'target', 61)), '23514', null,
  'AC-002: 61 × pro Monat is refused');
select lives_ok(tests.g_sql(jsonb_build_object('period', 'month', 'target', 60)), 'AC-002: 60 × pro Monat is allowed');
select throws_ok(tests.g_sql(jsonb_build_object('target', 2.5)), '23514', null, 'AC-002: 2,5 × is refused');
select throws_ok(tests.g_sql(jsonb_build_object('period', 'quarter')), '23514', null,
  'Entscheidung 4: Häufigkeit only per week or month');
select throws_ok(tests.g_sql(jsonb_build_object('metric', 'km')), '23514', null,
  'Entscheidung 4: Häufigkeit has no metric');
select throws_ok(tests.g_sql(jsonb_build_object('target', null)), '23502', null, 'REQ-001: a target is required');
select throws_ok(tests.g_sql(jsonb_build_object('kind', 'streak')), '23514', null, 'Entscheidung 4: an unknown kind');
select throws_ok(tests.g_sql(jsonb_build_object('kind', 'amount', 'period', 'month', 'metric', 'km', 'target', 0)),
  '23514', null, 'AC-005: 0 km is refused');
select throws_ok(tests.g_sql(jsonb_build_object('kind', 'amount', 'period', 'month', 'metric', 'km', 'target', 10000)),
  '23514', null, 'AC-005: 10 000 km is refused');
select lives_ok(tests.g_sql(jsonb_build_object('kind', 'amount', 'period', 'month', 'metric', 'km', 'target', 9999)),
  'AC-005: 9 999 km is allowed');
select throws_ok(tests.g_sql(jsonb_build_object('kind', 'amount', 'period', 'quarter', 'metric', 'hours',
    'target', 2001)), '23514', null, 'AC-005: 2 001 Stunden is refused');
select lives_ok(tests.g_sql(jsonb_build_object('kind', 'amount', 'period', 'quarter', 'metric', 'hours',
    'target', 0.5)), 'AC-005: half an hour is allowed');
select throws_ok(tests.g_sql(jsonb_build_object('kind', 'amount', 'period', 'month', 'metric', 'km',
    'target', 1.25)), '23514', null, 'AC-005: 1,25 km is refused, not rounded');
select throws_ok(tests.g_sql(jsonb_build_object('kind', 'amount', 'period', 'month', 'metric', 'weight',
    'target', 100)), '23514', null, 'Entscheidung 4: Menge only in km or hours');
select throws_ok(tests.g_sql(jsonb_build_object('kind', 'amount', 'period', null, 'metric', 'km', 'target', 100)),
  '23514', null, 'Entscheidung 4: Menge needs a period');
select throws_ok(tests.perf(jsonb_build_object('exercise_id', null)), '23514', null,
  'AC-008: a Leistungsziel needs an exercise');
select throws_ok(tests.perf(jsonb_build_object('exercise_name', ' ')), '23514', null,
  'AC-008: … with a name');
select throws_ok(tests.perf(jsonb_build_object('ends_on', null)), '23514', null, 'AC-008: … and a day "Bis"');
select throws_ok(tests.perf(jsonb_build_object('target', 1000.1)), '23514', null, 'AC-008: 1 000,1 kg is refused');
select throws_ok(tests.perf(jsonb_build_object('metric', 'reps', 'target', 1000)), '23514', null,
  'Entscheidung 4: 1 000 Wdh. are refused');
select throws_ok(tests.perf(jsonb_build_object('metric', 'time', 'target', 86401)), '23514', null,
  'Entscheidung 4: more than 24 h is refused');
select throws_ok(tests.perf(jsonb_build_object('metric', 'km')), '23514', null,
  'Entscheidung 4: a Leistungsziel in km is refused');
select throws_ok(tests.perf(jsonb_build_object('period', 'week')), '23514', null,
  'Entscheidung 4: a Leistungsziel has no period');
select throws_ok(tests.g_sql(jsonb_build_object('exercise_id', tests.fx('exercise'))), '23514', null,
  'Entscheidung 4: only a Leistungsziel has an exercise');
select throws_ok(tests.perf(jsonb_build_object('ends_on', '2026-12-08')), '23514', null,
  'AC-008: "Bis" before the start is refused');
select throws_ok(tests.g_sql(jsonb_build_object('starts_on', '1999-12-31')), '23514', null,
  'Daten: a day before 2000 is refused');
select throws_ok(tests.perf(jsonb_build_object('exercise_name', repeat('x', 61))), '23514', null,
  'Daten: an exercise name of 61 characters is refused');
select throws_ok(tests.perf(jsonb_build_object('exercise_name', E'Bank\u0007')), '23514', null,
  'Daten: an exercise name with a control character is refused');
select lives_ok(tests.perf(jsonb_build_object('metric', 'time', 'target', 120)), 'AC-007: Plank 2:00 is allowed');

-- ===================== updated_at, tombstones and sync_pull (AC-013, AC-043) =====================
select tests.clear_authentication();
alter table public.sport_goals disable trigger sport_goals_set_timestamps;
update public.sport_goals set updated_at = now() - interval '1 day' where id = tests.fx('g_freq');
alter table public.sport_goals enable trigger sport_goals_set_timestamps;
select tests.authenticate_as(tests.fx('enrico'));
update public.sport_goals set target = 3 where id = tests.fx('g_freq');
select is((select updated_at from public.sport_goals where id = tests.fx('g_freq')), now(),
  'AC-043: the server sets updated_at on every change');
select ok(
  (public.sync_pull(jsonb_build_object('households', jsonb_build_object(tests.fx('home')::text, '{}'::jsonb)))
     -> 'households' -> tests.fx('home')::text -> 'rows' -> 'sport_goals') @> jsonb_build_array(
     jsonb_build_object('id', tests.fx('g_freq'))),
  'AC-043: sync_pull delivers sport_goals');
select lives_ok(tests.ops_sql(jsonb_build_array(jsonb_build_object('kind', 'delete', 'table', 'sport_goals',
    'id', tests.fx('g_freq')))), 'AC-013: Enrico deletes his goal');
select is((select count(*)::int from public.deleted_records
           where table_name = 'sport_goals' and record_id = tests.fx('g_freq')::text), 1,
  'AC-043: the deletion leaves a tombstone');
select lives_ok(tests.ops_sql(jsonb_build_array(jsonb_build_object('kind', 'insert', 'table', 'sport_goals',
    'row', jsonb_build_object('id', tests.fx('g_freq'), 'member_id', tests.fx('enrico'), 'shared', false,
      'kind', 'frequency', 'period', 'week', 'target', 3, 'starts_on', '2026-12-07')))),
  'AC-013: "Rückgängig" inserts it again with the same id');
select lives_ok(tests.ops_sql(jsonb_build_array(jsonb_build_object('kind', 'delete', 'table', 'sport_goals',
    'id', tests.fx('g_shared')))), 'REQ-004: Enrico deletes the shared goal');
select tests.authenticate_as(tests.fx('nadja'));
select lives_ok(tests.ops_sql(jsonb_build_array(jsonb_build_object('kind', 'insert', 'table', 'sport_goals',
    'row', jsonb_build_object('id', tests.fx('g_shared'), 'member_id', null, 'shared', true, 'kind', 'amount',
      'period', 'year', 'metric', 'km', 'target', 500, 'starts_on', '2027-01-01', 'ends_on', '2027-12-31')))),
  'REQ-004: "Rückgängig" of a shared goal works for every member');

-- ===================== A member leaves (AC-038, AC-039, Entscheidung 16) =====================
select tests.authenticate_as(tests.fx('lea'));
select lives_ok(tests.g_sql(jsonb_build_object('id', tests.fx('g_lea'), 'member_id', tests.fx('lea'))),
  'REQ-001: Lea sets a goal');
select tests.clear_authentication();
alter table public.sport_goals disable trigger sport_goals_set_timestamps;
update public.sport_goals set updated_at = now() - interval '1 day' where id = tests.fx('g_lea');
alter table public.sport_goals enable trigger sport_goals_set_timestamps;
delete from public.household_members where household_id = tests.fx('home') and profile_id = tests.fx('lea');
select is((select member_id from public.sport_goals where id = tests.fx('g_lea')), null,
  'AC-038: when Lea leaves, her goal stays without a person');
select is((select updated_at from public.sport_goals where id = tests.fx('g_lea')), now(),
  'AC-038: … with a new updated_at, so every device gets it');
select is((select shared from public.sport_goals where id = tests.fx('g_shared')), true,
  'REQ-014: the shared goal stays as it is');

select tests.authenticate_as(tests.fx('enrico'));
select is(tests.affected(format('update public.sport_goals set target = 5 where id = %L', tests.fx('g_lea'))), 0,
  'AC-039: a former member''s goal cannot be changed');
select is(tests.affected(format('delete from public.sport_goals where id = %L', tests.fx('g_lea'))), 1,
  'AC-039: Enrico deletes a former member''s goal');

-- ===================== Grants =====================
select ok(not has_table_privilege('anon', 'public.sport_goals', 'select'), 'AC-041: anon has no grant on sport_goals');

select * from finish();
rollback;
