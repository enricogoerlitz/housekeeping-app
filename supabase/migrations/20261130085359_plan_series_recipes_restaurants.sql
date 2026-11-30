-- Spec 0071, REQ-007 (Decision 9, Enrico 29.11., option A): recipes and restaurants are planned
-- regularly like activities. A series stays virtual: its Termine are computed on the devices and
-- become a real plan entry only with "Übernehmen". Additive only (rule 30-database):
--
-- * activity_series gets recipe_id and restaurant_id beside activity_id; exactly one of the three is
--   set (activity_series_one_target). Both reference their row in the same household and go with it
--   (on delete cascade), like activity_id.
-- * Column grants for insert; a series keeps its target (no update grant, not in the patch list).
-- * apply_changes: the two columns in the insert list of activity_series (otherwise unchanged from
--   20261130074702).
-- * delete_recipe / delete_restaurant keep the series and their exceptions in the snapshot;
--   restore_recipe / restore_restaurant bring them back (otherwise unchanged from 20261122213200,
--   20261129120015, 20261122212500 and 20261123070546), as restore_activity does.
-- * The released 2026.11.6 reads activity_series and skips a row without activity_id (mapping
--   toActivitySeries), so it shows no recipe series and never writes one: no minimum version.

alter table public.activity_series
  alter column activity_id drop not null,
  add column recipe_id uuid,
  add column restaurant_id uuid,
  add constraint activity_series_one_target check (num_nonnulls(activity_id, recipe_id, restaurant_id) = 1),
  add constraint activity_series_recipe_fkey foreign key (household_id, recipe_id)
    references public.recipes (household_id, id) on delete cascade,
  add constraint activity_series_restaurant_fkey foreign key (household_id, restaurant_id)
    references public.restaurants (household_id, id) on delete cascade;

create index activity_series_household_id_recipe_id_idx on public.activity_series (household_id, recipe_id)
  where recipe_id is not null;
create index activity_series_household_id_restaurant_id_idx on public.activity_series (household_id, restaurant_id)
  where restaurant_id is not null;

grant insert (recipe_id, restaurant_id) on public.activity_series to authenticated;

-- ---------------------------------------------------------------------------------------------
-- apply_changes: recipe_id and restaurant_id of a new series
-- ---------------------------------------------------------------------------------------------

create or replace function public.apply_changes(p_household_id uuid, p_ops jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  -- table → columns an insert may set, columns a patch may set, whether rows may be deleted.
  -- household_id may be sent on insert but must equal p_household_id; it is always forced.
  -- created_by (activities) and author_id (feedback) are overwritten by their insert triggers.
  -- Feedback: status, reason and spec_ref are the developer's; RLS lets only the author patch
  -- (while new) or delete (spec 0027, REQ-006).
  -- Articles are deleted only by delete_article and merge_articles (spec 0007, E4).
  -- Recipes are deleted only by delete_recipe (spec 0008, E2). The kind of a recipe (recipe or
  -- collection) is set on insert and never patched (spec 0009, E2). A collection_recipes row keeps
  -- its collection and its recipe; only servings, variant and order change (spec 0009, E4).
  -- Chore events are booked and removed only by complete_chore / remove_chore_event (spec 0011);
  -- their day changes only by change_chore_event_day (spec 0026, REQ-007), their chore only by
  -- delete_chore / restore_chore (spec 0031, REQ-016); members patch "Erledigt von".
  -- „Erinnern“ is the chore column remind_at_due_time (spec 0027, REQ-009).
  -- The packed state of packing items (packed, packed_at, packed_by, pack_seq) is written only by
  -- set_packing_items_packed and restore_packing_items; a packing item's name, quantity, "je Tag"
  -- (per_day_quantity, spec 0031) and link to its Reisetasche are patched (spec 0022, REQ-009).
  -- A trip keeps its people in trip_members, which are only inserted and deleted; a bag of a
  -- packing list stays at its trip (spec 0022, Daten).
  -- Notification settings rows are created by the server; their acknowledged notices are written
  -- only by acknowledge_notices (spec 0051, Decision 7). households.timezone is never written (D16).
  -- A plan entry's time is starts_at (spec 0021); the reservation reminder is gone.
  -- Restaurants and activities are deleted only by delete_restaurant / delete_activity (spec 0024).
  -- "Nicht gemacht" is not_done on every kind (spec 0020, REQ-008).
  -- An activity's kind, own symbol and "Merken" are patched; kinds, series and their exceptions
  -- are written directly, a series keeps its activity (spec 0041).
  -- A trip may be a draft ("Entwurf", spec 0030, REQ-004): draft is set on insert and patched.
  -- The meal slots of a household are set by create_household and not written by members, and the
  -- bundled sample photo of a recipe (photo) is set only by the seed (spec 0031, REQ-014, REQ-026).
  -- A recipe's videos are written only by add_recipe_video, set_recipe_video_poster and
  -- remove_recipe_video (spec 0046).
  -- "Erinnern" of a series (reminder_*) and "Vorwarnung" of a chore (notice_days_before) are
  -- written like the other columns (spec 0059).
  -- A Dauerposten keeps its article; last_added_on is the server's (spec 0060, Decision 7).
  c_allowlist constant jsonb := $json${
    "areas":            {"insert": ["id", "household_id", "name", "sort"],
                         "patch":  ["name", "sort"], "delete": true},
    "articles":         {"insert": ["id", "household_id", "name", "name_key", "synonyms", "synonym_keys",
                                    "area_id", "diet", "is_pantry", "default_shopping_rule", "needs_review"],
                         "patch":  ["name", "name_key", "synonyms", "synonym_keys", "area_id", "diet",
                                    "is_pantry", "default_shopping_rule", "needs_review"], "delete": false},
    "stores":           {"insert": ["id", "household_id", "name", "area_order", "hidden_area_ids", "maps_url"],
                         "patch":  ["name", "area_order", "hidden_area_ids", "maps_url"], "delete": true},
    "recipes":          {"insert": ["id", "household_id", "kind", "title", "photo_path", "description",
                                    "servings", "total_minutes", "course", "cuisine", "tags", "variants", "ingredients",
                                    "steps", "lead_time", "notes", "last_cooked_on", "cooked_count", "links"],
                         "patch":  ["title", "photo_path", "description", "servings", "total_minutes", "course",
                                    "cuisine", "tags", "variants", "ingredients", "steps", "lead_time", "notes",
                                    "last_cooked_on", "cooked_count", "links"], "delete": false},
    "collection_recipes": {"insert": ["id", "household_id", "collection_id", "recipe_id", "servings", "variant_id",
                                      "sort"],
                           "patch":  ["servings", "variant_id", "sort"], "delete": true},
    "restaurants":      {"insert": ["id", "household_id", "name", "address", "lat", "lng", "maps_url", "cuisine",
                                    "price_level", "tags", "notes", "website_url", "photo_path"],
                         "patch":  ["name", "address", "lat", "lng", "maps_url", "cuisine", "price_level", "tags",
                                    "notes", "website_url", "photo_path"], "delete": false},
    "activities":       {"insert": ["id", "household_id", "name", "name_key", "description", "photo_path", "place_name",
                                    "address", "lat", "lng", "maps_url", "website_url", "created_by", "kind_id", "icon",
                                    "remembered"],
                         "patch":  ["name", "name_key", "description", "photo_path", "place_name", "address", "lat",
                                    "lng", "maps_url", "website_url", "kind_id", "icon", "remembered"], "delete": false},
    "activity_kinds":   {"insert": ["id", "household_id", "name", "name_key", "icon"],
                         "patch":  ["name", "name_key", "icon"], "delete": true},
    "activity_series":  {"insert": ["id", "household_id", "activity_id", "recipe_id", "restaurant_id", "rule", "starts_on", "ends_on", "slot_id",
                                    "starts_at", "note", "eater_ids", "guests", "reminder_day_offset", "reminder_at",
                                    "reminder_text"],
                         "patch":  ["rule", "starts_on", "ends_on", "slot_id", "starts_at", "note", "eater_ids",
                                    "guests", "reminder_day_offset", "reminder_at", "reminder_text"], "delete": true},
    "activity_series_exceptions": {"insert": ["id", "household_id", "series_id", "on_date", "moved_to", "slot_id",
                                              "starts_at"],
                                   "patch":  ["series_id", "moved_to", "slot_id", "starts_at"], "delete": true},
    "trips":            {"insert": ["id", "household_id", "from_on", "to_on", "note", "draft"],
                         "patch":  ["from_on", "to_on", "note", "draft"], "delete": true},
    "trip_members":     {"insert": ["id", "household_id", "trip_id", "member_id"],
                         "patch":  [], "delete": true},
    "packing_bags":     {"insert": ["id", "household_id", "name", "member_id", "sort"],
                         "patch":  ["name", "member_id", "sort"], "delete": true},
    "packing_bag_items": {"insert": ["id", "household_id", "bag_id", "name", "quantity", "per_day", "sort"],
                          "patch":  ["name", "quantity", "per_day", "sort"], "delete": true},
    "packing_list_bags": {"insert": ["id", "household_id", "trip_id", "bag_id", "name", "member_id", "sort"],
                          "patch":  ["bag_id", "sort"], "delete": true},
    "packing_items":    {"insert": ["id", "household_id", "list_bag_id", "name", "quantity", "per_day_quantity",
                                    "sort", "bag_item_id", "from_bag"],
                         "patch":  ["name", "quantity", "per_day_quantity", "bag_item_id", "from_bag"],
                         "delete": true},
    "feedback":         {"insert": ["id", "household_id", "kind", "text", "author_id", "screen"],
                         "patch":  ["kind", "text"], "delete": true},
    "chores":           {"insert": ["id", "household_id", "title", "room", "recurrence", "assignment", "effort",
                                    "next_due_on", "next_assignee_id", "last_done_on", "active_months", "due_time",
                                    "remind_at_due_time", "notice_days_before"],
                         "patch":  ["title", "room", "recurrence", "assignment", "effort", "next_due_on",
                                    "next_assignee_id", "last_done_on", "active_months", "due_time",
                                    "remind_at_due_time", "notice_days_before"], "delete": true},
    "chore_events":     {"insert": [],
                         "patch":  ["done_by"], "delete": false},
    "meal_plan_entries": {"insert": ["id", "household_id", "date", "slot_id", "kind", "recipe_id", "restaurant_id",
                                     "activity_id", "text", "note", "leftovers_of_entry_id", "eater_ids", "guests",
                                     "portions", "variants", "cook_id", "sort", "not_done", "starts_at",
                                     "reminder_day_offset", "reminder_at", "reminder_text", "notes"],
                          "patch":  ["date", "slot_id", "kind", "recipe_id", "restaurant_id", "activity_id", "text",
                                     "note", "leftovers_of_entry_id", "eater_ids", "guests", "portions", "variants",
                                     "cook_id", "sort", "not_done", "starts_at", "reminder_day_offset", "reminder_at",
                                     "reminder_text", "notes"],
                          "delete": true},
    "notification_settings": {"insert": [],
                              "patch":  [], "delete": false},
    "recurring_items":  {"insert": ["id", "household_id", "article_id", "count", "qty", "unit", "note", "rule",
                                    "starts_on", "paused"],
                         "patch":  ["count", "qty", "unit", "note", "rule", "starts_on", "paused"], "delete": true},
    "shopping_items":   {"insert": ["id", "household_id", "article_id"],
                         "patch":  ["article_id"], "delete": true},
    "shopping_contributions": {"insert": ["id", "household_id", "item_id", "source", "count", "qty", "unit", "note"],
                               "patch":  ["item_id", "source", "count", "qty", "unit", "note"], "delete": true},
    "households":       {"insert": [],
                         "patch":  ["name", "default_store_id"], "delete": false}
  }$json$;
  c_max_ops constant integer := 200;
  c_max_deletes constant integer := 20;
  c_max_contributions constant integer := 500;

  v_op jsonb;
  v_kind text;
  v_table text;
  v_rules jsonb;
  v_row jsonb;
  v_changes jsonb;
  v_id uuid;
  v_columns text;
  v_select text;
  v_set text;
  v_count integer;
  v_ids uuid[];
  v_results jsonb := '[]';
  v_op_count integer;
  v_delete_count integer;
  v_contribution_count integer;
begin
  if p_household_id is null
     or not exists (select 1 from private.my_household_ids() h (id) where h.id = p_household_id) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  if jsonb_typeof(p_ops) is distinct from 'array' then
    raise exception 'invalid_change' using errcode = '22023';
  end if;
  -- A domain op counts as its elements: every id of remove_contributions is a delete and an op,
  -- every entry of add_contributions, every item of restore_packing_items and every element of
  -- adopt_bag_changes is an op (its deletes count as deletes). replace_entry_contributions counts
  -- as its entries and as one delete (spec 0021, REQ-007). The
  -- contributions of all entries are capped too.
  -- complete_chore counts as a delete: done of a one-off chore deletes it, which is known only
  -- once the chore is locked.
  select coalesce(sum(case when o ->> 'kind' = 'remove_contributions' and jsonb_typeof(o -> 'ids') = 'array'
                             then greatest(jsonb_array_length(o -> 'ids'), 1)
                           when o ->> 'kind' in ('add_contributions', 'replace_entry_contributions')
                                and jsonb_typeof(o -> 'entries') = 'array'
                             then greatest(jsonb_array_length(o -> 'entries'), 1)
                           when o ->> 'kind' = 'restore_packing_items' and jsonb_typeof(o -> 'items') = 'array'
                             then greatest(jsonb_array_length(o -> 'items'), 1)
                           when o ->> 'kind' = 'adopt_bag_changes' and jsonb_typeof(o -> 'change') = 'object'
                             then greatest(coalesce(jsonb_array_length(case when jsonb_typeof(o -> 'change' -> 'insert') = 'array' then o -> 'change' -> 'insert' end), 0)
                                           + coalesce(jsonb_array_length(case when jsonb_typeof(o -> 'change' -> 'update') = 'array' then o -> 'change' -> 'update' end), 0)
                                           + coalesce(jsonb_array_length(case when jsonb_typeof(o -> 'change' -> 'delete') = 'array' then o -> 'change' -> 'delete' end), 0), 1)
                           else 1 end), 0),
         count(*) filter (where o ->> 'kind' in ('delete', 'complete_chore', 'remove_chore_event',
                                                 'replace_entry_contributions'))
           + coalesce(sum(jsonb_array_length(o -> 'ids'))
                        filter (where o ->> 'kind' = 'remove_contributions' and jsonb_typeof(o -> 'ids') = 'array'), 0)
           + coalesce(sum(jsonb_array_length(o -> 'change' -> 'delete'))
                        filter (where o ->> 'kind' = 'adopt_bag_changes' and jsonb_typeof(o -> 'change') = 'object'
                                  and jsonb_typeof(o -> 'change' -> 'delete') = 'array'), 0),
         coalesce(sum(c.contributions), 0)
  into v_op_count, v_delete_count, v_contribution_count
  from jsonb_array_elements(p_ops) o
  cross join lateral (
    select count(*) as contributions
    from jsonb_array_elements(case when o ->> 'kind' in ('add_contributions', 'replace_entry_contributions')
                                        and jsonb_typeof(o -> 'entries') = 'array'
                                   then o -> 'entries' else '[]' end) e
    cross join lateral jsonb_array_elements(case when jsonb_typeof(e -> 'contributions') = 'array'
                                                 then e -> 'contributions' else '[]' end) x
  ) c;
  if v_op_count > c_max_ops or v_delete_count > c_max_deletes or v_contribution_count > c_max_contributions then
    raise exception 'too_many_changes' using errcode = '22023';
  end if;

  for v_op in select o.value from jsonb_array_elements(p_ops) o loop
    if jsonb_typeof(v_op) is distinct from 'object' then
      raise exception 'invalid_change' using errcode = '22023';
    end if;
    v_kind := v_op ->> 'kind';

    -- Domain ops: the same internal functions as the store/list RPCs; add_contributions puts the
    -- entries on the shopping list of p_household_id.
    if v_kind = 'add_contributions' then
      v_results := v_results || jsonb_build_array(private.add_shopping_contributions(p_household_id, v_op -> 'entries'));
      continue;
    elsif v_kind = 'change_chore_event_day' then
      v_results := v_results || jsonb_build_array(private.change_chore_event_day(p_household_id, v_op -> 'change'));
      continue;
    elsif v_kind = 'replace_entry_contributions' then
      v_results := v_results || jsonb_build_array(
        private.replace_entry_contributions(p_household_id, v_op -> 'entry_ids', v_op -> 'entries'));
      continue;
    elsif v_kind = 'remove_contributions' then
      if jsonb_typeof(v_op -> 'ids') is distinct from 'array' then
        raise exception 'invalid_change' using errcode = '22023';
      end if;
      v_ids := array(select x::uuid from jsonb_array_elements_text(v_op -> 'ids') x);
      v_results := v_results || jsonb_build_array(private.remove_contributions(v_ids, p_household_id));
      continue;
    elsif v_kind = 'complete_chore' then
      v_results := v_results || jsonb_build_array(private.complete_chore(p_household_id, v_op -> 'completion'));
      continue;
    elsif v_kind = 'remove_chore_event' then
      if jsonb_typeof(v_op -> 'id') is distinct from 'string' then
        raise exception 'invalid_change' using errcode = '22023';
      end if;
      v_results := v_results || jsonb_build_array(private.remove_chore_event(p_household_id, (v_op ->> 'id')::uuid));
      continue;
    elsif v_kind = 'restore_packing_items' then
      v_results := v_results || jsonb_build_array(private.restore_packing_items(p_household_id, v_op -> 'items'));
      continue;
    elsif v_kind = 'adopt_bag_changes' then
      v_results := v_results || jsonb_build_array(private.adopt_bag_changes(p_household_id, v_op -> 'change'));
      continue;
    end if;

    -- Row ops: the table must be a key of the allowlist (exact match, so no quoting tricks).
    v_table := case when jsonb_typeof(v_op -> 'table') = 'string' then v_op ->> 'table' end;
    v_rules := c_allowlist -> v_table;
    if v_rules is null or v_kind is null or v_kind not in ('insert', 'patch', 'delete') then
      raise exception 'invalid_change' using errcode = '22023';
    end if;

    if v_kind = 'insert' then
      v_row := v_op -> 'row';
      if jsonb_array_length(v_rules -> 'insert') = 0
         or jsonb_typeof(v_row) is distinct from 'object'
         or exists (select 1 from jsonb_object_keys(v_row) k where not (v_rules -> 'insert') ? k)
         or (v_row ? 'household_id' and lower(v_row ->> 'household_id') is distinct from p_household_id::text) then
        raise exception 'invalid_change' using errcode = '22023';
      end if;
      v_row := v_row || jsonb_build_object('household_id', p_household_id);
      select string_agg(format('%I', k), ', '), string_agg(format('r.%I', k), ', ')
      into v_columns, v_select
      from jsonb_object_keys(v_row) k;
      execute format(
        'insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I, $1) r',
        v_table, v_columns, v_select, v_table)
      using v_row;

    elsif v_kind = 'patch' then
      v_changes := v_op -> 'changes';
      if jsonb_typeof(v_op -> 'id') is distinct from 'string'
         or jsonb_typeof(v_changes) is distinct from 'object'
         or v_changes = '{}'::jsonb
         or exists (select 1 from jsonb_object_keys(v_changes) k where not (v_rules -> 'patch') ? k) then
        raise exception 'invalid_change' using errcode = '22023';
      end if;
      v_id := (v_op ->> 'id')::uuid;
      if v_table = 'households' and v_id <> p_household_id then
        raise exception 'invalid_change' using errcode = '22023';
      end if;
      select string_agg(format('%1$I = r.%1$I', k), ', ') into v_set from jsonb_object_keys(v_changes) k;
      execute format(
        'update public.%I t set %s from jsonb_populate_record(null::public.%I, $1) r '
        'where t.id = $2 and t.%I = $3',
        v_table, v_set, v_table, case when v_table = 'households' then 'id' else 'household_id' end)
      using v_changes, v_id, p_household_id;
      get diagnostics v_count = row_count;
      if v_count = 0 then
        raise exception 'row_not_found' using errcode = 'P0002';
      end if;

    else -- delete; a row that is already gone is fine (undo, or deleted by someone else)
      if not (v_rules -> 'delete')::boolean or jsonb_typeof(v_op -> 'id') is distinct from 'string' then
        raise exception 'invalid_change' using errcode = '22023';
      end if;
      execute format('delete from public.%I t where t.id = $1 and t.household_id = $2', v_table)
      using (v_op ->> 'id')::uuid, p_household_id;
    end if;
  end loop;

  return jsonb_build_object('applied', jsonb_array_length(p_ops), 'results', v_results);
end
$$;

-- ---------------------------------------------------------------------------------------------
-- delete_recipe / restore_recipe: the recipe's series go and come back with it
-- ---------------------------------------------------------------------------------------------

create or replace function private.delete_recipe(p_recipe_id uuid, p_today date, p_with_list boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household_id uuid := private.my_recipe_household_id(p_recipe_id);
  v_recipe public.recipes;
  v_converted jsonb;
  v_removed_ids uuid[];
  v_removed jsonb;
  v_collection_recipes jsonb;
  v_list jsonb := '[]';
  v_chunk integer;
begin
  perform private.check_today(p_today);

  select r.* into v_recipe
  from public.recipes r
  where r.household_id = v_household_id and r.id = p_recipe_id
  for update;
  if not found then
    raise exception 'recipe_not_found' using errcode = 'P0002';
  end if;
  perform 1 from public.meal_plan_entries e
  where e.household_id = v_household_id and e.recipe_id = p_recipe_id
  for update;
  select coalesce(jsonb_agg(to_jsonb(c) order by c.id), '[]')
  into v_collection_recipes
  from (
    select c.* from public.collection_recipes c
    where c.household_id = v_household_id and (c.collection_id = p_recipe_id or c.recipe_id = p_recipe_id)
    for update
  ) c;

  delete from private.deletions d
  where d.household_id = v_household_id and d.deleted_at <= now() - interval '1 hour';

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', e.id, 'kind', e.kind, 'recipe_id', e.recipe_id, 'text', e.text, 'variants', e.variants,
           'new_text', case when e.kind = 'leftovers' then 'Reste von ' || v_recipe.title else v_recipe.title end)
           order by e.id), '[]')
  into v_converted
  from public.meal_plan_entries e
  where e.household_id = v_household_id and e.recipe_id = p_recipe_id and e.date <= p_today;

  v_removed_ids := array(
    with recursive removed (id) as (
      select e.id from public.meal_plan_entries e
      where e.household_id = v_household_id and e.recipe_id = p_recipe_id and (e.date is null or e.date > p_today)
      union
      select l.id from public.meal_plan_entries l
      join removed r on l.leftovers_of_entry_id = r.id
      where l.household_id = v_household_id and l.kind = 'leftovers' and l.recipe_id is null
    )
    select r.id from removed r);
  perform 1 from public.meal_plan_entries e
  where e.household_id = v_household_id and e.id = any (v_removed_ids)
  for update;

  select coalesce(jsonb_agg(to_jsonb(e) order by e.id), '[]')
  into v_removed
  from public.meal_plan_entries e
  where e.household_id = v_household_id and e.id = any (v_removed_ids);

  -- "Zutaten auch von der Liste nehmen" (spec 0023, Decision 15): the contributions of the entries
  -- that go, on open items, as restore_cleared_items takes them back for "Rückgängig"; then off
  -- the list with spec 0021's replace_entry_contributions (≤ 200 entries per call).
  if coalesce(p_with_list, false) and cardinality(v_removed_ids) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object('item', to_jsonb(i), 'contributions', own.rows)
                              order by i.id), '[]')
    into v_list
    from public.shopping_items i
    cross join lateral (
      select jsonb_agg(to_jsonb(c) order by c.id) as rows
      from public.shopping_contributions c
      where c.household_id = i.household_id and c.item_id = i.id
        and c.source ->> 'kind' = 'recipe'
        and lower(c.source ->> 'entryId') = any (array(select x::text from unnest(v_removed_ids) x))
    ) own
    where i.household_id = v_household_id and not i.checked and own.rows is not null;
    for v_chunk in 0 .. (cardinality(v_removed_ids) - 1) / 200 loop
      perform private.replace_entry_contributions(
        v_household_id, to_jsonb(v_removed_ids[v_chunk * 200 + 1 : v_chunk * 200 + 200]), '[]');
    end loop;
  end if;

  insert into private.deletions as d (household_id, kind, target_id, deleted_by, deleted_at, snapshot)
  values (v_household_id, 'recipe', p_recipe_id, auth.uid(), now(), jsonb_build_object(
    'recipe', to_jsonb(v_recipe),
    'ratings', (select coalesce(jsonb_agg(jsonb_build_object('member_id', r.member_id, 'stars', r.stars)), '[]')
                from public.recipe_ratings r
                where r.household_id = v_household_id and r.recipe_id = p_recipe_id),
    'favorites', (select coalesce(jsonb_agg(f.member_id), '[]')
                  from public.recipe_favorites f
                  where f.household_id = v_household_id and f.recipe_id = p_recipe_id),
    'converted', v_converted,
    'removed', v_removed,
    'collection_recipes', v_collection_recipes,
    'list', v_list,
    'series', (select coalesce(jsonb_agg(to_jsonb(s) order by s.id), '[]')
               from public.activity_series s
               where s.household_id = v_household_id and s.recipe_id = p_recipe_id),
    'exceptions', (select coalesce(jsonb_agg(to_jsonb(x) order by x.id), '[]')
                   from public.activity_series_exceptions x
                   join public.activity_series s on s.household_id = x.household_id and s.id = x.series_id
                   where s.household_id = v_household_id and s.recipe_id = p_recipe_id)))
  on conflict (household_id, kind, target_id) do update
    set deleted_by = excluded.deleted_by, deleted_at = excluded.deleted_at, snapshot = excluded.snapshot;

  update public.meal_plan_entries e
  set kind = 'text', recipe_id = null, variants = '[]', text = c.new_text
  from jsonb_to_recordset(v_converted) c (id uuid, new_text text)
  where e.household_id = v_household_id and e.id = c.id;

  delete from public.meal_plan_entries e
  where e.household_id = v_household_id
    and e.id in (select (x ->> 'id')::uuid from jsonb_array_elements(v_removed) x);

  delete from public.recipes r where r.household_id = v_household_id and r.id = p_recipe_id;

  return jsonb_build_object(
    'converted', jsonb_array_length(v_converted),
    'removed', jsonb_array_length(v_removed),
    'collections', (select count(*)::integer from jsonb_array_elements(v_collection_recipes) c
                    where (c ->> 'recipe_id')::uuid = p_recipe_id));
end
$$;

create or replace function private.restore_recipe(p_recipe_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deletion private.deletions := private.my_deletion('recipe', p_recipe_id);
  v_snapshot jsonb := v_deletion.snapshot;
  v_household_id uuid := v_deletion.household_id;
  v_existing_household_id uuid;
begin
  select r.household_id into v_existing_household_id from public.recipes r where r.id = p_recipe_id;
  if v_existing_household_id = v_household_id then
    return false;
  elsif v_existing_household_id is not null then
    raise exception 'recipe_not_restorable' using errcode = 'P0002';
  end if;

  perform pg_catalog.set_config('housekeeping.keep_created_at', 'on', true);
  insert into public.recipes (id, household_id, kind, title, photo, photo_path, description, servings, total_minutes,
                              course, cuisine, tags, variants, ingredients, steps, lead_time, notes, last_cooked_on,
                              cooked_count, links, videos, photos, created_at)
  select r.id, v_household_id, r.kind, r.title, r.photo, r.photo_path, r.description, r.servings, r.total_minutes,
         r.course, r.cuisine, r.tags, r.variants, r.ingredients, r.steps, r.lead_time, r.notes, r.last_cooked_on,
         r.cooked_count, r.links, coalesce(r.videos, '[]'), coalesce(r.photos, '[]'), r.created_at
  from jsonb_populate_record(null::public.recipes, v_snapshot -> 'recipe') r;
  perform pg_catalog.set_config('housekeeping.keep_created_at', 'off', true);

  insert into public.recipe_ratings (household_id, recipe_id, member_id, stars)
  select v_household_id, p_recipe_id, x.member_id, x.stars
  from jsonb_to_recordset(v_snapshot -> 'ratings') x (member_id uuid, stars numeric)
  where exists (select 1 from public.household_members m
                where m.household_id = v_household_id and m.profile_id = x.member_id);

  insert into public.recipe_favorites (household_id, recipe_id, member_id)
  select v_household_id, p_recipe_id, x.member_id
  from jsonb_array_elements_text(v_snapshot -> 'favorites') f (member_id_text)
  cross join lateral (select f.member_id_text::uuid as member_id) x
  where exists (select 1 from public.household_members m
                where m.household_id = v_household_id and m.profile_id = x.member_id);

  insert into public.collection_recipes (id, household_id, collection_id, recipe_id, servings, variant_id, sort)
  select c.id, v_household_id, c.collection_id, c.recipe_id, c.servings, c.variant_id, c.sort
  from jsonb_populate_recordset(null::public.collection_recipes, v_snapshot -> 'collection_recipes') c
  where exists (select 1 from public.recipes r
                where r.household_id = v_household_id
                  and r.id = case when c.collection_id = p_recipe_id then c.recipe_id else c.collection_id end)
  order by c.collection_id, c.sort, c.id
  on conflict (household_id, collection_id, recipe_id) do nothing;

  -- Spec 0071, REQ-007: its series come back with their exceptions.
  insert into public.activity_series (id, household_id, recipe_id, rule, starts_on, ends_on, slot_id, starts_at,
                                      note, eater_ids, guests, reminder_day_offset, reminder_at, reminder_text)
  select s.id, v_household_id, p_recipe_id, s.rule, s.starts_on, s.ends_on, s.slot_id, s.starts_at, s.note,
         array(select u.id from unnest(s.eater_ids) with ordinality u (id, ord)
               where exists (select 1 from public.household_members m
                             where m.household_id = v_household_id and m.profile_id = u.id)
               order by u.ord),
         s.guests, s.reminder_day_offset, s.reminder_at, s.reminder_text
  from jsonb_populate_recordset(null::public.activity_series, coalesce(v_snapshot -> 'series', '[]')) s
  where exists (select 1 from public.households h, jsonb_array_elements(h.meal_slots) x
                where h.id = v_household_id and (x ->> 'id')::uuid = s.slot_id)
  on conflict (id) do nothing;

  insert into public.activity_series_exceptions (id, household_id, series_id, on_date, moved_to, slot_id, starts_at)
  select x.id, v_household_id, x.series_id, x.on_date, x.moved_to,
         case when exists (select 1 from public.households h, jsonb_array_elements(h.meal_slots) y
                           where h.id = v_household_id and (y ->> 'id')::uuid = x.slot_id) then x.slot_id end,
         x.starts_at
  from jsonb_populate_recordset(null::public.activity_series_exceptions, coalesce(v_snapshot -> 'exceptions', '[]')) x
  where exists (select 1 from public.activity_series s where s.household_id = v_household_id and s.id = x.series_id)
  on conflict (id) do nothing;

  perform private.restore_plan_entries(v_household_id, v_snapshot -> 'removed');

  update public.meal_plan_entries e
  set kind = c.kind, recipe_id = c.recipe_id, text = c.text, variants = c.variants
  from jsonb_to_recordset(v_snapshot -> 'converted') c (id uuid, kind text, recipe_id uuid, text text, variants jsonb,
                                                        new_text text)
  where e.household_id = v_household_id and e.id = c.id
    and e.kind = 'text' and e.recipe_id is null and e.text = c.new_text;

  -- The ingredients taken off the list with the recipe come back (spec 0023, Decision 15).
  if jsonb_array_length(coalesce(v_snapshot -> 'list', '[]')) > 0 then
    perform private.restore_cleared_items(v_household_id, v_snapshot -> 'list');
  end if;

  delete from private.deletions d
  where d.household_id = v_household_id and d.kind = 'recipe' and d.target_id = p_recipe_id;
  return true;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- delete_restaurant / restore_restaurant: the restaurant's series go and come back with it
-- ---------------------------------------------------------------------------------------------

create or replace function private.delete_restaurant(p_restaurant_id uuid, p_today date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household_id uuid := private.my_restaurant_household_id(p_restaurant_id);
  v_restaurant public.restaurants;
  v_converted jsonb;
  v_removed jsonb;
begin
  perform private.check_today(p_today);

  select r.* into v_restaurant
  from public.restaurants r
  where r.household_id = v_household_id and r.id = p_restaurant_id
  for update;
  if not found then
    raise exception 'restaurant_not_found' using errcode = 'P0002';
  end if;
  perform 1 from public.meal_plan_entries e
  where e.household_id = v_household_id and e.restaurant_id = p_restaurant_id
  for update;

  delete from private.deletions d
  where d.household_id = v_household_id and d.deleted_at <= now() - interval '1 hour';

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', e.id, 'kind', e.kind, 'restaurant_id', e.restaurant_id, 'activity_id', e.activity_id,
           'text', e.text, 'note', e.note, 'starts_at', e.starts_at,
           'new_text', v_restaurant.name || coalesce(' (' || nullif(e.note, '') || ')', ''))
           order by e.id), '[]')
  into v_converted
  from public.meal_plan_entries e
  where e.household_id = v_household_id and e.restaurant_id = p_restaurant_id and e.date <= p_today;

  select coalesce(jsonb_agg(to_jsonb(e) order by e.id), '[]')
  into v_removed
  from public.meal_plan_entries e
  where e.household_id = v_household_id and e.restaurant_id = p_restaurant_id
    and (e.date is null or e.date > p_today);

  insert into private.deletions as d (household_id, kind, target_id, deleted_by, deleted_at, snapshot)
  values (v_household_id, 'restaurant', p_restaurant_id, auth.uid(), now(), jsonb_build_object(
    'restaurant', to_jsonb(v_restaurant),
    'ratings', (select coalesce(jsonb_agg(jsonb_build_object('member_id', r.member_id, 'stars', r.stars)), '[]')
                from public.restaurant_ratings r
                where r.household_id = v_household_id and r.restaurant_id = p_restaurant_id),
    'favorites', (select coalesce(jsonb_agg(f.member_id), '[]')
                  from public.restaurant_favorites f
                  where f.household_id = v_household_id and f.restaurant_id = p_restaurant_id),
    'converted', v_converted,
    'removed', v_removed,
    'series', (select coalesce(jsonb_agg(to_jsonb(s) order by s.id), '[]')
               from public.activity_series s
               where s.household_id = v_household_id and s.restaurant_id = p_restaurant_id),
    'exceptions', (select coalesce(jsonb_agg(to_jsonb(x) order by x.id), '[]')
                   from public.activity_series_exceptions x
                   join public.activity_series s on s.household_id = x.household_id and s.id = x.series_id
                   where s.household_id = v_household_id and s.restaurant_id = p_restaurant_id)))
  on conflict (household_id, kind, target_id) do update
    set deleted_by = excluded.deleted_by, deleted_at = excluded.deleted_at, snapshot = excluded.snapshot;

  update public.meal_plan_entries e
  set kind = 'text', restaurant_id = null, starts_at = null, note = null, text = c.new_text
  from jsonb_to_recordset(v_converted) c (id uuid, new_text text)
  where e.household_id = v_household_id and e.id = c.id;

  delete from public.meal_plan_entries e
  where e.household_id = v_household_id
    and e.id in (select (x ->> 'id')::uuid from jsonb_array_elements(v_removed) x);

  delete from public.restaurants r where r.household_id = v_household_id and r.id = p_restaurant_id;

  return jsonb_build_object('converted', jsonb_array_length(v_converted), 'removed', jsonb_array_length(v_removed));
end
$$;

create or replace function private.restore_restaurant(p_restaurant_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deletion private.deletions := private.my_deletion('restaurant', p_restaurant_id);
  v_snapshot jsonb := v_deletion.snapshot;
  v_household_id uuid := v_deletion.household_id;
  v_existing_household_id uuid;
begin
  select r.household_id into v_existing_household_id from public.restaurants r where r.id = p_restaurant_id;
  if v_existing_household_id = v_household_id then
    return false;
  elsif v_existing_household_id is not null then
    raise exception 'restaurant_not_restorable' using errcode = 'P0002';
  end if;

  perform pg_catalog.set_config('housekeeping.keep_created_at', 'on', true);
  insert into public.restaurants (id, household_id, name, address, lat, lng, maps_url, cuisine, price_level, tags,
                                  notes, website_url, photo_path, created_at)
  select r.id, v_household_id, r.name, r.address, r.lat, r.lng, r.maps_url, r.cuisine, r.price_level, r.tags,
         r.notes, r.website_url, r.photo_path, r.created_at
  from jsonb_populate_record(null::public.restaurants, v_snapshot -> 'restaurant') r;
  perform pg_catalog.set_config('housekeeping.keep_created_at', 'off', true);

  insert into public.restaurant_ratings (household_id, restaurant_id, member_id, stars)
  select v_household_id, p_restaurant_id, x.member_id, x.stars
  from jsonb_to_recordset(v_snapshot -> 'ratings') x (member_id uuid, stars numeric)
  where exists (select 1 from public.household_members m
                where m.household_id = v_household_id and m.profile_id = x.member_id);

  insert into public.restaurant_favorites (household_id, restaurant_id, member_id)
  select v_household_id, p_restaurant_id, f.member_id::uuid
  from jsonb_array_elements_text(v_snapshot -> 'favorites') f (member_id)
  where exists (select 1 from public.household_members m
                where m.household_id = v_household_id and m.profile_id = f.member_id::uuid);

  -- Spec 0071, REQ-007: its series come back with their exceptions.
  insert into public.activity_series (id, household_id, restaurant_id, rule, starts_on, ends_on, slot_id, starts_at,
                                      note, eater_ids, guests, reminder_day_offset, reminder_at, reminder_text)
  select s.id, v_household_id, p_restaurant_id, s.rule, s.starts_on, s.ends_on, s.slot_id, s.starts_at, s.note,
         array(select u.id from unnest(s.eater_ids) with ordinality u (id, ord)
               where exists (select 1 from public.household_members m
                             where m.household_id = v_household_id and m.profile_id = u.id)
               order by u.ord),
         s.guests, s.reminder_day_offset, s.reminder_at, s.reminder_text
  from jsonb_populate_recordset(null::public.activity_series, coalesce(v_snapshot -> 'series', '[]')) s
  where exists (select 1 from public.households h, jsonb_array_elements(h.meal_slots) x
                where h.id = v_household_id and (x ->> 'id')::uuid = s.slot_id)
  on conflict (id) do nothing;

  insert into public.activity_series_exceptions (id, household_id, series_id, on_date, moved_to, slot_id, starts_at)
  select x.id, v_household_id, x.series_id, x.on_date, x.moved_to,
         case when exists (select 1 from public.households h, jsonb_array_elements(h.meal_slots) y
                           where h.id = v_household_id and (y ->> 'id')::uuid = x.slot_id) then x.slot_id end,
         x.starts_at
  from jsonb_populate_recordset(null::public.activity_series_exceptions, coalesce(v_snapshot -> 'exceptions', '[]')) x
  where exists (select 1 from public.activity_series s where s.household_id = v_household_id and s.id = x.series_id)
  on conflict (id) do nothing;

  perform private.restore_plan_entries(v_household_id, v_snapshot -> 'removed');
  perform private.restore_converted_entries(v_household_id, v_snapshot -> 'converted');

  delete from private.deletions d
  where d.household_id = v_household_id and d.kind = 'restaurant' and d.target_id = p_restaurant_id;
  return true;
end
$$;
