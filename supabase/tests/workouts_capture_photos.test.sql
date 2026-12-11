-- Spec 0135, REQ-010: the pictures of the Mitschrift. workouts.capture_photos lists at most 10
-- small versions <household>/workouts/<training>/<uuid>.jpg of this training, each once
-- (AC-036); save_workout takes them and keeps them when an older document has no key (AC-038);
-- the storage rules hold for the folder `workouts` (AC-037); the nightly sweep keeps the
-- pictures a training names and takes the others after a day (AC-039).
begin;
\ir _helpers.psql
select plan(20);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
grant execute on function tests.fx(text) to anon, authenticated;

insert into fx (key, id) values
  ('enrico', tests.create_user('sport0135-enrico@example.com', 'Sport0135 Enrico')),
  ('nadja', tests.create_user('sport0135-nadja@example.com', 'Sport0135 Nadja')),
  ('ben', tests.create_user('sport0135-ben@example.com', 'Sport0135 Ben'));
insert into fx (key, id) values
  ('home', tests.create_household('Sport0135 Zuhause', array[tests.fx('enrico'), tests.fx('nadja')])),
  ('wg', tests.create_household('Sport0135 WG', array[tests.fx('ben')]));
insert into fx (key) values ('run'), ('other');

-- <household>/workouts/<training>/<uuid>.jpg as the app builds it.
create function tests.pic(p_household text, p_workout text, p_file text) returns text language sql stable
as $$ select tests.fx(p_household) || '/workouts/' || tests.fx(p_workout) || '/' || md5(p_file)::uuid || '.jpg' $$;
grant execute on function tests.pic(text, text, text) to anon, authenticated;

-- A finished training of Enrico; p_set overrides keys.
create function tests.doc(p_set jsonb default '{}') returns jsonb language sql stable
as $$
  select jsonb_build_object(
    'id', tests.fx('run'), 'household_id', tests.fx('home'), 'member_id', tests.fx('enrico'),
    'sport_key', 'running', 'name', 'Sport0135 Lauf', 'date', current_date, 'status', 'done',
    'started_at', null, 'duration_s', 2790, 'note', null, 'capture', null, 'exercises', '[]'::jsonb,
    'edited_at', now() - interval '50 minutes') || p_set
$$;
create function tests.save_sql(p_doc jsonb) returns text language sql stable
as $$ select format('select public.save_workout(%L, %L::jsonb, false)', tests.fx('home'), p_doc) $$;
create function tests.pics() returns jsonb language sql stable
as $$ select capture_photos from public.workouts where id = tests.fx('run') $$;
create function tests.upload_sql(p_name text) returns text language sql stable
as $$ select format('insert into storage.objects (bucket_id, name, metadata) values (%L, %L, %L)',
                    'household-media', p_name, '{"mimetype": "image/jpeg", "size": 1000}') $$;
grant execute on function tests.doc(jsonb), tests.save_sql(jsonb), tests.pics(), tests.upload_sql(text)
  to anon, authenticated;

create function tests.store(p_name text, p_created_at timestamptz) returns void language sql
as $$ insert into storage.objects (bucket_id, name, created_at, metadata)
      values ('household-media', p_name, p_created_at, '{"mimetype": "image/jpeg", "size": 1000}') $$;
create function tests.now() returns timestamptz language sql stable
as $$ select now() + interval '3 days' $$;

-- ===================== The column and save_workout (AC-036, AC-038) =====================
select tests.authenticate_as(tests.fx('enrico'));
select is(public.save_workout(tests.fx('home'), tests.doc(), false), 'saved', 'a training without pictures');
select is(tests.pics(), '[]'::jsonb, 'Entscheidung 14: … has an empty list');
select is(public.save_workout(tests.fx('home'), tests.doc(jsonb_build_object(
    'capture_photos', jsonb_build_array(tests.pic('home', 'run', 'a'), tests.pic('home', 'run', 'b')),
    'edited_at', now() - interval '40 minutes')), false), 'saved', 'AC-025: two pictures are saved');
select is(jsonb_array_length(tests.pics()), 2, 'AC-025: … the training names both');
select is(public.save_workout(tests.fx('home'), tests.doc(jsonb_build_object(
    'note', 'Sport0135 locker', 'edited_at', now() - interval '30 minutes')) - 'capture_photos', false),
  'saved', 'AC-038: a document without the key (older app) is saved');
select is(jsonb_array_length(tests.pics()), 2, 'AC-038: … and the two pictures stay');
select throws_ok(tests.save_sql(tests.doc(jsonb_build_object('capture_photos',
    (select jsonb_agg(tests.pic('home', 'run', n::text)) from generate_series(1, 11) n),
    'edited_at', now() - interval '20 minutes'))),
  '22023', 'invalid_workout', 'AC-036: 11 pictures are refused');
select throws_ok(tests.save_sql(tests.doc(jsonb_build_object('capture_photos',
    jsonb_build_array(tests.pic('home', 'other', 'a')), 'edited_at', now() - interval '20 minutes'))),
  '22023', 'invalid_workout', 'AC-036: a picture of another training is refused');
select throws_ok(tests.save_sql(tests.doc(jsonb_build_object('capture_photos',
    jsonb_build_array(tests.pic('wg', 'run', 'a')), 'edited_at', now() - interval '20 minutes'))),
  '22023', 'invalid_workout', 'AC-036: a picture of another household is refused');
select throws_ok(tests.save_sql(tests.doc(jsonb_build_object('capture_photos',
    jsonb_build_array(tests.pic('home', 'run', 'a'), tests.pic('home', 'run', 'a')),
    'edited_at', now() - interval '20 minutes'))),
  '22023', 'invalid_workout', 'AC-036: the same picture twice is refused');
select throws_ok(tests.save_sql(tests.doc(jsonb_build_object('capture_photos', '"x"'::jsonb,
    'edited_at', now() - interval '20 minutes'))),
  '22023', 'invalid_workout', 'AC-036: a list is required');
select throws_ok(format('update public.workouts set capture_photos = %L::jsonb where id = %L',
    jsonb_build_array(tests.pic('home', 'other', 'x')), tests.fx('run')),
  '23514', null, 'AC-036: a direct update with a foreign path breaks the check');
select tests.authenticate_as(tests.fx('nadja'));
select is(tests.affected(format('update public.workouts set capture_photos = %L::jsonb where id = %L',
    jsonb_build_array(tests.pic('home', 'run', 'a')), tests.fx('run'))), 1,
  'a member writes the column directly (trust model of ADR-0011)');
select is((select updated_by from public.workouts where id = tests.fx('run')), tests.fx('nadja'),
  'AC-052 (0132): … and is who changed it last');
select tests.authenticate_as(tests.fx('ben'));
select is(tests.affected(format('update public.workouts set capture_photos = ''[]''::jsonb where id = %L',
    tests.fx('run'))), 0, 'AC-033: a member of another household changes nothing');
select tests.clear_authentication();

-- ===================== Storage of the folder workouts (AC-037) =====================
select tests.authenticate_as(tests.fx('enrico'));
select lives_ok(tests.upload_sql(tests.pic('home', 'run', 'up')), 'AC-037: a member uploads into workouts');
select tests.authenticate_as(tests.fx('ben'));
select throws_ok(tests.upload_sql(tests.pic('home', 'run', 'ben')), '42501', null,
  'AC-037: a member of another household cannot upload there');
select is((select count(*)::int from storage.objects where name = tests.pic('home', 'run', 'up')), 0,
  'AC-037: … nor read the picture');
select tests.clear_authentication();

-- ===================== The nightly sweep (AC-039) =====================
select tests.store(tests.pic('home', 'run', 'a'), now() - interval '2 days');
select tests.store(tests.pic('home', 'run', 'gone'), now() - interval '2 days');
select ok(tests.pic('home', 'run', 'a') not in (select private.media_orphans(tests.now())),
  'AC-039: a picture the training names stays');
select ok(tests.pic('home', 'run', 'gone') in (select private.media_orphans(tests.now())),
  'AC-039: a picture no training names goes after a day');

select * from finish();
rollback;
