import { visitsOf } from './meal-plan';
import { minRatingLabel, orderByShuffle, type MinRating } from './recipe-list';
import { fuzzyIncludes, normalizeText } from './text';
import type { Activity, ActivityKind, Id, ISODate, MealPlanEntry } from './types';
import type { RatingAverages } from './visit-ratings';

/**
 * An existing activity with the same normalised name ("bouldern" → "Bouldern"). Same rule as the
 * unique `name_key` in the database, which the client fills with normalizeText.
 */
export function findDuplicateActivity(name: string, activities: Activity[]): Activity | undefined {
  const key = normalizeText(name);
  if (key === '') return undefined;
  return activities.find((activity) => normalizeText(activity.name) === key);
}

/**
 * The search of "Aktivitäten" and of "Einplanen" (spec 0031, REQ-021): name, description, place
 * and address. An empty search matches every activity.
 */
export function activityMatches(query: string, activity: Activity): boolean {
  if (!query.trim()) return true;
  return [activity.name, activity.description, activity.placeName, activity.address].some(
    (field) => field !== undefined && fuzzyIncludes(query, field),
  );
}

export type ActivitySort = 'recent' | 'rating' | 'new' | 'name' | 'random';

/**
 * The sort menu, with the same words and order as for restaurants (spec 0031, REQ-021; "Neu" and
 * "Zufall" from spec 0070, REQ-003).
 */
export const ACTIVITY_SORTS: readonly { value: ActivitySort; label: string }[] = [
  { value: 'recent', label: 'Zuletzt besucht' },
  { value: 'rating', label: 'Bewertung' },
  { value: 'new', label: 'Neu' },
  { value: 'name', label: 'A–Z' },
  { value: 'random', label: 'Zufall' },
];

export interface ActivitySortContext {
  /** The household average per activity (averageRatings). */
  averages: RatingAverages;
  /** The meal plan; what was done is an activity entry up to today (visitsOf). */
  entries: MealPlanEntry[];
  today: ISODate;
  /** The stored random order for "Zufall". */
  shuffle: readonly Id[];
}

/**
 * "Bewertung": the household average (spec 0079, Entscheidung 4), best first, unrated last; "Zuletzt besucht": the last time first,
 * never done last (AC-053). Ties and "A–Z" go by name.
 */
export function sortActivities(
  activities: readonly Activity[],
  sort: ActivitySort,
  context: ActivitySortContext,
): Activity[] {
  if (sort === 'random') return orderByShuffle(activities, context.shuffle, (entry) => entry.name);
  const daysSince = new Map(
    sort === 'recent'
      ? activities.map((activity) => [
          activity.id,
          visitsOf('activity', activity.id, context.entries, context.today).daysSince ??
            Number.POSITIVE_INFINITY,
        ])
      : [],
  );
  const compare = (a: Activity, b: Activity): number => {
    if (sort === 'rating')
      return (context.averages.get(b.id) ?? 0) - (context.averages.get(a.id) ?? 0);
    if (sort === 'new') return b.createdAt.localeCompare(a.createdAt);
    if (sort === 'recent') {
      const daysA = daysSince.get(a.id) ?? Number.POSITIVE_INFINITY;
      const daysB = daysSince.get(b.id) ?? Number.POSITIVE_INFINITY;
      return daysA === daysB ? 0 : daysA - daysB;
    }
    return 0;
  };
  return [...activities].sort((a, b) => compare(a, b) || a.name.localeCompare(b.name, 'de'));
}

/**
 * The filter of "Aktivitäten" (spec 0070, REQ-009): the common values of every list of "Erleben"
 * (Favoriten, Auswahl, Bewertung) and its own "Art"; "Merken" stays apart (spec 0041).
 */
export interface ActivityListFilter {
  /** Own favourites. */
  favorites: boolean;
  /** Only what is in the household's "Auswahl" (AC-033). */
  selection: boolean;
  /** A kind's id, "none" for activities without a kind (AC-034), undefined for all. */
  kind?: Id | 'none';
  /** The household average from this value on, as for restaurants. */
  minRating?: MinRating;
}

export const EMPTY_ACTIVITY_LIST_FILTER: ActivityListFilter = {
  favorites: false,
  selection: false,
};

/** The activities that pass every value of the filter, in the given order. */
export function filterActivities(
  activities: readonly Activity[],
  filter: ActivityListFilter,
  me: Id,
  selectedIds: ReadonlySet<Id>,
  averages: RatingAverages = new Map(),
): Activity[] {
  const { kind, minRating } = filter;
  return activities.filter((activity) => {
    if (filter.favorites && !activity.favoriteOf.includes(me)) return false;
    if (filter.selection && !selectedIds.has(activity.id)) return false;
    if (kind === 'none' && activity.kindId !== undefined) return false;
    if (kind !== undefined && kind !== 'none' && activity.kindId !== kind) return false;
    return minRating === undefined || (averages.get(activity.id) ?? 0) >= minRating;
  });
}

/** n in "Filter (n)": every active value, quick chips included. */
export function activityFilterCount(filter: ActivityListFilter): number {
  return (
    Number(filter.favorites) +
    Number(filter.selection) +
    Number(filter.kind !== undefined) +
    Number(filter.minRating !== undefined)
  );
}

export type ActivityFilterChip =
  | { kind: 'kind'; value: Id | 'none'; label: string }
  | { kind: 'rating'; value: MinRating; label: string };

/** Active values without a quick chip, with ✕: Art ("Ohne Art"), Bewertung. */
export function activityFilterChips(
  filter: ActivityListFilter,
  kinds: readonly ActivityKind[],
): ActivityFilterChip[] {
  const chips: ActivityFilterChip[] = [];
  if (filter.kind !== undefined) {
    const label =
      filter.kind === 'none'
        ? 'Ohne Art'
        : (kinds.find((entry) => entry.id === filter.kind)?.name ?? 'Art');
    chips.push({ kind: 'kind', value: filter.kind, label });
  }
  if (filter.minRating !== undefined) {
    chips.push({
      kind: 'rating',
      value: filter.minRating,
      label: minRatingLabel(filter.minRating),
    });
  }
  return chips;
}

export function removeActivityFilterChip(
  filter: ActivityListFilter,
  chip: ActivityFilterChip,
): ActivityListFilter {
  const next = { ...filter };
  if (chip.kind === 'kind') delete next.kind;
  else delete next.minRating;
  return next;
}
