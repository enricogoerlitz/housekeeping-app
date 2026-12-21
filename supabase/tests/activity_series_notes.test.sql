-- Spec 0162, Entscheidung 4 (contract): the Notiz of a series (activity_series.notes, spec 0119) is
-- gone; every Notiz is a Notiz of one Termin (activity_series_notes, tested in
-- series_occurrence_notes.test.sql). Writing the old column is refused, the one-time move helpers
-- are gone, and app versions that still wrote it are below the minimum version.
begin;
\ir _helpers.psql
select plan(9);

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

select hasnt_column('public', 'activity_series', 'notes', 'Entscheidung 4: a series has no Notiz any more');
select hasnt_function('private', 'move_series_notes', 'Entscheidung 4: the one-time move is gone');
select hasnt_function('private', 'series_note_day', E'Entscheidung 4: … and its day helper');
select hasnt_function('private', 'series_rule_matches', E'Entscheidung 4: … and its rule helper');
select is(public.min_app_version(), '2026.12.14',
  'Entscheidung 4: 2026.12.14, the first release without the series Notiz, is the minimum version');

select tests.authenticate_as(tests.fx('enrico'));
select throws_ok(tests.insert_sql('home', 'weekly', 'Schlittschuhe schleifen'),
  '22023', 'invalid_change', 'Entscheidung 4: a new series with a Notiz is refused');
select throws_ok(tests.patch_sql('home', 'series', jsonb_build_object('notes', 'Handschuhe')),
  '22023', 'invalid_change', 'Entscheidung 4: a Notiz patched onto a series is refused');
select lives_ok(tests.patch_sql('home', 'series', jsonb_build_object('note', 'Eishalle')),
  'Entscheidung 4: the rest of the series is still written');
select is((select note from public.activity_series where id = tests.fx('series')), 'Eishalle',
  E'Entscheidung 4: … and stored');

select * from finish();
rollback;
