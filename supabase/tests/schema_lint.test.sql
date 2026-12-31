-- Schema linter: structural rules every table and function in the API schemas must follow.
-- A new table or function that breaks a rule makes this file fail, so a forgotten policy, grant,
-- trigger or search_path never reaches production silently. Exceptions are listed explicitly.
begin;
\ir _helpers.psql
select plan(15);

-- Tables in public that are not scoped by household_id (reviewed exceptions).
create temp table lint_tables_without_household_id (name text primary key);
insert into lint_tables_without_household_id values
  ('profiles'),     -- one row per person, visible to co-members
  ('households');   -- is the household itself

-- Tables with household_id that are not synced rows themselves (no sync triggers).
create temp table lint_household_tables_without_sync (name text primary key);
insert into lint_household_tables_without_sync values
  ('deleted_records'); -- the tombstone log itself

-- Small tables that sync_pull sends in full on every pull ("small"), so they need neither
-- tombstones nor the (household_id, updated_at) index of the delta queries (spec 0031, D-05).
create temp table lint_household_tables_pulled_in_full (name text primary key);
insert into lint_household_tables_pulled_in_full values
  ('household_members'),
  ('household_invitations');

-- Functions that anon may execute (public on purpose, read no data).
create temp table lint_functions_for_anon (signature text primary key);
insert into lint_functions_for_anon values
  ('min_app_version()'); -- spec 0014: the app checks the minimum version before sign-in

-- Functions in private that authenticated may execute (used by RLS policies or as RPC bodies).
create temp table lint_private_functions_for_authenticated (signature text primary key);
insert into lint_private_functions_for_authenticated values
  ('private.my_household_ids()'),
  ('private.my_email()'),
  ('private.household_id_from_topic(text)'),
  ('private.create_household(text,jsonb)'),
  ('private.invite_member(uuid,text)'),
  ('private.accept_invitation(uuid)'),
  ('private.decline_invitation(uuid)'),
  ('private.remove_member(uuid,uuid)'),
  ('private.withdraw_invitation(uuid)'), -- spec 0027
  ('private.update_profile(text,text,text,text[])'),
  ('private.begin_household_deletion(uuid)'), -- security invoker, reads storage.objects under RLS
  ('private.close_household_for_deletion(uuid)'), -- definer, rechecks last member under a lock
  ('private.delete_household(uuid)'),
  ('private.delete_account(uuid)'), -- spec 0222: definer, only for auth.uid(); the argument is only compared with it
  -- Spec 0066: the chat references of ai-agent.
  ('private.create_ai_chat(uuid,text,text,text)'),
  ('private.record_ai_chat_turn(uuid,text,text)'),
  ('private.delete_ai_chat(uuid)'),
  -- Spec 0067: one answer per chat (AC-024) and the log of deleted chats.
  ('private.my_ai_chat(uuid)'),
  ('private.begin_ai_chat_answer(uuid,uuid)'),
  ('private.end_ai_chat_answer(uuid,uuid)'),
  ('private.ai_chat_answering(uuid)'),
  ('private.pending_ai_chat_deletions(uuid)'),
  ('private.forget_ai_chat_deletions(uuid,uuid[])'),
  ('private.assert_members(uuid,uuid[])'), -- security invoker, called by member-check triggers
  ('private.set_recipe_favorite(uuid,boolean)'),
  ('private.set_recipe_rating(uuid,numeric)'),
  ('private.set_restaurant_favorite(uuid,boolean)'),
  ('private.set_restaurant_rating(uuid,numeric)'),
  ('private.set_activity_favorite(uuid,boolean)'),
  ('private.set_activity_rating(uuid,numeric)'),
  ('private.set_visit_rating(uuid,numeric,text,uuid)'), -- spec 0079: the only way to rate a visit, for auth.uid()
  ('private.set_visit_comment(uuid,text)'), -- spec 0098: the comment of the caller's own visit rating
  ('private.set_trip_rating(uuid,numeric,text)'), -- spec 0099: the only way to rate a trip, for auth.uid()
  -- Spec 0078: the only ways to the vectors, each checks the membership.
  ('private.claim_search_embeddings(uuid,text,integer,boolean)'),
  ('private.store_search_embeddings(uuid,text,jsonb)'),
  ('private.search_embeddings_status(uuid,text)'),
  ('private.search_by_meaning(uuid,text,text)'),
  ('private.media_household_id(text)'), -- used by the storage.objects policies (spec 0004)
  ('private.video_household_id(text)'), -- the same for household-videos (spec 0043)
  ('private.document_household_id(text)'), -- the same for household-documents (spec 0238)
  ('private.attach_entry_file(uuid,uuid,uuid,text)'), -- checks the membership itself (spec 0238)
  ('private.remove_entry_file(uuid,uuid)'), -- the same
  ('private.set_feedback_vote(uuid,boolean)'),
  -- Spec 0108: the shared Einkaufsgang, each checks the membership.
  ('private.start_shopping_run(uuid,uuid)'),
  ('private.end_shopping_run(uuid,uuid)'),
  ('private.set_shopping_item_later(uuid,uuid,boolean)'),
  ('private.set_shopping_item_checked(uuid,boolean,integer,boolean)'),
  ('private.set_shopping_item_not_available(uuid,boolean)'),
  ('private.add_shopping_contributions(uuid,jsonb)'),
  ('private.remove_contributions(uuid[],uuid)'), -- security invoker, shared with apply_changes
  ('private.replace_entry_contributions(uuid,jsonb,jsonb)'), -- spec 0021: security invoker, domain op of apply_changes
  ('private.restore_cleared_items(uuid,jsonb)'),
  ('private.delete_article(uuid)'),         -- spec 0007: the only way to delete an article
  ('private.merge_articles(uuid,uuid)'),    -- spec 0007
  ('private.complete_chore(uuid,jsonb)'),   -- spec 0011: domain op of apply_changes, the only way to book
  ('private.remove_chore_event(uuid,uuid)'), -- spec 0011: domain op of apply_changes, the only way to remove
  ('private.change_chore_event_day(uuid,jsonb)'), -- spec 0026: domain op of apply_changes, the only way to move an entry
  ('private.delete_recipe(uuid,date,boolean)'), -- spec 0008: the only way to delete a recipe (0023: with the list)
  ('private.restore_recipe(uuid)'),         -- spec 0008: "Rückgängig" of delete_recipe
  ('private.delete_restaurant(uuid,date)'), -- spec 0024: the only way to delete a restaurant
  ('private.restore_restaurant(uuid)'),     -- spec 0024: "Rückgängig" of delete_restaurant
  ('private.delete_activity(uuid,date)'),   -- spec 0024: the only way to delete an activity
  ('private.restore_activity(uuid)'),       -- spec 0024: "Rückgängig" of delete_activity
  ('private.delete_chore(uuid)'),           -- spec 0031: deleting a chore with a snapshot of its entries
  ('private.restore_chore(uuid)'),          -- spec 0031: "Rückgängig" of delete_chore
  ('private.set_packing_items_packed(uuid,jsonb)'), -- spec 0012: the only way to pack (ADR-0013)
  ('private.adopt_bag_changes(uuid,jsonb)'),        -- spec 0022: domain op of apply_changes, "Übernehmen"
  ('private.restore_packing_items(uuid,jsonb)'),    -- spec 0012: domain op of apply_changes, undo of removing
  ('private.assert_restorable_size(jsonb)'), -- security invoker, a size check without data access
  ('private.is_five_minute_time(time without time zone)'), -- spec 0013: used by check constraints, no data access
  ('private.is_activity_icon(text)'), -- spec 0041: used by check constraints, no data access
  ('private.is_series_rule(jsonb)'), -- spec 0041: used by check constraints, no data access
  ('private.is_sport_key(text)'), -- spec 0111: used by check constraints and save_workout, no data access
  ('private.workout_exercises_valid(jsonb)'), -- spec 0132: used by check constraints and save_workout, no data access
  ('private.workout_doc_valid(text,text,integer,text,text,jsonb)'), -- spec 0132: the same (spec 0148: without started_at)
  ('private.workout_item_note_valid(jsonb)'), -- spec 0148: note of a set or an exercise, used by workout_exercises_valid, no data access
  ('private.circuit_station_names_valid(text[])'), -- spec 0234: used by check constraints, no data access
  ('private.is_sport_icon(text)'),         -- spec 0130: used by check constraints, no data access
  ('private.is_body_part(text)'),          -- spec 0130: the same
  ('private.is_equipment_kind(text)'),     -- spec 0130: the same
  ('private.is_exercise_log_type(text)'),  -- spec 0130: the same
  ('private.catalog_name_valid(text)'),    -- spec 0130: the same
  ('private.body_parts_valid(text[])'),    -- spec 0130: the same
  ('private.aliases_valid(text[])'),       -- spec 0130: the same
  ('private.sport_keys_valid(text[])'),    -- spec 0130: the same
  ('private.is_sport_color(text)'),        -- spec 0130: the same
  ('private.assert_meal_slot(uuid,uuid)'), -- spec 0041: security invoker, called by slot-check triggers
  ('private.is_web_url(text)'),          -- spec 0023: used by check constraints, no data access
  ('private.recipe_links_valid(jsonb)'), -- spec 0023: used by check constraints, no data access
  ('private.recipe_videos_valid(jsonb,text,uuid,uuid)'), -- spec 0046: used by check constraints, no data access
  ('private.add_recipe_video(uuid,uuid,jsonb)'),           -- spec 0046: the only ways to write recipes.videos
  ('private.set_recipe_video_poster(uuid,uuid,text,text)'),
  ('private.remove_recipe_video(uuid,uuid,text)'),
  ('private.recipe_photos_valid(jsonb,text,uuid,uuid,text)'), -- spec 0071: used by check constraints, no data access
  ('private.add_recipe_photo(uuid,uuid,text)'),                -- spec 0071: the only ways to write recipes.photos
  ('private.remove_recipe_photo(uuid,uuid,text)'),
  ('private.set_recipe_cover(uuid,uuid,text)'),
  ('private.set_equipment_photos(uuid,uuid,text,text)'), -- spec 0134: the only way to write the device's photos
  ('private.workout_capture_photos_valid(uuid,uuid,jsonb)'), -- spec 0135: used by a check constraint, no data access
  ('private.workout_track_valid(jsonb)'), -- spec 0139: used by a check constraint and save_workout, no data access
  ('private.workout_int_between(jsonb,numeric,numeric)'), -- spec 0139: helper of workout_track_valid, no data access
  ('private.workout_routes_valid(jsonb)'), -- spec 0144: used by a check constraint and save_workout, no data access
  ('private.add_workout_capture_photos(uuid,uuid,text[])'), -- spec 0135: the only way to write workouts.capture_photos
  ('private.acknowledge_notices(uuid,text[])'), -- spec 0051: the only way to acknowledge notices
  ('private.set_app_view(text)');               -- spec 0067: the only way to set the person's view

create temp view lint_public_tables as
  select c.oid, c.relname as name, c.relrowsecurity as rls
  from pg_catalog.pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p');

create temp view lint_household_tables as
  select t.oid, t.name
  from lint_public_tables t
  where exists (
    select 1 from pg_catalog.pg_attribute a
    where a.attrelid = t.oid and a.attname = 'household_id' and not a.attisdropped
  )
  and t.name not in (select name from lint_household_tables_without_sync);

-- Functions in public/private that belong to us (not to an extension).
create temp view lint_functions as
  select p.oid, n.nspname as schema, p.oid::regprocedure::text as signature, p.prosecdef,
         p.proconfig, p.proacl
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private')
    and not exists (
      select 1 from pg_catalog.pg_depend d
      where d.classid = 'pg_catalog.pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e'
    );

-- 1
select is_empty(
  $$ select name from lint_public_tables where not rls $$,
  'every table in public has row level security enabled'
);

-- 2
select is_empty(
  $$ select c.relname from pg_catalog.pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
       and (
         has_table_privilege('anon', c.oid, 'select,insert,update,delete,truncate,references,trigger')
         or (c.relkind <> 'S' and has_any_column_privilege('anon', c.oid, 'select,insert,update,references'))
         or (c.relkind = 'S' and has_sequence_privilege('anon', c.oid, 'usage,select,update'))
       ) $$,
  'anon has no privilege on any relation in public'
);

-- 3
select is_empty(
  $$ select name from lint_public_tables
     where name not in (select name from lint_tables_without_household_id)
       and name not in (select name from lint_household_tables_without_sync)
       and oid not in (select oid from lint_household_tables) $$,
  'every table in public is household-scoped or a listed exception'
);

-- 4
select is_empty(
  $$ select t.name from lint_public_tables t
     where exists (select 1 from pg_catalog.pg_attribute a
                   where a.attrelid = t.oid and a.attname = 'updated_at' and not a.attisdropped)
       and not exists (
         select 1 from pg_catalog.pg_trigger g
         where g.tgrelid = t.oid and not g.tgisinternal
           and g.tgfoid = 'private.set_timestamps()'::regprocedure
           and g.tgtype & (1 | 2 | 4 | 16) = (1 | 2 | 4 | 16) -- row, before, insert, update
       ) $$,
  'every table with updated_at has the set_timestamps trigger before insert and update'
);

-- 5
select is_empty(
  $$ select t.name from lint_household_tables t
     where t.name not in (select name from lint_household_tables_pulled_in_full)
       and not exists (
       select 1 from pg_catalog.pg_trigger g
       where g.tgrelid = t.oid and not g.tgisinternal
         and g.tgfoid = 'private.record_deletion()'::regprocedure
         and g.tgtype & (1 | 8) = (1 | 8) and g.tgtype & 2 = 0 -- row, delete, after
     ) $$,
  'every household-scoped table records deletions into deleted_records'
);

-- 6
select is_empty(
  $$ select t.name from lint_household_tables t
     where (
       select coalesce(bit_or(g.tgtype), 0) & (4 | 8 | 16)
       from pg_catalog.pg_trigger g
       where g.tgrelid = t.oid and not g.tgisinternal
         and g.tgfoid = 'private.notify_household()'::regprocedure
         and g.tgtype & 1 = 0 -- statement level
     ) <> (4 | 8 | 16) $$,
  'every household-scoped table notifies its household on insert, update and delete'
);

-- 7
select is_empty(
  $$ select t.name from lint_household_tables t
     where t.name not in (select name from lint_household_tables_pulled_in_full)
       and not exists (
       select 1 from pg_catalog.pg_index i
       where i.indrelid = t.oid
         and i.indkey[0] = (select attnum from pg_catalog.pg_attribute
                            where attrelid = t.oid and attname = 'household_id')
         and i.indkey[1] = (select attnum from pg_catalog.pg_attribute
                            where attrelid = t.oid and attname = 'updated_at')
     ) $$,
  'every household-scoped table has an index on (household_id, updated_at)'
);

-- 8
select is_empty(
  $$ select t.name from lint_household_tables t
     where exists (select 1 from pg_catalog.pg_attribute a
                   where a.attrelid = t.oid and a.attname = 'id' and not a.attisdropped)
       and not exists (
         select 1 from pg_catalog.pg_constraint c
         where c.conrelid = t.oid and c.contype in ('u', 'p')
           and (select array_agg(a.attname::text order by a.attname)
                from pg_catalog.pg_attribute a
                where a.attrelid = t.oid and a.attnum = any (c.conkey)) = array['household_id', 'id']
       ) $$,
  'every household-scoped table with an id has unique (household_id, id)'
);

-- 9
select is_empty(
  $$ select c.conname from pg_catalog.pg_constraint c
     join lint_household_tables src on src.oid = c.conrelid
     join lint_household_tables dst on dst.oid = c.confrelid
     where c.contype = 'f'
       and not (
         (select attnum from pg_catalog.pg_attribute
          where attrelid = c.conrelid and attname = 'household_id') = any (c.conkey)
         and (select attnum from pg_catalog.pg_attribute
              where attrelid = c.confrelid and attname = 'household_id') = any (c.confkey)
       ) $$,
  'foreign keys between household-scoped tables include household_id'
);

-- 10
select is_empty(
  $$ select signature from lint_functions
     where not coalesce('search_path=""' = any (proconfig), false) $$,
  'every function in public and private sets search_path to empty'
);

-- 11
select is_empty(
  $$ select signature from lint_functions
     where has_function_privilege('anon', oid, 'execute')
       and signature not in (select signature from lint_functions_for_anon) $$,
  'anon executes only the reviewed functions in public or private'
);

-- 12
select is_empty(
  $$ select f.signature from lint_functions f, aclexplode(f.proacl) a
     where a.grantee = 0 and a.privilege_type = 'EXECUTE' $$,
  'no function in public or private is executable by PUBLIC'
);

-- 13
select is_empty(
  $$ select f.signature from lint_functions f
     where f.schema = 'private'
       and has_function_privilege('authenticated', f.oid, 'execute')
       and f.signature not in (select signature from lint_private_functions_for_authenticated) $$,
  'authenticated executes only the reviewed functions in private'
);

-- 14
select is_empty(
  $$ select n.nspname from pg_catalog.pg_namespace n
     where n.nspname = 'private'
       and (has_schema_privilege('anon', n.oid, 'usage')
            or has_schema_privilege('anon', n.oid, 'create')
            or has_schema_privilege('authenticated', n.oid, 'create')) $$,
  'schema private is not usable by anon and not writable by the API roles'
);

-- 15 (ADR-0014): tables in private (per-person data and server logs) have RLS on and no grants.
select is_empty(
  $$ select c.relname from pg_catalog.pg_class c
     where c.relnamespace = 'private'::regnamespace and c.relkind in ('r', 'p')
       and (not c.relrowsecurity
            or has_table_privilege('authenticated', c.oid, 'select,insert,update,delete,truncate,references,trigger')
            or has_table_privilege('anon', c.oid, 'select,insert,update,delete,truncate,references,trigger')
            or has_any_column_privilege('authenticated', c.oid, 'select,insert,update,references')) $$,
  'every table in private has row level security and no grant to the API roles'
);

select * from finish();
rollback;
