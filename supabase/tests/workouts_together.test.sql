-- Spec 0143 "Sport: Für mich kopieren, auch für Nadja, gemeinsam trainieren": a training carries a
-- group (trainings gone through together) and where it was copied from (REQ-001). A stored group
-- stays when a later state brings none (Entscheidung 2); an origin that is not a training of the
-- household becomes none (Entscheidung 3); a member writes another member's training (Entscheidung 8).
-- Negative tests: invalid values, an origin of a foreign household, a foreign household, signed out.
begin;
\ir _helpers.psql
select plan(30);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
grant execute on function tests.fx(text) to anon, authenticated;

insert into fx (key, id) values
  ('enrico', tests.create_user('sport0143-enrico@example.com', 'Sport0143 Enrico')),
  ('nadja', tests.create_user('sport0143-nadja@example.com', 'Sport0143 Nadja')),
  ('ben', tests.create_user('sport0143-ben@example.com', 'Sport0143 Ben'));
insert into fx (key, id) values
  ('home', tests.create_household('Sport0143 Zuhause', array[tests.fx('enrico'), tests.fx('nadja')])),
  ('other', tests.create_household('Sport0143 Fremd', array[tests.fx('ben')]));
insert into fx (key) values ('mine'), ('copy'), ('group'), ('group2'), ('alien'), ('bad'), ('direct'),
  ('foreign'), ('unknown'), ('ghost');

-- A planned training of p_household for p_member, a week ahead; p_set overrides keys.
create function tests.doc(p_key text, p_member text, p_set jsonb default '{}',
                          p_household text default 'home') returns jsonb language sql stable
as $$
  select jsonb_build_object(
    'id', tests.fx(p_key), 'household_id', tests.fx(p_household), 'member_id', tests.fx(p_member),
    'sport_key', 'strength', 'name', 'Sport0143 Oberkörper', 'date', current_date + 7,
    'status', 'planned', 'started_at', null, 'duration_s', null,
    'note', null, 'capture', null, 'exercises', '[]'::jsonb,
    'edited_at', now() - interval '1 hour') || p_set
$$;
create function tests.save(p_household text, p_doc jsonb) returns text language sql
as $$ select public.save_workout(tests.fx(p_household), p_doc, false) $$;
create function tests.save_sql(p_household text, p_doc jsonb) returns text language sql stable
as $$ select format('select public.save_workout(%L, %L::jsonb, false)', tests.fx(p_household), p_doc) $$;
create function tests.w(p_key text) returns public.workouts language sql stable
as $$ select w from public.workouts w where w.id = tests.fx(p_key) $$;
grant execute on function tests.doc(text, text, jsonb, text), tests.save(text, jsonb),
  tests.save_sql(text, jsonb), tests.w(text) to anon, authenticated;

-- A training of the other household, as the origin a member must not be able to point at.
select tests.authenticate_as(tests.fx('ben'));
select is(tests.save('other', tests.doc('alien', 'ben', '{}', 'other')), 'saved',
  'setup: a training of another household');

-- ===================== Group and origin (REQ-001) =====================
select tests.authenticate_as(tests.fx('enrico'));
select is(tests.save('home', tests.doc('mine', 'enrico', jsonb_build_object('group_id', tests.fx('group')))),
  'saved', 'AC-001: Enrico''s plan with a group is saved');
select is(tests.save('home', tests.doc('copy', 'nadja', jsonb_build_object(
    'group_id', tests.fx('group'), 'copied_from_id', tests.fx('mine')))),
  'saved', 'AC-001, Entscheidung 8: Enrico saves Nadja''s copy with group and origin');
select is((select (w.group_id, w.copied_from_id, w.member_id)::text from tests.w('copy') w),
  (tests.fx('group'), tests.fx('mine'), tests.fx('nadja'))::text,
  'AC-001: … both values stand in her row');
select is((select w.updated_by from tests.w('copy') w), tests.fx('enrico'),
  'Entscheidung 8: … and Enrico is the one who changed it last');

-- AC-002: a state without group keeps it; another group replaces it.
select is(tests.save('home', tests.doc('copy', 'nadja', jsonb_build_object(
    'group_id', null, 'copied_from_id', null, 'edited_at', now() - interval '50 minutes'))),
  'saved', 'AC-002: a later state of Nadja''s copy without group and origin is saved');
select is((select (w.group_id, w.copied_from_id)::text from tests.w('copy') w),
  (tests.fx('group'), tests.fx('mine'))::text, 'AC-002: … group and origin stay');
select is(tests.save('home', tests.doc('copy', 'nadja', jsonb_build_object(
    'group_id', tests.fx('group2'), 'edited_at', now() - interval '40 minutes'))),
  'saved', 'AC-002: a state with another group is saved');
select is((select w.group_id from tests.w('copy') w), tests.fx('group2'), 'AC-002: … and replaces the group');
select is(tests.save('home', tests.doc('mine', 'enrico', jsonb_build_object('edited_at', now() - interval '30 minutes'))),
  'saved', 'AC-002: a document without the keys (an older version) is saved');
select is((select w.group_id from tests.w('mine') w), tests.fx('group'), 'AC-002: … and keeps the group');

-- AC-006: Nadja links Enrico's training: she changed it last.
select tests.authenticate_as(tests.fx('nadja'));
select is(tests.save('home', tests.doc('mine', 'enrico', jsonb_build_object(
    'group_id', tests.fx('group2'), 'edited_at', now() - interval '20 minutes'))),
  'saved', 'AC-006: Nadja puts Enrico''s training into her group');
select is((select (w.group_id, w.updated_by)::text from tests.w('mine') w),
  (tests.fx('group2'), tests.fx('nadja'))::text, 'AC-006: … the group changed, by Nadja');

-- ===================== Invalid values (AC-003) and the origin (AC-004) =====================
select throws_ok(tests.save_sql('home', tests.doc('bad', 'nadja', '{"group_id": 5}')),
  '22023', 'invalid_workout', 'AC-003: a group as number is refused');
select throws_ok(tests.save_sql('home', tests.doc('bad', 'nadja', '{"copied_from_id": "abc"}')),
  '22023', 'invalid_workout', 'AC-003: an origin that is no uuid is refused');
select throws_ok(tests.save_sql('home', tests.doc('bad', 'nadja', jsonb_build_object('copied_from_id', tests.fx('bad')))),
  '22023', 'invalid_workout', 'AC-003: a training as its own copy is refused');
select is((select count(*)::int from public.workouts where id = tests.fx('bad')), 0, 'AC-003: nothing was saved');
select throws_ok(format('insert into public.workouts (id, household_id, member_id, sport_key, edited_at, status, '
    'date, copied_from_id) values (%L, %L, %L, ''strength'', now(), ''planned'', current_date + 1, %L)',
    tests.fx('direct'), tests.fx('home'), tests.fx('nadja'), tests.fx('direct')),
  '23514', null, 'AC-003: a training as its own copy is refused when written directly');
select is(tests.save('home', tests.doc('foreign', 'nadja', jsonb_build_object('copied_from_id', tests.fx('alien')))),
  'saved', 'AC-004: a copy of another household''s training is saved');
select is((select w.copied_from_id from tests.w('foreign') w), null::uuid, 'AC-004: … without the origin');
select is(tests.save('home', tests.doc('unknown', 'nadja', jsonb_build_object('copied_from_id', tests.fx('ghost')))),
  'saved', 'AC-004: a copy of an unknown training is saved');
select is((select w.copied_from_id from tests.w('unknown') w), null::uuid, 'AC-004: … without the origin');

-- Security review: the uuid rule of WorkoutSchema (z.uuid) holds for the group on every path, and an
-- origin written straight into the table must be a training of the household as well.
select throws_ok(tests.save_sql('home', tests.doc('bad', 'nadja', '{"group_id": "00000000-0000-0000-0000-000000000001"}')),
  '22023', 'invalid_workout', 'AC-003: a group the app''s schema refuses (no RFC uuid) is refused');
select throws_ok(format('update public.workouts set group_id = %L where id = %L',
    '00000000-0000-0000-0000-000000000001', tests.fx('foreign')),
  '22023', 'invalid_workout', 'AC-003: … also when written directly');
select lives_ok(format('update public.workouts set copied_from_id = %L where id = %L',
    tests.fx('alien'), tests.fx('foreign')),
  'AC-004: an origin of another household written directly is taken …');
select is((select w.copied_from_id from tests.w('foreign') w), null::uuid, 'AC-004: … as none');

-- ===================== Tenancy (AC-005) =====================
select tests.authenticate_as(tests.fx('ben'));
select is((select count(*)::int from public.workouts where group_id in (tests.fx('group'), tests.fx('group2'))), 0,
  'AC-005: a member of another household sees no training of the group');
select throws_ok(tests.save_sql('home', tests.doc('bad', 'enrico', jsonb_build_object('group_id', tests.fx('group')))),
  '42501', 'not_member', 'AC-005: … and cannot save one into it');
select tests.clear_authentication();
select throws_ok(tests.save_sql('home', tests.doc('bad', 'enrico', jsonb_build_object('group_id', tests.fx('group')))),
  '42501', null, 'AC-005: signed out nobody saves a training with a group');
select is((select count(*)::int from public.workouts where id = tests.fx('bad')), 0, 'AC-005: nothing was saved');

select * from finish();
rollback;
