-- Spec 0101: saved_prompts with the household's standard RLS (every member reads and writes), the
-- author set by the server, length and character checks. Negative tests: foreign household,
-- signed out, too long, empty, line break in the title.
begin;
\ir _helpers.psql
select plan(23);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
grant execute on function tests.fx(text) to anon, authenticated;
create function tests.insert_sql(p_title text, p_prompt text) returns text language sql stable
as $$
  select format('select public.apply_changes(%L, %L)', tests.fx('home'),
    jsonb_build_array(jsonb_build_object('kind', 'insert', 'table', 'saved_prompts',
      'row', jsonb_build_object('household_id', tests.fx('home'), 'title', p_title, 'prompt', p_prompt))))
$$;
grant execute on function tests.insert_sql(text, text) to anon, authenticated;

insert into fx (key, id) values
  ('enrico', tests.create_user('enrico@example.com', 'Enrico')),
  ('nadja', tests.create_user('nadja@example.com', 'Nadja')),
  ('ben', tests.create_user('ben@example.com', 'Ben'));
insert into fx (key, id) values
  ('home', tests.create_household('Enrico & Nadja', array[tests.fx('enrico'), tests.fx('nadja')])),
  ('other', tests.create_household('B', array[tests.fx('ben')]));
insert into fx (key) values ('p_row'), ('rest');

select tests.tenant_isolation('saved_prompts',
  jsonb_build_object('id', tests.fx('p_row'), 'household_id', tests.fx('home'), 'title', 'Wochenplan',
                     'prompt', 'Plane drei vegetarische Abende'),
  '{"title": "Wochenplan vegetarisch"}',
  tests.fx('enrico'), tests.fx('ben'));

select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(format('select public.apply_changes(%L, %L)', tests.fx('home'),
  jsonb_build_array(jsonb_build_object('kind', 'insert', 'table', 'saved_prompts',
    'row', jsonb_build_object('id', tests.fx('rest'), 'household_id', tests.fx('home'), 'title', 'Resteessen',
                              'prompt', E'Was kochen wir\naus den Resten?', 'author_id', tests.fx('nadja'))))),
  'AC-005: Enrico saves "Resteessen" (sending Nadja as author)');
select is((select author_id from public.saved_prompts where id = tests.fx('rest')), tests.fx('enrico'),
  'Decision 1: the author is the caller');
select throws_ok(tests.insert_sql('', 'Text'), '23514', null, 'AC-006: an empty title is rejected');
select throws_ok(tests.insert_sql(repeat('a', 81), 'Text'), '23514', null, 'REQ-003: at most 80 characters in the title');
select throws_ok(tests.insert_sql(E'Zwei\nZeilen', 'Text'), '23514', null, 'REQ-003: no line break in the title');
select throws_ok(tests.insert_sql('Lang', repeat('a', 8001)), '23514', null, 'REQ-003: at most 8000 characters in the prompt');

select tests.authenticate_as(tests.fx('nadja'));
select is(tests.affected(format('update public.saved_prompts set title = %L where id = %L', 'Reste', tests.fx('rest'))),
  1, 'AC-007: Nadja edits Enrico''s prompt');
select is((select author_id from public.saved_prompts where id = tests.fx('rest')), tests.fx('enrico'),
  'Decision 2: the author stays when someone else edits');

select * from finish();
rollback;
