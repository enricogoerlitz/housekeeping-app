// Generated from packages/core/src/chore-reasons.ts by `pnpm gen:edge` — do not edit.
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
  householdAwayOn,
  lastSkippedDay,
  storedDueOn,
  type ChoreAway,
} from './chore-schedule.gen.ts';
import { addDays, relativeDayLabel, toISODate } from './dates.gen.ts';
import { tripsAway } from './trips.gen.ts';
import type { Chore, Id, ISODate, Trip } from './types.gen.ts';

// Why a chore stands on another day than its own (spec 0080, REQ-003). What a trip moves is
// computed like the date itself, so the reason is gone with the trip; what somebody moved by hand
// is stored by the database (Chore.postponed).

export interface ChoreReason {
  key: 'hand' | 'trip' | 'standIn';
  /** "Verschoben von Fr 11.12.: Enrico ist auf Reise bis So 13.12." (window, calendar day). */
  text: string;
  /**
   * The line of a list row, with the day it stands on now (review 03.12., findings 4 and 22):
   * "Sa 12.12. · verschoben von Fr 11.12. (Nadja, heute)", "Mo 14.12. · verschoben von Fr 11.12.
   * (Enrico auf Reise)"; only "(Reise)" while the whole household is away, which the page says.
   */
  line: string;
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

/** "heute", "gestern", else "Mi 9.12.". */
function nearDay(day: ISODate, today: ISODate): string {
  const near = relativeDayLabel(day, today);
  return near === 'heute' || near === 'gestern' ? near : choreDayLabel(day, today);
}

/** "heute" or "Sa 12.12.": the day a row stands on. */
function rowDay(day: ISODate, today: ISODate): string {
  return day === today ? 'heute' : choreDayLabel(day, today);
}

/** "Verschoben von Fr 11.12. (Nadja, Mi 9.12.)" (AC-007); gone on the old day (AC-008). */
export function postponedReason(
  chore: Chore,
  today: ISODate,
  away: ChoreAway,
): ChoreReason | undefined {
  const { postponed, nextDueOn } = chore;
  if (!postponed || nextDueOn === undefined || nextDueOn === postponed.from) return undefined;
  const name = nameOf(away, postponed.by);
  const day = toISODate(new Date(postponed.at));
  const why = `(${[...(name ? [name] : []), nearDay(day, today)].join(', ')})`;
  const moved = `verschoben von ${choreDayLabel(postponed.from, today)} ${why}`;
  return {
    key: 'hand',
    text: `V${moved.slice(1)}`,
    line: `${rowDay(nextDueOn, today)} · ${moved}`,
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
  // The last day of waiting: before the first free day, also when a fixed weekday then waits for
  // its next day (spec 0196, REQ-007); of several trips the one on its last skipped weekday
  // (spec 0211, REQ-003, L13-09).
  const last = addDays(
    from === undefined
      ? shown
      : firstFreeDay(chore, lastSkippedDay(chore, from, shown, away), away),
    -1,
  );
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
  const who = householdAwayOn(last, away) ? 'Reise' : `${joinNames(names)} auf Reise`;
  const rowMoved = from === undefined ? 'wartet' : `verschoben von ${choreDayLabel(from, today)}`;
  return {
    key: 'trip',
    text: `${moved}: ${joinNames(names)} ${verb} auf Reise bis ${choreDayLabel(last, today)}`,
    line: `${rowDay(shown, today)} · ${rowMoved} (${who})`,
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
  const until = `auf Reise bis ${choreDayLabel(trip.to, today)}`;
  // Spec 0213, REQ-009 (L14-09): a row says the day first, like the other reasons' lines.
  return {
    key: 'standIn',
    text: `${acting} vertritt ${regular}: ${until}`,
    line: `${rowDay(day, today)} · ${acting} vertritt ${regular} (${until})`,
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

/** At most this many names in the hint after saving a trip; the rest is „+n“. */
const NAMES_SHOWN = 3;

function names(list: readonly string[]): string {
  const shown = list.slice(0, NAMES_SHOWN).join(', ');
  return list.length > NAMES_SHOWN ? `${shown} +${list.length - NAMES_SHOWN}` : shown;
}

/**
 * The hint after saving an entry of "Urlaub & Reisen" (spec 0205, REQ-015, L12-10): which chores
 * move, and what is still planned on the trip's days. Undefined when there is nothing to say.
 */
export function tripSavedText(input: {
  moved: readonly string[];
  planned: readonly string[];
  /** Spec 0215, REQ-017 (L14-08): who takes over which chore ("Nadja vertritt: Müll …"). */
  standIns?: readonly { title: string; name: string }[];
  /** Spec 0215, REQ-017: who cooks by the plan on a day of the trip ("Enrico am Mi 30.12."). */
  cooks?: readonly string[];
}): string | undefined {
  const byName = new Map<string, string[]>();
  for (const { title, name } of input.standIns ?? []) {
    byName.set(name, [...(byName.get(name) ?? []), title]);
  }
  const cooks = input.cooks ?? [];
  const parts = [
    input.moved.length > 0
      ? `${movedChoresText(input.moved.length)}: ${names(input.moved)}`
      : undefined,
    ...[...byName].map(([name, titles]) => `${name} vertritt: ${names(titles)}`),
    input.planned.length > 0 ? `An den Reisetagen geplant: ${names(input.planned)}` : undefined,
    cooks.length > 0 ? `Laut Plan kocht ${names(cooks)}` : undefined,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : undefined;
}

/**
 * Spec 0215, REQ-017 (L14-08): the chores whose turn somebody else takes when the trips change
 * (the day stays, the person changes): "Müll rausbringen", done by Nadja. Moved chores are named
 * by `choresMovedBy`.
 */
export function choresStandInBy(
  chores: readonly Chore[],
  today: ISODate,
  before: ChoreAway,
  after: ChoreAway,
): { title: string; name: string }[] {
  return chores.flatMap((chore) => {
    if (chore.recurrence.type === 'asNeeded' || choreIsPaused(chore, today)) return [];
    if (choreDueOn(chore, before) !== choreDueOn(chore, after)) return [];
    const was = choreTurn(chore, today, before).actingId;
    const { regularId, actingId } = choreTurn(chore, today, after);
    if (actingId === undefined || actingId === was || actingId === regularId) return [];
    const name = nameOf(after, actingId);
    return name ? [{ title: chore.title, name }] : [];
  });
}
