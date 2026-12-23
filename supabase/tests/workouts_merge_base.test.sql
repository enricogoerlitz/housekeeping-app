-- Spec 0223 (ADR-0024, Nachtrag 2026-12-23): save_workout with `base_edited_at`, the state the
-- device built on. It replaces only that state; anything else is `stale`, whatever the clocks say.
-- Without the key the rule of spec 0111 stays. Negative tests: foreign household, signed out,
-- invalid document, invalid base, a former member's training, a deleted training.
begin;
\ir _helpers.psql
select plan(30);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
insert into fx (key, id) values
  ('enrico', tests.create_user('enrico@example.com', 'Enrico')),
  ('nadja', tests.create_user('nadja@example.com', 'Nadja')),
  ('lea', tests.create_user('lea@example.com', 'Lea')),
  ('ben', tests.create_user('ben@example.com', 'Ben'));
insert into fx (key, id) values
  ('home', tests.create_household('Enrico & Nadja', array[tests.fx('enrico'), tests.fx('nadja'), tests.fx('lea')])),
  ('other', tests.create_household('B', array[tests.fx('ben')]));
insert into fx (key) values ('w1'), ('w2'), ('w_lea'), ('w_gone'), ('w_new');

-- Minutes ago; now() stands still in this transaction.
create function tests.ago(p_minutes int) returns timestamptz language sql stable
as $$ select now() - make_interval(mins => p_minutes) $$;
create function tests.doc(p_key text, p_minutes int, p_set jsonb default '{}') returns jsonb language sql stable
as $$
  select jsonb_build_object(
    'id', tests.fx(p_key), 'household_id', tests.fx('home'), 'member_id', tests.fx('nadja'),
    'sport_key', 'strength', 'name', 'F0223', 'date', current_date, 'status', 'done', 'duration_s', 3480,
    'note', null, 'exercises', '[]'::jsonb, 'edited_at', tests.ago(p_minutes)) || p_set
$$;
create function tests.on_base(p_base timestamptz) returns jsonb language sql immutable
as $$ select jsonb_build_object('base_edited_at', p_base) $$;
create function tests.save(p_household text, p_doc jsonb, p_restore boolean default false) returns text
language sql
as $$ select public.save_workout(tests.fx(p_household), p_doc, p_restore) $$;
create function tests.save_sql(p_household text, p_doc jsonb) returns text language sql stable
as $$ select format('select public.save_workout(%L, %L::jsonb, false)', tests.fx(p_household), p_doc) $$;
create function tests.w(p_key text) returns public.workouts language sql stable
as $$ select w from public.workouts w where w.id = tests.fx(p_key) $$;
grant execute on all functions in schema tests to anon, authenticated;

select tests.authenticate_as(tests.fx('nadja'));

-- ===================== A new training =====================
select is(tests.save('home', tests.doc('w1', 60, '{"base_edited_at": null}')), 'saved',
  'Entscheidung 1: a base of null creates a training that is not there');
select is(tests.save('home', tests.doc('w1', 10, '{"base_edited_at": null, "note": "x"}')), 'stale',
  'Entscheidung 1: … and never replaces one that is, also with a later edited_at');
select is((tests.w('w1')).note, null, 'Entscheidung 1: … which stays as it was');

-- ===================== The base fits =====================
select is(tests.save('home', tests.doc('w1', 50, tests.on_base(tests.ago(60)) || '{"note": "a"}')), 'saved',
  'AC-001: the state the device built on is replaced');
select is((tests.w('w1')).note, 'a', 'AC-001: … by its document');
select is((tests.w('w1')).edited_at, tests.ago(50), 'AC-001: … with its edited_at');
select is(tests.save('home', tests.doc('w1', 120, tests.on_base(tests.ago(50)) || '{"note": "b"}')), 'saved',
  'AC-015: a clock running behind does not matter when the base fits');
select is((tests.w('w1')).note, 'b', 'AC-015: … the change is there');
select ok((tests.w('w1')).edited_at > tests.ago(50), 'Entscheidung 2: … and edited_at still moves on');

-- ===================== Someone else saved meanwhile =====================
select tests.authenticate_as(tests.fx('enrico'));
select is(tests.save('home', tests.doc('w2', 40)), 'saved', 'a second training, saved without a base');
select is(tests.save('home', tests.doc('w2', 30, '{"note": "Enrico"}')), 'saved', '… and changed by Enrico');
select tests.authenticate_as(tests.fx('nadja'));
select is(tests.save('home', tests.doc('w2', 5, tests.on_base(tests.ago(40)) || '{"note": "Nadja"}')), 'stale',
  'AC-001: a base that is not the stored state is stale, also when the change is later');
select is((tests.w('w2')).note, 'Enrico', 'AC-001: … and nothing is written, so the device can merge');
select is((tests.w('w2')).updated_by, tests.fx('enrico'), 'AC-001: … also not who changed it');
select is(tests.save('home', tests.doc('w2', 5, tests.on_base(tests.ago(30)) || '{"note": "beide"}')), 'saved',
  'AC-001: the merged document, built on the stored state, is saved');

-- ===================== Without the key: the old rule =====================
select is(tests.save('home', tests.doc('w2', 20, '{"note": "alt"}')), 'stale',
  'AC-017: without a base an older change is stale');
select is(tests.save('home', tests.doc('w2', 1, '{"note": "alt"}')), 'saved',
  'AC-017: without a base a later change replaces the whole document');
select is((tests.w('w2')).note, 'alt', 'AC-017: … as before');

-- ===================== Deleting wins =====================
select is(tests.save('home', tests.doc('w_gone', 40)), 'saved', 'a training that gets deleted');
select is(public.delete_workout(tests.fx('home'), tests.fx('w_gone'), now()), 'deleted', '… and is');
select is(tests.save('home', tests.doc('w_gone', 1, tests.on_base(tests.ago(40)))), 'deleted',
  'AC-011: a change with a base does not bring it back');
select is(tests.save('home', tests.doc('w_gone', 1, '{"base_edited_at": null}'), true), 'saved',
  'AC-012: „Rückgängig“ does');

-- ===================== Refusals (AC-020) =====================
select throws_ok(tests.save_sql('home', tests.doc('w_new', 1, '{"base_edited_at": 5}')), '22023', 'invalid_workout',
  'AC-020: a base that is no time is refused');
select throws_ok(tests.save_sql('home', tests.doc('w_new', 1, '{"base_edited_at": "gestern"}')), '22023',
  'invalid_workout', 'AC-020: … also a text that is none');
select throws_ok(tests.save_sql('home', tests.doc('w1', 1, tests.on_base(now()) || '{"duration_s": 1}')), '22023',
  'invalid_workout', 'AC-020: an invalid document is refused before the base is compared');

reset role;
insert into public.workouts (id, household_id, member_id, sport_key, date, edited_at)
values (tests.fx('w_lea'), tests.fx('home'), tests.fx('lea'), 'yoga', current_date, tests.ago(40));
delete from public.household_members where household_id = tests.fx('home') and profile_id = tests.fx('lea');
select tests.authenticate_as(tests.fx('nadja'));
select throws_ok(tests.save_sql('home', tests.doc('w_lea', 1, tests.on_base(tests.ago(40)))), 'P0001',
  'workout_member_left', 'AC-020: a former member''s training is refused, also with its base');

select tests.authenticate_as(tests.fx('ben'));
select throws_ok(tests.save_sql('home', tests.doc('w1', 1, tests.on_base(tests.ago(50)))), '42501', 'not_member',
  'AC-020: a foreign household is refused, whatever the base');
select throws_ok(
  tests.save_sql('other', tests.doc('w1', 1, tests.on_base(tests.ago(50))
    || jsonb_build_object('household_id', tests.fx('other'), 'member_id', tests.fx('ben')))),
  '23505', 'workout_id_taken', 'AC-020: … also with its training''s id in the own household');
select tests.clear_authentication();
set local role anon;
select throws_ok(tests.save_sql('home', tests.doc('w1', 1, tests.on_base(tests.ago(50)))), '42501', null,
  'AC-020: signed out is refused');
reset role;
select is((select w.note from public.workouts w where w.id = tests.fx('w1')), 'b', 'AC-020: … and nothing changed');

select * from finish();
rollback;
