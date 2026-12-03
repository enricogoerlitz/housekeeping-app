-- Spec 0080 — Urlaub und Reise (critical path: migration of synced tables and the functions of
-- chores). Additive: nothing is dropped, version 2026.11.7 keeps working (it treats a holiday as a
-- trip until it reloads, decision 4).
--
-- * trips.kind: 'trip' ("Reise", away) or 'holiday' ("Urlaub", off but at home). Existing rows are
--   trips. Only trips make people quiet (private.is_silent, the same rule as core isOnTrip).
-- * chores.postponed_from / _by / _at: the day a chore was moved from by hand, who did it last and
--   when. Set only by the trigger chores_mark_postponed for a member's own change; no grant, not in
--   the allowlist of apply_changes, so nobody can name somebody else. Cleared by complete_chore and
--   change_chore_event_day, brought back by remove_chore_event.
-- * chore_events.prev_postponed_*: the same state before the entry, like prev_next_due_on;
--   prev_chore_id: the one-off chore that disappeared with its "done", so that "Rückgängig" (which
--   inserts it again) brings its reason back too.
-- * apply_changes: kind in the trips allowlist (otherwise unchanged from selection_items). sync_pull
--   sends whole rows and needs no change.

alter table public.trips add column kind text not null default 'trip'
  constraint trips_kind_valid check (kind in ('trip', 'holiday'));

grant insert (kind), update (kind) on public.trips to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Who moved a chore by hand
-- ---------------------------------------------------------------------------------------------

alter table public.chores
  add column postponed_from date,
  add column postponed_by uuid,
  add column postponed_at timestamptz,
  add constraint chores_postponed_valid
    check ((postponed_from is null) = (postponed_at is null) and (postponed_from is not null or postponed_by is null)),
  add constraint chores_postponed_by_fkey foreign key (household_id, postponed_by)
    references public.household_members (household_id, profile_id) on delete set null (postponed_by);
create index chores_household_id_postponed_by_idx on public.chores (household_id, postponed_by);

alter table public.chore_events
  add column prev_chore_id uuid,
  add column prev_postponed_from date,
  add column prev_postponed_by uuid,
  add column prev_postponed_at timestamptz,
  add constraint chore_events_prev_postponed_by_fkey foreign key (household_id, prev_postponed_by)
    references public.household_members (household_id, profile_id) on delete set null (prev_postponed_by);
create index chore_events_household_id_prev_postponed_by_idx
  on public.chore_events (household_id, prev_postponed_by);

-- Before a member changes the next date or the rhythm herself (apply_changes runs as the caller;
-- the domain functions run as their owner and write the columns explicitly). The first day stays
-- while a chore is moved again; back on that day, without a date, or with a new rhythm nothing is
-- moved. The day of a one-off chore also stands in its rhythm and is no new rhythm.
create function private.chores_mark_postponed()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_from date := coalesce(old.postponed_from, old.next_due_on);
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  if v_from is null or new.next_due_on is null or new.next_due_on = v_from
     or (new.recurrence - 'date') is distinct from (old.recurrence - 'date') then
    new.postponed_from := null;
    new.postponed_by := null;
    new.postponed_at := null;
  elsif new.next_due_on is distinct from old.next_due_on then
    new.postponed_from := v_from;
    new.postponed_by := auth.uid();
    new.postponed_at := now();
  end if;
  return new;
end
$$;

create trigger chores_mark_postponed before update of next_due_on, recurrence on public.chores
  for each row execute function private.chores_mark_postponed();

-- ---------------------------------------------------------------------------------------------
-- The quiet rule of the database: a holiday makes nobody quiet
-- ---------------------------------------------------------------------------------------------

create or replace function private.is_silent(p_household_id uuid, p_profile_id uuid, p_day date)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.trip_members m
    join public.trips t on t.household_id = m.household_id and t.id = m.trip_id
    where m.household_id = p_household_id
      and m.member_id = p_profile_id
      and not t.draft
      and t.kind = 'trip'
      and p_day between t.from_on and t.to_on
  )
$$;

-- ---------------------------------------------------------------------------------------------
-- complete_chore, change_chore_event_day, remove_chore_event, restore_chore: postponed_*
-- (otherwise unchanged from 20261122202922, 20261121062351 and 20261123070739)
-- ---------------------------------------------------------------------------------------------

create or replace function private.complete_chore(p_household_id uuid, p_op jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_keys constant text[] := array['chore_id', 'event_id', 'kind', 'done_on', 'done_by', 'seen', 'next_due_on',
                                  'next_assignee_id'];
  c_seen_keys constant text[] := array['next_due_on', 'last_done_on', 'next_assignee_id', 'latest_event_id'];
  v_chore public.chores;
  v_seen jsonb := p_op -> 'seen';
  v_kind text := p_op ->> 'kind';
  v_event_id uuid;
  v_done_on date;
  v_done_by uuid;
  v_next_due_on date;
  v_next_assignee_id uuid;
  v_other record;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_household_id is null
     or not exists (select 1 from private.my_household_ids() h (id) where h.id = p_household_id) then
    raise exception 'not_member' using errcode = '42501';
  end if;

  if jsonb_typeof(p_op) is distinct from 'object'
     or exists (select 1 from jsonb_object_keys(p_op) k where k <> all (c_keys))
     or jsonb_typeof(p_op -> 'chore_id') is distinct from 'string'
     or jsonb_typeof(p_op -> 'event_id') is distinct from 'string'
     or jsonb_typeof(p_op -> 'done_on') is distinct from 'string'
     or jsonb_typeof(p_op -> 'done_by') is distinct from 'string'
     or jsonb_typeof(coalesce(p_op -> 'next_due_on', 'null')) not in ('string', 'null')
     or jsonb_typeof(coalesce(p_op -> 'next_assignee_id', 'null')) not in ('string', 'null')
     or jsonb_typeof(v_seen) is distinct from 'object'
     or exists (select 1 from jsonb_object_keys(v_seen) k where k <> all (c_seen_keys))
     or jsonb_typeof(coalesce(v_seen -> 'latest_event_id', 'null')) not in ('string', 'null')
     or v_kind is null or v_kind not in ('done', 'skipped') then
    raise exception 'invalid_change' using errcode = '22023';
  end if;
  v_event_id := (p_op ->> 'event_id')::uuid;
  v_done_on := (p_op ->> 'done_on')::date;
  v_done_by := (p_op ->> 'done_by')::uuid;
  v_next_due_on := (p_op ->> 'next_due_on')::date;
  v_next_assignee_id := (p_op ->> 'next_assignee_id')::uuid;
  if v_done_on not between current_date - 31 and current_date + 1 or v_next_due_on <= v_done_on then
    raise exception 'invalid_change' using errcode = '22023';
  end if;

  select * into v_chore
  from public.chores c
  where c.household_id = p_household_id and c.id = (p_op ->> 'chore_id')::uuid
  for update;
  if not found then
    raise exception 'chore_not_found' using errcode = 'P0002';
  end if;

  -- The latest booked event as well: a second booking of a flexible chore for anyone on the same
  -- day leaves date, last time and person exactly as they were (AC-031).
  if (v_seen ->> 'next_due_on')::date is distinct from v_chore.next_due_on
     or (v_seen ->> 'last_done_on')::date is distinct from v_chore.last_done_on
     or (v_seen ->> 'next_assignee_id')::uuid is distinct from v_chore.next_assignee_id
     or (v_seen ->> 'latest_event_id')::uuid is distinct from (
       select e.id from public.chore_events e
       where e.household_id = p_household_id and e.chore_id = v_chore.id
       order by e.created_at desc, e.id desc
       limit 1) then
    select e.done_by, e.created_at into v_other
    from public.chore_events e
    where e.household_id = p_household_id and e.chore_id = v_chore.id and e.kind = 'done' and e.done_on = v_done_on
    order by e.created_at desc, e.id desc
    limit 1;
    if found then
      raise exception 'already_done' using errcode = 'P0001',
        detail = jsonb_build_object('done_by', v_other.done_by, 'done_at', v_other.created_at)::text;
    end if;
    raise exception 'chore_changed' using errcode = 'P0001';
  end if;

  if v_chore.recurrence ->> 'type' = 'asNeeded' and v_next_due_on is not null then
    raise exception 'invalid_change' using errcode = '22023';
  end if;

  insert into public.chore_events (id, household_id, chore_id, title, kind, done_on, done_by,
                                   prev_next_due_on, prev_last_done_on, prev_next_assignee_id, prev_recorded,
                                   prev_chore_id, prev_postponed_from, prev_postponed_by, prev_postponed_at)
  values (v_event_id, p_household_id, v_chore.id, v_chore.title, v_kind, v_done_on, v_done_by,
          v_chore.next_due_on, v_chore.last_done_on, v_chore.next_assignee_id, true,
          case when v_kind = 'done' and v_chore.recurrence ->> 'type' = 'once' then v_chore.id end,
          v_chore.postponed_from, v_chore.postponed_by, v_chore.postponed_at);

  if v_kind = 'done' and v_chore.recurrence ->> 'type' = 'once' then
    delete from public.chores c where c.household_id = p_household_id and c.id = v_chore.id;
  elsif v_kind = 'done' then
    update public.chores c
    set last_done_on = greatest(c.last_done_on, v_done_on),
        next_due_on = v_next_due_on,
        next_assignee_id = v_next_assignee_id,
        postponed_from = null, postponed_by = null, postponed_at = null
    where c.household_id = p_household_id and c.id = v_chore.id;
  else
    update public.chores c
    set next_due_on = v_next_due_on,
        postponed_from = null, postponed_by = null, postponed_at = null
    where c.household_id = p_household_id and c.id = v_chore.id;
  end if;

  return jsonb_build_object('event_id', v_event_id);
end
$$;

create or replace function private.change_chore_event_day(p_household_id uuid, p_op jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_keys constant text[] := array['event_id', 'done_on', 'seen', 'next_due_on'];
  c_seen_keys constant text[] := array['next_due_on', 'last_done_on', 'next_assignee_id', 'latest_event_id'];
  v_seen jsonb := p_op -> 'seen';
  v_event public.chore_events;
  v_chore public.chores;
  v_done_on date;
  v_next_due_on date;
  v_latest uuid;
  v_moved boolean := false;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_household_id is null
     or not exists (select 1 from private.my_household_ids() h (id) where h.id = p_household_id) then
    raise exception 'not_member' using errcode = '42501';
  end if;

  if jsonb_typeof(p_op) is distinct from 'object'
     or exists (select 1 from jsonb_object_keys(p_op) k where k <> all (c_keys))
     or jsonb_typeof(p_op -> 'event_id') is distinct from 'string'
     or jsonb_typeof(p_op -> 'done_on') is distinct from 'string'
     or jsonb_typeof(coalesce(p_op -> 'next_due_on', 'null')) not in ('string', 'null')
     or jsonb_typeof(coalesce(v_seen, 'null')) not in ('object', 'null')
     or (jsonb_typeof(v_seen) = 'object'
         and (exists (select 1 from jsonb_object_keys(v_seen) k where k <> all (c_seen_keys))
              or jsonb_typeof(coalesce(v_seen -> 'latest_event_id', 'null')) not in ('string', 'null'))) then
    raise exception 'invalid_change' using errcode = '22023';
  end if;
  v_done_on := (p_op ->> 'done_on')::date;
  v_next_due_on := (p_op ->> 'next_due_on')::date;
  if v_done_on not between current_date - 31 and current_date + 1 or v_next_due_on <= v_done_on then
    raise exception 'invalid_change' using errcode = '22023';
  end if;

  -- Event first, then the chore: the same order as remove_chore_event.
  select * into v_event
  from public.chore_events e
  where e.household_id = p_household_id and e.id = (p_op ->> 'event_id')::uuid
  for update;
  if not found then
    raise exception 'chore_event_not_found' using errcode = 'P0002';
  end if;

  if v_event.chore_id is not null then
    select * into v_chore
    from public.chores c
    where c.household_id = p_household_id and c.id = v_event.chore_id
    for update;
  end if;

  if v_chore.id is not null then
    select e.id into v_latest
    from public.chore_events e
    where e.household_id = p_household_id and e.chore_id = v_chore.id
    order by e.created_at desc, e.id desc
    limit 1;
    if v_seen is null
       or (v_seen ->> 'next_due_on')::date is distinct from v_chore.next_due_on
       or (v_seen ->> 'last_done_on')::date is distinct from v_chore.last_done_on
       or (v_seen ->> 'next_assignee_id')::uuid is distinct from v_chore.next_assignee_id
       or (v_seen ->> 'latest_event_id')::uuid is distinct from v_latest then
      raise exception 'chore_changed' using errcode = 'P0001';
    end if;
    if v_latest = v_event.id and v_event.prev_recorded then
      update public.chores c
      set next_due_on = case when c.recurrence ->> 'type' = 'asNeeded' then null else v_next_due_on end,
          last_done_on = case when v_event.kind = 'done' then greatest(v_event.prev_last_done_on, v_done_on)
                              else c.last_done_on end,
          postponed_from = null, postponed_by = null, postponed_at = null
      where c.household_id = p_household_id and c.id = v_chore.id;
      v_moved := true;
    end if;
  end if;

  update public.chore_events e
  set done_on = v_done_on
  where e.household_id = p_household_id and e.id = v_event.id;
  return jsonb_build_object('event_id', v_event.id, 'moved_chore', v_moved);
end
$$;

create or replace function private.remove_chore_event(p_household_id uuid, p_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event public.chore_events;
  v_chore_id uuid;
  v_restored boolean := false;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_household_id is null
     or not exists (select 1 from private.my_household_ids() h (id) where h.id = p_household_id) then
    raise exception 'not_member' using errcode = '42501';
  end if;

  -- Event first, then the chore: the same order as an "Erledigt von" change in one apply_changes call.
  select * into v_event
  from public.chore_events e
  where e.household_id = p_household_id and e.id = p_event_id
  for update;
  if not found then
    raise exception 'chore_event_not_found' using errcode = 'P0002';
  end if;

  -- A done one-off chore is deleted; its "Rückgängig" has just inserted it again under its id.
  v_chore_id := coalesce(v_event.chore_id, v_event.prev_chore_id);
  if v_chore_id is not null and v_event.prev_recorded then
    perform 1 from public.chores c
    where c.household_id = p_household_id and c.id = v_chore_id
    for update;
    if found and not exists (
      select 1 from public.chore_events e
      where e.household_id = p_household_id and e.chore_id = v_chore_id
        and (e.created_at, e.id) > (v_event.created_at, v_event.id)
    ) then
      update public.chores c
      set next_due_on = case when c.recurrence ->> 'type' = 'asNeeded' then null else v_event.prev_next_due_on end,
          last_done_on = v_event.prev_last_done_on,
          next_assignee_id = v_event.prev_next_assignee_id,
          postponed_from = v_event.prev_postponed_from, postponed_by = v_event.prev_postponed_by,
          postponed_at = v_event.prev_postponed_at
      where c.household_id = p_household_id and c.id = v_chore_id;
      v_restored := true;
    end if;
  end if;

  delete from public.chore_events e where e.household_id = p_household_id and e.id = p_event_id;
  return jsonb_build_object('restored', v_restored);
end
$$;

create or replace function private.restore_chore(p_chore_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deletion private.deletions := private.my_deletion('chore', p_chore_id);
  v_chore jsonb := v_deletion.snapshot -> 'chore';
  v_household_id uuid := v_deletion.household_id;
  v_existing_household_id uuid;
begin
  select c.household_id into v_existing_household_id from public.chores c where c.id = p_chore_id;
  if v_existing_household_id = v_household_id then
    return false;
  elsif v_existing_household_id is not null then
    raise exception 'chore_not_restorable' using errcode = 'P0002';
  end if;

  perform pg_catalog.set_config('housekeeping.keep_created_at', 'on', true);
  insert into public.chores
  select (jsonb_populate_record(null::public.chores, v_chore || jsonb_build_object(
    'household_id', v_household_id,
    'next_assignee_id',
      case when exists (select 1 from public.household_members m
                        where m.household_id = v_household_id and m.profile_id = (v_chore ->> 'next_assignee_id')::uuid)
           then v_chore -> 'next_assignee_id' else 'null'::jsonb end,
    'postponed_by',
      case when exists (select 1 from public.household_members m
                        where m.household_id = v_household_id and m.profile_id = (v_chore ->> 'postponed_by')::uuid)
           then v_chore -> 'postponed_by' else 'null'::jsonb end))).*;
  perform pg_catalog.set_config('housekeeping.keep_created_at', 'off', true);

  update public.chore_events e
  set chore_id = p_chore_id
  where e.household_id = v_household_id and e.chore_id is null
    and e.id in (select x::uuid from jsonb_array_elements_text(v_deletion.snapshot -> 'event_ids') x);

  delete from private.deletions d
  where d.household_id = v_household_id and d.kind = 'chore' and d.target_id = p_chore_id;
  return true;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- apply_changes: the kind of a trip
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
                                    "starts_at", "note", "eater_ids", "guests", "reminder_day_offset", "reminder_at",
                                    "reminder_text"],
                         "patch":  ["rule", "starts_on", "ends_on", "slot_id", "starts_at", "note", "eater_ids",
                                    "guests", "reminder_day_offset", "reminder_at", "reminder_text"], "delete": true},
    "activity_series_exceptions": {"insert": ["id", "household_id", "series_id", "on_date", "moved_to", "slot_id",
                                              "starts_at"],
                                   "patch":  ["series_id", "moved_to", "slot_id", "starts_at"], "delete": true},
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
                                     "portions", "variants", "cook_id", "sort", "not_done", "starts_at",
                                     "reminder_day_offset", "reminder_at", "reminder_text", "notes"],
                          "patch":  ["date", "slot_id", "kind", "recipe_id", "restaurant_id", "activity_id", "text",
                                     "note", "leftovers_of_entry_id", "eater_ids", "guests", "portions", "variants",
                                     "cook_id", "sort", "not_done", "starts_at", "reminder_day_offset", "reminder_at",
                                     "reminder_text", "notes"],
                          "delete": true},
    "notification_settings": {"insert": [],
                              "patch":  [], "delete": false},
    "selection_items":  {"insert": ["id", "household_id", "kind", "item_id"],
                         "patch":  [], "delete": true},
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
