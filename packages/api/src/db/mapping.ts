// Domain objects ⇄ database rows. Pure functions; no I/O.
//
// Rows use the database's snake_case columns; the jsonb columns of recipes keep the domain's
// camelCase objects (the edge functions read them that way). Per-member tables (favourites,
// ratings, votes) fold into `favoriteOf`, `ratings` and `votes`.
//
// Documented normalisations (a round trip is equal modulo these):
// - null in a row ⇄ undefined (missing) in the domain; `not_done` / `not_available` false ⇄
//   undefined.
// - A removed member (`done_by` / `author_id` null) becomes '' in the domain and null again.
// - `name_key` / `synonym_keys` (articles, activities) are always recomputed with `normalizeText`.
// - Spec 0037: `updated_at` of a recipe is `Recipe.updatedAt`, written back only to keep the local
//   view (NEVER_SENT_COLUMNS: a diff never sends it).
// - Columns the domain does not have are not written back: `updated_at`, `check_seq`,
//   `profiles.email`, and `created_at` of tables whose domain type has no `createdAt`.
// - Spec 0011: `updated_at` of a rating row is `ratedAt` of that member (and is written back only
//   to show a local rating at once; the RPCs never send it). The recorded state of a chore entry
//   (`prev_*`, only when `prev_recorded`) is `ChoreEvent.previous` and is never written back:
//   only complete_chore sets it.
// - Order: areas by `sort`; recipes, restaurants, activities and feedback newest first; chore
//   events by day, newest first; everything else in creation order. Ties keep the order of the
//   rows, rows without `created_at` (local, not yet on the server) count as newest.
// - A removed creator of an activity (`created_by` null) is simply unknown (undefined).
// - `pendingSync` is client-only: it is set from the offline queue, never stored.
// - Spec 0012: the packed state of a Packstück (`packed`, `packed_at`, `packed_by`, `pack_seq`) is
//   read and written to rows for the local view, but a diff never sends it (NEVER_SENT_COLUMNS):
//   only set_packing_items_packed and restore_packing_items write it. `per_day` of a Reisetasche
//   is a flag, `per_day_quantity` of a Packliste the quantity per day (`perDay` undefined = fixed). A removed person
//   (`member_id`, `packed_by` null) is undefined. The four packing tables keep creation order.
// - Spec 0009: `kind` other than 'collection' (or missing) is a recipe; a recipe without `course`
//   is "main" as before, a collection has none (null ⇄ undefined). Contained recipes
//   (`collection_recipes`) keep creation order; core orders them by `sort`.
// - Spec 0013: times of day are "HH:MM" in the domain and "HH:MM:SS" in the rows, as Postgres
//   returns a `time` (`due_time`, `starts_at`, `reminder_at`); the rows write them with ":00",
//   so a diff compares like with like. Of `notification_settings` only the signed-in member's row
//   is `notificationSettings` (RLS sends no other); spec 0051: only its `acknowledged_notices`
//   are read, so the setting columns dropped by spec 0053 do no harm in rows cached before.
// - Spec 0017: a reminder is the three columns `reminder_day_offset`, `reminder_at` ("HH:MM:SS"
//   like every time) and `reminder_text` ⇄ `MealPlanEntry.reminder` (none = all three null).
//   `households.timezone` is
//   `Household.timeZone`, read only: the rows never write it back.
// - Spec 0079: the stars of a plan entry (`visit_ratings`) fold into `MealPlanEntry.ratings`
//   (none = undefined); `from_entry_id` of a rating row is `ratedFrom` of that member. Both are
//   written only through their RPCs. Spec 0098: their `comment` is `MealPlanEntry.comments` (none
//   = undefined), written only through set_visit_comment.
// - Spec 0099: the stars and comments of a trip (`trip_ratings`) fold into `Trip.ratings` and
//   `Trip.comments` (none = undefined), written only through set_trip_rating.
// - Spec 0098: `item_comments` keep creation order; a removed author (`author_id` null) is ''.
// - Spec 0146: the pins of a saved prompt (`saved_prompt_pins`, only the member's own by RLS) fold
//   into `SavedPrompt.pins` (member id → `created_at`, none = undefined), written only through
//   set_saved_prompt_pin. A local pin carries its local time until the server's comes back.
// - Spec 0041: a symbol outside ACTIVITY_ICONS (the database refuses it) reads as none; a kind
//   without a valid one as the default. A rule the database would refuse makes its series
//   unreadable: such a series is left out. `remembered` missing reads as its default, on.
// - Spec 0111: a training (`workouts`) is the document of WorkoutSchema, with null for an empty
//   name, note or person (former member) both ways; exercises the cache cannot read show as none.
// - Spec 0130: Sportarten, Übungen and Geräte keep creation order (the app sorts). Keys the cache
//   does not know (Körperteil, Art, Erfassungsart, symbol, Grundform) read as none or the default;
//   `name_key` is recomputed; an empty `sport_keys` of an activity is undefined; a missing device
//   is undefined (null both ways).
// - Spec 0133: Körperprofile and Gewichtseinträge keep creation order; a person who left is null
//   both ways; a sex or experience the cache does not know reads as none, a missing switch as on.
// - Spec 0138: Ziele keep creation order; a shared goal and a person who left are null both ways; a
//   kind the cache does not know leaves the goal out, an unknown period or metric reads as none.
// - Spec 0142: Vorlagen keep creation order; a creator who left is null both ways; exercises the
//   cache cannot read become none (as a training's).
import {
  APP_VIEWS,
  compareTimestamps,
  normalizeText,
  isActivityIcon,
  SeriesRuleSchema,
  WorkoutExerciseSchema,
  ROUTES_MAX,
  WorkoutRouteSchema,
  WorkoutTrackSchema,
  type Activity,
  type ActivityIcon,
  type ActivityKind,
  type ActivitySeries,
  type ActivitySeriesException,
  type SeriesNote,
  type Area,
  type Article,
  type Chore,
  type ChorePostponed,
  type ChoreEvent,
  type CollectionRecipe,
  type FeedbackEntry,
  type Household,
  type ItemComment,
  type MealPlanEntry,
  type Member,
  type NotificationSettings,
  type PackingBag,
  type PackingBagItem,
  type PackingItem,
  type PackingListBag,
  type Recipe,
  type AiChat,
  type SavedPrompt,
  type RecurringItem,
  type SelectionItem,
  type RecurringRule,
  type Trip,
  type Restaurant,
  type Row,
  type ShoppingContribution,
  type ShoppingItem,
  type ShoppingRule,
  type ShoppingRun,
  type SmallRow,
  type Store,
  type TableRows,
  type TimeOfDay,
  type Workout,
  isBodyPart,
  isEquipmentKind,
  isExerciseLogType,
  isSportLogForm,
  SPORT_TYPES,
  type BodyPart,
  type Equipment,
  type Exercise,
  type SportIcon,
  type SportType,
  isExperience,
  isSex,
  type BodyProfile,
  type WeightEntry,
  isGoalKind,
  isGoalMetric,
  isGoalPeriod,
  type SportGoal,
  type WorkoutTemplate,
  type CircuitTemplate,
  CircuitConfigSchema,
  type EntryFile,
  sortEntryFiles,
} from '@housekeeping/core';
import { z } from 'zod';

import type { HouseholdData } from '../store';
import type { Database, Json, Tables } from './types.gen';

/** Rows per table, as written by `householdToRows`. */
export type HouseholdRows = Record<string, Row[]>;

type TableName = keyof Database['public']['Tables'];
/** A row as it may be cached: local inserts lack the server columns. */
type Cached<T extends TableName> = Partial<Tables<T>> & { id: string };

const opt = <T>(value: T | null | undefined): T | undefined => (value === null ? undefined : value);

/** The column default of `households.timezone`; every household row from the server has one. */
export const HOUSEHOLD_TIME_ZONE_DEFAULT = 'Europe/Berlin';

/** Domain jsonb values are plain JSON by construction (no functions, no dates). */
const json = (value: unknown): NonNullable<Json> => value as NonNullable<Json>;

/**
 * A recipe's videos (spec 0046): the server's check keeps them well formed; an entry a cache of an
 * older shape could hold without a path is dropped, so the gallery never shows a broken page.
 */
function videosOf(value: unknown): Recipe['videos'] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry: unknown) => {
    if (typeof entry !== 'object' || entry === null) return [];
    const { path, url, poster } = entry as Record<string, unknown>;
    if (typeof path !== 'string') return [];
    return [
      {
        path,
        ...(typeof url === 'string' ? { url } : {}),
        ...(typeof poster === 'string' ? { poster } : {}),
      },
    ];
  });
}

/** A recipe's further photos (spec 0071): strings only; an older cache without the column has []. */
function photosOf(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : [];
}

/** "19:00" → "19:00:00", the way Postgres returns a `time`. */
const toDbTime = (time: TimeOfDay): string => `${time}:00`;
/** "19:00:00" (or a local "19:00") → "19:00". */
const fromDbTime = (value: string | null | undefined): TimeOfDay | undefined =>
  typeof value === 'string' ? value.slice(0, 5) : undefined;

// ---------------------------------------------------------------------------------------------
// Domain → rows
// ---------------------------------------------------------------------------------------------

const rowCache = new WeakMap<object, { householdId: string; rows: HouseholdRows }>();

/** Rows of one domain object, cached per object so unchanged objects give the same rows. */
function rowsOf(householdId: string, entity: object, build: () => HouseholdRows): HouseholdRows {
  const hit = rowCache.get(entity);
  if (hit && hit.householdId === householdId) return hit.rows;
  const rows = build();
  rowCache.set(entity, { householdId, rows });
  return rows;
}

function memberRows(
  householdId: string,
  key: string,
  entityId: string,
  memberIds: readonly string[],
): Row[] {
  return memberIds.map((memberId) => ({
    id: `${entityId}:${memberId}`,
    household_id: householdId,
    [key]: entityId,
    member_id: memberId,
  }));
}

/**
 * Rating rows carry `updated_at` as the time of the rating (ratedAt), so a rating shows as given at
 * once (spec 0011, AC-020). Ratings go only through their RPCs; the column is never sent.
 */
function ratingRows(
  householdId: string,
  key: string,
  entityId: string,
  ratings: Record<string, number>,
  ratedAt: Record<string, string> | undefined,
  ratedFrom: Record<string, string> | undefined,
  comments?: Record<string, string>,
): Row[] {
  return Object.entries(ratings).map(([memberId, stars]) => {
    const at = ratedAt?.[memberId];
    return {
      id: `${entityId}:${memberId}`,
      household_id: householdId,
      [key]: entityId,
      member_id: memberId,
      stars,
      ...(ratedFrom?.[memberId] ? { from_entry_id: ratedFrom[memberId] } : {}),
      ...(comments ? { comment: comments[memberId] ?? null } : {}),
      ...(at ? { updated_at: at } : {}),
    };
  });
}

/** Spec 0098, 0099: the comment per member of rating rows; undefined without any. */
function commentsOf(ratings: Row[]): Record<string, string> | undefined {
  const entries = ratings.flatMap((rating) =>
    typeof rating.comment === 'string' ? [[String(rating.member_id), rating.comment]] : [],
  );
  return entries.length === 0 ? undefined : Object.fromEntries(entries);
}

/** The stars per member of rating rows. */
const starsOf = (ratings: Row[]): Record<string, number> =>
  Object.fromEntries(ratings.map((rating) => [String(rating.member_id), Number(rating.stars)]));

/** Spec 0079: the visit each rating was taken over from; undefined when all are set by hand. */
function ratedFromOf(ratings: Row[]): Record<string, string> | undefined {
  const entries = ratings.flatMap((rating) =>
    typeof rating.from_entry_id === 'string'
      ? [[String(rating.member_id), rating.from_entry_id]]
      : [],
  );
  return entries.length === 0 ? undefined : Object.fromEntries(entries);
}

/** ratedAt from `updated_at` of the rating rows; undefined without any. */
function ratedAtOf(ratings: Row[]): Record<string, string> | undefined {
  const entries = ratings.flatMap((rating) =>
    typeof rating.updated_at === 'string' ? [[String(rating.member_id), rating.updated_at]] : [],
  );
  return entries.length === 0 ? undefined : Object.fromEntries(entries);
}

function recipeRows(householdId: string, recipe: Recipe): HouseholdRows {
  return rowsOf(householdId, recipe, () => ({
    recipes: [
      {
        id: recipe.id,
        household_id: householdId,
        kind: recipe.kind,
        title: recipe.title,
        photo: recipe.photo ?? null,
        photo_path: recipe.photoPath ?? null,
        description: recipe.description ?? null,
        servings: recipe.servings,
        total_minutes: recipe.totalMinutes ?? null,
        // A collection is inserted with course null; the column's default is for recipes (E3).
        course: recipe.course ?? null,
        cuisine: recipe.cuisine ?? null,
        tags: recipe.tags,
        variants: json(recipe.variants),
        ingredients: json(recipe.ingredients),
        steps: json(recipe.steps),
        lead_time: recipe.leadTime ? json(recipe.leadTime) : null,
        notes: recipe.notes ?? null,
        last_cooked_on: recipe.lastCookedOn ?? null,
        cooked_count: recipe.cookedCount,
        links: json(recipe.links),
        videos: json(recipe.videos),
        photos: json(recipe.photos),
        ...(recipe.createdAt ? { created_at: recipe.createdAt } : {}),
        ...(recipe.updatedAt ? { updated_at: recipe.updatedAt } : {}),
      } satisfies Cached<'recipes'>,
    ],
    recipe_favorites: memberRows(householdId, 'recipe_id', recipe.id, recipe.favoriteOf),
    recipe_ratings: ratingRows(
      householdId,
      'recipe_id',
      recipe.id,
      recipe.ratings,
      recipe.ratedAt,
      recipe.ratedFrom,
    ),
  }));
}

function restaurantRows(householdId: string, restaurant: Restaurant): HouseholdRows {
  return rowsOf(householdId, restaurant, () => ({
    restaurants: [
      {
        id: restaurant.id,
        household_id: householdId,
        name: restaurant.name,
        address: restaurant.address ?? null,
        lat: restaurant.location?.lat ?? null,
        lng: restaurant.location?.lng ?? null,
        maps_url: restaurant.mapsUrl ?? null,
        cuisine: restaurant.cuisine ?? null,
        price_level: restaurant.priceLevel ?? null,
        tags: restaurant.tags,
        notes: restaurant.notes ?? null,
        website_url: restaurant.websiteUrl ?? null,
        photo_path: restaurant.photoPath ?? null,
        ...(restaurant.createdAt ? { created_at: restaurant.createdAt } : {}),
      } satisfies Cached<'restaurants'>,
    ],
    restaurant_favorites: memberRows(
      householdId,
      'restaurant_id',
      restaurant.id,
      restaurant.favoriteOf,
    ),
    restaurant_ratings: ratingRows(
      householdId,
      'restaurant_id',
      restaurant.id,
      restaurant.ratings,
      restaurant.ratedAt,
      restaurant.ratedFrom,
    ),
  }));
}

function activityRows(householdId: string, activity: Activity): HouseholdRows {
  return rowsOf(householdId, activity, () => ({
    activities: [
      {
        id: activity.id,
        household_id: householdId,
        name: activity.name,
        name_key: normalizeText(activity.name),
        description: activity.description ?? null,
        photo_path: activity.photoPath ?? null,
        place_name: activity.placeName ?? null,
        address: activity.address ?? null,
        lat: activity.location?.lat ?? null,
        lng: activity.location?.lng ?? null,
        maps_url: activity.mapsUrl ?? null,
        website_url: activity.websiteUrl ?? null,
        created_by: activity.createdBy ?? null,
        kind_id: activity.kindId ?? null,
        icon: activity.icon ?? null,
        remembered: activity.remembered,
        sport_keys: activity.sportKeys ?? [],
        ...(activity.createdAt ? { created_at: activity.createdAt } : {}),
      } satisfies Cached<'activities'>,
    ],
    activity_favorites: memberRows(householdId, 'activity_id', activity.id, activity.favoriteOf),
    activity_ratings: ratingRows(
      householdId,
      'activity_id',
      activity.id,
      activity.ratings,
      activity.ratedAt,
      activity.ratedFrom,
    ),
  }));
}

function feedbackRows(householdId: string, entry: FeedbackEntry): HouseholdRows {
  return rowsOf(householdId, entry, () => ({
    feedback: [
      {
        id: entry.id,
        household_id: householdId,
        kind: entry.kind,
        text: entry.text,
        status: entry.status,
        author_id: entry.authorId || null,
        screen: entry.screen ?? null,
        reason: entry.reason ?? null,
        spec_ref: entry.specRef ?? null,
        ...(entry.createdAt ? { created_at: entry.createdAt } : {}),
      } satisfies Cached<'feedback'>,
    ],
    feedback_votes: memberRows(householdId, 'feedback_id', entry.id, entry.votes),
  }));
}

function itemRows(householdId: string, item: ShoppingItem): HouseholdRows {
  return rowsOf(householdId, item, () => ({
    shopping_items: [
      {
        id: item.id,
        household_id: householdId,
        article_id: item.articleId,
        checked: item.checked,
        checked_at: item.checkedAt ?? null,
        checked_by: item.checkedBy ?? null,
        not_available: item.notAvailable ?? false,
        checked_on_list: item.checkedOnList ?? false,
        later_run_id: item.laterRunId ?? null,
        ...(item.createdAt ? { created_at: item.createdAt } : {}),
      } satisfies Cached<'shopping_items'>,
    ],
    shopping_contributions: item.contributions.map(
      (contribution) =>
        ({
          id: contribution.id,
          household_id: householdId,
          item_id: item.id,
          source: json(contribution.source),
          count: contribution.count ?? null,
          qty: contribution.qty ?? null,
          unit: contribution.unit ?? null,
          note: contribution.note ?? null,
        }) satisfies Cached<'shopping_contributions'>,
    ),
  }));
}

function single(table: string, householdId: string, entity: object, row: () => Row): HouseholdRows {
  return rowsOf(householdId, entity, () => ({ [table]: [row()] }));
}

const areaRow = (householdId: string, area: Area) =>
  single('areas', householdId, area, () => ({
    id: area.id,
    household_id: householdId,
    name: area.name,
    sort: area.sort,
  }));

const articleRow = (householdId: string, article: Article) =>
  single('articles', householdId, article, () => ({
    id: article.id,
    household_id: householdId,
    name: article.name,
    name_key: normalizeText(article.name),
    synonyms: article.synonyms,
    synonym_keys: article.synonyms.map(normalizeText),
    area_id: article.areaId ?? null,
    diet: article.diet,
    is_pantry: article.isPantry,
    default_shopping_rule: article.defaultShoppingRule ?? null,
    needs_review: article.needsReview,
    ...(article.createdAt ? { created_at: article.createdAt } : {}),
  }));

const storeRow = (householdId: string, store: Store) =>
  single('stores', householdId, store, () => ({
    id: store.id,
    household_id: householdId,
    name: store.name,
    area_order: store.areaOrder,
    hidden_area_ids: store.hiddenAreaIds,
    maps_url: store.mapsUrl ?? null,
  }));

const planRow = (householdId: string, entry: MealPlanEntry) =>
  rowsOf(householdId, entry, () => ({
    meal_plan_entries: [planEntryRow(householdId, entry)],
    visit_ratings: ratingRows(
      householdId,
      'entry_id',
      entry.id,
      entry.ratings ?? {},
      undefined,
      undefined,
      entry.comments ?? {},
    ),
    meal_plan_entry_files: (entry.files ?? []).map((file) => ({
      id: file.id,
      household_id: householdId,
      entry_id: entry.id,
      name: file.name,
      size_bytes: file.sizeBytes,
    })),
  }));

const itemCommentRow = (householdId: string, comment: ItemComment) =>
  single('item_comments', householdId, comment, () => ({
    id: comment.id,
    household_id: householdId,
    recipe_id: comment.recipeId ?? null,
    restaurant_id: comment.restaurantId ?? null,
    activity_id: comment.activityId ?? null,
    author_id: comment.authorId || null,
    text: comment.text,
    ...(comment.createdAt ? { created_at: comment.createdAt } : {}),
    ...(comment.updatedAt ? { updated_at: comment.updatedAt } : {}),
  }));

const planEntryRow = (householdId: string, entry: MealPlanEntry) =>
  ({
    id: entry.id,
    household_id: householdId,
    date: entry.date,
    slot_id: entry.slotId,
    kind: entry.kind,
    recipe_id: entry.recipeId ?? null,
    restaurant_id: entry.restaurantId ?? null,
    activity_id: entry.activityId ?? null,
    text: entry.text ?? null,
    note: entry.note ?? null,
    notes: entry.notes ?? null,
    leftovers_of_entry_id: entry.leftoversOfEntryId ?? null,
    eater_ids: entry.eaterIds,
    guests: entry.guests,
    portions: entry.portions,
    variants: json(entry.variants),
    cook_id: entry.cookId ?? null,
    sort: entry.sort,
    not_done: entry.notDone ?? false,
    starts_at: entry.startsAt === undefined ? null : toDbTime(entry.startsAt),
    ends_at: entry.endsAt === undefined ? null : toDbTime(entry.endsAt),
    reminder_day_offset: entry.reminder?.offsetDays ?? null,
    reminder_at: entry.reminder ? toDbTime(entry.reminder.at) : null,
    reminder_text: entry.reminder?.text ?? null,
  }) satisfies Row;

const activityKindRow = (householdId: string, kind: ActivityKind) =>
  single('activity_kinds', householdId, kind, () => ({
    id: kind.id,
    household_id: householdId,
    name: kind.name,
    name_key: normalizeText(kind.name),
    icon: kind.icon,
  }));

// Spec 0130: the sport catalogue. Sportarten are read only; their rows keep the local view equal.
const sportTypeRow = (householdId: string, sport: SportType) =>
  single('sport_types', householdId, sport, () => ({
    id: sport.id,
    household_id: householdId,
    key: sport.key,
    name: sport.name,
    icon: sport.icon,
    log_form: sport.logForm,
    sort: sport.sort,
  }));

const equipmentRow = (householdId: string, device: Equipment) =>
  single('equipment', householdId, device, () => ({
    id: device.id,
    household_id: householdId,
    name: device.name,
    name_key: normalizeText(device.name),
    aliases: [...device.aliases],
    kind: device.kind ?? null,
    body_parts: [...device.bodyParts],
  }));

const exerciseRow = (householdId: string, exercise: Exercise) =>
  single('exercises', householdId, exercise, () => ({
    id: exercise.id,
    household_id: householdId,
    name: exercise.name,
    name_key: normalizeText(exercise.name),
    aliases: [...exercise.aliases],
    body_parts: [...exercise.bodyParts],
    log_type: exercise.logType,
    equipment_id: exercise.equipmentId ?? null,
  }));

// Spec 0133: the person's Körperprofil and Gewichtseinträge.
const bodyProfileRow = (householdId: string, profile: BodyProfile) =>
  single('body_profiles', householdId, profile, () => ({
    id: profile.id,
    household_id: householdId,
    member_id: profile.memberId,
    height_cm: profile.heightCm ?? null,
    birth_year: profile.birthYear ?? null,
    sex: profile.sex ?? null,
    resting_pulse: profile.restingPulse ?? null,
    max_pulse: profile.maxPulse ?? null,
    experience: profile.experience ?? null,
    weight_reminder: profile.weightReminder,
  }));

const weightEntryRow = (householdId: string, entry: WeightEntry) =>
  single('weight_entries', householdId, entry, () => ({
    id: entry.id,
    household_id: householdId,
    member_id: entry.memberId,
    measured_on: entry.date,
    weight_kg: entry.weightKg,
    body_fat_pct: entry.bodyFatPct ?? null,
    waist_cm: entry.waistCm ?? null,
    ...(entry.createdAt ? { created_at: entry.createdAt } : {}),
  }));

// Spec 0138: a Ziel.
const sportGoalRow = (householdId: string, goal: SportGoal) =>
  single('sport_goals', householdId, goal, () => ({
    id: goal.id,
    household_id: householdId,
    member_id: goal.memberId,
    shared: goal.shared,
    kind: goal.kind,
    period: goal.period ?? null,
    metric: goal.metric ?? null,
    exercise_id: goal.exerciseId ?? null,
    exercise_name: goal.exerciseName ?? null,
    sport_key: goal.sportKey ?? null,
    distance_m: goal.distanceM ?? null,
    target: goal.target,
    starts_on: goal.startsOn,
    ends_on: goal.endsOn ?? null,
    archived_on: goal.archivedOn ?? null,
  }));

// Spec 0142: a Vorlage.
const workoutTemplateRow = (householdId: string, template: WorkoutTemplate) =>
  single('workout_templates', householdId, template, () => ({
    id: template.id,
    household_id: householdId,
    name: template.name,
    sport_key: template.sportKey,
    exercises: json(template.exercises),
    created_by: template.createdBy,
  }));

// Spec 0234: a Timer-Vorlage of the Zirkel-Timer.
const circuitTemplateRow = (householdId: string, template: CircuitTemplate) =>
  single('circuit_templates', householdId, template, () => ({
    id: template.id,
    household_id: householdId,
    name: template.name,
    rounds: template.config.rounds,
    stations: template.config.stations,
    work_s: template.config.workS,
    rest_s: template.config.restS,
    round_rest_s: template.config.roundRestS,
    countdown_s: template.config.countdownS,
    station_names: template.config.stationNames,
    created_by: template.createdBy,
  }));

const activitySeriesRow = (householdId: string, series: ActivitySeries) =>
  single('activity_series', householdId, series, () => ({
    id: series.id,
    household_id: householdId,
    activity_id: series.activityId ?? null,
    recipe_id: series.recipeId ?? null,
    restaurant_id: series.restaurantId ?? null,
    rule: json(series.rule),
    starts_on: series.startsOn,
    ends_on: series.endsOn ?? null,
    slot_id: series.slotId,
    starts_at: series.startsAt === undefined ? null : toDbTime(series.startsAt),
    ends_at: series.endsAt === undefined ? null : toDbTime(series.endsAt),
    note: series.note ?? null,
    eater_ids: series.eaterIds,
    guests: series.guests,
    reminder_day_offset: series.reminder?.offsetDays ?? null,
    reminder_at: series.reminder ? toDbTime(series.reminder.at) : null,
    reminder_text: series.reminder?.text ?? null,
  }));

const seriesExceptionRow = (householdId: string, exception: ActivitySeriesException) =>
  single('activity_series_exceptions', householdId, exception, () => ({
    id: exception.id,
    household_id: householdId,
    series_id: exception.seriesId,
    on_date: exception.on,
    moved_to: exception.movedTo ?? null,
    slot_id: exception.slotId ?? null,
    starts_at: exception.startsAt === undefined ? null : toDbTime(exception.startsAt),
    ends_at: exception.endsAt === undefined ? null : toDbTime(exception.endsAt),
  }));

// Spec 0162: the Notiz of one Termin.
const seriesNoteRow = (householdId: string, note: SeriesNote) =>
  single('activity_series_notes', householdId, note, () => ({
    id: note.id,
    household_id: householdId,
    series_id: note.seriesId,
    on_date: note.on,
    notes: note.notes,
  }));

const selectionItemRow = (householdId: string, item: SelectionItem) =>
  single('selection_items', householdId, item, () => ({
    id: item.id,
    household_id: householdId,
    kind: item.kind,
    item_id: item.itemId,
  }));

const recurringItemRow = (householdId: string, item: RecurringItem) =>
  single('recurring_items', householdId, item, () => ({
    id: item.id,
    household_id: householdId,
    article_id: item.articleId,
    count: item.count ?? null,
    qty: item.qty ?? null,
    unit: item.unit ?? null,
    note: item.note ?? null,
    rule: json(item.rule),
    starts_on: item.startsOn,
    paused: item.paused,
    // The server's (spec 0060, Decision 7): never sent, it is not a writable column.
    last_added_on: item.lastAddedOn ?? null,
    ...(item.createdAt ? { created_at: item.createdAt } : {}),
  }));

const aiChatRow = (householdId: string, chat: AiChat) =>
  single('ai_chats', householdId, chat, () => ({
    id: chat.id,
    household_id: householdId,
    conversation_id: chat.conversationId,
    title: chat.title,
    place_label: chat.placeLabel ?? null,
    created_by: chat.createdBy ?? null,
    response_ids: [...chat.responseIds],
    created_at: chat.createdAt,
    updated_at: chat.updatedAt,
  }));

// Spec 0101: a removed author (author_id null) is '' in the domain, like feedback.
/** Spec 0108: the start of an Einkaufsgang is its row's created_at. */
const shoppingRunRow = (householdId: string, run: ShoppingRun) =>
  single('shopping_runs', householdId, run, () => ({
    id: run.id,
    household_id: householdId,
    created_at: run.startedAt,
  }));

const workoutRow = (householdId: string, workout: Workout) =>
  single('workouts', householdId, workout, () => ({
    id: workout.id,
    household_id: householdId,
    member_id: workout.memberId,
    sport_key: workout.sportKey,
    name: workout.name,
    date: workout.date,
    status: workout.status,
    duration_s: workout.durationS,
    note: workout.note,
    capture: workout.capture,
    exercises: json(workout.exercises),
    edited_at: workout.editedAt,
    updated_by: workout.updatedBy ?? null,
    plan_entry_id: workout.planEntryId,
    series_id: workout.seriesId,
    occurrence_date: workout.occurrenceDate,
    track: workout.track ? json(workout.track) : null,
    // Spec 0144: unknown Routen (absent) go out as none in a full row; the queue never sends them.
    routes: json(workout.routes ?? []),
    // Spec 0143: the group it is gone through with, and where it was copied from.
    group_id: workout.groupId ?? null,
    copied_from_id: workout.copiedFromId ?? null,
  }));

const savedPromptRow = (householdId: string, prompt: SavedPrompt) =>
  rowsOf(householdId, prompt, () => ({
    saved_prompts: [
      {
        id: prompt.id,
        household_id: householdId,
        title: prompt.title,
        prompt: prompt.prompt,
        author_id: prompt.authorId || null,
        ...(prompt.createdAt ? { created_at: prompt.createdAt } : {}),
      },
    ],
    // Spec 0146: the pin's created_at is when it was pinned; only set_saved_prompt_pin writes it.
    ...(prompt.pins
      ? {
          saved_prompt_pins: Object.entries(prompt.pins).map(
            ([memberId, pinnedAt]) =>
              ({
                id: `${prompt.id}:${memberId}`,
                household_id: householdId,
                prompt_id: prompt.id,
                member_id: memberId,
                created_at: pinnedAt,
              }) satisfies Cached<'saved_prompt_pins'>,
          ),
        }
      : {}),
  }));

const collectionRecipeRow = (householdId: string, row: CollectionRecipe) =>
  single('collection_recipes', householdId, row, () => ({
    id: row.id,
    household_id: householdId,
    collection_id: row.collectionId,
    recipe_id: row.recipeId,
    servings: row.servings ?? null,
    variant_id: row.variantId ?? null,
    sort: row.sort,
  }));

const choreRow = (householdId: string, chore: Chore) =>
  single('chores', householdId, chore, () => ({
    id: chore.id,
    household_id: householdId,
    title: chore.title,
    room: chore.room ?? null,
    recurrence: json(chore.recurrence),
    assignment: json(chore.assignment),
    effort: chore.effort,
    next_due_on: chore.nextDueOn ?? null,
    next_assignee_id: chore.nextAssigneeId ?? null,
    last_done_on: chore.lastDoneOn ?? null,
    active_months: chore.activeMonths ?? null,
    due_time: chore.dueTime === undefined ? null : toDbTime(chore.dueTime),
    remind_at_due_time: chore.remindAtDueTime !== false,
    notice_days_before: chore.noticeDaysBefore ?? null,
    // The database's (spec 0080, REQ-003): for the local view, never sent (NEVER_SENT_COLUMNS).
    postponed_from: chore.postponed?.from ?? null,
    postponed_by: chore.postponed?.by ?? null,
    postponed_at: chore.postponed?.at ?? null,
  }));

/** The row of one chore as an insert of `apply_changes` takes it (spec 0011: new chores, undo). */
export function choreToRow(householdId: string, chore: Chore): Row {
  const row = choreRow(householdId, chore).chores?.[0];
  if (!row) throw new Error('chore row missing');
  const { postponed_from: _from, postponed_by: _by, postponed_at: _at, ...sent } = row;
  return sent;
}

const choreEventRow = (householdId: string, event: ChoreEvent) =>
  single('chore_events', householdId, event, () => ({
    id: event.id,
    household_id: householdId,
    chore_id: event.choreId ?? null,
    title: event.title,
    kind: event.kind,
    done_on: event.doneOn,
    done_by: event.doneBy || null,
    ...(event.createdAt ? { created_at: event.createdAt } : {}),
  }));

function tripRows(householdId: string, trip: Trip): HouseholdRows {
  return rowsOf(householdId, trip, () => ({
    trips: [
      {
        id: trip.id,
        household_id: householdId,
        from_on: trip.from,
        to_on: trip.to,
        note: trip.note ?? null,
        draft: trip.draft === true,
        kind: trip.kind ?? 'trip',
      } satisfies Cached<'trips'>,
    ],
    trip_members: trip.members.map(
      (member) =>
        ({
          id: member.id,
          household_id: householdId,
          trip_id: trip.id,
          member_id: member.memberId,
        }) satisfies Cached<'trip_members'>,
    ),
    trip_ratings: ratingRows(
      householdId,
      'trip_id',
      trip.id,
      trip.ratings ?? {},
      undefined,
      undefined,
      trip.comments ?? {},
    ),
  }));
}

const packingBagRow = (householdId: string, bag: PackingBag) =>
  single('packing_bags', householdId, bag, () => ({
    id: bag.id,
    household_id: householdId,
    name: bag.name,
    member_id: bag.memberId ?? null,
    sort: bag.sort,
  }));

const packingBagItemRow = (householdId: string, item: PackingBagItem) =>
  single('packing_bag_items', householdId, item, () => ({
    id: item.id,
    household_id: householdId,
    bag_id: item.bagId,
    name: item.name,
    quantity: item.quantity ?? null,
    per_day: item.perDay,
    sort: item.sort,
    item_group: item.group ?? null,
  }));

const packingListBagRow = (householdId: string, bag: PackingListBag) =>
  single('packing_list_bags', householdId, bag, () => ({
    id: bag.id,
    household_id: householdId,
    trip_id: bag.tripId,
    bag_id: bag.bagId ?? null,
    name: bag.name,
    member_id: bag.memberId ?? null,
    sort: bag.sort,
  }));

const packingItemRow = (householdId: string, item: PackingItem) =>
  single('packing_items', householdId, item, () => ({
    id: item.id,
    household_id: householdId,
    list_bag_id: item.listBagId,
    name: item.name,
    quantity: item.quantity ?? null,
    per_day_quantity: item.perDay ?? null,
    sort: item.sort,
    packed: item.packed,
    packed_at: item.packedAt ?? null,
    packed_by: item.packedBy ?? null,
    pack_seq: item.packSeq,
    bag_item_id: item.bagItemId ?? null,
    from_bag: item.fromBag ?? false,
    item_group: item.group ?? null,
  }));

const settingsRow = (householdId: string, settings: NotificationSettings) =>
  single('notification_settings', householdId, settings, () => ({
    id: settings.id,
    household_id: householdId,
    member_id: settings.memberId,
    acknowledged_notices: settings.acknowledgedNotices,
    app_view: settings.appView,
  }));

/** The row of a bag of a packing list as an insert of `apply_changes` takes it. */
export function packingListBagToRow(householdId: string, bag: PackingListBag): Row {
  const row = packingListBagRow(householdId, bag).packing_list_bags?.[0];
  if (!row) throw new Error('packing list bag row missing');
  return row;
}

/** The row of a trip and those of its people as inserts of `apply_changes` take them. */
export function tripToRows(householdId: string, trip: Trip): { trip: Row; members: Row[] } {
  const rows = tripRows(householdId, trip);
  const row = rows.trips?.[0];
  if (!row) throw new Error('trip row missing');
  return { trip: row, members: rows.trip_members ?? [] };
}

function householdRows(household: Household): HouseholdRows {
  return rowsOf(household.id, household, () => ({
    households: [
      {
        id: household.id,
        name: household.name,
        meal_slots: json(household.mealSlots),
        default_store_id: household.defaultStoreId ?? null,
      },
    ],
    // household_members has no id of its own; "household:profile" like the composite tables.
    household_members: household.memberIds.map((profileId) => ({
      id: `${household.id}:${profileId}`,
      household_id: household.id,
      profile_id: profileId,
    })),
  }));
}

/** All rows of one household, by table. Unchanged domain objects give identical row objects. */
export function householdToRows(data: HouseholdData): HouseholdRows {
  const householdId = data.household.id;
  const parts: HouseholdRows[] = [
    householdRows(data.household),
    ...data.areas.map((area) => areaRow(householdId, area)),
    ...data.articles.map((article) => articleRow(householdId, article)),
    ...data.stores.map((store) => storeRow(householdId, store)),
    ...data.recipes.map((recipe) => recipeRows(householdId, recipe)),
    ...data.collectionRecipes.map((row) => collectionRecipeRow(householdId, row)),
    ...data.restaurants.map((restaurant) => restaurantRows(householdId, restaurant)),
    ...data.activityKinds.map((kind) => activityKindRow(householdId, kind)),
    ...data.activities.map((activity) => activityRows(householdId, activity)),
    ...data.activitySeries.map((series) => activitySeriesRow(householdId, series)),
    ...data.activitySeriesExceptions.map((exception) => seriesExceptionRow(householdId, exception)),
    ...data.seriesNotes.map((note) => seriesNoteRow(householdId, note)),
    ...data.planEntries.map((entry) => planRow(householdId, entry)),
    ...data.itemComments.map((comment) => itemCommentRow(householdId, comment)),
    ...data.shoppingRuns.map((run) => shoppingRunRow(householdId, run)),
    ...data.items.map((item) => itemRows(householdId, item)),
    ...data.recurringItems.map((item) => recurringItemRow(householdId, item)),
    ...data.aiChats.map((chat) => aiChatRow(householdId, chat)),
    ...data.selectionItems.map((item) => selectionItemRow(householdId, item)),
    ...data.savedPrompts.map((prompt) => savedPromptRow(householdId, prompt)),
    ...data.chores.map((chore) => choreRow(householdId, chore)),
    ...data.choreEvents.map((event) => choreEventRow(householdId, event)),
    ...data.trips.map((trip) => tripRows(householdId, trip)),
    ...data.feedback.map((entry) => feedbackRows(householdId, entry)),
    ...data.packingBags.map((bag) => packingBagRow(householdId, bag)),
    ...data.packingBagItems.map((item) => packingBagItemRow(householdId, item)),
    ...data.packingListBags.map((bag) => packingListBagRow(householdId, bag)),
    ...data.packingItems.map((item) => packingItemRow(householdId, item)),
    ...data.workouts.map((workout) => workoutRow(householdId, workout)),
    ...data.sportTypes.map((sport) => sportTypeRow(householdId, sport)),
    ...data.equipment.map((device) => equipmentRow(householdId, device)),
    ...data.exercises.map((exercise) => exerciseRow(householdId, exercise)),
    ...data.bodyProfiles.map((profile) => bodyProfileRow(householdId, profile)),
    ...data.weightEntries.map((entry) => weightEntryRow(householdId, entry)),
    ...data.sportGoals.map((goal) => sportGoalRow(householdId, goal)),
    ...data.workoutTemplates.map((template) => workoutTemplateRow(householdId, template)),
    ...data.circuitTemplates.map((template) => circuitTemplateRow(householdId, template)),
    ...(data.notificationSettings ? [settingsRow(householdId, data.notificationSettings)] : []),
  ];
  const result: HouseholdRows = {
    households: [],
    household_members: [],
    areas: [],
    articles: [],
    stores: [],
    recipes: [],
    recipe_favorites: [],
    recipe_ratings: [],
    // After recipes: the seed inserts in this order (seed-sql.ts).
    collection_recipes: [],
    restaurants: [],
    restaurant_favorites: [],
    restaurant_ratings: [],
    // Kinds before activities, series after them, exceptions after series (foreign keys).
    activity_kinds: [],
    activities: [],
    activity_favorites: [],
    activity_ratings: [],
    activity_series: [],
    activity_series_exceptions: [],
    activity_series_notes: [],
    meal_plan_entries: [],
    visit_ratings: [],
    meal_plan_entry_files: [],
    // Spec 0098: after recipes, restaurants, activities (foreign keys).
    item_comments: [],
    // Spec 0108: before the items whose later_run_id points to it.
    shopping_runs: [],
    shopping_items: [],
    shopping_contributions: [],
    // After articles (foreign key), spec 0060.
    recurring_items: [],
    // Spec 0066.
    ai_chats: [],
    selection_items: [],
    // Spec 0101. Spec 0146: `saved_prompt_pins` only when a prompt has pins (after the prompts).
    saved_prompts: [],
    chores: [],
    chore_events: [],
    trips: [],
    trip_members: [],
    trip_ratings: [],
    // Parents before children: the seed inserts in this order (seed-sql.ts).
    packing_bags: [],
    packing_bag_items: [],
    packing_list_bags: [],
    packing_items: [],
    feedback: [],
    feedback_votes: [],
    // Spec 0111: after household_members (foreign key).
    workouts: [],
    // Spec 0130: devices before the exercises that point to them.
    sport_types: [],
    equipment: [],
    exercises: [],
    // Spec 0133: after household_members (foreign key).
    body_profiles: [],
    weight_entries: [],
    sport_goals: [],
    workout_templates: [],
    circuit_templates: [],
    notification_settings: [],
  };
  for (const part of parts) {
    for (const [table, rows] of Object.entries(part)) {
      const target = result[table];
      if (target) target.push(...rows);
      else result[table] = [...rows];
    }
  }
  return result;
}

const profileCache = new WeakMap<Member, Row>();

/** Profiles of the given members (without email, which the domain does not carry). */
export function membersToRows(members: readonly Member[]): HouseholdRows {
  return {
    profiles: members.map((member) => {
      const hit = profileCache.get(member);
      if (hit) return hit;
      const row: Row = {
        id: member.id,
        name: member.name,
        color: member.color,
        diet_preference: member.dietPreference,
        dislikes: member.dislikes,
      };
      profileCache.set(member, row);
      return row;
    }),
  };
}

// ---------------------------------------------------------------------------------------------
// Rows → domain
// ---------------------------------------------------------------------------------------------

const entityCache = new WeakMap<object, { deps: readonly unknown[]; value: unknown }>();

function sameItems(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

/** Builds the domain object of a row once; again only when the row or a dependency changed. */
function cached<T>(row: object, deps: readonly unknown[], build: () => T): T {
  const hit = entityCache.get(row);
  if (hit && sameItems(hit.deps, deps)) return hit.value as T;
  const value = build();
  entityCache.set(row, { deps, value });
  return value;
}

/** The previous array when it holds the same objects in the same order. */
function reuse<T>(previous: T[] | undefined, next: T[]): T[] {
  return previous && sameItems(previous, next) ? previous : next;
}

/** The previous record when it has the same entries, so selectors see no change. */
function sameRecord<T>(
  previous: Readonly<Record<string, T>> | undefined,
  next: Readonly<Record<string, T>>,
): Readonly<Record<string, T>> {
  if (!previous) return next;
  const keys = Object.keys(next);
  const same =
    keys.length === Object.keys(previous).length &&
    keys.every((key) => previous[key] === next[key]);
  return same ? previous : next;
}

type Order = 'created' | 'newest' | 'sort' | 'doneOn';

function createdAtOf(row: Row | SmallRow): string | undefined {
  return typeof row.created_at === 'string' ? row.created_at : undefined;
}

/** -1 when a was created before b; rows without created_at are local and count as newest. */
function compareCreated(a: Row | SmallRow, b: Row | SmallRow): number {
  const left = createdAtOf(a);
  const right = createdAtOf(b);
  if (left === undefined || right === undefined) {
    return left === right ? 0 : left === undefined ? 1 : -1;
  }
  return compareTimestamps(left, right);
}

function sorted<T extends Row | SmallRow>(rows: T[], order: Order): T[] {
  const copy = [...rows];
  if (order === 'sort') return copy.sort((a, b) => Number(a.sort ?? 0) - Number(b.sort ?? 0));
  if (order === 'created') return copy.sort(compareCreated);
  if (order === 'newest') return copy.sort((a, b) => compareCreated(b, a));
  return copy.sort(
    (a, b) =>
      String(b.done_on ?? '').localeCompare(String(a.done_on ?? '')) || compareCreated(b, a),
  );
}

function rowsOfTable(tables: TableRows, table: string, order: Order): Row[] {
  return sorted(Object.values(tables[table] ?? {}), order);
}

function groupBy(rows: Row[], key: string): Map<string, Row[]> {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const value = String(row[key]);
    const group = groups.get(value);
    if (group) group.push(row);
    else groups.set(value, [row]);
  }
  return groups;
}

function toRecipe(row: Row, favorites: Row[], ratings: Row[]): Recipe {
  const r = row as Cached<'recipes'>;
  const kind = r.kind === 'collection' ? 'collection' : 'recipe';
  return {
    id: r.id,
    kind,
    title: r.title ?? '',
    photo: opt(r.photo),
    photoPath: opt(r.photo_path),
    description: opt(r.description),
    servings: r.servings ?? 2,
    totalMinutes: opt(r.total_minutes),
    course: kind === 'collection' ? undefined : ((r.course ?? 'main') as Recipe['course']),
    cuisine: opt(r.cuisine),
    tags: r.tags ?? [],
    variants: (r.variants ?? []) as unknown as Recipe['variants'],
    ingredients: (r.ingredients ?? []) as unknown as Recipe['ingredients'],
    steps: (r.steps ?? []) as unknown as Recipe['steps'],
    leadTime: opt(r.lead_time) as Recipe['leadTime'],
    favoriteOf: favorites.map((favorite) => String(favorite.member_id)),
    ratings: starsOf(ratings),
    ratedAt: ratedAtOf(ratings),
    ratedFrom: ratedFromOf(ratings),
    notes: opt(r.notes),
    lastCookedOn: opt(r.last_cooked_on),
    cookedCount: r.cooked_count ?? 0,
    createdAt: r.created_at ?? '',
    updatedAt: opt(r.updated_at),
    links: (r.links ?? []) as unknown as Recipe['links'],
    videos: videosOf(r.videos),
    photos: photosOf(r.photos),
  };
}

function toRestaurant(row: Row, favorites: Row[], ratings: Row[]): Restaurant {
  const r = row as Cached<'restaurants'>;
  return {
    id: r.id,
    name: r.name ?? '',
    address: opt(r.address),
    location:
      typeof r.lat === 'number' && typeof r.lng === 'number'
        ? { lat: r.lat, lng: r.lng }
        : undefined,
    mapsUrl: opt(r.maps_url),
    cuisine: opt(r.cuisine),
    priceLevel: opt(r.price_level) as Restaurant['priceLevel'],
    tags: r.tags ?? [],
    notes: opt(r.notes),
    websiteUrl: opt(r.website_url),
    photoPath: opt(r.photo_path),
    favoriteOf: favorites.map((favorite) => String(favorite.member_id)),
    ratings: starsOf(ratings),
    ratedAt: ratedAtOf(ratings),
    ratedFrom: ratedFromOf(ratings),
    createdAt: r.created_at ?? '',
  };
}

function toActivity(row: Row, favorites: Row[], ratings: Row[]): Activity {
  const r = row as Cached<'activities'>;
  return {
    id: r.id,
    name: r.name ?? '',
    description: opt(r.description),
    photoPath: opt(r.photo_path),
    placeName: opt(r.place_name),
    address: opt(r.address),
    location:
      typeof r.lat === 'number' && typeof r.lng === 'number'
        ? { lat: r.lat, lng: r.lng }
        : undefined,
    mapsUrl: opt(r.maps_url),
    websiteUrl: opt(r.website_url),
    favoriteOf: favorites.map((favorite) => String(favorite.member_id)),
    ratings: starsOf(ratings),
    ratedAt: ratedAtOf(ratings),
    ratedFrom: ratedFromOf(ratings),
    createdBy: opt(r.created_by),
    createdAt: r.created_at ?? '',
    kindId: opt(r.kind_id),
    icon: iconOf(r.icon),
    remembered: r.remembered !== false,
    sportKeys: r.sport_keys && r.sport_keys.length > 0 ? r.sport_keys : undefined,
  };
}

function iconOf(value: string | null | undefined): ActivityIcon | undefined {
  return typeof value === 'string' && isActivityIcon(value) ? value : undefined;
}

function toActivityKind(row: Row): ActivityKind {
  const r = row as Cached<'activity_kinds'>;
  return { id: r.id, name: r.name ?? '', icon: iconOf(r.icon) ?? 'mountain' };
}

function toActivitySeries(row: Row): ActivitySeries | undefined {
  const r = row as Cached<'activity_series'>;
  const rule = SeriesRuleSchema.safeParse(r.rule);
  // Exactly one target (activity_series_one_target; spec 0071, REQ-007).
  const targets = [r.activity_id, r.recipe_id, r.restaurant_id].filter(Boolean).length;
  if (!rule.success || targets !== 1 || !r.starts_on || !r.slot_id) return undefined;
  return {
    id: r.id,
    activityId: opt(r.activity_id),
    recipeId: opt(r.recipe_id),
    restaurantId: opt(r.restaurant_id),
    rule: rule.data,
    startsOn: r.starts_on,
    endsOn: opt(r.ends_on),
    slotId: r.slot_id,
    startsAt: fromDbTime(r.starts_at),
    endsAt: fromDbTime(r.ends_at),
    note: opt(r.note),
    eaterIds: r.eater_ids ?? [],
    guests: r.guests ?? 0,
    reminder: toReminder(r),
  };
}

/** Spec 0066: a chat reference; one without its conversation cannot be opened and is left out. */
function toAiChat(row: Row): AiChat | undefined {
  const r = row as Cached<'ai_chats'>;
  if (!r.conversation_id || !r.title) return undefined;
  return {
    id: r.id,
    conversationId: r.conversation_id,
    title: r.title,
    placeLabel: opt(r.place_label),
    createdBy: opt(r.created_by),
    createdAt: r.created_at ?? '',
    updatedAt: r.updated_at ?? r.created_at ?? '',
    responseIds: Array.isArray(r.response_ids) ? r.response_ids.map(String) : [],
  };
}

function toShoppingRun(row: Row): ShoppingRun {
  const r = row as Cached<'shopping_runs'>;
  return { id: r.id, startedAt: r.created_at ?? '', startedBy: opt(r.started_by) };
}

const bodyPartsOf = (values: readonly string[] | null | undefined): BodyPart[] =>
  (values ?? []).filter(isBodyPart);

/** Spec 0130: a symbol outside the list reads as the one of "Sonstiges". */
const SPORT_ICONS: ReadonlySet<string> = new Set(SPORT_TYPES.map((sport) => sport.icon));
const OTHER_ICON: SportIcon = 'sparkles';

function toSportType(row: Row): SportType {
  const r = row as Cached<'sport_types'>;
  return {
    id: r.id,
    key: r.key ?? '',
    name: r.name ?? '',
    icon: r.icon && SPORT_ICONS.has(r.icon) ? (r.icon as SportIcon) : OTHER_ICON,
    logForm: r.log_form && isSportLogForm(r.log_form) ? r.log_form : 'simple',
    sort: r.sort ?? 0,
  };
}

function toEquipment(row: Row): Equipment {
  const r = row as Cached<'equipment'>;
  return {
    id: r.id,
    name: r.name ?? '',
    aliases: r.aliases ?? [],
    kind: r.kind && isEquipmentKind(r.kind) ? r.kind : undefined,
    bodyParts: bodyPartsOf(r.body_parts),
    imagePath: opt(r.image_path),
    sourcePhotoPath: opt(r.source_photo_path),
  };
}

function toExercise(row: Row): Exercise {
  const r = row as Cached<'exercises'>;
  return {
    id: r.id,
    name: r.name ?? '',
    aliases: r.aliases ?? [],
    bodyParts: bodyPartsOf(r.body_parts),
    // A newer Erfassungsart reads as the first; this version can only show the known ones.
    logType: r.log_type && isExerciseLogType(r.log_type) ? r.log_type : 'weight_reps',
    equipmentId: opt(r.equipment_id),
  };
}

function toBodyProfile(row: Row): BodyProfile {
  const r = row as Cached<'body_profiles'>;
  return {
    id: r.id,
    memberId: r.member_id ?? null,
    heightCm: opt(r.height_cm),
    birthYear: opt(r.birth_year),
    sex: r.sex && isSex(r.sex) ? r.sex : undefined,
    restingPulse: opt(r.resting_pulse),
    maxPulse: opt(r.max_pulse),
    experience: r.experience && isExperience(r.experience) ? r.experience : undefined,
    weightReminder: r.weight_reminder !== false,
  };
}

function toWeightEntry(row: Row): WeightEntry {
  const r = row as Cached<'weight_entries'>;
  return {
    id: r.id,
    memberId: r.member_id ?? null,
    date: r.measured_on ?? '',
    weightKg: r.weight_kg ?? 0,
    bodyFatPct: opt(r.body_fat_pct),
    waistCm: opt(r.waist_cm),
    createdAt: r.created_at ?? undefined,
  };
}

/** A goal of a kind this version does not know is left out (Daten). */
function toSportGoal(row: Row): SportGoal | undefined {
  const r = row as Cached<'sport_goals'>;
  if (!r.kind || !isGoalKind(r.kind)) return undefined;
  return {
    id: r.id,
    memberId: r.member_id ?? null,
    shared: r.shared === true,
    kind: r.kind,
    period: r.period && isGoalPeriod(r.period) ? r.period : undefined,
    metric: r.metric && isGoalMetric(r.metric) ? r.metric : undefined,
    exerciseId: opt(r.exercise_id),
    exerciseName: opt(r.exercise_name),
    sportKey: opt(r.sport_key),
    distanceM: opt(r.distance_m),
    target: r.target ?? 0,
    startsOn: r.starts_on ?? '',
    endsOn: opt(r.ends_on),
    archivedOn: opt(r.archived_on),
  };
}

const ExercisesSchema = z.array(WorkoutExerciseSchema);

/** Spec 0142: a Vorlage; exercises the cache cannot read are none. */
function toWorkoutTemplate(row: Row): WorkoutTemplate {
  const r = row as Cached<'workout_templates'>;
  return {
    id: r.id,
    name: r.name ?? '',
    sportKey: r.sport_key ?? '',
    exercises: ExercisesSchema.safeParse(r.exercises).data ?? [],
    createdBy: r.created_by ?? null,
  };
}

/** Spec 0234: a Timer-Vorlage; one this version cannot start is left out. */
function toCircuitTemplate(row: Row): CircuitTemplate | undefined {
  const r = row as Cached<'circuit_templates'>;
  const config = CircuitConfigSchema.safeParse({
    rounds: r.rounds,
    stations: r.stations,
    workS: r.work_s,
    restS: r.rest_s,
    roundRestS: r.round_rest_s,
    countdownS: r.countdown_s,
    stationNames: r.station_names ?? [],
  });
  if (!config.success || !r.name) return undefined;
  return { id: r.id, name: r.name, config: config.data, createdBy: r.created_by ?? null };
}

/** Spec 0135: the stored pictures of the Mitschrift; left out while there are none. */
function capturePhotosOf(r: Cached<'workouts'>): Pick<Workout, 'capturePhotos'> {
  const photos = Array.isArray(r.capture_photos)
    ? r.capture_photos.filter((path): path is string => typeof path === 'string')
    : [];
  return photos.length > 0 ? { capturePhotos: photos } : {};
}

/**
 * Spec 0223: a training to build on or to merge with; undefined when this version cannot read its
 * exercises (`toWorkout` shows it without them, which would look like deleted ones).
 */
export function readableWorkout(row: Row | undefined): Workout | undefined {
  return row && ExercisesSchema.safeParse(row.exercises).success ? toWorkout(row) : undefined;
}

function toWorkout(row: Row): Workout {
  const r = row as Cached<'workouts'>;
  return {
    id: r.id,
    householdId: r.household_id ?? '',
    memberId: r.member_id ?? null,
    sportKey: r.sport_key ?? '',
    name: r.name ?? null,
    date: r.date ?? '',
    // Spec 0140: „geplant“; a status of a newer version reads as done (spec 0148).
    status: r.status === 'planned' ? r.status : 'done',
    durationS: r.duration_s ?? null,
    note: r.note ?? null,
    capture: r.capture ?? null,
    ...capturePhotosOf(r),
    // ADR-0024, 5: exercises this version cannot read show the training without them.
    exercises: ExercisesSchema.safeParse(r.exercises).data ?? [],
    editedAt: r.edited_at ?? '',
    updatedBy: r.updated_by ?? null,
    // Spec 0136: the calendar entry it was trained at; a Termin only with its day.
    planEntryId: r.plan_entry_id ?? null,
    seriesId: r.series_id && r.occurrence_date ? r.series_id : null,
    occurrenceDate: r.series_id && r.occurrence_date ? r.occurrence_date : null,
    ...trackOf(r),
    ...routesOf(r),
    // Spec 0143, REQ-001: absent = none.
    ...(r.group_id ? { groupId: r.group_id } : {}),
    ...(r.copied_from_id ? { copiedFromId: r.copied_from_id } : {}),
  };
}

/**
 * Spec 0139: the Strecke; one this version cannot read stays unknown (absent), so a change sends the
 * document without it and the server keeps it (AC-004).
 */
function trackOf(r: Cached<'workouts'>): Pick<Workout, 'track'> {
  if (r.track == null) return { track: null };
  const track = WorkoutTrackSchema.safeParse(r.track);
  return track.success ? { track: track.data } : {};
}

/**
 * Spec 0144, AC-025: the Routen; a list this version cannot read stays unknown (absent), so a change
 * sends the document without it and the server keeps it (AC-004).
 */
function routesOf(r: Cached<'workouts'>): Pick<Workout, 'routes'> {
  if (r.routes == null) return { routes: [] };
  const routes = WorkoutRouteSchema.array().max(ROUTES_MAX).safeParse(r.routes);
  return routes.success ? { routes: routes.data } : {};
}

function toSavedPrompt(row: Row, pins: Row[]): SavedPrompt {
  const r = row as Cached<'saved_prompts'>;
  return {
    id: r.id,
    title: r.title ?? '',
    prompt: r.prompt ?? '',
    authorId: r.author_id ?? '',
    createdAt: r.created_at ?? '',
    ...(pins.length === 0
      ? {}
      : {
          pins: Object.fromEntries(
            pins.map((pin) => [String(pin.member_id), String(pin.created_at ?? '')]),
          ),
        }),
  };
}

const SELECTION_KINDS = new Set<string>(['recipe', 'restaurant', 'activity']);

/** Spec 0070: a pick of an unknown kind is skipped. */
function toSelectionItem(row: Row): SelectionItem | undefined {
  const r = row as Cached<'selection_items'>;
  if (!r.kind || !SELECTION_KINDS.has(r.kind) || !r.item_id) return undefined;
  return { id: r.id, kind: r.kind as SelectionItem['kind'], itemId: r.item_id };
}

/** Spec 0060: a rule the database would refuse (or "jährlich") makes the Dauerposten unreadable. */
function toRecurringItem(row: Row): RecurringItem | undefined {
  const r = row as Cached<'recurring_items'>;
  const rule = SeriesRuleSchema.safeParse(r.rule);
  if (
    !rule.success ||
    rule.data.type === 'yearly' ||
    rule.data.type === 'monthlyWeekday' ||
    !r.article_id ||
    !r.starts_on
  )
    return undefined;
  return {
    id: r.id,
    articleId: r.article_id,
    count: opt(r.count),
    qty: opt(r.qty),
    unit: opt(r.unit),
    note: opt(r.note),
    rule: rule.data satisfies RecurringRule,
    startsOn: r.starts_on,
    paused: r.paused ?? false,
    lastAddedOn: opt(r.last_added_on),
    createdAt: r.created_at ?? '',
  };
}

function toSeriesException(row: Row): ActivitySeriesException {
  const r = row as Cached<'activity_series_exceptions'>;
  return {
    id: r.id,
    seriesId: r.series_id ?? '',
    on: r.on_date ?? '',
    movedTo: opt(r.moved_to),
    slotId: opt(r.slot_id),
    startsAt: fromDbTime(r.starts_at),
    endsAt: fromDbTime(r.ends_at),
  };
}

function toSeriesNote(row: Row): SeriesNote {
  const r = row as Cached<'activity_series_notes'>;
  return { id: r.id, seriesId: r.series_id ?? '', on: r.on_date ?? '', notes: r.notes ?? '' };
}

function toFeedback(row: Row, votes: Row[]): FeedbackEntry {
  const r = row as Cached<'feedback'>;
  return {
    id: r.id,
    kind: r.kind as FeedbackEntry['kind'],
    text: r.text ?? '',
    status: (r.status ?? 'new') as FeedbackEntry['status'],
    authorId: r.author_id ?? '',
    createdAt: r.created_at ?? '',
    votes: votes.map((vote) => String(vote.member_id)),
    screen: opt(r.screen),
    reason: opt(r.reason),
    specRef: opt(r.spec_ref),
  };
}

function toContribution(row: Row): ShoppingContribution {
  const r = row as Cached<'shopping_contributions'>;
  return {
    id: r.id,
    source: (r.source ?? { kind: 'manual' }) as unknown as ShoppingContribution['source'],
    count: opt(r.count),
    qty: opt(r.qty),
    unit: opt(r.unit),
    note: opt(r.note),
  };
}

function toItem(row: Row, contributions: Row[], pending: boolean): ShoppingItem {
  const r = row as Cached<'shopping_items'>;
  return {
    id: r.id,
    articleId: r.article_id ?? '',
    contributions: contributions.map((contribution) =>
      cached(contribution, [], () => toContribution(contribution)),
    ),
    checked: r.checked === true,
    checkedAt: opt(r.checked_at),
    checkedBy: opt(r.checked_by),
    notAvailable: r.not_available ? true : undefined,
    ...(r.checked_on_list === true ? { checkedOnList: true } : {}),
    ...(r.later_run_id ? { laterRunId: r.later_run_id } : {}),
    ...(pending ? { pendingSync: true } : {}),
    createdAt: r.created_at ?? '',
  };
}

function toArea(row: Row): Area {
  const r = row as Cached<'areas'>;
  return { id: r.id, name: r.name ?? '', sort: r.sort ?? 0 };
}

function toArticle(row: Row): Article {
  const r = row as Cached<'articles'>;
  return {
    id: r.id,
    name: r.name ?? '',
    synonyms: r.synonyms ?? [],
    areaId: opt(r.area_id),
    diet: (r.diet ?? 'unknown') as Article['diet'],
    isPantry: r.is_pantry === true,
    ...(r.default_shopping_rule
      ? { defaultShoppingRule: r.default_shopping_rule as ShoppingRule }
      : {}),
    needsReview: r.needs_review === true,
    createdAt: r.created_at ?? '',
  };
}

function toStore(row: Row): Store {
  const r = row as Cached<'stores'>;
  return {
    id: r.id,
    name: r.name ?? '',
    areaOrder: r.area_order ?? [],
    hiddenAreaIds: r.hidden_area_ids ?? [],
    mapsUrl: opt(r.maps_url),
  };
}

function toEntryFiles(rows: Row[]): EntryFile[] | undefined {
  if (rows.length === 0) return undefined;
  return sortEntryFiles(
    (rows as Cached<'meal_plan_entry_files'>[]).map((r) => ({
      id: r.id,
      name: r.name ?? '',
      sizeBytes: r.size_bytes ?? 0,
    })),
  );
}

function toPlanEntry(row: Row, ratings: Row[], files: Row[]): MealPlanEntry {
  const r = row as Cached<'meal_plan_entries'>;
  return {
    id: r.id,
    date: r.date ?? null,
    slotId: r.slot_id ?? '',
    kind: r.kind as MealPlanEntry['kind'],
    recipeId: opt(r.recipe_id),
    restaurantId: opt(r.restaurant_id),
    activityId: opt(r.activity_id),
    text: opt(r.text),
    note: opt(r.note),
    notes: opt(r.notes),
    leftoversOfEntryId: opt(r.leftovers_of_entry_id),
    eaterIds: r.eater_ids ?? [],
    guests: r.guests ?? 0,
    portions: r.portions ?? 0,
    variants: (r.variants ?? []) as unknown as MealPlanEntry['variants'],
    cookId: opt(r.cook_id),
    sort: r.sort ?? 0,
    notDone: r.not_done ? true : undefined,
    startsAt: fromDbTime(r.starts_at),
    endsAt: fromDbTime(r.ends_at),
    reminder: toReminder(r),
    ratings: ratings.length === 0 ? undefined : starsOf(ratings),
    comments: commentsOf(ratings),
    files: toEntryFiles(files),
    // Spec 0191: read only, never written back (not in planEntryRow).
    createdAt: opt(r.created_at),
    updatedBy: opt(r.updated_by),
  };
}

/** The three reminder columns; incomplete ones (the database refuses them) are no reminder. */
function toReminder(
  r: Pick<
    Cached<'meal_plan_entries'> | Cached<'activity_series'>,
    'reminder_at' | 'reminder_day_offset' | 'reminder_text'
  >,
): MealPlanEntry['reminder'] {
  const at = fromDbTime(r.reminder_at);
  if (at === undefined || r.reminder_day_offset == null) return undefined;
  return {
    offsetDays: r.reminder_day_offset,
    at,
    ...(r.reminder_text == null ? {} : { text: r.reminder_text }),
  };
}

function toChore(row: Row): Chore {
  const r = row as Cached<'chores'>;
  return {
    id: r.id,
    title: r.title ?? '',
    room: opt(r.room),
    recurrence: r.recurrence as unknown as Chore['recurrence'],
    assignment: r.assignment as unknown as Chore['assignment'],
    effort: (r.effort ?? 1) as Chore['effort'],
    nextDueOn: opt(r.next_due_on),
    nextAssigneeId: opt(r.next_assignee_id),
    lastDoneOn: opt(r.last_done_on),
    activeMonths: opt(r.active_months),
    dueTime: fromDbTime(r.due_time),
    // Undefined is on, the default (spec 0027, REQ-009).
    remindAtDueTime: r.remind_at_due_time === false ? false : undefined,
    noticeDaysBefore: opt(r.notice_days_before),
    postponed: toPostponed(r.postponed_from, r.postponed_by, r.postponed_at),
  };
}

function toPostponed(
  from: string | null | undefined,
  by: string | null | undefined,
  at: string | null | undefined,
): ChorePostponed | undefined {
  return from == null || at == null ? undefined : { from, by: opt(by), at };
}

function toChoreEvent(row: Row): ChoreEvent {
  const r = row as Cached<'chore_events'>;
  return {
    id: r.id,
    choreId: opt(r.chore_id),
    title: r.title ?? '',
    kind: r.kind as ChoreEvent['kind'],
    doneOn: r.done_on ?? '',
    doneBy: r.done_by ?? '',
    createdAt: opt(r.created_at),
    ...(r.kind === 'done' && r.prev_chore_id ? { onceDone: true as const } : {}),
    previous: r.prev_recorded
      ? {
          nextDueOn: opt(r.prev_next_due_on),
          lastDoneOn: opt(r.prev_last_done_on),
          nextAssigneeId: opt(r.prev_next_assignee_id),
          postponed: toPostponed(r.prev_postponed_from, r.prev_postponed_by, r.prev_postponed_at),
        }
      : undefined,
  };
}

function toTrip(row: Row, members: Row[], ratings: Row[]): Trip {
  const r = row as Cached<'trips'>;
  return {
    id: r.id,
    from: r.from_on ?? '',
    to: r.to_on ?? '',
    note: opt(r.note),
    members: members.map((member) => ({ id: member.id, memberId: String(member.member_id) })),
    ...(r.draft === true ? { draft: true } : {}),
    // Undefined is a Reise, the default (spec 0080, REQ-001).
    ...(r.kind === 'holiday' ? { kind: 'holiday' as const } : {}),
    ...(ratings.length === 0 ? {} : { ratings: starsOf(ratings) }),
    ...(commentsOf(ratings) ? { comments: commentsOf(ratings) } : {}),
  };
}

function toItemComment(row: Row): ItemComment {
  const r = row as Cached<'item_comments'>;
  return {
    id: r.id,
    recipeId: opt(r.recipe_id),
    restaurantId: opt(r.restaurant_id),
    activityId: opt(r.activity_id),
    authorId: r.author_id ?? '',
    text: r.text ?? '',
    createdAt: r.created_at ?? '',
    updatedAt: r.updated_at ?? r.created_at ?? '',
  };
}

function toCollectionRecipe(row: Row): CollectionRecipe {
  const r = row as Cached<'collection_recipes'>;
  return {
    id: r.id,
    collectionId: r.collection_id ?? '',
    recipeId: r.recipe_id ?? '',
    servings: opt(r.servings),
    variantId: opt(r.variant_id),
    sort: r.sort ?? 0,
  };
}

function toPackingBag(row: Row): PackingBag {
  const r = row as Cached<'packing_bags'>;
  return { id: r.id, name: r.name ?? '', memberId: opt(r.member_id), sort: r.sort ?? 0 };
}

function toPackingBagItem(row: Row): PackingBagItem {
  const r = row as Cached<'packing_bag_items'>;
  return {
    id: r.id,
    bagId: r.bag_id ?? '',
    name: r.name ?? '',
    quantity: opt(r.quantity),
    perDay: r.per_day === true,
    sort: r.sort ?? 0,
    group: opt(r.item_group),
  };
}

function toPackingListBag(row: Row): PackingListBag {
  const r = row as Cached<'packing_list_bags'>;
  return {
    id: r.id,
    tripId: r.trip_id ?? '',
    bagId: opt(r.bag_id),
    name: r.name ?? '',
    memberId: opt(r.member_id),
    sort: r.sort ?? 0,
  };
}

function toPackingItem(row: Row): PackingItem {
  const r = row as Cached<'packing_items'>;
  return {
    id: r.id,
    listBagId: r.list_bag_id ?? '',
    name: r.name ?? '',
    quantity: opt(r.quantity),
    perDay: opt(r.per_day_quantity),
    packed: r.packed === true,
    packedAt: opt(r.packed_at),
    packedBy: opt(r.packed_by),
    packSeq: r.pack_seq ?? 0,
    sort: r.sort ?? 0,
    bagItemId: opt(r.bag_item_id),
    fromBag: r.from_bag === true,
    group: opt(r.item_group),
  };
}

function toNotificationSettings(row: Row): NotificationSettings {
  const r = row as Cached<'notification_settings'>;
  return {
    id: r.id,
    memberId: r.member_id ?? '',
    acknowledgedNotices: Array.isArray(r.acknowledged_notices)
      ? r.acknowledged_notices.filter((key): key is string => typeof key === 'string')
      : [],
    // Spec 0067: anything but "KI zuerst" is the default "Normal".
    appView: APP_VIEWS.find((view) => view === r.app_view) ?? 'normal',
  };
}

function plain<T>(tables: TableRows, table: string, order: Order, build: (row: Row) => T): T[] {
  return rowsOfTable(tables, table, order).map((row) => cached(row, [], () => build(row)));
}

function toHousehold(row: SmallRow, members: SmallRow[]): Household {
  const r = row as Partial<Tables<'households'>>;
  return {
    id: String(r.id),
    name: r.name ?? '',
    memberIds: members.map((member) => String(member.profile_id)),
    // Sorted once here, so every screen can take them as they come (spec 0031, C-15).
    mealSlots: [...((r.meal_slots ?? []) as unknown as Household['mealSlots'])].sort(
      (a, b) => a.sort - b.sort,
    ),
    defaultStoreId: opt(r.default_store_id),
    timeZone: r.timezone ?? HOUSEHOLD_TIME_ZONE_DEFAULT,
  };
}

export interface RowsToHouseholdOptions {
  /** The household built last time; arrays and the object itself are reused when unchanged. */
  previous?: HouseholdData;
  /** Items with a store action not yet confirmed by the server. */
  pendingItemIds?: ReadonlySet<string>;
  /** The signed-in member: her row of `notification_settings` is `notificationSettings`. */
  memberId?: string;
  /** Spec 0111: trainings with an unanswered entry in the offline queue (workoutSyncMarks). */
  workoutSync?: Readonly<Record<string, 'pending' | 'rejected'>>;
}

/**
 * The domain view of one household's rows. Unchanged rows give the same domain objects (cached
 * per row object), so `useSyncExternalStore` selectors only see what really changed.
 */
export function rowsToHousehold(
  tables: TableRows,
  small: Record<string, SmallRow[]>,
  householdId: string,
  options: RowsToHouseholdOptions = {},
): HouseholdData {
  const { previous, pendingItemIds, memberId } = options;
  const workoutSync = sameRecord(previous?.workoutSync, options.workoutSync ?? {});
  const householdRow = (small.households ?? []).find((row) => row.id === householdId);
  if (!householdRow) throw new Error(`Household ${householdId} is not in the cache`);
  const memberRows = sorted(
    (small.household_members ?? []).filter((row) => row.household_id === householdId),
    'created',
  );
  const household = cached(householdRow, memberRows, () => toHousehold(householdRow, memberRows));

  const favorites = groupBy(rowsOfTable(tables, 'recipe_favorites', 'created'), 'recipe_id');
  const ratings = groupBy(rowsOfTable(tables, 'recipe_ratings', 'created'), 'recipe_id');
  const recipes = rowsOfTable(tables, 'recipes', 'newest').map((row) => {
    const rowFavorites = favorites.get(row.id) ?? [];
    const rowRatings = ratings.get(row.id) ?? [];
    return cached(row, [...rowFavorites, null, ...rowRatings], () =>
      toRecipe(row, rowFavorites, rowRatings),
    );
  });

  const restaurantFavorites = groupBy(
    rowsOfTable(tables, 'restaurant_favorites', 'created'),
    'restaurant_id',
  );
  const restaurantRatings = groupBy(
    rowsOfTable(tables, 'restaurant_ratings', 'created'),
    'restaurant_id',
  );
  const restaurants = rowsOfTable(tables, 'restaurants', 'newest').map((row) => {
    const rowFavorites = restaurantFavorites.get(row.id) ?? [];
    const rowRatings = restaurantRatings.get(row.id) ?? [];
    return cached(row, [...rowFavorites, null, ...rowRatings], () =>
      toRestaurant(row, rowFavorites, rowRatings),
    );
  });

  const activityFavorites = groupBy(
    rowsOfTable(tables, 'activity_favorites', 'created'),
    'activity_id',
  );
  const activityRatings = groupBy(
    rowsOfTable(tables, 'activity_ratings', 'created'),
    'activity_id',
  );
  const activities = rowsOfTable(tables, 'activities', 'newest').map((row) => {
    const rowFavorites = activityFavorites.get(row.id) ?? [];
    const rowRatings = activityRatings.get(row.id) ?? [];
    return cached(row, [...rowFavorites, null, ...rowRatings], () =>
      toActivity(row, rowFavorites, rowRatings),
    );
  });

  const visitRatings = groupBy(rowsOfTable(tables, 'visit_ratings', 'created'), 'entry_id');
  const entryFiles = groupBy(rowsOfTable(tables, 'meal_plan_entry_files', 'created'), 'entry_id');

  const votes = groupBy(rowsOfTable(tables, 'feedback_votes', 'created'), 'feedback_id');
  const feedback = rowsOfTable(tables, 'feedback', 'newest').map((row) => {
    const rowVotes = votes.get(row.id) ?? [];
    return cached(row, rowVotes, () => toFeedback(row, rowVotes));
  });

  const contributions = groupBy(
    rowsOfTable(tables, 'shopping_contributions', 'created'),
    'item_id',
  );
  const items = rowsOfTable(tables, 'shopping_items', 'created').map((row) => {
    const rowContributions = contributions.get(row.id) ?? [];
    const pending = pendingItemIds?.has(row.id) === true;
    return cached(row, [...rowContributions, pending], () =>
      toItem(row, rowContributions, pending),
    );
  });

  const tripMembers = groupBy(rowsOfTable(tables, 'trip_members', 'created'), 'trip_id');
  const tripRatings = groupBy(rowsOfTable(tables, 'trip_ratings', 'created'), 'trip_id');
  const trips = rowsOfTable(tables, 'trips', 'created').map((row) => {
    const rowMembers = tripMembers.get(row.id) ?? [];
    const rowRatings = tripRatings.get(row.id) ?? [];
    return cached(row, [...rowMembers, null, ...rowRatings], () =>
      toTrip(row, rowMembers, rowRatings),
    );
  });

  const promptPins = groupBy(rowsOfTable(tables, 'saved_prompt_pins', 'created'), 'prompt_id');

  const ownSettings = Object.values(tables.notification_settings ?? {}).find(
    (row) => memberId !== undefined && row.member_id === memberId,
  );
  const notificationSettings = ownSettings
    ? cached(ownSettings, [], () => toNotificationSettings(ownSettings))
    : undefined;

  const next: HouseholdData = {
    household,
    areas: reuse(previous?.areas, plain(tables, 'areas', 'sort', toArea)),
    articles: reuse(previous?.articles, plain(tables, 'articles', 'created', toArticle)),
    stores: reuse(previous?.stores, plain(tables, 'stores', 'created', toStore)),
    recipes: reuse(previous?.recipes, recipes),
    collectionRecipes: reuse(
      previous?.collectionRecipes,
      plain(tables, 'collection_recipes', 'created', toCollectionRecipe),
    ),
    restaurants: reuse(previous?.restaurants, restaurants),
    activities: reuse(previous?.activities, activities),
    activityKinds: reuse(
      previous?.activityKinds,
      plain(tables, 'activity_kinds', 'created', toActivityKind),
    ),
    activitySeries: reuse(
      previous?.activitySeries,
      rowsOfTable(tables, 'activity_series', 'created').flatMap(
        (row) => cached(row, [], () => toActivitySeries(row)) ?? [],
      ),
    ),
    activitySeriesExceptions: reuse(
      previous?.activitySeriesExceptions,
      plain(tables, 'activity_series_exceptions', 'created', toSeriesException),
    ),
    seriesNotes: reuse(
      previous?.seriesNotes,
      plain(tables, 'activity_series_notes', 'created', toSeriesNote),
    ),
    planEntries: reuse(
      previous?.planEntries,
      rowsOfTable(tables, 'meal_plan_entries', 'created').map((row) => {
        const rowRatings = visitRatings.get(row.id) ?? [];
        const rowFiles = entryFiles.get(row.id) ?? [];
        return cached(row, [...rowRatings, null, ...rowFiles], () =>
          toPlanEntry(row, rowRatings, rowFiles),
        );
      }),
    ),
    items: reuse(previous?.items, items),
    shoppingRuns: reuse(
      previous?.shoppingRuns,
      plain(tables, 'shopping_runs', 'created', toShoppingRun),
    ),
    itemComments: reuse(
      previous?.itemComments,
      plain(tables, 'item_comments', 'created', toItemComment),
    ),
    recurringItems: reuse(
      previous?.recurringItems,
      rowsOfTable(tables, 'recurring_items', 'created').flatMap(
        (row) => cached(row, [], () => toRecurringItem(row)) ?? [],
      ),
    ),
    aiChats: reuse(
      previous?.aiChats,
      [...rowsOfTable(tables, 'ai_chats', 'newest')]
        .sort((a, b) => String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? '')))
        .flatMap((row) => cached(row, [], () => toAiChat(row)) ?? []),
    ),
    selectionItems: reuse(
      previous?.selectionItems,
      rowsOfTable(tables, 'selection_items', 'created').flatMap(
        (row) => cached(row, [], () => toSelectionItem(row)) ?? [],
      ),
    ),
    savedPrompts: reuse(
      previous?.savedPrompts,
      rowsOfTable(tables, 'saved_prompts', 'created').map((row) => {
        const rowPins = promptPins.get(row.id) ?? [];
        return cached(row, rowPins, () => toSavedPrompt(row, rowPins));
      }),
    ),
    workouts: reuse(previous?.workouts, plain(tables, 'workouts', 'created', toWorkout)),
    workoutSync,
    sportTypes: reuse(previous?.sportTypes, plain(tables, 'sport_types', 'created', toSportType)),
    equipment: reuse(previous?.equipment, plain(tables, 'equipment', 'created', toEquipment)),
    exercises: reuse(previous?.exercises, plain(tables, 'exercises', 'created', toExercise)),
    bodyProfiles: reuse(
      previous?.bodyProfiles,
      plain(tables, 'body_profiles', 'created', toBodyProfile),
    ),
    weightEntries: reuse(
      previous?.weightEntries,
      plain(tables, 'weight_entries', 'created', toWeightEntry),
    ),
    workoutTemplates: reuse(
      previous?.workoutTemplates,
      plain(tables, 'workout_templates', 'created', toWorkoutTemplate),
    ),
    circuitTemplates: reuse(
      previous?.circuitTemplates,
      plain(tables, 'circuit_templates', 'created', toCircuitTemplate).filter(
        (template): template is CircuitTemplate => template !== undefined,
      ),
    ),
    sportGoals: reuse(
      previous?.sportGoals,
      plain(tables, 'sport_goals', 'created', toSportGoal).filter(
        (goal): goal is SportGoal => goal !== undefined,
      ),
    ),
    chores: reuse(previous?.chores, plain(tables, 'chores', 'created', toChore)),
    choreEvents: reuse(
      previous?.choreEvents,
      plain(tables, 'chore_events', 'doneOn', toChoreEvent),
    ),
    trips: reuse(previous?.trips, trips),
    feedback: reuse(previous?.feedback, feedback),
    packingBags: reuse(
      previous?.packingBags,
      plain(tables, 'packing_bags', 'created', toPackingBag),
    ),
    packingBagItems: reuse(
      previous?.packingBagItems,
      plain(tables, 'packing_bag_items', 'created', toPackingBagItem),
    ),
    packingListBags: reuse(
      previous?.packingListBags,
      plain(tables, 'packing_list_bags', 'created', toPackingListBag),
    ),
    packingItems: reuse(
      previous?.packingItems,
      plain(tables, 'packing_items', 'created', toPackingItem),
    ),
    notificationSettings,
  };
  if (
    previous &&
    (Object.keys(next) as (keyof HouseholdData)[]).every((key) => next[key] === previous[key])
  ) {
    return previous;
  }
  return next;
}

/** Everyone whose profile the user can see (own and co-members), in sign-up order. */
export function rowsToMembers(small: Record<string, SmallRow[]>, previous?: Member[]): Member[] {
  const members = sorted(small.profiles ?? [], 'created').map((row) =>
    cached(row, [], () => {
      const r = row as Partial<Tables<'profiles'>>;
      return {
        id: String(r.id),
        name: r.name ?? '',
        color: r.color ?? '',
        dietPreference: (r.diet_preference ?? 'flexible') as Member['dietPreference'],
        dislikes: r.dislikes ?? [],
      } satisfies Member;
    }),
  );
  return reuse(previous, members);
}
