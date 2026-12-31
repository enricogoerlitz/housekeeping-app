// An in-memory server that implements the RPC contracts of spec 0003 for unit tests: membership
// checks, the apply_changes allowlist with all-or-nothing, "Abhaken gewinnt" with check_seq, the
// add merge (core queueEffect has the same rules as the server), deletion log and sync_pull, the
// photo bucket with its policies and limits (spec 0004), the household's shopping list with its
// editing RPCs (spec 0006, ADR-0012: no list rows, one open item per article and household), and
// the article catalog (spec 0007: ingredients point to an article, unique names, delete_article,
// merge_articles with replaced_by, merge_areas), chore entries only through complete_chore
// and remove_chore_event with the checks of the database (spec 0011), and recipes deleted only
// through delete_recipe with a snapshot for restore_recipe (spec 0008, E2 to E4), collections
// (spec 0009: the immutable kind and the fields a collection lacks, collection_recipes with the
// kind check, once per collection and at most 50, cascades and the rows in the snapshot), and
// Reisetaschen and Packlisten (spec 0012: grants and allowlist, cascades and set null, "je Tag"
// computed on insert and after a change of the duration, set_packing_items_packed with
// "Abhaken gewinnt" via pack_seq, restore_packing_items), the five-minute times and the
// time only on restaurant and activity entries (spec 0013, 0021), and the acknowledged notices
// (spec 0051: one row per member created on joining, readable only by herself, written through
// acknowledge_notices), and trainings only through save_workout and delete_workout (spec 0111,
// ADR-0024: last edited wins, deleting wins but for "Rückgängig", a former member's training only
// deletable). Several transports (users, devices) can share one server.
import {
  APP_VIEWS,
  acknowledgedAfter,
  CIRCUIT_NAME_MAX,
  CircuitConfigSchema,
  addDays,
  compareTimestamps,
  laterEditedAt,
  householdClock,
  householdOwnerId,
  isHalfStar,
  isNoticeKey,
  noticeDay,
  isReminderPast,
  MAX_ACKNOWLEDGE_AT_ONCE,
  isCapturePhotoPath,
  isSportKey,
  templateNameProblem,
  WorkoutTemplateSchema,
  WORKOUT_CAPTURE_PHOTOS_MAX,
  isSportColor,
  aliasesProblem,
  catalogNameProblem,
  isBodyPart,
  isEquipmentKind,
  isExerciseLogType,
  SPORT_TYPES,
  isTikTokUrl,
  isWebUrl,
  isPerDayCount,
  packQuantity,
  PROFILE_COLORS,
  tripDays,
  queueEffect,
  DEFAULT_ACTIVITY_KINDS,
  isActivityIcon,
  normalizeText,
  SeriesRuleSchema,
  RECIPE_LIMITS,
  sseData,
  type AgentHandover,
  type AgentLoadReply,
  type HandoverTexts,
  type SearchIndexReply,
  type SearchIndexRequest,
  type AgentSendRequest,
  type AgentStreamEvent,
  type AiImageReply,
  type AiImageRequest,
  type EquipmentRecognitionReply,
  type EquipmentRecognitionRequest,
  type WorkoutCaptureReply,
  type WorkoutCaptureRequest,
  type AiSearchRequest,
  type AiSearchResult,
  type AssistantReply,
  type AssistantRequest,
  type FetchVideoReply,
  type FetchVideoRequest,
  type RecipeDraftReply,
  type RecipeDraftRequest,
  type ResolveMapsLinkReply,
  type PullRequest,
  type Row,
  type SmallRow,
  type TableRows,
  type Tombstone,
  type PlacePreviewReply,
  type WebSearchReply,
  type WebSearchRequest,
  type Workout,
  WorkoutSchema,
  MAX_ENTRY_NOTES,
  ENTRY_FILE_MAX_BYTES,
  ENTRY_FILES_MAX,
  entryFilePath,
  isEntryFilePath,
} from '@housekeeping/core';

import {
  CASCADE_CHILDREN,
  COMPOSITE_TABLES,
  ID_TABLES,
  NO_DELETE_TABLES,
  NO_INSERT_TABLES,
  PATCH_COLUMNS,
  WRITABLE_COLUMNS,
  compositeId,
  withCompositeIds,
  type WritableTable,
} from './db/tables';
import {
  AdjustResultSchema,
  ManualAmountResultSchema,
  TransportError,
  type ChoreCompletion,
  type ChoreEventDayChange,
  type AddEntry,
  type AddResult,
  type ChangeOp,
  type ClearedItems,
  type PackChange,
  type PackResult,
  type RawPullResult,
  type Transport,
  type VisitTarget,
  type WorkoutSaveResult,
} from './transport';
import { starterSportCatalogRows } from './starter/sport-catalog';

type RpcName =
  | 'apply_changes'
  | 'save_recipe_page'
  | 'set_shopping_item_checked'
  | 'set_shopping_item_not_available'
  | 'add_shopping_contributions'
  | 'assign_article_area'
  | 'set_packing_items_packed'
  | 'start_shopping_run'
  | 'end_shopping_run'
  | 'set_shopping_item_later'
  | 'save_workout'
  | 'delete_workout'
  | 'delete_planned_workout'
  | 'clear_checked_items'
  | 'clear_shopping_list'
  | 'adjust_item_count'
  | 'remove_contributions'
  | 'set_manual_amount'
  | 'remove_item_contributions'
  | 'create_store'
  | 'restore_cleared_items'
  | 'delete_article'
  | 'merge_articles'
  | 'merge_areas'
  | 'delete_recipe'
  | 'restore_recipe'
  | 'delete_restaurant'
  | 'restore_restaurant'
  | 'delete_activity'
  | 'restore_activity'
  | 'delete_chore'
  | 'restore_chore'
  | 'set_recipe_favorite'
  | 'set_recipe_rating'
  | 'set_restaurant_favorite'
  | 'set_restaurant_rating'
  | 'set_activity_favorite'
  | 'set_activity_rating'
  | 'set_feedback_vote'
  | 'create_household'
  | 'invite_member'
  | 'accept_invitation'
  | 'decline_invitation'
  | 'remove_member'
  | 'withdraw_invitation'
  | 'update_profile'
  | 'set_sport_color'
  | 'set_equipment_photos'
  | 'add_workout_capture_photos'
  | 'begin_household_deletion'
  | 'delete_household'
  | 'delete_account'
  | 'acknowledge_notices'
  | 'set_app_view'
  | 'resolve-maps-link'
  | 'fetch-image'
  | 'fetch-video'
  | 'set_recipe_video_poster'
  | 'remove_recipe_video'
  | 'add_recipe_photo'
  | 'clear_selection'
  | 'set_visit_rating'
  | 'set_visit_comment'
  | 'attach_entry_file'
  | 'remove_entry_file'
  | 'set_trip_rating'
  | 'set_saved_prompt_pin'
  | 'rate_occurrence'
  | 'remove_recipe_photo'
  | 'set_recipe_cover'
  | 'ai-assistant'
  | 'ai-search'
  | 'ai-recipe-draft'
  | 'ai-image'
  | 'ai-equipment'
  | 'ai-workout-capture'
  | 'web-search'
  | 'ai-agent'
  | 'search-embeddings'
  | 'storage_upload'
  | 'storage_download'
  | 'storage_remove'
  | 'sync_pull';

/** How the fake AI edge functions answer; an unset one answers `ai_unavailable` (503). */
export interface FakeAi {
  assistant?: (request: AssistantRequest) => AssistantReply;
  search?: (request: AiSearchRequest) => AiSearchResult;
  recipeDraft?: (request: RecipeDraftRequest) => RecipeDraftReply;
  image?: (request: AiImageRequest) => AiImageReply;
  /** Spec 0134: `ai-equipment`; it never stores anything. */
  equipment?: (request: EquipmentRecognitionRequest) => EquipmentRecognitionReply;
  /** Spec 0135: `ai-workout-capture`; it never stores anything. */
  workoutCapture?: (request: WorkoutCaptureRequest) => WorkoutCaptureReply;
  /** Spec 0049; throw a TransportError to play a provider that is down. */
  webSearch?: (request: Extract<WebSearchRequest, { mode: 'search' }>) => WebSearchReply;
  /** Spec 0078; everything current by default. */
  searchIndex?: (request: SearchIndexRequest) => SearchIndexReply;
  placePreview?: (request: Extract<WebSearchRequest, { mode: 'place' }>) => PlacePreviewReply;
  /**
   * Spec 0066: the events of one answer of the KI-Agent. A `chat` event creates the chat's row as
   * ai-agent would; throw a TransportError for a refusal before the stream.
   */
  agent?: (request: AgentSendRequest) => AgentStreamEvent[];
  /** The messages `ai-agent` loads for a chat. */
  agentMessages?: (chatId: string) => AgentLoadReply['messages'];
  /** Spec 0067, AC-024: whether an answer runs in the chat; none by default. */
  agentAnswering?: (chatId: string) => boolean;
  /** Spec 0069, REQ-019: "Antwort anhalten"; nothing ran by default. */
  agentStop?: (chatId: string, answerId: string) => boolean;
  /** Spec 0075, REQ-018: the new chat a handover makes, and the handover after "Ändern". */
  agentHandover?: (chatId: string) => { chatId: string; title: string };
  agentHandoverEdit?: (chatId: string, texts: HandoverTexts) => AgentHandover;
}

interface FailureRule {
  fn: RpcName;
  error: TransportError;
  /** The server applied the call, but the answer got lost (unknown outcome). */
  afterApply: boolean;
}

export interface FakeServer {
  transport(userId: string): Transport;
  addProfile(profile: {
    id: string;
    name: string;
    email: string;
    color?: string;
    diet_preference?: string;
    dislikes?: string[];
  }): void;
  addHousehold(household: Row, memberIds: string[]): void;
  /** Writes rows as an administrator would: no checks, server columns set. */
  insertRows(householdId: string, rows: Record<string, Row[]>): void;
  /** Deletes a row as an administrator would, with its tombstone. */
  deleteRow(householdId: string, table: string, id: string): void;
  rows(householdId: string, table: string): Row[];
  row(householdId: string, table: string, id: string): Row | undefined;
  /** The next call of `fn` fails with `error`. */
  failNext(fn: RpcName, error: TransportError, options?: { afterApply?: boolean }): void;
  /** Like pg_cron: forgets rows of deleted_records older than `before`. */
  purgeDeletionsBefore(before: string): void;
  /** The place the edge function `resolve-maps-link` answers for a short link. */
  setMapsLink(url: string, reply: ResolveMapsLinkReply): void;
  /** The bytes the edge function `fetch-image` answers for an address (spec 0039). */
  setImageAddress(url: string, image: Blob): void;
  /** The answers of the AI edge functions. */
  setAi(ai: FakeAi): void;
  /** A stored photo (bucket household-media). */
  media(path: string): Blob | undefined;
  /**
   * What fetch-video gets behind a TikTok link (spec 0043): the video, or why there is none, and
   * the address of its cover (spec 0046). Unknown links give `video_unavailable`.
   */
  setVideoAddress(
    url: string,
    video: Blob | 'video_unavailable' | 'video_too_large',
    coverUrl?: string,
  ): void;
  /** A stored video (bucket household-videos). */
  video(path: string): Blob | undefined;
  /** A stored PDF (bucket household-documents, spec 0238). */
  document(path: string): Blob | undefined;
  calls: { userId: string; fn: string }[];
}

const SYNCED_TABLES = [...ID_TABLES, ...Object.keys(COMPOSITE_TABLES)];

/** Rows depending on a deleted row through `on delete cascade`. */
const CASCADES: Record<string, { table: string; column: string }[]> = {
  shopping_items: [{ table: 'shopping_contributions', column: 'item_id' }],
  recipes: [
    { table: 'recipe_favorites', column: 'recipe_id' },
    { table: 'recipe_ratings', column: 'recipe_id' },
    { table: 'collection_recipes', column: 'collection_id' },
    { table: 'collection_recipes', column: 'recipe_id' },
    // Spec 0071: its series; spec 0070: its pick (selection_items_forget_item).
    { table: 'activity_series', column: 'recipe_id' },
    { table: 'selection_items', column: 'item_id' },
    // Spec 0098: its comments.
    { table: 'item_comments', column: 'recipe_id' },
  ],
  restaurants: [
    { table: 'restaurant_favorites', column: 'restaurant_id' },
    { table: 'restaurant_ratings', column: 'restaurant_id' },
    { table: 'activity_series', column: 'restaurant_id' },
    { table: 'selection_items', column: 'item_id' },
    { table: 'item_comments', column: 'restaurant_id' },
  ],
  activities: [
    { table: 'activity_favorites', column: 'activity_id' },
    { table: 'activity_ratings', column: 'activity_id' },
    { table: 'activity_series', column: 'activity_id' },
    { table: 'selection_items', column: 'item_id' },
    { table: 'item_comments', column: 'activity_id' },
  ],
  feedback: [{ table: 'feedback_votes', column: 'feedback_id' }],
  // Spec 0060: a Dauerposten goes with its article (delete_article).
  articles: [{ table: 'recurring_items', column: 'article_id' }],
  // Spec 0012: the same table as the diff uses (db/tables.ts).
  ...Object.fromEntries(
    Object.entries(CASCADE_CHILDREN).map(([table, children]) => [table, [...(children ?? [])]]),
  ),
};

/**
 * Foreign keys the commands must respect (supabase/migrations, T3): a reference must exist, and a
 * referenced row is protected (restrict) or the reference is cleared (set null).
 */
const REFERENCES: {
  table: string;
  column: string;
  target: string;
  /** cascade: the reference must exist; deleting is in CASCADES. */
  onDelete: 'restrict' | 'set null' | 'cascade';
}[] = [
  { table: 'meal_plan_entries', column: 'recipe_id', target: 'recipes', onDelete: 'restrict' },
  {
    table: 'collection_recipes',
    column: 'collection_id',
    target: 'recipes',
    onDelete: 'cascade',
  },
  { table: 'collection_recipes', column: 'recipe_id', target: 'recipes', onDelete: 'cascade' },
  {
    table: 'meal_plan_entries',
    column: 'restaurant_id',
    target: 'restaurants',
    onDelete: 'restrict',
  },
  { table: 'meal_plan_entries', column: 'activity_id', target: 'activities', onDelete: 'restrict' },
  // Spec 0079: the visit a rating was taken over from.
  ...['recipe_ratings', 'restaurant_ratings', 'activity_ratings'].map((table) => ({
    table,
    column: 'from_entry_id',
    target: 'meal_plan_entries',
    onDelete: 'set null' as const,
  })),
  // Spec 0098: a comment at a recipe, restaurant or activity of the household.
  { table: 'item_comments', column: 'recipe_id', target: 'recipes', onDelete: 'cascade' },
  { table: 'item_comments', column: 'restaurant_id', target: 'restaurants', onDelete: 'cascade' },
  { table: 'item_comments', column: 'activity_id', target: 'activities', onDelete: 'cascade' },
  // Spec 0041.
  { table: 'activities', column: 'kind_id', target: 'activity_kinds', onDelete: 'set null' },
  { table: 'activity_series', column: 'activity_id', target: 'activities', onDelete: 'cascade' },
  {
    table: 'activity_series_exceptions',
    column: 'series_id',
    target: 'activity_series',
    onDelete: 'cascade',
  },
  // Spec 0162: activity_series_notes_series_fkey.
  {
    table: 'activity_series_notes',
    column: 'series_id',
    target: 'activity_series',
    onDelete: 'cascade',
  },
  {
    table: 'meal_plan_entries',
    column: 'leftovers_of_entry_id',
    target: 'meal_plan_entries',
    onDelete: 'set null',
  },
  { table: 'shopping_items', column: 'article_id', target: 'articles', onDelete: 'restrict' },
  // Spec 0108: ending the Einkaufsgang clears its "ein andermal" marks.
  {
    table: 'shopping_items',
    column: 'later_run_id',
    target: 'shopping_runs',
    onDelete: 'set null',
  },
  { table: 'recurring_items', column: 'article_id', target: 'articles', onDelete: 'cascade' },
  { table: 'chore_events', column: 'chore_id', target: 'chores', onDelete: 'set null' },
  // Spec 0136, REQ-002: deleting the entry or series leaves the training without its link (the
  // day of a Termin without its series reads as no link, as the database clears it too).
  { table: 'workouts', column: 'plan_entry_id', target: 'meal_plan_entries', onDelete: 'set null' },
  { table: 'workouts', column: 'series_id', target: 'activity_series', onDelete: 'set null' },
  { table: 'articles', column: 'area_id', target: 'areas', onDelete: 'set null' },
  { table: 'packing_bag_items', column: 'bag_id', target: 'packing_bags', onDelete: 'cascade' },
  { table: 'packing_list_bags', column: 'trip_id', target: 'trips', onDelete: 'cascade' },
  { table: 'trip_members', column: 'trip_id', target: 'trips', onDelete: 'cascade' },
  { table: 'packing_list_bags', column: 'bag_id', target: 'packing_bags', onDelete: 'set null' },
  {
    table: 'packing_items',
    column: 'bag_item_id',
    target: 'packing_bag_items',
    onDelete: 'set null',
  },
  {
    table: 'packing_items',
    column: 'list_bag_id',
    target: 'packing_list_bags',
    onDelete: 'cascade',
  },
  // Spec 0130 (AC-017): an exercise stays when its device goes.
  { table: 'exercises', column: 'equipment_id', target: 'equipment', onDelete: 'set null' },
];

/** Columns of the packing tables that point to a member of the household (set null on leave). */
const PACKING_MEMBER_COLUMNS: { table: string; column: string; constraint: string }[] = [
  { table: 'packing_bags', column: 'member_id', constraint: 'packing_bags_member_fkey' },
  { table: 'packing_list_bags', column: 'member_id', constraint: 'packing_list_bags_member_fkey' },
  { table: 'packing_items', column: 'packed_by', constraint: 'packing_items_packed_by_fkey' },
];

/** The open state of a Packstück: what an insert by a member always starts with. */
const OPEN_PACKING_ITEM = { packed: false, packed_at: null, packed_by: null, pack_seq: 0 };

const PACK_CHANGE_KEYS = ['item_id', 'packed', 'seen_pack_seq'].join(',');
const RESTORE_KEYS = new Set([
  'id',
  'list_bag_id',
  'name',
  'quantity',
  'per_day_quantity',
  'sort',
  'packed',
  'packed_at',
  'packed_by',
  'pack_seq',
  'bag_item_id',
  'from_bag',
  'item_group',
]);

const isTrimmedName = (value: unknown, max: number) =>
  typeof value === 'string' &&
  value.length >= 1 &&
  Array.from(value).length <= max &&
  value === value.trim();
/** packing_*_item_group_valid (spec 0163): 1–60 characters, trimmed, no control characters. */
const groupValid = (value: unknown) =>
  value === null ||
  value === undefined ||
  (isTrimmedName(value, 60) && !/[\u0001-\u001f\u007f-\u009f]/.test(String(value)));

const inRange = (value: unknown, min: number, max: number) =>
  value === null ||
  value === undefined ||
  (typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max);
/** packing_items_per_day_quantity_valid (spec 0153): a quarter from 0.25 to 99, or none. */
const perDayValid = (value: unknown) =>
  value === null || value === undefined || (typeof value === 'number' && isPerDayCount(value));

/** The check constraints of the packing tables (spec 0012) and of trips (spec 0022). */
function checkPackingRow(table: string, row: Row, tables: TableRows): void {
  const invalid = () => new TransportError('permanent', '23514', 400);
  if (table === 'trips') {
    if (String(row.to_on) < String(row.from_on)) throw invalid();
    if (!['trip', 'holiday'].includes(String(row.kind ?? 'trip'))) throw invalid();
    if (typeof row.note === 'string' && Array.from(row.note).length > 500) throw invalid();
  } else if (table === 'trip_members') {
    const clash = Object.values(tables.trip_members ?? {}).some(
      (other) =>
        other.id !== row.id && other.trip_id === row.trip_id && other.member_id === row.member_id,
    );
    if (clash) throw conflict('23505');
  } else if (table === 'packing_bags') {
    if (!isTrimmedName(row.name, 60)) throw invalid();
    const name = String(row.name).toLowerCase();
    const clash = Object.values(tables.packing_bags ?? {}).some(
      (other) => other.id !== row.id && String(other.name).toLowerCase() === name,
    );
    if (clash) throw conflict('23505');
  } else if (table === 'packing_bag_items') {
    // packing_bag_items_quantity_valid (spec 0153): quarters with "je Tag", otherwise whole.
    const quantityValid =
      row.per_day === true ? perDayValid(row.quantity) : inRange(row.quantity, 1, 99);
    if (!isTrimmedName(row.name, 120) || !quantityValid || !groupValid(row.item_group)) {
      throw invalid();
    }
    if (row.per_day === true && row.quantity == null) throw invalid();
  } else if (table === 'packing_list_bags') {
    if (!isTrimmedName(row.name, 60)) throw invalid();
    const clash =
      row.bag_id != null &&
      Object.values(tables.packing_list_bags ?? {}).some(
        (other) =>
          other.id !== row.id && other.trip_id === row.trip_id && other.bag_id === row.bag_id,
      );
    if (clash) throw conflict('23505');
  } else if (table === 'packing_items') {
    if (
      !isTrimmedName(row.name, 120) ||
      !inRange(row.quantity, 1, 9999) ||
      !perDayValid(row.per_day_quantity) ||
      (row.per_day_quantity != null && row.quantity == null) ||
      !groupValid(row.item_group)
    ) {
      throw invalid();
    }
  }
}

/** "Je Tag" like the database: per day × days of the trip of its bag rounded up, at most 9999. */
function perDayQuantity(tables: TableRows, row: Row): unknown {
  if (row.per_day_quantity == null) return row.quantity;
  const listBag = tables.packing_list_bags?.[String(row.list_bag_id)];
  const trip = listBag ? tables.trips?.[String(listBag.trip_id)] : undefined;
  if (!trip) return row.quantity;
  return packQuantity(
    Number(row.per_day_quantity),
    tripDays(String(trip.from_on), String(trip.to_on)),
  );
}

/** private.recalc_packing_quantities: the open "je Tag" Packstücke of one trip (AC-037). */
function recalcPacking(tables: TableRows, tripId: string): TableRows {
  let next = tables;
  const bagIds = new Set(
    Object.values(tables.packing_list_bags ?? {})
      .filter((bag) => bag.trip_id === tripId)
      .map((bag) => bag.id),
  );
  for (const item of Object.values(tables.packing_items ?? {})) {
    if (
      !bagIds.has(String(item.list_bag_id)) ||
      item.per_day_quantity == null ||
      item.packed === true
    ) {
      continue;
    }
    const quantity = perDayQuantity(next, item);
    if (quantity !== item.quantity) {
      next = {
        ...next,
        packing_items: { ...next.packing_items, [item.id]: { ...item, quantity } },
      };
    }
  }
  return next;
}

/** articles_synonyms_size (spec 0007): at most 30 synonyms with 2000 characters in all. */
const MAX_SYNONYMS = 30;
const MAX_SYNONYMS_LENGTH = 2000;
const totalLength = (texts: readonly string[]) =>
  texts.reduce((sum, text) => sum + Array.from(text).length, 0);
const conflict = (code: string) => new TransportError('permanent', code, 409);

const reject = (code: string) => new TransportError('permanent', code, 400);

/** The characters the comment checks refuse (spec 0098): control and format, not the line break. */
const COMMENT_CONTROL =
  /[\u0001-\u0009\u000b-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/;

/** What one restore_cleared_items call takes; a clear returning more is refused (like the RPCs). */
function assertRestorableSize(items: ClearedItems): void {
  const contributions = items.reduce((sum, entry) => sum + (entry.contributions?.length ?? 0), 0);
  if (items.length > 1000 || contributions > 5000) throw reject('too_many_changes');
}
/** A foreign key error names its constraint, like Postgres (`meal_plan_entries_recipe_fkey`). */
const foreignKey = (constraint: string) =>
  new TransportError('permanent', '23503', 409, undefined, constraint);
/** The characters activity_series_notes_notes_valid refuses (line breaks are fine). */
const NOTES_INVALID =
  /[\u0001-\u0009\u000b-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/;

const constraintOf = (reference: { table: string; column: string }) =>
  `${reference.table}_${reference.column.replace(/_id$/, '')}_fkey`;

/** private.deletions of a recipe (spec 0008, E4; spec 0024): what restore_recipe brings back. */
/**
 * What a recipe, restaurant or activity takes along besides its ratings, favourites and entries:
 * its series with their exceptions (specs 0041, 0071), their Notizen and its comments (spec 0225).
 */
interface ItemExtras {
  series: Row[];
  exceptions: Row[];
  seriesNotes: Row[];
  comments: Row[];
}
interface RecipeDeletion {
  householdId: string;
  kind: 'recipe';
  targetId: string;
  deletedBy: string;
  /** Milliseconds, like the server clock. */
  deletedAt: number;
  recipe: Row;
  ratings: { member_id: string; stars: unknown }[];
  favorites: string[];
  /** The old values of the entries that became free text, and the text written. */
  converted: {
    id: string;
    kind: unknown;
    recipe_id: unknown;
    text: unknown;
    variants: unknown;
    new_text: string;
  }[];
  removed: Row[];
  /** Spec 0009: its rows as a collection and as a contained recipe, in full. */
  collectionRecipes: Row[];
  /** Spec 0023, Decision 15: the contributions taken off the list, as restore_cleared_items takes. */
  list: ClearedItems;
  extras: ItemExtras;
}
/** private.deletions of a chore (spec 0031, REQ-016): the row and the ids of its entries. */
interface ChoreDeletion {
  householdId: string;
  kind: 'chore';
  targetId: string;
  deletedBy: string;
  deletedAt: number;
  row: Row;
  eventIds: string[];
}
/** private.deletions of a restaurant or an activity (spec 0024, REQ-010). */
interface PlaceDeletion {
  householdId: string;
  kind: PlaceKind;
  targetId: string;
  deletedBy: string;
  deletedAt: number;
  row: Row;
  ratings: { member_id: string; stars: unknown }[];
  favorites: string[];
  /** The old values of the entries that became free text, and the text written. */
  converted: (Row & { new_text: string })[];
  removed: Row[];
  extras: ItemExtras;
}
type PlaceKind = 'restaurant' | 'activity';
/** A row of private.deletions: primary key (household, kind, target), the snapshot by kind. */
type Deletion = RecipeDeletion | ChoreDeletion | PlaceDeletion;
/** Table, reference column and per-member tables of a restaurant or an activity. */
const PLACES = {
  restaurant: {
    table: 'restaurants',
    column: 'restaurant_id',
    ratings: 'restaurant_ratings',
    favorites: 'restaurant_favorites',
  },
  activity: {
    table: 'activities',
    column: 'activity_id',
    ratings: 'activity_ratings',
    favorites: 'activity_favorites',
  },
} as const;
/** A snapshot can be restored for 1 hour. */
const RESTORABLE_MS = 60 * 60 * 1000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A row as an insert without its timestamps writes it: the server sets them anew. */
function withoutTimestamps(row: Row): Row {
  const copy = { ...row };
  delete copy.created_at;
  delete copy.updated_at;
  delete copy.household_id;
  return copy;
}

/** An entry of a deletion snapshot as the row it was (without the text the deletion wrote). */
function withoutConverted(entry: Row & { new_text: string }): Row {
  const row: Row = { ...entry };
  delete row.new_text;
  return row;
}

/** meal_plan_entries_kind_complete, for the case a cleared reference can break. */
function checkPlanEntry(row: Row): void {
  if (row.kind === 'leftovers' && row.recipe_id == null && row.leftovers_of_entry_id == null) {
    throw new TransportError('permanent', '23514', 400);
  }
}

/** Folders of the photo bucket per table (activities_photo_path_valid, recipes_photo_path_valid). */
const PHOTO_FOLDERS: Record<string, string> = {
  activities: 'activities',
  recipes: 'recipes',
  restaurants: 'restaurants',
};
/** The file name of a photo: a new lower-case uuid per upload, always .jpg. */
const PHOTO_FILE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/;
/** A file in household-media: a photo or its preview <uuid>.thumb.jpg (spec 0071). */
const MEDIA_FILE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\.thumb)?\.jpg$/;
/** <household>/<activities|recipes|restaurants|equipment|workouts>/<row id>/<uuid>.jpg (private.media_household_id). */
const MEDIA_PATH = /^([^/]+)\/(activities|recipes|restaurants|equipment|workouts)\/[^/]+\/([^/]+)$/;
/** equipment_image_path_valid, equipment_source_photo_path_valid (spec 0134). */
const EQUIPMENT_PHOTO_COLUMNS = ['image_path', 'source_photo_path'] as const;
/** The bucket's limits: image/jpeg only, at most 2 MiB. */
const MEDIA_MAX_BYTES = 2 * 1024 * 1024;
/** <household>/recipes/<recipe id>/<uuid>.mp4 (private.video_household_id, spec 0043). */
const VIDEO_PATH =
  /^([^/]+)\/recipes\/([^/]+)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.mp4$/;
/** At most this many videos per recipe (recipes_videos_valid, spec 0046). */
const MAX_VIDEOS = 10;

/** recipes_videos_valid (spec 0046): {path, url?, poster?} in the recipe's own folder. */
function videosValid(householdId: string, row: Row): boolean {
  const videos = row.videos ?? [];
  if (!Array.isArray(videos) || videos.length > MAX_VIDEOS) return false;
  if (videos.length > 0 && row.kind === 'collection') return false;
  const prefix = `${householdId}/recipes/${row.id}/`;
  const paths = new Set<string>();
  const urls = new Set<string>();
  for (const video of videos as unknown[]) {
    if (typeof video !== 'object' || video === null || Array.isArray(video)) return false;
    const { path, url, poster, ...rest } = video as Record<string, unknown>;
    if (Object.keys(rest).length > 0 || typeof path !== 'string') return false;
    if (!path.startsWith(prefix) || !VIDEO_PATH.test(path) || paths.has(path)) return false;
    paths.add(path);
    if (url !== undefined && (typeof url !== 'string' || !isWebUrl(url) || urls.has(url)))
      return false;
    if (typeof url === 'string') urls.add(url);
    if (
      poster !== undefined &&
      (typeof poster !== 'string' ||
        !poster.startsWith(prefix) ||
        !PHOTO_FILE.test(poster.slice(prefix.length)))
    )
      return false;
  }
  return true;
}

/** recipes_photos_valid (spec 0071, REQ-004): own photos of the recipe's folder, not the cover. */
function photosValid(householdId: string, row: Row): boolean {
  const photos = row.photos ?? [];
  if (!Array.isArray(photos) || photos.length > 10) return false;
  if (photos.length > 0 && row.kind === 'collection') return false;
  const prefix = `${householdId}/recipes/${row.id}/`;
  const seen = new Set<string>();
  for (const photo of photos as unknown[]) {
    if (typeof photo !== 'string' || !photo.startsWith(prefix)) return false;
    if (!PHOTO_FILE.test(photo.slice(prefix.length)) || seen.has(photo)) return false;
    if (photo === row.photo_path) return false;
    seen.add(photo);
  }
  return true;
}

/** shopping_contributions_note_length (spec 0006, AC-022). */
const NOTE_MAX_LENGTH = 200;

const isManual = (row: Row) =>
  typeof row.source === 'object' &&
  row.source !== null &&
  (row.source as { kind?: unknown }).kind === 'manual';

const keysOf = (row: Row): string[] =>
  Array.isArray(row.synonym_keys) ? row.synonym_keys.map(String) : [];

/**
 * articles_keys_unique, articles_household_id_name_key_key and articles_name_key_not_synonym
 * (spec 0007, E6): no name or synonym of an article is the name or a synonym of another.
 */
function checkArticleKeys(row: Row, tables: TableRows): void {
  const others = Object.values(tables.articles ?? {}).filter((other) => other.id !== row.id);
  const own = keysOf(row);
  const taken = others.some(
    (other) =>
      own.includes(String(other.name_key)) ||
      keysOf(other).some((key) => key === row.name_key || own.includes(key)),
  );
  if (taken) throw conflict('name_taken');
  if (own.includes(String(row.name_key))) throw new TransportError('permanent', '23514', 400);
  if (others.some((other) => other.name_key === row.name_key)) throw conflict('23505');
}

/**
 * recipes_check_ingredients (spec 0007, REQ-001): every ingredient is an object pointing to an
 * article of the household, with an optional Hinweis of at most 200 characters. (The database
 * also wants a lower-case UUID; the test data use readable ids.)
 */
function checkIngredients(ingredients: unknown, tables: TableRows): void {
  const invalid = () => conflict('ingredient_article_invalid');
  if (ingredients == null) return;
  if (!Array.isArray(ingredients)) throw invalid();
  for (const ingredient of ingredients as unknown[]) {
    if (typeof ingredient !== 'object' || ingredient === null || Array.isArray(ingredient)) {
      throw invalid();
    }
    const { articleId, prepNote } = ingredient as Record<string, unknown>;
    if (typeof articleId !== 'string' || !tables.articles?.[articleId]) throw invalid();
    if (
      'prepNote' in ingredient &&
      (typeof prepNote !== 'string' || Array.from(prepNote).length > RECIPE_LIMITS.prepNote)
    ) {
      throw invalid();
    }
  }
}

const isAsNeeded = (chore: Row) =>
  typeof chore.recurrence === 'object' &&
  chore.recurrence !== null &&
  (chore.recurrence as { type?: unknown }).type === 'asNeeded';

/** chores.postponed_* of a chore nobody moved by hand (spec 0080, REQ-003). */
const NOT_POSTPONED = { postponed_from: null, postponed_by: null, postponed_at: null };

/** chores_mark_postponed: a member's own change of the next date or the rhythm. */
function markPostponed(old: Row, row: Row, userId: string, at: string): Row {
  const rhythm = (chore: Row) => {
    const { date: _date, ...rest } = (chore.recurrence ?? {}) as Record<string, unknown>;
    return JSON.stringify(Object.entries(rest).sort());
  };
  const from = old.postponed_from ?? old.next_due_on ?? null;
  const due = row.next_due_on ?? null;
  if (from === null || due === null || due === from || rhythm(row) !== rhythm(old)) {
    return { ...row, ...NOT_POSTPONED };
  }
  if (due === (old.next_due_on ?? null)) return row;
  return { ...row, postponed_from: from, postponed_by: userId, postponed_at: at };
}

const COMPLETION_KEYS = new Set([
  'chore_id',
  'event_id',
  'kind',
  'done_on',
  'done_by',
  'seen',
  'next_due_on',
  'next_assignee_id',
]);
const DAY_CHANGE_KEYS = new Set(['event_id', 'done_on', 'seen', 'next_due_on']);
const SEEN_KEYS = new Set(['next_due_on', 'last_done_on', 'next_assignee_id', 'latest_event_id']);
const isText = (value: unknown): value is string => typeof value === 'string';
const isTextOrNull = (value: unknown) => value === undefined || value === null || isText(value);
const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The shape private.complete_chore accepts; anything else is invalid_change (spec 0011). */
function validCompletion(value: unknown): value is ChoreCompletion {
  if (!isPlainObject(value)) return false;
  const { seen } = value;
  return (
    Object.keys(value).every((key) => COMPLETION_KEYS.has(key) && value[key] !== undefined) &&
    isText(value.chore_id) &&
    isText(value.event_id) &&
    isText(value.done_on) &&
    isText(value.done_by) &&
    isTextOrNull(value.next_due_on) &&
    isTextOrNull(value.next_assignee_id) &&
    isPlainObject(seen) &&
    Object.keys(seen).every((key) => SEEN_KEYS.has(key)) &&
    isTextOrNull(seen.latest_event_id) &&
    (value.kind === 'done' || value.kind === 'skipped')
  );
}

/** (created_at, id) as the database orders bookings; a row without created_at is newest. */
function bookedAfter(a: Row, b: Row): boolean {
  if (a.created_at === undefined || b.created_at === undefined) {
    return a.created_at === undefined && b.created_at !== undefined;
  }
  const order = compareTimestamps(String(a.created_at), String(b.created_at));
  return order > 0 || (order === 0 && a.id > b.id);
}

/** recipes.kind, its default 'recipe' when a row carries none (spec 0009, E2). */
const kindOf = (row: Row | undefined) => row?.kind ?? 'recipe';

/** recipes_kind_valid and recipes_kind_fields (spec 0009, E2, E3; a time since spec 0037). */
function checkRecipeKind(row: Row): void {
  const kind = kindOf(row);
  if (kind !== 'recipe' && kind !== 'collection')
    throw new TransportError('permanent', '23514', 400);
  const empty = (value: unknown) => value == null || (Array.isArray(value) && value.length === 0);
  const ownVariant =
    Array.isArray(row.ingredients) &&
    (row.ingredients as { variantId?: unknown }[]).some(
      (ingredient) => ingredient.variantId != null,
    );
  const fits =
    kind === 'recipe'
      ? row.course != null
      : row.course == null &&
        row.cuisine == null &&
        row.lead_time == null &&
        empty(row.tags) &&
        empty(row.variants) &&
        empty(row.steps) &&
        !ownVariant;
  if (!fits) throw new TransportError('permanent', '23514', 400);
}

/** A contained recipe (spec 0009, E4): servings 1–100, variant 1–64 characters, once each. */
/** The checks of equipment and exercises (spec 0130, Entscheidung 8). */
function catalogRowValid(table: 'equipment' | 'exercises', row: Row): boolean {
  const strings = (value: unknown): value is string[] =>
    Array.isArray(value) && value.every((entry) => typeof entry === 'string');
  const aliases = row.aliases ?? [];
  const bodyParts = row.body_parts ?? [];
  if (typeof row.name !== 'string' || catalogNameProblem(row.name)) return false;
  if (typeof row.name_key !== 'string' || row.name_key === '') return false;
  if (!strings(aliases) || aliasesProblem(aliases)) return false;
  const bodyPartsValid =
    strings(bodyParts) &&
    bodyParts.length <= 8 &&
    new Set(bodyParts).size === bodyParts.length &&
    bodyParts.every(isBodyPart);
  if (!bodyPartsValid) return false;
  if (table === 'equipment') return row.kind == null || isEquipmentKind(String(row.kind));
  return isExerciseLogType(String(row.log_type));
}

function checkCollectionRecipe(row: Row, tables: TableRows): void {
  const servingsOk = row.servings == null || inRange(row.servings, 1, 100);
  const variantOk =
    row.variant_id == null ||
    (typeof row.variant_id === 'string' &&
      row.variant_id.length >= 1 &&
      row.variant_id.length <= 64);
  if (!servingsOk || !variantOk) throw new TransportError('permanent', '23514', 400);
  const twice = Object.values(tables.collection_recipes ?? {}).some(
    (other) =>
      other.id !== row.id &&
      other.collection_id === row.collection_id &&
      other.recipe_id === row.recipe_id,
  );
  if (twice) throw conflict('23505');
}

/**
 * The trigger collection_recipes_check before insert (spec 0009, E4): the container is a
 * collection and the contained row a recipe (AC-009), and a collection holds at most 50 (E15). A
 * row missing in the household leaves it to the foreign key (23503).
 */
function checkCollectionRecipeInsert(row: Row, tables: TableRows): void {
  const collection = tables.recipes?.[String(row.collection_id)];
  const recipe = tables.recipes?.[String(row.recipe_id)];
  if (!collection || !recipe) return;
  if (kindOf(collection) !== 'collection' || kindOf(recipe) !== 'recipe') {
    throw reject('collection_recipe_kind_invalid');
  }
  const count = Object.values(tables.collection_recipes ?? {}).filter(
    (other) => other.collection_id === row.collection_id,
  ).length;
  if (count >= 50) throw reject('too_many_collection_recipes');
}

// ---------- spec 0013: times, notification settings (spec 0021: starts_at) ----------

/** private.is_five_minute_time: "HH:MM" or "HH:MM:SS" with seconds 0, minutes in steps of 5. */
const FIVE_MINUTE_TIME = /^([01]\d|2[0-3]):[0-5][05](:00)?$/;
const TIME_COLUMNS: Record<string, readonly string[]> = {
  chores: ['due_time'],
  meal_plan_entries: ['starts_at', 'reminder_at'],
};

/** A row as Postgres keeps it: a `time` reads back as "HH:MM:SS"; an invalid one is 23514. */
function withDbTimes(table: string, row: Row): Row {
  const columns = TIME_COLUMNS[table];
  if (!columns) return row;
  let next = row;
  for (const column of columns) {
    const value = row[column];
    if (value === null || value === undefined) continue;
    if (typeof value !== 'string' || !FIVE_MINUTE_TIME.test(value)) {
      throw new TransportError('permanent', '23514', 400);
    }
    if (value.length === 5) next = { ...next, [column]: `${value}:00` };
  }
  return next;
}

/** meal_plan_entries_starts_at_only_timed (spec 0021) and the reminder. */
function checkNotificationColumns(table: string, row: Row): void {
  const violated = () => new TransportError('permanent', '23514', 400);
  if (table === 'meal_plan_entries') {
    if (row.starts_at != null && row.kind !== 'restaurant' && row.kind !== 'activity') {
      throw violated();
    }
    checkReminderColumns(row, 366);
    if (row.reminder_at != null && row.date == null) throw violated();
  }
  // Spec 0059: activity_series_reminder_* (0–30 days) and chores_notice_days_before_valid.
  if (table === 'activity_series') checkReminderColumns(row, 30);
  if (table === 'chores' && row.notice_days_before != null) {
    const days = Number(row.notice_days_before);
    if (!Number.isInteger(days) || days < 1 || days > 60) throw violated();
  }
}

// C0, DEL, C1 and invisible or direction-changing characters, as the check
// `meal_plan_entries_reminder_text_valid` refuses them.
const CONTROL_CHARACTER =
  /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/;

/**
 * Spec 0017: meal_plan_entries_reminder_day_offset_valid, _reminder_text_valid,
 * _reminder_complete and _reminder_text_needs_time; the same at activity_series (spec 0059).
 */
function checkReminderColumns(row: Row, maxOffset: number): void {
  const violated = () => new TransportError('permanent', '23514', 400);
  const offset = row.reminder_day_offset;
  const text = row.reminder_text;
  if (
    offset != null &&
    !(Number.isInteger(offset) && Number(offset) >= 0 && Number(offset) <= maxOffset)
  )
    throw violated();
  if (
    text != null &&
    (typeof text !== 'string' ||
      [...text].length < 1 ||
      [...text].length > 80 ||
      text !== text.trim() ||
      CONTROL_CHARACTER.test(text))
  )
    throw violated();
  if ((offset == null) !== (row.reminder_at == null)) throw violated();
  if (text != null && row.reminder_at == null) throw violated();
}

/**
 * meal_plan_entries_clear_reminder and meal_plan_entries_check_reminder (spec 0017): back to
 * "Vorgemerkt" clears the reminder; on insert, and on a change of the reminder on the same day,
 * its moment must lie in the future in the household's zone (`reminder_in_past`). Moving the
 * entry is never refused.
 */
function reminderTriggers(previous: Row | undefined, next: Row, timeZone: string): Row {
  let row = next;
  if (previous && previous.date != null && row.date == null) {
    row = { ...row, reminder_day_offset: null, reminder_at: null, reminder_text: null };
  }
  if (row.reminder_at == null || row.reminder_day_offset == null || row.date == null) return row;
  if (
    previous &&
    (row.date !== previous.date ||
      (row.reminder_day_offset === previous.reminder_day_offset &&
        row.reminder_at === previous.reminder_at))
  ) {
    return row;
  }
  const reminder = {
    offsetDays: Number(row.reminder_day_offset),
    at: String(row.reminder_at).slice(0, 5),
  };
  if (isReminderPast(String(row.date), reminder, new Date(), timeZone)) {
    throw new TransportError('permanent', 'reminder_in_past', 400);
  }
  return row;
}

/** What the check constraints of `saved_prompts` refuse (spec 0101); a prompt may break lines. */
const SAVED_PROMPT_REFUSED =
  /[\u0001-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/;

/** The check constraints of `saved_prompts` (spec 0101): trimmed lengths, no control characters. */
function savedPromptValid(row: Row): boolean {
  const title = String(row.title ?? '');
  const prompt = String(row.prompt ?? '');
  const length = (text: string) => [...text.replace(/^ +| +$/g, '')].length;
  return (
    length(title) >= 1 &&
    length(title) <= 80 &&
    !SAVED_PROMPT_REFUSED.test(title) &&
    length(prompt) >= 1 &&
    length(prompt) <= 8000 &&
    !SAVED_PROMPT_REFUSED.test(prompt.replace(/\n/g, ''))
  );
}

/** Spec 0133: the tables of a person's health data; RLS lets only the person write her rows. */
const BODY_TABLES: ReadonlySet<string> = new Set(['body_profiles', 'weight_entries']);

const between = (value: unknown, min: number, max: number) =>
  value == null || (typeof value === 'number' && value >= min && value <= max);

/**
 * The checks of body_profiles and weight_entries (spec 0133, Entscheidung 6) and their guard
 * triggers against the future; one profile per person and household.
 */
function checkBodyRow(table: string, row: Row, tables: TableRows): void {
  const utcToday = new Date().toISOString().slice(0, 10);
  if (table === 'body_profiles') {
    const valid =
      between(row.height_cm, 100, 250) &&
      between(row.birth_year, 1900, 9999) &&
      between(row.resting_pulse, 25, 120) &&
      between(row.max_pulse, 100, 230) &&
      (row.sex == null || ['female', 'male', 'diverse'].includes(String(row.sex))) &&
      (row.experience == null ||
        ['beginner', 'intermediate', 'advanced'].includes(String(row.experience)));
    if (!valid) throw new TransportError('permanent', '23514', 400);
    if (typeof row.birth_year === 'number' && row.birth_year > Number(utcToday.slice(0, 4))) {
      throw new TransportError('permanent', 'invalid_body_profile', 400);
    }
    const clash = Object.values(tables.body_profiles ?? {}).some(
      (other) => other.id !== row.id && row.member_id != null && other.member_id === row.member_id,
    );
    if (clash) throw new TransportError('permanent', '23505', 409);
  }
  if (table === 'weight_entries') {
    const valid =
      typeof row.weight_kg === 'number' &&
      between(row.weight_kg, 20, 300) &&
      between(row.body_fat_pct, 3, 60) &&
      between(row.waist_cm, 40, 200) &&
      String(row.measured_on) >= '1900-01-01';
    if (!valid) throw new TransportError('permanent', '23514', 400);
    const tomorrow = new Date(Date.parse(`${utcToday}T00:00:00Z`) + 86_400_000)
      .toISOString()
      .slice(0, 10);
    if (String(row.measured_on) > tomorrow) {
      throw new TransportError('permanent', 'invalid_weight_entry', 400);
    }
  }
}

/** RLS of sport_goals (spec 0138, Entscheidung 3): an own goal of the caller, or a shared one. */
const goalWritable = (row: Row, userId: string) =>
  row.shared === true ? row.member_id == null : row.member_id === userId;

/** The checks of sport_goals (spec 0138, Entscheidung 4): what each kind carries, its limits. */
function checkGoalRow(table: string, row: Row): void {
  if (table !== 'sport_goals') return;
  const target = typeof row.target === 'number' ? row.target : NaN;
  const whole = Number.isInteger(target);
  const none = (value: unknown) => value == null;
  const date = (value: unknown) =>
    none(value) || (String(value) >= '2000-01-01' && String(value) <= '2100-12-31');
  const noDistance = none(row.distance_m);
  let shape = false;
  if (row.kind === 'distance') {
    shape =
      none(row.period) &&
      none(row.metric) &&
      none(row.exercise_id) &&
      none(row.exercise_name) &&
      !none(row.sport_key) &&
      !none(row.ends_on) &&
      typeof row.distance_m === 'number' &&
      Number.isInteger(row.distance_m) &&
      row.distance_m >= 100 &&
      row.distance_m <= 1_000_000 &&
      whole &&
      target >= 60 &&
      target <= 86_400;
  } else if (row.kind === 'frequency') {
    shape =
      noDistance &&
      (row.period === 'week' || row.period === 'month') &&
      none(row.metric) &&
      none(row.exercise_id) &&
      none(row.exercise_name) &&
      whole &&
      target >= 1 &&
      target <= (row.period === 'week' ? 14 : 60);
  } else if (row.kind === 'amount') {
    shape =
      noDistance &&
      ['week', 'month', 'quarter', 'year'].includes(String(row.period)) &&
      none(row.exercise_id) &&
      none(row.exercise_name) &&
      ((row.metric === 'km' && target >= 1 && target <= 9999) ||
        (row.metric === 'hours' && target >= 0.5 && target <= 2000));
  } else if (row.kind === 'performance') {
    const name = typeof row.exercise_name === 'string' ? row.exercise_name : '';
    shape =
      noDistance &&
      none(row.sport_key) &&
      none(row.period) &&
      !none(row.exercise_id) &&
      name.trim() !== '' &&
      [...name].length <= 60 &&
      !none(row.ends_on) &&
      ((row.metric === 'weight' && target >= 1 && target <= 1000) ||
        (row.metric === 'reps' && whole && target >= 1 && target <= 999) ||
        (row.metric === 'time' && whole && target >= 1 && target <= 86_400));
  }
  const valid =
    shape &&
    (none(row.sport_key) || isSportKey(String(row.sport_key))) &&
    (row.shared !== true ||
      (none(row.member_id) && (row.kind === 'frequency' || row.kind === 'amount'))) &&
    date(row.starts_on) &&
    !none(row.starts_on) &&
    date(row.ends_on) &&
    date(row.archived_on) &&
    (none(row.ends_on) || String(row.ends_on) >= String(row.starts_on));
  if (!valid) throw new TransportError('permanent', '23514', 400);
}

/** workout_templates_name_valid and _exercises_valid (spec 0142, AC-004, AC-029). */
function checkTemplateRow(table: string, row: Row): void {
  if (table !== 'workout_templates') return;
  const valid =
    typeof row.name === 'string' &&
    templateNameProblem(row.name) === undefined &&
    isSportKey(String(row.sport_key)) &&
    WorkoutTemplateSchema.shape.exercises.safeParse(row.exercises).success;
  if (!valid) throw new TransportError('permanent', '23514', 400);
}

/** The checks of circuit_templates and its unique name per household (spec 0234, AC-017, AC-018). */
function checkCircuitRow(table: string, row: Row, tables: TableRows): void {
  if (table !== 'circuit_templates') return;
  const name = typeof row.name === 'string' ? row.name : '';
  const config = CircuitConfigSchema.safeParse({
    rounds: row.rounds,
    stations: row.stations,
    workS: row.work_s,
    restS: row.rest_s,
    roundRestS: row.round_rest_s,
    countdownS: row.countdown_s,
    stationNames: row.station_names,
  });
  if (!config.success || name.trim() === '' || [...name].length > CIRCUIT_NAME_MAX) {
    throw new TransportError('permanent', '23514', 400);
  }
  const key = (value: unknown) => String(value).trim().toLowerCase();
  const clash = Object.values(tables.circuit_templates ?? {}).some(
    (other) => other.id !== row.id && key(other.name) === key(name),
  );
  if (clash) throw new TransportError('permanent', '23505', 409);
}

/** Row checks of the database that a client bug could break (spec 0004, 0006, 0007). */
function checkRow(householdId: string, table: string, row: Row, tables: TableRows): void {
  checkNotificationColumns(table, row);
  checkBodyRow(table, row, tables);
  checkGoalRow(table, row);
  checkTemplateRow(table, row);
  checkCircuitRow(table, row, tables);
  // item_comments_one_target, item_comments_text_valid (spec 0098, REQ-003).
  if (table === 'item_comments') {
    const targets = [row.recipe_id, row.restaurant_id, row.activity_id].filter((id) => id != null);
    const text = typeof row.text === 'string' ? row.text : '';
    const length = [...text.trim()].length;
    if (targets.length !== 1 || length < 1 || length > 2000 || COMMENT_CONTROL.test(text)) {
      throw new TransportError('permanent', '23514', 400);
    }
  }
  if (table === 'recipes') checkRecipeKind(row);
  if (table === 'collection_recipes') checkCollectionRecipe(row, tables);
  if (
    table === 'shopping_contributions' &&
    typeof row.note === 'string' &&
    row.note.length > NOTE_MAX_LENGTH
  ) {
    throw new TransportError('permanent', '23514', 400);
  }
  // recipes_videos_valid (spec 0046).
  if (table === 'recipes' && !videosValid(householdId, row)) {
    throw new TransportError('permanent', '23514', 400);
  }
  // recipes_photos_valid (spec 0071).
  if (table === 'recipes' && !photosValid(householdId, row)) {
    throw new TransportError('permanent', '23514', 400);
  }
  if (table === 'equipment') {
    const prefix = `${householdId}/equipment/${row.id}/`;
    for (const column of EQUIPMENT_PHOTO_COLUMNS) {
      const path = row[column];
      if (
        path != null &&
        (!String(path).startsWith(prefix) || !PHOTO_FILE.test(String(path).slice(prefix.length)))
      ) {
        throw new TransportError('permanent', '23514', 400);
      }
    }
  }
  const folder = PHOTO_FOLDERS[table];
  if (folder && row.photo_path != null) {
    const prefix = `${householdId}/${folder}/${row.id}/`;
    const path = String(row.photo_path);
    if (!path.startsWith(prefix) || !PHOTO_FILE.test(path.slice(prefix.length))) {
      throw new TransportError('permanent', '23514', 400);
    }
  }
  // restaurants_website_url_valid, activities_website_url_valid (private.is_web_url, spec 0024).
  if (
    (table === 'restaurants' || table === 'activities') &&
    row.website_url != null &&
    !isWebUrl(String(row.website_url))
  ) {
    throw new TransportError('permanent', '23514', 400);
  }
  if (table === 'activities') {
    const clash = Object.values(tables.activities ?? {}).some(
      (other) => other.id !== row.id && other.name_key === row.name_key,
    );
    if (clash) throw new TransportError('permanent', '23505', 409);
    // activities_icon_valid (spec 0041, Entscheidung 5).
    if (row.icon != null && !isActivityIcon(String(row.icon))) {
      throw new TransportError('permanent', '23514', 400);
    }
    // activities_sport_keys_valid (spec 0130, REQ-006).
    const sportKeys = row.sport_keys ?? [];
    if (
      !Array.isArray(sportKeys) ||
      sportKeys.length > SPORT_TYPES.length ||
      new Set(sportKeys).size !== sportKeys.length ||
      !sportKeys.every((key) => isSportKey(key))
    ) {
      throw new TransportError('permanent', '23514', 400);
    }
  }
  // equipment_*_valid, exercises_*_valid and the unique name_key per household (spec 0130).
  if (table === 'equipment' || table === 'exercises') {
    if (!catalogRowValid(table, row)) throw new TransportError('permanent', '23514', 400);
    const clash = Object.values(tables[table] ?? {}).some(
      (other) => other.id !== row.id && other.name_key === row.name_key,
    );
    if (clash) throw new TransportError('permanent', '23505', 409);
  }
  // activity_kinds_icon_valid, activity_kinds_household_id_name_key_key (spec 0041).
  if (table === 'activity_kinds') {
    if (!isActivityIcon(String(row.icon))) throw new TransportError('permanent', '23514', 400);
    const clash = Object.values(tables.activity_kinds ?? {}).some(
      (other) => other.id !== row.id && other.name_key === row.name_key,
    );
    if (clash) throw new TransportError('permanent', '23505', 409);
  }
  // activity_series_rule_valid, activity_series_period_valid (spec 0041).
  if (table === 'activity_series') {
    const invalidPeriod = row.ends_on != null && String(row.ends_on) < String(row.starts_on);
    if (!SeriesRuleSchema.safeParse(row.rule).success || invalidPeriod) {
      throw new TransportError('permanent', '23514', 400);
    }
  }
  // activity_series_exceptions_one_per_occurrence (spec 0041).
  if (table === 'activity_series_exceptions') {
    const clash = Object.values(tables.activity_series_exceptions ?? {}).some(
      (other) =>
        other.id !== row.id && other.series_id === row.series_id && other.on_date === row.on_date,
    );
    if (clash) throw new TransportError('permanent', '23505', 409);
  }
  // activity_series_notes_one_per_occurrence, _notes_valid (spec 0162).
  if (table === 'activity_series_notes') {
    const notes = typeof row.notes === 'string' ? row.notes : '';
    const length = [...notes].length;
    if (length < 1 || length > MAX_ENTRY_NOTES || NOTES_INVALID.test(notes)) {
      throw new TransportError('permanent', '23514', 400);
    }
    const clash = Object.values(tables.activity_series_notes ?? {}).some(
      (other) =>
        other.id !== row.id && other.series_id === row.series_id && other.on_date === row.on_date,
    );
    if (clash) throw new TransportError('permanent', '23505', 409);
  }
  // recurring_items_rule_valid, recurring_items_one_per_article (spec 0060).
  if (table === 'recurring_items') {
    const rule = SeriesRuleSchema.safeParse(row.rule);
    if (!rule.success || rule.data.type === 'yearly' || rule.data.type === 'monthlyWeekday') {
      throw new TransportError('permanent', '23514', 400);
    }
    const clash = Object.values(tables.recurring_items ?? {}).some(
      (other) => other.id !== row.id && other.article_id === row.article_id,
    );
    if (clash) throw new TransportError('permanent', '23505', 409);
  }
  // saved_prompts_title_valid, saved_prompts_prompt_valid (spec 0101).
  if (table === 'saved_prompts' && !savedPromptValid(row)) {
    throw new TransportError('permanent', '23514', 400);
  }
  // chores_as_needed_never_due (spec 0011, AC-043).
  if (table === 'chores' && isAsNeeded(row) && row.next_due_on != null) {
    throw new TransportError('permanent', '23514', 400);
  }
  // chores_remind_needs_time: only a chore with a time can be silent (spec 0027, AC-038).
  if (table === 'chores' && row.remind_at_due_time === false && row.due_time == null) {
    throw new TransportError('permanent', '23514', 400);
  }
  // areas_household_id_name_idx (spec 0007, AC-052).
  if (table === 'areas') {
    const name = String(row.name).toLowerCase();
    const clash = Object.values(tables.areas ?? {}).some(
      (other) => other.id !== row.id && String(other.name).toLowerCase() === name,
    );
    if (clash) throw conflict('23505');
  }
  // shopping_items_household_id_article_id_key: one item per article and household (spec 0025).
  if (table === 'shopping_items') {
    const clash = Object.values(tables.shopping_items ?? {}).some(
      (other) => other.id !== row.id && other.article_id === row.article_id,
    );
    if (clash) throw new TransportError('permanent', '23505', 409);
  }
}

export function createFakeServer(): FakeServer {
  let lastMicros = 0;
  const profiles = new Map<string, SmallRow>();
  const households = new Map<string, SmallRow>();
  let members: SmallRow[] = [];
  let invitations: SmallRow[] = [];
  const data = new Map<string, TableRows>();
  /** public.deleted_records; `replacedBy` is replaced_by, set by merge_articles (spec 0007, E5). */
  let deletedRecords: (Tombstone & { householdId: string; replacedBy?: string })[] = [];
  const subscribers = new Map<string, Set<() => void>>();
  const failures: FailureRule[] = [];
  const calls: { userId: string; fn: string }[] = [];
  const mapsLinks = new Map<string, ResolveMapsLinkReply>();
  const imageAddresses = new Map<string, Blob>();
  const media = new Map<string, Blob>();
  const videos = new Map<string, Blob>();
  const documents = new Map<string, Blob>();
  const videoAddresses = new Map<
    string,
    { video: Blob | 'video_unavailable' | 'video_too_large'; coverUrl?: string }
  >();
  let ai: FakeAi = {};
  /** private.deletions: one snapshot per household, kind and target, kept for RESTORABLE_MS. */
  const deletions = new Map<string, Deletion>();
  const deletionKey = (deletion: Pick<Deletion, 'householdId' | 'kind' | 'targetId'>) =>
    `${deletion.householdId}:${deletion.kind}:${deletion.targetId}`;
  /** Keeps a new snapshot; older ones of the household past the restore window go. */
  function keepDeletion(deletion: Deletion): void {
    for (const [key, kept] of deletions) {
      if (
        kept.householdId === deletion.householdId &&
        kept.deletedAt <= Date.now() - RESTORABLE_MS
      ) {
        deletions.delete(key);
      }
    }
    deletions.set(deletionKey(deletion), deletion);
  }
  /** The snapshot the person may restore: hers, while a member, within the window. */
  function restorableDeletion<K extends Deletion['kind']>(
    kind: K,
    userId: string,
    targetId: string,
  ): Extract<Deletion, { kind: K }> | undefined {
    const found = [...deletions.values()].find(
      (candidate) =>
        candidate.kind === kind &&
        candidate.targetId === targetId &&
        candidate.deletedBy === userId &&
        isMember(userId, candidate.householdId) &&
        candidate.deletedAt > Date.now() - RESTORABLE_MS,
    );
    return found as Extract<Deletion, { kind: K }> | undefined;
  }
  const aiUnavailable = () => new TransportError('transient', 'ai_unavailable', 503);
  /** Server clock with microseconds, strictly increasing like `now()` in separate transactions. */
  function now(): string {
    lastMicros = Math.max(lastMicros + 1, Date.now() * 1000);
    const ms = Math.floor(lastMicros / 1000);
    const micros = String(lastMicros % 1000).padStart(3, '0');
    return new Date(ms).toISOString().replace('Z', `${micros}Z`);
  }

  const isMember = (userId: string, householdId: string) =>
    members.some((member) => member.household_id === householdId && member.profile_id === userId);
  /** private.household_owner (spec 0042, REQ-005): earliest join, ties by the smaller id. */
  const ownerOf = (householdId: string) =>
    householdOwnerId(
      members
        .filter((member) => member.household_id === householdId)
        .map((m) => ({ profileId: String(m.profile_id), joinedAt: String(m.created_at) })),
    );
  const memberIdsOf = (householdId: string) =>
    members
      .filter((member) => member.household_id === householdId)
      .map((m) => String(m.profile_id));
  const householdsOf = (userId: string) =>
    members.filter((member) => member.profile_id === userId).map((m) => String(m.household_id));

  /**
   * private.acknowledge_notices (spec 0051, Decisions 7 and 8): unites the keys with the own row,
   * drops what belongs to a day more than 14 days ago, keeps the newest 400. `invalid_notice`,
   * `not_found` for a household that is not hers.
   */
  function acknowledgeNotices(userId: string, householdId: string, keys: readonly string[]): void {
    if (keys.length > MAX_ACKNOWLEDGE_AT_ONCE || keys.some((key) => !isNoticeKey(key))) {
      throw reject('invalid_notice');
    }
    if (!isMember(userId, householdId)) throw new TransportError('permanent', 'not_found', 404);
    const own = Object.values(data.get(householdId)?.notification_settings ?? {}).find(
      (row) => row.member_id === userId,
    );
    if (!own) throw new TransportError('permanent', 'not_found', 404);
    const timeZone = String(households.get(householdId)?.timezone ?? 'Europe/Berlin');
    const today = householdClock(new Date(), timeZone).date;
    // No day further ahead than a reminder can lie (366 days, spec 0017).
    const latest = addDays(today, 367);
    if (keys.some((key) => (noticeDay(key) ?? '') > latest)) throw reject('invalid_notice');
    const current = Array.isArray(own.acknowledged_notices)
      ? own.acknowledged_notices.map(String)
      : [];
    transaction(householdId, (tables) => [
      withRow(tables, 'notification_settings', {
        ...own,
        acknowledged_notices: acknowledgedAfter(current, keys, today),
      }),
      undefined,
    ]);
  }

  /** The view of a person (spec 0067): the same in each of her rows, "normal" without one. */
  function appViewOf(profileId: string): string {
    for (const tables of data.values()) {
      const own = Object.values(tables.notification_settings ?? {}).find(
        (row) => row.member_id === profileId,
      );
      if (typeof own?.app_view === 'string' && own.app_view !== 'normal') return own.app_view;
    }
    return 'normal';
  }

  /** private.set_app_view (spec 0067, REQ-001; spec 0069, AC-036): every own row; `invalid_view`. */
  function setAppView(userId: string, view: string): void {
    if (!APP_VIEWS.some((known) => known === view)) throw reject('invalid_view');
    for (const [householdId, tables] of data) {
      const own = Object.values(tables.notification_settings ?? {}).find(
        (row) => row.member_id === userId,
      );
      if (!own) continue;
      transaction(householdId, (current) => [
        withRow(current, 'notification_settings', { ...own, app_view: view }),
        undefined,
      ]);
    }
  }

  /**
   * household_members_create_notification_settings (spec 0013, Decision 3): a new member gets her
   * row, nothing acknowledged yet (spec 0051), with her view (spec 0067); an existing one is kept.
   */
  function createNotificationSettings(householdId: string, profileId: string): void {
    const exists = Object.values(data.get(householdId)?.notification_settings ?? {}).some(
      (row) => row.member_id === profileId,
    );
    if (exists) return;
    const appView = appViewOf(profileId);
    transaction(householdId, (tables) => [
      withRow(tables, 'notification_settings', {
        id: crypto.randomUUID(),
        member_id: profileId,
        acknowledged_notices: [],
        app_view: appView,
      }),
      undefined,
    ]);
  }

  /** households_seed_sport_catalog (spec 0130, REQ-002): Sportarten, Geräte and Übungen. */
  function seedSportCatalog(householdId: string): void {
    const catalog = starterSportCatalogRows();
    const equipmentIds = new Map(
      catalog.equipment.map((device) => [device.name_key, crypto.randomUUID()]),
    );
    transaction(householdId, (tables) => {
      let next = withRows(
        tables,
        'sport_types',
        catalog.sport_types.map((sport) => ({ id: crypto.randomUUID(), ...sport })),
      );
      next = withRows(
        next,
        'equipment',
        catalog.equipment.map((device) => ({
          id: equipmentIds.get(device.name_key) ?? crypto.randomUUID(),
          aliases: [],
          ...device,
        })),
      );
      next = withRows(
        next,
        'exercises',
        catalog.exercises.map(({ equipment_key, ...exercise }) => ({
          id: crypto.randomUUID(),
          ...exercise,
          equipment_id: equipment_key ? (equipmentIds.get(equipment_key) ?? null) : null,
        })),
      );
      return [next, undefined];
    });
  }

  /** `not_authenticated` without a signed-in user. */
  function requireUser(userId: string): void {
    if (!userId || !profiles.has(userId)) {
      throw new TransportError('permanent', 'not_authenticated', 401);
    }
  }

  /** What the foreign keys do when a membership ends ("Haushalt verlassen"). */
  function endMembership(householdId: string, profileId: string): void {
    members = members.filter(
      (m) => !(m.household_id === householdId && m.profile_id === profileId),
    );
    // on delete set null (member_id / packed_by) of the packing tables (spec 0012); the
    // notification settings go with the member (on delete cascade, spec 0013).
    transaction(householdId, (tables) => {
      let next = withoutRows(
        tables,
        'notification_settings',
        Object.values(tables.notification_settings ?? {})
          .filter((row) => row.member_id === profileId)
          .map((row) => row.id),
      );
      // Spec 0022, AC-044: she leaves her trips; a trip without anybody goes with its list.
      next = withoutRows(
        next,
        'trip_members',
        Object.values(next.trip_members ?? {})
          .filter((row) => row.member_id === profileId)
          .map((row) => row.id),
      );
      const withPeople = new Set(
        Object.values(next.trip_members ?? {}).map((row) => String(row.trip_id)),
      );
      next = withoutRows(
        next,
        'trips',
        Object.keys(next.trips ?? {}).filter((tripId) => !withPeople.has(tripId)),
      );
      for (const reference of PACKING_MEMBER_COLUMNS) {
        for (const row of Object.values(next[reference.table] ?? {})) {
          if (row[reference.column] !== profileId) continue;
          next = withRow(next, reference.table, { ...row, [reference.column]: null });
        }
      }
      // Spec 0111, Entscheidung 5: her trainings stay, without the person; spec 0133,
      // Entscheidung 3: her Körperprofil and Gewichtseinträge too.
      // Spec 0138, Entscheidung 16: her goals too.
      for (const table of ['workouts', 'body_profiles', 'weight_entries', 'sport_goals']) {
        for (const row of Object.values(next[table] ?? {})) {
          if (row.member_id === profileId) {
            next = withRow(next, table, { ...row, member_id: null });
          }
        }
      }
      // Spec 0142: her templates stay the household's, without a creator.
      for (const table of ['workout_templates', 'circuit_templates']) {
        for (const row of Object.values(next[table] ?? {})) {
          if (row.created_by === profileId) {
            next = withRow(next, table, { ...row, created_by: null });
          }
        }
      }
      return [next, undefined];
    });
  }

  function notify(householdId: string): void {
    for (const listener of subscribers.get(householdId) ?? []) queueMicrotask(listener);
  }

  /**
   * Stores the outcome of a transaction: new or changed rows get their timestamps, removed rows a
   * tombstone. Rows are compared by identity, as every change creates a new row object.
   */
  /** The caller of the running RPC: the trigger of spec 0191 stamps plan entries with her. */
  let actor: string | undefined;

  function commit(householdId: string, before: TableRows, after: TableRows): void {
    const time = now();
    const editor = actor !== undefined && isMember(actor, householdId) ? actor : undefined;
    const next: TableRows = {};
    for (const table of new Set([...Object.keys(before), ...Object.keys(after)])) {
      const old = before[table] ?? {};
      const rows: Record<string, Row> = {};
      for (const [id, row] of Object.entries(after[table] ?? {})) {
        if (old[id] === row) rows[id] = row;
        else
          rows[id] = {
            ...row,
            household_id: householdId,
            created_at: old[id]?.created_at ?? row.created_at ?? time,
            updated_at: time,
            ...(table === 'meal_plan_entries' && editor ? { updated_by: editor } : {}),
          };
      }
      for (const id of Object.keys(old)) {
        if (id in rows) continue;
        // Spec 0230: only a training says who deleted it.
        const by = table === 'workouts' && editor ? { deletedBy: editor } : {};
        deletedRecords.push({ householdId, table, id, deletedAt: time, ...by });
      }
      next[table] = rows;
    }
    data.set(householdId, next);
    notify(householdId);
  }

  /** Runs a write on a copy of the household's tables; nothing is stored when it throws. */
  function transaction<T>(householdId: string, write: (tables: TableRows) => [TableRows, T]): T {
    const before = data.get(householdId) ?? {};
    const [after, result] = write(before);
    commit(householdId, before, after);
    return result;
  }

  /**
   * One database transaction around several writes (spec 0098, REQ-002): when a later one throws,
   * the tables are as before the first.
   */
  function snapshotOnFailure<T>(body: () => T): T {
    const tables = new Map(data);
    const tombstones = deletedRecords;
    try {
      return body();
    } catch (error) {
      data.clear();
      for (const [householdId, rows] of tables) data.set(householdId, rows);
      deletedRecords = tombstones;
      throw error;
    }
  }

  function failure(fn: RpcName): FailureRule | undefined {
    const index = failures.findIndex((rule) => rule.fn === fn);
    return index < 0 ? undefined : failures.splice(index, 1)[0];
  }

  async function run<T>(userId: string, fn: RpcName, body: () => T): Promise<T> {
    calls.push({ userId, fn });
    await Promise.resolve();
    const rule = failure(fn);
    if (rule && !rule.afterApply) throw rule.error;
    actor = userId;
    let result: T;
    try {
      result = body();
    } finally {
      actor = undefined;
    }
    if (rule) throw rule.error;
    return result;
  }

  function withRow(tables: TableRows, table: string, row: Row): TableRows {
    return { ...tables, [table]: { ...tables[table], [row.id]: row } };
  }

  /** Several rows into one table with a single copy of it; a later row with the same id wins. */
  function withRows(tables: TableRows, table: string, rows: Iterable<Row>): TableRows {
    const list = [...rows];
    if (list.length === 0) return tables;
    const copy = { ...tables[table] };
    for (const row of list) copy[row.id] = row;
    return { ...tables, [table]: copy };
  }

  /** areas_leave_stores: the id leaves the walking order and the hidden areas of every store. */
  function withoutAreaInStores(tables: TableRows, areaId: string): TableRows {
    let next = tables;
    for (const store of Object.values(tables.stores ?? {})) {
      const order = Array.isArray(store.area_order) ? store.area_order.map(String) : [];
      const hidden = Array.isArray(store.hidden_area_ids) ? store.hidden_area_ids.map(String) : [];
      if (!order.includes(areaId) && !hidden.includes(areaId)) continue;
      next = withRow(next, 'stores', {
        ...store,
        area_order: order.filter((id) => id !== areaId),
        hidden_area_ids: hidden.filter((id) => id !== areaId),
      });
    }
    return next;
  }

  /** Reopens a checked item for a new need: its bought contributions and check state go. */
  function reopened(tables: TableRows, item: Row): TableRows {
    const bought = Object.values(tables.shopping_contributions ?? {})
      .filter((row) => row.item_id === item.id)
      .map((row) => row.id);
    return withRow(withoutRows(tables, 'shopping_contributions', bought), 'shopping_items', {
      ...item,
      checked: false,
      checked_at: null,
      checked_by: null,
      not_available: false,
      checked_on_list: false,
      check_seq: Number(item.check_seq ?? 0) + 1,
    });
  }

  /** The earlier of an entry's timestamp and now (restore_cleared_items keeps created_at). */
  function notLater(value: unknown): string {
    const time = now();
    return typeof value === 'string' && value !== '' && compareTimestamps(value, time) < 0
      ? value
      : time;
  }

  /**
   * Deletes rows like the database; `enforce` false = an administrator ignoring restrict. Each
   * table is copied once per call, not once per row (spec 0031, AC-058).
   */
  function withoutRows(
    tables: TableRows,
    table: string,
    ids: Iterable<string>,
    enforce = true,
  ): TableRows {
    const gone = new Set([...ids].filter((id) => tables[table]?.[id]));
    if (gone.size === 0) return tables;
    const kept = { ...tables[table] };
    for (const id of gone) delete kept[id];
    let next: TableRows = { ...tables, [table]: kept };
    if (table === 'areas') for (const id of gone) next = withoutAreaInStores(next, id);
    const isGone = (value: unknown) => typeof value === 'string' && gone.has(value);
    for (const reference of REFERENCES.filter((candidate) => candidate.target === table)) {
      if (reference.onDelete === 'cascade') continue;
      const cleared: Row[] = [];
      for (const row of Object.values(next[reference.table] ?? {})) {
        if (!isGone(row[reference.column])) continue;
        if (reference.onDelete === 'restrict') {
          if (enforce) throw foreignKey(constraintOf(reference));
          continue;
        }
        const nulled = { ...row, [reference.column]: null };
        if (enforce && reference.table === 'meal_plan_entries') checkPlanEntry(nulled);
        cleared.push(nulled);
      }
      next = withRows(next, reference.table, cleared);
    }
    for (const cascade of CASCADES[table] ?? []) {
      const dependent = Object.values(next[cascade.table] ?? {})
        .filter((row) => isGone(row[cascade.column]))
        .map((row) => row.id);
      next = withoutRows(next, cascade.table, dependent, enforce);
    }
    return next;
  }

  /** The household holding a row the user can see (RLS), or undefined. */
  function locate(userId: string, table: string, id: string): string | undefined {
    return householdsOf(userId).find((householdId) => data.get(householdId)?.[table]?.[id]);
  }

  /**
   * private.resolve_store_item: the item itself, else the item that replaced it after a merge
   * (at most 5 references, only inside the tombstone's household, which must be the caller's).
   */
  function resolveStoreItem(
    userId: string,
    itemId: string,
  ): { householdId: string; itemId: string; replaced: boolean } | undefined {
    const direct = locate(userId, 'shopping_items', itemId);
    if (direct) return { householdId: direct, itemId, replaced: false };
    const mine = new Set(householdsOf(userId));
    let id = itemId;
    for (let step = 0; step < 5; step++) {
      const tombstone = [...deletedRecords]
        .reverse()
        .find(
          (deletion) =>
            deletion.table === 'shopping_items' &&
            deletion.id === id &&
            deletion.replacedBy !== undefined &&
            mine.has(deletion.householdId),
        );
      if (!tombstone?.replacedBy) return undefined;
      id = tombstone.replacedBy;
      if (data.get(tombstone.householdId)?.shopping_items?.[id]) {
        return { householdId: tombstone.householdId, itemId: id, replaced: true };
      }
    }
    return undefined;
  }

  /** The list actions take the household id: a foreign one is refused, never answered empty. */
  function memberOf(userId: string, householdId: string): string {
    if (!isMember(userId, householdId)) throw new TransportError('permanent', 'not_member', 403);
    return householdId;
  }

  /** The packing tables point to members with composite foreign keys (spec 0012). */
  function checkPackingMembers(
    householdId: string,
    table: string,
    row: Record<string, unknown>,
  ): void {
    const memberIds = new Set(memberIdsOf(householdId));
    if (table === 'trip_members' && 'member_id' in row && !memberIds.has(String(row.member_id))) {
      throw foreignKey('trip_members_member_fkey');
    }
    for (const reference of PACKING_MEMBER_COLUMNS) {
      const value = row[reference.column];
      if (reference.table === table && value != null && !memberIds.has(String(value))) {
        throw foreignKey(reference.constraint);
      }
    }
  }

  /** private.restore_packing_items (spec 0012, AC-034, AC-035): Packstücke with their state. */
  function restorePackingItems(
    tables: TableRows,
    householdId: string,
    items: unknown,
  ): [TableRows, { restored: number }] {
    if (!Array.isArray(items) || items.length === 0) throw reject('invalid_change');
    if (items.length > 200) throw reject('too_many_changes');
    let next = tables;
    for (const element of items as unknown[]) {
      if (!isPlainObject(element) || Object.keys(element).some((key) => !RESTORE_KEYS.has(key))) {
        throw reject('invalid_change');
      }
      if (!isText(element.id) || !isText(element.list_bag_id) || !isText(element.name)) {
        throw reject('invalid_change');
      }
      if (next.packing_items?.[element.id]) throw conflict('23505');
      const packed = element.packed === true;
      const time = now();
      const at = isText(element.packed_at) ? element.packed_at : time;
      const row: Row = {
        id: element.id,
        list_bag_id: element.list_bag_id,
        name: element.name,
        quantity: element.quantity ?? null,
        per_day_quantity: element.per_day_quantity ?? null,
        sort: element.sort ?? 0,
        packed,
        packed_at: packed ? (compareTimestamps(at, time) > 0 ? time : at) : null,
        packed_by: packed ? (element.packed_by ?? null) : null,
        pack_seq: Math.min(Math.max(Number(element.pack_seq ?? 0), 0), 999_000),
        bag_item_id: element.bag_item_id ?? null,
        from_bag: element.from_bag === true,
        item_group: element.item_group ?? null,
      };
      row.quantity = perDayQuantity(next, row);
      next = withRow(next, 'packing_items', row);
      checkReferences(next, 'packing_items', row);
      checkPackingRow('packing_items', row, next);
      checkPackingMembers(householdId, 'packing_items', row);
    }
    return [next, { restored: items.length }];
  }

  /**
   * private.adopt_bag_changes (spec 0022, AC-036 to AC-038): appends, updates and deletes
   * Packstücke of one bag of the packing list; packed or missing ones are skipped.
   */
  function adoptBagChanges(
    tables: TableRows,
    householdId: string,
    change: unknown,
  ): [TableRows, { inserted: number; updated: number; deleted: number }] {
    if (!isPlainObject(change) || !isText(change.list_bag_id)) throw reject('invalid_change');
    const listBagId = change.list_bag_id;
    if (!tables.packing_list_bags?.[listBagId]) throw reject('invalid_change');
    const list = (value: unknown): unknown[] => {
      if (value === undefined) return [];
      if (!Array.isArray(value)) throw reject('invalid_change');
      return value as unknown[];
    };
    const inserts = list(change.insert);
    const updates = list(change.update);
    const deletes = list(change.delete);
    if (inserts.length + updates.length + deletes.length > 200) throw reject('too_many_changes');
    let next = tables;
    let inserted = 0;
    let updated = 0;
    for (const element of inserts) {
      if (!isPlainObject(element) || !isText(element.id) || !isText(element.name)) {
        throw reject('invalid_change');
      }
      if (next.packing_items?.[element.id]) throw conflict('23505');
      const time = now();
      const row: Row = {
        ...OPEN_PACKING_ITEM,
        id: element.id,
        list_bag_id: listBagId,
        name: element.name,
        quantity: element.quantity ?? null,
        per_day_quantity: element.per_day_quantity ?? null,
        sort: element.sort ?? 0,
        bag_item_id: element.bag_item_id ?? null,
        from_bag: element.from_bag !== false,
        item_group: element.item_group ?? null,
        created_at: time,
        updated_at: time,
      };
      row.quantity = perDayQuantity(next, row);
      next = withRow(next, 'packing_items', row);
      checkReferences(next, 'packing_items', row);
      checkPackingRow('packing_items', row, next);
      inserted += 1;
    }
    for (const element of updates) {
      if (!isPlainObject(element) || !isText(element.id) || !isText(element.name)) {
        throw reject('invalid_change');
      }
      if (
        Object.keys(element).some(
          (key) => !['id', 'name', 'quantity', 'per_day_quantity', 'item_group'].includes(key),
        )
      ) {
        throw reject('invalid_change');
      }
      const row = next.packing_items?.[element.id];
      if (!row || row.list_bag_id !== listBagId || row.packed === true) continue;
      const patched: Row = {
        ...row,
        name: element.name,
        quantity: element.quantity ?? null,
        per_day_quantity: element.per_day_quantity ?? null,
        // Spec 0163, AC-020: only when sent; an older app sends none.
        item_group: 'item_group' in element ? (element.item_group ?? null) : row.item_group,
        updated_at: now(),
      };
      patched.quantity = perDayQuantity(next, patched);
      checkPackingRow('packing_items', patched, next);
      next = withRow(next, 'packing_items', patched);
      updated += 1;
    }
    const gone = deletes.filter((id): id is string => {
      const row = isText(id) ? next.packing_items?.[id] : undefined;
      return row !== undefined && row.list_bag_id === listBagId && row.packed !== true;
    });
    next = withoutRows(next, 'packing_items', gone);
    void householdId;
    return [next, { inserted, updated, deleted: gone.length }];
  }

  /** private.set_packing_items_packed (ADR-0013): the rule table per Packstück, one transaction. */
  function setPackingItemsPacked(
    userId: string,
    householdId: string,
    changes: readonly PackChange[],
  ): PackResult {
    memberOf(userId, householdId);
    const list = changes as unknown;
    if (!Array.isArray(list) || list.length === 0) throw reject('invalid_change');
    if (list.length > 200) throw reject('too_many_changes');
    // The database also wants a lower-case UUID; the test data use readable ids.
    for (const candidate of list as unknown[]) {
      if (!isPlainObject(candidate)) throw reject('invalid_change');
      const { item_id: itemId, packed, seen_pack_seq: seen } = candidate;
      if (
        Object.keys(candidate).sort().join(',') !== PACK_CHANGE_KEYS ||
        !isText(itemId) ||
        typeof packed !== 'boolean' ||
        typeof seen !== 'number' ||
        !Number.isInteger(seen) ||
        seen < 0 ||
        seen > 1_000_000
      ) {
        throw reject('invalid_change');
      }
    }
    const byId = new Map(changes.map((change) => [change.item_id.toLowerCase(), change]));
    if (byId.size !== changes.length) throw reject('invalid_change');
    return transaction(householdId, (tables) => {
      let next = tables;
      const answer: PackResult = [];
      const found = Object.values(tables.packing_items ?? {})
        .filter((item) => byId.has(item.id.toLowerCase()))
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      for (const item of found) {
        const change = byId.get(item.id.toLowerCase());
        if (!change) continue;
        let row = item;
        const seq = Number(item.pack_seq ?? 0);
        if (change.packed && item.packed !== true) {
          row = { ...item, packed: true, packed_at: now(), packed_by: userId, pack_seq: seq + 1 };
        } else if (!change.packed && item.packed === true && seq === change.seen_pack_seq) {
          row = { ...item, packed: false, packed_at: null, packed_by: null, pack_seq: seq + 1 };
        }
        if (row !== item) next = withRow(next, 'packing_items', row);
        answer.push({
          item_id: row.id,
          packed: row.packed === true,
          pack_seq: Number(row.pack_seq ?? 0),
        });
      }
      return [next, answer];
    });
  }

  /**
   * public.save_workout (spec 0111, ADR-0024, 3): the rule table of the migration. The document is
   * checked with WorkoutSchema (the database checks the same limits), the sport key against the
   * list, the date at most tomorrow; edited_at is capped to now().
   */
  function saveWorkout(
    userId: string,
    householdId: string,
    workout: Workout,
    restore: boolean,
    baseEditedAt?: string | null,
  ): WorkoutSaveResult {
    memberOf(userId, householdId);
    // Spec 0140: a plan up to the UTC day + 366, else at most tomorrow.
    const latest = addDays(
      new Date(Date.now()).toISOString().slice(0, 10),
      workout.status === 'planned' ? 366 : 1,
    );
    if (
      !WorkoutSchema.safeParse(workout).success ||
      workout.householdId !== householdId ||
      !isSportKey(workout.sportKey) ||
      workout.date > latest
    ) {
      throw reject('invalid_workout');
    }
    const time = now();
    const editedAt = compareTimestamps(workout.editedAt, time) < 0 ? workout.editedAt : time;
    const isPerson = (memberId: string | null) =>
      memberId !== null && memberIdsOf(householdId).includes(memberId);
    const row: Row = {
      id: workout.id,
      member_id: workout.memberId,
      sport_key: workout.sportKey,
      name: workout.name,
      date: workout.date,
      status: workout.status,
      duration_s: workout.durationS,
      note: workout.note,
      capture: workout.capture,
      exercises: workout.exercises,
      edited_at: editedAt,
      // Spec 0132, AC-052: the caller, whatever the document says.
      updated_by: userId,
      // Spec 0139, AC-004: without the key the stored Strecke stays.
      ...(workout.track !== undefined ? { track: workout.track } : {}),
      // Spec 0144, AC-004: without the key the stored Routen stay; null empties them.
      ...(workout.routes !== undefined ? { routes: workout.routes ?? [] } : {}),
    };
    return transaction(householdId, (tables) => {
      // Spec 0136, AC-006, AC-007: a link to what is gone or not this household's becomes none.
      const entryKnown =
        workout.planEntryId !== null && tables.meal_plan_entries?.[workout.planEntryId];
      const seriesKnown = workout.seriesId !== null && tables.activity_series?.[workout.seriesId];
      row.plan_entry_id = entryKnown ? workout.planEntryId : null;
      row.series_id = seriesKnown ? workout.seriesId : null;
      row.occurrence_date = seriesKnown ? workout.occurrenceDate : null;
      const stored = tables.workouts?.[workout.id];
      // Spec 0143: null keeps the stored group and origin (Entscheidung 2); an origin that is no
      // training of this household is none (Entscheidung 3).
      const origin =
        workout.copiedFromId && tables.workouts?.[workout.copiedFromId]
          ? workout.copiedFromId
          : null;
      row.group_id = workout.groupId ?? stored?.group_id ?? null;
      row.copied_from_id = origin ?? stored?.copied_from_id ?? null;
      if (stored) {
        if (stored.member_id == null) {
          throw new TransportError('permanent', 'workout_member_left', 400);
        }
        if (!isPerson(workout.memberId)) {
          throw new TransportError('permanent', 'invalid_member', 409);
        }
        const storedAt = String(stored.edited_at);
        if (baseEditedAt !== undefined) {
          // Spec 0223: only the state the device built on is replaced, whatever the clocks say.
          if (baseEditedAt === null || compareTimestamps(storedAt, baseEditedAt) !== 0) {
            return [tables, 'stale'];
          }
          row.edited_at = laterEditedAt(editedAt, storedAt);
        } else if (compareTimestamps(storedAt, editedAt) >= 0) return [tables, 'stale'];
        return [withRow(tables, 'workouts', onTerminDay(tables, { ...stored, ...row })), 'saved'];
      }
      const tombstone = deletedRecords.some(
        (deletion) =>
          deletion.householdId === householdId &&
          deletion.table === 'workouts' &&
          deletion.id === workout.id,
      );
      if (tombstone && !restore) return [tables, 'deleted'];
      if (!isPerson(workout.memberId)) {
        throw new TransportError('permanent', 'invalid_member', 409);
      }
      const taken = [...data.entries()].some(
        ([other, rows]) => other !== householdId && rows.workouts?.[workout.id],
      );
      if (taken) throw new TransportError('permanent', 'workout_id_taken', 409);
      const created = onTerminDay(tables, { track: null, routes: [], ...row });
      return [withRow(tables, 'workouts', created), 'saved'];
    });
  }

  // ---------- trainings at their Termin (spec 0229) ----------

  const keptTrainings = new Map<string, { by: string; at: number; rows: Row[] }>();

  /** A write the devices have not seen: later by the least there is (Entscheidung 2). */
  const touched = (row: Row, changes: Partial<Row>): Row => ({
    ...row,
    ...changes,
    edited_at: laterEditedAt(String(row.edited_at), String(row.edited_at)),
  });

  /** Whether the series (still) reaches the day; the rule itself is not checked (AC-036). */
  const inSeries = (tables: TableRows, seriesId: unknown, on: unknown): boolean => {
    const series = typeof seriesId === 'string' && tables.activity_series?.[seriesId];
    return (
      !!series &&
      typeof on === 'string' &&
      on >= String(series.starts_on) &&
      (typeof series.ends_on !== 'string' || on <= series.ends_on)
    );
  };

  /** private.guard_workout: a planned training stands on the day of its Termin (AC-007). */
  function onTerminDay(tables: TableRows, row: Row): Row {
    if (row.status !== 'planned') return row;
    const moved = Object.values(tables.activity_series_exceptions ?? {}).find(
      (exception) =>
        exception.series_id === row.series_id && exception.on_date === row.occurrence_date,
    );
    const day =
      typeof row.plan_entry_id === 'string'
        ? tables.meal_plan_entries?.[row.plan_entry_id]?.date
        : moved
          ? moved.moved_to
          : inSeries(tables, row.series_id, row.occurrence_date)
            ? row.occurrence_date
            : null;
    return typeof day === 'string' && day !== row.date ? touched(row, { date: day }) : row;
  }

  /** The triggers of meal_plan_entries and activity_series_exceptions that move the plans along. */
  function movePlans(tables: TableRows, at: (row: Row) => boolean): TableRows {
    let next = tables;
    for (const row of Object.values(tables.workouts ?? {})) {
      const moved = at(row) ? onTerminDay(tables, row) : row;
      if (moved !== row) next = withRow(next, 'workouts', moved);
    }
    return next;
  }
  const atEntry = (entryId: string) => (row: Row) => row.plan_entry_id === entryId;
  const atOccurrence = (exception: Row | undefined) => (row: Row) =>
    exception !== undefined &&
    row.series_id === exception.series_id &&
    row.occurrence_date === exception.on_date;

  /** meal_plan_entries_keep_trainings, …_restore_trainings (REQ-003). */
  function keepTrainings(userId: string, householdId: string, tables: TableRows, id: string): void {
    const rows = Object.values(tables.workouts ?? {}).filter(atEntry(id));
    if (rows.length === 0) keptTrainings.delete(`${householdId}:${id}`);
    else keptTrainings.set(`${householdId}:${id}`, { by: userId, at: Date.now(), rows });
  }

  function restoreTrainings(
    userId: string,
    householdId: string,
    before: TableRows,
    entryId: string,
  ): TableRows {
    const key = `${householdId}:${entryId}`;
    const kept = keptTrainings.get(key);
    if (!kept || kept.by !== userId || kept.at <= Date.now() - RESTORABLE_MS) return before;
    keptTrainings.delete(key);
    let tables = before;
    for (const { id, date } of kept.rows) {
      const row = tables.workouts?.[id];
      if (!row || row.date !== date || row.plan_entry_id != null || row.series_id != null) continue;
      const linked = onTerminDay(tables, touched(row, { plan_entry_id: entryId }));
      tables = withRow(tables, 'workouts', linked);
    }
    return tables;
  }

  /** Newest first by created_at, then id (the database's `order by created_at desc, id desc`). */
  const newestFirst = (a: Row, b: Row) =>
    compareTimestamps(String(b.created_at), String(a.created_at)) ||
    (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);

  /** adjust_item_count: one tap on + or − (spec 0006, REQ-003). */
  function adjustCount(tables: TableRows, itemId: string, delta: number): [TableRows, unknown] {
    const item = tables.shopping_items?.[itemId];
    if (!item) return [tables, null];
    const own = Object.values(tables.shopping_contributions ?? {}).filter(
      (row) => row.item_id === itemId,
    );
    const total = own.reduce(
      (sum, row) => sum + (typeof row.count === 'number' ? row.count : 0),
      0,
    );
    if (total + delta < 0 || (delta > 0 && total + delta > 99)) throw reject('invalid_value');
    const counted = own.filter((row) => typeof row.count === 'number');

    if (delta > 0) {
      const manual = counted.filter(isManual).sort(newestFirst)[0];
      const next = manual
        ? withRow(tables, 'shopping_contributions', {
            ...manual,
            count: Number(manual.count) + delta,
          })
        : withRow(tables, 'shopping_contributions', {
            id: crypto.randomUUID(),
            item_id: itemId,
            source: { kind: 'manual' },
            count: delta,
            qty: null,
            unit: null,
            note: null,
          });
      return [next, { item_id: itemId, count: total + delta, removed: false }];
    }

    // "von Hand" first, then the most recently added contribution.
    const order = [...counted].sort(
      (a, b) => Number(isManual(b)) - Number(isManual(a)) || newestFirst(a, b),
    );
    let left = -delta;
    let next = tables;
    for (const row of order) {
      if (left === 0) break;
      const count = Number(row.count);
      if (count <= left) {
        left -= count;
        next =
          row.qty == null
            ? withoutRows(next, 'shopping_contributions', [row.id])
            : withRow(next, 'shopping_contributions', { ...row, count: null });
      } else {
        next = withRow(next, 'shopping_contributions', { ...row, count: count - left });
        left = 0;
      }
    }
    const remains = Object.values(next.shopping_contributions ?? {}).some(
      (row) => row.item_id === itemId,
    );
    if (remains) return [next, { item_id: itemId, count: total + delta, removed: false }];
    const before = [...own].sort((a, b) => newestFirst(b, a));
    return [
      withoutRows(next, 'shopping_items', [itemId]),
      { item_id: itemId, count: 0, removed: true, item, contributions: before },
    ];
  }

  // ---------- apply_changes ----------

  function checkReferences(
    tables: TableRows,
    table: string,
    written: Row | Record<string, unknown>,
  ) {
    for (const reference of REFERENCES.filter((candidate) => candidate.table === table)) {
      const value = written[reference.column];
      if (value == null) continue;
      if (!tables[reference.target]?.[String(value)]) throw foreignKey(constraintOf(reference));
    }
  }

  function checkColumns(table: string, columns: string[], insert: boolean): void {
    if (!Object.hasOwn(WRITABLE_COLUMNS, table)) throw reject('invalid_change');
    if (insert && NO_INSERT_TABLES.has(table)) throw reject('invalid_change');
    const allowed = new Set<string>(
      (!insert && PATCH_COLUMNS[table as WritableTable]) ||
        WRITABLE_COLUMNS[table as WritableTable],
    );
    if (insert) {
      allowed.add('id');
      allowed.add('household_id');
    }
    if (columns.some((column) => !allowed.has(column))) throw reject('invalid_change');
  }

  /**
   * The trigger recurring_contribution_marks_day (spec 0060, Decision 7): a contribution
   * "regelmäßig" marks its day on its Dauerposten of the same household. The fake skips the bound
   * of the day (yesterday to eight days ahead); pgTAP covers it.
   */
  function markRecurringDay(tables: TableRows, source: unknown): TableRows {
    if (typeof source !== 'object' || source === null) return tables;
    const { kind, recurringItemId, on } = source as Record<string, unknown>;
    if (kind !== 'recurring' || typeof recurringItemId !== 'string' || typeof on !== 'string') {
      return tables;
    }
    const recurring = tables.recurring_items?.[recurringItemId];
    if (!recurring) return tables;
    const last = recurring.last_added_on;
    if (typeof last === 'string' && last >= on) return tables;
    return withRow(tables, 'recurring_items', { ...recurring, last_added_on: on });
  }

  function addContributions(
    tables: TableRows,
    householdId: string,
    entries: readonly AddEntry[],
  ): [TableRows, AddResult] {
    let next = tables;
    const results: AddResult = [];
    for (const entry of entries) {
      const fresh = entry.contributions.filter(
        (contribution) => !next.shopping_contributions?.[contribution.id],
      );
      const before = next;
      if (fresh.length > 0) {
        next = queueEffect(
          {
            kind: 'add',
            householdId,
            clientItemId: entry.client_item_id,
            clientArticleId: entry.client_article_id,
            contributions: fresh.map((contribution) => ({
              clientContributionId: contribution.id,
              articleName: entry.article_name,
              nameKey: entry.name_key,
              count: contribution.count ?? undefined,
              qty: contribution.qty ?? undefined,
              unit: contribution.unit ?? undefined,
              note: contribution.note ?? undefined,
            })),
          },
          next,
          householdId,
        );
        for (const contribution of fresh) {
          const row = next.shopping_contributions?.[contribution.id];
          if (row)
            next = withRow(next, 'shopping_contributions', { ...row, source: contribution.source });
          next = markRecurringDay(next, contribution.source);
        }
        // Reopening a checked item is a change of `checked`: count it like the server does.
        for (const [id, item] of Object.entries(next.shopping_items ?? {})) {
          const old = before.shopping_items?.[id];
          if (old?.checked === true && item.checked === false) {
            next = withRow(next, 'shopping_items', {
              ...item,
              check_seq: Number(old.check_seq ?? 0) + 1,
            });
          }
        }
        const article = next.articles?.[entry.client_article_id];
        if (article && !before.articles?.[entry.client_article_id]) {
          next = withRow(next, 'articles', {
            ...article,
            synonyms: [],
            diet: 'unknown',
            is_pantry: false,
          });
        }
      }
      const article = Object.values(next.articles ?? {}).find(
        (candidate) =>
          candidate.name_key === entry.name_key ||
          (Array.isArray(candidate.synonym_keys) &&
            candidate.synonym_keys.includes(entry.name_key)),
      );
      const firstContribution = entry.contributions[0];
      const itemId = firstContribution
        ? String(next.shopping_contributions?.[firstContribution.id]?.item_id)
        : entry.client_item_id;
      results.push({
        client_item_id: entry.client_item_id,
        item_id: itemId,
        client_article_id: entry.client_article_id,
        article_id: article?.id ?? entry.client_article_id,
      });
    }
    return [next, results];
  }

  /** Like private.replace_entry_contributions (spec 0021, REQ-007, REQ-015). */
  function replaceEntryContributions(
    tables: TableRows,
    householdId: string,
    entryIds: readonly string[],
    entries: readonly AddEntry[],
  ): [TableRows, { removed: number; added: AddResult }] {
    if (!Array.isArray(entryIds) || entryIds.length === 0 || !Array.isArray(entries)) {
      throw reject('invalid_change');
    }
    if (entryIds.length > 200) throw reject('too_many_changes');
    const items = tables.shopping_items ?? {};
    const own = Object.values(tables.shopping_contributions ?? {}).filter((row) => {
      const source = row.source as { kind?: string; entryId?: string } | null;
      const item = items[String(row.item_id)];
      return (
        source?.kind === 'recipe' &&
        entryIds.includes(String(source.entryId)) &&
        item !== undefined &&
        item.checked !== true
      );
    });
    const emptied = new Set(own.map((row) => String(row.item_id)));
    let next = withoutRows(
      tables,
      'shopping_contributions',
      own.map((row) => String(row.id)),
    );
    let added: AddResult = [];
    if (entries.length > 0) [next, added] = addContributions(next, householdId, entries);
    const left = new Set(
      Object.values(next.shopping_contributions ?? {}).map((row) => String(row.item_id)),
    );
    next = withoutRows(
      next,
      'shopping_items',
      [...emptied].filter((id) => !left.has(id) && next.shopping_items?.[id]?.checked !== true),
    );
    return [next, { removed: own.length, added }];
  }

  function removeContributionRows(tables: TableRows, ids: readonly string[]): [TableRows, number] {
    const existing = ids.filter((id) => tables.shopping_contributions?.[id]);
    const itemIds = new Set(
      existing.map((id) => String(tables.shopping_contributions?.[id]?.item_id)),
    );
    let next = withoutRows(tables, 'shopping_contributions', existing);
    const empty = [...itemIds].filter(
      (itemId) =>
        !Object.values(next.shopping_contributions ?? {}).some((row) => row.item_id === itemId),
    );
    next = withoutRows(next, 'shopping_items', empty);
    return [next, existing.length];
  }

  /**
   * private.complete_chore (spec 0011): books only while the chore still shows the seen state;
   * the title comes from the chore, the state before from the stored row. A day outside today − 31
   * … today + 1 (server date, UTC; spec 0026), a date not after the day, or a date for "bei
   * Bedarf" is invalid_change.
   */
  function completeChore(
    tables: TableRows,
    householdId: string,
    completion: unknown,
  ): [TableRows, { event_id: string }] {
    if (!validCompletion(completion)) throw reject('invalid_change');
    const today = new Date().toISOString().slice(0, 10);
    const nextDueOn = completion.next_due_on ?? null;
    if (
      completion.done_on < addDays(today, -31) ||
      completion.done_on > addDays(today, 1) ||
      (nextDueOn !== null && nextDueOn <= completion.done_on)
    ) {
      throw reject('invalid_change');
    }
    const chore = tables.chores?.[completion.chore_id];
    if (!chore) throw new TransportError('permanent', 'chore_not_found', 404);
    const { seen } = completion;
    const same = (column: string) =>
      (seen[column as keyof typeof seen] ?? null) === (chore[column] ?? null);
    // The latest booked entry as well: a second booking of a flexible chore for anyone on the
    // same day leaves the rest unchanged (AC-031).
    const latest = Object.values(tables.chore_events ?? {})
      .filter((row) => row.chore_id === chore.id)
      .sort(newestFirst)[0];
    if (
      !same('next_due_on') ||
      !same('last_done_on') ||
      !same('next_assignee_id') ||
      (seen.latest_event_id ?? null) !== (latest?.id ?? null)
    ) {
      const faster = Object.values(tables.chore_events ?? {})
        .filter(
          (row) =>
            row.chore_id === chore.id && row.kind === 'done' && row.done_on === completion.done_on,
        )
        .sort(newestFirst)[0];
      if (faster) {
        throw new TransportError('permanent', 'already_done', 400, {
          done_by: faster.done_by,
          done_at: faster.created_at,
        });
      }
      throw reject('chore_changed');
    }
    if (isAsNeeded(chore) && nextDueOn !== null) throw reject('invalid_change');
    const members = new Set(memberIdsOf(householdId));
    if (!members.has(completion.done_by)) throw foreignKey('chore_events_done_by_fkey');
    const assignee = completion.next_assignee_id ?? null;
    if (assignee !== null && !members.has(assignee)) throw foreignKey('chores_next_assignee_fkey');
    if (tables.chore_events?.[completion.event_id]) throw conflict('23505');

    const once =
      typeof chore.recurrence === 'object' &&
      chore.recurrence !== null &&
      (chore.recurrence as { type?: unknown }).type === 'once';
    let next = withRow(tables, 'chore_events', {
      id: completion.event_id,
      chore_id: chore.id,
      title: chore.title,
      kind: completion.kind,
      done_on: completion.done_on,
      done_by: completion.done_by,
      prev_next_due_on: chore.next_due_on ?? null,
      prev_last_done_on: chore.last_done_on ?? null,
      prev_next_assignee_id: chore.next_assignee_id ?? null,
      prev_recorded: true,
      prev_chore_id: completion.kind === 'done' && once ? chore.id : null,
      prev_postponed_from: chore.postponed_from ?? null,
      prev_postponed_by: chore.postponed_by ?? null,
      prev_postponed_at: chore.postponed_at ?? null,
      // clock_timestamp() of chore_events_stamp_booking: two bookings in one call keep their order.
      created_at: now(),
    });
    if (completion.kind === 'done' && once) {
      next = withoutRows(next, 'chores', [chore.id]);
    } else if (completion.kind === 'done') {
      const last = chore.last_done_on == null ? null : String(chore.last_done_on);
      next = withRow(next, 'chores', {
        ...chore,
        last_done_on: last !== null && last > completion.done_on ? last : completion.done_on,
        next_due_on: nextDueOn,
        next_assignee_id: assignee,
        ...NOT_POSTPONED,
      });
    } else {
      next = withRow(next, 'chores', { ...chore, next_due_on: nextDueOn, ...NOT_POSTPONED });
    }
    return [next, { event_id: completion.event_id }];
  }

  /**
   * private.change_chore_event_day (spec 0026, REQ-007): moves an entry to another day; the chore
   * must still show the seen state (chore_changed). For its latest booked entry with a recorded
   * state the chore's date follows as sent and the last time as the database computes it.
   */
  function changeChoreEventDay(
    tables: TableRows,
    change: unknown,
  ): [TableRows, { event_id: string; moved_chore: boolean }] {
    if (!isPlainObject(change)) throw reject('invalid_change');
    const value = change as Partial<ChoreEventDayChange> & Record<string, unknown>;
    const today = new Date().toISOString().slice(0, 10);
    const nextDueOn = value.next_due_on ?? null;
    if (
      !Object.keys(value).every((key) => DAY_CHANGE_KEYS.has(key)) ||
      !isText(value.event_id) ||
      !isText(value.done_on) ||
      !isTextOrNull(value.next_due_on) ||
      (value.seen !== undefined && !isPlainObject(value.seen)) ||
      value.done_on < addDays(today, -31) ||
      value.done_on > addDays(today, 1) ||
      (nextDueOn !== null && nextDueOn <= value.done_on)
    ) {
      throw reject('invalid_change');
    }
    const event = tables.chore_events?.[value.event_id];
    if (!event) throw new TransportError('permanent', 'chore_event_not_found', 404);
    let next = tables;
    let moved = false;
    const chore = typeof event.chore_id === 'string' ? tables.chores?.[event.chore_id] : undefined;
    if (chore) {
      const latest = Object.values(tables.chore_events ?? {})
        .filter((row) => row.chore_id === chore.id)
        .sort(newestFirst)[0];
      const seen = value.seen;
      const same = (column: 'next_due_on' | 'last_done_on' | 'next_assignee_id') =>
        (seen?.[column] ?? null) === (chore[column] ?? null);
      if (
        seen === undefined ||
        !same('next_due_on') ||
        !same('last_done_on') ||
        !same('next_assignee_id') ||
        (seen.latest_event_id ?? null) !== (latest?.id ?? null)
      ) {
        throw reject('chore_changed');
      }
      if (latest?.id === event.id && event.prev_recorded === true) {
        const before = event.prev_last_done_on == null ? null : String(event.prev_last_done_on);
        next = withRow(next, 'chores', {
          ...chore,
          next_due_on: isAsNeeded(chore) ? null : nextDueOn,
          last_done_on:
            event.kind === 'done'
              ? before !== null && before > value.done_on
                ? before
                : value.done_on
              : (chore.last_done_on ?? null),
          ...NOT_POSTPONED,
        });
        moved = true;
      }
    }
    next = withRow(next, 'chore_events', { ...event, done_on: value.done_on });
    return [next, { event_id: event.id, moved_chore: moved }];
  }

  /**
   * private.remove_chore_event (spec 0011): removing the latest booked entry of a chore that still
   * exists brings back the recorded state before it (no date for a chore that is "bei Bedarf" by
   * now); an older entry only goes.
   */
  function removeChoreEvent(
    tables: TableRows,
    eventId: string,
  ): [TableRows, { restored: boolean }] {
    const event = tables.chore_events?.[eventId];
    if (!event) throw new TransportError('permanent', 'chore_event_not_found', 404);
    let next = tables;
    let restored = false;
    // A done one-off chore: "Rückgängig" has just inserted it again under its id (spec 0080).
    const choreId = event.chore_id ?? event.prev_chore_id;
    const chore = typeof choreId === 'string' ? tables.chores?.[choreId] : undefined;
    if (chore && event.prev_recorded === true) {
      const later = Object.values(tables.chore_events ?? {}).some(
        (row) => row.chore_id === chore.id && row.id !== event.id && bookedAfter(row, event),
      );
      if (!later) {
        next = withRow(next, 'chores', {
          ...chore,
          next_due_on: isAsNeeded(chore) ? null : (event.prev_next_due_on ?? null),
          last_done_on: event.prev_last_done_on ?? null,
          next_assignee_id: event.prev_next_assignee_id ?? null,
          postponed_from: event.prev_postponed_from ?? null,
          postponed_by: event.prev_postponed_by ?? null,
          postponed_at: event.prev_postponed_at ?? null,
        });
        restored = true;
      }
    }
    next = withoutRows(next, 'chore_events', [eventId]);
    return [next, { restored }];
  }

  function applyChanges(userId: string, householdId: string, ops: readonly ChangeOp[]) {
    if (!isMember(userId, householdId)) throw new TransportError('permanent', 'not_member', 403);
    // Like apply_changes: a domain op counts as its elements — every id of remove_contributions
    // is a delete and an op, every entry of add_contributions an op; at most 500 contributions.
    const sum = (count: (op: ChangeOp) => number) =>
      ops.reduce((total, op) => total + count(op), 0);
    const opCount = sum((op) =>
      op.kind === 'remove_contributions'
        ? Math.max(op.ids.length, 1)
        : op.kind === 'add_contributions' || op.kind === 'replace_entry_contributions'
          ? Math.max(op.entries.length, 1)
          : op.kind === 'restore_packing_items'
            ? Math.max(Array.isArray(op.items) ? op.items.length : 1, 1)
            : op.kind === 'adopt_bag_changes'
              ? Math.max(
                  (op.change.insert?.length ?? 0) +
                    (op.change.update?.length ?? 0) +
                    (op.change.delete?.length ?? 0),
                  1,
                )
              : 1,
    );
    const deletes = sum((op) =>
      // complete_chore too: done of a one-off chore deletes it, known only under the lock.
      op.kind === 'delete' ||
      op.kind === 'complete_chore' ||
      op.kind === 'remove_chore_event' ||
      op.kind === 'replace_entry_contributions'
        ? 1
        : op.kind === 'remove_contributions'
          ? op.ids.length
          : op.kind === 'adopt_bag_changes'
            ? (op.change.delete?.length ?? 0)
            : 0,
    );
    const contributions = sum((op) =>
      op.kind === 'add_contributions' || op.kind === 'replace_entry_contributions'
        ? op.entries.reduce((total, entry) => total + entry.contributions.length, 0)
        : 0,
    );
    if (opCount > 200 || deletes > 20 || contributions > 500) throw reject('too_many_changes');

    let householdPatch: Record<string, unknown> | undefined;
    const timeZone = String(households.get(householdId)?.timezone ?? 'Europe/Berlin');
    const result = transaction(householdId, (before) => {
      let tables = before;
      const results: unknown[] = [];
      for (const op of ops) {
        if (op.kind === 'add_contributions') {
          const [next, added] = addContributions(tables, householdId, op.entries);
          tables = next;
          results.push(added);
        } else if (op.kind === 'remove_contributions') {
          const [next, removed] = removeContributionRows(tables, op.ids);
          tables = next;
          results.push(removed);
        } else if (op.kind === 'replace_entry_contributions') {
          const [next, replaced] = replaceEntryContributions(
            tables,
            householdId,
            op.entry_ids,
            op.entries,
          );
          tables = next;
          results.push(replaced);
        } else if (op.kind === 'complete_chore') {
          const [next, booked] = completeChore(tables, householdId, op.completion);
          tables = next;
          results.push(booked);
        } else if (op.kind === 'remove_chore_event') {
          const [next, removed] = removeChoreEvent(tables, op.id);
          tables = next;
          results.push(removed);
        } else if (op.kind === 'change_chore_event_day') {
          const [next, changed] = changeChoreEventDay(tables, op.change);
          tables = next;
          results.push(changed);
        } else if (op.kind === 'restore_packing_items') {
          const [next, restored] = restorePackingItems(tables, householdId, op.items);
          tables = next;
          results.push(restored);
        } else if (op.kind === 'adopt_bag_changes') {
          const [next, adopted] = adoptBagChanges(tables, householdId, op.change);
          tables = next;
          results.push(adopted);
        } else if (op.kind === 'insert') {
          checkColumns(op.table, Object.keys(op.row), true);
          if (op.row.household_id !== undefined && op.row.household_id !== householdId) {
            throw reject('invalid_change');
          }
          if (tables[op.table]?.[op.row.id])
            throw new TransportError('permanent', 'duplicate', 409);
          // body_profiles_insert, weight_entries_insert (spec 0133, Entscheidung 2).
          if (BODY_TABLES.has(op.table) && op.row.member_id !== userId) {
            throw new TransportError('permanent', '42501', 403);
          }
          // sport_goals_insert (spec 0138, Entscheidung 3).
          if (op.table === 'sport_goals' && !goalWritable(op.row, userId)) {
            throw new TransportError('permanent', '42501', 403);
          }
          const defaults =
            op.table === 'shopping_items'
              ? {
                  checked: false,
                  checked_at: null,
                  checked_by: null,
                  check_seq: 0,
                  not_available: false,
                }
              : op.table === 'packing_items'
                ? OPEN_PACKING_ITEM
                : op.table === 'recipes'
                  ? // Column defaults: a collection must send course null (spec 0009, T1).
                    {
                      kind: 'recipe',
                      course: 'main',
                      tags: [],
                      variants: [],
                      steps: [],
                      videos: [],
                      photos: [],
                    }
                  : op.table === 'meal_plan_entries'
                    ? {
                        starts_at: null,
                        reminder_day_offset: null,
                        reminder_at: null,
                        reminder_text: null,
                      }
                    : op.table === 'chores'
                      ? { due_time: null, remind_at_due_time: true, ...NOT_POSTPONED }
                      : op.table === 'trips'
                        ? { kind: 'trip' }
                        : op.table === 'body_profiles'
                          ? {
                              height_cm: null,
                              birth_year: null,
                              sex: null,
                              resting_pulse: null,
                              max_pulse: null,
                              experience: null,
                              weight_reminder: true,
                            }
                          : op.table === 'weight_entries'
                            ? { body_fat_pct: null, waist_cm: null }
                            : op.table === 'workout_templates'
                              ? { exercises: [] }
                              : op.table === 'sport_goals'
                                ? {
                                    shared: false,
                                    period: null,
                                    metric: null,
                                    exercise_id: null,
                                    exercise_name: null,
                                    sport_key: null,
                                    distance_m: null,
                                    ends_on: null,
                                    archived_on: null,
                                  }
                                : {};
          if (op.table === 'collection_recipes') checkCollectionRecipeInsert(op.row, tables);
          tables = withRow(
            tables,
            op.table,
            withDbTimes(op.table, {
              ...defaults,
              ...op.row,
              // private.set_author_id (specs 0098, 0101) and the feedback trigger: the author is the caller.
              ...(op.table === 'feedback' ||
              op.table === 'saved_prompts' ||
              op.table === 'item_comments'
                ? { author_id: userId }
                : {}),
              ...(op.table === 'activities' ||
              op.table === 'workout_templates' ||
              op.table === 'circuit_templates'
                ? { created_by: userId }
                : {}),
            }),
          );
          // packing_items_before_insert: "je Tag" from the trip, whatever the device sent.
          const inserted = tables[op.table]?.[op.row.id];
          if (op.table === 'meal_plan_entries' && inserted) {
            tables = withRow(tables, op.table, reminderTriggers(undefined, inserted, timeZone));
          }
          if (op.table === 'meal_plan_entries') {
            tables = restoreVisitRatings(userId, householdId, tables, op.row.id);
            tables = restoreTrainings(userId, householdId, tables, op.row.id);
            tables = restoreEntryFiles(userId, householdId, tables, op.row.id);
          }
          if (op.table === 'activity_series_exceptions') {
            tables = movePlans(tables, atOccurrence(inserted));
          }
          if (op.table === 'trips') {
            tables = restoreTripRatings(userId, householdId, tables, op.row.id);
          }
          if (op.table === 'packing_items' && inserted) {
            tables = withRow(tables, op.table, {
              ...inserted,
              quantity: perDayQuantity(tables, inserted),
            });
          }
          if (op.table === 'recipes') checkIngredients(op.row.ingredients, tables);
          if (op.table === 'articles')
            checkArticleKeys(tables.articles?.[op.row.id] ?? op.row, tables);
          checkReferences(tables, op.table, op.row);
          checkRow(householdId, op.table, tables[op.table]?.[op.row.id] ?? op.row, tables);
          checkPackingRow(op.table, tables[op.table]?.[op.row.id] ?? op.row, tables);
          checkPackingMembers(householdId, op.table, op.row);
        } else if (op.kind === 'patch') {
          checkColumns(op.table, Object.keys(op.changes), false);
          if (op.table === 'households') {
            if (op.id !== householdId) throw new TransportError('permanent', 'row_not_found', 404);
            const storeId = op.changes.default_store_id;
            if (typeof storeId === 'string' && !tables.stores?.[storeId]) {
              throw foreignKey('households_default_store_fkey');
            }
            householdPatch = { ...householdPatch, ...op.changes };
            continue;
          }
          const row = tables[op.table]?.[op.id];
          // notification_settings: RLS lets a member update only her own row (spec 0013, AC-013);
          // item_comments only the author (spec 0098, AC-011).
          if (
            !row ||
            (op.table === 'notification_settings' && row.member_id !== userId) ||
            (op.table === 'item_comments' && row.author_id !== userId) ||
            // body_profiles_update, weight_entries_update (spec 0133): only the person herself.
            (BODY_TABLES.has(op.table) && row.member_id !== userId) ||
            // sport_goals_update (spec 0138): the own goal, or a shared one.
            (op.table === 'sport_goals' && !goalWritable(row, userId))
          ) {
            throw new TransportError('permanent', 'row_not_found', 404);
          }
          const merged = withDbTimes(op.table, { ...row, ...op.changes });
          // packing_items_before_update (spec 0022): "je Tag" from the trip, also when packed.
          const patched =
            op.table === 'packing_items' &&
            ('quantity' in op.changes || 'per_day_quantity' in op.changes)
              ? { ...merged, quantity: perDayQuantity(tables, merged) }
              : op.table === 'chores' && ('next_due_on' in op.changes || 'recurrence' in op.changes)
                ? markPostponed(row, merged, userId, now())
                : merged;
          tables = withRow(
            tables,
            op.table,
            op.table === 'meal_plan_entries' ? reminderTriggers(row, patched, timeZone) : patched,
          );
          if (op.table === 'meal_plan_entries' && 'date' in op.changes) {
            tables = movePlans(tables, atEntry(op.id));
          }
          if (op.table === 'activity_series_exceptions' && 'moved_to' in op.changes) {
            tables = movePlans(tables, atOccurrence(patched));
          }
          if (op.table === 'recipes' && 'ingredients' in op.changes) {
            checkIngredients(op.changes.ingredients, tables);
          }
          if (
            op.table === 'articles' &&
            ('name_key' in op.changes || 'synonym_keys' in op.changes)
          ) {
            checkArticleKeys(tables.articles?.[op.id] ?? row, tables);
          }
          checkReferences(tables, op.table, op.changes);
          checkRow(householdId, op.table, tables[op.table]?.[op.id] ?? row, tables);
          checkPackingRow(op.table, tables[op.table]?.[op.id] ?? row, tables);
          checkPackingMembers(householdId, op.table, op.changes);
          // trips_recalc_packing (AC-037; spec 0022, AC-011).
          const changed = (column: string) =>
            column in op.changes && op.changes[column] !== row[column];
          if (op.table === 'trips' && (changed('from_on') || changed('to_on'))) {
            tables = recalcPacking(tables, op.id);
          }
        } else {
          if (!Object.hasOwn(WRITABLE_COLUMNS, op.table) || NO_DELETE_TABLES.has(op.table)) {
            throw reject('invalid_change');
          }
          if (op.table === 'meal_plan_entries') {
            keepVisitRatings(userId, householdId, tables, op.id);
            keepTrainings(userId, householdId, tables, op.id);
            keepEntryFiles(userId, householdId, tables, op.id);
          }
          if (op.table === 'trips') keepTripRatings(userId, householdId, tables, op.id);
          // item_comments_delete (spec 0098, AC-011): RLS hides a foreign comment from the delete;
          // one of a member who left (author_id null) any member deletes (spec 0109, AC-001).
          const author = tables.item_comments?.[op.id]?.author_id;
          if (op.table === 'item_comments' && author !== userId && author !== null) continue;
          // body_profiles_delete, weight_entries_delete (spec 0133): own rows and former members'.
          const person = tables[op.table]?.[op.id]?.member_id;
          if (BODY_TABLES.has(op.table) && person !== userId && person !== null) continue;
          // sport_goals_delete (spec 0138): own, shared and former members' goals.
          if (op.table === 'sport_goals' && person !== userId && person !== null) continue;
          const gone = tables[op.table]?.[op.id];
          tables = withoutRows(tables, op.table, [op.id]);
          // Put back on the day of the rule; not when the series went, whose cascade takes both.
          if (op.table === 'activity_series_exceptions')
            tables = movePlans(tables, atOccurrence(gone));
        }
      }
      // trips_need_member and trip_members_last_gone, deferred to the end of the call (AC-043).
      const withPeople = new Set(
        Object.values(tables.trip_members ?? {}).map((row) => String(row.trip_id)),
      );
      if (Object.keys(tables.trips ?? {}).some((tripId) => !withPeople.has(tripId))) {
        throw new TransportError('permanent', 'trip_without_members', 400);
      }
      return [tables, { applied: ops.length, results }];
    });
    const household = households.get(householdId);
    const patched = household && householdPatch ? { ...household, ...householdPatch } : household;
    // households_default_store_fkey: a deleted default store is cleared (on delete set null).
    const storeGone =
      typeof patched?.default_store_id === 'string' &&
      !data.get(householdId)?.stores?.[patched.default_store_id];
    if (patched && (householdPatch || storeGone)) {
      households.set(householdId, {
        ...patched,
        ...(storeGone ? { default_store_id: null } : {}),
        updated_at: now(),
      });
    }
    return result;
  }

  /** The tables save_recipe_page writes (spec 0037): the page's rows, nothing else. */
  const PAGE_TABLES = new Set(['recipes', 'articles', 'collection_recipes', 'meal_plan_entries']);

  /** save_recipe_page: the recipe locked, compared with what the caller saw, then apply_changes. */
  function saveRecipePage(
    userId: string,
    householdId: string,
    recipeId: string,
    seenUpdatedAt: string | undefined,
    ops: readonly ChangeOp[],
  ) {
    if (!isMember(userId, householdId)) throw new TransportError('permanent', 'not_member', 403);
    const outside = ops.some(
      (op) =>
        !('table' in op) ||
        !PAGE_TABLES.has(op.table) ||
        (op.table === 'recipes' && (op.kind !== 'patch' || op.id !== recipeId)),
    );
    if (outside) throw reject('invalid_change');
    const row = data.get(householdId)?.recipes?.[recipeId];
    if (!row) throw new TransportError('permanent', 'row_not_found', 404);
    const changedMeanwhile =
      seenUpdatedAt !== undefined && compareTimestamps(String(row.updated_at), seenUpdatedAt) > 0;
    applyChanges(userId, householdId, ops);
    const after = data.get(householdId)?.recipes?.[recipeId]?.updated_at;
    return { changedMeanwhile, ...(after ? { updatedAt: String(after) } : {}) };
  }

  // ---------- sync_pull ----------

  function syncPull(userId: string, request: PullRequest): RawPullResult {
    const serverTime = now();
    const mine = new Set(householdsOf(userId));
    const email = profiles.get(userId)?.email;
    const openInvitations = invitations.filter((invitation) => invitation.email === email);
    const visibleHouseholds = new Set([
      ...mine,
      ...openInvitations.map((invitation) => String(invitation.household_id)),
    ]);
    const coMembers = new Set(
      members.filter((m) => mine.has(String(m.household_id))).map((m) => String(m.profile_id)),
    );
    coMembers.add(userId);

    const answer: RawPullResult['households'] = {};
    for (const [householdId, wanted] of Object.entries(request.households)) {
      if (!mine.has(householdId)) continue;
      const tables = data.get(householdId) ?? {};
      const rows: Record<string, (Row & { updated_at: string })[]> = {};
      const tombstones: Tombstone[] = [];
      for (const table of SYNCED_TABLES) {
        const since = wanted.full ? undefined : wanted.since[table];
        rows[table] = Object.values(tables[table] ?? {})
          .filter(
            (row) => since === undefined || compareTimestamps(String(row.updated_at), since) > 0,
          )
          // RLS of notification_settings (spec 0013, AC-013) and saved_prompt_pins (spec 0146,
          // AC-010): only the caller's own rows.
          .filter(
            (row) =>
              (table !== 'notification_settings' && table !== 'saved_prompt_pins') ||
              row.member_id === userId,
          )
          .map((row) => {
            const copy = { ...row, updated_at: String(row.updated_at) };
            // The database has no id column for composite keys; the client builds it.
            if (Object.hasOwn(COMPOSITE_TABLES, table)) delete (copy as Partial<Row>).id;
            return copy;
          });
        for (const deletion of deletedRecords) {
          if (deletion.householdId !== householdId || deletion.table !== table) continue;
          if (since !== undefined && compareTimestamps(deletion.deletedAt, since) <= 0) continue;
          const { id, deletedAt, deletedBy } = deletion;
          tombstones.push({ table, id, deletedAt, ...(deletedBy && { deletedBy }) });
        }
      }
      answer[householdId] = { full: wanted.full, rows, tombstones };
    }
    return {
      serverTime,
      small: {
        profiles: [...profiles.values()].filter((profile) => coMembers.has(String(profile.id))),
        households: [...households.values()].filter((h) => visibleHouseholds.has(String(h.id))),
        household_members: members.filter((m) => mine.has(String(m.household_id))),
        household_invitations: invitations.filter(
          (invitation) => mine.has(String(invitation.household_id)) || invitation.email === email,
        ),
      },
      households: answer,
    };
  }

  // ---------- per-member rows ----------

  function setMemberRow(
    userId: string,
    table: keyof typeof COMPOSITE_TABLES,
    parentTable: string,
    parentId: string,
    notFound: string,
    row: Record<string, unknown> | undefined,
  ): void {
    const householdId = locate(userId, parentTable, parentId);
    if (!householdId) throw new TransportError('permanent', notFound, 404);
    const [parentColumn] = COMPOSITE_TABLES[table];
    const id = compositeId(table, { [parentColumn]: parentId, member_id: userId });
    transaction(householdId, (tables) => [
      row
        ? withRow(tables, table, { id, [parentColumn]: parentId, member_id: userId, ...row })
        : withoutRows(tables, table, [id]),
      undefined,
    ]);
  }

  // ---------- visit_ratings (spec 0079) ----------

  const VISIT_TARGETS = [
    { kind: 'recipe', column: 'recipe_id', ratings: 'recipe_ratings' },
    { kind: 'restaurant', column: 'restaurant_id', ratings: 'restaurant_ratings' },
    { kind: 'activity', column: 'activity_id', ratings: 'activity_ratings' },
  ] as const;
  const visitTargetOf = (entry: Row | undefined) =>
    VISIT_TARGETS.find((target) => target.kind === entry?.kind);
  const keptVisits = new Map<
    string,
    { by: string; at: number; target: string; visits: Row[]; taken: Row[] }
  >();
  const keptTrips = new Map<string, { by: string; at: number; ratings: Row[] }>();

  /** meal_plan_entries_keep_visit_ratings: only for deleted entries (a converted one keeps them). */
  function keepVisitRatings(
    userId: string,
    householdId: string,
    tables: TableRows,
    entryId: string,
  ): void {
    const entry = tables.meal_plan_entries?.[entryId];
    const target = visitTargetOf(entry);
    const visits = Object.values(tables.visit_ratings ?? {}).filter(
      (row) => row.entry_id === entryId,
    );
    if (!entry || !target || visits.length === 0) return;
    keptVisits.set(`${householdId}:${entryId}`, {
      by: userId,
      at: Date.now(),
      target: String(entry[target.column]),
      visits,
      taken: Object.values(tables[target.ratings] ?? {}).filter(
        (row) => row.from_entry_id === entryId,
      ),
    });
  }

  /** meal_plan_entries_restore_visit_ratings. */
  function restoreVisitRatings(
    userId: string,
    householdId: string,
    before: TableRows,
    entryId: string,
  ): TableRows {
    const kept = keptVisits.get(`${householdId}:${entryId}`);
    const entry = before.meal_plan_entries?.[entryId];
    const target = visitTargetOf(entry);
    if (!kept || kept.by !== userId || !entry || !target) return before;
    if (kept.at <= Date.now() - RESTORABLE_MS) return before;
    if (String(entry[target.column]) !== kept.target) return before;
    keptVisits.delete(`${householdId}:${entryId}`);
    let tables = withRows(before, 'visit_ratings', ofMembers(householdId, kept.visits));
    for (const taken of kept.taken) {
      const now = tables[target.ratings]?.[taken.id];
      if (!now || now.from_entry_id != null || now.stars !== taken.stars) continue;
      tables = withRow(tables, target.ratings, { ...now, from_entry_id: entryId });
    }
    return tables;
  }

  /** meal_plan_entries_keep_files (spec 0238, AC-014). */
  const keptFiles = new Map<string, { by: string; at: number; files: Row[] }>();
  function keepEntryFiles(
    userId: string,
    householdId: string,
    tables: TableRows,
    id: string,
  ): void {
    const files = Object.values(tables.meal_plan_entry_files ?? {}).filter(
      (row) => row.entry_id === id,
    );
    if (files.length === 0) keptFiles.delete(`${householdId}:${id}`);
    else keptFiles.set(`${householdId}:${id}`, { by: userId, at: Date.now(), files });
  }

  /** meal_plan_entries_restore_files. */
  function restoreEntryFiles(
    userId: string,
    householdId: string,
    tables: TableRows,
    id: string,
  ): TableRows {
    const key = `${householdId}:${id}`;
    const kept = keptFiles.get(key);
    if (!kept || kept.by !== userId || kept.at <= Date.now() - RESTORABLE_MS) return tables;
    keptFiles.delete(key);
    return withRows(tables, 'meal_plan_entry_files', kept.files.map(withoutTimestamps));
  }

  /** private.attach_entry_file (spec 0238). */
  function attachEntryFile(
    userId: string,
    householdId: string,
    entryId: string,
    id: string,
    name: string,
  ): void {
    if (!isMember(userId, householdId)) throw new TransportError('permanent', 'not_member', 403);
    transaction(householdId, (tables) => {
      if (!tables.meal_plan_entries?.[entryId]) {
        throw new TransportError('permanent', 'entry_not_found', 404);
      }
      const files = Object.values(tables.meal_plan_entry_files ?? {}).filter(
        (row) => row.entry_id === entryId,
      );
      if (files.some((row) => row.id === id)) return [tables, undefined];
      const pdf = documents.get(entryFilePath(householdId, entryId, id));
      if (!pdf) throw new TransportError('permanent', 'file_not_found', 404);
      if (files.length >= ENTRY_FILES_MAX) throw reject('too_many_files');
      const row = { id, household_id: householdId, entry_id: entryId, name, size_bytes: pdf.size };
      return [withRow(tables, 'meal_plan_entry_files', row), undefined];
    });
  }

  /** private.remove_entry_file (spec 0238). */
  function removeEntryFile(userId: string, householdId: string, id: string): boolean {
    if (!isMember(userId, householdId)) throw new TransportError('permanent', 'not_member', 403);
    return transaction(householdId, (tables) => {
      if (!tables.meal_plan_entry_files?.[id]) return [tables, false];
      return [withoutRows(tables, 'meal_plan_entry_files', [id]), true];
    });
  }

  /** The kept ratings of persons who are still members, as the restoring triggers insert them. */
  function ofMembers(householdId: string, ratings: readonly Row[]): Row[] {
    const current = new Set(memberIdsOf(householdId));
    return ratings.filter((row) => current.has(String(row.member_id))).map(withoutTimestamps);
  }

  /** trips_keep_ratings (spec 0225, REQ-002). */
  function keepTripRatings(
    userId: string,
    householdId: string,
    tables: TableRows,
    tripId: string,
  ): void {
    const key = `${householdId}:${tripId}`;
    const ratings = Object.values(tables.trip_ratings ?? {}).filter(
      (row) => row.trip_id === tripId,
    );
    if (ratings.length > 0) keptTrips.set(key, { by: userId, at: Date.now(), ratings });
    else keptTrips.delete(key);
  }

  /** trips_restore_ratings: only for the person who deleted it, within an hour. */
  function restoreTripRatings(
    userId: string,
    householdId: string,
    before: TableRows,
    tripId: string,
  ): TableRows {
    const key = `${householdId}:${tripId}`;
    const kept = keptTrips.get(key);
    if (!kept || kept.by !== userId || kept.at <= Date.now() - RESTORABLE_MS) return before;
    keptTrips.delete(key);
    return withRows(before, 'trip_ratings', ofMembers(householdId, kept.ratings));
  }

  /** private.set_visit_rating: the caller's stars, and the first rating taken over (REQ-002). */
  function setVisitRating(
    userId: string,
    entryId: string,
    stars: number | null,
    expected: VisitTarget,
  ): void {
    const householdId = locate(userId, 'meal_plan_entries', entryId);
    if (!householdId) throw new TransportError('permanent', 'entry_not_found', 500);
    const row = rating(stars);
    const today = new Date(Date.now()).toISOString().slice(0, 10);
    transaction(householdId, (before) => {
      const entry = before.meal_plan_entries?.[entryId];
      const target = visitTargetOf(entry);
      if (entry?.kind !== expected.kind || (target && entry[target.column] !== expected.id)) {
        throw new TransportError('permanent', 'visit_changed', 400);
      }
      keptVisits.delete(`${householdId}:${entryId}`);
      const visit = { entry_id: entryId, member_id: userId };
      const visitId = compositeId('visit_ratings', visit);
      if (!entry || !row) {
        const taken = target
          ? Object.values(before[target.ratings] ?? {}).filter(
              (own) => own.from_entry_id === entryId && own.member_id === userId,
            )
          : [];
        const without = withoutRows(before, 'visit_ratings', [visitId]);
        return [
          target
            ? withoutRows(
                without,
                target.ratings,
                taken.map((own) => own.id),
              )
            : without,
          undefined,
        ];
      }
      if (!target || entry.not_done === true || entry.date == null || String(entry.date) > today) {
        throw reject('visit_not_ratable');
      }
      const eaters = Array.isArray(entry.eater_ids) ? entry.eater_ids : [];
      if (eaters.length > 0 && !eaters.includes(userId)) {
        throw new TransportError('permanent', 'not_there', 403);
      }
      // On conflict only the stars change: the comment stays (spec 0098, Entscheidung 1).
      const kept = before.visit_ratings?.[visitId]?.comment ?? null;
      const tables = withRow(before, 'visit_ratings', {
        id: visitId,
        ...visit,
        ...row,
        comment: kept,
      });
      const atItem = { [target.column]: entry[target.column], member_id: userId };
      const itemId = compositeId(target.ratings, atItem);
      const own = tables[target.ratings]?.[itemId];
      if (own && own.from_entry_id !== entryId) return [tables, undefined];
      return [
        withRow(tables, target.ratings, {
          id: itemId,
          ...atItem,
          ...row,
          from_entry_id: entryId,
        }),
        undefined,
      ];
    });
  }

  /** private.set_visit_comment (spec 0098, REQ-001): only beside the caller's own stars. */
  function setVisitComment(userId: string, entryId: string, comment: string | null): void {
    requireUser(userId);
    const householdId = locate(userId, 'meal_plan_entries', entryId);
    const visitId = compositeId('visit_ratings', { entry_id: entryId, member_id: userId });
    if (!householdId || !data.get(householdId)?.visit_ratings?.[visitId]) {
      throw new TransportError('permanent', 'no_rating', 404);
    }
    const text = ratingComment(comment);
    transaction(householdId, (before) => {
      const own = before.visit_ratings?.[visitId];
      if (!own) throw new TransportError('permanent', 'no_rating', 404);
      return [withRow(before, 'visit_ratings', { ...own, comment: text }), undefined];
    });
  }

  /**
   * private.set_trip_rating (spec 0099, REQ-001): a trip of her household, no draft, ended by the
   * household's today, she on it; null stars take hers back with the comment.
   */
  function setTripRating(
    userId: string,
    tripId: string,
    stars: number | null,
    comment: string | null,
  ): void {
    requireUser(userId);
    const householdId = locate(userId, 'trips', tripId);
    if (!householdId) throw new TransportError('permanent', 'trip_not_found', 404);
    const id = compositeId('trip_ratings', { trip_id: tripId, member_id: userId });
    transaction(householdId, (before) => {
      if (stars === null) return [withoutRows(before, 'trip_ratings', [id]), undefined];
      const row = rating(stars);
      const trip = before.trips?.[tripId];
      const timeZone = String(households.get(householdId)?.timezone ?? 'Europe/Berlin');
      const today = householdClock(new Date(), timeZone).date;
      if (!trip || trip.draft === true || String(trip.to_on) > today) {
        throw reject('trip_not_ratable');
      }
      const there = Object.values(before.trip_members ?? {}).some(
        (member) => member.trip_id === tripId && member.member_id === userId,
      );
      if (!there) throw new TransportError('permanent', 'not_there', 403);
      return [
        withRow(before, 'trip_ratings', {
          id,
          trip_id: tripId,
          member_id: userId,
          ...row,
          comment: ratingComment(comment),
        }),
        undefined,
      ];
    });
  }

  /**
   * set_saved_prompt_pin (spec 0146): a prompt of her household, for her; pinning again keeps the
   * first time, unpinning a prompt she never pinned does nothing.
   */
  function setSavedPromptPin(userId: string, promptId: string, pinned: boolean): void {
    requireUser(userId);
    const householdId = locate(userId, 'saved_prompts', promptId);
    if (!householdId) throw new TransportError('permanent', 'prompt_not_found', 404);
    const id = compositeId('saved_prompt_pins', { prompt_id: promptId, member_id: userId });
    transaction(householdId, (before) => {
      if (!pinned) return [withoutRows(before, 'saved_prompt_pins', [id]), undefined];
      if (before.saved_prompt_pins?.[id]) return [before, undefined];
      return [
        withRow(before, 'saved_prompt_pins', { id, prompt_id: promptId, member_id: userId }),
        undefined,
      ];
    });
  }

  /** visit_ratings_comment_valid, trip_ratings_comment_valid: trimmed, empty is none (23514). */
  function ratingComment(comment: string | null): string | null {
    const text = comment?.trim() ?? '';
    if (text === '') return null;
    if ([...text].length > 1000 || COMMENT_CONTROL.test(text)) {
      throw new TransportError('permanent', '23514', 400);
    }
    return text;
  }

  /** 0.5 … 5 in half steps, checked unrounded (spec 0011, AC-026); null deletes. Always writes. */
  function rating(stars: number | null): Record<string, unknown> | undefined {
    if (stars === null) return undefined;
    if (!isHalfStar(stars)) throw reject('invalid_stars');
    return { stars };
  }

  /**
   * restore_cleared_items within a transaction (also restore_recipe, spec 0023): one item per
   * article; an open entry joins the item of today and reopens it when it is checked under another
   * id, a checked entry stays out. Returns how many entries brought something back.
   */
  function restoreItemsInto(
    tables: TableRows,
    householdId: string,
    items: ClearedItems,
  ): [TableRows, number] {
    let next = tables;
    let restored = 0;
    for (const { item, contributions } of items) {
      const id = String(item.id);
      if (item.household_id !== householdId || item.article_id == null) {
        throw reject('invalid_entries');
      }
      // Missing = checked (like the RPC).
      const checked = item.checked == null ? true : item.checked === true;
      // One item per article (spec 0025): an open entry joins the item of today and
      // reopens it when it is checked under another id; a checked entry stays out.
      const existing = Object.values(next.shopping_items ?? {}).find(
        (other) => other.article_id === item.article_id,
      );
      let targetId: string | undefined;
      let inserted = false;
      if (!existing) {
        next = withRow(next, 'shopping_items', {
          ...item,
          id,
          checked,
          checked_at: checked ? notLater(item.checked_at) : null,
          checked_by: checked ? (item.checked_by ?? null) : null,
          check_seq: item.check_seq ?? 0,
          not_available: item.not_available ?? false,
          checked_on_list: checked && item.checked_on_list === true,
          created_at: notLater(item.created_at),
        });
        inserted = true;
        targetId = id;
      } else if (!checked || existing.id === id) {
        if (!checked && existing.checked === true && existing.id !== id) {
          next = reopened(next, existing);
        }
        targetId = existing.id;
      }
      let added = 0;
      for (const contribution of targetId === undefined ? [] : (contributions ?? [])) {
        const contributionId = String(contribution.id);
        if (next.shopping_contributions?.[contributionId]) continue;
        next = withRow(next, 'shopping_contributions', {
          ...contribution,
          id: contributionId,
          item_id: targetId,
          created_at: notLater(contribution.created_at),
        });
        added += 1;
      }
      if (inserted || added > 0) restored += 1;
    }
    return [next, restored];
  }

  // ---------- delete_recipe and restore_recipe (spec 0008, E3 to E6) ----------

  function deleteRecipe(userId: string, recipeId: string, today: string, withList = false) {
    const householdId = locate(userId, 'recipes', recipeId);
    if (!householdId) throw new TransportError('permanent', 'recipe_not_found', 500);
    const current = new Date(Date.now()).toISOString().slice(0, 10);
    if (!ISO_DATE.test(today) || today < addDays(current, -1) || today > addDays(current, 1)) {
      throw reject('invalid_value');
    }
    let deletion: RecipeDeletion | undefined;
    const result = transaction(householdId, (before) => {
      const recipe = before.recipes?.[recipeId];
      if (!recipe) throw new TransportError('permanent', 'recipe_not_found', 500);
      const title = String(recipe.title);
      const entries = Object.values(before.meal_plan_entries ?? {})
        .filter((entry) => entry.recipe_id === recipeId)
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      const past = entries.filter((entry) => entry.date != null && String(entry.date) <= today);
      // Later and noted entries, and leftovers without a recipe of those (recursively).
      // In the order found: deleted in reverse, leftovers before their dish.
      const found = entries
        .filter((entry) => entry.date == null || String(entry.date) > today)
        .map((entry) => entry.id);
      const removedIds = new Set(found);
      for (let index = 0; index < found.length; index++) {
        for (const entry of Object.values(before.meal_plan_entries ?? {})) {
          if (
            entry.kind === 'leftovers' &&
            entry.recipe_id == null &&
            entry.leftovers_of_entry_id === found[index] &&
            !removedIds.has(entry.id)
          ) {
            removedIds.add(entry.id);
            found.push(entry.id);
          }
        }
      }
      const later = Object.values(before.meal_plan_entries ?? {})
        .filter((entry) => removedIds.has(entry.id))
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      const converted = past.map((entry) => ({
        id: entry.id,
        kind: entry.kind,
        recipe_id: entry.recipe_id,
        text: entry.text ?? null,
        variants: entry.variants,
        new_text: entry.kind === 'leftovers' ? `Reste von ${title}` : title,
      }));
      const parentRows = (table: string) =>
        Object.values(before[table] ?? {}).filter((row) => row.recipe_id === recipeId);
      const collectionRecipes = Object.values(before.collection_recipes ?? {})
        .filter((row) => row.collection_id === recipeId || row.recipe_id === recipeId)
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      deletion = {
        householdId,
        kind: 'recipe',
        targetId: recipeId,
        deletedBy: userId,
        deletedAt: Date.now(),
        recipe,
        ratings: parentRows('recipe_ratings').map((row) => ({
          member_id: String(row.member_id),
          stars: row.stars,
        })),
        favorites: parentRows('recipe_favorites').map((row) => String(row.member_id)),
        converted,
        removed: later,
        collectionRecipes,
        list: [],
        extras: itemExtrasOf(before, 'recipe_id', recipeId),
      };
      let tables = before;
      if (withList && found.length > 0) {
        // Spec 0023, Decision 15: the contributions of the entries that go, on open items, as
        // restore_cleared_items takes them back; then off the list (replace_entry_contributions).
        const ids = new Set(found);
        const ofRemoved = (row: Row) => {
          const source = row.source as { kind?: string; entryId?: string } | null;
          return source?.kind === 'recipe' && ids.has(String(source.entryId));
        };
        deletion.list = Object.values(before.shopping_items ?? {})
          .filter((item) => item.checked !== true)
          .map((item) => ({
            item,
            contributions: Object.values(before.shopping_contributions ?? {}).filter(
              (row) => row.item_id === item.id && ofRemoved(row),
            ),
          }))
          .filter((entry) => entry.contributions.length > 0);
        [tables] = replaceEntryContributions(tables, householdId, found, []);
      }
      for (const entry of converted) {
        const row = tables.meal_plan_entries?.[entry.id];
        if (!row) continue;
        tables = withRow(tables, 'meal_plan_entries', {
          ...row,
          kind: 'text',
          recipe_id: null,
          variants: [],
          text: entry.new_text,
        });
      }
      tables = withoutRows(tables, 'meal_plan_entries', [...found].reverse());
      tables = withoutRows(tables, 'recipes', [recipeId]);
      return [
        tables,
        {
          converted: past.length,
          removed: later.length,
          collections: collectionRecipes.filter((row) => row.recipe_id === recipeId).length,
        },
      ];
    });
    if (deletion) keepDeletion(deletion);
    return result;
  }

  function restoreRecipe(userId: string, recipeId: string): boolean {
    const deletion = restorableDeletion('recipe', userId, recipeId);
    if (!deletion) throw new TransportError('permanent', 'recipe_not_restorable', 500);
    const { householdId } = deletion;
    if (data.get(householdId)?.recipes?.[recipeId]) return false;
    if ([...data.values()].some((tables) => tables.recipes?.[recipeId])) {
      throw new TransportError('permanent', 'recipe_not_restorable', 500);
    }
    const current = new Set(memberIdsOf(householdId));
    transaction(householdId, (before) => {
      const recipe: Row = { ...withoutTimestamps(deletion.recipe), id: recipeId };
      let tables = withRow(before, 'recipes', recipe);
      checkIngredients(recipe.ingredients, tables);
      checkRow(householdId, 'recipes', recipe, tables);
      for (const rating of deletion.ratings) {
        if (!current.has(rating.member_id)) continue;
        const id = compositeId('recipe_ratings', { recipe_id: recipeId, ...rating });
        tables = withRow(tables, 'recipe_ratings', { id, recipe_id: recipeId, ...rating });
      }
      for (const memberId of deletion.favorites) {
        if (!current.has(memberId)) continue;
        const row = { recipe_id: recipeId, member_id: memberId };
        tables = withRow(tables, 'recipe_favorites', {
          id: compositeId('recipe_favorites', row),
          ...row,
        });
      }
      // Spec 0009, E11: the rows whose other side still exists, in order; the trigger runs again.
      const rows = [...deletion.collectionRecipes].sort(
        (a, b) =>
          String(a.collection_id).localeCompare(String(b.collection_id)) ||
          Number(a.sort) - Number(b.sort) ||
          (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
      );
      for (const row of rows) {
        const other = row.collection_id === recipeId ? row.recipe_id : row.collection_id;
        if (!tables.recipes?.[String(other)] || tables.collection_recipes?.[row.id]) continue;
        const restored = { ...withoutTimestamps(row) };
        const twice = Object.values(tables.collection_recipes ?? {}).some(
          (existing) =>
            existing.collection_id === row.collection_id && existing.recipe_id === row.recipe_id,
        );
        if (twice) continue;
        checkCollectionRecipeInsert(restored, tables);
        tables = withRow(tables, 'collection_recipes', restored);
      }
      tables = restoreItemExtras(tables, current, deletion.extras);
      const removedIds = new Set(deletion.removed.map((entry) => entry.id));
      for (const entry of deletion.removed) {
        if (tables.meal_plan_entries?.[entry.id]) continue;
        const source = entry.leftovers_of_entry_id;
        const keepSource =
          source == null ||
          Boolean(before.meal_plan_entries?.[String(source)]) ||
          removedIds.has(String(source));
        const eaters = Array.isArray(entry.eater_ids) ? entry.eater_ids.map(String) : [];
        tables = withRow(tables, 'meal_plan_entries', {
          ...withoutTimestamps(entry),
          leftovers_of_entry_id: keepSource ? (source ?? null) : null,
          eater_ids: eaters.filter((id) => current.has(id)),
          cook_id: current.has(String(entry.cook_id)) ? entry.cook_id : null,
        });
      }
      if (deletion.list.length > 0) [tables] = restoreItemsInto(tables, householdId, deletion.list);
      for (const entry of deletion.converted) {
        const row = tables.meal_plan_entries?.[entry.id];
        if (!row || row.kind !== 'text' || row.recipe_id != null || row.text !== entry.new_text) {
          continue;
        }
        tables = withRow(tables, 'meal_plan_entries', {
          ...row,
          kind: entry.kind,
          recipe_id: entry.recipe_id,
          text: entry.text,
          variants: entry.variants,
        });
      }
      return [tables, undefined];
    });
    deletions.delete(deletionKey(deletion));
    return true;
  }

  /** deletions_keep_item_extras and the series of the snapshots of delete_*. */
  function itemExtrasOf(tables: TableRows, column: string, targetId: string): ItemExtras {
    const rows = (table: string) => Object.values(tables[table] ?? {});
    const series = rows('activity_series').filter((row) => row[column] === targetId);
    const ofSeries = (row: Row) => series.some((one) => one.id === row.series_id);
    return {
      series,
      exceptions: rows('activity_series_exceptions').filter(ofSeries),
      seriesNotes: rows('activity_series_notes').filter(ofSeries),
      comments: rows('item_comments').filter((row) => row[column] === targetId),
    };
  }

  /** The series of restore_* and private.restore_item_extras: ids taken meanwhile are left alone. */
  function restoreItemExtras(
    before: TableRows,
    current: ReadonlySet<string>,
    extras: ItemExtras,
  ): TableRows {
    const free = (table: string, rows: readonly Row[]) =>
      rows.filter((row) => !before[table]?.[row.id]);
    let tables = withRows(
      before,
      'activity_series',
      free('activity_series', extras.series).map((row) => ({
        ...withoutTimestamps(row),
        eater_ids: Array.isArray(row.eater_ids)
          ? row.eater_ids.filter((id) => current.has(String(id)))
          : [],
      })),
    );
    for (const [table, rows] of [
      ['activity_series_exceptions', extras.exceptions],
      ['activity_series_notes', extras.seriesNotes],
    ] as const) {
      tables = withRows(tables, table, free(table, rows).map(withoutTimestamps));
    }
    return withRows(
      tables,
      'item_comments',
      free('item_comments', extras.comments).map((row) => ({
        ...withoutTimestamps(row),
        created_at: row.created_at,
        author_id: current.has(String(row.author_id)) ? row.author_id : null,
      })),
    );
  }

  // ---------- delete_chore / restore_chore (spec 0031, REQ-016) ----------

  /** private.delete_chore: the snapshot {row, entry ids}, then the chore; entries lose the link. */
  function deleteChore(userId: string, choreId: string): void {
    const notFound = () => new TransportError('permanent', 'chore_not_found', 500);
    const householdId = locate(userId, 'chores', choreId);
    if (!householdId) throw notFound();
    let deletion: ChoreDeletion | undefined;
    transaction(householdId, (before) => {
      const row = before.chores?.[choreId];
      if (!row) throw notFound();
      deletion = {
        householdId,
        kind: 'chore',
        targetId: choreId,
        deletedBy: userId,
        deletedAt: Date.now(),
        row,
        eventIds: Object.values(before.chore_events ?? {})
          .filter((event) => event.chore_id === choreId)
          .map((event) => String(event.id)),
      };
      return [withoutRows(before, 'chores', [choreId]), undefined];
    });
    if (deletion) keepDeletion(deletion);
  }

  /**
   * private.restore_chore: for the person who deleted, while a member, within 1 hour. The chore
   * comes back with its id and created_at, and the entries of the snapshot still without a chore
   * hang on it again. False when it exists again.
   */
  function restoreChore(userId: string, choreId: string): boolean {
    const notRestorable = () => new TransportError('permanent', 'chore_not_restorable', 500);
    const deletion = restorableDeletion('chore', userId, choreId);
    if (!deletion) throw notRestorable();
    const { householdId } = deletion;
    if (data.get(householdId)?.chores?.[choreId]) return false;
    if ([...data.values()].some((tables) => tables.chores?.[choreId])) throw notRestorable();
    const current = new Set(memberIdsOf(householdId));
    transaction(householdId, (before) => {
      const row: Row = {
        ...withoutTimestamps(deletion.row),
        created_at: deletion.row.created_at,
        next_assignee_id: current.has(String(deletion.row.next_assignee_id))
          ? deletion.row.next_assignee_id
          : null,
      };
      checkRow(householdId, 'chores', row, before);
      let tables = withRow(before, 'chores', row);
      for (const id of deletion.eventIds) {
        const event = tables.chore_events?.[id];
        if (event && event.chore_id == null) {
          tables = withRow(tables, 'chore_events', { ...event, chore_id: choreId });
        }
      }
      return [tables, undefined];
    });
    deletions.delete(deletionKey(deletion));
    return true;
  }

  // ---------- delete_restaurant / delete_activity and their restore (spec 0024, REQ-010) ----------

  function deletePlace(userId: string, kind: PlaceKind, targetId: string, today: string) {
    const place = PLACES[kind];
    const householdId = locate(userId, place.table, targetId);
    if (!householdId) throw new TransportError('permanent', `${kind}_not_found`, 500);
    const current = new Date(Date.now()).toISOString().slice(0, 10);
    if (!ISO_DATE.test(today) || today < addDays(current, -1) || today > addDays(current, 1)) {
      throw reject('invalid_value');
    }
    let deletion: PlaceDeletion | undefined;
    const result = transaction(householdId, (before) => {
      const row = before[place.table]?.[targetId];
      if (!row) throw new TransportError('permanent', `${kind}_not_found`, 500);
      const entries = Object.values(before.meal_plan_entries ?? {})
        .filter((entry) => entry[place.column] === targetId)
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      const past = entries.filter((entry) => entry.date != null && String(entry.date) <= today);
      const later = entries.filter((entry) => entry.date == null || String(entry.date) > today);
      const converted = past.map((entry) => ({
        ...entry,
        new_text:
          String(row.name) +
          (entry.note != null && entry.note !== '' ? ` (${String(entry.note)})` : ''),
      }));
      const parentRows = (table: string) =>
        Object.values(before[table] ?? {}).filter((other) => other[place.column] === targetId);
      deletion = {
        householdId,
        kind,
        targetId,
        deletedBy: userId,
        deletedAt: Date.now(),
        row,
        ratings: parentRows(place.ratings).map((rating) => ({
          member_id: String(rating.member_id),
          stars: rating.stars,
        })),
        favorites: parentRows(place.favorites).map((favorite) => String(favorite.member_id)),
        converted,
        removed: later,
        extras: itemExtrasOf(before, place.column, targetId),
      };
      let tables = before;
      for (const entry of converted) {
        tables = withRow(tables, 'meal_plan_entries', {
          ...withoutConverted(entry),
          kind: 'text',
          [place.column]: null,
          text: entry.new_text,
          note: null,
          starts_at: null,
        });
      }
      tables = withoutRows(
        tables,
        'meal_plan_entries',
        later.map((entry) => entry.id),
      );
      tables = withoutRows(tables, place.table, [targetId]);
      return [tables, { converted: converted.length, removed: later.length }];
    });
    if (deletion) keepDeletion(deletion);
    return result;
  }

  function restorePlace(userId: string, kind: PlaceKind, targetId: string): boolean {
    const place = PLACES[kind];
    const notRestorable = () => new TransportError('permanent', `${kind}_not_restorable`, 500);
    const deletion = restorableDeletion(kind, userId, targetId);
    if (!deletion) throw notRestorable();
    const { householdId } = deletion;
    if (data.get(householdId)?.[place.table]?.[targetId]) return false;
    if ([...data.values()].some((tables) => tables[place.table]?.[targetId])) throw notRestorable();
    const current = new Set(memberIdsOf(householdId));
    transaction(householdId, (before) => {
      const row: Row = { ...withoutTimestamps(deletion.row), created_at: deletion.row.created_at };
      if (kind === 'activity' && !current.has(String(row.created_by))) row.created_by = null;
      // A kind deleted meanwhile is not put back (spec 0041).
      if (
        kind === 'activity' &&
        row.kind_id != null &&
        !before.activity_kinds?.[String(row.kind_id)]
      ) {
        row.kind_id = null;
      }
      checkRow(householdId, place.table, row, before);
      let tables = withRow(before, place.table, row);
      for (const rating of deletion.ratings) {
        if (!current.has(rating.member_id)) continue;
        const parent = { [place.column]: targetId, ...rating };
        const id = compositeId(place.ratings, parent);
        tables = withRow(tables, place.ratings, { id, ...parent });
      }
      for (const memberId of deletion.favorites) {
        if (!current.has(memberId)) continue;
        const parent = { [place.column]: targetId, member_id: memberId };
        tables = withRow(tables, place.favorites, {
          id: compositeId(place.favorites, parent),
          ...parent,
        });
      }
      for (const entry of deletion.removed) {
        if (tables.meal_plan_entries?.[entry.id]) continue;
        const eaters = Array.isArray(entry.eater_ids) ? entry.eater_ids.map(String) : [];
        tables = withRow(tables, 'meal_plan_entries', {
          ...withoutTimestamps(entry),
          eater_ids: eaters.filter((id) => current.has(id)),
          cook_id: current.has(String(entry.cook_id)) ? entry.cook_id : null,
        });
      }
      tables = restoreItemExtras(tables, current, deletion.extras);
      for (const entry of deletion.converted) {
        const now = tables.meal_plan_entries?.[entry.id];
        if (
          !now ||
          now.kind !== 'text' ||
          now.recipe_id != null ||
          now.restaurant_id != null ||
          now.activity_id != null ||
          now.text !== entry.new_text ||
          now.note != null
        ) {
          continue;
        }
        tables = withRow(tables, 'meal_plan_entries', {
          ...now,
          kind: entry.kind,
          restaurant_id: entry.restaurant_id ?? null,
          activity_id: entry.activity_id ?? null,
          text: entry.text ?? null,
          note: entry.note ?? null,
          starts_at: entry.starts_at ?? null,
        });
      }
      return [tables, undefined];
    });
    deletions.delete(deletionKey(deletion));
    return true;
  }

  // ---------- photo bucket (policies of storage.objects) ----------

  /** The household of a photo path the user may use, or undefined (wrong shape, foreign). */
  function videoHousehold(userId: string, path: string): string | undefined {
    const [, householdId] = VIDEO_PATH.exec(path) ?? [];
    return householdId && isMember(userId, householdId) ? householdId : undefined;
  }

  function documentHousehold(userId: string, path: string): string | undefined {
    const householdId = path.split('/')[0] ?? '';
    return isEntryFilePath(path) && isMember(userId, householdId) ? householdId : undefined;
  }

  type VideoEntry = { path: string; url?: string; poster?: string };
  const videosOfRow = (row: Row): VideoEntry[] =>
    Array.isArray(row.videos) ? (row.videos as VideoEntry[]) : [];

  /**
   * The recipe's videos as `change` makes them (add_recipe_video, set_recipe_video_poster,
   * remove_recipe_video of spec 0046): the member's own household only, then the check.
   */
  function changeVideos<T>(
    userId: string,
    householdId: string,
    recipeId: string,
    change: (videos: VideoEntry[], recipe: Row) => [VideoEntry[] | undefined, T],
    missing: T,
  ): T {
    requireUser(userId);
    if (!isMember(userId, householdId)) throw new TransportError('permanent', 'not_member', 403);
    return transaction(householdId, (tables) => {
      const recipe = tables.recipes?.[recipeId];
      if (!recipe) return [tables, missing];
      const [next, result] = change(videosOfRow(recipe), recipe);
      if (!next) return [tables, result];
      const row = { ...recipe, videos: next };
      checkRow(householdId, 'recipes', row, tables);
      return [withRow(tables, 'recipes', withDbTimes('recipes', row)), result];
    });
  }

  /**
   * The recipe's further photos and cover as `change` makes them (add_recipe_photo,
   * remove_recipe_photo, set_recipe_cover of spec 0071): the member's own household only, then
   * the check.
   */
  function changePhotos(
    userId: string,
    householdId: string,
    recipeId: string,
    change: (photos: string[], cover: string | undefined) => Partial<Row> | undefined,
  ): boolean {
    requireUser(userId);
    if (!isMember(userId, householdId)) throw new TransportError('permanent', 'not_member', 403);
    return transaction(householdId, (tables) => {
      const recipe = tables.recipes?.[recipeId];
      if (!recipe) return [tables, false];
      const photos = Array.isArray(recipe.photos) ? (recipe.photos as string[]) : [];
      const cover = typeof recipe.photo_path === 'string' ? recipe.photo_path : undefined;
      const patch = change(photos, cover);
      if (!patch) return [tables, false];
      const row = { ...recipe, ...patch };
      checkRow(householdId, 'recipes', row, tables);
      return [withRow(tables, 'recipes', withDbTimes('recipes', row)), true];
    });
  }

  /** fetch-video (spec 0043, 0046): checks like the function, then the upload and add_recipe_video. */
  function fetchVideo(userId: string, request: FetchVideoRequest): FetchVideoReply {
    requireUser(userId);
    if (!isMember(userId, request.householdId))
      throw new TransportError('permanent', 'forbidden', 403);
    const recipe = data.get(request.householdId)?.recipes?.[request.recipeId];
    if (!recipe || recipe.kind === 'collection')
      throw new TransportError('permanent', 'forbidden', 403);
    const links = Array.isArray(recipe.links) ? (recipe.links as { url?: unknown }[]) : [];
    if (!isTikTokUrl(request.url) || !links.some((link) => link.url === request.url))
      throw new TransportError('permanent', 'not_a_tiktok_link', 422);
    if (videosOfRow(recipe).some((video) => video.url === request.url))
      throw new TransportError('permanent', 'video_exists', 409);
    const address = videoAddresses.get(request.url) ?? { video: 'video_unavailable' as const };
    if (typeof address.video === 'string')
      throw new TransportError('permanent', address.video, 422);
    const videoPath = `${request.householdId}/recipes/${request.recipeId}/${crypto.randomUUID()}.mp4`;
    videos.set(videoPath, address.video);
    changeVideos(
      userId,
      request.householdId,
      request.recipeId,
      (list) => [[...list, { path: videoPath, url: request.url }], true],
      false,
    );
    return address.coverUrl ? { videoPath, coverUrl: address.coverUrl } : { videoPath };
  }

  function mediaHousehold(userId: string, path: string): string | undefined {
    const [, householdId, , file] = MEDIA_PATH.exec(path) ?? [];
    if (!householdId || !file || !MEDIA_FILE.test(file)) return undefined;
    return isMember(userId, householdId) ? householdId : undefined;
  }

  // ---------- the transport per user ----------

  function transport(userId: string): Transport {
    return {
      applyChanges: (householdId, ops) =>
        run(userId, 'apply_changes', () => applyChanges(userId, householdId, ops)),
      saveRecipePage: (householdId, recipeId, seenUpdatedAt, ops) =>
        run(userId, 'save_recipe_page', () =>
          saveRecipePage(userId, householdId, recipeId, seenUpdatedAt, ops),
        ),

      setItemChecked: (requestedItemId, checked, seenCheckSeq, onList = false) =>
        run(userId, 'set_shopping_item_checked', () => {
          const resolved = resolveStoreItem(userId, requestedItemId);
          if (!resolved) return null;
          const { householdId, itemId, replaced } = resolved;
          return transaction(householdId, (tables) => {
            const item = tables.shopping_items?.[itemId];
            if (!item) return [tables, null];
            const seq = Number(item.check_seq ?? 0);
            const answer = (row: Row) => ({
              item_id: row.id,
              checked: row.checked === true,
              check_seq: Number(row.check_seq ?? 0),
            });
            if (checked) {
              if (item.checked === true) return [tables, answer(item)];
              const next = {
                ...item,
                checked: true,
                checked_at: now(),
                checked_by: userId,
                check_seq: seq + 1,
                not_available: false,
                checked_on_list: onList,
              };
              return [withRow(tables, 'shopping_items', next), answer(next)];
            }
            // Checking wins: unchecking only applies to the state the device has seen; the seq
            // seen for a merged-away item is the old item's.
            if (replaced || item.checked !== true || seq !== seenCheckSeq) {
              return [tables, answer(item)];
            }
            const next = {
              ...item,
              checked: false,
              checked_at: null,
              checked_by: null,
              checked_on_list: false,
              check_seq: seq + 1,
            };
            return [withRow(tables, 'shopping_items', next), answer(next)];
          });
        }),

      setItemNotAvailable: (requestedItemId, value) =>
        run(userId, 'set_shopping_item_not_available', () => {
          const resolved = resolveStoreItem(userId, requestedItemId);
          if (!resolved) return null;
          const { householdId, itemId } = resolved;
          return transaction(householdId, (tables) => {
            const item = tables.shopping_items?.[itemId];
            if (!item) return [tables, null];
            return [
              withRow(tables, 'shopping_items', { ...item, not_available: value }),
              { item_id: itemId, not_available: value },
            ];
          });
        }),

      addShoppingContributions: (requestedHouseholdId, entries) =>
        run(userId, 'add_shopping_contributions', () => {
          const householdId = memberOf(userId, requestedHouseholdId);
          // Like the RPC: ≤ 200 entries, ≤ 1000 contributions (what one call adds, one call removes).
          const contributions = entries.reduce((sum, entry) => sum + entry.contributions.length, 0);
          if (entries.length > 200 || contributions > 1000) throw reject('too_many_changes');
          return transaction(householdId, (tables) =>
            addContributions(tables, householdId, entries),
          );
        }),

      setPackingItemsPacked: (householdId, changes) =>
        run(userId, 'set_packing_items_packed', () =>
          setPackingItemsPacked(userId, householdId, changes),
        ),

      saveWorkout: (householdId, workout, restore, baseEditedAt) =>
        run(userId, 'save_workout', () =>
          saveWorkout(userId, householdId, workout, restore, baseEditedAt),
        ),

      // Deleting wins whatever edited_at says; a training already gone changes nothing.
      deletePlannedWorkout: (requestedHouseholdId, workoutId) =>
        run(userId, 'delete_planned_workout', () => {
          const householdId = memberOf(userId, requestedHouseholdId);
          return transaction(householdId, (tables) => {
            const stored = tables.workouts?.[workoutId];
            return stored && stored.status !== 'planned'
              ? [tables, 'kept' as const]
              : [withoutRows(tables, 'workouts', [workoutId]), 'deleted' as const];
          });
        }),

      deleteWorkout: (requestedHouseholdId, workoutId) =>
        run(userId, 'delete_workout', () => {
          const householdId = memberOf(userId, requestedHouseholdId);
          return transaction(householdId, (tables) => [
            withoutRows(tables, 'workouts', [workoutId]),
            'deleted' as const,
          ]);
        }),

      // Spec 0108: one Einkaufsgang per household; starting joins the running one.
      startShoppingRun: (requestedHouseholdId, runId) =>
        run(userId, 'start_shopping_run', () => {
          const householdId = memberOf(userId, requestedHouseholdId);
          return transaction(householdId, (tables) => {
            const running = Object.values(tables.shopping_runs ?? {})[0];
            if (running) {
              return [tables, { run_id: running.id, started_at: String(running.created_at) }];
            }
            const taken = [...data.values()].some((rows) => rows.shopping_runs?.[runId]);
            if (taken) throw new TransportError('permanent', 'run_id_taken', 409);
            const time = now();
            return [
              withRow(tables, 'shopping_runs', { id: runId, created_at: time, started_by: userId }),
              { run_id: runId, started_at: time },
            ];
          });
        }),

      endShoppingRun: (requestedHouseholdId, runId) =>
        run(userId, 'end_shopping_run', () => {
          const householdId = memberOf(userId, requestedHouseholdId);
          return transaction(householdId, (tables) => {
            if (!tables.shopping_runs?.[runId]) return [tables, false];
            return [withoutRows(tables, 'shopping_runs', [runId]), true];
          });
        }),

      setItemLater: (requestedItemId, runId, later) =>
        run(userId, 'set_shopping_item_later', () => {
          const resolved = resolveStoreItem(userId, requestedItemId);
          if (!resolved) return null;
          const { householdId, itemId } = resolved;
          return transaction(householdId, (tables) => {
            const item = tables.shopping_items?.[itemId];
            if (!item) return [tables, null];
            if (later ? !tables.shopping_runs?.[runId] : item.later_run_id !== runId) {
              return [tables, null];
            }
            const next = { ...item, later_run_id: later ? runId : null };
            return [
              withRow(tables, 'shopping_items', next),
              { item_id: itemId, later_run_id: later ? runId : null },
            ];
          });
        }),

      assignArticleArea: (articleId, areaId) =>
        run(userId, 'assign_article_area', () => {
          const householdId = locate(userId, 'articles', articleId);
          if (!householdId) return null;
          return transaction(householdId, (tables) => {
            const article = tables.articles?.[articleId];
            if (!article || (areaId !== null && !tables.areas?.[areaId])) return [tables, null];
            return [
              withRow(tables, 'articles', { ...article, area_id: areaId }),
              { article_id: articleId, area_id: areaId },
            ];
          });
        }),

      clearCheckedItems: (requestedHouseholdId) =>
        run(userId, 'clear_checked_items', () => {
          const householdId = memberOf(userId, requestedHouseholdId);
          return transaction(householdId, (tables) => {
            const checked = Object.values(tables.shopping_items ?? {}).filter(
              (item) => item.checked === true,
            );
            const cleared = checked.map((item) => ({
              item,
              contributions: Object.values(tables.shopping_contributions ?? {}).filter(
                (contribution) => contribution.item_id === item.id,
              ),
            }));
            assertRestorableSize(cleared);
            return [
              withoutRows(
                tables,
                'shopping_items',
                checked.map((item) => item.id),
              ),
              cleared,
            ];
          });
        }),

      clearShoppingList: (requestedHouseholdId) =>
        run(userId, 'clear_shopping_list', () => {
          const householdId = memberOf(userId, requestedHouseholdId);
          return transaction(householdId, (tables) => {
            const oldestFirst = (a: Row, b: Row) => newestFirst(b, a);
            const items = Object.values(tables.shopping_items ?? {}).sort(oldestFirst);
            const cleared = items.map((item) => ({
              item,
              contributions: Object.values(tables.shopping_contributions ?? {})
                .filter((contribution) => contribution.item_id === item.id)
                .sort(oldestFirst),
            }));
            assertRestorableSize(cleared);
            return [
              withoutRows(
                tables,
                'shopping_items',
                items.map((item) => item.id),
              ),
              cleared,
            ];
          });
        }),

      adjustItemCount: (itemId, delta) =>
        run(userId, 'adjust_item_count', () => {
          if (!Number.isInteger(delta) || delta === 0 || delta < -99 || delta > 99) {
            throw reject('invalid_value');
          }
          const householdId = locate(userId, 'shopping_items', itemId);
          if (!householdId) return null;
          return AdjustResultSchema.parse(
            transaction(householdId, (tables) => adjustCount(tables, itemId, delta)),
          );
        }),

      restoreClearedItems: (requestedHouseholdId, items) =>
        run(userId, 'restore_cleared_items', () => {
          const householdId = memberOf(userId, requestedHouseholdId);
          assertRestorableSize(items);
          return transaction(householdId, (tables) => restoreItemsInto(tables, householdId, items));
        }),

      removeContributions: (ids) =>
        run(userId, 'remove_contributions', () => {
          if (ids.length > 1000) throw reject('too_many_changes');
          let removed = 0;
          for (const householdId of householdsOf(userId)) {
            const mineIds = ids.filter((id) => data.get(householdId)?.shopping_contributions?.[id]);
            if (mineIds.length === 0) continue;
            removed += transaction(householdId, (tables) =>
              removeContributionRows(tables, mineIds),
            );
          }
          return removed;
        }),

      setManualAmount: (itemId, amount) =>
        run(userId, 'set_manual_amount', () => {
          const { count, qty } = amount;
          const unit = amount.unit?.trim() || undefined;
          if (
            (count !== undefined && qty !== undefined) ||
            (count !== undefined && !(Number.isInteger(count) && count >= 1 && count <= 10000)) ||
            (qty !== undefined && !(qty > 0 && qty <= 1_000_000)) ||
            (unit !== undefined && (qty === undefined || unit.length > 20))
          ) {
            throw reject('invalid_value');
          }
          const householdId = locate(userId, 'shopping_items', itemId);
          if (!householdId) return null;
          return ManualAmountResultSchema.parse(
            transaction(householdId, (tables) => {
              const item = tables.shopping_items?.[itemId];
              if (!item) return [tables, null];
              const oldestFirst = (a: Row, b: Row) => newestFirst(b, a);
              const own = Object.values(tables.shopping_contributions ?? {})
                .filter((row) => row.item_id === itemId)
                .sort(oldestFirst);
              const manual = own.filter(isManual);
              let next = tables;
              let keptId: string | undefined;
              if (count !== undefined || qty !== undefined) {
                const first = manual[0];
                keptId = first?.id ?? crypto.randomUUID();
                next = withRow(next, 'shopping_contributions', {
                  ...(first ?? {
                    id: keptId,
                    item_id: itemId,
                    source: { kind: 'manual' },
                    note: null,
                  }),
                  count: count ?? null,
                  qty: qty ?? null,
                  unit: unit ?? null,
                });
              }
              next = withoutRows(
                next,
                'shopping_contributions',
                manual.filter((row) => row.id !== keptId).map((row) => row.id),
              );
              const remains = Object.values(next.shopping_contributions ?? {}).some(
                (row) => row.item_id === itemId,
              );
              if (remains) return [next, { item_id: itemId, removed: false }];
              return [
                withoutRows(next, 'shopping_items', [itemId]),
                { item_id: itemId, removed: true, item, contributions: own },
              ];
            }),
          );
        }),

      removeItemContributions: (itemId, ids) =>
        run(userId, 'remove_item_contributions', () => {
          if (ids.length === 0) throw reject('invalid_value');
          if (ids.length > 1000) throw reject('too_many_changes');
          const householdId = locate(userId, 'shopping_items', itemId);
          if (!householdId) return null;
          return transaction(householdId, (tables): [TableRows, ClearedItems | null] => {
            const item = tables.shopping_items?.[itemId];
            if (!item) return [tables, null];
            const removed = Object.values(tables.shopping_contributions ?? {})
              .filter((row) => row.item_id === itemId && ids.includes(row.id))
              .sort((a, b) => newestFirst(b, a));
            if (removed.length === 0) return [tables, []];
            let next = withoutRows(
              tables,
              'shopping_contributions',
              removed.map((row) => row.id),
            );
            const remains = Object.values(next.shopping_contributions ?? {}).some(
              (row) => row.item_id === itemId,
            );
            if (!remains) next = withoutRows(next, 'shopping_items', [itemId]);
            return [next, [{ item, contributions: removed }]];
          });
        }),

      createStore: (requestedHouseholdId, storeId, name, copyFrom) =>
        run(userId, 'create_store', () => {
          const householdId = memberOf(userId, requestedHouseholdId);
          transaction(householdId, (tables) => {
            const source = copyFrom === null ? undefined : tables.stores?.[copyFrom];
            if (copyFrom !== null && !source) {
              throw new TransportError('permanent', 'store_not_found', 500);
            }
            const bySort = Object.values(tables.areas ?? {})
              .sort((a, b) => Number(a.sort ?? 0) - Number(b.sort ?? 0) || a.id.localeCompare(b.id))
              .map((area) => area.id);
            const row: Row = {
              id: storeId,
              name: name.trim(),
              area_order: source
                ? Array.isArray(source.area_order)
                  ? [...source.area_order]
                  : []
                : bySort,
              hidden_area_ids: Array.isArray(source?.hidden_area_ids)
                ? [...source.hidden_area_ids]
                : [],
            };
            checkRow(householdId, 'stores', row, tables);
            return [withRow(tables, 'stores', row), undefined];
          });
        }),

      deleteArticle: (articleId) =>
        run(userId, 'delete_article', () => {
          const householdId = locate(userId, 'articles', articleId);
          if (!householdId) throw new TransportError('permanent', 'article_not_found', 500);
          return transaction(householdId, (tables) => {
            const article = tables.articles?.[articleId];
            if (!article) throw new TransportError('permanent', 'article_not_found', 500);
            const inRecipe = Object.values(tables.recipes ?? {}).some(
              (recipe) =>
                Array.isArray(recipe.ingredients) &&
                (recipe.ingredients as { articleId?: unknown }[]).some(
                  (ingredient) => ingredient.articleId === articleId,
                ),
            );
            const items = Object.values(tables.shopping_items ?? {}).filter(
              (item) => item.article_id === articleId,
            );
            if (inRecipe || items.some((item) => item.checked !== true)) {
              throw reject('article_in_use');
            }
            const withoutItems = withoutRows(
              tables,
              'shopping_items',
              items.map((item) => item.id),
            );
            return [withoutRows(withoutItems, 'articles', [articleId]), { ...article }];
          });
        }),

      mergeArticles: (sourceId, targetId) =>
        run(userId, 'merge_articles', () => {
          if (!sourceId || !targetId || sourceId === targetId) throw reject('invalid_value');
          const householdId = locate(userId, 'articles', sourceId);
          const notFound = () => new TransportError('permanent', 'article_not_found', 500);
          if (!householdId || !data.get(householdId)?.articles?.[targetId]) throw notFound();
          let replaced: { from: string; to: string } | undefined;
          const result = transaction(householdId, (before) => {
            const source = before.articles?.[sourceId];
            const target = before.articles?.[targetId];
            if (!source || !target) throw notFound();
            let tables = before;
            // 1. Recipes.
            let recipes = 0;
            for (const recipe of Object.values(tables.recipes ?? {})) {
              const ingredients = Array.isArray(recipe.ingredients)
                ? (recipe.ingredients as Record<string, unknown>[])
                : [];
              if (!ingredients.some((ingredient) => ingredient.articleId === sourceId)) continue;
              recipes += 1;
              tables = withRow(tables, 'recipes', {
                ...recipe,
                ingredients: ingredients.map((ingredient) =>
                  ingredient.articleId === sourceId
                    ? { ...ingredient, articleId: targetId }
                    : ingredient,
                ),
              });
            }
            // 2. The one item of the source (spec 0025): without an item of the target it moves;
            // else an open source brings its contributions (and reopens a checked target), a
            // checked one brings nothing, and the source's item goes.
            let items = 0;
            const itemOf = (articleId: string) =>
              Object.values(tables.shopping_items ?? {}).find(
                (item) => item.article_id === articleId,
              );
            const sourceItem = itemOf(sourceId);
            const targetItem = itemOf(targetId);
            if (sourceItem && !targetItem) {
              tables = withRow(tables, 'shopping_items', { ...sourceItem, article_id: targetId });
              items = 1;
            } else if (sourceItem && targetItem) {
              if (sourceItem.checked !== true) {
                if (targetItem.checked === true) tables = reopened(tables, targetItem);
                for (const row of Object.values(tables.shopping_contributions ?? {})) {
                  if (row.item_id === sourceItem.id) {
                    tables = withRow(tables, 'shopping_contributions', {
                      ...row,
                      item_id: targetItem.id,
                    });
                  }
                }
              }
              tables = withoutRows(tables, 'shopping_items', [sourceItem.id]);
              replaced = { from: sourceItem.id, to: targetItem.id };
              items = 1;
            }
            // 2b. The Dauerposten of the source to the target when it has none (spec 0060, AC-012).
            const recurringOf = (articleId: string) =>
              Object.values(tables.recurring_items ?? {}).find(
                (row) => row.article_id === articleId,
              );
            const sourceRecurring = recurringOf(sourceId);
            if (sourceRecurring && !recurringOf(targetId)) {
              tables = withRow(tables, 'recurring_items', {
                ...sourceRecurring,
                article_id: targetId,
              });
            }
            // 6. Names of the source as synonyms of the target, without duplicate keys.
            const synonyms: string[] = [];
            const keys: string[] = [];
            const pairs = (row: Row): [string, string][] =>
              (Array.isArray(row.synonyms) ? row.synonyms.map(String) : []).map(
                (synonym, index) => [synonym, keysOf(row)[index] ?? ''],
              );
            for (const [synonym, key] of [
              ...pairs(target),
              [String(source.name), String(source.name_key)] as [string, string],
              ...pairs(source),
            ]) {
              if (key === '' || key === target.name_key || keys.includes(key)) continue;
              synonyms.push(synonym);
              keys.push(key);
            }
            if (
              synonyms.length > MAX_SYNONYMS ||
              totalLength(synonyms) > MAX_SYNONYMS_LENGTH ||
              totalLength(keys) > MAX_SYNONYMS_LENGTH
            ) {
              throw reject('too_many_synonyms');
            }
            // 4. and 5.: empty values of the target filled, the source deleted.
            tables = withoutRows(tables, 'articles', [sourceId]);
            tables = withRow(tables, 'articles', {
              ...target,
              area_id: target.area_id ?? source.area_id ?? null,
              diet: target.diet === 'unknown' ? source.diet : target.diet,
              default_shopping_rule:
                target.default_shopping_rule ?? source.default_shopping_rule ?? null,
              needs_review: false,
              synonyms,
              synonym_keys: keys,
            });
            return [tables, { recipes, items }];
          });
          if (replaced) {
            const { from, to } = replaced;
            deletedRecords = deletedRecords.map((deletion) =>
              deletion.householdId === householdId &&
              deletion.table === 'shopping_items' &&
              deletion.id === from &&
              deletion.replacedBy === undefined
                ? { ...deletion, replacedBy: to }
                : deletion,
            );
          }
          return result;
        }),

      deleteRecipe: (recipeId, today, withList) =>
        run(userId, 'delete_recipe', () =>
          deleteRecipe(userId, recipeId, today, withList === true),
        ),
      restoreRecipe: (recipeId) =>
        run(userId, 'restore_recipe', () => restoreRecipe(userId, recipeId)),
      deleteRestaurant: (restaurantId, today) =>
        run(userId, 'delete_restaurant', () =>
          deletePlace(userId, 'restaurant', restaurantId, today),
        ),
      restoreRestaurant: (restaurantId) =>
        run(userId, 'restore_restaurant', () => restorePlace(userId, 'restaurant', restaurantId)),
      deleteActivity: (activityId, today) =>
        run(userId, 'delete_activity', () => deletePlace(userId, 'activity', activityId, today)),
      restoreActivity: (activityId) =>
        run(userId, 'restore_activity', () => restorePlace(userId, 'activity', activityId)),
      deleteChore: (choreId) => run(userId, 'delete_chore', () => deleteChore(userId, choreId)),
      restoreChore: (choreId) => run(userId, 'restore_chore', () => restoreChore(userId, choreId)),

      mergeAreas: (sourceId, targetId) =>
        run(userId, 'merge_areas', () => {
          if (!sourceId || !targetId || sourceId === targetId) throw reject('invalid_value');
          const householdId = locate(userId, 'areas', sourceId);
          const notFound = () => new TransportError('permanent', 'area_not_found', 500);
          if (!householdId || !data.get(householdId)?.areas?.[targetId]) throw notFound();
          return transaction(householdId, (before) => {
            let tables = before;
            let moved = 0;
            for (const article of Object.values(tables.articles ?? {})) {
              if (article.area_id !== sourceId) continue;
              tables = withRow(tables, 'articles', { ...article, area_id: targetId });
              moved += 1;
            }
            for (const store of Object.values(tables.stores ?? {})) {
              const order = Array.isArray(store.area_order) ? store.area_order.map(String) : [];
              const hidden = Array.isArray(store.hidden_area_ids)
                ? store.hidden_area_ids.map(String)
                : [];
              if (!order.includes(sourceId) && !hidden.includes(sourceId)) continue;
              tables = withRow(tables, 'stores', {
                ...store,
                area_order: order.filter((id) => id !== sourceId),
                hidden_area_ids: hidden.filter((id) => id !== sourceId),
              });
            }
            return [withoutRows(tables, 'areas', [sourceId]), moved];
          });
        }),

      setRecipeFavorite: (recipeId, favorite) =>
        run(userId, 'set_recipe_favorite', () =>
          setMemberRow(
            userId,
            'recipe_favorites',
            'recipes',
            recipeId,
            'recipe_not_found',
            favorite ? {} : undefined,
          ),
        ),
      setRecipeRating: (recipeId, stars) =>
        run(userId, 'set_recipe_rating', () =>
          setMemberRow(
            userId,
            'recipe_ratings',
            'recipes',
            recipeId,
            'recipe_not_found',
            rating(stars),
          ),
        ),
      setRestaurantFavorite: (restaurantId, favorite) =>
        run(userId, 'set_restaurant_favorite', () =>
          setMemberRow(
            userId,
            'restaurant_favorites',
            'restaurants',
            restaurantId,
            'restaurant_not_found',
            favorite ? {} : undefined,
          ),
        ),
      setRestaurantRating: (restaurantId, stars) =>
        run(userId, 'set_restaurant_rating', () =>
          setMemberRow(
            userId,
            'restaurant_ratings',
            'restaurants',
            restaurantId,
            'restaurant_not_found',
            rating(stars),
          ),
        ),
      setActivityFavorite: (activityId, favorite) =>
        run(userId, 'set_activity_favorite', () =>
          setMemberRow(
            userId,
            'activity_favorites',
            'activities',
            activityId,
            'activity_not_found',
            favorite ? {} : undefined,
          ),
        ),
      setActivityRating: (activityId, stars) =>
        run(userId, 'set_activity_rating', () =>
          setMemberRow(
            userId,
            'activity_ratings',
            'activities',
            activityId,
            'activity_not_found',
            rating(stars),
          ),
        ),
      setFeedbackVote: (feedbackId, voted) =>
        run(userId, 'set_feedback_vote', () =>
          setMemberRow(
            userId,
            'feedback_votes',
            'feedback',
            feedbackId,
            'feedback_not_found',
            voted ? {} : undefined,
          ),
        ),

      createHousehold: (name) =>
        run(userId, 'create_household', () => {
          const trimmed = name.trim();
          if (!trimmed || trimmed.length > 80) throw reject('invalid_name');
          const id = crypto.randomUUID();
          const time = now();
          households.set(id, {
            id,
            name: trimmed,
            timezone: 'Europe/Berlin',
            meal_slots: [
              { id: crypto.randomUUID(), name: 'Vormittag', sort: 0 },
              { id: crypto.randomUUID(), name: 'Mittag', sort: 1 },
              { id: crypto.randomUUID(), name: 'Abend', sort: 2 },
            ],
            default_store_id: null,
            created_at: time,
            updated_at: time,
          });
          members.push({
            household_id: id,
            profile_id: userId,
            created_at: time,
            updated_at: time,
          });
          createNotificationSettings(id, userId);
          // households_seed_activity_kinds (spec 0041, REQ-001).
          transaction(id, (tables) => [
            withRows(
              tables,
              'activity_kinds',
              DEFAULT_ACTIVITY_KINDS.map((kind) => ({
                id: crypto.randomUUID(),
                name: kind.name,
                name_key: normalizeText(kind.name),
                icon: kind.icon,
              })),
            ),
            undefined,
          ]);
          seedSportCatalog(id);
          return id;
        }),

      inviteMember: (householdId, email) =>
        run(userId, 'invite_member', () => {
          if (!isMember(userId, householdId))
            throw new TransportError('permanent', 'not_member', 403);
          if (ownerOf(householdId) !== userId)
            throw new TransportError('permanent', 'not_owner', 403);
          const address = email.trim().toLowerCase();
          if (!/^[^@\s]+@[^@\s.]+(\.[^@\s.]+)+$/.test(address)) throw reject('invalid_email');
          const already = members.some(
            (m) =>
              m.household_id === householdId &&
              profiles.get(String(m.profile_id))?.email === address,
          );
          if (already) throw new TransportError('permanent', 'already_member', 409);
          const time = now();
          const id = crypto.randomUUID();
          invitations.push({
            id,
            household_id: householdId,
            email: address,
            invited_by: userId,
            created_at: time,
            updated_at: time,
          });
          notify(householdId);
          return id;
        }),

      acceptInvitation: (invitationId) =>
        run(userId, 'accept_invitation', () => {
          const email = profiles.get(userId)?.email;
          const invitation = invitations.find(
            (candidate) => candidate.id === invitationId && candidate.email === email,
          );
          if (!invitation) throw new TransportError('permanent', 'invitation_not_found', 404);
          // Spec 0027, Decision 1: accepting deletes the invitation.
          const time = now();
          invitations = invitations.filter((candidate) => candidate !== invitation);
          const householdId = String(invitation.household_id);
          members.push({
            household_id: householdId,
            profile_id: userId,
            created_at: time,
            updated_at: time,
          });
          createNotificationSettings(householdId, userId);
          notify(householdId);
          return householdId;
        }),

      declineInvitation: (invitationId) =>
        run(userId, 'decline_invitation', () => {
          const email = profiles.get(userId)?.email;
          const before = invitations.length;
          invitations = invitations.filter(
            (candidate) => !(candidate.id === invitationId && candidate.email === email),
          );
          if (invitations.length === before) {
            throw new TransportError('permanent', 'invitation_not_found', 404);
          }
        }),

      removeMember: (householdId, profileId) =>
        run(userId, 'remove_member', () => {
          if (!isMember(userId, householdId))
            throw new TransportError('permanent', 'not_member', 403);
          if (profileId !== userId && ownerOf(householdId) !== userId)
            throw new TransportError('permanent', 'not_owner', 403);
          if (!isMember(profileId, householdId)) {
            throw new TransportError('permanent', 'member_not_found', 404);
          }
          if (members.filter((m) => m.household_id === householdId).length === 1) {
            throw new TransportError('permanent', 'last_member', 400);
          }
          endMembership(householdId, profileId);
          notify(householdId);
        }),

      withdrawInvitation: (invitationId) =>
        run(userId, 'withdraw_invitation', () => {
          requireUser(userId);
          const invitation = invitations.find(
            (candidate) =>
              candidate.id === invitationId && isMember(userId, String(candidate.household_id)),
          );
          if (!invitation) throw new TransportError('permanent', 'invitation_not_found', 404);
          invitations = invitations.filter((candidate) => candidate !== invitation);
          notify(String(invitation.household_id));
        }),

      updateProfile: (profile) =>
        run(userId, 'update_profile', () => {
          requireUser(userId);
          const name = profile.name.trim();
          if (!name || [...name].length > 80) throw reject('invalid_name');
          if (!PROFILE_COLORS.some((color) => color.hex === profile.color)) {
            throw reject('invalid_color');
          }
          if (!['vegan', 'vegetarian', 'flexible'].includes(profile.dietPreference)) {
            throw reject('invalid_diet');
          }
          const keys = profile.dislikes.map((dislike) => dislike.toLowerCase());
          const dislikesValid =
            profile.dislikes.length <= 50 &&
            new Set(keys).size === keys.length &&
            profile.dislikes.every(
              (dislike) =>
                dislike === dislike.trim() && [...dislike].length >= 1 && [...dislike].length <= 40,
            );
          if (!dislikesValid) throw reject('invalid_dislikes');
          const current = profiles.get(userId);
          if (!current) throw new TransportError('permanent', 'not_authenticated', 401);
          profiles.set(userId, {
            ...current,
            name,
            color: profile.color,
            diet_preference: profile.dietPreference,
            dislikes: [...profile.dislikes],
            updated_at: now(),
          });
          for (const householdId of householdsOf(userId)) notify(householdId);
        }),

      setSportColor: (householdId, color) =>
        run(userId, 'set_sport_color', () => {
          requireUser(userId);
          if (color !== null && !isSportColor(color)) throw reject('invalid_color');
          const own = members.find(
            (member) => member.household_id === householdId && member.profile_id === userId,
          );
          if (!own) throw new TransportError('permanent', 'not_member', 403);
          members = members.map((member) =>
            member === own ? { ...member, sport_color: color, updated_at: now() } : member,
          );
          notify(householdId);
        }),

      // Spec 0134: like private.set_equipment_photos — members only, the row locked, both
      // columns set, the previous paths returned.
      setEquipmentPhotos: (householdId, equipmentId, imagePath, sourcePhotoPath) =>
        run(userId, 'set_equipment_photos', () => {
          requireUser(userId);
          if (!isMember(userId, householdId)) {
            throw new TransportError('permanent', 'not_member', 403);
          }
          return transaction(householdId, (tables) => {
            const device = tables.equipment?.[equipmentId];
            if (!device) throw new TransportError('permanent', 'row_not_found', 404);
            const row = { ...device, image_path: imagePath, source_photo_path: sourcePhotoPath };
            checkRow(householdId, 'equipment', row, tables);
            const previous = {
              image_path: typeof device.image_path === 'string' ? device.image_path : null,
              source_photo_path:
                typeof device.source_photo_path === 'string' ? device.source_photo_path : null,
            };
            return [withRow(tables, 'equipment', withDbTimes('equipment', row)), previous];
          });
        }),

      // Spec 0135: like private.add_workout_capture_photos — members only, not at a former
      // member's training, each path once in the training's own folder, at most 10.
      addWorkoutCapturePhotos: (householdId, workoutId, paths) =>
        run(userId, 'add_workout_capture_photos', () => {
          requireUser(userId);
          if (!isMember(userId, householdId)) {
            throw new TransportError('permanent', 'not_member', 403);
          }
          if (paths.length === 0) throw new TransportError('permanent', 'invalid_paths', 400);
          return transaction(householdId, (tables) => {
            const workout = tables.workouts?.[workoutId];
            if (!workout) throw new TransportError('permanent', 'row_not_found', 404);
            if (workout.member_id == null) {
              throw new TransportError('permanent', 'workout_member_left', 400);
            }
            const photos = Array.isArray(workout.capture_photos)
              ? workout.capture_photos.map(String)
              : [];
            for (const path of paths) if (!photos.includes(path)) photos.push(path);
            const owner = { householdId, id: workoutId };
            if (
              photos.length > WORKOUT_CAPTURE_PHOTOS_MAX ||
              !photos.every((path) => isCapturePhotoPath(path, owner))
            ) {
              throw new TransportError('permanent', '23514', 400);
            }
            const row = { ...workout, capture_photos: photos };
            return [withRow(tables, 'workouts', withDbTimes('workouts', row)), photos];
          });
        }),

      beginHouseholdDeletion: (householdId) =>
        run(userId, 'begin_household_deletion', () => {
          requireUser(userId);
          if (!isMember(userId, householdId)) {
            throw new TransportError('permanent', 'not_member', 403);
          }
          if (memberIdsOf(householdId).length > 1) throw reject('not_last_member');
          // Closed for new members before the photos go (security check 22.11.2026).
          invitations = invitations.filter((invitation) => invitation.household_id !== householdId);
          return [
            ...[...media.keys()].filter((path) => mediaHousehold(userId, path) === householdId),
            ...[...videos.keys()].filter((path) => videoHousehold(userId, path) === householdId),
            ...[...documents.keys()].filter(
              (path) => documentHousehold(userId, path) === householdId,
            ),
          ].sort();
        }),

      deleteHousehold: (householdId) =>
        run(userId, 'delete_household', () => {
          requireUser(userId);
          if (!isMember(userId, householdId)) {
            throw new TransportError('permanent', 'not_member', 403);
          }
          if (memberIdsOf(householdId).length > 1) throw reject('not_last_member');
          if (
            [...media.keys(), ...videos.keys(), ...documents.keys()].some((path) =>
              path.startsWith(`${householdId}/`),
            )
          ) {
            throw reject('media_remaining');
          }
          // Spec 0066, REQ-010: the KI-Agent chats are deleted through ai-agent first.
          if (Object.keys(data.get(householdId)?.ai_chats ?? {}).length > 0) {
            throw reject('ai_chats_remaining');
          }
          // One transaction with the cascade: rows, members, invitations, tombstones.
          households.delete(householdId);
          members = members.filter((member) => member.household_id !== householdId);
          invitations = invitations.filter((invitation) => invitation.household_id !== householdId);
          data.delete(householdId);
          deletedRecords = deletedRecords.filter(
            (tombstone) => tombstone.householdId !== householdId,
          );
          for (const [key, deletion] of deletions) {
            if (deletion.householdId === householdId) deletions.delete(key);
          }
          notify(householdId);
        }),

      deleteAccount: (expectedProfileId) =>
        run(userId, 'delete_account', () => {
          if (expectedProfileId !== userId)
            throw new TransportError('permanent', 'wrong_person', 403);
          const mine = members.filter((m) => m.profile_id === userId).map((m) => m.household_id);
          const ids = mine.map(String);
          if (ids.some((id) => memberIdsOf(id).length === 1)) throw reject('household_remaining');
          const chatLeft = ids.some((id) =>
            Object.values(data.get(id)?.ai_chats ?? {}).some((row) => row.created_by === userId),
          );
          if (chatLeft) throw reject('ai_chats_remaining');
          for (const id of ids) {
            transaction(id, (tables) => {
              let next = tables;
              for (const table of ['workouts', 'weight_entries', 'body_profiles', 'sport_goals']) {
                const own = Object.values(next[table] ?? {}).filter(
                  (row) => row.member_id === userId,
                );
                next = withoutRows(
                  next,
                  table,
                  own.map((row) => row.id),
                );
              }
              return [next, undefined];
            });
            endMembership(id, userId);
            notify(id);
          }
          const email = profiles.get(userId)?.email;
          invitations = invitations.filter((invitation) => invitation.email !== email);
          for (const [key, deletion] of deletions) {
            if (deletion.deletedBy === userId) deletions.delete(key);
          }
          profiles.delete(userId);
        }),

      acknowledgeNotices: (householdId, keys) =>
        run(userId, 'acknowledge_notices', () => acknowledgeNotices(userId, householdId, keys)),

      setAppView: (view) => run(userId, 'set_app_view', () => setAppView(userId, view)),

      resolveMapsLink: (url) =>
        run(userId, 'resolve-maps-link', () => {
          const reply = mapsLinks.get(url);
          if (!reply) throw new TransportError('permanent', 'not_a_maps_link', 422);
          return reply;
        }),
      fetchImage: (request) =>
        run(userId, 'fetch-image', () => {
          requireUser(userId);
          if (!isMember(userId, request.householdId))
            throw new TransportError('permanent', 'forbidden', 403);
          const image = imageAddresses.get(request.url);
          if (!image) throw new TransportError('permanent', 'not_an_image', 422);
          return image;
        }),
      fetchVideo: (request) => run(userId, 'fetch-video', () => fetchVideo(userId, request)),
      setRecipeVideoPoster: (householdId, recipeId, path, poster) =>
        run(userId, 'set_recipe_video_poster', () =>
          changeVideos(
            userId,
            householdId,
            recipeId,
            (list, recipe) =>
              list.some((video) => video.path === path && video.poster === undefined) &&
              recipe.photo_path !== poster &&
              !list.some((video) => video.poster === poster)
                ? [list.map((video) => (video.path === path ? { ...video, poster } : video)), true]
                : [undefined, false],
            false,
          ),
        ),
      removeRecipeVideo: (householdId, recipeId, path) =>
        run(userId, 'remove_recipe_video', () =>
          changeVideos<VideoEntry | null>(
            userId,
            householdId,
            recipeId,
            (list) => {
              const removed = list.find((video) => video.path === path);
              if (!removed) return [undefined, null];
              return [list.filter((video) => video !== removed), removed];
            },
            null,
          ),
        ),
      setVisitRating: (entryId, stars, target, comment) =>
        run(userId, 'set_visit_rating', () =>
          snapshotOnFailure(() => {
            setVisitRating(userId, entryId, stars, target);
            if (comment !== undefined && stars !== null) setVisitComment(userId, entryId, comment);
          }),
        ),
      setVisitComment: (entryId, comment) =>
        run(userId, 'set_visit_comment', () => setVisitComment(userId, entryId, comment)),
      attachEntryFile: (householdId, entryId, id, name) =>
        run(userId, 'attach_entry_file', () =>
          attachEntryFile(userId, householdId, entryId, id, name),
        ),
      removeEntryFile: (householdId, id) =>
        run(userId, 'remove_entry_file', () => removeEntryFile(userId, householdId, id)),
      setTripRating: (tripId, stars, comment) =>
        run(userId, 'set_trip_rating', () => setTripRating(userId, tripId, stars, comment)),
      setSavedPromptPin: (promptId, pinned) =>
        run(userId, 'set_saved_prompt_pin', () => setSavedPromptPin(userId, promptId, pinned)),
      rateOccurrence: (householdId, ops, entryId, stars, target, comment) =>
        run(userId, 'rate_occurrence', () =>
          snapshotOnFailure(() => {
            applyChanges(userId, householdId, ops);
            setVisitRating(userId, entryId, stars, target);
            if (comment !== undefined) setVisitComment(userId, entryId, comment);
          }),
        ),
      clearSelection: (householdId) =>
        run(userId, 'clear_selection', () => {
          requireUser(userId);
          if (!isMember(userId, householdId))
            throw new TransportError('permanent', 'not_member', 403);
          return transaction(householdId, (tables) => {
            const ids = Object.keys(tables.selection_items ?? {});
            return [withoutRows(tables, 'selection_items', ids), ids.length];
          });
        }),
      addRecipePhoto: (householdId, recipeId, path) =>
        run(userId, 'add_recipe_photo', () =>
          changePhotos(userId, householdId, recipeId, (photos, cover) =>
            photos.includes(path) || cover === path ? undefined : { photos: [...photos, path] },
          ),
        ),
      removeRecipePhoto: (householdId, recipeId, path) =>
        run(userId, 'remove_recipe_photo', () =>
          changePhotos(userId, householdId, recipeId, (photos) =>
            photos.includes(path)
              ? { photos: photos.filter((photo) => photo !== path) }
              : undefined,
          ),
        ),
      setRecipeCover: (householdId, recipeId, path) =>
        run(userId, 'set_recipe_cover', () =>
          changePhotos(userId, householdId, recipeId, (photos, cover) =>
            photos.includes(path)
              ? {
                  photo_path: path,
                  photos: cover
                    ? photos.map((photo) => (photo === path ? cover : photo))
                    : photos.filter((photo) => photo !== path),
                }
              : undefined,
          ),
        ),
      askAssistant: (request) =>
        run(userId, 'ai-assistant', () => {
          if (!ai.assistant) throw aiUnavailable();
          return ai.assistant(request);
        }),
      aiSearch: (request) =>
        run(userId, 'ai-search', () => {
          if (!ai.search) throw aiUnavailable();
          return ai.search(request);
        }),
      // Spec 0040: membership is checked like fetch-image; nothing is stored.
      aiRecipeDraft: (request) =>
        run(userId, 'ai-recipe-draft', () => {
          requireUser(userId);
          if (!isMember(userId, request.householdId))
            throw new TransportError('permanent', 'forbidden', 403);
          if (!ai.recipeDraft) throw aiUnavailable();
          return ai.recipeDraft(request);
        }),
      aiImage: (request) =>
        run(userId, 'ai-image', () => {
          requireUser(userId);
          if (!isMember(userId, request.householdId))
            throw new TransportError('permanent', 'forbidden', 403);
          if (!ai.image) throw aiUnavailable();
          return ai.image(request);
        }),
      aiEquipment: (request) =>
        run(userId, 'ai-equipment', () => {
          requireUser(userId);
          if (!isMember(userId, request.householdId))
            throw new TransportError('permanent', 'forbidden', 403);
          if (!ai.equipment) throw aiUnavailable();
          return ai.equipment(request);
        }),
      aiWorkoutCapture: (request) =>
        run(userId, 'ai-workout-capture', () => {
          requireUser(userId);
          if (!isMember(userId, request.householdId))
            throw new TransportError('permanent', 'forbidden', 403);
          if (!ai.workoutCapture) throw aiUnavailable();
          return ai.workoutCapture(request);
        }),
      searchIndex: (request) =>
        run(userId, 'search-embeddings', () => {
          requireUser(userId);
          if (!isMember(userId, request.householdId))
            throw new TransportError('permanent', 'forbidden', 403);
          return (
            ai.searchIndex?.(request) ?? {
              total: 0,
              current: 0,
              open: 0,
              running: 0,
              failed: 0,
              lastError: null,
              embedded: 0,
            }
          );
        }),
      webSearch: (request) =>
        run(userId, 'web-search', () => {
          requireUser(userId);
          if (!isMember(userId, request.householdId))
            throw new TransportError('permanent', 'forbidden', 403);
          if (!ai.webSearch) throw new TransportError('transient', 'search_unavailable', 503);
          return ai.webSearch(request);
        }),
      agentSend: (request) =>
        run(userId, 'ai-agent', () => {
          requireUser(userId);
          if (!isMember(userId, request.householdId))
            throw new TransportError('permanent', 'forbidden', 403);
          if (!ai.agent) throw aiUnavailable();
          const events = ai.agent(request);
          const created = events.find((event) => event.type === 'chat');
          if (created?.type === 'chat') {
            const before = data.get(request.householdId) ?? {};
            commit(
              request.householdId,
              before,
              withRow(before, 'ai_chats', {
                id: created.chatId,
                household_id: request.householdId,
                conversation_id: `conv_${created.chatId.replace(/-/g, '')}`,
                title: created.title,
                place_label: request.place.label,
                created_by: userId,
                response_ids: ['resp_fake'],
              }),
            );
          }
          const encoder = new TextEncoder();
          return new ReadableStream<Uint8Array>({
            start(stream) {
              for (const event of events) stream.enqueue(encoder.encode(sseData(event)));
              stream.close();
            },
          });
        }),
      agentLoad: (householdId, chatId) =>
        run(userId, 'ai-agent', () => {
          requireUser(userId);
          if (!isMember(userId, householdId) || !data.get(householdId)?.ai_chats?.[chatId])
            throw new TransportError('permanent', 'forbidden', 403);
          return { messages: ai.agentMessages ? ai.agentMessages(chatId) : [] };
        }),
      agentDelete: (householdId, chatId) =>
        run(userId, 'ai-agent', () => {
          requireUser(userId);
          if (!isMember(userId, householdId))
            throw new TransportError('permanent', 'forbidden', 403);
          const before = data.get(householdId) ?? {};
          const ids = chatId ? [chatId] : Object.keys(before.ai_chats ?? {});
          if (chatId && !before.ai_chats?.[chatId])
            throw new TransportError('permanent', 'forbidden', 403);
          commit(householdId, before, withoutRows(before, 'ai_chats', ids, false));
          return ids.length;
        }),
      agentStatus: (householdId, chatId) =>
        run(userId, 'ai-agent', () => {
          requireUser(userId);
          if (!isMember(userId, householdId) || !data.get(householdId)?.ai_chats?.[chatId])
            throw new TransportError('permanent', 'forbidden', 403);
          return ai.agentAnswering ? ai.agentAnswering(chatId) : false;
        }),
      agentStop: (householdId, chatId, answerId) =>
        run(userId, 'ai-agent', () => {
          requireUser(userId);
          if (!isMember(userId, householdId) || !data.get(householdId)?.ai_chats?.[chatId])
            throw new TransportError('permanent', 'forbidden', 403);
          return ai.agentStop ? ai.agentStop(chatId, answerId) : false;
        }),
      agentHandover: (householdId, chatId) =>
        run(userId, 'ai-agent', () => {
          requireUser(userId);
          const before = data.get(householdId) ?? {};
          if (!isMember(userId, householdId) || !before.ai_chats?.[chatId])
            throw new TransportError('permanent', 'forbidden', 403);
          if (!ai.agentHandover) throw aiUnavailable();
          const made = ai.agentHandover(chatId);
          commit(
            householdId,
            before,
            withRow(before, 'ai_chats', {
              id: made.chatId,
              household_id: householdId,
              conversation_id: `conv_${made.chatId.replace(/-/g, '')}`,
              title: made.title,
              place_label: 'Ohne Ort',
              created_by: userId,
              response_ids: [],
            }),
          );
          return made.chatId;
        }),
      agentHandoverEdit: (householdId, chatId, texts) =>
        run(userId, 'ai-agent', () => {
          requireUser(userId);
          if (!isMember(userId, householdId) || !data.get(householdId)?.ai_chats?.[chatId])
            throw new TransportError('permanent', 'forbidden', 403);
          if (!ai.agentHandoverEdit) throw aiUnavailable();
          return ai.agentHandoverEdit(chatId, texts);
        }),
      placePreview: (request) =>
        run(userId, 'web-search', () => {
          requireUser(userId);
          if (!isMember(userId, request.householdId))
            throw new TransportError('permanent', 'forbidden', 403);
          if (!ai.placePreview) throw aiUnavailable();
          return ai.placePreview(request);
        }),

      // The Storage API answers a refused request with its status (413, 415, 403, 409).
      uploadMedia: (path, photo) =>
        run(userId, 'storage_upload', () => {
          if (photo.type !== 'image/jpeg') {
            throw new TransportError('permanent', 'invalid_mime', 415);
          }
          if (photo.size > MEDIA_MAX_BYTES) throw new TransportError('permanent', 'too_large', 413);
          if (!mediaHousehold(userId, path)) {
            throw new TransportError('permanent', 'access_denied', 403);
          }
          if (media.has(path)) throw new TransportError('permanent', 'already_exists', 409);
          media.set(path, photo);
        }),
      downloadMedia: (path, signal) =>
        run(userId, 'storage_download', () => {
          if (signal?.aborted) throw new TransportError('transient', 'aborted', 0);
          const photo = mediaHousehold(userId, path) ? media.get(path) : undefined;
          if (!photo) throw new TransportError('permanent', 'not_found', 404);
          return photo;
        }),
      removeMedia: (paths) =>
        run(userId, 'storage_remove', () => {
          for (const path of paths) if (mediaHousehold(userId, path)) media.delete(path);
        }),
      downloadVideo: (path, signal) =>
        run(userId, 'storage_download', () => {
          if (signal?.aborted) throw new TransportError('transient', 'aborted', 0);
          const video = videoHousehold(userId, path) ? videos.get(path) : undefined;
          if (!video) throw new TransportError('permanent', 'not_found', 404);
          return video;
        }),
      removeVideos: (paths) =>
        run(userId, 'storage_remove', () => {
          for (const path of paths) if (videoHousehold(userId, path)) videos.delete(path);
        }),
      uploadDocument: (path, pdf) =>
        run(userId, 'storage_upload', () => {
          if (pdf.size > ENTRY_FILE_MAX_BYTES) {
            throw new TransportError('permanent', 'too_large', 413);
          }
          if (!documentHousehold(userId, path)) {
            throw new TransportError('permanent', 'access_denied', 403);
          }
          if (documents.has(path)) throw new TransportError('permanent', 'already_exists', 409);
          documents.set(path, pdf);
        }),
      downloadDocument: (path, signal) =>
        run(userId, 'storage_download', () => {
          if (signal?.aborted) throw new TransportError('transient', 'aborted', 0);
          const pdf = documentHousehold(userId, path) ? documents.get(path) : undefined;
          if (!pdf) throw new TransportError('permanent', 'not_found', 404);
          return pdf;
        }),
      removeDocuments: (paths) =>
        run(userId, 'storage_remove', () => {
          for (const path of paths) if (documentHousehold(userId, path)) documents.delete(path);
        }),

      syncPull: (request) =>
        run(userId, 'sync_pull', () => withCompositeIds(syncPull(userId, request))),

      subscribe: (householdId, onSignal) => {
        const listeners = subscribers.get(householdId) ?? new Set();
        subscribers.set(householdId, listeners);
        // Realtime authorises per message (RLS on realtime.messages): no signal for non-members.
        const listener = () => {
          if (isMember(userId, householdId)) onSignal();
        };
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    };
  }

  return {
    transport,
    calls,
    addProfile(profile) {
      const time = now();
      profiles.set(profile.id, {
        color: '#3E6C8E',
        diet_preference: 'flexible',
        dislikes: [],
        ...profile,
        email: profile.email.toLowerCase(),
        created_at: time,
        updated_at: time,
      });
    },
    addHousehold(household, memberIds) {
      const time = now();
      households.set(household.id, {
        meal_slots: [],
        default_store_id: null,
        timezone: 'Europe/Berlin',
        ...household,
        created_at: time,
        updated_at: time,
      });
      // In the given order, so the first one is the owner (spec 0042, REQ-005).
      for (const profileId of memberIds) {
        members.push({
          household_id: household.id,
          profile_id: profileId,
          created_at: now(),
          updated_at: time,
        });
        createNotificationSettings(household.id, profileId);
      }
    },
    insertRows(householdId, rows) {
      const before = data.get(householdId) ?? {};
      let after = before;
      for (const [table, list] of Object.entries(rows)) {
        const defaults =
          table === 'shopping_items'
            ? {
                checked: false,
                checked_at: null,
                checked_by: null,
                check_seq: 0,
                not_available: false,
              }
            : table === 'packing_items'
              ? OPEN_PACKING_ITEM
              : {};
        after = withRows(
          after,
          table,
          list.map((row) => ({ ...defaults, ...row })),
        );
      }
      commit(householdId, before, after);
    },
    deleteRow(householdId, table, id) {
      const before = data.get(householdId) ?? {};
      commit(householdId, before, withoutRows(before, table, [id], false));
    },
    rows: (householdId, table) => Object.values(data.get(householdId)?.[table] ?? {}),
    row: (householdId, table, id) => data.get(householdId)?.[table]?.[id],
    failNext(fn, error, options = {}) {
      failures.push({ fn, error, afterApply: options.afterApply ?? false });
    },
    setImageAddress(url, image) {
      imageAddresses.set(url, image);
    },
    setMapsLink(url, reply) {
      mapsLinks.set(url, reply);
    },
    setAi(next) {
      ai = next;
    },
    media: (path) => media.get(path),
    document: (path) => documents.get(path),
    setVideoAddress: (url, video, coverUrl) => {
      videoAddresses.set(url, coverUrl ? { video, coverUrl } : { video });
    },
    video: (path) => videos.get(path),
    purgeDeletionsBefore(before) {
      deletedRecords = deletedRecords.filter(
        (deletion) => compareTimestamps(deletion.deletedAt, before) >= 0,
      );
    },
  };
}
