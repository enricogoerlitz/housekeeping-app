-- Spec 0070, REQ-002 "Auswahl": tenant isolation of selection_items, one row per item, an item of
-- another household or a missing one cannot be picked, a deleted item takes its row along (with a
-- tombstone), "Auswahl leeren" in one call for members only, apply_changes inserts and deletes.
begin;
\ir _helpers.psql
select plan(33);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
grant execute on all functions in schema tests to anon, authenticated;

insert into fx (key, id) values
  ('enrico', tests.create_user('enrico@example.com', 'Enrico')),
  ('nadja', tests.create_user('nadja@example.com', 'Nadja')),
  ('ben', tests.create_user('ben@example.com', 'Ben'));
insert into fx (key, id) values
  ('home', tests.create_household('Enrico & Nadja', array[tests.fx('enrico'), tests.fx('nadja')])),
  ('other', tests.create_household('WG', array[tests.fx('ben')]));
insert into fx (key) values ('lasagne'), ('pizza_b'), ('enzo'), ('bouldern'), ('row'), ('a'), ('b'), ('c');

insert into public.recipes (id, household_id, title) values
  (tests.fx('lasagne'), tests.fx('home'), 'Lasagne'),
  (tests.fx('pizza_b'), tests.fx('other'), 'Pizza B');
insert into public.restaurants (id, household_id, name) values (tests.fx('enzo'), tests.fx('home'), 'Da Enzo');
insert into public.activities (id, household_id, name, name_key)
values (tests.fx('bouldern'), tests.fx('home'), 'Bouldern', 'bouldern');

-- 15 results: member CRUD (no update grant), foreign household, anon, tombstone.
select tests.tenant_isolation('selection_items',
  jsonb_build_object('id', tests.fx('row'), 'household_id', tests.fx('home'), 'kind', 'recipe',
                     'item_id', tests.fx('lasagne')),
  '{"kind": "restaurant"}', tests.fx('enrico'), tests.fx('ben'), true, false);

create function tests.pick_sql(p_id text, p_kind text, p_item text) returns text language sql stable
as $$ select format('select public.apply_changes(%L, %L)', tests.fx('home'), jsonb_build_array(
  jsonb_build_object('kind', 'insert', 'table', 'selection_items', 'row', jsonb_build_object(
    'id', tests.fx(p_id), 'household_id', tests.fx('home'), 'kind', p_kind, 'item_id', tests.fx(p_item))))) $$;
grant execute on function tests.pick_sql(text, text, text) to authenticated;
select tests.clear_authentication();
select tests.authenticate_as(tests.fx('enrico'));

select lives_ok(tests.pick_sql('a', 'recipe', 'lasagne'), 'AC-002: Enrico picks "Lasagne"');
select lives_ok(tests.pick_sql('b', 'restaurant', 'enzo'), 'REQ-002: … and "Da Enzo"');
select lives_ok(tests.pick_sql('c', 'activity', 'bouldern'), 'REQ-002: … and "Bouldern"');
select throws_ok(format('select public.apply_changes(%L, %L)', tests.fx('home'), jsonb_build_array(
  jsonb_build_object('kind', 'insert', 'table', 'selection_items', 'row', jsonb_build_object(
    'id', gen_random_uuid(), 'household_id', tests.fx('home'), 'kind', 'recipe', 'item_id', tests.fx('lasagne'))))),
  '23505', null, 'REQ-002: an item stands once in the selection');
select throws_ok(format('select public.apply_changes(%L, %L)', tests.fx('home'), jsonb_build_array(
  jsonb_build_object('kind', 'insert', 'table', 'selection_items', 'row', jsonb_build_object(
    'id', gen_random_uuid(), 'household_id', tests.fx('home'), 'kind', 'recipe', 'item_id', tests.fx('pizza_b'))))),
  'P0002', 'selection_item_not_found', 'REQ-002: a recipe of another household cannot be picked');
select throws_ok(format('select public.apply_changes(%L, %L)', tests.fx('home'), jsonb_build_array(
  jsonb_build_object('kind', 'insert', 'table', 'selection_items', 'row', jsonb_build_object(
    'id', gen_random_uuid(), 'household_id', tests.fx('home'), 'kind', 'trip', 'item_id', tests.fx('lasagne'))))),
  '23514', null, 'REQ-002: only recipes, restaurants and activities');
select throws_ok(format('select public.apply_changes(%L, %L)', tests.fx('home'), jsonb_build_array(
  jsonb_build_object('kind', 'patch', 'table', 'selection_items', 'id', tests.fx('a'),
                     'changes', jsonb_build_object('kind', 'restaurant')))),
  '22023', 'invalid_change', 'REQ-002: a pick is never changed, only set or removed');

select tests.authenticate_as(tests.fx('nadja'));
select is((select count(*)::int from public.selection_items where household_id = tests.fx('home')), 3,
  'AC-002: Nadja sees the same selection');

select tests.authenticate_as(tests.fx('ben'));
select throws_ok(format('select public.clear_selection(%L)', tests.fx('home')),
  '42501', 'not_member', 'REQ-002: a member of another household cannot clear it');
select tests.authenticate_as_anon();
select throws_ok(format('select public.clear_selection(%L)', tests.fx('home')),
  '42501', null, 'REQ-002: a signed-out caller cannot clear it');

select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(format('select public.delete_restaurant(%L, %L)', tests.fx('enzo'), '2026-12-01'),
  'Risiken: deleting "Da Enzo"');
select is((select count(*)::int from public.selection_items where id = tests.fx('b')), 0,
  'Risiken: … takes it out of the selection');
select ok(exists (select 1 from public.deleted_records d
                  where d.table_name = 'selection_items' and d.record_id = tests.fx('b')::text),
  'Risiken: … and the devices learn it');
select is((select public.clear_selection(tests.fx('home'))), 2, 'AC-003: "Auswahl leeren" removes the rest');
select is((select count(*)::int from public.selection_items where household_id = tests.fx('home')), 0,
  'AC-003: … the selection is empty');
select is((select count(*)::int from public.deleted_records d where d.table_name = 'selection_items'
           and d.record_id in (tests.fx('a')::text, tests.fx('c')::text)), 2,
  'AC-003: … with a tombstone each');
select lives_ok(tests.pick_sql('a', 'recipe', 'lasagne'), 'AC-003: "Rückgängig" puts the pick back');
select is((select count(*)::int from public.selection_items where id = tests.fx('a')), 1,
  'AC-003: … it is there again');

select * from finish();
rollback;
