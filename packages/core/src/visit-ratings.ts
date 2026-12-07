import { formatStars } from './ratings';
import type { CollectionRecipe, Id, ISODate, MealPlanEntry } from './types';

// Spec 0079 "Besuchsbewertung": stars per member for one plan entry, beside the rating at the
// recipe, restaurant or activity itself ("Bewertung am Eintrag"). Nothing but the stars is stored;
// the average is computed here, online and offline alike. The rules of the database
// (set_visit_rating, supabase/migrations) are the same as in canRateVisit and withVisitRating.

/** What a recipe (also a collection), a restaurant and an activity have in common. */
export interface RatedItem {
  id: Id;
  /** Stars per member, set at the entry itself or taken over from the first rated visit. */
  ratings: Record<Id, number>;
  /** Per member the plan entry the rating was taken over from; missing = set by hand. */
  ratedFrom?: Record<Id, Id>;
}

/** The household average per id of a recipe, restaurant or activity; unrated ones are missing. */
export type RatingAverages = ReadonlyMap<Id, number>;

export type RatableKind = 'recipe' | 'restaurant' | 'activity';

/** The recipe, restaurant or activity a plan entry can rate; none for free text and leftovers. */
export function ratedTargetId(entry: MealPlanEntry): Id | undefined {
  if (entry.kind === 'recipe') return entry.recipeId;
  if (entry.kind === 'restaurant') return entry.restaurantId;
  if (entry.kind === 'activity') return entry.activityId;
  return undefined;
}

function wasDone(entry: MealPlanEntry, today: ISODate): boolean {
  return entry.date !== null && entry.date <= today && !entry.notDone;
}

/** An empty "Wer ist dabei?" means everyone (spec 0011, Offene Frage 8). */
function wasThere(entry: MealPlanEntry, memberId: Id): boolean {
  return entry.eaterIds.length === 0 || entry.eaterIds.includes(memberId);
}

/**
 * A time of a recipe, restaurant or activity that happened (spec 0079, REQ-008): up to today and
 * not "Nicht gemacht". The calendar shows "Wie war’s?" there, whoever looks at it.
 */
export function isPastVisit(entry: MealPlanEntry, today: ISODate): boolean {
  return ratedTargetId(entry) !== undefined && wasDone(entry, today);
}

/** Why the own stars are missing at a past time (REQ-008): she is not among who was there. */
export function notThereHint(entry: MealPlanEntry): string {
  const field = entry.kind === 'activity' ? 'Wer ist dabei?' : 'Wer isst mit?';
  return `Bewerten kann, wer dabei war – trag dich unter „${field}“ ein.`;
}

/** Whether the member may rate this visit (AC-009): done, up to today, and she was there. */
export function canRateVisit(entry: MealPlanEntry, memberId: Id, today: ISODate): boolean {
  return ratedTargetId(entry) !== undefined && wasDone(entry, today) && wasThere(entry, memberId);
}

/**
 * The stars of a visit that count, as [member, stars]: none while it is "Nicht gemacht", later than
 * today or without a day, and none of a member who is no longer among the eaters (REQ-006).
 */
export function countedVisitRatings(entry: MealPlanEntry, today: ISODate): [Id, number][] {
  return Object.entries(entry.ratings ?? {}).filter(([memberId]) =>
    canRateVisit(entry, memberId, today),
  );
}

/** The household average of one visit (spec 0079, REQ-007): the stars that count, else none. */
export function visitAverage(entry: MealPlanEntry, today: ISODate): number | undefined {
  const stars = countedVisitRatings(entry, today).map(([, value]) => value);
  if (stars.length === 0) return undefined;
  return stars.reduce((sum, value) => sum + value, 0) / stars.length;
}

/** The hint after rating one visit: "★ 4 für Pizzeria Mario", "★ 4,5 für …" (review 03.12., 17). */
export function visitRatedMessage(stars: number, title: string): string {
  return `★ ${formatStars(stars)} für ${title}`;
}

/**
 * What the question before removing a plan entry adds when it has stars (REQ-006): they go with it,
 * without "Rückgängig" (Enrico, 03.12.). Also those hidden by "Nicht gemacht".
 */
export function lostStarsText(entry: MealPlanEntry): string | undefined {
  const people = Object.keys(entry.ratings ?? {}).length;
  if (people === 0) return undefined;
  const whose = people === 1 ? '' : ` von ${people} Personen`;
  return `Die Sterne${whose} für dieses Mal gehen mit verloren.`;
}

/** Every counting star value of one item: the visits, then the ratings at the item itself. */
function countedStars(item: RatedItem, visits: readonly MealPlanEntry[], today: ISODate): number[] {
  const counted = visits.map((entry) => ({ entry, ratings: countedVisitRatings(entry, today) }));
  // A taken-over rating counts with its visit, not a second time (REQ-003); once the visit is gone
  // or does not count, it stands for itself (REQ-006).
  const atItem = Object.entries(item.ratings).filter(([memberId]) => {
    const from = item.ratedFrom?.[memberId];
    return !counted.some(
      ({ entry, ratings }) => entry.id === from && ratings.some(([id]) => id === memberId),
    );
  });
  return [...counted.flatMap(({ ratings }) => ratings), ...atItem].map(([, stars]) => stars);
}

function visitsByTarget(entries: readonly MealPlanEntry[]): Map<Id, MealPlanEntry[]> {
  const byTarget = new Map<Id, MealPlanEntry[]>();
  for (const entry of entries) {
    if (entry.ratings === undefined) continue;
    const target = ratedTargetId(entry);
    if (target === undefined) continue;
    byTarget.set(target, [...(byTarget.get(target) ?? []), entry]);
  }
  return byTarget;
}

/**
 * The household average of every item (REQ-003): all ratings at the item and of all its visits, of
 * all members, each counting the same; a taken-over first rating counts once.
 */
export function averageRatings(
  items: readonly RatedItem[],
  entries: readonly MealPlanEntry[],
  today: ISODate,
): RatingAverages {
  const visits = visitsByTarget(entries);
  return new Map(
    items.flatMap((item): [Id, number][] => {
      const stars = countedStars(item, visits.get(item.id) ?? [], today);
      if (stars.length === 0) return [];
      return [[item.id, stars.reduce((sum, value) => sum + value, 0) / stars.length]];
    }),
  );
}

/** How many ratings the average of one item is made of. */
export function ratingCount(
  item: RatedItem,
  entries: readonly MealPlanEntry[],
  today: ISODate,
): number {
  return countedStars(item, visitsByTarget(entries).get(item.id) ?? [], today).length;
}

/**
 * The times of one item up to today, newest first (REQ-005): "Besuche", "Verlauf", "Gekocht". For a
 * recipe also the times it was part of a planned collection, as "Zuletzt gekocht" counts them;
 * those stars belong to the collection.
 */
export function visitHistory(
  kind: RatableKind,
  id: Id,
  entries: readonly MealPlanEntry[],
  collectionRecipes: readonly CollectionRecipe[],
  today: ISODate,
): MealPlanEntry[] {
  const targets = new Set([id]);
  if (kind === 'recipe') {
    for (const row of collectionRecipes) if (row.recipeId === id) targets.add(row.collectionId);
  }
  return entries
    .filter((entry) => {
      const target = entry.kind === kind ? ratedTargetId(entry) : undefined;
      return target !== undefined && targets.has(target) && wasDone(entry, today);
    })
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || (a.id < b.id ? 1 : -1));
}

function without<T>(values: Readonly<Record<Id, T>>, key: Id): Record<Id, T> {
  return Object.fromEntries(Object.entries(values).filter(([id]) => id !== key));
}

/**
 * A member rates one visit (or takes the stars back with null), as set_visit_rating does it
 * (REQ-002): without a rating of her own at the item the stars are taken over there too, and follow
 * the visit as long as they come from it; a rating set by hand is never touched.
 */
export function withVisitRating<T extends RatedItem>(
  item: T,
  entry: MealPlanEntry,
  memberId: Id,
  stars: number | null,
): { item: T; entry: MealPlanEntry } {
  const follows = item.ratedFrom?.[memberId] === entry.id;
  if (stars === null) {
    // Spec 0098, AC-003: the comment goes with the stars.
    const comments = entry.comments && without(entry.comments, memberId);
    const rated = {
      ...entry,
      ratings: without(entry.ratings ?? {}, memberId),
      ...(comments ? { comments } : {}),
    };
    if (!follows) return { item, entry: rated };
    return {
      item: {
        ...item,
        ratings: without(item.ratings, memberId),
        ratedFrom: without(item.ratedFrom ?? {}, memberId),
      },
      entry: rated,
    };
  }
  const rated = { ...entry, ratings: { ...entry.ratings, [memberId]: stars } };
  if (item.ratings[memberId] !== undefined && !follows) return { item, entry: rated };
  return {
    item: {
      ...item,
      ratings: { ...item.ratings, [memberId]: stars },
      ratedFrom: { ...item.ratedFrom, [memberId]: entry.id },
    },
    entry: rated,
  };
}

/** A rating at the item set by hand stands for itself from then on (REQ-004). */
export function ratedByHand(
  ratedFrom: Readonly<Record<Id, Id>> | undefined,
  memberId: Id,
): Record<Id, Id> | undefined {
  return ratedFrom && without(ratedFrom, memberId);
}

/**
 * "Letztes Mal" beside the open stars of a visit: the member's own stars of the latest earlier
 * visit, else her rating at the item when she set it by hand.
 */
export function lastOwnRating(
  item: RatedItem,
  entry: MealPlanEntry,
  entries: readonly MealPlanEntry[],
  memberId: Id,
  today: ISODate,
): number | undefined {
  const date = entry.date ?? today;
  let last: { date: ISODate; stars: number } | undefined;
  for (const other of visitsByTarget(entries).get(item.id) ?? []) {
    if (other.date === null || other.date >= date) continue;
    if (last !== undefined && other.date <= last.date) continue;
    const own = countedVisitRatings(other, today).find(([id]) => id === memberId);
    if (own) last = { date: other.date, stars: own[1] };
  }
  if (last) return last.stars;
  return item.ratedFrom?.[memberId] === undefined ? item.ratings[memberId] : undefined;
}
