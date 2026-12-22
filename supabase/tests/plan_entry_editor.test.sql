-- Spec 0191: who changed a plan entry last (meal_plan_entries.updated_by) and who started the
-- Einkaufsgang (shopping_runs.started_by). Both are set by the server only, name a member of the
-- row's household and are cleared when she leaves. Negative tests: a client that sends the column,
-- a foreign household, a signed-out caller, removing a member.
begin;
\ir _helpers.psql
select plan(16);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
grant execute on function tests.fx(text) to anon, authenticated;

create function tests.change_sql(p_op jsonb, p_household text default 'home') returns text
language sql stable
as $$ select format('select public.apply_changes(%L, %L)', tests.fx(p_household), jsonb_build_array(p_op)) $$;
grant execute on function tests.change_sql(jsonb, text) to anon, authenticated;

create function tests.editor(p_entry text) returns uuid language sql stable security definer
as $$ select e.updated_by from public.meal_plan_entries e where e.id = tests.fx(p_entry) $$;
grant execute on function tests.editor(text) to anon, authenticated;

insert into fx (key, id) values
  ('enrico', tests.create_user('enrico@example.com', 'Enrico')),
  ('nadja', tests.create_user('nadja@example.com', 'Nadja')),
  ('jana', tests.create_user('jana@example.com', 'Jana'));
insert into fx (key, id) values
  ('home', tests.create_household('Enrico & Nadja', array[tests.fx('enrico'), tests.fx('nadja')])),
  ('schmidt', tests.create_household('Schmidt', array[tests.fx('jana')]));
insert into fx (key) values ('abend'), ('suppe'), ('e1'), ('e2'), ('run');
update public.households
set meal_slots = jsonb_build_array(jsonb_build_object('id', tests.fx('abend'), 'name', 'Abend', 'sort', 0))
where id = tests.fx('home');
insert into public.recipes (id, household_id, title) values (tests.fx('suppe'), tests.fx('home'), 'Suppe');

select has_column('public', 'meal_plan_entries', 'updated_by', 'REQ-003: a plan entry knows who changed it last');
select has_column('public', 'shopping_runs', 'started_by', 'REQ-007: the Einkaufsgang knows who started it');

-- ===================== Set by the server =====================
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.change_sql(jsonb_build_object('kind', 'insert', 'table', 'meal_plan_entries', 'row',
  jsonb_build_object('id', tests.fx('e1'), 'date', '2026-12-24', 'slot_id', tests.fx('abend'), 'kind', 'recipe',
                     'recipe_id', tests.fx('suppe')))),
  'AC-017: Enrico plans "Suppe"');
select is(tests.editor('e1'), tests.fx('enrico'), 'AC-017: the new entry names Enrico');

select tests.authenticate_as(tests.fx('nadja'));
select lives_ok(tests.change_sql(jsonb_build_object('kind', 'patch', 'table', 'meal_plan_entries',
  'id', tests.fx('e1'), 'changes', jsonb_build_object('portions', 6))),
  'AC-015: Nadja changes the portions');
select is(tests.editor('e1'), tests.fx('nadja'), 'AC-007, AC-015: the entry now names Nadja');

select throws_ok(tests.change_sql(jsonb_build_object('kind', 'patch', 'table', 'meal_plan_entries',
  'id', tests.fx('e1'), 'changes', jsonb_build_object('updated_by', tests.fx('enrico')))),
  '22023', null, 'Risiken: a client cannot name someone else as the editor');
select throws_ok(
  format('update public.meal_plan_entries set updated_by = %L where id = %L', tests.fx('enrico'), tests.fx('e1')),
  '42501', null, 'Risiken: no grant to write updated_by directly');
select is(tests.editor('e1'), tests.fx('nadja'), 'Risiken: the editor stays Nadja');

-- ===================== Foreign household and signed out =====================
select tests.authenticate_as(tests.fx('jana'));
select is((select count(*)::int from public.meal_plan_entries where updated_by is not null), 0,
  'Risiken: a member of another household sees no editor');
select tests.authenticate_as_anon();
select throws_ok(format('select updated_by from public.meal_plan_entries where id = %L', tests.fx('e1')),
  '42501', null, 'Risiken: a signed-out caller reads nothing');
select throws_ok(format('select started_by from public.shopping_runs'),
  '42501', null, 'Risiken: … and no Einkaufsgang');

-- ===================== Started by =====================
select tests.authenticate_as(tests.fx('nadja'));
select lives_ok(format('select public.start_shopping_run(%L, %L)', tests.fx('home'), tests.fx('run')),
  'AC-026: Nadja starts the Einkaufsgang');
select is((select started_by from public.shopping_runs where id = tests.fx('run')), tests.fx('nadja'),
  'AC-026: the gang names Nadja');

-- ===================== Removing a member =====================
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(format('select public.remove_member(%L, %L)', tests.fx('home'), tests.fx('nadja')),
  'Risiken: removing Nadja works although she is named as editor and starter');
set constraints all immediate;
select tests.clear_authentication();
select is(tests.editor('e1'), null, 'Risiken: her name leaves the plan entry');

select * from finish();
rollback;
