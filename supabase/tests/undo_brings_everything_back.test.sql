-- Spec 0225: "Rückgängig" brings back what the deletion took along: the comments of a visit, the
-- stars and comments of a trip, the comments at a recipe, restaurant or activity with their authors,
-- the end times and the Notizen of its series. Negative tests: another household, signed out, the
-- other person, after an hour, a forged author, a member who left, withdrawn stars.
begin;
\ir _helpers.psql
select plan(37);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
create function tests.apply_sql(p_household text, p_ops jsonb) returns text language sql stable
as $$ select format('select public.apply_changes(%L, %L)', tests.fx(p_household), p_ops) $$;
create function tests.insert_op(p_table text, p_row jsonb) returns jsonb language sql stable
as $$ select jsonb_build_object('kind', 'insert', 'table', p_table, 'row', p_row) $$;
create function tests.delete_op(p_table text, p_key text) returns jsonb language sql stable
as $$ select jsonb_build_object('kind', 'delete', 'table', p_table, 'id', tests.fx(p_key)) $$;

insert into fx (key, id) values
  ('enrico', tests.create_user('enrico@example.com', 'Enrico')),
  ('nadja', tests.create_user('nadja@example.com', 'Nadja')),
  ('ben', tests.create_user('ben@example.com', 'Ben'));
insert into fx (key, id) values
  ('home', tests.create_household('Enrico & Nadja', array[tests.fx('enrico'), tests.fx('nadja')])),
  ('other', tests.create_household('B', array[tests.fx('ben')]));
insert into fx (key) values
  ('slot'), ('recipe'), ('mario'), ('bouldern'), ('visit'), ('trip'),
  ('c_e_recipe'), ('c_n_recipe'), ('c_e_mario'), ('c_n_mario'), ('c_e_bouldern'), ('c_n_bouldern'),
  ('s_recipe'), ('s_mario'), ('s_bouldern'), ('soup');
update public.households set meal_slots = jsonb_build_array(
  jsonb_build_object('id', tests.fx('slot'), 'name', 'Abend', 'sort', 0));

insert into public.recipes (id, household_id, title) values
  (tests.fx('recipe'), tests.fx('home'), 'Pizza'), (tests.fx('soup'), tests.fx('home'), 'Suppe');
insert into public.restaurants (id, household_id, name) values (tests.fx('mario'), tests.fx('home'), 'Mario');
insert into public.activities (id, household_id, name, name_key)
values (tests.fx('bouldern'), tests.fx('home'), 'Bouldern', 'bouldern');
insert into public.meal_plan_entries (id, household_id, date, slot_id, kind, restaurant_id)
values (tests.fx('visit'), tests.fx('home'), current_date - 1, tests.fx('slot'), 'restaurant', tests.fx('mario'));
insert into public.visit_ratings (household_id, entry_id, member_id, stars, comment) values
  (tests.fx('home'), tests.fx('visit'), tests.fx('enrico'), 4, 'Pizza top'),
  (tests.fx('home'), tests.fx('visit'), tests.fx('nadja'), 2.5, E'Zu laut\nund zu voll');

insert into public.trips (id, household_id, from_on, to_on, note)
values (tests.fx('trip'), tests.fx('home'), current_date - 8, current_date - 1, 'Mallorca');
insert into public.trip_members (household_id, trip_id, member_id) values
  (tests.fx('home'), tests.fx('trip'), tests.fx('enrico')), (tests.fx('home'), tests.fx('trip'), tests.fx('nadja'));
insert into public.trip_ratings (household_id, trip_id, member_id, stars, comment) values
  (tests.fx('home'), tests.fx('trip'), tests.fx('enrico'), 5, 'Traumhaft'),
  (tests.fx('home'), tests.fx('trip'), tests.fx('nadja'), 3.5, null);

-- Comments of three days ago, a series each with an end time, a moved Termin and a Notiz.
set local housekeeping.keep_created_at = 'on';
insert into public.item_comments (id, household_id, recipe_id, restaurant_id, activity_id, author_id, text, created_at)
select tests.fx('c_' || m.k || '_' || i.k), tests.fx('home'),
       case when i.k = 'recipe' then tests.fx(i.k) end, case when i.k = 'mario' then tests.fx(i.k) end,
       case when i.k = 'bouldern' then tests.fx(i.k) end, tests.fx(m.who), 'von ' || m.who, now() - interval '3 days'
from (values ('recipe'), ('mario'), ('bouldern')) i (k), (values ('e', 'enrico'), ('n', 'nadja')) m (k, who);
set local housekeeping.keep_created_at = 'off';
insert into public.activity_series
  (id, household_id, recipe_id, restaurant_id, activity_id, rule, starts_on, slot_id, starts_at, ends_at)
select tests.fx('s_' || i.k), tests.fx('home'), case when i.k = 'recipe' then tests.fx(i.k) end,
       case when i.k = 'mario' then tests.fx(i.k) end, case when i.k = 'bouldern' then tests.fx(i.k) end,
       '{"type": "yearly"}', '2027-01-01', tests.fx('slot'), '18:00', '20:00'
from (values ('recipe'), ('mario'), ('bouldern')) i (k);
insert into public.activity_series_exceptions (household_id, series_id, on_date, moved_to, starts_at, ends_at)
select tests.fx('home'), tests.fx(s.k), '2028-01-01', '2028-01-02', '19:00', '21:30'
from (values ('s_recipe'), ('s_mario'), ('s_bouldern')) s (k);
insert into public.activity_series_notes (household_id, series_id, on_date, notes)
select tests.fx('home'), tests.fx(s.k), '2027-01-01', 'Tisch am Fenster'
from (values ('s_recipe'), ('s_mario'), ('s_bouldern')) s (k);

create function tests.at_visit() returns text language sql stable security definer
as $$ select string_agg(p.name || ' ' || r.stars || ' ' || coalesce(r.comment, '-'), ' | ' order by p.name)
      from public.visit_ratings r join public.profiles p on p.id = r.member_id where r.entry_id = tests.fx('visit') $$;
create function tests.at_trip() returns text language sql stable security definer
as $$ select string_agg(p.name || ' ' || r.stars || ' ' || coalesce(r.comment, '-'), ' | ' order by p.name)
      from public.trip_ratings r join public.profiles p on p.id = r.member_id where r.trip_id = tests.fx('trip') $$;
create function tests.at_item(p_key text) returns text language sql stable security definer
as $$ select string_agg(coalesce(p.name, '?') || ': ' || c.text || ' ' || (now()::date - c.created_at::date), ' | ' order by c.text)
      from public.item_comments c left join public.profiles p on p.id = c.author_id
      where tests.fx(p_key) in (c.recipe_id, c.restaurant_id, c.activity_id) $$;
create function tests.at_series(p_key text) returns text language sql stable security definer
as $$ select s.starts_at || '-' || coalesce(s.ends_at::text, '?') || ' / ' || x.starts_at || '-' || coalesce(x.ends_at::text, '?')
             || ' / ' || coalesce(n.notes, '?')
      from public.activity_series s
      left join public.activity_series_exceptions x on x.series_id = s.id
      left join public.activity_series_notes n on n.series_id = s.id
      where s.id = tests.fx(p_key) $$;
create function tests.visit_ops() returns jsonb language sql stable
as $$ select jsonb_build_array(tests.insert_op('meal_plan_entries', jsonb_build_object('id', tests.fx('visit'),
  'date', current_date - 1, 'slot_id', tests.fx('slot'), 'kind', 'restaurant', 'restaurant_id', tests.fx('mario')))) $$;
create function tests.trip_ops(p_member text) returns jsonb language sql stable
as $$ select jsonb_build_array(
  tests.insert_op('trips', jsonb_build_object('id', tests.fx('trip'), 'from_on', current_date - 8, 'to_on', current_date - 1)),
  tests.insert_op('trip_members', jsonb_build_object('id', gen_random_uuid(), 'trip_id', tests.fx('trip'),
                                                     'member_id', tests.fx(p_member)))) $$;
grant execute on all functions in schema tests to anon, authenticated;

-- ===================== REQ-001: the comments of a visit =====================
select tests.authenticate_as(tests.fx('enrico'));
select public.apply_changes(tests.fx('home'), jsonb_build_array(tests.delete_op('meal_plan_entries', 'visit')));
select is(tests.at_visit(), null, 'AC-001: the ratings of the visit go with the entry');
select lives_ok(tests.apply_sql('home', tests.visit_ops()), 'AC-001: "Rückgängig" inserts the entry again');
select is(tests.at_visit(), E'Enrico 4.0 Pizza top | Nadja 2.5 Zu laut\nund zu voll',
  'AC-001: stars and comments of both are back, each at its person');

select public.apply_changes(tests.fx('home'), jsonb_build_array(tests.delete_op('meal_plan_entries', 'visit')));
select tests.authenticate_as(tests.fx('nadja'));
select public.apply_changes(tests.fx('home'), tests.visit_ops());
select is(tests.at_visit(), null, 'AC-002: the other person brings nothing back');
select public.apply_changes(tests.fx('home'), jsonb_build_array(tests.delete_op('meal_plan_entries', 'visit')));
select tests.clear_authentication();
update private.deletions set deleted_at = now() - interval '61 minutes' where target_id = tests.fx('visit');
select tests.authenticate_as(tests.fx('enrico'));
select public.apply_changes(tests.fx('home'), tests.visit_ops());
select is(tests.at_visit(), null, 'AC-002: after an hour nothing comes back');
select tests.clear_authentication();

-- A snapshot written before this migration has no comments; it still restores.
delete from public.meal_plan_entries where id = tests.fx('visit');
insert into private.deletions (household_id, kind, target_id, deleted_by, snapshot)
values (tests.fx('home'), 'visit', tests.fx('visit'), tests.fx('enrico'), jsonb_build_object('entry_kind', 'restaurant',
  'target', tests.fx('mario'), 'ratings', jsonb_build_array(jsonb_build_object('member_id', tests.fx('enrico'), 'stars', 4, 'taken_over', false))))
on conflict (household_id, kind, target_id) do update
  set deleted_by = excluded.deleted_by, deleted_at = excluded.deleted_at, snapshot = excluded.snapshot;
select tests.authenticate_as(tests.fx('enrico'));
select public.apply_changes(tests.fx('home'), tests.visit_ops());
select is(tests.at_visit(), 'Enrico 4.0 -', 'Risiken: a snapshot from before the migration still restores');

-- ===================== REQ-002: the stars and comments of a trip =====================
select tests.authenticate_as(tests.fx('nadja'));
select public.apply_changes(tests.fx('home'), jsonb_build_array(tests.delete_op('trips', 'trip')));
select is(tests.at_trip(), null, 'AC-004: the ratings go with the trip');
select throws_ok('select * from private.deletions', '42501', null, 'Risiken: no member reads the snapshots');
select throws_ok(tests.apply_sql('home', tests.trip_ops('nadja') || jsonb_build_array(
    tests.insert_op('trip_ratings', jsonb_build_object('trip_id', tests.fx('trip'), 'member_id', tests.fx('enrico'), 'stars', 1)))),
  '22023', 'invalid_change', 'AC-006: a rating is never sent along with the trip');
select throws_ok(format('insert into public.trip_ratings (household_id, trip_id, member_id, stars, comment) values (%L, %L, %L, 1, %L)',
    tests.fx('home'), tests.fx('trip'), tests.fx('enrico'), 'Schlimm'),
  '42501', null, 'AC-006: nor written directly in another name');
select lives_ok(tests.apply_sql('home', tests.trip_ops('nadja')), 'AC-004: "Rückgängig" inserts the trip again');
select is(tests.at_trip(), 'Enrico 5.0 Traumhaft | Nadja 3.5 -', 'AC-004: both ratings are back, each at its person');
select is((select count(*)::int from public.trip_ratings where updated_at = now()), 2,
  'AC-004: … as changes the other devices pull');

-- The other person, another household and a signed-out caller.
select public.apply_changes(tests.fx('home'), jsonb_build_array(tests.delete_op('trips', 'trip')));
select tests.authenticate_as(tests.fx('ben'));
select throws_ok(tests.apply_sql('home', tests.trip_ops('ben')), '42501', 'not_member',
  'AC-005: another household cannot insert it here');
select lives_ok(tests.apply_sql('other', tests.trip_ops('ben')), 'AC-005: with the same id in his own household …');
select is(tests.at_trip(), null, 'AC-005: … he gets no rating');
select public.apply_changes(tests.fx('other'), jsonb_build_array(tests.delete_op('trips', 'trip')));
select tests.authenticate_as_anon();
select throws_ok(tests.apply_sql('home', tests.trip_ops('nadja')), '42501', null, 'AC-005: signed out');
select tests.authenticate_as(tests.fx('enrico'));
select public.apply_changes(tests.fx('home'), tests.trip_ops('enrico'));
select is(tests.at_trip(), null, 'AC-005: the other person of the household brings nothing back');

-- Withdrawn stars: Nadja deletes the trip that now has no rating; the old snapshot is gone.
select tests.authenticate_as(tests.fx('nadja'));
select public.apply_changes(tests.fx('home'), jsonb_build_array(tests.delete_op('trips', 'trip')));
select public.apply_changes(tests.fx('home'), tests.trip_ops('nadja'));
select is(tests.at_trip(), null, 'Risiken: an old snapshot does not bring back what the trip no longer had');

select public.set_trip_rating(tests.fx('trip'), 4, 'Schön');
select public.apply_changes(tests.fx('home'), jsonb_build_array(tests.delete_op('trips', 'trip')));
select tests.clear_authentication();
update private.deletions set deleted_at = now() - interval '61 minutes' where kind = 'trip';
select tests.authenticate_as(tests.fx('nadja'));
select public.apply_changes(tests.fx('home'), tests.trip_ops('nadja'));
select is(tests.at_trip(), null, 'AC-005: after an hour nothing comes back');

-- ===================== REQ-003: recipe, restaurant, activity =====================
select tests.authenticate_as(tests.fx('enrico'));
select public.delete_recipe(tests.fx('recipe'), current_date);
select public.delete_restaurant(tests.fx('mario'), current_date);
select public.delete_activity(tests.fx('bouldern'), current_date);
select is((select count(*)::int from public.item_comments), 0, 'AC-007: the comments go with their object');
-- Enrico writes his own comment with the id of Nadja's.
select lives_ok(tests.apply_sql('home', jsonb_build_array(tests.insert_op('item_comments', jsonb_build_object(
    'id', tests.fx('c_n_bouldern'), 'recipe_id', tests.fx('soup'), 'text', 'erfunden')))),
  'AC-008: Enrico takes the id of Nadja''s comment');
select tests.authenticate_as(tests.fx('nadja'));
select throws_ok(format('select public.restore_recipe(%L)', tests.fx('recipe')), 'P0002', 'recipe_not_restorable',
  'AC-007: only the person who deleted restores');
select tests.authenticate_as(tests.fx('enrico'));
select public.restore_recipe(tests.fx('recipe'));
select public.restore_restaurant(tests.fx('mario'));
select public.restore_activity(tests.fx('bouldern'));
select is(tests.at_item('recipe'), 'Enrico: von enrico 3 | Nadja: von nadja 3',
  'AC-007 restore_recipe: both comments with author and day');
select is(tests.at_item('mario'), 'Enrico: von enrico 3 | Nadja: von nadja 3',
  'AC-007 restore_restaurant: both comments with author and day');
select is(tests.at_item('bouldern'), 'Enrico: von enrico 3', 'AC-008 restore_activity: the taken id is left alone');
select is(tests.at_item('soup'), 'Enrico: erfunden 0', 'AC-008: his text never carries Nadja''s name');
select is(tests.at_series('s_recipe'), '18:00:00-20:00:00 / 19:00:00-21:30:00 / Tisch am Fenster',
  'AC-010 restore_recipe: end times and Notiz of the series');
select is(tests.at_series('s_mario'), '18:00:00-20:00:00 / 19:00:00-21:30:00 / Tisch am Fenster',
  'AC-010 restore_restaurant: end times and Notiz of the series');
select is(tests.at_series('s_bouldern'), '18:00:00-20:00:00 / 19:00:00-21:30:00 / Tisch am Fenster',
  'AC-010 restore_activity: end times and Notiz of the series');
select isnt(current_setting('housekeeping.keep_created_at', true), 'on', 'REQ-003: the setting is off again');
select throws_ok(format('select private.restore_item_extras(%L, %L)', tests.fx('home'), jsonb_build_object('comments',
    jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'recipe_id', tests.fx('soup'),
      'author_id', tests.fx('nadja'), 'text', 'erfunden')))),
  '42501', null, 'AC-006: nobody hands in a snapshot of her own');

-- ===================== AC-009: a member who left; the household itself goes =====================
select public.set_trip_rating(tests.fx('trip'), null, null);
select tests.clear_authentication();
insert into public.trip_ratings (household_id, trip_id, member_id, stars) values
  (tests.fx('home'), tests.fx('trip'), tests.fx('enrico'), 5), (tests.fx('home'), tests.fx('trip'), tests.fx('nadja'), 2);
select tests.authenticate_as(tests.fx('enrico'));
select public.delete_recipe(tests.fx('recipe'), current_date);
select public.apply_changes(tests.fx('home'), jsonb_build_array(tests.delete_op('trips', 'trip')));
select tests.clear_authentication();
delete from public.household_members where household_id = tests.fx('home') and profile_id = tests.fx('nadja');
select tests.authenticate_as(tests.fx('enrico'));
select public.restore_recipe(tests.fx('recipe'));
select public.apply_changes(tests.fx('home'), tests.trip_ops('enrico'));
select is(tests.at_item('recipe'), 'Enrico: von enrico 3 | ?: von nadja 3', 'AC-009: her comment comes back without a name');
select is(tests.at_trip(), 'Enrico 5.0 -', 'AC-009: her stars do not come back');

-- Someone whose trip goes because she leaves keeps no snapshot: she could not undo it any more.
select tests.clear_authentication();
insert into public.household_members (household_id, profile_id) values (tests.fx('home'), tests.fx('nadja'));
delete from public.trip_members where trip_id = tests.fx('trip');
insert into public.trip_members (household_id, trip_id, member_id) values (tests.fx('home'), tests.fx('trip'), tests.fx('nadja'));
set constraints all immediate;
set constraints all deferred;
select tests.authenticate_as(tests.fx('nadja'));
select private.remove_member(tests.fx('home'), tests.fx('nadja'));
set constraints all immediate;
set constraints all deferred;
select tests.clear_authentication();
select is((select count(*)::int from public.trips where id = tests.fx('trip'))
          + (select count(*)::int from private.deletions where kind = 'trip'), 0,
  'Risiken: the trip of a member who leaves goes without a snapshot');

insert into public.trips (id, household_id, from_on, to_on) values (tests.fx('trip'), tests.fx('home'), current_date - 8, current_date - 1);
insert into public.trip_members (household_id, trip_id, member_id) values (tests.fx('home'), tests.fx('trip'), tests.fx('enrico'));
insert into public.trip_ratings (household_id, trip_id, member_id, stars) values (tests.fx('home'), tests.fx('trip'), tests.fx('enrico'), 5);
select set_config('request.jwt.claims', jsonb_build_object('sub', tests.fx('enrico'), 'role', 'authenticated')::text, true);
select lives_ok(format('delete from public.households where id = %L', tests.fx('home')),
  'Risiken: the household goes with a rated trip');
select is((select count(*)::int from private.deletions where household_id = tests.fx('home')), 0,
  'Risiken: … and leaves no snapshot');

select * from finish();
rollback;
