-- Spec 0222 "Konto löschen": public.delete_account() removes the caller, her own rows and her
-- memberships in one transaction; what the household shares stays without her. Negative paths:
-- signed out, a parameter, someone else's data, the last member, a chat still in Foundry, a
-- failure in the middle, the second call and a token that outlives the account.
begin;
\ir _helpers.psql
select plan(45);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
grant execute on function tests.fx(text) to anon, authenticated;

-- Every column that references a membership or a profile, and in how many rows it names p_id.
create function tests.person_columns(p_id uuid) returns table (col text, n int)
language plpgsql as $$
declare
  r record;
begin
  for r in
    select c.conrelid::regclass::text as rel, a.attname::text as name
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey) and a.attname <> 'household_id'
    where c.contype = 'f'
      and c.confrelid in ('public.household_members'::regclass, 'public.profiles'::regclass)
  loop
    col := r.rel || '.' || r.name;
    execute format('select count(*)::int from %s where %I = $1', r.rel, r.name) into n using p_id;
    return next;
  end loop;
end
$$;

-- Tables of public and private with p_text anywhere in a row, whatever the column is called.
create function tests.tables_naming(p_text text) returns setof text
language plpgsql as $$
declare
  r record;
  v_found boolean;
begin
  for r in
    select format('%I.%I', schemaname, tablename) as rel from pg_tables
    where schemaname in ('public', 'private') order by 1
  loop
    execute format('select exists (select 1 from %s t where to_jsonb(t)::text like %L)', r.rel, '%' || p_text || '%')
    into v_found;
    if v_found then return next r.rel; end if;
  end loop;
end
$$;

-- All rows of a household but the memberships, with their content and without updated_at.
create function tests.household_rows(p_household_id uuid) returns table (rel text, content jsonb)
language plpgsql as $$
declare
  r record;
begin
  for r in
    select c.table_schema || '.' || c.table_name as name
    from information_schema.columns c
    join information_schema.tables t using (table_schema, table_name)
    where c.column_name = 'household_id' and c.table_schema in ('public', 'private') and t.table_type = 'BASE TABLE'
      and c.table_name not in ('deleted_records', 'search_embeddings')
  loop
    return query execute format(
      'select %L::text, to_jsonb(t) - ''updated_at'' from %s t where household_id = $1', r.name, r.name)
      using p_household_id;
  end loop;
end
$$;

insert into fx (key, id) values
  ('enrico', tests.create_user('f0222-enrico@example.com', 'Enrico')),
  ('nadja', tests.create_user('f0222-nadja@example.com', 'Nadja')),
  ('tom', tests.create_user('f0222-tom@example.com', 'Tom')),
  ('ben', tests.create_user('f0222-ben@example.com', 'Ben'));
insert into fx (key, id) values
  -- Nadja joined "home" second; she owns "trio"; "wg" is only hers.
  ('home', tests.create_household('Enrico & Nadja', array[tests.fx('enrico'), tests.fx('nadja')])),
  ('trio', tests.create_household('Trio', array[tests.fx('nadja'), tests.fx('tom'), tests.fx('enrico')])),
  ('wg', tests.create_household('WG Köln', array[tests.fx('nadja')])),
  ('ben_home', tests.create_household('Ben', array[tests.fx('ben')]));
insert into fx (key) values
  ('slot'), ('recipe'), ('restaurant'), ('activity'), ('chore'), ('article'), ('trip'), ('own_trip'), ('entry'),
  ('bag'), ('list_bag'), ('feedback'), ('feedback_enrico'), ('prompt'), ('comment'), ('workout'),
  ('workout_enrico'), ('goal'), ('goal_enrico'), ('goal_shared'), ('chat'), ('chat_enrico'), ('chat_wg'),
  ('inv_lisa'), ('inv_nadja');

-- ---------- One row for every way a table names a person ----------
update public.households set meal_slots =
  jsonb_build_array(jsonb_build_object('id', tests.fx('slot'), 'name', 'Abend', 'sort', 0))
where id = tests.fx('home');
insert into public.recipes (id, household_id, title, servings, course) values
  (tests.fx('recipe'), tests.fx('home'), 'Lasagne', 2, 'main');
insert into public.restaurants (id, household_id, name) values (tests.fx('restaurant'), tests.fx('home'), 'Roma');
insert into public.activities (id, household_id, name, name_key, kind_id, created_by)
select tests.fx('activity'), tests.fx('home'), 'Zoo', 'zoo', k.id, tests.fx('nadja')
from public.activity_kinds k where k.household_id = tests.fx('home') limit 1;
insert into public.articles (id, household_id, name, name_key) values
  (tests.fx('article'), tests.fx('home'), 'Äpfel', 'apfel');
insert into public.shopping_items (household_id, article_id, checked, checked_at, checked_by) values
  (tests.fx('home'), tests.fx('article'), true, now(), tests.fx('nadja'));
insert into public.shopping_runs (household_id, started_by) values (tests.fx('home'), tests.fx('nadja'));
insert into public.chores (id, household_id, title, recurrence, assignment, next_due_on, next_assignee_id,
                           postponed_from, postponed_by, postponed_at) values
  (tests.fx('chore'), tests.fx('home'), 'Bad', '{"type": "flexible", "everyDays": 7}', '{"type": "anyone"}',
   current_date, tests.fx('nadja'), current_date - 1, tests.fx('nadja'), now());
insert into public.chore_events (household_id, chore_id, title, kind, done_on, done_by, prev_recorded,
                                 prev_next_assignee_id, prev_postponed_by) values
  (tests.fx('home'), tests.fx('chore'), 'Bad', 'done', current_date - 7, tests.fx('nadja'), true,
   tests.fx('nadja'), tests.fx('nadja'));
insert into public.meal_plan_entries (id, household_id, date, slot_id, kind, restaurant_id, cook_id, updated_by) values
  (tests.fx('entry'), tests.fx('home'), current_date - 1, tests.fx('slot'), 'restaurant', tests.fx('restaurant'),
   null, tests.fx('nadja'));
insert into public.meal_plan_entries (household_id, date, slot_id, kind, recipe_id, cook_id) values
  (tests.fx('home'), current_date, tests.fx('slot'), 'recipe', tests.fx('recipe'), tests.fx('nadja'));
update public.meal_plan_entries set updated_by = tests.fx('nadja') where household_id = tests.fx('home');
insert into public.trips (id, household_id, from_on, to_on) values
  (tests.fx('trip'), tests.fx('home'), current_date - 9, current_date - 8),
  (tests.fx('own_trip'), tests.fx('home'), current_date + 8, current_date + 9);
insert into public.trip_members (household_id, trip_id, member_id) values
  (tests.fx('home'), tests.fx('trip'), tests.fx('nadja')),
  (tests.fx('home'), tests.fx('trip'), tests.fx('enrico')),
  (tests.fx('home'), tests.fx('own_trip'), tests.fx('nadja'));
insert into public.packing_bags (id, household_id, name, member_id) values
  (tests.fx('bag'), tests.fx('home'), 'Kulturbeutel', tests.fx('nadja'));
insert into public.packing_list_bags (id, household_id, trip_id, bag_id, name, member_id, sort) values
  (tests.fx('list_bag'), tests.fx('home'), tests.fx('trip'), tests.fx('bag'), 'Kulturbeutel', tests.fx('nadja'), 0);
insert into public.packing_items (household_id, list_bag_id, name, packed, packed_at, packed_by, pack_seq) values
  (tests.fx('home'), tests.fx('list_bag'), 'Zahnbürste', true, now(), tests.fx('nadja'), 1);
insert into public.recipe_favorites (household_id, recipe_id, member_id)
select tests.fx('home'), tests.fx('recipe'), tests.fx(m) from unnest(array['nadja', 'enrico']) m;
insert into public.recipe_ratings (household_id, recipe_id, member_id, stars)
select tests.fx('home'), tests.fx('recipe'), tests.fx(m), 4 from unnest(array['nadja', 'enrico']) m;
insert into public.restaurant_favorites (household_id, restaurant_id, member_id) values
  (tests.fx('home'), tests.fx('restaurant'), tests.fx('nadja'));
insert into public.restaurant_ratings (household_id, restaurant_id, member_id, stars) values
  (tests.fx('home'), tests.fx('restaurant'), tests.fx('nadja'), 3);
insert into public.activity_favorites (household_id, activity_id, member_id) values
  (tests.fx('home'), tests.fx('activity'), tests.fx('nadja'));
insert into public.activity_ratings (household_id, activity_id, member_id, stars) values
  (tests.fx('home'), tests.fx('activity'), tests.fx('nadja'), 3);
insert into public.visit_ratings (household_id, entry_id, member_id, stars) values
  (tests.fx('home'), tests.fx('entry'), tests.fx('nadja'), 4), (tests.fx('home'), tests.fx('entry'), tests.fx('enrico'), 5);
insert into public.trip_ratings (household_id, trip_id, member_id, stars) values
  (tests.fx('home'), tests.fx('trip'), tests.fx('nadja'), 4);
-- Author columns are set by a trigger from auth.uid().
select tests.authenticate_as(tests.fx('nadja'));
insert into public.item_comments (id, household_id, recipe_id, text) values
  (tests.fx('comment'), tests.fx('home'), tests.fx('recipe'), 'Lecker wie immer');
insert into public.saved_prompts (id, household_id, title, prompt) values
  (tests.fx('prompt'), tests.fx('home'), 'Woche', 'Plan die Woche');
insert into public.saved_prompt_pins (household_id, prompt_id, member_id) values
  (tests.fx('home'), tests.fx('prompt'), tests.fx('nadja'));
insert into public.feedback (id, household_id, kind, text) values
  (tests.fx('feedback'), tests.fx('home'), 'idea', 'Mehr Farben');
select tests.authenticate_as(tests.fx('enrico'));
insert into public.feedback (id, household_id, kind, text) values
  (tests.fx('feedback_enrico'), tests.fx('home'), 'idea', 'Dunkler');
select tests.clear_authentication();
insert into public.feedback_votes (household_id, feedback_id, member_id) values
  (tests.fx('home'), tests.fx('feedback_enrico'), tests.fx('nadja'));
-- Sport.
insert into public.workouts (id, household_id, member_id, sport_key, date, duration_s, edited_at) values
  (tests.fx('workout'), tests.fx('home'), tests.fx('nadja'), 'strength', current_date, 3600, now()),
  (tests.fx('workout_enrico'), tests.fx('home'), tests.fx('enrico'), 'strength', current_date, 1800, now());
-- Nadja last edited Enrico's training.
select tests.authenticate_as(tests.fx('nadja'));
update public.workouts set note = 'Gut gemacht' where id = tests.fx('workout_enrico');
select tests.clear_authentication();
insert into public.workout_templates (household_id, name, sport_key, created_by)
values (tests.fx('home'), 'Beine', 'strength', tests.fx('nadja'));
insert into public.circuit_templates (household_id, name, rounds, stations, work_s, rest_s, round_rest_s, countdown_s, created_by)
values (tests.fx('home'), 'Bauch', 3, 6, 45, 15, 60, 10, tests.fx('nadja'));
insert into public.body_profiles (household_id, member_id, height_cm)
select tests.fx('home'), tests.fx(m), 170 from unnest(array['nadja', 'enrico']) m;
insert into public.weight_entries (household_id, member_id, measured_on, weight_kg)
select tests.fx('home'), tests.fx(m), current_date - 1, 70 from unnest(array['nadja', 'enrico']) m;
insert into public.sport_goals (id, household_id, member_id, shared, kind, period, target, starts_on) values
  (tests.fx('goal'), tests.fx('home'), tests.fx('nadja'), false, 'frequency', 'week', 3, current_date),
  (tests.fx('goal_enrico'), tests.fx('home'), tests.fx('enrico'), false, 'frequency', 'week', 2, current_date),
  (tests.fx('goal_shared'), tests.fx('home'), null, true, 'frequency', 'week', 5, current_date);
insert into public.ai_chats (id, household_id, conversation_id, title, created_by) values
  (tests.fx('chat'), tests.fx('home'), 'conv_f0222nadja', 'Lasagne', tests.fx('nadja')),
  (tests.fx('chat_enrico'), tests.fx('home'), 'conv_f0222enrico', 'Urlaub', tests.fx('enrico'));
insert into private.deletions (household_id, kind, target_id, deleted_by, snapshot) values
  (tests.fx('home'), 'chore', gen_random_uuid(), tests.fx('nadja'), '{}');
insert into public.household_invitations (id, household_id, email, invited_by) values
  (tests.fx('inv_lisa'), tests.fx('home'), 'f0222-lisa@example.com', tests.fx('nadja')),
  (tests.fx('inv_nadja'), tests.fx('ben_home'), 'f0222-nadja@example.com', tests.fx('ben'));
insert into auth.audit_log_entries (instance_id, id, payload, created_at, ip_address)
select '00000000-0000-0000-0000-000000000000', gen_random_uuid(),
       json_build_object('action', 'login', 'actor_id', tests.fx(m), 'actor_username', m || '@example.com'), now(), ''
from unnest(array['nadja', 'enrico']) m;

-- As if the fixture were committed: its deferred checks are done.
set constraints all immediate;
set constraints all deferred;

select is_empty(
  format($$ select col from tests.person_columns(%L) where n = 0 $$, tests.fx('nadja')),
  'the fixture has a row of Nadja in every column that references a member or a profile (add new ones here and to the table in spec 0222)');

insert into auth.flow_state (id, user_id, provider_type, authentication_method, provider_access_token, email_optional)
select gen_random_uuid(), tests.fx(m), 'google', 'oauth', 'f0222-token', false from unnest(array['nadja', 'enrico']) m;

create temp table before_rows as
  select k.key, r.rel, r.content from (values ('home'), ('ben_home')) k (key), lateral tests.household_rows(tests.fx(k.key)) r;
create temp table before_people as
  select 'user' as rel, to_jsonb(u) as content from auth.users u
  where u.id in (tests.fx('enrico'), tests.fx('tom'), tests.fx('ben'))
  union all
  select 'profile', to_jsonb(p) from public.profiles p
  where p.id in (tests.fx('enrico'), tests.fx('tom'), tests.fx('ben'));

-- ===================== REQ-007: only the own account =====================
select is(
  (select array_agg(oid::regprocedure::text order by pronamespace::regnamespace::text) from pg_proc where proname = 'delete_account'),
  array['private.delete_account(uuid)', 'delete_account(uuid)'],
  'AC-017: delete_account takes only the person the app believes signed in; no other variant');
select tests.authenticate_as_anon();
select throws_ok($$ select public.delete_account(auth.uid()) $$, '42501', null, 'AC-017: signed out it is refused');
select tests.clear_authentication();
select set_config('role', 'authenticated', true);
select set_config('request.jwt.claims', json_build_object('role', 'authenticated')::text, true);
select throws_ok($$ select public.delete_account(auth.uid()) $$, '42501', 'not_authenticated',
  'AC-017: a token without a user is refused');
select tests.authenticate_as(tests.fx('enrico'));
select throws_ok(
  format('select public.delete_account(%L)', tests.fx('nadja')), '42501', 'wrong_person',
  'AC-017: Enrico''s token with Nadja''s id (the person changed in another tab) deletes nobody');
select throws_ok($$ select public.delete_account(null) $$, '42501', 'wrong_person',
  'AC-017: without the expected person it is refused');
select tests.authenticate_as(tests.fx('ben'));
select throws_ok(
  format('select public.delete_account(%L)', tests.fx('nadja')), '42501', 'wrong_person',
  'AC-017: checked before anything else: Ben, alone in his household, is not told household_remaining');
select tests.clear_authentication();

-- ===================== REQ-004, REQ-005: what must be gone before =====================
select tests.authenticate_as(tests.fx('nadja'));
select throws_ok($$ select public.delete_account(auth.uid()) $$, 'P0001', 'household_remaining',
  'AC-010: refused while "WG Köln" has only Nadja');
select tests.clear_authentication();
select ok(
  exists (select 1 from auth.users where id = tests.fx('nadja'))
  and exists (select 1 from public.workouts where id = tests.fx('workout'))
  and (select count(*) = 3 from public.household_members where profile_id = tests.fx('nadja')),
  'AC-010: the refusal changed nothing');
select tests.authenticate_as(tests.fx('nadja'));
select public.delete_household(tests.fx('wg'));
select throws_ok($$ select public.delete_account(auth.uid()) $$, 'P0001', 'ai_chats_remaining',
  'AC-012: refused while a chat Nadja began is still there (its conversation is in Foundry)');
select public.delete_ai_chat(tests.fx('chat'));
select tests.clear_authentication();

-- ===================== REQ-006: a failure in the middle =====================
create function tests.refuse() returns trigger language plpgsql as $$ begin raise exception 'broken'; end $$;
create trigger refuse before delete on public.profiles for each row execute function tests.refuse();
select tests.authenticate_as(tests.fx('nadja'));
select throws_ok($$ select public.delete_account(auth.uid()) $$, 'P0001', 'broken', 'AC-015: the last step fails');
select tests.clear_authentication();
select ok(
  exists (select 1 from auth.users where id = tests.fx('nadja'))
  and exists (select 1 from public.profiles where id = tests.fx('nadja'))
  and (select count(*) = 2 from public.household_members where profile_id = tests.fx('nadja'))
  and exists (select 1 from public.workouts where id = tests.fx('workout') and member_id = tests.fx('nadja'))
  and exists (select 1 from public.weight_entries where member_id = tests.fx('nadja'))
  and exists (select 1 from public.household_invitations where id = tests.fx('inv_nadja')),
  'AC-015: she can sign in, is a member as before and none of her rows is missing');
drop trigger refuse on public.profiles;

-- A delete that touches no row (row level security without BYPASSRLS, a trigger) must not pass as done.
create function tests.skip() returns trigger language plpgsql as $$ begin return null; end $$;
create trigger skip before delete on auth.users for each row execute function tests.skip();
select tests.authenticate_as(tests.fx('nadja'));
select throws_ok($$ select public.delete_account(auth.uid()) $$, 'P0001', 'account_not_deleted',
  'AC-015: a user that was not deleted is an error, not a success');
select tests.clear_authentication();
drop trigger skip on auth.users;
select ok(exists (select 1 from public.workouts where id = tests.fx('workout')),
  'AC-015: … and nothing else is gone');

-- ===================== The deletion =====================
select tests.authenticate_as(tests.fx('nadja'));
select lives_ok($$ select public.delete_account(auth.uid()) $$, 'AC-007: Nadja deletes her account');
select tests.clear_authentication();
set constraints all immediate;
set constraints all deferred;

select is((select count(*)::int from auth.users where id = tests.fx('nadja')), 0, 'AC-007: the user is gone');
select is((select count(*)::int from public.profiles where id = tests.fx('nadja')), 0, 'AC-007: the profile is gone');
select is_empty(
  format($$ select * from tests.person_columns(%L) where n > 0 $$, tests.fx('nadja')),
  'AC-011: no column references her any more');
select bag_eq(
  format($$ select * from tests.tables_naming(%L) $$, tests.fx('nadja')),
  $$ values ('public.deleted_records') $$,
  'AC-011: her id is left only in the ids of tombstones');
select is_empty(
  $$ select * from tests.tables_naming('f0222-nadja@example.com') $$,
  'AC-013: her address is in no table');
select is(
  (select count(*)::int from auth.audit_log_entries where payload ->> 'actor_id' = tests.fx('nadja')::text), 0,
  'her entries in the sign-in log are gone');
select is(
  (select count(*)::int from auth.audit_log_entries where payload ->> 'actor_id' = tests.fx('enrico')::text), 1,
  'AC-018: Enrico''s entries in the sign-in log stay');

select results_eq(
  $$ select user_id from auth.flow_state where provider_access_token = 'f0222-token' $$,
  format($$ values (%L::uuid) $$, tests.fx('enrico')),
  'AC-011: her unfinished sign-ins with their Google tokens are gone, Enrico''s stay');

-- ===================== REQ-005: her rows in a household that stays =====================
select results_eq(
  format($$ select member_id from public.workouts where household_id = %L $$, tests.fx('home')),
  format($$ values (%L::uuid) $$, tests.fx('enrico')),
  'AC-011: her training is gone, not "Ehemaliges Mitglied"; Enrico''s stays');
select results_eq(
  format($$ select member_id from public.weight_entries where household_id = %L $$, tests.fx('home')),
  format($$ values (%L::uuid) $$, tests.fx('enrico')), 'AC-011: her weight is gone, Enrico''s stays');
select results_eq(
  format($$ select member_id from public.body_profiles where household_id = %L $$, tests.fx('home')),
  format($$ values (%L::uuid) $$, tests.fx('enrico')), 'AC-011: her body profile is gone, Enrico''s stays');
select bag_eq(
  format($$ select id from public.sport_goals where household_id = %L $$, tests.fx('home')),
  format($$ values (%L::uuid), (%L::uuid) $$, tests.fx('goal_enrico'), tests.fx('goal_shared')),
  'AC-011: her goal is gone; Enrico''s and the shared one stay');
select ok(
  exists (select 1 from public.deleted_records where household_id = tests.fx('home')
          and table_name = 'workouts' and record_id = tests.fx('workout')::text)
  and exists (select 1 from public.deleted_records where household_id = tests.fx('home') and table_name = 'weight_entries'),
  'AC-011: Enrico''s devices learn it from the tombstones');
select results_eq(
  format($$ select id from public.ai_chats where household_id = %L $$, tests.fx('home')),
  format($$ values (%L::uuid) $$, tests.fx('chat_enrico')),
  'AC-012: Enrico''s chat stays');
select is((select count(*)::int from public.household_invitations where id = tests.fx('inv_nadja')), 0,
  'AC-013: the open invitation to her address is gone');
select ok(
  exists (select 1 from public.household_invitations where id = tests.fx('inv_lisa') and invited_by is null),
  'AC-013: the invitation she sent stays, without her');
select is(
  private.before_user_created_hook(jsonb_build_object('user', jsonb_build_object(
    'email', 'f0222-nadja@example.com', 'app_metadata', '{"provider": "google"}'::jsonb,
    'user_metadata', '{"email_verified": true}'::jsonb))) #>> '{error,message}',
  'not_invited', 'AC-013: signing in again needs a new invitation');

-- ===================== REQ-003: what is shared stays =====================
-- Enrico's rows and the shared ones hold what they held; only her id became null.
select is_empty(
  format($$
    select b.rel, b.content
    from before_rows b
    where b.key = 'home'
      and b.content ->> 'member_id' is distinct from %1$L
      and b.rel not in ('private.deletions', 'public.household_members')
      and b.content ->> 'id' is distinct from %2$L -- her chat
      and b.content ->> 'id' is distinct from %3$L -- the trip only she was on
      and not exists (
        select 1 from tests.household_rows(%4$L) a
        where a.rel = b.rel
          and a.content = (select jsonb_object_agg(e.key, case when e.value = to_jsonb(%1$L::text) then 'null'::jsonb else e.value end)
                           from jsonb_each(b.content) e)) $$,
    tests.fx('nadja'), tests.fx('chat'), tests.fx('own_trip'), tests.fx('home')),
  'AC-007: every other row of "Enrico & Nadja" keeps its content, without her name');
select ok(
  exists (select 1 from public.item_comments where id = tests.fx('comment') and author_id is null and text = 'Lecker wie immer'),
  'AC-007: her comment stays as "Ehemaliges Mitglied"');
select is((select count(*)::int from public.trips where id = tests.fx('own_trip')), 0,
  'a trip only she was on goes, like when leaving');
select results_eq(
  format($$ select profile_id from public.household_members where household_id = %L $$, tests.fx('home')),
  format($$ values (%L::uuid) $$, tests.fx('enrico')), 'AC-007: Enrico is still a member');
select is(private.household_owner(tests.fx('trio')), tests.fx('tom'),
  'AC-008: Tom, who joined before Enrico, owns "Trio" now');

-- ===================== AC-018: everyone else =====================
select set_eq(
  $$ select content from (
       select to_jsonb(u) as content from auth.users u where u.id in (tests.fx('enrico'), tests.fx('tom'), tests.fx('ben'))
       union all
       select to_jsonb(p) from public.profiles p where p.id in (tests.fx('enrico'), tests.fx('tom'), tests.fx('ben'))) x $$,
  $$ select content from before_people $$,
  'AC-018: the accounts and profiles of the others are unchanged');

-- ===================== AC-016, AC-019: afterwards with the old token =====================
select tests.authenticate_as(tests.fx('nadja'));
select lives_ok($$ select public.delete_account(auth.uid()) $$, 'AC-016: a second call is no error');
select is(
  (select count(*)::int from public.households) + (select count(*)::int from public.profiles)
    + (select count(*)::int from public.recipes) + (select count(*)::int from public.household_invitations),
  0, 'AC-019: the old token reads nothing');
select throws_ok($$ select public.create_household('Wieder da', '{"areas": [], "articles": []}') $$,
  '23503', null, 'AC-019: … and creates no household');
select throws_ok(
  format('select public.accept_invitation(%L)', tests.fx('inv_nadja')), 'P0002', 'invitation_not_found',
  'AC-019: … and joins none');
select tests.clear_authentication();
select ok(
  (select count(*) = 1 from public.household_members where household_id = tests.fx('home'))
  and (select count(*) = 2 from public.household_members where household_id = tests.fx('trio')),
  'AC-016: the second call changed nothing');

-- ===================== AC-018: Ben goes, nothing of the others moves =====================
select tests.authenticate_as(tests.fx('ben'));
select public.delete_household(tests.fx('ben_home'));
select lives_ok($$ select public.delete_account(auth.uid()) $$, 'AC-018: Ben deletes his account without a household');
select tests.clear_authentication();
select ok(
  not exists (select 1 from auth.users where id = tests.fx('ben'))
  and (select count(*) = 2 from auth.users where id in (tests.fx('enrico'), tests.fx('tom')))
  and exists (select 1 from public.recipes where id = tests.fx('recipe')),
  'AC-018: only Ben is gone');

select * from finish();
rollback;
