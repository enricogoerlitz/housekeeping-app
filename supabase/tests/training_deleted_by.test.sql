-- Spec 0230, REQ-005: a deleted training says who deleted it, only to her household and only while
-- she is in it. Negative tests: foreign household, signed out, other tables, leaving, account gone.
begin;
\ir _helpers.psql
select plan(14);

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
  ('home', tests.create_household('Home', array[tests.fx('enrico'), tests.fx('nadja'), tests.fx('lea')])),
  ('other', tests.create_household('B', array[tests.fx('ben')]));
insert into fx (key) values ('w1'), ('w2'), ('w3'), ('w4'), ('area');
insert into public.workouts (id, household_id, member_id, sport_key, date, edited_at)
select tests.fx(key), tests.fx('home'), tests.fx('nadja'), 'yoga', current_date, now()
from fx where key in ('w1', 'w2', 'w3', 'w4');
insert into public.areas (id, household_id, name) values (tests.fx('area'), tests.fx('home'), 'F0230');

create function tests.stone(p_key text) returns jsonb language sql stable
as $$
  select t.value from jsonb_array_elements(public.sync_pull(jsonb_build_object('households',
    jsonb_build_object(tests.fx('home')::text, jsonb_build_object('full', true))))
    -> 'households' -> tests.fx('home')::text -> 'tombstones') t
  where t.value ->> 'id' = tests.fx(p_key)::text
$$;
grant execute on all functions in schema tests to anon, authenticated;

select tests.authenticate_as(tests.fx('nadja'));
select public.delete_workout(tests.fx('home'), tests.fx('w1'), now());
delete from public.areas where id = tests.fx('area');
select tests.authenticate_as(tests.fx('lea'));
select public.delete_workout(tests.fx('home'), tests.fx('w2'), now());

select tests.authenticate_as(tests.fx('enrico'));
select is(tests.stone('w1') ->> 'deletedBy', tests.fx('nadja')::text, 'AC-017: a deleted training says who did it');
select is(tests.stone('w2') ->> 'deletedBy', tests.fx('lea')::text, 'AC-017: … each its own');
select is(tests.stone('area') - 'deletedAt', jsonb_build_object('table', 'areas', 'id', tests.fx('area')),
  'only trainings say it');
select throws_ok($$ update public.deleted_records set deleted_by = null $$, '42501', null, 'members cannot rewrite it');

select tests.authenticate_as(tests.fx('ben'));
select is(tests.stone('w1'), null, 'a foreign household gets no tombstone');
select is((select count(*)::int from public.deleted_records where deleted_by is not null), 0, '… nor reads one directly');
select tests.clear_authentication();
set local role anon;
select throws_ok('select 1 from public.deleted_records', '42501', null, 'signed out reads nothing');
reset role;
select is((select deleted_by from public.deleted_records where record_id = tests.fx('area')::text), null,
  'the column stays empty for other tables');

delete from public.workouts where id = tests.fx('w3');
select tests.authenticate_as(tests.fx('enrico'));
select ok(tests.stone('w3') is not null and not tests.stone('w3') ? 'deletedBy',
  'AC-019: a deletion by nobody signed in names nobody');

-- Leaving, and deleting the account (audit F8)
select tests.authenticate_as(tests.fx('lea'));
select public.remove_member(tests.fx('home'), tests.fx('lea'));
select tests.authenticate_as(tests.fx('enrico'));
select ok(not tests.stone('w2') ? 'deletedBy', 'F8: who left the household is not named any more');
select is(tests.stone('w1') ->> 'deletedBy', tests.fx('nadja')::text, 'F8: … the others still are');
select tests.authenticate_as(tests.fx('nadja'));
select lives_ok(format('select public.delete_account(%L)', tests.fx('nadja')), 'Nadja deletes her account');
reset role;
select is((select count(*)::int from public.deleted_records where deleted_by = tests.fx('nadja')), 0,
  'F8: no tombstone holds her id, also not those of her own trainings');
select is((select count(*)::int from public.deleted_records where record_id = tests.fx('w4')::text), 1,
  '… which are there');

select * from finish();
rollback;
