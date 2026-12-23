import {
  averageRatings,
  collectionContents,
  currentShoppingRun,
  householdTime,
  resolveShoppingStore,
  type Activity,
  type AppView,
  type ActivityKind,
  type Article,
  type CollectionContent,
  type CollectionRecipe,
  type Id,
  type Member,
  type PackingItem,
  type PackingListBag,
  type RatingAverages,
  type Recipe,
  type RecipeBook,
  type Restaurant,
  type Store,
  type HouseholdTime,
} from '@housekeeping/core';

import { useCallback, useMemo } from 'react';

import { useAppSelector, useDataSelector, type HouseholdData } from './store';

// Read side of the data interface. Every hook returns stored references, so components only
// re-render when that slice changed. Derived values are computed in core functions by the caller.

export const useToday = () => useAppSelector((state) => state.today);
export const useOffline = () => useAppSelector((state) => state.offline);
const useAllMembers = () => useAppSelector((state) => state.members);
export const useCurrentMemberId = () => useAppSelector((state) => state.currentMemberId);
export const useActiveHouseholdId = () => useAppSelector((state) => state.activeHouseholdId);
/** All households the current person belongs to (for the household switcher). */
export const useHouseholdsMap = () => useAppSelector((state) => state.households);

export const useHousehold = () => useDataSelector((data) => data.household);

/**
 * The household's clock (spec 0031, REQ-020): read it at the moment it is needed (a tap, a check),
 * never `new Date()` with a time zone in a component. The day is `useToday()`.
 */
export function useHouseholdClock(): () => HouseholdTime {
  const { timeZone } = useHousehold();
  return useCallback(() => householdTime(new Date(), timeZone), [timeZone]);
}
export const useAreas = () => useDataSelector((data) => data.areas);
export const useArticles = () => useDataSelector((data) => data.articles);
export const useStores = () => useDataSelector((data) => data.stores);
export const useRecipes = () => useDataSelector((data) => data.recipes);
/** Spec 0009: what every collection contains, in creation order (core orders them by sort). */
export const useCollectionRecipes = (): CollectionRecipe[] =>
  useDataSelector((data) => data.collectionRecipes);
export const useRestaurants = () => useDataSelector((data) => data.restaurants);
/** Newest first. */
export const useActivities = () => useDataSelector((data) => data.activities);
export const usePlanEntries = () => useDataSelector((data) => data.planEntries);

type Rated = Pick<HouseholdData, 'recipes' | 'restaurants' | 'activities' | 'planEntries'>;
let averagesCache: { data: Rated; today: string; averages: RatingAverages } | undefined;

/** Every tile asks for it, so the averages are computed once per change of what they depend on. */
function averagesOf(data: Rated, today: string): RatingAverages {
  const hit = averagesCache;
  if (
    hit &&
    hit.today === today &&
    hit.data.recipes === data.recipes &&
    hit.data.restaurants === data.restaurants &&
    hit.data.activities === data.activities &&
    hit.data.planEntries === data.planEntries
  ) {
    return hit.averages;
  }
  const { recipes, restaurants, activities, planEntries } = data;
  const averages = averageRatings([...recipes, ...restaurants, ...activities], planEntries, today);
  averagesCache = { data, today, averages };
  return averages;
}

/** Spec 0079, REQ-003: the household average of every recipe, restaurant and activity by id. */
export function useRatingAverages(): RatingAverages {
  const today = useToday();
  return useDataSelector((data) => averagesOf(data, today));
}
/** Spec 0041: "Aktivitätsarten" in creation order, series and their exceptions. */
export const useActivityKinds = () => useDataSelector((data) => data.activityKinds);
export const useActivitySeries = () => useDataSelector((data) => data.activitySeries);
export const useActivitySeriesExceptions = () =>
  useDataSelector((data) => data.activitySeriesExceptions);
/** Spec 0162: the Notiz of single Termine of a series. */
export const useSeriesNotes = () => useDataSelector((data) => data.seriesNotes);
/** Spec 0130: the household's Sportarten, Übungen and Geräte (REQ-001 to REQ-004). */
export const useSportTypes = () => useDataSelector((data) => data.sportTypes);
export const useExercises = () => useDataSelector((data) => data.exercises);
export const useEquipment = () => useDataSelector((data) => data.equipment);
/** Spec 0133: the household's Körperprofile and Gewichtseinträge (REQ-001, REQ-003). */
export const useBodyProfiles = () => useDataSelector((data) => data.bodyProfiles);
export const useWeightEntries = () => useDataSelector((data) => data.weightEntries);
/** Spec 0138: the household's Ziele (REQ-011, REQ-012). */
export const useSportGoals = () => useDataSelector((data) => data.sportGoals);
/** Spec 0142: the household's Vorlagen (REQ-002). */
export const useWorkoutTemplates = () => useDataSelector((data) => data.workoutTemplates);
/** Spec 0234: the household's Timer-Vorlagen. */
export const useCircuitTemplates = () => useDataSelector((data) => data.circuitTemplates);
export const useShoppingItems = () => useDataSelector((data) => data.items);
/** Spec 0108: the household's running Einkaufsgang, or undefined. */
export const useShoppingRun = () =>
  useDataSelector((data) => currentShoppingRun(data.shoppingRuns));
/** Spec 0060: "Dauerposten" in creation order. */
export const useRecurringItems = () => useDataSelector((data) => data.recurringItems);
/** Spec 0070, REQ-002: the shared selection. */
export const useSelectionItems = () => useDataSelector((data) => data.selectionItems);
/** Spec 0066: "Verlauf" of the KI-Agent, last used first. */
export const useAiChats = () => useDataSelector((data) => data.aiChats);
/** Spec 0101: the household's saved prompts of the AI Agent. */
export const useSavedPrompts = () => useDataSelector((data) => data.savedPrompts);
export const useChores = () => useDataSelector((data) => data.chores);
export const useChoreEvents = () => useDataSelector((data) => data.choreEvents);
/** Spec 0022: trips with their people, in creation order (core tripStripes). */
export const useTrips = () => useDataSelector((data) => data.trips);
/** Spec 0098: the comments at recipes, restaurants and activities. */
export const useItemComments = () => useDataSelector((data) => data.itemComments);
export const useFeedback = () => useDataSelector((data) => data.feedback);
/** Spec 0012: Reisetaschen and their Packstücke in creation order (core orderedBags, bagItemsOf). */
export const usePackingBags = () => useDataSelector((data) => data.packingBags);
export const usePackingBagItems = () => useDataSelector((data) => data.packingBagItems);
/** Every bag of a packing list and every Packstück of the household (calendar, Übersicht). */
export const usePackingListBags = () => useDataSelector((data) => data.packingListBags);
export const usePackingItems = () => useDataSelector((data) => data.packingItems);
/**
 * Spec 0051: the keys of the notices the signed-in member acknowledged in the active household
 * (her own row of notification_settings); empty until the first pull brought the row.
 */
export const useAcknowledgedNotices = (): readonly string[] =>
  useDataSelector((data) => data.notificationSettings?.acknowledgedNotices ?? NONE_ACKNOWLEDGED);
const NONE_ACKNOWLEDGED: readonly string[] = [];

/**
 * Spec 0067, REQ-001: the signed-in person's view, "normal" until the first pull brought her row;
 * offline the last one synced (AC-003).
 */
export const useAppView = (): AppView =>
  useDataSelector((data) => data.notificationSettings?.appView ?? 'normal');

export interface PackingList {
  listBags: PackingListBag[];
  items: PackingItem[];
}

/**
 * The packing list of a trip: its bags and those bags' Packstücke, in creation order; order them
 * with core packingSections. Recomputed only when the id or the packing rows change.
 */
export function usePackingList(tripId: Id): PackingList {
  const listBags = usePackingListBags();
  const items = usePackingItems();
  return useMemo(() => {
    const own = listBags.filter((bag) => bag.tripId === tripId);
    const bagIds = new Set(own.map((bag) => bag.id));
    return { listBags: own, items: items.filter((item) => bagIds.has(item.listBagId)) };
  }, [tripId, listBags, items]);
}

/**
 * The store "Einkaufen" sorts for (spec 0006, D26): the one chosen on this device, else the
 * household's default store; undefined = "Ohne Markt – nach Bereichen".
 */
export function useShoppingStore(): Store | undefined {
  const stores = useStores();
  const household = useHousehold();
  const choice = useAppSelector((state) => state.storeChoices?.[state.activeHouseholdId]);
  return resolveShoppingStore(stores, choice, household.defaultStoreId);
}

const byIdCache = new WeakMap<object, Record<Id, unknown>>();
/**
 * Index of a stored array by id, cached per array instance. Without a prototype, so an id from
 * the address like `constructor` or `toString` finds nothing instead of an Object method.
 */
export function indexById<T extends { id: Id }>(list: T[]): Record<Id, T> {
  const cached = byIdCache.get(list);
  if (cached) return cached as Record<Id, T>;
  const index = Object.create(null) as Record<Id, T>;
  for (const entry of list) index[entry.id] = entry;
  byIdCache.set(list, index);
  return index;
}

export function useArticlesById(): Record<Id, Article> {
  return indexById(useArticles());
}
export function useRecipesById(): Record<Id, Recipe> {
  return indexById(useRecipes());
}
export function useRestaurantsById(): Record<Id, Restaurant> {
  return indexById(useRestaurants());
}
export function useRestaurant(id: Id | undefined): Restaurant | undefined {
  const restaurants = useRestaurantsById();
  return id ? restaurants[id] : undefined;
}
export function useActivitiesById(): Record<Id, Activity> {
  return indexById(useActivities());
}
export function useActivityKindsById(): Record<Id, ActivityKind> {
  return indexById(useActivityKinds());
}
export function useActivity(id: Id | undefined): Activity | undefined {
  const activities = useActivitiesById();
  return id ? activities[id] : undefined;
}
export function useRecipe(id: Id | undefined): Recipe | undefined {
  const recipes = useRecipesById();
  return id ? recipes[id] : undefined;
}

const membersCache = new WeakMap<object, Map<string, Member[]>>();
/** Members of the active household, in household order. */
export function useMembers(): Member[] {
  const all = useAllMembers();
  const household = useHousehold();
  let perMembers = membersCache.get(all);
  if (!perMembers) {
    perMembers = new Map();
    membersCache.set(all, perMembers);
  }
  const key = household.memberIds.join(',');
  let result = perMembers.get(key);
  if (!result) {
    result = household.memberIds.flatMap((id) => all.find((member) => member.id === id) ?? []);
    perMembers.set(key, result);
  }
  return result;
}
export function useMembersById(): Record<Id, Member> {
  return indexById(useAllMembers());
}
export function useCurrentMember(): Member {
  const members = useAllMembers();
  const id = useCurrentMemberId();
  const member = members.find((candidate) => candidate.id === id) ?? members[0];
  if (!member) throw new Error('No members');
  return member;
}

const bookCache = new WeakMap<object, WeakMap<object, RecipeBook>>();
/**
 * The household's recipes with what each collection contains (spec 0009), the context core needs
 * for collections (filter, list picker, diet). The same object while neither changed.
 */
export function useRecipeBook(): RecipeBook {
  const recipes = useRecipes();
  const collectionRecipes = useCollectionRecipes();
  let perRows = bookCache.get(recipes);
  if (!perRows) {
    perRows = new WeakMap();
    bookCache.set(recipes, perRows);
  }
  let book = perRows.get(collectionRecipes);
  if (!book) {
    book = { recipesById: indexById(recipes), collectionRecipes };
    perRows.set(collectionRecipes, book);
  }
  return book;
}

/**
 * What a collection contains, resolved (core collectionContents: by sort, portions and variant
 * resolved, rows of recipes missing locally left out); [] for an unknown id or a recipe.
 */
export function useCollectionContents(collectionId: Id | undefined): CollectionContent[] {
  const book = useRecipeBook();
  const collection = collectionId ? book.recipesById[collectionId] : undefined;
  return useMemo(
    () =>
      collection?.kind === 'collection'
        ? collectionContents(collection, book.collectionRecipes, book.recipesById)
        : [],
    [collection, book],
  );
}
