-- Spec 0098: comments. visit_ratings.comment through set_visit_comment (REQ-001: only with the
-- caller's own stars, goes with them) and item_comments (REQ-003: any number per person, only the
-- author changes or deletes, author set by the server). Negative tests: foreign household, signed
-- out, someone else's comment, no rating, too long, control characters.
begin;
\ir _helpers.psql
select plan(53);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
grant execute on function tests.fx(text) to anon, authenticated;

create function tests.ops_sql(p_household text, p_ops jsonb) returns text language sql stable
as $$ select format('select public.apply_changes(%L, %L)', tests.fx(p_household), p_ops) $$;
grant execute on function tests.ops_sql(text, jsonb) to anon, authenticated;

insert into fx (key, id) values
  ('enrico', tests.create_user('enrico@example.com', 'Enrico')),
  ('nadja', tests.create_user('nadja@example.com', 'Nadja')),
  ('ben', tests.create_user('ben@example.com', 'Ben')),
  ('lea', tests.create_user('lea@example.com', 'Lea'));
insert into fx (key, id) values
  ('home', tests.create_household('Enrico & Nadja', array[tests.fx('enrico'), tests.fx('nadja'), tests.fx('lea')])),
  ('other', tests.create_household('B', array[tests.fx('ben')]));
insert into fx (key) values ('slot'), ('lasagne'), ('entry'), ('c_row'), ('mine'), ('hers'), ('other_recipe'),
  ('left1'), ('left2');

update public.households
set meal_slots = jsonb_build_array(jsonb_build_object('id', tests.fx('slot'), 'name', 'Abend', 'sort', 0))
where id = tests.fx('home');
insert into public.recipes (id, household_id, title, servings) values
  (tests.fx('lasagne'), tests.fx('home'), 'Lasagne', 4),
  (tests.fx('other_recipe'), tests.fx('other'), 'Pizza', 2);
insert into public.meal_plan_entries (id, household_id, date, slot_id, kind, recipe_id) values
  (tests.fx('entry'), tests.fx('home'), current_date - 1, tests.fx('slot'), 'recipe', tests.fx('lasagne'));
insert into public.visit_ratings (household_id, entry_id, member_id, stars) values
  (tests.fx('home'), tests.fx('entry'), tests.fx('enrico'), 4);

-- ===================== Besuchskommentar (REQ-001) =====================
select has_column('public', 'visit_ratings', 'comment', 'REQ-001: a rating of a visit has a comment');
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(format('select public.set_visit_comment(%L, %L)', tests.fx('entry'), 'Etwas zu salzig'),
  'AC-001: Enrico comments his own rating of yesterday''s "Lasagne"');
select is((select comment from public.visit_ratings where entry_id = tests.fx('entry') and member_id = tests.fx('enrico')),
  'Etwas zu salzig', 'AC-001: … it is stored with his stars');
select is((select stars from public.visit_ratings where entry_id = tests.fx('entry') and member_id = tests.fx('enrico')),
  4.0, 'AC-001: … the stars stay');
select lives_ok(format('select public.set_visit_rating(%L, %L, %L, %L)', tests.fx('entry'), 4.5, 'recipe', tests.fx('lasagne')),
  'REQ-001: changing the stars …');
select is((select comment from public.visit_ratings where entry_id = tests.fx('entry') and member_id = tests.fx('enrico')),
  'Etwas zu salzig', 'REQ-001: … keeps the comment');
select throws_ok(format('select public.set_visit_comment(%L, %L)', tests.fx('entry'), repeat('a', 1001)),
  '23514', null, 'AC-005: more than 1000 characters are rejected');
select throws_ok(format('select public.set_visit_comment(%L, %L)', tests.fx('entry'), E'a\u202eb'),
  '23514', null, 'AC-005: a direction-changing character is rejected');
select lives_ok(format('select public.set_visit_comment(%L, %L)', tests.fx('entry'), '  '),
  'REQ-001: an empty comment …');
select is((select comment from public.visit_ratings where entry_id = tests.fx('entry') and member_id = tests.fx('enrico')),
  null, 'REQ-001: … removes it');
select lives_ok(format('select public.set_visit_comment(%L, %L)', tests.fx('entry'), 'Lecker'), 'REQ-001: again');
select lives_ok(format('select public.set_visit_rating(%L, null, %L, %L)', tests.fx('entry'), 'recipe', tests.fx('lasagne')),
  'AC-003: taking the stars back …');
select is((select count(*)::int from public.visit_ratings where entry_id = tests.fx('entry')), 0,
  'AC-003: … takes the comment along');

select throws_ok(format('select public.rate_visit_with_comment(%L, %L, %L, %L, %L)', tests.fx('entry'), 5,
  'recipe', tests.fx('lasagne'), repeat('a', 1001)), '23514', null,
  'REQ-002: stars with a comment too long are refused together …');
select is((select count(*)::int from public.visit_ratings where entry_id = tests.fx('entry')), 0,
  'REQ-002: … nothing stays (one transaction)');
select lives_ok(format('select public.rate_visit_with_comment(%L, %L, %L, %L, %L)', tests.fx('entry'), 4.5,
  'recipe', tests.fx('lasagne'), 'Super'), 'AC-006: ★ 4,5 and "Super" in one call');
select is((select comment from public.visit_ratings where entry_id = tests.fx('entry') and member_id = tests.fx('enrico')),
  'Super', 'AC-006: … both stored');
select lives_ok(format('select public.set_visit_rating(%L, null, %L, %L)', tests.fx('entry'), 'recipe', tests.fx('lasagne')),
  'REQ-002: taken back again');

select tests.authenticate_as(tests.fx('nadja'));
select throws_ok(format('select public.set_visit_comment(%L, %L)', tests.fx('entry'), 'Ohne Sterne'),
  'P0002', 'no_rating', 'AC-002: without her own stars Nadja cannot comment');
select tests.authenticate_as(tests.fx('ben'));
select throws_ok(format('select public.set_visit_comment(%L, %L)', tests.fx('entry'), 'fremd'),
  'P0002', 'no_rating', 'REQ-001: a member of another household cannot comment');
select tests.authenticate_as_anon();
select throws_ok(format('select public.set_visit_comment(%L, %L)', tests.fx('entry'), 'anonym'),
  '42501', null, 'REQ-001: a signed-out caller cannot comment');

-- ===================== Kommentare am Item (REQ-003) =====================
select tests.clear_authentication();
select tests.tenant_isolation('item_comments',
  jsonb_build_object('id', tests.fx('c_row'), 'household_id', tests.fx('home'), 'recipe_id', tests.fx('lasagne'),
                     'text', 'Mit mehr Käse'),
  '{"text": "Mit noch mehr Käse"}',
  tests.fx('enrico'), tests.fx('ben'));

select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.ops_sql('home', jsonb_build_array(jsonb_build_object('kind', 'insert', 'table', 'item_comments',
  'row', jsonb_build_object('id', tests.fx('mine'), 'household_id', tests.fx('home'), 'recipe_id', tests.fx('lasagne'),
                            'text', 'Mit mehr Käse noch besser', 'author_id', tests.fx('nadja'))))),
  'AC-008: Enrico writes a comment at "Lasagne" (sending Nadja as author)');
select is((select author_id from public.item_comments where id = tests.fx('mine')), tests.fx('enrico'),
  'REQ-003: the author is the caller, whatever was sent');
select lives_ok(tests.ops_sql('home', jsonb_build_array(jsonb_build_object('kind', 'patch', 'table', 'item_comments',
  'id', tests.fx('mine'), 'changes', '{"text": "Mit viel mehr Käse"}'::jsonb))),
  'AC-009: Enrico edits his own comment');
select throws_ok(tests.ops_sql('home', jsonb_build_array(jsonb_build_object('kind', 'insert', 'table', 'item_comments',
  'row', jsonb_build_object('household_id', tests.fx('home'), 'recipe_id', tests.fx('lasagne'), 'text', repeat('a', 2001))))),
  '23514', null, 'REQ-003: more than 2000 characters are rejected');
select throws_ok(tests.ops_sql('home', jsonb_build_array(jsonb_build_object('kind', 'insert', 'table', 'item_comments',
  'row', jsonb_build_object('household_id', tests.fx('home'), 'text', 'ohne Ziel')))),
  '23514', null, 'REQ-003: a comment needs exactly one recipe, restaurant or activity');
select throws_ok(tests.ops_sql('home', jsonb_build_array(jsonb_build_object('kind', 'insert', 'table', 'item_comments',
  'row', jsonb_build_object('household_id', tests.fx('home'), 'recipe_id', tests.fx('other_recipe'), 'text', 'fremd')))),
  '23503', null, 'AC-012: a recipe of another household cannot be commented');

select tests.authenticate_as(tests.fx('nadja'));
select is(tests.affected(format('update public.item_comments set text = %L where id = %L', 'Nadjas Text', tests.fx('mine'))),
  0, 'AC-011: Nadja cannot change Enrico''s comment');
select is(tests.affected(format('delete from public.item_comments where id = %L', tests.fx('mine'))),
  0, 'AC-011: Nadja cannot delete Enrico''s comment');

-- ===================== Kommentare ehemaliger Mitglieder (spec 0109) =====================
select tests.authenticate_as(tests.fx('lea'));
select lives_ok(tests.ops_sql('home', jsonb_build_array(
  jsonb_build_object('kind', 'insert', 'table', 'item_comments', 'row', jsonb_build_object('id', tests.fx('left1'),
    'household_id', tests.fx('home'), 'recipe_id', tests.fx('lasagne'), 'text', 'Von Lea')),
  jsonb_build_object('kind', 'insert', 'table', 'item_comments', 'row', jsonb_build_object('id', tests.fx('left2'),
    'household_id', tests.fx('home'), 'recipe_id', tests.fx('lasagne'), 'text', 'Auch von Lea')))),
  'spec 0109: Lea writes two comments at "Lasagne"');
select tests.clear_authentication();
delete from public.household_members where household_id = tests.fx('home') and profile_id = tests.fx('lea');
select is((select count(*)::int from public.item_comments where id in (tests.fx('left1'), tests.fx('left2'))
  and author_id is null), 2, 'spec 0109 REQ-001: Lea left, her comments stay without an author');

select tests.authenticate_as(tests.fx('ben'));
select is(tests.affected(format('delete from public.item_comments where id = %L', tests.fx('left1'))),
  0, 'spec 0109 AC-004: a member of another household cannot delete it');
select tests.authenticate_as_anon();
select throws_ok(format('delete from public.item_comments where id = %L', tests.fx('left1')),
  '42501', null, 'spec 0109 AC-004: a signed-out caller cannot delete it');

select tests.authenticate_as(tests.fx('nadja'));
select is(tests.affected(format('update public.item_comments set text = %L where id = %L', 'Nadjas Text', tests.fx('left1'))),
  0, 'spec 0109 AC-003: Nadja cannot edit a comment of a member who left');
select is(tests.affected(format('delete from public.item_comments where id = %L', tests.fx('left1'))),
  1, 'spec 0109 AC-001: Nadja deletes Lea''s comment');
select is(tests.affected(format('delete from public.item_comments where id = %L', tests.fx('mine'))),
  0, 'spec 0109 AC-002: Enrico''s own comment still not');

select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.ops_sql('home', jsonb_build_array(jsonb_build_object('kind', 'delete', 'table', 'item_comments',
  'id', tests.fx('left2')))), 'spec 0109 AC-001: Enrico deletes the other one through apply_changes …');
select is((select count(*)::int from public.item_comments where id = tests.fx('left2')), 0, 'spec 0109 AC-001: … it is gone');

select * from finish();
rollback;
