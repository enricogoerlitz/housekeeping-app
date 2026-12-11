-- Spec 0135, REQ-010: the pictures of the Mitschrift. workouts.capture_photos lists at most 10
-- small versions <household>/workouts/<training>/<uuid>.jpg of this training, each once
-- (AC-036), written only through add_workout_capture_photos; save_workout leaves the column alone,
-- so no document of any app version clears it (AC-038); the storage rules hold for the folder
-- `workouts` (AC-037); the nightly sweep keeps the pictures a training names and takes the others
-- after a day (AC-039). Negative tests: foreign household, signed out, invalid paths, direct writes,
-- a former member's training.
begin;
\ir _helpers.psql
select plan(29);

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
insert into fx (key) values ('run'), ('other'), ('left');

-- <household>/workouts/<training>/<uuid>.jpg as the app builds it.
create function tests.pic(p_household text, p_workout text, p_file text) returns text language sql stable
as $$ select tests.fx(p_household) || '/workouts/' || tests.fx(p_workout) || '/' || md5(p_file)::uuid || '.jpg' $$;
-- A finished training of Enrico; p_set overrides keys.
create function tests.doc(p_key text, p_set jsonb default '{}') returns jsonb language sql stable
as $$
  select jsonb_build_object(
    'id', tests.fx(p_key), 'household_id', tests.fx('home'), 'member_id', tests.fx('enrico'),
    'sport_key', 'running', 'name', 'Sport0135 Lauf', 'date', current_date, 'status', 'done',
    'started_at', null, 'duration_s', 2790, 'note', null, 'capture', null, 'exercises', '[]'::jsonb,
    'edited_at', now() - interval '50 minutes') || p_set
$$;
create function tests.add_sql(p_household text, p_workout text, p_paths text[]) returns text
language sql stable
as $$ select format('select public.add_workout_capture_photos(%L, %L, %L::text[])',
                    tests.fx(p_household), tests.fx(p_workout), p_paths) $$;
create function tests.pics(p_workout text default 'run') returns jsonb language sql stable
as $$ select capture_photos from public.workouts where id = tests.fx(p_workout) $$;
create function tests.upload_sql(p_name text) returns text language sql stable
as $$ select format('insert into storage.objects (bucket_id, name, metadata) values (%L, %L, %L)',
                    'household-media', p_name, '{"mimetype": "image/jpeg", "size": 1000}') $$;
grant execute on function tests.pic(text, text, text), tests.doc(text, jsonb),
  tests.add_sql(text, text, text[]), tests.pics(text), tests.upload_sql(text) to anon, authenticated;

create function tests.store(p_name text, p_created_at timestamptz) returns void language sql
as $$ insert into storage.objects (bucket_id, name, created_at, metadata)
      values ('household-media', p_name, p_created_at, '{"mimetype": "image/jpeg", "size": 1000}') $$;
create function tests.now() returns timestamptz language sql stable
as $$ select now() + interval '3 days' $$;

select tests.authenticate_as(tests.fx('enrico'));
select is(public.save_workout(tests.fx('home'), tests.doc('run'), false), 'saved', 'a finished run');
select is(public.save_workout(tests.fx('home'), tests.doc('left'), false), 'saved', 'a second training');
select tests.clear_authentication();

-- ===================== The column (AC-036) =====================
select is(tests.pics(), '[]'::jsonb, 'Entscheidung 14: a training starts without pictures');

-- An old updated_at (trigger off for the fixture), so the RPC's new one shows.
alter table public.workouts disable trigger user;
update public.workouts set updated_at = '2026-01-01 00:00:00+00' where id = tests.fx('run');
alter table public.workouts enable trigger user;

select tests.authenticate_as(tests.fx('enrico'));
select is(public.add_workout_capture_photos(tests.fx('home'), tests.fx('run'),
    array[tests.pic('home', 'run', 'a'), tests.pic('home', 'run', 'b')]),
  jsonb_build_array(tests.pic('home', 'run', 'a'), tests.pic('home', 'run', 'b')),
  'AC-025: a member adds two pictures; the answer is the whole list');
select is(public.add_workout_capture_photos(tests.fx('home'), tests.fx('run'),
    array[tests.pic('home', 'run', 'b'), tests.pic('home', 'run', 'c')]),
  jsonb_build_array(tests.pic('home', 'run', 'a'), tests.pic('home', 'run', 'b'), tests.pic('home', 'run', 'c')),
  'AC-025: a picture already there is not added twice');
select tests.clear_authentication();
select is((select updated_at from public.workouts where id = tests.fx('run')), now(),
  'REQ-006: the server sets updated_at, so the pictures reach the other devices');

select tests.authenticate_as(tests.fx('nadja'));
select is(jsonb_array_length(public.add_workout_capture_photos(tests.fx('home'), tests.fx('run'),
    (select array_agg(tests.pic('home', 'run', n::text)) from generate_series(1, 7) n))), 10,
  'AC-036: Nadja fills the training up to 10 pictures');
select throws_ok(tests.add_sql('home', 'run', array[tests.pic('home', 'run', 'elf')]),
  '23514', null, 'AC-036: an 11th picture is refused');
select throws_ok(tests.add_sql('home', 'left', array[tests.pic('home', 'run', 'x')]),
  '23514', null, 'AC-036: a picture of another training is refused');
select throws_ok(tests.add_sql('home', 'left', array[tests.pic('wg', 'left', 'x')]),
  '23514', null, 'AC-036: a picture of another household is refused');
select throws_ok(tests.add_sql('home', 'left',
    array[replace(tests.pic('home', 'left', 'x'), '.jpg', '.thumb.jpg')]),
  '23514', null, 'AC-036: a preview name is no stored picture');
select throws_ok(tests.add_sql('home', 'left', array[null::text]),
  '22023', null, 'AC-036: an empty path is refused');
select throws_ok(format('update public.workouts set capture_photos = ''[]''::jsonb where id = %L', tests.fx('run')),
  '42501', null, 'REQ-010: no direct write of the column');
select tests.clear_authentication();
select throws_ok(format('update public.workouts set capture_photos = %L::jsonb where id = %L',
    jsonb_build_array(tests.pic('home', 'left', 'd'), tests.pic('home', 'left', 'd')), tests.fx('left')),
  '23514', null, 'AC-036: the constraint refuses a picture listed twice');

-- ===================== save_workout leaves the pictures alone (AC-038) =====================
select tests.authenticate_as(tests.fx('enrico'));
select is(public.save_workout(tests.fx('home'), tests.doc('run', jsonb_build_object(
    'note', 'Sport0135 locker', 'capture_photos', '[]'::jsonb, 'edited_at', now() - interval '30 minutes')), false),
  'saved', 'AC-038: a newer document with an empty list');
select is(jsonb_array_length(tests.pics()), 10, 'AC-038: … keeps the pictures');
select is(public.save_workout(tests.fx('home'), tests.doc('run', jsonb_build_object(
    'note', 'Sport0135 ohne Schlüssel', 'edited_at', now() - interval '20 minutes')) - 'capture_photos', false),
  'saved', 'AC-038: a newer document without the key (an older app version)');
select is(jsonb_array_length(tests.pics()), 10, 'AC-038: … keeps the pictures, too');

-- ===================== Who may (AC-033) =====================
select tests.authenticate_as(tests.fx('ben'));
select throws_ok(tests.add_sql('home', 'left', array[tests.pic('home', 'left', 'ben')]),
  '42501', 'not_member', 'AC-033: a member of another household cannot add pictures');
select throws_ok(tests.add_sql('wg', 'left', array[tests.pic('wg', 'left', 'ben')]),
  'P0002', 'row_not_found', 'AC-033: … nor through her own household');
select tests.authenticate_as_anon();
select throws_ok(tests.add_sql('home', 'left', array[tests.pic('home', 'left', 'anon')]),
  '42501', null, 'AC-033: signed out nothing is added');
select tests.clear_authentication();
update public.workouts set member_id = null where id = tests.fx('left');
select tests.authenticate_as(tests.fx('enrico'));
select throws_ok(tests.add_sql('home', 'left', array[tests.pic('home', 'left', 'x')]),
  'P0001', 'workout_member_left', 'REQ-009: a former member''s training stays as it is');
select is(tests.pics('left'), '[]'::jsonb, 'AC-033: … nothing changed');

-- ===================== Storage of the folder workouts (AC-037) =====================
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
select is(private.media_household_id(tests.pic('home', 'run', 'a')), tests.fx('home'),
  'AC-037: the folder workouts belongs to its household');

select * from finish();
rollback;
