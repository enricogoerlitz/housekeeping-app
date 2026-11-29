-- Preview images (spec 0071, REQ-001, decision 4): next to a photo <uuid>.jpg lies its preview
-- <uuid>.thumb.jpg in the same folder of household-media. The same policies hold for it as for the
-- photo (a member reads and uploads it, nobody else), and the nightly sweep keeps a preview exactly
-- as long as it keeps its photo.
begin;
\ir _helpers.psql
select plan(16);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
grant execute on function tests.fx(text) to anon, authenticated;

-- <household>/<kind>/<row>/<uuid>.jpg as the app builds it; p_file is a readable stand-in.
create function tests.media(p_household text, p_kind text, p_row text, p_file text) returns text language sql stable
as $$ select tests.fx(p_household) || '/' || p_kind || '/' || tests.fx(p_row) || '/' || md5(p_file)::uuid || '.jpg' $$;
grant execute on function tests.media(text, text, text, text) to anon, authenticated;
-- The preview of a photo: <uuid>.thumb.jpg.
create function tests.thumb(p_photo text) returns text language sql immutable
as $$ select regexp_replace(p_photo, '\.jpg$', '.thumb.jpg') $$;
grant execute on function tests.thumb(text) to anon, authenticated;

create function tests.upload_sql(p_name text) returns text language sql stable
as $$ select format('insert into storage.objects (bucket_id, name, metadata) values (%L, %L, %L)',
                    'household-media', p_name, '{"mimetype": "image/jpeg", "size": 30000}') $$;
grant execute on function tests.upload_sql(text) to anon, authenticated;

-- An object as the Storage API writes it, created at p_created_at (as postgres).
create function tests.store(p_name text, p_created_at timestamptz) returns void language sql
as $$ insert into storage.objects (bucket_id, name, created_at, metadata)
      values ('household-media', p_name, p_created_at, '{"mimetype": "image/jpeg", "size": 1000}') $$;

create function tests.now() returns timestamptz language sql immutable
as $$ select '2026-11-30 02:30:00+00'::timestamptz $$;

insert into fx (key, id) values
  ('anna', tests.create_user('anna@example.com', 'Anna')),
  ('ben', tests.create_user('ben@example.com', 'Ben'));
insert into fx (key, id) values
  ('home_a', tests.create_household('A', array[tests.fx('anna')])),
  ('home_b', tests.create_household('B', array[tests.fx('ben')]));
insert into fx (key) values ('recipe_a'), ('recipe_b'), ('orphan_row'), ('gone_recipe'), ('video_recipe'), ('boulder');

-- ===================== Policies (REQ-001, Risiken) =====================
select tests.authenticate_as(tests.fx('anna'));
select lives_ok(
  tests.upload_sql(tests.thumb(tests.media('home_a', 'recipes', 'recipe_a', 'lasagne'))),
  'REQ-001 household-media: a member uploads the preview of a photo into her household''s folder');
select is(
  tests.affected(format('select 1 from storage.objects where name = %L',
                        tests.thumb(tests.media('home_a', 'recipes', 'recipe_a', 'lasagne')))), 1,
  'REQ-001 household-media: … and reads it');
select throws_ok(
  tests.upload_sql(tests.thumb(tests.media('home_b', 'recipes', 'recipe_b', 'fremd'))),
  '42501', null, 'Risiken household-media: a preview into another household''s folder is rejected');
select throws_ok(
  tests.upload_sql(regexp_replace(tests.media('home_a', 'recipes', 'recipe_a', 'x'), '\.jpg$', '.thumb.thumb.jpg')),
  '42501', null, 'household-media: a name the app never builds (.thumb.thumb.jpg) is rejected');
select throws_ok(
  tests.upload_sql(regexp_replace(tests.media('home_a', 'recipes', 'recipe_a', 'y'), '\.jpg$', '.small.jpg')),
  '42501', null, 'household-media: … as is any other suffix');

select tests.authenticate_as(tests.fx('ben'));
select is(
  tests.affected(format('select 1 from storage.objects where name = %L',
                        tests.thumb(tests.media('home_a', 'recipes', 'recipe_a', 'lasagne')))), 0,
  'Risiken household-media: a member of another household cannot read the preview');
select tests.authenticate_as_anon();
select is(
  tests.affected(format('select 1 from storage.objects where name = %L',
                        tests.thumb(tests.media('home_a', 'recipes', 'recipe_a', 'lasagne')))), 0,
  'Risiken household-media: a signed-out caller cannot read the preview');
select tests.clear_authentication();

-- A row's photo_path never names a preview (the photo_path checks stay as they are).
select throws_ok(
  format('insert into public.recipes (household_id, title, photo_path) values (%L, %L, %L)',
         tests.fx('home_a'), 'Vorschau', tests.thumb(tests.media('home_a', 'recipes', 'recipe_a', 'z'))),
  '23514', null, 'household-media: a recipe cannot point at a preview as its photo');

-- ===================== The nightly sweep (REQ-001, Risiken) =====================
insert into public.recipes (id, household_id, title, photo_path)
values (tests.fx('recipe_a'), tests.fx('home_a'), 'Lasagne', tests.media('home_a', 'recipes', 'recipe_a', 'lasagne'));
insert into public.activities (id, household_id, name, name_key, photo_path)
values (tests.fx('boulder'), tests.fx('home_a'), 'Bouldern', 'bouldern', tests.media('home_a', 'activities', 'boulder', 'wand'));
insert into public.recipes (id, household_id, title, videos)
values (tests.fx('video_recipe'), tests.fx('home_a'), 'Video',
        jsonb_build_array(jsonb_build_object(
          'path', tests.fx('home_a') || '/recipes/' || tests.fx('video_recipe') || '/' || gen_random_uuid() || '.mp4',
          'poster', tests.media('home_a', 'recipes', 'video_recipe', 'poster'))));
insert into private.deletions (household_id, kind, target_id, deleted_by, deleted_at, snapshot)
values (tests.fx('home_a'), 'recipe', tests.fx('gone_recipe'), tests.fx('anna'), tests.now() - interval '1 minute',
        jsonb_build_object('recipe', jsonb_build_object('id', tests.fx('gone_recipe'),
                                                        'photo_path', tests.media('home_a', 'recipes', 'gone_recipe', 'torte'))));

-- Anna uploaded it above; it is two days old now.
update storage.objects set created_at = tests.now() - interval '2 days'
where name = tests.thumb(tests.media('home_a', 'recipes', 'recipe_a', 'lasagne'));
select tests.store(tests.thumb(tests.media('home_a', 'activities', 'boulder', 'wand')), tests.now() - interval '2 days');
select tests.store(tests.thumb(tests.media('home_a', 'recipes', 'video_recipe', 'poster')), tests.now() - interval '2 days');
select tests.store(tests.thumb(tests.media('home_a', 'recipes', 'gone_recipe', 'torte')), tests.now() - interval '2 days');
select tests.store(tests.media('home_a', 'recipes', 'orphan_row', 'alt'), tests.now() - interval '2 days');
select tests.store(tests.thumb(tests.media('home_a', 'recipes', 'orphan_row', 'alt')), tests.now() - interval '2 days');
select tests.store(tests.thumb(tests.media('home_a', 'recipes', 'orphan_row', 'jung')), tests.now() - interval '1 hour');

select ok(tests.thumb(tests.media('home_a', 'recipes', 'recipe_a', 'lasagne')) not in (select private.media_orphans(tests.now())),
  'REQ-001 media_orphans: the preview of a recipe''s photo stays');
select ok(tests.thumb(tests.media('home_a', 'activities', 'boulder', 'wand')) not in (select private.media_orphans(tests.now())),
  'REQ-001 media_orphans: the preview of an activity''s photo stays');
select ok(tests.thumb(tests.media('home_a', 'recipes', 'video_recipe', 'poster')) not in (select private.media_orphans(tests.now())),
  'REQ-001 media_orphans: the preview of a video poster stays');
select ok(tests.thumb(tests.media('home_a', 'recipes', 'gone_recipe', 'torte')) not in (select private.media_orphans(tests.now())),
  'REQ-001 media_orphans: the preview of a deleted recipe that can still come back stays');
select ok(tests.media('home_a', 'recipes', 'orphan_row', 'alt') in (select private.media_orphans(tests.now())),
  'media_orphans: a photo nobody names goes, as before');
select ok(tests.thumb(tests.media('home_a', 'recipes', 'orphan_row', 'alt')) in (select private.media_orphans(tests.now())),
  'Risiken media_orphans: … and its preview goes with it');
select ok(tests.thumb(tests.media('home_a', 'recipes', 'orphan_row', 'jung')) not in (select private.media_orphans(tests.now())),
  'media_orphans: a preview younger than a day stays (upload running)');
select is((select count(*)::int from private.media_orphans(tests.now())), 2,
  'media_orphans: exactly the orphaned photo and its preview');

select * from finish();
rollback;
