-- Spec 0163: the Gruppe of a Packstück (item_group) in a Reisetasche (packing_bag_items) and in a
-- packing list (packing_items). Written through apply_changes; carried by adopt_bag_changes (only when
-- sent, AC-020) and restore_packing_items; packing keeps it. Negative tests: invalid group, foreign
-- household, signed out.
begin;
\ir _helpers.psql
select plan(49);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
create function tests.ops_sql(p_household text, p_ops jsonb) returns text language sql stable
as $$ select format('select public.apply_changes(%L, %L)', tests.fx(p_household), p_ops) $$;
create function tests.patch_sql(p_household text, p_table text, p_key text, p_changes jsonb) returns text
language sql stable
as $$ select tests.ops_sql(p_household, jsonb_build_array(jsonb_build_object('kind', 'patch', 'table', p_table,
  'id', tests.fx(p_key), 'changes', p_changes))) $$;
create function tests.adopt_sql(p_change jsonb) returns text language sql stable
as $$ select tests.ops_sql('home', jsonb_build_array(jsonb_build_object('kind', 'adopt_bag_changes', 'change', p_change))) $$;
create function tests.group_of(p_key text) returns text language sql stable
as $$ select coalesce((select item_group from public.packing_items where id = tests.fx(p_key)),
                      (select item_group from public.packing_bag_items where id = tests.fx(p_key))) $$;
grant execute on all functions in schema tests to anon, authenticated;

insert into fx (key, id) values
  ('enrico', tests.create_user('enrico@example.com', 'Enrico')),
  ('ben', tests.create_user('ben@example.com', 'Ben'));
insert into fx (key, id) values
  ('home', tests.create_household('Enrico & Nadja', array[tests.fx('enrico')])),
  ('other', tests.create_household('WG Köln', array[tests.fx('ben')]));
insert into fx (key) values
  ('mallorca'), ('strand'), ('bi_badehose'), ('bi_neu'), ('lb_strand'),
  ('badehose'), ('socken'), ('kartenspiel'), ('ladekabel'), ('adopted'), ('iso_bag'), ('iso_item');

insert into public.trips (id, household_id, from_on, to_on, note) values
  (tests.fx('mallorca'), tests.fx('home'), '2027-07-01', '2027-07-07', 'Mallorca');
insert into public.trip_members (household_id, trip_id, member_id) values
  (tests.fx('home'), tests.fx('mallorca'), tests.fx('enrico'));
insert into public.packing_bags (id, household_id, name) values (tests.fx('strand'), tests.fx('home'), 'Strand');
insert into public.packing_bag_items (id, household_id, bag_id, name, quantity, per_day, sort) values
  (tests.fx('bi_badehose'), tests.fx('home'), tests.fx('strand'), 'Badehose', 2, false, 0);
insert into public.packing_list_bags (id, household_id, trip_id, bag_id, name, sort) values
  (tests.fx('lb_strand'), tests.fx('home'), tests.fx('mallorca'), tests.fx('strand'), 'Strand', 0);
insert into public.packing_items
  (id, household_id, list_bag_id, name, quantity, packed, packed_at, packed_by, pack_seq, sort, bag_item_id, from_bag, item_group) values
  (tests.fx('badehose'), tests.fx('home'), tests.fx('lb_strand'), 'Badehose', 2, false, null, null, 0, 0, tests.fx('bi_badehose'), true, null),
  (tests.fx('socken'), tests.fx('home'), tests.fx('lb_strand'), 'Socken', null, true, now(), tests.fx('enrico'), 1, 1, null, true, 'Alt'),
  (tests.fx('kartenspiel'), tests.fx('home'), tests.fx('lb_strand'), 'Kartenspiel', null, false, null, null, 0, 2, null, true, 'Spiele');

select has_column('public', 'packing_bag_items', 'item_group', 'REQ-001: a Packstück of a Reisetasche has a group');
select has_column('public', 'packing_items', 'item_group', 'REQ-005: a Packstück of a packing list has a group');

-- ===================== Isolation: foreign household, signed out (AC-026) =====================
select * from tests.tenant_isolation('packing_bag_items',
  jsonb_build_object('id', tests.fx('iso_bag'), 'household_id', tests.fx('home'), 'bag_id', tests.fx('strand'),
    'name', 'Iso', 'item_group', 'Kleidung'),
  jsonb_build_object('item_group', 'Fremd'),
  tests.fx('enrico'), tests.fx('ben'));

-- ===================== Writing through apply_changes (AC-001, AC-004, AC-024) =====================
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.ops_sql('home', jsonb_build_array(jsonb_build_object('kind', 'insert', 'table', 'packing_bag_items',
    'row', jsonb_build_object('id', tests.fx('bi_neu'), 'bag_id', tests.fx('strand'), 'name', 'Pulli',
      'item_group', 'Kleidung/Warm', 'sort', 1)))),
  'AC-014: a Packstück is added into a subgroup');
select is(tests.group_of('bi_neu'), 'Kleidung/Warm', 'AC-014: … and stands in it');
select lives_ok(tests.patch_sql('home', 'packing_bag_items', 'bi_badehose', '{"item_group": "Kleidung"}'),
  'AC-001: the group of a Packstück of a Reisetasche is patched');
select is(tests.group_of('bi_badehose'), 'Kleidung', 'AC-001: … to "Kleidung"');
select lives_ok(tests.patch_sql('home', 'packing_bag_items', 'bi_neu', '{"item_group": null}'),
  'AC-004: the group is cleared');
select is(tests.group_of('bi_neu'), null, 'AC-004: … the Packstück has none');
select lives_ok(tests.ops_sql('home', jsonb_build_array(jsonb_build_object('kind', 'insert', 'table', 'packing_items',
    'row', jsonb_build_object('id', tests.fx('ladekabel'), 'list_bag_id', tests.fx('lb_strand'), 'name', 'Ladekabel',
      'item_group', 'Technik', 'sort', 3)))),
  'AC-024: a Packstück added by hand to a packing list takes a group');
select lives_ok(tests.patch_sql('home', 'packing_items', 'ladekabel', '{"item_group": "Technik/Kabel"}'),
  'AC-024: the group of a Packstück of a packing list is patched');
select is(tests.group_of('ladekabel'), 'Technik/Kabel', 'AC-024: … to "Technik/Kabel"');

-- ===================== Invalid groups (AC-005) =====================
select throws_ok(tests.patch_sql('home', 'packing_bag_items', 'bi_badehose', jsonb_build_object('item_group', repeat('x', 61))),
  '23514', null, 'AC-005: 61 characters are refused (Reisetasche)');
select lives_ok(tests.patch_sql('home', 'packing_bag_items', 'bi_badehose', jsonb_build_object('item_group', repeat('ä', 60))),
  'AC-005: 60 characters are fine');
select throws_ok(tests.patch_sql('home', 'packing_bag_items', 'bi_badehose', jsonb_build_object('item_group', E'Klei\ndung')),
  '23514', null, 'AC-005: a line break is refused');
select throws_ok(tests.patch_sql('home', 'packing_bag_items', 'bi_badehose', '{"item_group": ""}'),
  '23514', null, 'AC-005: an empty group is refused (none is null)');
select throws_ok(tests.patch_sql('home', 'packing_items', 'ladekabel', jsonb_build_object('item_group', repeat('x', 61))),
  '23514', null, 'AC-005: 61 characters are refused (packing list)');
select throws_ok(tests.patch_sql('home', 'packing_items', 'ladekabel', '{"item_group": " Technik"}'),
  '23514', null, 'AC-005: spaces around the group are refused (the app stores the path trimmed)');

-- ===================== adopt_bag_changes (AC-018 to AC-020) =====================
select lives_ok(tests.adopt_sql(jsonb_build_object('list_bag_id', tests.fx('lb_strand'),
    'update', jsonb_build_array(
      jsonb_build_object('id', tests.fx('badehose'), 'name', 'Badehose', 'quantity', 2, 'per_day_quantity', null,
        'item_group', 'Kleidung'),
      jsonb_build_object('id', tests.fx('socken'), 'name', 'Socken', 'quantity', null, 'per_day_quantity', null,
        'item_group', 'Kleidung')),
    'insert', jsonb_build_array(
      jsonb_build_object('id', tests.fx('adopted'), 'name', 'Sonnencreme', 'sort', 4, 'bag_item_id', null,
        'from_bag', true, 'item_group', 'Pflege')))),
  'AC-018: "Übernehmen" with groups');
select is(tests.group_of('badehose'), 'Kleidung', 'AC-018: the open Packstück takes the group of the Reisetasche');
select is(tests.group_of('adopted'), 'Pflege', 'AC-018: a new Packstück comes with its group');
select is(tests.group_of('socken'), 'Alt', 'AC-019: a packed Packstück keeps its group');
select lives_ok(tests.adopt_sql(jsonb_build_object('list_bag_id', tests.fx('lb_strand'),
    'update', jsonb_build_array(
      jsonb_build_object('id', tests.fx('kartenspiel'), 'name', 'Karten', 'quantity', null, 'per_day_quantity', null)))),
  'AC-020: "Übernehmen" of an older app, without item_group');
select is((select name || ' · ' || item_group from public.packing_items where id = tests.fx('kartenspiel')),
  'Karten · Spiele', 'AC-020: the name changes, the group stays');
select throws_ok(tests.adopt_sql(jsonb_build_object('list_bag_id', tests.fx('lb_strand'),
    'update', jsonb_build_array(
      jsonb_build_object('id', tests.fx('badehose'), 'name', 'Badehose', 'item_group', repeat('x', 61))))),
  '23514', null, 'AC-005: adopt_bag_changes does not take an invalid group');

-- ===================== restore_packing_items (AC-023), packing keeps the group (AC-022) =====================
select lives_ok(tests.ops_sql('home', jsonb_build_array(jsonb_build_object('kind', 'delete', 'table', 'packing_items',
    'id', tests.fx('ladekabel')))), 'AC-023: a Packstück is removed');
select lives_ok(tests.ops_sql('home', jsonb_build_array(jsonb_build_object('kind', 'restore_packing_items',
    'items', jsonb_build_array(jsonb_build_object('id', tests.fx('ladekabel'), 'list_bag_id', tests.fx('lb_strand'),
      'name', 'Ladekabel', 'sort', 3, 'item_group', 'Technik/Kabel'))))),
  'AC-023: "Rückgängig" brings it back');
select is(tests.group_of('ladekabel'), 'Technik/Kabel', 'AC-023: … in its group');
select lives_ok(format('select public.set_packing_items_packed(%L, %L)', tests.fx('home'),
    jsonb_build_array(jsonb_build_object('item_id', tests.fx('badehose'), 'packed', true, 'seen_pack_seq', 0))),
  'AC-022: packing a Packstück in a group works as before');
select is((select packed::text || ' · ' || item_group from public.packing_items where id = tests.fx('badehose')),
  'true · Kleidung', 'AC-022: it is packed and keeps its group');

-- ===================== Another household, signed out (AC-026) =====================
select tests.authenticate_as(tests.fx('ben'));
select is((select count(*)::int from public.packing_items where item_group is not null), 0,
  'AC-026: another household sees no group of a packing list');
select throws_ok(tests.patch_sql('home', 'packing_items', 'badehose', '{"item_group": "Fremd"}'),
  '42501', null, 'AC-026: another household cannot patch a group in a foreign household');
select throws_ok(tests.patch_sql('other', 'packing_items', 'badehose', '{"item_group": "Fremd"}'),
  'P0002', 'row_not_found', 'AC-026: … nor through its own household');
select tests.authenticate_as_anon();
select throws_ok(tests.patch_sql('home', 'packing_bag_items', 'bi_badehose', '{"item_group": "Anon"}'),
  '42501', null, 'AC-026: a signed-out caller cannot patch a group');
select tests.clear_authentication();
select is(tests.group_of('bi_badehose'), repeat('ä', 60), 'AC-026: the group stays as Enrico left it');

select * from finish();
rollback;
