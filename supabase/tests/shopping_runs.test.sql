-- Spec 0108 "Einkaufsgang gemeinsam und gespeichert": one Einkaufsgang per household
-- (shopping_runs), shared and synced, started with a client id through start_shopping_run (which
-- joins a running one), ended through end_shopping_run ("Fertig"); "ein andermal" is the item's
-- mark shopping_items.later_run_id, set only through set_shopping_item_later. Negative tests:
-- foreign household, signed out, invalid input, a run or item that is gone, direct writes.
begin;
\ir _helpers.psql
select plan(50);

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
insert into fx (key) values ('milch_a'), ('butter_a'), ('brot_a'), ('milch'), ('butter'), ('brot'),
  ('fremd_a'), ('fremd'), ('run_e'), ('run_n'), ('run_b'), ('run_next');

insert into public.articles (id, household_id, name, name_key) values
  (tests.fx('milch_a'), tests.fx('home'), 'Milch', 'milch'),
  (tests.fx('butter_a'), tests.fx('home'), 'Butter', 'butter'),
  (tests.fx('brot_a'), tests.fx('home'), 'Brot', 'brot'),
  (tests.fx('fremd_a'), tests.fx('other'), 'Milch', 'milch');
insert into public.shopping_items (id, household_id, article_id) values
  (tests.fx('milch'), tests.fx('home'), tests.fx('milch_a')),
  (tests.fx('butter'), tests.fx('home'), tests.fx('butter_a')),
  (tests.fx('brot'), tests.fx('home'), tests.fx('brot_a')),
  (tests.fx('fremd'), tests.fx('other'), tests.fx('fremd_a'));

create function tests.start(p_household text, p_run text) returns jsonb language sql
as $$ select public.start_shopping_run(tests.fx(p_household), tests.fx(p_run)) $$;
create function tests.later(p_item text, p_run text, p_later boolean) returns jsonb language sql
as $$ select public.set_shopping_item_later(tests.fx(p_item), tests.fx(p_run), p_later) $$;
create function tests.mark(p_item text) returns uuid language sql stable
as $$ select later_run_id from public.shopping_items where id = tests.fx(p_item) $$;
grant execute on function tests.start(text, text), tests.later(text, text, boolean), tests.mark(text)
  to anon, authenticated;

select has_table('public', 'shopping_runs', 'REQ-001: the Einkaufsgang of a household is a table');
select has_column('public', 'shopping_items', 'later_run_id', 'REQ-003: "ein andermal" is a mark of the item');

-- ===================== Start and join (REQ-001) =====================
select tests.authenticate_as(tests.fx('enrico'));
select is((tests.start('home', 'run_e')) ->> 'run_id', tests.fx('run_e')::text,
  'AC-001: opening "Einkaufen" without a running gang starts one with the client id');
select ok((tests.start('home', 'run_e')) ->> 'started_at' is not null,
  'AC-001: … with its start time from the server; sending it again is harmless');
select tests.authenticate_as(tests.fx('nadja'));
select is((tests.start('home', 'run_n')) ->> 'run_id', tests.fx('run_e')::text,
  'AC-002, AC-004: Nadja''s start (another client id) joins the running gang');
select is((select count(*)::int from public.shopping_runs where household_id = tests.fx('home')), 1,
  'AC-004: one gang per household');
select is((select count(*)::int from public.shopping_runs), 1, 'AC-002: Nadja sees the gang');

-- ===================== Isolation =====================
select tests.clear_authentication();
select * from tests.rpc_only_isolation('shopping_runs',
  jsonb_build_object('id', tests.fx('run_next'), 'household_id', tests.fx('home')),
  tests.fx('enrico'), tests.fx('ben'));

select tests.authenticate_as(tests.fx('ben'));
select throws_ok(format('select public.start_shopping_run(%L, %L)', tests.fx('home'), tests.fx('run_b')),
  '42501', 'not_member', 'AC-016: a member of another household cannot start a gang there');
select throws_ok(format('select public.end_shopping_run(%L, %L)', tests.fx('home'), tests.fx('run_e')),
  '42501', 'not_member', 'AC-016: … nor end it');
select is(tests.later('milch', 'run_e', true), null,
  'AC-016: … nor mark an item of it: not found, nothing happens');
select is((select tests.mark('milch')), null, 'AC-016: … the item stays unmarked');
select is((tests.start('other', 'run_b')) ->> 'run_id', tests.fx('run_b')::text,
  'AC-016: Ben''s own household has its own gang');
select tests.authenticate_as_anon();
select throws_ok(format('select public.start_shopping_run(%L, %L)', tests.fx('home'), tests.fx('run_b')),
  '42501', null, 'AC-016: a signed-out caller cannot start a gang');
select throws_ok(format('select public.set_shopping_item_later(%L, %L, true)', tests.fx('milch'), tests.fx('run_e')),
  '42501', null, 'AC-016: … nor mark an item');
select throws_ok(format('select public.end_shopping_run(%L, %L)', tests.fx('home'), tests.fx('run_e')),
  '42501', null, 'AC-016: … nor end a gang');

-- ===================== Ein andermal (REQ-003) =====================
select tests.authenticate_as(tests.fx('enrico'));
select is(tests.later('milch', 'run_e', true),
  jsonb_build_object('item_id', tests.fx('milch'), 'later_run_id', tests.fx('run_e')),
  'AC-011: "Milch" ein andermal in this gang');
select tests.authenticate_as(tests.fx('nadja'));
select is((select tests.mark('milch')), tests.fx('run_e'), 'AC-011: … Nadja sees the mark');
select lives_ok($$ select tests.later('butter', 'run_e', true) $$, 'AC-013: Nadja puts "Butter" ein andermal at the same time');
select is((select count(*)::int from public.shopping_items where later_run_id = tests.fx('run_e')), 2,
  'AC-013: both are ein andermal (a set per item, nothing overwritten)');
select is(tests.later('milch', 'run_e', false),
  jsonb_build_object('item_id', tests.fx('milch'), 'later_run_id', null),
  'AC-014: Nadja takes "Milch" back');
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok($$ select tests.later('milch', 'run_e', true) $$, 'AC-014: Enrico''s "ein andermal" arrives after it …');
select is((select tests.mark('milch')), tests.fx('run_e'), 'AC-014: … the last to arrive wins');

select is(tests.later('brot', 'run_n', true), null,
  'AC-017: a gang that does not run (Nadja''s joined client id) marks nothing');
select is(tests.later('brot', 'run_b', true), null,
  'AC-016: a gang of another household marks nothing');
select is((select tests.mark('brot')), null, 'AC-017: "Brot" stays unmarked');
select is(tests.later('milch', 'run_b', false), null,
  'AC-017: taking back for another gang keeps the mark of this one …');
select is((select tests.mark('milch')), tests.fx('run_e'), 'AC-017: … "Milch" is still ein andermal');
select is(public.set_shopping_item_later(gen_random_uuid(), tests.fx('run_e'), true), null,
  'AC-017: an item that is gone → null, no error');
select throws_ok(format('select public.set_shopping_item_later(%L, %L, null)', tests.fx('brot'), tests.fx('run_e')),
  '22023', 'invalid_value', 'AC-017: "ein andermal" needs a value');
select throws_ok(format('select public.set_shopping_item_later(%L, null, true)', tests.fx('brot')),
  '22023', 'invalid_value', 'AC-017: … and a gang');
select throws_ok(format('select public.start_shopping_run(%L, null)', tests.fx('home')),
  '22023', 'invalid_value', 'AC-017: starting needs a client id');
select throws_ok(format('update public.shopping_items set later_run_id = null where id = %L', tests.fx('milch')),
  '42501', null, 'REQ-003: the mark is written only through set_shopping_item_later');

-- ===================== Fertig (REQ-002) =====================
select tests.clear_authentication();
-- Long unchanged (the trigger always sets now(), so it is bypassed for the fixture).
alter table public.shopping_items disable trigger shopping_items_set_timestamps;
update public.shopping_items set updated_at = '2026-01-01T00:00:00Z' where id = tests.fx('milch');
alter table public.shopping_items enable trigger shopping_items_set_timestamps;
select tests.authenticate_as(tests.fx('nadja'));
select is(public.end_shopping_run(tests.fx('home'), tests.fx('run_e')), true, 'AC-008: "Fertig" ends the gang');
select is((select count(*)::int from public.shopping_runs where household_id = tests.fx('home')), 0,
  'AC-008: … no gang runs any more');
select is((select count(*)::int from public.shopping_items where later_run_id is not null), 0,
  'AC-008: … its marks went with it');
select ok((select updated_at > '2026-12-01' from public.shopping_items where id = tests.fx('milch')),
  'AC-008: … the unmarked item has a new updated_at, so every device gets it');
select is((select count(*)::int from public.deleted_records
           where table_name = 'shopping_runs' and record_id = tests.fx('run_e')::text), 1,
  'AC-008: … and a tombstone tells the devices');
select is((select count(*)::int from public.shopping_items where household_id = tests.fx('home')), 3,
  'AC-008: the list itself stays as it is');
select is(public.end_shopping_run(tests.fx('home'), tests.fx('run_e')), false,
  'AC-009: ending it again (sent twice, or by both) is harmless');
select is(tests.later('milch', 'run_e', true), null, 'AC-010: "ein andermal" for an ended gang does nothing');
select throws_ok(format('select public.start_shopping_run(%L, %L)', tests.fx('home'), tests.fx('run_b')),
  '23505', 'run_id_taken', 'AC-016: the id of another household''s gang neither joins nor changes it');
select is((tests.start('home', 'run_next')) ->> 'run_id', tests.fx('run_next')::text,
  'AC-008: the next opening starts a new gang');
select tests.authenticate_as(tests.fx('ben'));
select is((select count(*)::int from public.shopping_runs where id = tests.fx('run_b')), 1,
  'AC-016: Ben''s gang was never touched');

select * from finish();
rollback;
