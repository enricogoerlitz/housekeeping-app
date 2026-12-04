-- Spec 0078 (semantic search): private.search_embeddings holds one vector per recipe, restaurant and
-- activity. It is reached only through four functions that check the caller's membership; the text
-- and its hash are built in SQL, a claim keeps two people from embedding the same entry twice.
begin;
\ir _helpers.psql
select plan(60);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
-- A vector whose only value is at position p_at.
create function tests.vec(p_at int) returns text language sql immutable
as $$ select '[' || string_agg(case when n = p_at then '1' else '0' end, ',' order by n) || ']' from generate_series(1, 1536) n $$;
-- Claims as the current role and keeps the reply.
create temp table claimed (round text, item jsonb) on commit drop;
grant select, insert on claimed to authenticated;
create function tests.claim(p_round text, p_limit int default 200, p_retry boolean default false, p_model text default 'm1')
returns int language sql
as $$
  with c as (select jsonb_array_elements(public.claim_search_embeddings(tests.fx('home'), p_model, p_limit, p_retry)) item),
       i as (insert into claimed select p_round, item from c returning 1)
  select count(*)::int from i
$$;
-- Stores every entry of a claim, each with the vector at p_at.
create function tests.store(p_round text, p_at int default 1, p_model text default 'm1')
returns int language sql
as $$
  select public.store_search_embeddings(tests.fx('home'), p_model, (
    select jsonb_agg(jsonb_build_object('id', item -> 'id', 'hash', item -> 'hash',
                                        'claimed_at', item -> 'claimed_at', 'embedding', tests.vec(p_at)))
    from claimed where round = p_round))
$$;
create function tests.fail(p_round text) returns int language sql
as $$
  select public.store_search_embeddings(tests.fx('home'), 'm1', (
    select jsonb_agg(jsonb_build_object('id', item -> 'id', 'hash', item -> 'hash',
                                        'claimed_at', item -> 'claimed_at', 'error', 'foundry_500'))
    from claimed where round = p_round))
$$;
create function tests.status() returns jsonb language sql
as $$ select public.search_embeddings_status(tests.fx('home'), 'm1') $$;
grant execute on all functions in schema tests to anon, authenticated;

insert into fx (key, id) values
  ('anna', tests.create_user('anna@example.com', 'Anna')),
  ('ben', tests.create_user('ben@example.com', 'Ben')),
  ('carla', tests.create_user('carla@example.com', 'Carla'));
insert into fx (key, id) values
  ('home', tests.create_household('Zuhause', array[tests.fx('anna'), tests.fx('ben')])),
  ('other', tests.create_household('Woanders', array[tests.fx('carla')]));
insert into fx (key) values ('spinach'), ('lasagna'), ('curry'), ('restaurant'), ('kind'), ('activity'), ('foreign');

insert into public.articles (id, household_id, name, name_key) values
  (tests.fx('spinach'), tests.fx('home'), 'Spinat', 'spinat');
insert into public.recipes (id, household_id, title, description, course, cuisine, tags, total_minutes, ingredients, steps, variants, notes) values
  (tests.fx('lasagna'), tests.fx('home'), 'Lasagne', 'Mit viel Käse', 'main', 'Italienisch', '{Ofen,Familie}', 60,
   jsonb_build_array(jsonb_build_object('id', 'i1', 'articleId', tests.fx('spinach'), 'amountText', '500 g')),
   '[{"id":"s1","text":"Geheimer Schritt"}]', '[{"id":"v1","name":"Vegetarisch","isDefault":true}]', 'Reicht für morgen'),
  (tests.fx('curry'), tests.fx('home'), 'Curry', null, 'main', null, '{}', null, '[]', '[]', '[]', null);
insert into public.restaurants (id, household_id, name, address, cuisine, price_level, tags, notes) values
  (tests.fx('restaurant'), tests.fx('home'), 'Goldene Gans', 'Dorfstraße 1, Leipzig', 'Sächsisch', 3, '{Biergarten}', 'Reservieren');
insert into public.activity_kinds (id, household_id, name, name_key, icon) values
  (tests.fx('kind'), tests.fx('home'), 'Draußen aktiv', 'draussen aktiv', 'sparkles');
insert into public.activities (id, household_id, name, name_key, description, place_name, kind_id) values
  (tests.fx('activity'), tests.fx('home'), 'Klettern', 'klettern', 'Am Fels', 'Sächsische Schweiz', tests.fx('kind'));
insert into public.recipes (id, household_id, title) values (tests.fx('foreign'), tests.fx('other'), 'Fremdes Rezept');

-- ===================== Table =====================
select has_table('private', 'search_embeddings', 'REQ-003: the vectors live in private.search_embeddings');
select is((select relrowsecurity from pg_class where oid = to_regclass('private.search_embeddings')), true, 'RLS is on');
select is((select count(*)::int from pg_policies where tablename = 'search_embeddings'), 0, 'no policy lets anybody in');
select is((select replace(atttypid::regtype::text, 'extensions.', '') || ' ' || atttypmod from pg_attribute
           where attrelid = to_regclass('private.search_embeddings') and attname = 'embedding'),
  'halfvec 1536', 'the vectors have 1536 dimensions');
select throws_ok(format($$ insert into private.search_embeddings (household_id) values (%L) $$, tests.fx('home')),
  '23514', null, 'an embedding belongs to an entry');
select throws_ok(format($$ insert into private.search_embeddings (household_id, recipe_id, restaurant_id) values (%L, %L, %L) $$,
  tests.fx('home'), tests.fx('lasagna'), tests.fx('restaurant')), '23514', null, 'an embedding belongs to exactly one entry');
select throws_ok(format($$ insert into private.search_embeddings (household_id, recipe_id) values (%L, %L) $$,
  tests.fx('home'), tests.fx('foreign')), '23503', null, 'an embedding cannot point into another household');

-- ===================== Text =====================
select tests.authenticate_as(tests.fx('anna'));
select is(tests.claim('first'), 4, 'AC-010: every recipe, restaurant and activity without a vector is claimed');
select is((select item ->> 'text' from claimed where item ->> 'text' like 'Rezept: Lasagne%'),
  E'Rezept: Lasagne\nMit viel Käse\nGang: Hauptgericht\nKüche: Italienisch\nSchlagworte: Ofen, Familie\nDauer: 60 Minuten\nZutaten: Spinat\nVarianten: Vegetarisch\nNotizen: Reicht für morgen',
  'the text of a recipe has everything but the steps');
select is((select item ->> 'text' from claimed where item ->> 'text' like '%Curry%'), E'Rezept: Curry\nGang: Hauptgericht',
  'empty fields leave nothing behind');
select is((select item ->> 'text' from claimed where item ->> 'text' like 'Restaurant%'),
  E'Restaurant: Goldene Gans\nKüche: Sächsisch\nSchlagworte: Biergarten\nPreis: gehoben\nNotizen: Reservieren\nOrt: Dorfstraße 1, Leipzig',
  'the text of a restaurant');
select is((select item ->> 'text' from claimed where item ->> 'text' like 'Aktivität%'),
  E'Aktivität: Klettern\nArt: Draußen aktiv\nAm Fels\nOrt: Sächsische Schweiz', 'the text of an activity');

-- ===================== Claims =====================
select tests.authenticate_as(tests.fx('ben'));
select is(tests.claim('ben'), 0, 'AC-013: what Anna reserved is not given to Ben');
select is(tests.status(), '{"total": 4, "current": 0, "open": 0, "running": 4, "failed": 0, "lastError": null}'::jsonb,
  'the status counts reserved entries as running');
select tests.authenticate_as(tests.fx('anna'));
select is(tests.store('first'), 4, 'the vectors are stored');
select is(tests.status(), '{"total": 4, "current": 4, "open": 0, "running": 0, "failed": 0, "lastError": null}'::jsonb,
  'AC-010: everything is current');
select is(tests.store('first', 2), 0, 'a claim is stored once');
select is(tests.claim('none'), 0, 'AC-006, AC-012: nothing changed, nothing is claimed');

-- AC-006: photo, steps, rating and favourite are not part of the text.
select tests.clear_authentication();
update public.recipes set photo = 'x', steps = '[{"id":"s1","text":"Anders"}]', last_cooked_on = current_date where id = tests.fx('lasagna');
insert into public.recipe_ratings (household_id, recipe_id, member_id, stars) values (tests.fx('home'), tests.fx('lasagna'), tests.fx('anna'), 4);
insert into public.recipe_favorites (household_id, recipe_id, member_id) values (tests.fx('home'), tests.fx('lasagna'), tests.fx('anna'));
select tests.authenticate_as(tests.fx('anna'));
select is(tests.claim('none'), 0, 'AC-006: photo, steps, rating and favourite embed nothing');

-- AC-007: the article is renamed.
select tests.clear_authentication();
update public.articles set name = 'Blattspinat', name_key = 'blattspinat' where id = tests.fx('spinach');
select tests.authenticate_as(tests.fx('anna'));
select is(tests.claim('renamed'), 1, 'AC-007: a renamed article makes exactly the recipes with it stale');
select ok((select item ->> 'text' like '%Zutaten: Blattspinat%' from claimed where round = 'renamed'), 'AC-007: … under its new name');

-- The text changes while the claim runs: the vector is kept, the entry stays stale.
select tests.clear_authentication();
update public.recipes set title = 'Spinatlasagne' where id = tests.fx('lasagna');
select tests.authenticate_as(tests.fx('anna'));
select is(tests.store('renamed'), 1, 'a vector of the reserved text is kept');
select is((tests.status() ->> 'open')::int, 1, 'AC-005: … but the entry with its newer text is still open');
select is(tests.claim('again'), 1, 'AC-005: exactly the renamed recipe is claimed');
select is(tests.store('again'), 1, 'AC-005: … and current after that');

-- AC-014: a call crashed after reserving.
select tests.clear_authentication();
update public.recipes set title = 'Rotes Curry' where id = tests.fx('curry');
select tests.authenticate_as(tests.fx('anna'));
select is(tests.claim('crash'), 1, 'AC-014: reserved, then crashed');
select tests.clear_authentication();
update private.search_embeddings set claimed_at = claimed_at - interval '110 seconds' where recipe_id = tests.fx('curry');
select tests.authenticate_as(tests.fx('ben'));
select is(tests.claim('crash2'), 0, 'AC-014: within two minutes it stays reserved');
select tests.clear_authentication();
update private.search_embeddings set claimed_at = claimed_at - interval '11 seconds' where recipe_id = tests.fx('curry');
select tests.authenticate_as(tests.fx('ben'));
select is(tests.claim('crash2'), 1, 'AC-014: after two minutes the next one takes it');
select is(tests.store('crash'), 0, 'AC-014: the crashed call comes back late and stores nothing');

-- AC-008, AC-009: failures. 'crash' was the first attempt, 'crash2' the second.
select is(tests.fail('crash2'), 0, 'AC-008: a failure stores nothing');
select is(tests.status(), '{"total": 4, "current": 3, "open": 1, "running": 0, "failed": 0, "lastError": "foundry_500"}'::jsonb,
  'AC-008: … the entry is free again, with the error');
select is(tests.claim('third'), 1, 'AC-009: the third attempt');
select is(tests.fail('third'), 0, 'AC-009: … fails too');
select is(tests.claim('fourth'), 0, 'AC-009: the same text is not tried a fourth time');
select is((tests.status() ->> 'failed')::int, 1, 'AC-009: the status says so');
select tests.clear_authentication();
update public.recipes set title = 'Grünes Curry' where id = tests.fx('curry');
select tests.authenticate_as(tests.fx('anna'));
select is(tests.claim('changed'), 1, 'AC-009: a changed text gets three new attempts');
select is(tests.fail('changed'), 0, 'AC-009: … one');
select is(tests.claim('changed2') + tests.fail('changed2') + tests.claim('changed3') + tests.fail('changed3'), 2, 'AC-009: … two, three');
select is(tests.claim('button'), 0, 'AC-009: … and no more');
select is(tests.claim('button', 200, true), 1, 'REQ-005: the button tries given-up entries again');
select is(tests.store('button', 7), 1, 'REQ-005: … and the entry is current');

-- ===================== Another model =====================
select is((public.search_embeddings_status(tests.fx('home'), 'm2') ->> 'open')::int, 4, 'another model makes every vector stale');
select is(jsonb_array_length(public.search_by_meaning(tests.fx('home'), 'm2', tests.vec(7))), 0, '… and is never compared with the old ones');

-- ===================== Search =====================
select is(public.search_by_meaning(tests.fx('home'), 'm1', tests.vec(7)) -> 0,
  jsonb_build_object('kind', 'recipe', 'id', tests.fx('curry'), 'similarity', 1), 'AC-001: the nearest entry comes first');
select is(jsonb_array_length(public.search_by_meaning(tests.fx('home'), 'm1', tests.vec(7))), 4, 'every entry of the household is ranked');

-- ===================== Negative =====================
select throws_ok($$ select public.search_by_meaning(tests.fx('home'), 'm1', '[1,2]') $$, '22000', null, 'a vector of the wrong size is refused');
select throws_ok($$ select public.search_by_meaning(tests.fx('home'), 'm1', repeat('1', 100001)) $$, '22023', 'invalid_query', 'an oversized query is refused');
select throws_ok($$ select public.store_search_embeddings(tests.fx('home'), 'm1', (select jsonb_agg('{}'::jsonb) from generate_series(1, 201))) $$,
  '22023', 'invalid_items', 'more than 200 entries at once are refused');
select throws_ok($$ select public.claim_search_embeddings(tests.fx('home'), repeat('x', 101), 1, false) $$,
  '22023', 'invalid_model', 'an oversized model name is refused');
select is(tests.claim('big', 100000, true, 'm3'), 4, 'a large limit is clamped, not refused');
-- Ids of the caller's own making: a foreign entry and a hash that was not reserved.
select is(public.store_search_embeddings(tests.fx('home'), 'm1', jsonb_build_array(
    jsonb_build_object('id', tests.fx('foreign'), 'hash', 'x', 'claimed_at', now(), 'embedding', tests.vec(1)),
    (select item || jsonb_build_object('hash', repeat('0', 64), 'embedding', tests.vec(1)) from claimed where round = 'big' limit 1))),
  0, 'forged ids and hashes store nothing');

select tests.authenticate_as(tests.fx('carla'));
select throws_ok($$ select public.claim_search_embeddings(tests.fx('home'), 'm1', 10, false) $$, '42501', 'forbidden', 'a foreign member claims nothing');
select throws_ok($$ select tests.store('big', 1, 'm3') $$, '42501', 'forbidden', 'a foreign member stores nothing, even with the right claim');
select throws_ok($$ select public.search_by_meaning(tests.fx('home'), 'm1', tests.vec(1)) $$, '42501', 'forbidden', 'a foreign member finds nothing');
select throws_ok($$ select tests.status() $$, '42501', 'forbidden', 'a foreign member learns no counts');
select is(public.store_search_embeddings(tests.fx('other'), 'm3', (
    select jsonb_agg(item || jsonb_build_object('embedding', tests.vec(1))) from claimed where round = 'big')),
  0, 'a claim of another household stores nothing under the caller''s own');
select throws_ok($$ select * from private.search_embeddings $$, '42501', null, 'nobody reads the table directly');

select tests.authenticate_as_anon();
select throws_ok($$ select public.claim_search_embeddings(tests.fx('home'), 'm1', 10, false) $$, '42501', null, 'anon claims nothing');
select throws_ok($$ select public.search_by_meaning(tests.fx('home'), 'm1', '[1]') $$, '42501', null, 'anon finds nothing');

-- The entry goes, its vector goes.
select tests.clear_authentication();
delete from public.recipes where id = tests.fx('curry');
select is((select count(*)::int from private.search_embeddings where household_id = tests.fx('home')), 3, 'a deleted entry takes its vector along');

select * from finish();
rollback;
