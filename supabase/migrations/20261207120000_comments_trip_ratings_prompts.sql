-- Specs 0098 (Kommentare), 0099 (Reisen bewerten) and 0101 (gespeicherte Prompts): one migration
-- for the three, so apply_changes and sync_pull are redefined once. Additive only (30-database).
--
-- * visit_ratings.comment (0098, REQ-001): the comment of a person's rating of one visit; it lives and
--   goes with the stars. Written only by set_visit_comment for the caller's own existing rating;
--   set_visit_rating (older app versions) never touches it.
-- * item_comments (0098, REQ-003): comments written at a recipe, restaurant or activity, any number
--   per person. author_id is the caller (insert trigger), never patched; members read all, only the
--   author changes or deletes (own policies, not attach_household_policies).
-- * trip_ratings (0099): stars and an optional comment per member and trip, written only by
--   set_trip_rating (member of the household, on the trip, trip not a draft and ended by the
--   household's today). Read like visit_ratings.
-- * saved_prompts (0101): prompts of the household's AI Agent; author_id set on insert; every member
--   may change and delete (Enrico 07.12.).
-- * apply_changes: item_comments and saved_prompts (otherwise unchanged from 20261207090000);
--   sync_pull: the three new tables (otherwise unchanged from 20261203150000).

-- ---------------------------------------------------------------------------------------------
-- visit_ratings.comment and set_visit_comment
-- ---------------------------------------------------------------------------------------------

alter table public.visit_ratings
  add column comment text
    constraint visit_ratings_comment_valid check (
      char_length(comment) between 1 and 1000
      and comment !~ '[\u0001-\u0009\u000b-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]');

create function private.set_visit_comment(p_entry_id uuid, p_comment text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_comment text := nullif(btrim(p_comment), '');
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  update public.visit_ratings r
  set comment = v_comment
  from public.household_members m
  where r.entry_id = p_entry_id and r.member_id = auth.uid()
    and m.household_id = r.household_id and m.profile_id = auth.uid();
  if not found then
    raise exception 'no_rating' using errcode = 'P0002';
  end if;
end
$$;

create function public.set_visit_comment(entry_id uuid, comment text)
returns void
language sql
set search_path = ''
as $$ select private.set_visit_comment($1, $2) $$;

revoke all on function private.set_visit_comment(uuid, text) from public, anon;
revoke all on function public.set_visit_comment(uuid, text) from public, anon;
grant execute on function private.set_visit_comment(uuid, text) to authenticated;
grant execute on function public.set_visit_comment(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- item_comments
-- ---------------------------------------------------------------------------------------------

create table public.item_comments (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  recipe_id uuid,
  restaurant_id uuid,
  activity_id uuid,
  author_id uuid,
  text text not null
    constraint item_comments_text_valid check (
      char_length(btrim(text)) between 1 and 2000
      and text !~ '[\u0001-\u0009\u000b-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint item_comments_household_id_id_key unique (household_id, id),
  constraint item_comments_one_target check (num_nonnulls(recipe_id, restaurant_id, activity_id) = 1),
  constraint item_comments_recipe_fkey foreign key (household_id, recipe_id)
    references public.recipes (household_id, id) on delete cascade,
  constraint item_comments_restaurant_fkey foreign key (household_id, restaurant_id)
    references public.restaurants (household_id, id) on delete cascade,
  constraint item_comments_activity_fkey foreign key (household_id, activity_id)
    references public.activities (household_id, id) on delete cascade,
  constraint item_comments_author_fkey foreign key (household_id, author_id)
    references public.household_members (household_id, profile_id) on delete set null (author_id)
);

create index item_comments_household_id_updated_at_idx on public.item_comments (household_id, updated_at);
create index item_comments_recipe_idx on public.item_comments (household_id, recipe_id) where recipe_id is not null;
create index item_comments_restaurant_idx on public.item_comments (household_id, restaurant_id)
  where restaurant_id is not null;
create index item_comments_activity_idx on public.item_comments (household_id, activity_id)
  where activity_id is not null;
create index item_comments_author_idx on public.item_comments (household_id, author_id);

-- Before insert: the author is the signed-in caller, whatever the client sent (as feedback).
create function private.set_author_id()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.author_id := coalesce(auth.uid(), new.author_id);
  return new;
end
$$;

revoke all on function private.set_author_id() from public, anon, authenticated;

create trigger item_comments_set_author before insert on public.item_comments
  for each row execute function private.set_author_id();

alter table public.item_comments enable row level security;
grant select, delete on public.item_comments to authenticated;
grant insert (id, household_id, recipe_id, restaurant_id, activity_id, text, author_id)
  on public.item_comments to authenticated;
grant update (text) on public.item_comments to authenticated;
create policy item_comments_select on public.item_comments for select to authenticated
  using (household_id in (select private.my_household_ids()));
create policy item_comments_insert on public.item_comments for insert to authenticated
  with check (household_id in (select private.my_household_ids()));
create policy item_comments_update on public.item_comments for update to authenticated
  using (household_id in (select private.my_household_ids()) and author_id = (select auth.uid()))
  with check (household_id in (select private.my_household_ids()) and author_id = (select auth.uid()));
create policy item_comments_delete on public.item_comments for delete to authenticated
  using (household_id in (select private.my_household_ids()) and author_id = (select auth.uid()));
select private.attach_sync_triggers('public.item_comments');

-- ---------------------------------------------------------------------------------------------
-- trip_ratings and set_trip_rating
-- ---------------------------------------------------------------------------------------------

create table public.trip_ratings (
  id text not null generated always as (trip_id::text || ':' || member_id::text) stored,
  household_id uuid not null references public.households (id) on delete cascade,
  trip_id uuid not null,
  member_id uuid not null,
  stars numeric(2,1) not null
    constraint trip_ratings_stars_valid check (stars between 0.5 and 5 and stars * 2 = trunc(stars * 2)),
  comment text
    constraint trip_ratings_comment_valid check (
      char_length(comment) between 1 and 1000
      and comment !~ '[\u0001-\u0009\u000b-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (household_id, trip_id, member_id),
  constraint trip_ratings_household_id_id_key unique (household_id, id),
  constraint trip_ratings_trip_fkey foreign key (household_id, trip_id)
    references public.trips (household_id, id) on delete cascade,
  constraint trip_ratings_member_fkey foreign key (household_id, member_id)
    references public.household_members (household_id, profile_id) on delete cascade
);

create index trip_ratings_household_id_updated_at_idx on public.trip_ratings (household_id, updated_at);
create index trip_ratings_household_id_member_id_idx on public.trip_ratings (household_id, member_id);

alter table public.trip_ratings enable row level security;
grant select on public.trip_ratings to authenticated;
create policy trip_ratings_select on public.trip_ratings for select to authenticated
  using (household_id in (select private.my_household_ids()));
select private.attach_sync_triggers('public.trip_ratings', array['trip_id', 'member_id']);

-- Rates one trip for the caller with an optional comment; null stars take hers back (with the
-- comment). Rating needs a trip of her household that is no draft, has ended by the household's
-- today (its last day counts) and has her among its people.
create function private.set_trip_rating(p_trip_id uuid, p_stars numeric, p_comment text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trip public.trips;
  v_today date;
  v_comment text := nullif(btrim(p_comment), '');
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  select t.* into v_trip
  from public.trips t
  join public.household_members m on m.household_id = t.household_id and m.profile_id = auth.uid()
  where t.id = p_trip_id
  for share of t;
  if not found then
    raise exception 'trip_not_found' using errcode = 'P0002';
  end if;
  if p_stars is null then
    delete from public.trip_ratings r
    where r.household_id = v_trip.household_id and r.trip_id = v_trip.id and r.member_id = auth.uid();
    return;
  end if;
  if not (p_stars between 0.5 and 5 and p_stars * 2 = trunc(p_stars * 2)) then
    raise exception 'invalid_stars' using errcode = '22023';
  end if;
  select (now() at time zone h.timezone)::date into v_today
  from public.households h where h.id = v_trip.household_id;
  if v_trip.draft or v_trip.to_on > v_today then
    raise exception 'trip_not_ratable' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.trip_members tm
    where tm.household_id = v_trip.household_id and tm.trip_id = v_trip.id and tm.member_id = auth.uid()
  ) then
    raise exception 'not_there' using errcode = '42501';
  end if;
  insert into public.trip_ratings (household_id, trip_id, member_id, stars, comment)
  values (v_trip.household_id, v_trip.id, auth.uid(), p_stars, v_comment)
  on conflict (household_id, trip_id, member_id) do update
    set stars = excluded.stars, comment = excluded.comment;
end
$$;

create function public.set_trip_rating(trip_id uuid, stars numeric, comment text)
returns void
language sql
set search_path = ''
as $$ select private.set_trip_rating($1, $2, $3) $$;

revoke all on function private.set_trip_rating(uuid, numeric, text) from public, anon;
revoke all on function public.set_trip_rating(uuid, numeric, text) from public, anon;
grant execute on function private.set_trip_rating(uuid, numeric, text) to authenticated;
grant execute on function public.set_trip_rating(uuid, numeric, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- saved_prompts
-- ---------------------------------------------------------------------------------------------

create table public.saved_prompts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  author_id uuid,
  title text not null
    constraint saved_prompts_title_valid check (
      char_length(btrim(title)) between 1 and 80
      and title !~ '[\u0001-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]'),
  prompt text not null
    constraint saved_prompts_prompt_valid check (
      char_length(btrim(prompt)) between 1 and 8000
      and prompt !~ '[\u0001-\u0009\u000b-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint saved_prompts_household_id_id_key unique (household_id, id),
  constraint saved_prompts_author_fkey foreign key (household_id, author_id)
    references public.household_members (household_id, profile_id) on delete set null (author_id)
);

create index saved_prompts_household_id_updated_at_idx on public.saved_prompts (household_id, updated_at);
create index saved_prompts_author_idx on public.saved_prompts (household_id, author_id);

create trigger saved_prompts_set_author before insert on public.saved_prompts
  for each row execute function private.set_author_id();

grant select, delete on public.saved_prompts to authenticated;
grant insert (id, household_id, title, prompt, author_id) on public.saved_prompts to authenticated;
grant update (title, prompt) on public.saved_prompts to authenticated;
select private.attach_household_policies('public.saved_prompts');
select private.attach_sync_triggers('public.saved_prompts');

-- ---------------------------------------------------------------------------------------------
-- apply_changes: item_comments and saved_prompts (otherwise unchanged from 20261207090000)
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
  -- A trip may be a draft ("Entwurf", spec 0030, REQ-004): draft is set on insert and patched, so
  -- is its kind ("Reise" or "Urlaub", spec 0080, REQ-001).
  -- Who moved a chore by hand (postponed_*) is set by the database only (spec 0080, REQ-003).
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
                                    "starts_at", "ends_at", "note", "eater_ids", "guests", "reminder_day_offset",
                                    "reminder_at", "reminder_text"],
                         "patch":  ["rule", "starts_on", "ends_on", "slot_id", "starts_at", "ends_at", "note", "eater_ids",
                                    "guests", "reminder_day_offset", "reminder_at", "reminder_text"], "delete": true},
    "activity_series_exceptions": {"insert": ["id", "household_id", "series_id", "on_date", "moved_to", "slot_id",
                                              "starts_at", "ends_at"],
                                   "patch":  ["series_id", "moved_to", "slot_id", "starts_at", "ends_at"], "delete": true},
    "trips":            {"insert": ["id", "household_id", "from_on", "to_on", "note", "draft", "kind"],
                         "patch":  ["from_on", "to_on", "note", "draft", "kind"], "delete": true},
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
                                     "portions", "variants", "cook_id", "sort", "not_done", "starts_at", "ends_at",
                                     "reminder_day_offset", "reminder_at", "reminder_text", "notes"],
                          "patch":  ["date", "slot_id", "kind", "recipe_id", "restaurant_id", "activity_id", "text",
                                     "note", "leftovers_of_entry_id", "eater_ids", "guests", "portions", "variants",
                                     "cook_id", "sort", "not_done", "starts_at", "ends_at", "reminder_day_offset",
                                     "reminder_at", "reminder_text", "notes"],
                          "delete": true},
    "notification_settings": {"insert": [],
                              "patch":  [], "delete": false},
    "selection_items":  {"insert": ["id", "household_id", "kind", "item_id"],
                         "patch":  [], "delete": true},
    "item_comments":    {"insert": ["id", "household_id", "recipe_id", "restaurant_id", "activity_id", "text",
                                    "author_id"],
                         "patch":  ["text"], "delete": true},
    "saved_prompts":    {"insert": ["id", "household_id", "title", "prompt", "author_id"],
                         "patch":  ["title", "prompt"], "delete": true},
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
-- sync_pull: item_comments, trip_ratings, saved_prompts (otherwise unchanged from 20261203150000)
-- ---------------------------------------------------------------------------------------------

create or replace function public.sync_pull(p_request jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  -- The synced household tables (db-handoff T6, spec 0004; packing tables spec 0012; collection_recipes
  -- spec 0009; notification_settings spec 0013, where RLS returns only the caller's own row; trips and
  -- trip_members spec 0022; activity_kinds, activity_series, activity_series_exceptions spec 0041;
  -- recurring_items spec 0060; ai_chats spec 0066; selection_items spec 0070; visit_ratings spec 0079;
  -- item_comments spec 0098; trip_ratings spec 0099; saved_prompts spec 0101).
  -- Small tables are listed separately below.
  c_tables constant text[] := array[
    'areas', 'articles', 'stores',
    'recipes', 'recipe_favorites', 'recipe_ratings', 'collection_recipes',
    'restaurants', 'restaurant_favorites', 'restaurant_ratings',
    'activities', 'activity_favorites', 'activity_ratings',
    'activity_kinds', 'activity_series', 'activity_series_exceptions',
    'trips', 'trip_members', 'feedback', 'feedback_votes',
    'packing_bags', 'packing_bag_items', 'packing_list_bags', 'packing_items',
    'chores', 'chore_events', 'meal_plan_entries', 'notification_settings',
    'recurring_items', 'shopping_items', 'shopping_contributions', 'ai_chats', 'selection_items',
    'visit_ratings', 'item_comments', 'trip_ratings', 'saved_prompts'];

  v_household_id uuid;
  v_request jsonb;
  v_full boolean;
  v_since jsonb;
  v_table text;
  v_table_rows jsonb;
  v_rows jsonb;
  v_tombstones jsonb;
  v_households jsonb := '{}';
begin
  if jsonb_typeof(p_request) is distinct from 'object'
     or jsonb_typeof(p_request -> 'households') is distinct from 'object' then
    raise exception 'invalid_request' using errcode = '22023';
  end if;

  for v_household_id, v_request in
    select h.id, r.value
    from jsonb_each(p_request -> 'households') r
    join private.my_household_ids() h (id) on h.id::text = lower(r.key)
  loop
    v_full := v_request ->> 'full' is distinct from 'false';
    v_since := case when not v_full and jsonb_typeof(v_request -> 'since') = 'object'
                    then v_request -> 'since' else '{}'::jsonb end;

    v_rows := '{}';
    foreach v_table in array c_tables loop
      execute format(
        'select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from public.%I t '
        'where t.household_id = $1 and ($2::timestamptz is null or t.updated_at > $2)',
        v_table)
      into v_table_rows
      using v_household_id, (v_since ->> v_table)::timestamptz;
      v_rows := v_rows || jsonb_build_object(v_table, v_table_rows);
    end loop;

    select coalesce(jsonb_agg(jsonb_build_object('table', d.table_name, 'id', d.record_id, 'deletedAt', d.deleted_at)
                              order by d.deleted_at), '[]'::jsonb)
    into v_tombstones
    from public.deleted_records d
    where d.household_id = v_household_id
      and d.table_name = any (c_tables)
      and (not v_since ? d.table_name or d.deleted_at > (v_since ->> d.table_name)::timestamptz);

    v_households := v_households || jsonb_build_object(v_household_id::text, jsonb_build_object(
      'full', v_full, 'rows', v_rows, 'tombstones', v_tombstones));
  end loop;

  return jsonb_build_object(
    'serverTime', now(),
    'small', jsonb_build_object(
      'profiles', (select coalesce(jsonb_agg(to_jsonb(p) order by p.id), '[]'::jsonb) from public.profiles p),
      'households', (select coalesce(jsonb_agg(to_jsonb(h) order by h.id), '[]'::jsonb) from public.households h),
      'household_members', (select coalesce(jsonb_agg(to_jsonb(m) order by m.household_id, m.profile_id), '[]'::jsonb)
                            from public.household_members m),
      'household_invitations', (select coalesce(jsonb_agg(to_jsonb(i) order by i.id), '[]'::jsonb)
                                from public.household_invitations i)),
    'households', v_households);
end
$$;

