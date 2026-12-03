import {
  canDoChoreOn,
  choreDayLabel,
  choreDueOn,
  choreDueState,
  choreIsPaused,
  choreNextDate,
  choreShownOn,
  choreTurn,
  choreWaitsFor,
  firstFreeDay,
  flexibleProgress,
  FLEXIBLE_DUE_FROM,
  storedDueOn,
  type ChoreAway,
} from './chore-schedule';
import { addDays, toISODate } from './dates';
import { tripsAway } from './trips';
import type { Chore, Id, ISODate, Trip } from './types';

// Why a chore stands on another day than its own (spec 0080, REQ-003). What a trip moves is
// computed like the date itself, so the reason is gone with the trip; what somebody moved by hand
// is stored by the database (Chore.postponed).

export interface ChoreReason {
  key: 'hand' | 'trip' | 'standIn';
  /** "Verschoben von Fr 11.12.: Enrico ist auf Reise bis So 13.12.". */
  text: string;
  /** The trip to open from here. */
  tripId?: Id;
}

function nameOf(away: ChoreAway, id: Id | undefined): string | undefined {
  return away.members.find((member) => member.id === id)?.name;
}

function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} und ${names[names.length - 1] ?? ''}`;
}

/** The trip that ends last, so its end is the end of the waiting. */
function lastEnding(trips: readonly Trip[]): Trip | undefined {
  return [...trips].sort((a, b) => b.to.localeCompare(a.to))[0];
}

/** "Verschoben von Fr 11.12. von Nadja am Mi 9.12." (AC-007); gone on the old day (AC-008). */
export function postponedReason(
  chore: Chore,
  today: ISODate,
  away: ChoreAway,
): ChoreReason | undefined {
  const { postponed, nextDueOn } = chore;
  if (!postponed || nextDueOn === undefined || nextDueOn === postponed.from) return undefined;
  const name = nameOf(away, postponed.by);
  const day = toISODate(new Date(postponed.at));
  return {
    key: 'hand',
    text: [
      `Verschoben von ${choreDayLabel(postponed.from, today)}`,
      ...(name ? [`von ${name}`] : []),
      `am ${choreDayLabel(day, today)}`,
    ].join(' '),
  };
}

/**
 * "Verschoben von Fr 11.12.: Enrico ist auf Reise bis So 13.12." for a date of the rhythm (`from`)
 * that shows up on `shown` (AC-006): who was away on the last day of waiting. A nearly due flexible
 * chore has no day that moved (`from` undefined): "Wartet: …".
 */
export function tripReason(
  chore: Chore,
  from: ISODate | undefined,
  shown: ISODate,
  today: ISODate,
  away: ChoreAway,
): ChoreReason | undefined {
  if (from !== undefined && from >= shown) return undefined;
  const last = addDays(shown, -1);
  if (canDoChoreOn(chore, last, away)) return undefined;
  const people = choreWaitsFor(chore, away).filter(
    (id) => tripsAway(id, last, away.trips).length > 0,
  );
  const names = people.flatMap((id) => nameOf(away, id) ?? []);
  if (names.length === 0) return undefined;
  // Somebody is back on `shown`: one of these trips ends on the last day of waiting.
  const trips = people.flatMap((id) => tripsAway(id, last, away.trips));
  const trip = trips.find((candidate) => candidate.to === last) ?? lastEnding(trips);
  const past = last < today;
  const verb = names.length === 1 ? (past ? 'war' : 'ist') : past ? 'waren' : 'sind';
  const moved = from === undefined ? 'Wartet' : `Verschoben von ${choreDayLabel(from, today)}`;
  return {
    key: 'trip',
    text: `${moved}: ${joinNames(names)} ${verb} auf Reise bis ${choreDayLabel(last, today)}`,
    tripId: trip?.id,
  };
}

/** "Nadja vertritt Enrico: auf Reise bis So 13.12." when the turn skips who is away on `day`. */
export function standInReason(
  chore: Chore,
  day: ISODate,
  today: ISODate,
  away: ChoreAway,
): ChoreReason | undefined {
  const { regularId, actingId } = choreTurn(chore, day, away);
  if (regularId === undefined || regularId === actingId) return undefined;
  const regular = nameOf(away, regularId);
  const acting = nameOf(away, actingId);
  const trip = lastEnding(tripsAway(regularId, day, away.trips));
  if (!regular || !acting || !trip) return undefined;
  return {
    key: 'standIn',
    text: `${acting} vertritt ${regular}: auf Reise bis ${choreDayLabel(trip.to, today)}`,
    tripId: trip.id,
  };
}

/** The reasons an opened or listed chore shows, in the order they happened (REQ-003). */
export function choreReasons(chore: Chore, today: ISODate, away: ChoreAway): ChoreReason[] {
  if (choreIsPaused(chore, today)) return [];
  return [
    postponedReason(chore, today, away),
    waitReason(chore, today, away),
    standInReason(chore, choreShownOn(chore, today, away), today, away),
  ].flatMap((reason) => reason ?? []);
}

/** The trip a chore waits for now, on the day the app shows for it (choreDueLabel). */
function waitReason(chore: Chore, today: ISODate, away: ChoreAway): ChoreReason | undefined {
  const stored = storedDueOn(chore);
  const next = choreNextDate(chore, today, away);
  if (stored === undefined || next === undefined) return undefined;
  const nearlyDue =
    chore.recurrence.type === 'flexible' &&
    choreDueState(chore, today, away) === undefined &&
    flexibleProgress(chore, today) >= FLEXIBLE_DUE_FROM;
  if (!nearlyDue) return tripReason(chore, stored, next.date, today, away);
  const free = firstFreeDay(chore, today, away);
  return tripReason(chore, stored < free ? stored : undefined, free, today, away);
}

/**
 * The chores whose next day changes when the trips change (Risiken): saving an entry of "Urlaub &
 * Reisen" names them, so nothing moves unnoticed.
 */
export function choresMovedBy(
  chores: readonly Chore[],
  today: ISODate,
  before: ChoreAway,
  after: ChoreAway,
): Chore[] {
  return chores.filter(
    (chore) =>
      chore.recurrence.type !== 'asNeeded' &&
      !choreIsPaused(chore, today) &&
      choreDueOn(chore, before) !== choreDueOn(chore, after),
  );
}

/** "1 Aufgabe verschiebt sich", "3 Aufgaben verschieben sich"; undefined for none. */
export function movedChoresText(count: number): string | undefined {
  if (count === 0) return undefined;
  return count === 1 ? '1 Aufgabe verschiebt sich' : `${count} Aufgaben verschieben sich`;
}
