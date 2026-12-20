-- Spec 0071, REQ-011 (option B): the Notiz of a plan entry (meal_plan_entries.notes), next to the
-- Zusatz, set and cleared through apply_changes (AC-007, AC-009). Negative tests: too long,
-- control characters, foreign household, signed out.
begin;
\ir _helpers.psql
select plan(11);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
grant execute on function tests.fx(text) to anon, authenticated;

create function tests.patch_sql(p_household text, p_entry text, p_changes jsonb) returns text language sql stable
as $$
  select format('select public.apply_changes(%L, %L)', tests.fx(p_household),
                jsonb_build_array(jsonb_build_object('kind', 'patch', 'table', 'meal_plan_entries',
                                                     'id', tests.fx(p_entry), 'changes', p_changes)))
$$;
grant execute on function tests.patch_sql(text, text, jsonb) to anon, authenticated;

create function tests.insert_sql(p_household text, p_entry text, p_notes text) returns text language sql stable
as $$
  select format('select public.apply_changes(%L, %L)', tests.fx(p_household),
                jsonb_build_array(jsonb_build_object('kind', 'insert', 'table', 'meal_plan_entries',
                  'row', jsonb_build_object('id', tests.fx(p_entry), 'household_id', tests.fx(p_household),
                                            'date', '2026-12-05', 'slot_id', tests.fx('slot'), 'kind', 'text',
                                            'text', 'Bouldern', 'notes', p_notes))))
$$;
grant execute on function tests.insert_sql(text, text, text) to anon, authenticated;

insert into fx (key, id) values
  ('enrico', tests.create_user('enrico@example.com', 'Enrico')),
  ('ben', tests.create_user('ben@example.com', 'Ben'));
insert into fx (key, id) values
  ('home', tests.create_household('Enrico & Nadja', array[tests.fx('enrico')])),
  ('other', tests.create_household('B', array[tests.fx('ben')]));
insert into fx (key) values ('slot'), ('eislaufen'), ('bouldern');

update public.households
set meal_slots = jsonb_build_array(jsonb_build_object('id', tests.fx('slot'), 'name', 'Vormittag', 'sort', 0))
where id = tests.fx('home');
insert into public.meal_plan_entries (id, household_id, date, slot_id, kind, text, note) values
  (tests.fx('eislaufen'), tests.fx('home'), '2026-12-05', tests.fx('slot'), 'text', 'Eislaufen', 'Halle');

select has_column('public', 'meal_plan_entries', 'notes', 'REQ-011: plan entries have a Notiz');

select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.insert_sql('home', 'bouldern', 'Schuhe leihen'),
  'AC-007: planning "Bouldern" with the Notiz "Schuhe leihen"');
select is((select notes from public.meal_plan_entries where id = tests.fx('bouldern')), 'Schuhe leihen',
  'AC-007: … stores it');
select lives_ok(tests.patch_sql('home', 'eislaufen', jsonb_build_object('notes', E'Schlittschuhe\nMütze')),
  'REQ-011: a Notiz of several lines on an existing entry');
select is((select note from public.meal_plan_entries where id = tests.fx('eislaufen')), 'Halle',
  'REQ-011: the Zusatz stays as it was');
select lives_ok(tests.patch_sql('home', 'eislaufen', '{"notes": null}'),
  'AC-009: the Notiz can be removed');
select throws_ok(tests.patch_sql('home', 'eislaufen', jsonb_build_object('notes', repeat('a', 20001))),
  '23514', null, 'REQ-011: more than 20 000 characters are rejected (spec 0162, REQ-004)');
select throws_ok(tests.patch_sql('home', 'eislaufen', jsonb_build_object('notes', E'a\u202eb')),
  '23514', null, 'REQ-011: a direction-changing character is rejected');
select throws_ok(tests.patch_sql('home', 'eislaufen', '{"notes": ""}'),
  '23514', null, 'REQ-011: an empty Notiz is stored as null by the app, never as ""');

select tests.authenticate_as(tests.fx('ben'));
select throws_ok(tests.patch_sql('home', 'eislaufen', '{"notes": "fremd"}'),
  '42501', 'not_member', 'REQ-011: a member of another household cannot write the Notiz');

select tests.authenticate_as_anon();
select throws_ok(tests.patch_sql('home', 'eislaufen', '{"notes": "anonym"}'),
  '42501', null, 'REQ-011: a signed-out caller cannot write the Notiz');

select * from finish();
rollback;
