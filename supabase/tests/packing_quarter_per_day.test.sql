-- "je Tag" in quarter steps (spec 0153): per_day_quantity and the quantity of a "je Tag"
-- Packstück of a Reisetasche take multiples of 0.25 from 0.25 to 99, the quantity of a packing
-- list is per day × days rounded up (AC-006 to AC-009), also when an old app sends the unrounded
-- product (AC-010); invalid values are refused (AC-015 to AC-017); another household and a
-- signed-out caller change nothing (AC-018); existing whole values keep working (AC-019).
begin;
\ir _helpers.psql
select plan(30);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
create function tests.quantity(p_key text) returns numeric language sql stable
as $$ select quantity from public.packing_items where id = tests.fx(p_key) $$;
grant execute on all functions in schema tests to anon, authenticated;

insert into fx (key, id) values
  ('enrico', tests.create_user('enrico@example.com', 'Enrico')),
  ('ben', tests.create_user('ben@example.com', 'Ben'));
insert into fx (key, id) values
  ('home', tests.create_household('Enrico & Nadja', array[tests.fx('enrico')])),
  ('home_b', tests.create_household('WG Köln', array[tests.fx('ben')]));
insert into fx (key) values
  ('five'), ('four'), ('strand'), ('bi_pullover'), ('bi_badehose'), ('lb_five'), ('lb_four'), ('pullover'),
  ('socken'), ('tshirt'), ('kurz'), ('alt'), ('neu'), ('adopted');

-- ===================== Fixtures (as postgres) =====================
-- "Pack0153 Rom" 5 days (4.–8.12.), "Pack0153 Paris" 4 days (4.–7.12.), Reisetasche "Strand".
insert into public.trips (id, household_id, from_on, to_on, note) values
  (tests.fx('five'), tests.fx('home'), '2026-12-04', '2026-12-08', 'Pack0153 Rom'),
  (tests.fx('four'), tests.fx('home'), '2026-12-04', '2026-12-07', 'Pack0153 Paris');
insert into public.packing_bags (id, household_id, name) values (tests.fx('strand'), tests.fx('home'), 'Strand');
insert into public.packing_list_bags (id, household_id, trip_id, bag_id, name, sort) values
  (tests.fx('lb_five'), tests.fx('home'), tests.fx('five'), tests.fx('strand'), 'Strand', 0),
  (tests.fx('lb_four'), tests.fx('home'), tests.fx('four'), null, 'Technik', 0);

select col_type_is('public', 'packing_items', 'per_day_quantity', 'numeric(5,2)',
  'Spec 0153: packing_items.per_day_quantity takes quarters');
select col_type_is('public', 'packing_items', 'quantity', 'numeric(6,0)',
  'Spec 0153: packing_items.quantity stays whole but takes an unrounded product (decision 6)');
select col_type_is('public', 'packing_bag_items', 'quantity', 'numeric(5,2)',
  'Spec 0153: packing_bag_items.quantity takes quarters');

-- ===================== REQ-002: rounded up =====================
select tests.authenticate_as(tests.fx('enrico'));
insert into public.packing_items (id, household_id, list_bag_id, name, quantity, per_day_quantity, sort) values
  (tests.fx('pullover'), tests.fx('home'), tests.fx('lb_five'), 'Pullover', 1, 0.5, 0),
  (tests.fx('socken'), tests.fx('home'), tests.fx('lb_five'), 'Socken', 1, 0.25, 1),
  (tests.fx('tshirt'), tests.fx('home'), tests.fx('lb_five'), 'T-Shirts', 1, 1.75, 2),
  (tests.fx('kurz'), tests.fx('home'), tests.fx('lb_four'), 'Pullover', 1, 0.5, 0),
  (tests.fx('alt'), tests.fx('home'), tests.fx('lb_four'), 'Unterhosen', 1, 1, 1);
select is(tests.quantity('pullover'), 3::numeric, 'AC-006 packing_items: 0,5 je Tag for 5 days is 3');
select is(tests.quantity('socken'), 2::numeric, 'AC-007 packing_items: 0,25 je Tag for 5 days is 2 (1,25 rounded up)');
select is(tests.quantity('tshirt'), 9::numeric, 'AC-006 packing_items: 1,75 je Tag for 5 days is 9 (8,75 rounded up)');
select is(tests.quantity('kurz'), 2::numeric, 'AC-008 packing_items: 0,5 je Tag for 4 days is exactly 2');
select is(tests.quantity('alt'), 4::numeric, 'AC-019 packing_items: a whole 1 je Tag still counts 4 for 4 days');

select lives_ok(
  format('update public.packing_items set per_day_quantity = 0.75 where id = %L', tests.fx('pullover')),
  'AC-006 packing_items: a member sets 0,75 je Tag');
select is(tests.quantity('pullover'), 4::numeric, 'AC-006 packing_items: … 3,75 rounded up is 4');
update public.packing_items set per_day_quantity = 0.5 where id = tests.fx('pullover');

update public.trips set to_on = '2026-12-10' where id = tests.fx('five');
select is(tests.quantity('pullover'), 4::numeric, 'AC-009 recalc_packing_quantities: 7 days of 0,5 je Tag are 4');
select is(tests.quantity('socken'), 2::numeric, 'AC-009 recalc_packing_quantities: 7 days of 0,25 je Tag are 2');

-- ===================== AC-010: the old app sends per day × days unrounded =====================
select is(
  (public.apply_changes(tests.fx('home'), jsonb_build_array(jsonb_build_object(
     'kind', 'insert', 'table', 'packing_items', 'row', jsonb_build_object(
       'id', tests.fx('neu'), 'household_id', tests.fx('home'), 'list_bag_id', tests.fx('lb_four'),
       'name', 'Pullover alt', 'quantity', 2.5, 'per_day_quantity', 0.5, 'sort', 2)))) ->> 'applied')::int, 1,
  'AC-010 apply_changes: an insert with quantity 2,5 and 0,5 je Tag is accepted');
select is(tests.quantity('neu'), 2::numeric, 'AC-010 apply_changes: … and the server counts 2 for 4 days');
select is(
  (public.apply_changes(tests.fx('home'), jsonb_build_array(jsonb_build_object(
     'kind', 'patch', 'table', 'packing_items', 'id', tests.fx('alt'),
     'changes', jsonb_build_object('quantity', 1.25, 'per_day_quantity', 0.25)))) ->> 'applied')::int, 1,
  'AC-010 apply_changes: a patch with quantity 1,25 and 0,25 je Tag is accepted');
select is(tests.quantity('alt'), 1::numeric, 'AC-010 apply_changes: … and the server counts 1 for 4 days');
select is(
  (public.apply_changes(tests.fx('home'), jsonb_build_array(jsonb_build_object('kind', 'adopt_bag_changes', 'change',
     jsonb_build_object('list_bag_id', tests.fx('lb_five'), 'insert', jsonb_build_array(jsonb_build_object(
       'id', tests.fx('adopted'), 'name', 'Strickjacke', 'quantity', 3.5, 'per_day_quantity', 0.5, 'sort', 9))))))
   -> 'results' -> 0 ->> 'inserted')::int, 1,
  'AC-010 adopt_bag_changes: an insert with quantity 3,5 and 0,5 je Tag is accepted');
select is(tests.quantity('adopted'), 4::numeric, 'AC-010 adopt_bag_changes: … and the server counts 4 for 7 days');

-- ===================== REQ-004: the database checks =====================
select throws_ok(
  format('update public.packing_items set per_day_quantity = 0.3 where id = %L', tests.fx('pullover')),
  '23514', null, 'AC-015 packing_items: 0,3 je Tag is refused');
select throws_ok(
  format('update public.packing_items set per_day_quantity = 0 where id = %L', tests.fx('pullover')),
  '23514', null, 'AC-015 packing_items: 0 je Tag is refused');
select throws_ok(
  format('update public.packing_items set per_day_quantity = 99.25 where id = %L', tests.fx('pullover')),
  '23514', null, 'AC-015 packing_items: 99,25 je Tag is refused');
select throws_ok(
  format($$ update public.packing_items set per_day_quantity = 'NaN' where id = %L $$, tests.fx('pullover')),
  '23514', null, 'Security check 0153 packing_items: NaN je Tag is refused');
select throws_ok(
  format($$ update public.packing_items set quantity = 'NaN', per_day_quantity = null where id = %L $$, tests.fx('pullover')),
  '23514', null, 'Security check 0153 packing_items: a NaN quantity is refused');
select throws_ok(
  format($$ insert into public.packing_bag_items (id, household_id, bag_id, name, quantity, per_day, sort)
            values (%L, %L, %L, 'Badehose', 1.5, false, 0) $$, tests.fx('bi_badehose'), tests.fx('home'), tests.fx('strand')),
  '23514', null, 'AC-016 packing_bag_items: a fixed 1,5× is refused');
select lives_ok(
  format($$ insert into public.packing_bag_items (id, household_id, bag_id, name, quantity, per_day, sort)
            values (%L, %L, %L, 'Pullover', 0.75, true, 1) $$, tests.fx('bi_pullover'), tests.fx('home'), tests.fx('strand')),
  'AC-017 packing_bag_items: 0,75 je Tag is saved');
select throws_ok(
  format('update public.packing_bag_items set per_day = false where id = %L', tests.fx('bi_pullover')),
  '23514', null, 'AC-016 packing_bag_items: switching "je Tag" off with 0,75 is refused');
select throws_ok(
  format('update public.packing_bag_items set quantity = 0.1 where id = %L', tests.fx('bi_pullover')),
  '23514', null, 'AC-015 packing_bag_items: 0,1 je Tag is refused');

-- ===================== AC-018: another household, signed out =====================
select tests.authenticate_as(tests.fx('ben'));
select is(tests.affected(format('update public.packing_items set per_day_quantity = 0.25 where id = %L', tests.fx('pullover'))), 0,
  'AC-018 packing_items: a member of another household changes nothing');
select tests.authenticate_as_anon();
select throws_ok(format('update public.packing_items set per_day_quantity = 0.25 where id = %L', tests.fx('pullover')),
  '42501', null, 'AC-018 packing_items: signed out changes nothing');
select tests.clear_authentication();
select is((select per_day_quantity from public.packing_items where id = tests.fx('pullover')), 0.5::numeric,
  'AC-018: "Pullover" keeps 0,5 je Tag');

select * from finish();
rollback;
