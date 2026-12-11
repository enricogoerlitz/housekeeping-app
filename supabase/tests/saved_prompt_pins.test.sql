-- Spec 0146: saved_prompt_pins, one pin per member and prompt. Each member reads, sets and removes
-- only her own pins (RLS member_id = auth.uid()); set_saved_prompt_pin finds the prompt under RLS.
-- Negative tests: foreign household, signed out, another member's pin, invalid input; a deleted
-- prompt takes its pins along (with tombstones); sync_pull sends only the caller's pins.
begin;
\ir _helpers.psql
select plan(33);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
grant execute on function tests.fx(text) to anon, authenticated;
create function tests.pin_sql(p_prompt text, p_pinned boolean) returns text language sql stable
as $$ select format('select public.set_saved_prompt_pin(%L, %L)', tests.fx(p_prompt), p_pinned) $$;
grant execute on function tests.pin_sql(text, boolean) to anon, authenticated;
create function tests.pins_of(p_member text) returns int language sql stable
as $$ select count(*)::int from public.saved_prompt_pins where member_id = tests.fx(p_member) $$;
grant execute on function tests.pins_of(text) to anon, authenticated;
create temp table pulled (r jsonb) on commit drop;
grant select, insert on pulled to authenticated;
create temp table first_pin (at timestamptz) on commit drop;
grant select, insert on first_pin to authenticated;

insert into fx (key, id) values
  ('enrico', tests.create_user('enrico@example.com', 'Enrico')),
  ('nadja', tests.create_user('nadja@example.com', 'Nadja')),
  ('ben', tests.create_user('ben@example.com', 'Ben'));
insert into fx (key, id) values
  ('home', tests.create_household('Enrico & Nadja', array[tests.fx('enrico'), tests.fx('nadja')])),
  ('other', tests.create_household('B', array[tests.fx('ben')]));
insert into fx (key) values ('sort'), ('rest'), ('foreign'), ('nothing');
insert into public.saved_prompts (id, household_id, author_id, title, prompt) values
  (tests.fx('sort'), tests.fx('home'), tests.fx('nadja'), 'Einkauf sortieren', 'Sortiere die Liste'),
  (tests.fx('rest'), tests.fx('home'), tests.fx('enrico'), 'Resteessen', 'Was kochen wir aus Resten?'),
  (tests.fx('foreign'), tests.fx('other'), tests.fx('ben'), 'Fremd', 'Geheim');

-- ---------- REQ-002: a member pins any prompt of her household ----------
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.pin_sql('sort', true), 'AC-006: Enrico pins Nadja''s prompt');
select is(tests.pins_of('enrico'), 1, 'AC-006: Enrico reads his pin');
insert into first_pin select created_at from public.saved_prompt_pins where prompt_id = tests.fx('sort');
select lives_ok(tests.pin_sql('sort', true), 'Decision 5: pinning again is harmless');
select is((select created_at from public.saved_prompt_pins where prompt_id = tests.fx('sort')),
  (select at from first_pin), 'Decision 5: pinning again keeps the time of the first pin');
select lives_ok(tests.pin_sql('rest', true), 'AC-006: Enrico pins his own prompt');
select throws_ok(format('update public.saved_prompt_pins set member_id = %L', tests.fx('nadja')),
  '42501', null, 'Decision 4: a pin cannot be updated');
select throws_ok(
  format('insert into public.saved_prompt_pins (household_id, prompt_id, member_id) values (%L, %L, %L)',
    tests.fx('other'), tests.fx('sort'), tests.fx('enrico')),
  '42501', null, 'AC-013: no pin in a foreign household, not even with a prompt of the own one');

-- ---------- REQ-003: pins are per person ----------
select tests.authenticate_as(tests.fx('nadja'));
select is((select count(*)::int from public.saved_prompt_pins), 0, 'AC-010: Nadja reads none of Enrico''s pins');
select is(tests.affected(format('delete from public.saved_prompt_pins where member_id = %L', tests.fx('enrico'))),
  0, 'AC-013: Nadja cannot remove Enrico''s pin');
select throws_ok(
  format('insert into public.saved_prompt_pins (household_id, prompt_id, member_id) values (%L, %L, %L)',
    tests.fx('home'), tests.fx('rest'), tests.fx('enrico')),
  '42501', null, 'AC-013: Nadja cannot pin for Enrico');
select lives_ok(tests.pin_sql('sort', true), 'AC-010: Nadja pins the same prompt for herself');
select is((select count(*)::int from public.saved_prompt_pins), 1, 'AC-010: Nadja reads only her own pin');
select lives_ok(tests.pin_sql('rest', false), 'Decision 5: removing a pin she never set does nothing');
select is(tests.pins_of('enrico'), 0, 'AC-013: … and leaves Enrico''s pin alone (invisible to her)');

select tests.authenticate_as(tests.fx('enrico'));
select is(tests.pins_of('enrico'), 2, 'AC-010: Enrico''s two pins stay');
insert into pulled select public.sync_pull(jsonb_build_object('households',
  jsonb_build_object(tests.fx('home'), '{"full": true}'::jsonb)));
select is(
  (select jsonb_agg(e ->> 'member_id') from pulled,
     jsonb_array_elements(r -> 'households' -> tests.fx('home')::text -> 'rows' -> 'saved_prompt_pins') e),
  jsonb_build_array(tests.fx('enrico'), tests.fx('enrico')),
  'AC-010: sync_pull sends Enrico only his own pins');

-- ---------- AC-013: foreign household and signed out ----------
select tests.authenticate_as(tests.fx('ben'));
select is((select count(*)::int from public.saved_prompt_pins where household_id = tests.fx('home')), 0,
  'AC-013: a member of another household reads no pins');
select throws_ok(tests.pin_sql('sort', true), 'P0002', null,
  'AC-013: a member of another household cannot pin a prompt of it');
select is(tests.affected(format('delete from public.saved_prompt_pins where household_id = %L', tests.fx('home'))),
  0, 'AC-013: a member of another household removes nothing');
select throws_ok(
  format('insert into public.saved_prompt_pins (household_id, prompt_id, member_id) values (%L, %L, %L)',
    tests.fx('home'), tests.fx('sort'), tests.fx('ben')),
  '42501', null, 'AC-013: a member of another household cannot insert a pin there');

select tests.authenticate_as_anon();
select throws_ok('select * from public.saved_prompt_pins', '42501', null, 'AC-013: signed out reads nothing');
select throws_ok(tests.pin_sql('sort', true), '42501', null, 'AC-013: signed out cannot pin');

-- ---------- AC-014: invalid input ----------
select tests.authenticate_as(tests.fx('enrico'));
select throws_ok(tests.pin_sql('sort', null), '22023', null, 'AC-014: pinned must be true or false');
select throws_ok(tests.pin_sql('nothing', true), 'P0002', null, 'AC-014: an id that is no prompt is refused');
select throws_ok(tests.pin_sql('foreign', true), 'P0002', null, 'AC-013: a prompt of a foreign household is refused');

-- ---------- REQ-002: unpin leaves a tombstone ----------
select lives_ok(tests.pin_sql('rest', false), 'AC-007: Enrico removes his pin');
select is(tests.pins_of('enrico'), 1, 'AC-007: the pin is gone');
select is(
  (select count(*)::int from public.deleted_records
   where table_name = 'saved_prompt_pins' and record_id = tests.fx('rest') || ':' || tests.fx('enrico')),
  1, 'AC-007: removing leaves a tombstone prompt_id:member_id');

select tests.authenticate_as(tests.fx('nadja'));
select is(
  (select count(*)::int from public.deleted_records
   where table_name = 'saved_prompt_pins' and record_id = tests.fx('rest') || ':' || tests.fx('enrico')),
  1, 'Entscheidung 4: a co-member sees the tombstone of a removed pin (ids only, accepted)');
select tests.authenticate_as(tests.fx('enrico'));

-- ---------- AC-012: deleting the prompt takes every pin along ----------
select is(tests.affected(format('delete from public.saved_prompts where id = %L', tests.fx('sort'))), 1,
  'AC-012: Enrico deletes the pinned prompt');
select tests.clear_authentication();
select is((select count(*)::int from public.saved_prompt_pins where prompt_id = tests.fx('sort')), 0,
  'AC-012: both pins went with the prompt');
select is(
  (select count(*)::int from public.deleted_records
   where table_name = 'saved_prompt_pins' and record_id like tests.fx('sort') || ':%'),
  2, 'AC-012: each pin leaves a tombstone, so every device drops it');

select tests.authenticate_as(tests.fx('ben'));
select is((select count(*)::int from public.deleted_records where table_name = 'saved_prompt_pins'), 0,
  'AC-013: a member of another household does not see the tombstones');

select * from finish();
rollback;
