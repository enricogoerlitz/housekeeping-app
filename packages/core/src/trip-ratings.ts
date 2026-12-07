import { formatShortDate } from './dates';
import { tripKindLabel } from './trips';
import type { Id, ISODate, Trip } from './types';

// Spec 0099 "Reisen bewerten": stars and an optional comment per person of a trip, from its last
// day on, never on a draft. The same rules as set_trip_rating (supabase/migrations).

/** The hint in place of the stars before the end of a trip (AC-002). */
export const TRIP_RATING_LATER = 'Bewerten nach der Reise';

/** Whether the member may rate the trip (AC-001–AC-004): on it, no draft, ended by today. */
export function canRateTrip(trip: Trip, memberId: Id, today: ISODate): boolean {
  return (
    trip.draft !== true &&
    trip.to <= today &&
    trip.members.some((member) => member.memberId === memberId)
  );
}

/** The stars that count, as [member, stars]: only of people still on the trip. */
export function countedTripRatings(trip: Trip): [Id, number][] {
  const people = new Set(trip.members.map((member) => member.memberId));
  return Object.entries(trip.ratings ?? {}).filter(([memberId]) => people.has(memberId));
}

/** The average of a trip ("★ 5,0"); undefined without stars. */
export function tripAverage(trip: Trip): number | undefined {
  const stars = countedTripRatings(trip).map(([, value]) => value);
  if (stars.length === 0) return undefined;
  return stars.reduce((sum, value) => sum + value, 0) / stars.length;
}

function without<T>(values: Readonly<Record<Id, T>> | undefined, key: Id): Record<Id, T> {
  return Object.fromEntries(Object.entries(values ?? {}).filter(([id]) => id !== key));
}

/**
 * The trip after a member rated it, as set_trip_rating does: stars with the comment (undefined
 * keeps hers, null removes it); null stars take both back.
 */
export function withTripRating(
  trip: Trip,
  memberId: Id,
  stars: number | null,
  comment?: string | null,
): Trip {
  if (stars === null) {
    return {
      ...trip,
      ratings: without(trip.ratings, memberId),
      comments: without(trip.comments, memberId),
    };
  }
  const comments =
    comment === undefined
      ? { ...trip.comments }
      : comment === null
        ? without(trip.comments, memberId)
        : { ...trip.comments, [memberId]: comment };
  return { ...trip, ratings: { ...trip.ratings, [memberId]: stars }, comments };
}

/** "1.–8.12.", "28.11.–3.12.", one day "1.12.". */
function periodText(from: ISODate, to: ISODate): string {
  if (from === to) return formatShortDate(from);
  if (from.slice(0, 7) === to.slice(0, 7)) {
    return `${Number(from.slice(8, 10))}.–${formatShortDate(to)}`;
  }
  return `${formatShortDate(from)}–${formatShortDate(to)}`;
}

/** The name of a trip (Entscheidung 3): its note, else "Reise vom 1.–8.12.". */
export function tripRatingTitle(trip: Trip): string {
  return trip.note ?? `${tripKindLabel(trip.kind)} vom ${periodText(trip.from, trip.to)}`;
}
