import { addDays, daysBetween, formatShortDate, weekdayLong, weekdayShort } from './dates';
import { entriesForDay } from './meal-plan';
import { formatStars } from './ratings';
import { canRateTrip, tripRatingTitle } from './trip-ratings';
import { tripKindLabel } from './trips';
import type { Activity, Id, ISODate, MealPlanEntry, Recipe, Restaurant, Trip } from './types';
import { canRateVisit, lastOwnRating } from './visit-ratings';

// "Wie war's?" (spec 0011, REQ-003; per entry since spec 0079): every past time a member has not
// rated yet (spec 0094).

/** How many days before today "Wie war's?" looks back (spec 0094, Entscheidung 1). */
export const RECAP_DAYS = 365;

export interface RecapVisit {
  /** The plan entry the stars are for; "Nicht gemacht" marks this one. */
  entry: MealPlanEntry;
  kind: 'recipe' | 'collection' | 'restaurant' | 'activity';
  /** The recipe (also a collection), restaurant or activity that was planned. */
  targetId: Id;
  title: string;
  /** "Letztes Mal": the stars start empty and show it faded (spec 0020, AC-040; spec 0079). */
  stars?: number;
}

/** A trip in the stack (spec 0099, REQ-002): its stars and comment go to the trip. */
export interface RecapTrip {
  kind: 'trip';
  trip: Trip;
  targetId: Id;
  /** Its note, else "Reise vom 1.–8.12." (spec 0099, Entscheidung 3). */
  title: string;
  /** Its last day: where it stands in the stack. */
  date: ISODate;
}

export type RecapItem = RecapVisit | RecapTrip;

/** The window "Eintrag öffnen" opens for a row of "Wie war's?" (spec 0106, REQ-001). */
export type RecapEntryWindow =
  | { kind: 'entry'; entryId: Id }
  /** A Termin of a series has no plan entry of its own: the window of the Termin (spec 0041). */
  | { kind: 'series'; seriesId: Id; on: ISODate }
  | { kind: 'trip'; tripId: Id };

export function recapEntryWindow(item: RecapItem): RecapEntryWindow {
  if (item.kind === 'trip') return { kind: 'trip', tripId: item.trip.id };
  const { series } = item.entry;
  if (series) return { kind: 'series', seriesId: series.seriesId, on: series.on };
  return { kind: 'entry', entryId: item.entry.id };
}

type Rated = Pick<Recipe, 'id' | 'ratings' | 'ratedFrom'>;

interface RecapInput {
  entries: MealPlanEntry[];
  recipesById: Record<Id, Recipe>;
  restaurantsById: Record<Id, Restaurant>;
  activitiesById: Record<Id, Activity>;
  memberId: Id;
  today: ISODate;
  slotOrder: Id[];
}

/**
 * The rows of "Wie war's?" for one member (AC-015, AC-016, AC-021; spec 0094, REQ-001): recipes,
 * restaurants and activities planned from today − RECAP_DAYS to yesterday, without free text,
 * leftovers and entries marked "nicht gekocht"/"nicht gemacht", only where the member stood under
 * "Wer isst mit?" (empty = everyone, Offene Frage 8). Every entry is asked by itself, also the same
 * dish twice (spec 0079, AC-002), until the member rated that time; a rating at the recipe,
 * restaurant or activity itself only stands beside it as "Letztes Mal". Youngest day first, within
 * a day in the order of the day (Tageszeit, then kind).
 */
export function recapItems(input: RecapInput & { trips?: undefined }): RecapVisit[];
/**
 * With the trips (spec 0099, REQ-002): every trip that is no draft, ended yesterday up to
 * RECAP_DAYS back, had the member on it and is not rated by her, before the visits of its last day.
 */
export function recapItems(input: RecapInput & { trips: readonly Trip[] }): RecapItem[];
export function recapItems(input: RecapInput & { trips?: readonly Trip[] }): RecapItem[] {
  const { memberId } = input;
  const items: RecapItem[] = [];

  const target = (
    entry: MealPlanEntry,
  ): { kind: RecapVisit['kind']; id: Id; title: string; rated: Rated } | undefined => {
    if (entry.kind === 'recipe' && entry.recipeId !== undefined) {
      const recipe = input.recipesById[entry.recipeId];
      return (
        recipe && {
          kind: recipe.kind === 'collection' ? 'collection' : 'recipe',
          id: recipe.id,
          title: recipe.title,
          rated: recipe,
        }
      );
    }
    if (entry.kind === 'restaurant' && entry.restaurantId !== undefined) {
      const place = input.restaurantsById[entry.restaurantId];
      return place && { kind: 'restaurant', id: place.id, title: place.name, rated: place };
    }
    if (entry.kind === 'activity' && entry.activityId !== undefined) {
      const activity = input.activitiesById[entry.activityId];
      return (
        activity && { kind: 'activity', id: activity.id, title: activity.name, rated: activity }
      );
    }
    return undefined;
  };

  const first = addDays(input.today, -RECAP_DAYS);
  const inRange = input.entries.filter(
    (entry) => entry.date !== null && entry.date >= first && entry.date < input.today,
  );
  const trips = (input.trips ?? []).filter(
    (trip) =>
      trip.to >= first &&
      trip.to < input.today &&
      canRateTrip(trip, memberId, input.today) &&
      trip.ratings?.[memberId] === undefined,
  );
  const dates = [
    ...new Set([...inRange.map((entry) => entry.date as ISODate), ...trips.map((trip) => trip.to)]),
  ]
    .sort()
    .reverse();
  for (const date of dates) {
    for (const trip of trips) {
      if (trip.to !== date) continue;
      items.push({ kind: 'trip', trip, targetId: trip.id, title: tripRatingTitle(trip), date });
    }
    for (const entry of entriesForDay(inRange, date, input.slotOrder)) {
      if (!canRateVisit(entry, memberId, input.today)) continue;
      if (entry.ratings?.[memberId] !== undefined) continue;
      const found = target(entry);
      if (found === undefined) continue;
      const { rated } = found;
      items.push({
        entry,
        kind: found.kind,
        targetId: found.id,
        title: found.title,
        stars: lastOwnRating(rated, entry, input.entries, memberId, input.today),
      });
    }
  }
  return items;
}

/**
 * The day of a row: "gestern", "vorgestern", up to six days back the weekday ("Freitag", AC-015),
 * before that weekday and date ("Mo 16.11.", spec 0094, AC-005).
 */
export function recapDayLabel(date: ISODate, today: ISODate): string {
  if (date === addDays(today, -1)) return 'gestern';
  if (date === addDays(today, -2)) return 'vorgestern';
  if (daysBetween(date, today) <= 6) return weekdayLong(date);
  return `${weekdayShort(date)} ${formatShortDate(date)}`;
}

/** "Reise · bis vorgestern" above a trip in "Wie war's?" (spec 0099, AC-006). */
export function tripRecapKicker(trip: Pick<Trip, 'kind' | 'to'>, today: ISODate): string {
  return `${tripKindLabel(trip.kind)} · bis ${recapDayLabel(trip.to, today)}`;
}

/**
 * The faded earlier rating beside empty stars (spec 0020, REQ-009, AC-040, AC-042): "Letztes Mal
 * ★ 4", "Letztes Mal ★ 3,5"; undefined without an own rating (then no "Passt so" either).
 */
export function recapEarlierLabel(stars: number | undefined): string | undefined {
  return stars === undefined ? undefined : `Letztes Mal ★ ${formatStars(stars)}`;
}

/** The hint with "Rückgängig" after "Nicht gemacht" (spec 0020, REQ-008, AC-036). */
export function notDoneMessage(title: string): string {
  return `„${title}“ als nicht gemacht markiert`;
}

/**
 * The entry the stack of "Wie war's?" shows (spec 0057, REQ-001): the first of `preferred` (the
 * entry last touched, then the one shown so far) where it stands now; when none is open any more,
 * the one that took the place (at the end the last). So an entry leaving before it never swaps the
 * one under the finger, and one brought back by "Rückgängig" shows again. -1 when nothing is open.
 */
export function recapStackIndex(
  ids: readonly string[],
  preferred: readonly (string | undefined)[],
  lastIndex: number,
): number {
  if (ids.length === 0) return -1;
  for (const id of preferred) {
    const at = id === undefined ? -1 : ids.indexOf(id);
    if (at >= 0) return at;
  }
  return Math.min(Math.max(lastIndex, 0), ids.length - 1);
}
