// The synced tables and what a client may write to them. Mirrors the database: the grant matrix
// (column-level grants in supabase/migrations) and the allowlist of `apply_changes`
// (20261121062357_apply_changes.sql; docs/architecture/sync.md).
import type { PullResult, SyncRow } from '@housekeeping/core';

import type { RawPullResult } from '../transport';

/** Household-scoped tables whose rows have their own `id`. */
export const ID_TABLES = [
  'areas',
  'articles',
  'stores',
  'recipes',
  'collection_recipes',
  'restaurants',
  'activities',
  // Spec 0041: kinds, series and their exceptions.
  'activity_kinds',
  'activity_series',
  'activity_series_exceptions',
  // Spec 0162: the Notiz of one Termin.
  'activity_series_notes',
  'trips',
  'trip_members',
  'feedback',
  'chores',
  'chore_events',
  'meal_plan_entries',
  // Spec 0238: its PDFs, written only through attach_entry_file and remove_entry_file.
  'meal_plan_entry_files',
  // Spec 0060: Dauerposten.
  'recurring_items',
  // Spec 0070: the selection.
  'selection_items',
  // Spec 0108: the household's running Einkaufsgang, written only through its RPCs.
  'shopping_runs',
  'shopping_items',
  'shopping_contributions',
  'packing_bags',
  'packing_bag_items',
  'packing_list_bags',
  'packing_items',
  // Spec 0013, 0051: one row per member, readable only by herself (RLS); created by the server;
  // her acknowledged notices, written only through acknowledge_notices.
  'notification_settings',
  // Spec 0066: chat references of the KI-Agent, written only by ai-agent through its RPCs.
  'ai_chats',
  // Spec 0101: saved prompts of the AI Agent.
  'saved_prompts',
  // Spec 0098: comments at a recipe, restaurant or activity; only the author changes them (RLS).
  'item_comments',
  // Spec 0111: Trainingseinheiten, written only through save_workout and delete_workout.
  'workouts',
  // Spec 0130: the sport catalogue; Sportarten are read only.
  'sport_types',
  'equipment',
  'exercises',
  // Spec 0133: Körperprofile and Gewichtseinträge.
  'body_profiles',
  'weight_entries',
  // Spec 0138: Ziele.
  'sport_goals',
  // Spec 0142: Vorlagen.
  'workout_templates',
  // Spec 0234: Timer-Vorlagen (Zirkel).
  'circuit_templates',
] as const;

/**
 * Per-member tables keyed by (household_id, a, b). The client builds the id "a:b" like the
 * server's `deleted_records.record_id`, so tombstones and rows meet on the same id.
 */
export const COMPOSITE_TABLES = {
  recipe_favorites: ['recipe_id', 'member_id'],
  recipe_ratings: ['recipe_id', 'member_id'],
  restaurant_favorites: ['restaurant_id', 'member_id'],
  restaurant_ratings: ['restaurant_id', 'member_id'],
  activity_favorites: ['activity_id', 'member_id'],
  activity_ratings: ['activity_id', 'member_id'],
  feedback_votes: ['feedback_id', 'member_id'],
  // Spec 0079: the stars of one plan entry, written only through set_visit_rating; their
  // comment (spec 0098) only through set_visit_comment.
  visit_ratings: ['entry_id', 'member_id'],
  // Spec 0099: stars and comment of a trip, written only through set_trip_rating.
  trip_ratings: ['trip_id', 'member_id'],
  // Spec 0146: a member's pin of a saved prompt, written only through set_saved_prompt_pin and
  // readable only by herself (RLS).
  saved_prompt_pins: ['prompt_id', 'member_id'],
} as const satisfies Record<string, readonly [string, string]>;

export type IdTable = (typeof ID_TABLES)[number];
export type CompositeTable = keyof typeof COMPOSITE_TABLES;

/**
 * Columns `apply_changes` accepts per table (insert additionally sends `id`). Store-only columns
 * (`checked*`, `check_seq`, `not_available`) and server columns are never here.
 */
export const WRITABLE_COLUMNS = {
  areas: ['name', 'sort'],
  articles: [
    'name',
    'name_key',
    'synonyms',
    'synonym_keys',
    'area_id',
    'diet',
    'is_pantry',
    'default_shopping_rule',
    'needs_review',
  ],
  stores: ['name', 'area_order', 'hidden_area_ids', 'maps_url'],
  // kind ("Rezept" or "Sammlung", spec 0009, E2) only on insert: see PATCH_COLUMNS. photo (the
  // bundled sample photo) is set only by the seed (spec 0031, REQ-026).
  recipes: [
    'kind',
    'title',
    'photo_path',
    'description',
    'servings',
    'total_minutes',
    'course',
    'cuisine',
    'tags',
    'variants',
    'ingredients',
    'steps',
    'lead_time',
    'notes',
    'last_cooked_on',
    'cooked_count',
    'links',
    // videos (spec 0046) and photos (spec 0071) only through their RPCs: NEVER_SENT_COLUMNS.
  ],
  // Spec 0009, E4: a contained recipe keeps its collection and its recipe (see PATCH_COLUMNS).
  collection_recipes: ['collection_id', 'recipe_id', 'servings', 'variant_id', 'sort'],
  restaurants: [
    'name',
    'address',
    'lat',
    'lng',
    'maps_url',
    'cuisine',
    'price_level',
    'tags',
    'notes',
    'website_url',
    'photo_path',
  ],
  // created_by is only accepted on insert, and the server overwrites it with auth.uid().
  activities: [
    'name',
    'name_key',
    'description',
    'photo_path',
    'place_name',
    'address',
    'lat',
    'lng',
    'maps_url',
    'website_url',
    'created_by',
    // Spec 0041: "Art", "eigenes Symbol", "Merken".
    'kind_id',
    'icon',
    'remembered',
    // Spec 0130, REQ-006: "Sportarten".
    'sport_keys',
  ],
  activity_kinds: ['name', 'name_key', 'icon'],
  // A series keeps its activity (see PATCH_COLUMNS).
  activity_series: [
    'activity_id',
    // Spec 0071, REQ-007: a series of a recipe or a restaurant.
    'recipe_id',
    'restaurant_id',
    'rule',
    'starts_on',
    'ends_on',
    'slot_id',
    'starts_at',
    // Spec 0096, REQ-001: "bis".
    'ends_at',
    'note',
    // No `notes`: a Notiz belongs to one Termin, activity_series_notes (spec 0162, Entscheidung 4).
    'eater_ids',
    'guests',
    // Spec 0059, REQ-003: "Erinnern" of every Termin.
    'reminder_day_offset',
    'reminder_at',
    'reminder_text',
  ],
  // An exception keeps its day; it moves to the next series on "Serie bearbeiten".
  activity_series_exceptions: [
    'series_id',
    'on_date',
    'moved_to',
    'slot_id',
    'starts_at',
    'ends_at',
  ],
  // Spec 0162: a Notiz keeps its day; it moves to the next series on "Serie bearbeiten".
  activity_series_notes: ['series_id', 'on_date', 'notes'],
  // Spec 0022: a trip and its people; people are only inserted and deleted (see PATCH_COLUMNS).
  trips: ['from_on', 'to_on', 'note', 'draft', 'kind'],
  trip_members: ['trip_id', 'member_id'],
  // author_id is only accepted on insert, and the server overwrites it with auth.uid(). Status,
  // reason and spec_ref are the developer's, set in the database (spec 0027, Decision 10).
  feedback: ['kind', 'text', 'screen', 'author_id'],
  chores: [
    'title',
    'room',
    'recurrence',
    'assignment',
    'effort',
    'next_due_on',
    'next_assignee_id',
    'last_done_on',
    'active_months',
    'due_time',
    'remind_at_due_time',
    // Spec 0059, REQ-004: "Vorwarnung".
    'notice_days_before',
  ],
  // Entries are only patched: booked by complete_chore, removed by remove_chore_event (spec 0011),
  // their chore set only by delete_chore / restore_chore (spec 0031, REQ-016).
  chore_events: ['done_by'],
  meal_plan_entries: [
    'date',
    'slot_id',
    'kind',
    'recipe_id',
    'restaurant_id',
    'activity_id',
    'text',
    'note',
    'leftovers_of_entry_id',
    'eater_ids',
    'guests',
    'portions',
    'variants',
    'cook_id',
    'sort',
    'not_done',
    // Spec 0021: "Uhrzeit" of restaurants and activities.
    'starts_at',
    // Spec 0096, REQ-001: "bis".
    'ends_at',
    // Spec 0017: the reminder of the entry.
    'reminder_day_offset',
    'reminder_at',
    'reminder_text',
    // Spec 0071, REQ-011: the Notiz.
    'notes',
  ],
  // Spec 0060: last_added_on is the server's (Decision 7).
  recurring_items: ['article_id', 'count', 'qty', 'unit', 'note', 'rule', 'starts_on', 'paused'],
  // Spec 0070: a pick is set or removed, never changed (see PATCH_COLUMNS).
  selection_items: ['kind', 'item_id'],
  shopping_items: ['article_id'],
  shopping_contributions: ['item_id', 'source', 'count', 'qty', 'unit', 'note'],
  // The meal slots are set by create_household, never by a member (spec 0031, REQ-014).
  households: ['name', 'default_store_id'],
  // Spec 0012: the packed state (packed, packed_at, packed_by, pack_seq) is never here; it goes
  // through set_packing_items_packed and restore_packing_items.
  packing_bags: ['name', 'member_id', 'sort'],
  // Spec 0163: the group of a Packstück (item_group).
  packing_bag_items: ['bag_id', 'name', 'quantity', 'per_day', 'sort', 'item_group'],
  packing_list_bags: ['trip_id', 'bag_id', 'name', 'member_id', 'sort'],
  // Spec 0022: the origin in the Reisetasche (bag_item_id, from_bag).
  packing_items: [
    'list_bag_id',
    'name',
    'quantity',
    'per_day_quantity',
    'sort',
    'bag_item_id',
    'from_bag',
    'item_group',
  ],
  // Spec 0051: nothing is patched; acknowledged_notices changes only through acknowledge_notices.
  notification_settings: [],
  // Spec 0066: written only by ai-agent through its RPCs (RPC_ONLY in changes.ts).
  ai_chats: [],
  // Spec 0108: started and ended only through start_shopping_run and end_shopping_run.
  shopping_runs: [],
  // Spec 0111: saved and deleted only through save_workout and delete_workout (ADR-0024).
  workouts: [],
  // Spec 0130: Sportarten are read only (Entscheidung 1); devices and exercises are written directly.
  sport_types: [],
  equipment: ['name', 'name_key', 'aliases', 'kind', 'body_parts'],
  exercises: ['name', 'name_key', 'aliases', 'body_parts', 'log_type', 'equipment_id'],
  // Spec 0133: the person (member_id) is set on insert only; RLS demands the caller (Entscheidung 2).
  body_profiles: [
    'member_id',
    'height_cm',
    'birth_year',
    'sex',
    'resting_pulse',
    'max_pulse',
    'experience',
    'weight_reminder',
  ],
  weight_entries: ['member_id', 'measured_on', 'weight_kg', 'body_fat_pct', 'waist_cm'],
  // Spec 0138: person, „Gemeinsam“ and kind are set on insert only (Entscheidung 3).
  sport_goals: [
    'member_id',
    'shared',
    'kind',
    'period',
    'metric',
    'exercise_id',
    'exercise_name',
    // Spec 0234: one Sportart, and the distance of „Strecke in Zeit“.
    'sport_key',
    'distance_m',
    'target',
    'starts_on',
    'ends_on',
    'archived_on',
  ],
  // Spec 0142: sport and creator are set on insert only, created_by by the server (Entscheidung 5).
  workout_templates: ['name', 'sport_key', 'exercises', 'created_by'],
  // Spec 0234: created_by is set by the server.
  circuit_templates: [
    'name',
    'rounds',
    'stations',
    'work_s',
    'rest_s',
    'round_rest_s',
    'countdown_s',
    'station_names',
    'created_by',
  ],
  // Spec 0101: author_id is only accepted on insert, and the server overwrites it with auth.uid().
  saved_prompts: ['title', 'prompt', 'author_id'],
  // Spec 0098: author_id is only accepted on insert, and the server overwrites it with auth.uid();
  // a comment keeps its item and its author (see PATCH_COLUMNS).
  item_comments: ['recipe_id', 'restaurant_id', 'activity_id', 'text', 'author_id'],
  // Spec 0238: attach_entry_file and remove_entry_file write it, never apply_changes.
  meal_plan_entry_files: [],
} as const satisfies Record<IdTable | 'households', readonly string[]>;

export type WritableTable = keyof typeof WRITABLE_COLUMNS;

/**
 * Tables whose patch allowlist is narrower than their insert columns (spec 0012): a bag of a
 * packing list keeps its name and person as a copy and stays at its trip (spec 0022), a Packstück
 * of a packing list is never patched (only its "je Tag" quantity changes, by the server, see
 * DERIVED_COLUMNS). Spec 0009: the kind of a recipe never changes, nor the collection and recipe
 * of a contained recipe. Spec 0022: the people of a trip are only inserted and deleted.
 */
export const PATCH_COLUMNS: Partial<Record<WritableTable, readonly string[]>> = {
  recipes: WRITABLE_COLUMNS.recipes.filter((column) => column !== 'kind'),
  collection_recipes: ['servings', 'variant_id', 'sort'],
  packing_list_bags: ['bag_id', 'sort'],
  // Spec 0022, REQ-009: name, count, "je Tag" and the link; sent by updatePackingItem itself.
  packing_items: ['name', 'quantity', 'per_day_quantity', 'bag_item_id', 'from_bag', 'item_group'],
  trip_members: [],
  // Spec 0041: a series keeps its activity, an exception its day.
  activity_series: [
    'rule',
    'starts_on',
    'ends_on',
    'slot_id',
    'starts_at',
    'ends_at',
    'note',
    'eater_ids',
    'guests',
    'reminder_day_offset',
    'reminder_at',
    'reminder_text',
  ],
  activity_series_exceptions: ['series_id', 'moved_to', 'slot_id', 'starts_at', 'ends_at'],
  activity_series_notes: ['series_id', 'notes'],
  // Spec 0060: a Dauerposten keeps its article.
  recurring_items: ['count', 'qty', 'unit', 'note', 'rule', 'starts_on', 'paused'],
  selection_items: [],
  // Spec 0101, Entscheidung 2: the author stays when someone else edits.
  saved_prompts: ['title', 'prompt'],
  // Spec 0098, REQ-003: only the text of a comment changes.
  item_comments: ['text'],
  // Spec 0133, Entscheidung 2: a row keeps its person.
  body_profiles: [
    'height_cm',
    'birth_year',
    'sex',
    'resting_pulse',
    'max_pulse',
    'experience',
    'weight_reminder',
  ],
  weight_entries: ['measured_on', 'weight_kg', 'body_fat_pct', 'waist_cm'],
  // Spec 0138, Entscheidung 3: a goal keeps its person, „Gemeinsam“ and kind.
  sport_goals: [
    'period',
    'metric',
    'exercise_id',
    'exercise_name',
    // Spec 0234: one Sportart, and the distance of „Strecke in Zeit“.
    'sport_key',
    'distance_m',
    'target',
    'starts_on',
    'ends_on',
    'archived_on',
  ],
  // Spec 0142, Entscheidung 5: a template keeps its sport and creator.
  workout_templates: ['name', 'exercises'],
  // Spec 0234: a Timer-Vorlage keeps its creator.
  circuit_templates: [
    'name',
    'rounds',
    'stations',
    'work_s',
    'rest_s',
    'round_rest_s',
    'countdown_s',
    'station_names',
  ],
};

/**
 * Columns the server computes itself after another change (spec 0012, decision 3: "je Tag" after
 * a change of the period of the trip). A diff shows the new value at once but
 * never sends a patch of them.
 */
export const DERIVED_COLUMNS: Partial<Record<WritableTable, readonly string[]>> = {
  packing_items: ['quantity'],
};

/** A reference to a parent row that the database follows on delete. */
export interface ChildReference {
  table: WritableTable | CompositeTable;
  column: string;
}

/**
 * `on delete cascade` (spec 0012, decision 7): deleting the parent deletes these children, each
 * with its tombstone, so a diff sends only the parent's delete. The fake server cascades the same.
 */
export const CASCADE_CHILDREN: Partial<Record<WritableTable, readonly ChildReference[]>> = {
  trips: [
    { table: 'trip_members', column: 'trip_id' },
    { table: 'packing_list_bags', column: 'trip_id' },
    // Spec 0099: a trip takes its ratings along.
    { table: 'trip_ratings', column: 'trip_id' },
  ],
  packing_list_bags: [{ table: 'packing_items', column: 'list_bag_id' }],
  packing_bags: [{ table: 'packing_bag_items', column: 'bag_id' }],
  // Spec 0041: a series goes with its activity (delete_activity), its exceptions with it.
  // Spec 0162: and the Notizen of its Termine.
  activity_series: [
    { table: 'activity_series_exceptions', column: 'series_id' },
    { table: 'activity_series_notes', column: 'series_id' },
  ],
  // Spec 0079: an entry takes its stars along; the server brings them back with "Rückgängig".
  // Spec 0238: and its PDFs, the same way.
  meal_plan_entries: [
    { table: 'visit_ratings', column: 'entry_id' },
    { table: 'meal_plan_entry_files', column: 'entry_id' },
  ],
  // Spec 0146: a prompt takes its pins along.
  saved_prompts: [{ table: 'saved_prompt_pins', column: 'prompt_id' }],
};

/** `on delete set null`: deleting the parent clears the reference; the diff does not send it. */
export const SET_NULL_CHILDREN: Partial<Record<WritableTable, readonly ChildReference[]>> = {
  packing_bags: [{ table: 'packing_list_bags', column: 'bag_id' }],
  packing_bag_items: [{ table: 'packing_items', column: 'bag_item_id' }],
  // Spec 0041, AC-003: deleting a kind keeps its activities, without a kind.
  activity_kinds: [{ table: 'activities', column: 'kind_id' }],
  // Spec 0130, AC-017: deleting a device keeps its exercises, without a device.
  equipment: [{ table: 'exercises', column: 'equipment_id' }],
};

/**
 * Tables `apply_changes` never inserts into (allowlist `insert: []`): the household comes from
 * create_household, chore entries from the domain op complete_chore (spec 0011), notification
 * settings from the server when a member joins (spec 0013).
 */
export const NO_INSERT_TABLES: ReadonlySet<string> = new Set([
  'households',
  'chore_events',
  'notification_settings',
]);

/**
 * Tables `apply_changes` never deletes from (allowlist `delete: false`): articles go through
 * delete_article (spec 0007, E4), recipes through delete_recipe (spec 0008, E2), restaurants and
 * activities through delete_restaurant / delete_activity (spec 0024), chore entries
 * through remove_chore_event (spec 0011); notification settings go only with the member (spec
 * 0013).
 */
export const NO_DELETE_TABLES: ReadonlySet<string> = new Set([
  'households',
  'articles',
  'recipes',
  'restaurants',
  'activities',
  'chore_events',
  'notification_settings',
]);

export function compositeId(table: CompositeTable, row: Record<string, unknown>): string {
  const [first, second] = COMPOSITE_TABLES[table];
  return `${String(row[first])}:${String(row[second])}`;
}

function isCompositeTable(table: string): table is CompositeTable {
  return Object.hasOwn(COMPOSITE_TABLES, table);
}

/**
 * The pull with an `id` on every row: composite-key rows get "a:b". A row of an id table without
 * an id is a contract violation.
 */
export function withCompositeIds(pull: RawPullResult): PullResult {
  const households: PullResult['households'] = {};
  for (const [householdId, delta] of Object.entries(pull.households)) {
    const rows: Record<string, SyncRow[]> = {};
    for (const [table, list] of Object.entries(delta.rows)) {
      rows[table] = list.map((row) => {
        if (isCompositeTable(table)) return { ...row, id: compositeId(table, row) };
        if (typeof row.id !== 'string') throw new Error(`Row of ${table} without id`);
        return { ...row, id: row.id };
      });
    }
    households[householdId] = { ...delta, rows };
  }
  return { ...pull, households };
}
