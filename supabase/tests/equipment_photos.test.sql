-- Spec 0134 "Sport: Gerät per Foto": equipment.image_path (Gerätebild) and source_photo_path
-- (Ausgangsfoto), written only through set_equipment_photos; the files under
-- <household>/equipment/<device>/<uuid>.jpg of household-media, and the nightly sweep.
-- Negative tests: foreign household, signed out, invalid paths, direct writes.
begin;
\ir _helpers.psql
select plan(37);
-- Storage refuses direct SQL deletes unless this is set (the Storage API sets it for its own).
select set_config('storage.allow_delete_query', 'true', true);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
grant execute on function tests.fx(text) to anon, authenticated;

-- <household>/equipment/<device>/<uuid>.jpg as the app builds it; p_file is a readable stand-in.
create function tests.media(p_household text, p_row text, p_file text) returns text language sql stable
as $$ select tests.fx(p_household) || '/equipment/' || tests.fx(p_row) || '/' || md5(p_file)::uuid || '.jpg' $$;
create function tests.thumb(p_photo text) returns text language sql immutable
as $$ select regexp_replace(p_photo, '\.jpg$', '.thumb.jpg') $$;
create function tests.upload_sql(p_name text) returns text language sql stable
as $$ select format('insert into storage.objects (bucket_id, name, metadata) values (%L, %L, %L)',
                    'household-media', p_name, '{"mimetype": "image/jpeg", "size": 30000}') $$;
create function tests.set_sql(p_household text, p_row text, p_image text, p_source text) returns text
language sql stable
as $$ select format('select public.set_equipment_photos(%L, %L, %L, %L)',
                    tests.fx(p_household), tests.fx(p_row), p_image, p_source) $$;
grant execute on function tests.media(text, text, text), tests.thumb(text), tests.upload_sql(text),
  tests.set_sql(text, text, text, text) to anon, authenticated;
create function tests.store(p_name text, p_created_at timestamptz) returns void language sql
as $$ insert into storage.objects (bucket_id, name, created_at, metadata)
      values ('household-media', p_name, p_created_at, '{"mimetype": "image/jpeg", "size": 1000}') $$;
create function tests.now() returns timestamptz language sql immutable
as $$ select '2026-12-12 02:30:00+00'::timestamptz $$;

insert into fx (key, id) values
  ('enrico', tests.create_user('enrico@example.com', 'Enrico')),
  ('ben', tests.create_user('ben@example.com', 'Ben'));
insert into fx (key, id) values
  ('home', tests.create_household('Sport0134 Zuhause', array[tests.fx('enrico')])),
  ('other', tests.create_household('Sport0134 B', array[tests.fx('ben')]));
insert into fx (key, id) values
  ('press', (select id from public.equipment where household_id = tests.fx('home') and name_key = 'beinpresse 45°')),
  ('lat', (select id from public.equipment where household_id = tests.fx('home') and name_key = 'latzug')),
  ('other_press',
   (select id from public.equipment where household_id = tests.fx('other') and name_key = 'beinpresse 45°'));

select has_column('public', 'equipment', 'image_path', 'REQ-003: a device has its Gerätebild');
select has_column('public', 'equipment', 'source_photo_path', 'REQ-003: … and its Ausgangsfoto');

-- ===================== set_equipment_photos (AC-019, AC-020) =====================
-- An old updated_at (trigger off for the fixture), so the RPC's new one shows.
alter table public.equipment disable trigger equipment_set_timestamps;
update public.equipment set updated_at = '2026-01-01 00:00:00+00' where id = tests.fx('press');
alter table public.equipment enable trigger equipment_set_timestamps;
select tests.authenticate_as(tests.fx('enrico'));
select is(
  public.set_equipment_photos(tests.fx('home'), tests.fx('press'),
    tests.media('home', 'press', 'bild1'), tests.media('home', 'press', 'foto1')),
  jsonb_build_object('image_path', null, 'source_photo_path', null),
  'AC-019: a member sets Bild and Ausgangsfoto of her device; the answer names the previous (none)');
select is(
  (select jsonb_build_object('image', image_path, 'source', source_photo_path) from public.equipment
   where id = tests.fx('press')),
  jsonb_build_object('image', tests.media('home', 'press', 'bild1'), 'source', tests.media('home', 'press', 'foto1')),
  'AC-019: … and the device names both');
select is(
  public.set_equipment_photos(tests.fx('home'), tests.fx('press'),
    tests.media('home', 'press', 'bild2'), tests.media('home', 'press', 'foto1')),
  jsonb_build_object('image_path', tests.media('home', 'press', 'bild1'),
                     'source_photo_path', tests.media('home', 'press', 'foto1')),
  'AC-011: "Neu erzeugen" replaces the Bild and gets the old paths back');
select tests.clear_authentication();
select is((select updated_at from public.equipment where id = tests.fx('press')), now(),
  'REQ-005: the server sets updated_at, so the change reaches the other devices');
select tests.authenticate_as(tests.fx('enrico'));
select throws_ok(tests.set_sql('home', 'press', tests.media('other', 'press', 'x'), null),
  '23514', null, 'AC-020: a path of another household is refused');
select throws_ok(tests.set_sql('home', 'press', tests.media('home', 'lat', 'x'), null),
  '23514', null, 'AC-020: a path of another device is refused');
select throws_ok(tests.set_sql('home', 'press', null, tests.thumb(tests.media('home', 'press', 'x'))),
  '23514', null, 'AC-020: a preview is never the Ausgangsfoto');
select throws_ok(
  tests.set_sql('home', 'press', replace(tests.media('home', 'press', 'x'), '/equipment/', '/recipes/'), null),
  '23514', null, 'AC-020: a path of another folder is refused');
select throws_ok(tests.set_sql('home', 'press', '../../etwas.jpg', null),
  '23514', null, 'AC-020: any other text is refused');
select throws_ok(format('select public.set_equipment_photos(%L, %L, null, null)', tests.fx('home'), gen_random_uuid()),
  'P0002', 'row_not_found', 'AC-020: an unknown device is refused');
select throws_ok(tests.set_sql('home', 'other_press', null, null),
  'P0002', 'row_not_found', 'AC-021: a device of another household is unknown, also with the own household');
select throws_ok(format($$ update public.equipment set image_path = %L where id = %L $$,
                        tests.media('home', 'press', 'z'), tests.fx('press')),
  '42501', null, 'AC-021: a member cannot write image_path directly');
select throws_ok(
  format($$ select public.apply_changes(%L, %L) $$, tests.fx('home'), jsonb_build_array(jsonb_build_object(
    'kind', 'patch', 'table', 'equipment', 'id', tests.fx('press'),
    'changes', jsonb_build_object('source_photo_path', tests.media('home', 'press', 'z'))))),
  '22023', 'invalid_change', 'AC-021: … nor through apply_changes');
select tests.clear_authentication();
select is(
  (select image_path from public.equipment where id = tests.fx('press')), tests.media('home', 'press', 'bild2'),
  'AC-020: the refused calls changed nothing');

select tests.authenticate_as(tests.fx('ben'));
select throws_ok(tests.set_sql('home', 'press', null, null),
  '42501', 'not_member', 'AC-021: a member of another household cannot set the paths');
select is(tests.affected(format('select 1 from public.equipment where id = %L', tests.fx('press'))), 0,
  'AC-021: … nor see the device');
select tests.authenticate_as_anon();
select throws_ok(tests.set_sql('home', 'press', null, null),
  '42501', null, 'AC-021: a signed-out caller cannot call set_equipment_photos');
select tests.clear_authentication();
select is(
  (select jsonb_build_object('image', image_path, 'source', source_photo_path) from public.equipment
   where id = tests.fx('press')),
  jsonb_build_object('image', tests.media('home', 'press', 'bild2'), 'source', tests.media('home', 'press', 'foto1')),
  'AC-021: Ben and the signed-out caller changed nothing');

-- ===================== Storage (REQ-005, AC-021) =====================
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.upload_sql(tests.media('home', 'press', 'bild2')),
  'REQ-005 household-media: a member uploads the Gerätebild into her household''s folder');
select lives_ok(tests.upload_sql(tests.thumb(tests.media('home', 'press', 'bild2'))),
  'REQ-005 household-media: … and its preview');
select is(tests.affected(format('select 1 from storage.objects where name = %L', tests.media('home', 'press', 'bild2'))),
  1, 'REQ-005 household-media: … and reads it');
select throws_ok(tests.upload_sql(tests.media('other', 'other_press', 'fremd')),
  '42501', null, 'AC-021 household-media: a device file into another household''s folder is refused');
select throws_ok(
  tests.upload_sql(replace(tests.media('home', 'press', 'zz'), '/equipment/', '/equipments/')),
  '42501', null, 'household-media: a folder the app never builds is refused');
select tests.authenticate_as(tests.fx('ben'));
select is(tests.affected(format('select 1 from storage.objects where name = %L', tests.media('home', 'press', 'bild2'))),
  0, 'AC-021 household-media: a member of another household cannot read the Gerätebild');
select throws_ok(tests.upload_sql(tests.media('home', 'press', 'ben')),
  '42501', null, 'AC-021 household-media: … nor upload into that folder');
select is(tests.affected(format('delete from storage.objects where name = %L', tests.media('home', 'press', 'bild2'))),
  0, 'AC-021 household-media: … nor delete the Gerätebild');
select tests.authenticate_as_anon();
select is(tests.affected(format('select 1 from storage.objects where name = %L', tests.media('home', 'press', 'bild2'))),
  0, 'AC-021 household-media: a signed-out caller cannot read it');
select throws_ok(tests.upload_sql(tests.media('home', 'press', 'anon')),
  '42501', null, 'AC-021 household-media: … nor upload into the folder');
select is(tests.affected(format('delete from storage.objects where name = %L', tests.media('home', 'press', 'bild2'))),
  0, 'AC-021 household-media: … nor delete the Gerätebild');
select tests.clear_authentication();
select is((select count(*)::int from storage.objects where name = tests.media('home', 'press', 'bild2')),
  1, 'AC-021 household-media: the Gerätebild is still there');

-- ===================== The nightly sweep (AC-022) =====================
update storage.objects set created_at = tests.now() - interval '2 days'
where name in (tests.media('home', 'press', 'bild2'), tests.thumb(tests.media('home', 'press', 'bild2')));
select tests.store(tests.media('home', 'press', 'foto1'), tests.now() - interval '2 days');
select tests.store(tests.media('home', 'press', 'bild1'), tests.now() - interval '2 days');
select tests.store(tests.thumb(tests.media('home', 'press', 'bild1')), tests.now() - interval '2 days');

select ok(tests.media('home', 'press', 'bild2') not in (select private.media_orphans(tests.now())),
  'AC-022 media_orphans: the Gerätebild a device names stays');
select ok(tests.thumb(tests.media('home', 'press', 'bild2')) not in (select private.media_orphans(tests.now())),
  'AC-022 media_orphans: … with its preview');
select ok(tests.media('home', 'press', 'foto1') not in (select private.media_orphans(tests.now())),
  'AC-022 media_orphans: the Ausgangsfoto a device names stays');
select ok(tests.media('home', 'press', 'bild1') in (select private.media_orphans(tests.now())),
  'AC-022 media_orphans: the replaced Bild nobody names goes');
select ok(tests.thumb(tests.media('home', 'press', 'bild1')) in (select private.media_orphans(tests.now())),
  'AC-022 media_orphans: … and its preview with it');

select * from finish();
rollback;
