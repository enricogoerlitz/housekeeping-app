-- Spec 0238: PDFs at a calendar entry. meal_plan_entry_files is read by the household's members and
-- written only through attach_entry_file and remove_entry_file; the files are in the private bucket
-- household-documents under <household>/entries/<entry>/<file id>.pdf. Negative tests: foreign
-- household, signed out, foreign entry, no file, an eleventh file, invalid names.
begin;
\ir _helpers.psql
select plan(74);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
grant execute on function tests.fx(text) to anon, authenticated;

create function tests.pdf(p_household text, p_entry text, p_file text) returns text language sql stable
as $$ select tests.fx(p_household) || '/entries/' || tests.fx(p_entry) || '/' || md5(p_file)::uuid || '.pdf' $$;
create function tests.store(p_name text, p_created_at timestamptz default now(), p_size int default 1000) returns void language sql
as $$ insert into storage.objects (bucket_id, name, created_at, metadata)
      values ('household-documents', p_name, p_created_at, jsonb_build_object('mimetype', 'application/pdf', 'size', p_size)) $$;
create function tests.upload_sql(p_name text) returns text language sql stable
as $$ select format('insert into storage.objects (bucket_id, name, metadata) values (%L, %L, %L)',
                    'household-documents', p_name, '{"mimetype": "application/pdf", "size": 1000}') $$;
create function tests.attach_sql(p_household text, p_entry text, p_file text, p_name text default 'Ticket.pdf')
returns text language sql stable
as $$ select format('select public.attach_entry_file(%L, %L, %L, %L)',
                    tests.fx(p_household), tests.fx(p_entry), md5(p_file)::uuid, p_name) $$;
create function tests.remove_sql(p_household text, p_file text) returns text language sql stable
as $$ select format('select public.remove_entry_file(%L, %L)', tests.fx(p_household), md5(p_file)::uuid) $$;
create function tests.names(p_entry text) returns text[] language sql stable
as $$ select coalesce(array_agg(name order by name), '{}') from public.meal_plan_entry_files where entry_id = tests.fx(p_entry) $$;
create function tests.now() returns timestamptz language sql immutable
as $$ select '2026-12-31 02:30:00+00'::timestamptz $$;
grant execute on function tests.pdf(text, text, text), tests.upload_sql(text), tests.attach_sql(text, text, text, text),
  tests.remove_sql(text, text), tests.names(text) to anon, authenticated;

insert into fx (key, id) values
  ('enrico', tests.create_user('enrico@example.com', 'Enrico')),
  ('nadja', tests.create_user('nadja@example.com', 'Nadja')),
  ('ben', tests.create_user('ben@example.com', 'Ben'));
insert into fx (key, id) values
  ('home', tests.create_household('Enrico & Nadja', array[tests.fx('enrico'), tests.fx('nadja')])),
  ('wg', tests.create_household('WG', array[tests.fx('ben')]));
insert into fx (key) values ('slot'), ('wg_slot'), ('kino'), ('voll'), ('wg_entry'), ('lasagne'), ('kochen'), ('gone'),
  ('enzo'), ('essen'), ('bouldern'), ('klettern');
update public.households
set meal_slots = jsonb_build_array(jsonb_build_object('id', tests.fx('slot'), 'name', 'Abend', 'sort', 0))
where id = tests.fx('home');
update public.households
set meal_slots = jsonb_build_array(jsonb_build_object('id', tests.fx('wg_slot'), 'name', 'Abend', 'sort', 0))
where id = tests.fx('wg');
insert into public.recipes (id, household_id, title) values (tests.fx('lasagne'), tests.fx('home'), 'Lasagne');
insert into public.meal_plan_entries (id, household_id, date, slot_id, kind, text) values
  (tests.fx('kino'), tests.fx('home'), current_date + 1, tests.fx('slot'), 'text', 'Kino'),
  (tests.fx('voll'), tests.fx('home'), current_date + 1, tests.fx('slot'), 'text', 'Messe'),
  (tests.fx('wg_entry'), tests.fx('wg'), current_date + 1, tests.fx('wg_slot'), 'text', 'Konzert');
insert into public.meal_plan_entries (id, household_id, date, slot_id, kind, recipe_id)
values (tests.fx('kochen'), tests.fx('home'), current_date + 1, tests.fx('slot'), 'recipe', tests.fx('lasagne'));
insert into public.restaurants (id, household_id, name) values (tests.fx('enzo'), tests.fx('home'), 'Enzo');
insert into public.activities (id, household_id, name, name_key) values (tests.fx('bouldern'), tests.fx('home'), 'Bouldern', 'bouldern');
insert into public.meal_plan_entries (id, household_id, date, slot_id, kind, restaurant_id)
values (tests.fx('essen'), tests.fx('home'), current_date + 1, tests.fx('slot'), 'restaurant', tests.fx('enzo'));
insert into public.meal_plan_entries (id, household_id, date, slot_id, kind, activity_id)
values (tests.fx('klettern'), tests.fx('home'), current_date + 1, tests.fx('slot'), 'activity', tests.fx('bouldern'));

-- ===================== The bucket =====================
select results_eq(
  $$ select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'household-documents' $$,
  $$ values (false, 10485760::bigint, array['application/pdf']) $$,
  'AC-003: household-documents is private, for PDFs up to 10 MiB');

select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.upload_sql(tests.pdf('home', 'kino', 'ticket')), 'AC-001: a member uploads a PDF of her household');
select is((select count(*)::int from storage.objects where bucket_id = 'household-documents'), 1, 'AC-001: … and reads it');
select throws_ok(tests.upload_sql(tests.pdf('wg', 'wg_entry', 'fremd')), '42501', null,
  'Risiken: no upload into another household''s folder');
select throws_ok(tests.upload_sql(tests.fx('home') || '/entries/x/y.pdf'), '42501', null,
  'Risiken: a name of another shape is refused, not a cast error');
select throws_ok(tests.upload_sql(replace(tests.pdf('home', 'kino', 'html'), '.pdf', '.html')), '42501', null,
  'Risiken: … also with another ending');
select is(tests.affected(format('update storage.objects set name = %L where name = %L',
    tests.pdf('home', 'voll', 'ticket'), tests.pdf('home', 'kino', 'ticket'))), 0,
  'Risiken: a stored PDF is never overwritten or moved');
select tests.authenticate_as(tests.fx('ben'));
select is((select count(*)::int from storage.objects where bucket_id = 'household-documents'), 0,
  'Risiken: another household sees no PDF');
select set_config('storage.allow_delete_query', 'true', true);
select is(tests.affected('delete from storage.objects where bucket_id = ''household-documents'''), 0,
  'Risiken: … and deletes none');
select tests.authenticate_as_anon();
select is((select count(*)::int from storage.objects where bucket_id = 'household-documents'), 0,
  'Risiken: signed out nobody sees a PDF');
select throws_ok(tests.upload_sql(tests.pdf('home', 'kino', 'anonym')), '42501', null, 'Risiken: … or uploads one');

-- ===================== Attaching (AC-001, AC-003, AC-004) =====================
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.attach_sql('home', 'kino', 'ticket', 'Kino Ticket.pdf'), 'AC-001: the PDF is attached');
select results_eq(
  format('select household_id, name, size_bytes from public.meal_plan_entry_files where entry_id = %L', tests.fx('kino')),
  format('values (%L::uuid, ''Kino Ticket.pdf'', 1000)', tests.fx('home')),
  'AC-001: its name and the size of the stored file are at the entry');
select lives_ok(tests.attach_sql('home', 'kino', 'ticket', 'Kino Ticket.pdf'),
  'AC-004: attaching again after a lost answer is not an error');
select is(tests.names('kino'), array['Kino Ticket.pdf'], 'AC-004: … and adds nothing');
select throws_ok(tests.attach_sql('home', 'voll', 'ticket'), 'P0002', 'file_not_found',
  'Risiken: the same file at another entry has no stored file there');
select throws_ok(tests.attach_sql('home', 'kino', 'nie hochgeladen'), 'P0002', 'file_not_found',
  'AC-004: no name without a file');
select throws_ok(tests.attach_sql('home', 'gone', 'ticket'), 'P0002', 'entry_not_found',
  'AC-004: nor at an entry that is gone');
select throws_ok(tests.attach_sql('home', 'wg_entry', 'ticket'), 'P0002', 'entry_not_found',
  'Risiken: nor at an entry of another household');
select lives_ok(tests.upload_sql(tests.pdf('home', 'kino', 'namen')), 'a second file');
select throws_ok(tests.attach_sql('home', 'kino', 'namen', ''), '23514', null, 'Risiken: an empty name is refused');
select throws_ok(tests.attach_sql('home', 'kino', 'namen', repeat('a', 201)), '23514', null, 'Risiken: … a name over 200 characters');
select throws_ok(tests.attach_sql('home', 'kino', 'namen', E'a\u202Efdp.exe'), '23514', null,
  'Risiken: … and one with direction or control characters');

select tests.authenticate_as(tests.fx('nadja'));
select is(tests.names('kino'), array['Kino Ticket.pdf'], 'AC-001: Nadja sees it at the entry');

select tests.authenticate_as(tests.fx('ben'));
select is((select count(*)::int from public.meal_plan_entry_files), 0, 'Risiken: another household reads no row');
select throws_ok(tests.attach_sql('home', 'kino', 'namen'), '42501', 'not_member', 'Risiken: … attaches nothing');
select throws_ok(tests.remove_sql('home', 'ticket'), '42501', 'not_member', 'Risiken: … removes nothing');
select is((select public.remove_entry_file(tests.fx('wg'), md5('ticket')::uuid)), false,
  'Risiken: … also not under its own household');
select tests.authenticate_as_anon();
select throws_ok('select * from public.meal_plan_entry_files', '42501', null, 'Risiken: signed out nobody reads');
select throws_ok(tests.attach_sql('home', 'kino', 'namen'), '42501', null, 'Risiken: … attaches');
select throws_ok(tests.remove_sql('home', 'ticket'), '42501', null, 'Risiken: … or removes');

-- ===================== Only through the functions =====================
select tests.authenticate_as(tests.fx('enrico'));
select throws_ok(format('insert into public.meal_plan_entry_files (id, household_id, entry_id, name, size_bytes) values (%L, %L, %L, %L, 1)',
    gen_random_uuid(), tests.fx('home'), tests.fx('kino'), 'x.pdf'), '42501', null, 'Decision 1: no direct insert');
select throws_ok('update public.meal_plan_entry_files set name = ''x.pdf''', '42501', null, 'Decision 1: no direct update');
select throws_ok('delete from public.meal_plan_entry_files', '42501', null, 'Decision 1: no direct delete');
select throws_ok(format('select public.apply_changes(%L, %L)', tests.fx('home'), jsonb_build_array(jsonb_build_object(
    'kind', 'delete', 'table', 'meal_plan_entry_files', 'id', md5('ticket')::uuid))), '22023', 'invalid_change',
  'Decision 1: nor through apply_changes');

-- ===================== At most ten (AC-002) =====================
select tests.clear_authentication();
select tests.store(tests.pdf('home', 'voll', 'n' || i)) from generate_series(1, 11) i;
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(format('select public.attach_entry_file(%L, %L, md5(''n'' || i)::uuid, ''Messe '' || i || ''.pdf'') from generate_series(1, 10) i',
  tests.fx('home'), tests.fx('voll')), 'AC-002: ten PDFs fit');
select throws_ok(tests.attach_sql('home', 'voll', 'n11'), 'P0001', 'too_many_files', 'AC-002: the eleventh is refused');
select lives_ok(tests.attach_sql('home', 'voll', 'n10', 'Messe 10.pdf'), 'AC-002: attaching the tenth again is still fine');

-- ===================== Removing and "Rückgängig" (AC-013) =====================
select is((select public.remove_entry_file(tests.fx('home'), md5('ticket')::uuid)), true, 'AC-013: the PDF is removed');
select is(tests.names('kino'), '{}'::text[], 'AC-013: … it is gone');
select is((select count(*)::int from storage.objects where name = tests.pdf('home', 'kino', 'ticket')), 1,
  'AC-013: … its file stays for "Rückgängig"');
select is((select count(*)::int from public.deleted_records
           where table_name = 'meal_plan_entry_files' and record_id = md5('ticket')::uuid::text), 1,
  'AC-013: … the other devices learn of it');
select is((select public.remove_entry_file(tests.fx('home'), md5('ticket')::uuid)), false, 'AC-013: removing it twice is fine');
select lives_ok(tests.attach_sql('home', 'kino', 'ticket', 'Kino Ticket.pdf'), 'AC-013: "Rückgängig" attaches it again');

-- ===================== Deleting the entry and "Rückgängig" (AC-014) =====================
create temp table kept on commit drop as select * from public.meal_plan_entries where id = tests.fx('kino');
grant select on kept to authenticated;
select lives_ok(format('select public.apply_changes(%L, %L)', tests.fx('home'), jsonb_build_array(jsonb_build_object(
    'kind', 'delete', 'table', 'meal_plan_entries', 'id', tests.fx('kino')))), 'AC-014: the entry is deleted');
select is(tests.names('kino'), '{}'::text[], 'AC-014: … with its PDFs');
select tests.clear_authentication();
select is(array(select n from private.document_orphans(now() + interval '2 days') n where n = tests.pdf('home', 'kino', 'ticket')),
  '{}'::text[], 'AC-015: a PDF that "Rückgängig" can bring back is no orphan');
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(format('select public.apply_changes(%L, %L)', tests.fx('home'), jsonb_build_array(jsonb_build_object(
    'kind', 'insert', 'table', 'meal_plan_entries', 'row', (select jsonb_build_object('id', k.id, 'date', k.date,
      'slot_id', k.slot_id, 'kind', k.kind, 'text', k.text) from kept k)))), 'AC-014: "Rückgängig" puts the entry back');
select is(tests.names('kino'), array['Kino Ticket.pdf'], 'AC-014: … with its PDFs');

select tests.clear_authentication();
select tests.store(tests.pdf('home', 'kochen', 'rezept'));
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.attach_sql('home', 'kochen', 'rezept', 'Kochkurs.pdf'), 'AC-014: a PDF at a planned recipe');
select lives_ok(format('select public.delete_recipe(%L, current_date)', tests.fx('lasagne')), 'AC-014: the recipe goes with its entry');
select lives_ok(format('select public.restore_recipe(%L)', tests.fx('lasagne')), 'AC-014: "Rückgängig" brings the recipe back');
select is(tests.names('kochen'), array['Kochkurs.pdf'], 'AC-014: … the entry and its PDF too');
select tests.clear_authentication();
select tests.store(tests.pdf('home', 'essen', 'tisch'));
select tests.store(tests.pdf('home', 'klettern', 'halle'));
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.attach_sql('home', 'essen', 'tisch', 'Tisch.pdf'), 'AC-014: a PDF at a restaurant entry');
select lives_ok(format('select public.delete_restaurant(%L, current_date)', tests.fx('enzo')), 'AC-014: the restaurant goes');
select lives_ok(format('select public.restore_restaurant(%L)', tests.fx('enzo')), 'AC-014: … and comes back');
select is(tests.names('essen'), array['Tisch.pdf'], 'AC-014: … with the PDF of its entry');
select lives_ok(tests.attach_sql('home', 'klettern', 'halle', 'Halle.pdf'), 'AC-014: a PDF at an activity entry');
select lives_ok(format('select public.delete_activity(%L, current_date)', tests.fx('bouldern')), 'AC-014: the activity goes');
select lives_ok(format('select public.restore_activity(%L)', tests.fx('bouldern')), 'AC-014: … and comes back');
select is(tests.names('klettern'), array['Halle.pdf'], 'AC-014: … with the PDF of its entry');
select tests.clear_authentication();

-- ===================== The nightly sweep (AC-015) =====================
delete from storage.objects where bucket_id = 'household-documents' and name = tests.pdf('home', 'kino', 'namen');
update storage.objects set created_at = tests.now() - interval '3 days' where bucket_id = 'household-documents';
select tests.store(tests.pdf('home', 'gone', 'alt'), tests.now() - interval '25 hours');
select tests.store(tests.pdf('home', 'gone', 'neu'), tests.now() - interval '1 hour');
select is(array(select private.document_orphans(tests.now()) n order by n),
  array(select n from unnest(array[tests.pdf('home', 'gone', 'alt'), tests.pdf('home', 'voll', 'n11')]) n order by n),
  'AC-015: only PDFs without a row, older than a day, go');

-- Security check: "Rückgängig" of a removed PDF needs its file, however old the file is.
select tests.authenticate_as(tests.fx('enrico'));
select is(public.remove_entry_file(tests.fx('home'), md5('rezept')::uuid), true, 'AC-013: an old PDF is removed');
select tests.clear_authentication();
select is(array(select n from private.document_orphans(now()) n where n = tests.pdf('home', 'kochen', 'rezept')),
  '{}'::text[], 'AC-013, AC-015: … its file stays for "Rückgängig"');
select is(array(select n from private.document_orphans(now() + interval '25 hours') n where n = tests.pdf('home', 'kochen', 'rezept')),
  array[tests.pdf('home', 'kochen', 'rezept')], 'AC-015: … and goes a day later');
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.attach_sql('home', 'kochen', 'rezept', 'Kochkurs.pdf'), 'AC-013: "Rückgängig" works');
select tests.clear_authentication();

create function tests.set_sweep_vault() returns void language sql as $$
  delete from vault.secrets where name in ('media_sweep_secret', 'media_sweep_url');
  select vault.create_secret('test-sweep-secret', 'media_sweep_secret');
  select vault.create_secret('http://media-sweep.test/functions/v1/media-sweep', 'media_sweep_url'); $$;
select tests.set_sweep_vault();
create temp table queue_before on commit drop as select coalesce(max(id), 0) as id from net.http_request_queue;
select is(private.run_media_orphan_sweep(tests.now()), 2, 'AC-015: the nightly run hands over both');
select is((select convert_from(q.body, 'utf8')::jsonb -> 'documents' from net.http_request_queue q
           where q.id > (select id from queue_before)),
  (select jsonb_agg(n order by n) from private.document_orphans(tests.now()) n), 'AC-015: … as "documents"');
delete from storage.objects where bucket_id = 'household-documents'
  and name in (tests.pdf('home', 'gone', 'alt'), tests.pdf('home', 'voll', 'n11'));
insert into storage.objects (bucket_id, name, created_at) values
  ('household-media', tests.fx('home') || '/recipes/' || tests.fx('gone') || '/' || gen_random_uuid() || '.jpg', tests.now() - interval '3 days');
select is(private.run_media_orphan_sweep(tests.now()), 1, 'Risiken: a night without unused PDFs …');
select is((select convert_from(q.body, 'utf8')::jsonb ? 'documents' from net.http_request_queue q
           order by q.id desc limit 1), false, 'Risiken: … does not name them (an older media-sweep refuses unknown keys)');

-- ===================== Deleting the household (AC-016) =====================
select tests.store(tests.pdf('wg', 'wg_entry', 'konzert'));
select tests.authenticate_as(tests.fx('ben'));
select is(array(select public.begin_household_deletion(tests.fx('wg'))), array[tests.pdf('wg', 'wg_entry', 'konzert')],
  'AC-016: deleting a household names its PDFs');
select throws_ok(format('select public.delete_household(%L)', tests.fx('wg')), 'P0001', 'media_remaining',
  'AC-016: … and is refused while one is left');
select is(tests.affected(format('delete from storage.objects where name = %L', tests.pdf('wg', 'wg_entry', 'konzert'))), 1,
  'AC-016: the member deletes them');
select lives_ok(format('select public.delete_household(%L)', tests.fx('wg')), 'AC-016: … then the household goes');

select * from finish();
rollback;
