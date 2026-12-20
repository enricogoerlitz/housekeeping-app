-- Spec 0119, REQ-002 (V-03): the Notiz of a series (activity_series.notes), as the Notiz of a plan
-- entry, so choosing a Rhythmus keeps it. Set and cleared through apply_changes (AC-007, AC-008).
-- Negative tests (AC-010): too long, control characters, empty, foreign household, signed out.
begin;
\ir _helpers.psql
select plan(11);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
grant execute on function tests.fx(text) to anon, authenticated;

create function tests.patch_sql(p_household text, p_row text, p_changes jsonb) returns text
language sql stable
as $$
  select format('select public.apply_changes(%L, %L)', tests.fx(p_household),
                jsonb_build_array(jsonb_build_object('kind', 'patch', 'table', 'activity_series',
                                                     'id', tests.fx(p_row), 'changes', p_changes)))
$$;
grant execute on function tests.patch_sql(text, text, jsonb) to anon, authenticated;

create function tests.insert_sql(p_household text, p_row text, p_notes text) returns text
language sql stable
as $$
  select format('select public.apply_changes(%L, %L)', tests.fx(p_household),
                jsonb_build_array(jsonb_build_object('kind', 'insert', 'table', 'activity_series',
                  'row', jsonb_build_object('id', tests.fx(p_row), 'household_id', tests.fx(p_household),
                                            'activity_id', tests.fx('eislaufen'),
                                            'rule', '{"type": "weekly", "every": 1, "weekdays": [3]}'::jsonb,
                                            'starts_on', '2026-12-09', 'slot_id', tests.fx('slot'),
                                            'notes', p_notes))))
$$;
grant execute on function tests.insert_sql(text, text, text) to anon, authenticated;

insert into fx (key, id) values
  ('enrico', tests.create_user('enrico@example.com', 'Enrico')),
  ('ben', tests.create_user('ben@example.com', 'Ben'));
insert into fx (key, id) values
  ('home', tests.create_household('Enrico & Nadja', array[tests.fx('enrico')])),
  ('other', tests.create_household('B', array[tests.fx('ben')]));
insert into fx (key) values ('slot'), ('eislaufen'), ('series'), ('weekly');

update public.households
set meal_slots = jsonb_build_array(jsonb_build_object('id', tests.fx('slot'), 'name', 'Abend', 'sort', 0))
where id = tests.fx('home');
insert into public.activities (id, household_id, name, name_key, created_by) values
  (tests.fx('eislaufen'), tests.fx('home'), 'Eislaufen', 'eislaufen', tests.fx('enrico'));
insert into public.activity_series (id, household_id, activity_id, rule, starts_on, slot_id, note) values
  (tests.fx('series'), tests.fx('home'), tests.fx('eislaufen'), '{"type": "weekly", "every": 1, "weekdays": [3]}',
   '2026-12-02', tests.fx('slot'), 'Halle');

select has_column('public', 'activity_series', 'notes', 'REQ-002: a series has a Notiz');

select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.insert_sql('home', 'weekly', 'Schlittschuhe schleifen'),
  'AC-007: "Eislaufen" becomes a series with the Notiz "Schlittschuhe schleifen"');
select is((select notes from public.activity_series where id = tests.fx('weekly')), 'Schlittschuhe schleifen',
  'AC-007: … the series stores it');
select lives_ok(tests.patch_sql('home', 'series', jsonb_build_object('notes', E'Handschuhe\n- Mütze')),
  'AC-008: "Serie bearbeiten" changes the Notiz, several lines');
select is((select note from public.activity_series where id = tests.fx('series')), 'Halle',
  'AC-008: the Zusatz stays as it was');
select lives_ok(tests.patch_sql('home', 'series', '{"notes": null}'),
  'AC-008: the Notiz can be removed');
select throws_ok(tests.patch_sql('home', 'series', jsonb_build_object('notes', repeat('a', 20001))),
  '23514', null, 'AC-010: more than 20 000 characters are rejected (spec 0162, REQ-004)');
select throws_ok(tests.patch_sql('home', 'series', jsonb_build_object('notes', E'a\u202Eb')),
  '23514', null, 'AC-010: a direction-changing character is rejected');
select throws_ok(tests.patch_sql('home', 'series', '{"notes": ""}'),
  '23514', null, 'AC-010: an empty Notiz is stored as null by the app, never as ""');

select tests.authenticate_as(tests.fx('ben'));
select throws_ok(tests.patch_sql('home', 'series', '{"notes": "fremd"}'),
  '42501', 'not_member', 'AC-010: a member of another household cannot write the Notiz');

select tests.authenticate_as_anon();
select throws_ok(tests.patch_sql('home', 'series', '{"notes": "anonym"}'),
  '42501', null, 'AC-010: a signed-out caller cannot write the Notiz');

select * from finish();
rollback;
