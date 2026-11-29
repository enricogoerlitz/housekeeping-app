-- Spec 0071, REQ-004: recipes.photos is the ordered list of a recipe's further own photos besides
-- its cover (photo_path), checked by recipes_photos_valid and written only through
-- add_recipe_photo, remove_recipe_photo and set_recipe_cover as the caller; restore_recipe brings
-- the photos back; the nightly sweep keeps every photo (and its preview) a recipe or a restorable
-- deletion names.
begin;
\ir _helpers.psql
select plan(27);

create temp table fx (key text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on fx to anon, authenticated;
create function tests.fx(p_key text) returns uuid language sql stable
as $$ select id from fx where key = p_key $$;
grant execute on function tests.fx(text) to anon, authenticated;

-- <household>/recipes/<recipe>/<uuid>.jpg as the app builds it.
create function tests.photo(p_household text, p_recipe text, p_file text) returns text language sql stable
as $$ select tests.fx(p_household) || '/recipes/' || tests.fx(p_recipe) || '/' || md5(p_file)::uuid || '.jpg' $$;
grant execute on function tests.photo(text, text, text) to anon, authenticated;

create function tests.photos(p_recipe text) returns jsonb language sql stable
as $$ select photos from public.recipes where id = tests.fx(p_recipe) $$;
grant execute on function tests.photos(text) to anon, authenticated;
create function tests.cover(p_recipe text) returns text language sql stable
as $$ select photo_path from public.recipes where id = tests.fx(p_recipe) $$;
grant execute on function tests.cover(text) to anon, authenticated;

create function tests.call(p_fn text, p_household text, p_recipe text, p_path text) returns boolean language plpgsql
as $$
declare v_result boolean;
begin
  execute format('select public.%I(%L, %L, %L)', p_fn, tests.fx(p_household), tests.fx(p_recipe), p_path) into v_result;
  return v_result;
end
$$;
grant execute on function tests.call(text, text, text, text) to anon, authenticated;

create function tests.store(p_name text, p_created_at timestamptz) returns void language sql
as $$ insert into storage.objects (bucket_id, name, created_at, metadata)
      values ('household-media', p_name, p_created_at, '{"mimetype": "image/jpeg", "size": 1000}') $$;

create function tests.now() returns timestamptz language sql immutable
as $$ select '2026-12-02 02:30:00+00'::timestamptz $$;

insert into fx (key, id) values
  ('enrico', tests.create_user('enrico@example.com', 'Enrico')),
  ('ben', tests.create_user('ben@example.com', 'Ben'));
insert into fx (key, id) values
  ('home', tests.create_household('Enrico & Nadja', array[tests.fx('enrico')])),
  ('wg', tests.create_household('WG', array[tests.fx('ben')]));
insert into fx (key) values ('pasta'), ('sammlung'), ('curry_b'), ('gone');

insert into public.recipes (id, household_id, title, photo_path)
values (tests.fx('pasta'), tests.fx('home'), 'Pasta', tests.photo('home', 'pasta', 'titel'));
insert into public.recipes (id, household_id, kind, title, course)
values (tests.fx('sammlung'), tests.fx('home'), 'collection', 'Pasta-Abende', null);
insert into public.recipes (id, household_id, title)
values (tests.fx('curry_b'), tests.fx('wg'), 'Curry');

-- ===================== The column =====================
select is(tests.photos('pasta'), '[]'::jsonb, 'REQ-004: a recipe starts without further photos');
select tests.authenticate_as(tests.fx('enrico'));
select throws_ok(format('select public.apply_changes(%L, %L)', tests.fx('home'), jsonb_build_array(jsonb_build_object(
    'kind', 'patch', 'table', 'recipes', 'id', tests.fx('pasta'),
    'changes', jsonb_build_object('photos', jsonb_build_array(tests.photo('home', 'pasta', 'a')))))),
  null, null, 'REQ-004: the list is not written through apply_changes');

-- ===================== Adding =====================
select ok(tests.call('add_recipe_photo', 'home', 'pasta', tests.photo('home', 'pasta', 'a')),
  'REQ-004: a member adds a photo to her recipe');
select ok(tests.call('add_recipe_photo', 'home', 'pasta', tests.photo('home', 'pasta', 'b')),
  'REQ-004: … and a second one');
select is(tests.photos('pasta'), jsonb_build_array(tests.photo('home', 'pasta', 'a'), tests.photo('home', 'pasta', 'b')),
  'REQ-004: the photos stand in the order they were added');
select ok(not tests.call('add_recipe_photo', 'home', 'pasta', tests.photo('home', 'pasta', 'a')),
  'REQ-004: the same photo twice is refused (false), the list stays');
select ok(not tests.call('add_recipe_photo', 'home', 'pasta', tests.photo('home', 'pasta', 'titel')),
  'REQ-004: the cover cannot also be a further photo');
select throws_ok(format('select public.add_recipe_photo(%L, %L, %L)', tests.fx('home'), tests.fx('pasta'),
    tests.photo('home', 'sammlung', 'x')),
  '23514', null, 'REQ-004: a photo of another recipe''s folder is refused by the check');
select throws_ok(format('select public.add_recipe_photo(%L, %L, %L)', tests.fx('home'), tests.fx('pasta'),
    tests.fx('home') || '/recipes/' || tests.fx('pasta') || '/x.thumb.jpg'),
  '23514', null, 'REQ-004: a preview is never a photo of the list');
select throws_ok(format('select public.add_recipe_photo(%L, %L, %L)', tests.fx('home'), tests.fx('sammlung'),
    tests.photo('home', 'sammlung', 'y')),
  '23514', null, 'REQ-004: a collection has no further photos');
do $$
begin
  for i in 3..10 loop
    perform public.add_recipe_photo(tests.fx('home'), tests.fx('pasta'), tests.photo('home', 'pasta', 'n' || i));
  end loop;
end
$$;
select is(jsonb_array_length(tests.photos('pasta')), 10, 'REQ-004: up to ten photos');
select throws_ok(format('select public.add_recipe_photo(%L, %L, %L)', tests.fx('home'), tests.fx('pasta'),
    tests.photo('home', 'pasta', 'elf')),
  '23514', null, 'REQ-004: an eleventh is refused');

-- ===================== Another household, signed out =====================
select tests.authenticate_as(tests.fx('ben'));
select throws_ok(format('select public.add_recipe_photo(%L, %L, %L)', tests.fx('home'), tests.fx('pasta'),
    tests.photo('home', 'pasta', 'fremd')),
  '42501', null, 'Risiken: a member of another household cannot add to the recipe');
select throws_ok(format('select public.remove_recipe_photo(%L, %L, %L)', tests.fx('home'), tests.fx('pasta'),
    tests.photo('home', 'pasta', 'a')),
  '42501', null, 'Risiken: … nor remove from it');
select throws_ok(format('select public.set_recipe_cover(%L, %L, %L)', tests.fx('home'), tests.fx('pasta'),
    tests.photo('home', 'pasta', 'a')),
  '42501', null, 'Risiken: … nor change its cover');
select ok(not tests.call('add_recipe_photo', 'wg', 'pasta', tests.photo('wg', 'pasta', 'z')),
  'Risiken: naming the recipe under the own household finds nothing');
select tests.authenticate_as_anon();
select throws_ok(format('select public.add_recipe_photo(%L, %L, %L)', tests.fx('home'), tests.fx('pasta'),
    tests.photo('home', 'pasta', 'anon')),
  '42501', null, 'Risiken: a signed-out caller cannot add');

-- ===================== Cover and removing =====================
select tests.authenticate_as(tests.fx('enrico'));
select ok(tests.call('set_recipe_cover', 'home', 'pasta', tests.photo('home', 'pasta', 'b')),
  'REQ-004: a further photo becomes the cover');
select is(tests.cover('pasta'), tests.photo('home', 'pasta', 'b'), 'REQ-004: … it is the cover now');
select is(tests.photos('pasta') -> 1, to_jsonb(tests.photo('home', 'pasta', 'titel')),
  'REQ-004: … and the old cover takes its place in the list');
select ok(not tests.call('set_recipe_cover', 'home', 'pasta', tests.photo('home', 'pasta', 'nie')),
  'REQ-004: a photo that is not in the list cannot become the cover');
select ok(tests.call('remove_recipe_photo', 'home', 'pasta', tests.photo('home', 'pasta', 'a')),
  'REQ-004: a member removes a further photo');
select ok(not (tests.photos('pasta') @> jsonb_build_array(tests.photo('home', 'pasta', 'a'))),
  'REQ-004: … it is gone from the list');
select ok(not tests.call('remove_recipe_photo', 'home', 'pasta', tests.photo('home', 'pasta', 'a')),
  'REQ-004: removing it again changes nothing (false)');
select tests.clear_authentication();

-- ===================== Restore and the sweep =====================
select tests.authenticate_as(tests.fx('enrico'));
select public.delete_recipe(tests.fx('pasta'), current_date);
select tests.clear_authentication();
select tests.store(tests.photo('home', 'pasta', 'n3'), tests.now() - interval '2 days');
select tests.store(regexp_replace(tests.photo('home', 'pasta', 'n3'), '\.jpg$', '.thumb.jpg'), tests.now() - interval '2 days');
select ok(tests.photo('home', 'pasta', 'n3') not in (select private.media_orphans(tests.now()))
      and regexp_replace(tests.photo('home', 'pasta', 'n3'), '\.jpg$', '.thumb.jpg') not in (select private.media_orphans(tests.now())),
  'REQ-004: a photo (and its preview) of a deleted recipe that can come back stays');
select tests.authenticate_as(tests.fx('enrico'));
select public.restore_recipe(tests.fx('pasta'));
select tests.clear_authentication();
select ok(tests.photos('pasta') @> jsonb_build_array(tests.photo('home', 'pasta', 'n3')),
  'REQ-004: restore_recipe brings the photos back');
select ok(tests.photo('home', 'pasta', 'n3') not in (select private.media_orphans(tests.now())),
  'REQ-004: a photo a recipe names stays');

select * from finish();
rollback;
