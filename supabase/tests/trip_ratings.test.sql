-- Spec 0099: trip_ratings, read by members, written only through set_trip_rating: stars and an
-- optional comment of the caller, on a trip she was on, that is no draft and has ended. Negative
-- tests: not on the trip, not ended, draft, invalid stars, foreign household, signed out, direct writes.
begin;
\ir _helpers.psql
select plan(19);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
grant execute on function tests.fx(text) to anon, authenticated;
create function tests.rate_sql(p_trip text, p_stars numeric, p_comment text) returns text language sql stable
as $$ select format('select public.set_trip_rating(%L, %L, %L)', tests.fx(p_trip), p_stars, p_comment) $$;
grant execute on function tests.rate_sql(text, numeric, text) to anon, authenticated;

insert into fx (key, id) values
  ('enrico', tests.create_user('enrico@example.com', 'Enrico')),
  ('nadja', tests.create_user('nadja@example.com', 'Nadja')),
  ('ben', tests.create_user('ben@example.com', 'Ben'));
insert into fx (key, id) values
  ('home', tests.create_household('Enrico & Nadja', array[tests.fx('enrico'), tests.fx('nadja')])),
  ('other', tests.create_household('B', array[tests.fx('ben')]));
insert into fx (key) values ('mallorca'), ('future'), ('draft');

insert into public.trips (id, household_id, from_on, to_on, note, draft) values
  (tests.fx('mallorca'), tests.fx('home'), current_date - 8, current_date - 1, 'Mallorca', false),
  (tests.fx('future'), tests.fx('home'), current_date + 1, current_date + 5, 'Rom', false),
  (tests.fx('draft'), tests.fx('home'), current_date - 5, current_date - 2, 'Vielleicht', true);
insert into public.trip_members (household_id, trip_id, member_id) values
  (tests.fx('home'), tests.fx('mallorca'), tests.fx('enrico')),
  (tests.fx('home'), tests.fx('future'), tests.fx('enrico')),
  (tests.fx('home'), tests.fx('draft'), tests.fx('enrico'));

select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.rate_sql('mallorca', 5, 'Traumhaft'), 'AC-001: Enrico rates "Mallorca" ★ 5 with a comment');
select is((select stars from public.trip_ratings where trip_id = tests.fx('mallorca')), 5.0, 'AC-001: … the stars');
select is((select comment from public.trip_ratings where trip_id = tests.fx('mallorca')), 'Traumhaft', 'AC-001: … the comment');
select lives_ok(tests.rate_sql('mallorca', 4.5, null), 'REQ-001: another rating without comment …');
select is((select comment from public.trip_ratings where trip_id = tests.fx('mallorca')), null, 'REQ-001: … clears the comment');
select throws_ok(tests.rate_sql('mallorca', 4.3, null), '22023', 'invalid_stars', 'REQ-001: only half stars');
select throws_ok(tests.rate_sql('mallorca', 4, repeat('a', 1001)), '23514', null, 'REQ-001: at most 1000 characters');
select throws_ok(tests.rate_sql('future', 4, null), '22023', 'trip_not_ratable', 'AC-002: not before the trip has ended');
select throws_ok(tests.rate_sql('draft', 4, null), '22023', 'trip_not_ratable', 'AC-004: a draft cannot be rated');
select throws_ok('insert into public.trip_ratings (household_id, trip_id, member_id, stars) values ('
  || quote_literal(tests.fx('home')) || ', ' || quote_literal(tests.fx('mallorca')) || ', '
  || quote_literal(tests.fx('enrico')) || ', 3)', '42501', null, 'REQ-001: no direct insert');

select tests.authenticate_as(tests.fx('nadja'));
select is((select count(*)::int from public.trip_ratings where trip_id = tests.fx('mallorca')), 1,
  'AC-001: Nadja reads Enrico''s rating');
select throws_ok(tests.rate_sql('mallorca', 4, null), '42501', 'not_there', 'AC-003: Nadja was not on the trip');
select throws_ok(format('update public.trip_ratings set stars = 1 where trip_id = %L', tests.fx('mallorca')),
  '42501', null, 'REQ-001: no direct update');

select tests.authenticate_as(tests.fx('ben'));
select throws_ok(tests.rate_sql('mallorca', 4, null), 'P0002', 'trip_not_found', 'AC-005: another household');
select is((select count(*)::int from public.trip_ratings), 0, 'AC-005: another household reads nothing');

select tests.authenticate_as_anon();
select throws_ok(tests.rate_sql('mallorca', 4, null), '42501', null, 'AC-005: signed out');

select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.rate_sql('mallorca', null, null), 'REQ-001: taking the stars back …');
select is((select count(*)::int from public.trip_ratings), 0, 'REQ-001: … removes the rating with its comment');
select tests.clear_authentication();
select is((select count(*)::int from public.deleted_records where table_name = 'trip_ratings'), 1,
  'REQ-001: … and leaves a tombstone for the other devices');

select * from finish();
rollback;
