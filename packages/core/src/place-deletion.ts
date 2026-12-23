import type { Id, ISODate, ItemComment, MealPlanEntry } from './types';

// What deleting a restaurant or an activity does to the meal plan (spec 0024, REQ-010). The
// server's delete_restaurant / delete_activity apply the same rules in one transaction; the device
// uses this to show the deletion at once.

export type PlaceKind = 'restaurant' | 'activity';

export interface PlaceDeletionEffect {
  /** Entries up to and including today, now free text. */
  converted: MealPlanEntry[];
  /** Entries on a later day or without a day (vorgemerkt). */
  removedIds: Id[];
}

/**
 * Entries of the restaurant or activity up to and including `today` (today counts as history)
 * become free text with the name and the Zusatz in parentheses ("Eislaufen (Halle Nord)"), without
 * the reference, the Zusatz and the time (free text has none); eaters, guests and the reminder
 * stay. Entries on a later day and those without a day go. Other entries are not touched.
 */
export function placeDeletionEffect(
  entries: readonly MealPlanEntry[],
  kind: PlaceKind,
  place: { id: Id; name: string },
  today: ISODate,
): PlaceDeletionEffect {
  const converted: MealPlanEntry[] = [];
  const removedIds: Id[] = [];
  for (const entry of entries) {
    const target = kind === 'restaurant' ? entry.restaurantId : entry.activityId;
    if (target !== place.id) continue;
    if (entry.date === null || entry.date > today) {
      removedIds.push(entry.id);
      continue;
    }
    const text = entry.note ? `${place.name} (${entry.note})` : place.name;
    const next: MealPlanEntry = {
      ...entry,
      kind: 'text',
      text,
      note: undefined,
      startsAt: undefined,
    };
    if (kind === 'restaurant') next.restaurantId = undefined;
    else next.activityId = undefined;
    converted.push(next);
  }
  return { converted, removedIds };
}

/** The comments under „Wie war's?“ of these entries (spec 0098, REQ-001). */
export function visitCommentCount(entries: readonly MealPlanEntry[]): number {
  return entries.reduce(
    (sum, entry) => sum + Object.values(entry.comments ?? {}).filter((text) => text !== '').length,
    0,
  );
}

/**
 * Spec 0218, REQ-003 (L15-03): what the question before deleting a restaurant or an activity
 * names, as for a recipe (`recipeDeletionQuestion`): entries that go, entries kept as text, its
 * stars and the comments at it and under „Wie war's?“ of its entries (the server deletes the
 * visit ratings of every entry that loses its reference, spec 0218 Entscheidung 4).
 */
export function placeDeletionCounts(input: {
  kind: PlaceKind;
  place: { id: Id; name: string; ratings: Record<Id, number> };
  entries: readonly MealPlanEntry[];
  today: ISODate;
  comments: readonly ItemComment[];
}): { removed: number; kept: number; ratings: number; comments: number } {
  const { kind, place } = input;
  const effect = placeDeletionEffect(input.entries, kind, place, input.today);
  const own = input.entries.filter(
    (entry) => (kind === 'restaurant' ? entry.restaurantId : entry.activityId) === place.id,
  );
  const atPlace = input.comments.filter(
    (comment) => (kind === 'restaurant' ? comment.restaurantId : comment.activityId) === place.id,
  );
  return {
    removed: effect.removedIds.length,
    kept: effect.converted.length,
    ratings: Object.keys(place.ratings).length,
    comments: atPlace.length + visitCommentCount(own),
  };
}
