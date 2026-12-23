// Generated from packages/core/src/chore-schedule.ts by `pnpm gen:edge` — do not edit.
import {
  addDays,
  daysBetween,
  formatShortDate,
  isoWeekday,
  monthName,
  parseISODate,
  startOfWeek,
  weekdayShort,
} from './dates.gen.ts';
import { choreDoneRun, rotationTurns } from './chores.gen.ts';
import { isOnTrip } from './trips.gen.ts';
import type { Chore, ChoreEvent, Id, ISODate, Member, Trip } from './types.gen.ts';

// When a chore is due (spec 0026, REQ-009 to REQ-014): the stored date (next_due_on) waits on
// trips until the first day somebody who can do the chore is at home ("frei"). Nothing is
// stored; a changed trip takes effect at once. Spec 0051: the in-app notices use these rules too;
// the SQL copy of the notification scheduler is gone with it.

/** Who is away when: the household's members and its trips (only its own, AC-044). */
export interface ChoreAway {
  members: readonly Member[];
  trips: readonly Trip[];
}

/** The search for a free day gives up after this many days (a very long trip, broken data). */
export const MAX_WAIT_DAYS = 400;

/** Flexible chores show up under "Zu tun" once this share of their interval has passed. */
export const FLEXIBLE_DUE_FROM = 0.8;

function isAway(id: Id | undefined, day: ISODate, away: ChoreAway): boolean {
  return id !== undefined && isOnTrip(id, day, away.trips);
}

function knows(away: ChoreAway, id: Id): boolean {
  return away.members.some((member) => member.id === id);
}

/** The rotation in its order, only people who are (still) members. */
function rotationOf(chore: Chore, away: ChoreAway): Id[] {
  const { assignment } = chore;
  return assignment.type === 'rotating' ? assignment.memberIds.filter((id) => knows(away, id)) : [];
}

function fixedPerson(chore: Chore): Id | undefined {
  const { assignment } = chore;
  return assignment.type === 'fixed' ? (chore.nextAssigneeId ?? assignment.memberId) : undefined;
}

/**
 * Whether somebody who can do the chore is at home that day ("frei", REQ-011): fixed — the fixed
 * person; alternating — anyone of the rotation; anyone — anyone of the household; together —
 * everyone. Nobody to wait for (an empty rotation or household) counts as free.
 */
export function canDoChoreOn(chore: Chore, day: ISODate, away: ChoreAway): boolean {
  switch (chore.assignment.type) {
    case 'fixed':
      return !isAway(fixedPerson(chore), day, away);
    case 'rotating': {
      const rotation = rotationOf(chore, away);
      return rotation.length === 0 || rotation.some((id) => !isAway(id, day, away));
    }
    case 'anyone':
      return away.members.length === 0 || away.members.some((m) => !isAway(m.id, day, away));
    case 'together':
      return away.members.every((member) => !isAway(member.id, day, away));
  }
}

/**
 * The people a chore waits for when nobody can do it: the fixed person, the rotation, or for
 * anyone and together the whole household.
 */
export function choreWaitsFor(chore: Chore, away: ChoreAway): Id[] {
  const fixed = fixedPerson(chore);
  if (fixed !== undefined) return [fixed];
  if (chore.assignment.type === 'rotating') return rotationOf(chore, away);
  return away.members.map((member) => member.id);
}

/** Every member is on a trip that day, whichever trips (REQ-013, AC-041). */
export function householdAwayOn(day: ISODate, away: ChoreAway): boolean {
  return away.members.length > 0 && away.members.every((m) => isAway(m.id, day, away));
}

/** The first day from `day` on when not the whole household is away (bounded like MAX_WAIT_DAYS). */
export function householdBackOn(day: ISODate, away: ChoreAway): ISODate {
  for (let step = 0; step < MAX_WAIT_DAYS; step++) {
    const candidate = addDays(day, step);
    if (!householdAwayOn(candidate, away)) return candidate;
  }
  return addDays(day, MAX_WAIT_DAYS);
}

/** The first free day of the chore from `from` on, also across overlapping trips (REQ-011). */
export function firstFreeDay(chore: Chore, from: ISODate, away: ChoreAway): ISODate {
  for (let step = 0; step < MAX_WAIT_DAYS; step++) {
    const candidate = addDays(from, step);
    if (canDoChoreOn(chore, candidate, away)) return candidate;
  }
  return addDays(from, MAX_WAIT_DAYS);
}

function flexibleEvery(chore: Chore): number | undefined {
  return chore.recurrence.type === 'flexible'
    ? Math.max(1, Math.floor(chore.recurrence.everyDays))
    : undefined;
}

/**
 * The stored date the trip rule starts from: next_due_on; a flexible chore without one counts
 * from its last time (decision 7). None for "bei Bedarf" and a one-off chore without a date.
 */
export function storedDueOn(chore: Chore): ISODate | undefined {
  if (chore.recurrence.type === 'asNeeded') return undefined;
  if (chore.nextDueOn !== undefined) return chore.nextDueOn;
  const every = flexibleEvery(chore);
  return every !== undefined && chore.lastDoneOn !== undefined
    ? addDays(chore.lastDoneOn, every)
    : undefined;
}

/**
 * Where a scheduled date lands when nobody who can do the chore is at home (REQ-011): the first
 * free day; a weekly chore with fixed weekdays waits for its next weekday in its rhythm instead
 * (spec 0196, REQ-007: the bin is not collected on Sunday). A date moved by hand ("Später") waits
 * for the first free day.
 */
export function scheduledDayAfterTrips(chore: Chore, scheduled: ISODate, away: ChoreAway): ISODate {
  if (!waitsForWeekday(chore) || canDoChoreOn(chore, scheduled, away)) {
    return firstFreeDay(chore, scheduled, away);
  }
  for (let step = 1; step < MAX_WAIT_DAYS; step++) {
    const candidate = addDays(scheduled, step);
    if (inWeekdayRhythm(chore, scheduled, candidate) && canDoChoreOn(chore, candidate, away)) {
      return candidate;
    }
  }
  return firstFreeDay(chore, scheduled, away);
}

/** A weekly chore with fixed weekdays, not moved by hand: it waits for its next weekday. */
function waitsForWeekday(chore: Chore): boolean {
  return (
    chore.recurrence.type === 'weekly' &&
    chore.recurrence.weekdays.length > 0 &&
    chore.postponed === undefined
  );
}

/** `day` is one of the chore's weekdays in a week of its rhythm, counted from `scheduled`. */
function inWeekdayRhythm(chore: Chore, scheduled: ISODate, day: ISODate): boolean {
  if (chore.recurrence.type !== 'weekly') return false;
  const every = Math.max(1, Math.floor(chore.recurrence.every));
  const weeks = daysBetween(startOfWeek(scheduled), startOfWeek(day)) / 7;
  return weeks % every === 0 && chore.recurrence.weekdays.includes(isoWeekday(day));
}

/**
 * The last day of the rhythm a trip took away before `shown` (spec 0211, REQ-003, L13-09): for a
 * chore waiting for its next weekday the last of its weekdays nobody could do it on, else
 * `scheduled` itself.
 */
export function lastSkippedDay(
  chore: Chore,
  scheduled: ISODate,
  shown: ISODate,
  away: ChoreAway,
): ISODate {
  if (!waitsForWeekday(chore)) return scheduled;
  let last = scheduled;
  for (let day = addDays(scheduled, 1); day < shown; day = addDays(day, 1)) {
    if (inWeekdayRhythm(chore, scheduled, day) && !canDoChoreOn(chore, day, away)) last = day;
  }
  return last;
}

/**
 * "Termin nach REQ-011" and the day overdue days are counted from ("Zähltag"): the stored date,
 * moved past trips (scheduledDayAfterTrips). A date before a trip stays (AC-036).
 */
export function choreDueOn(chore: Chore, away: ChoreAway): ISODate | undefined {
  const stored = storedDueOn(chore);
  return stored === undefined ? undefined : scheduledDayAfterTrips(chore, stored, away);
}

function isPaused(chore: Chore, day: ISODate): boolean {
  const { activeMonths } = chore;
  // An empty list is treated like a missing one: a chore that is active in no month is not a
  // schedule anyone means.
  if (activeMonths === undefined || activeMonths.length === 0) return false;
  return !activeMonths.includes(parseISODate(day).getMonth() + 1);
}

/** The month (1–12) a paused chore's season starts again; undefined while it is not paused. */
function seasonStart(chore: Chore, day: ISODate): number | undefined {
  if (!isPaused(chore, day)) return undefined;
  const month = parseISODate(day).getMonth() + 1;
  for (let step = 1; step <= 12; step++) {
    const candidate = ((month - 1 + step) % 12) + 1;
    if (chore.activeMonths?.includes(candidate)) return candidate;
  }
  return undefined;
}

/** True outside the chore's season (activeMonths) on that day. */
export function choreIsPaused(chore: Chore, day: ISODate): boolean {
  return isPaused(chore, day);
}

/**
 * Share of the flexible interval that has passed on `day`: 0…1 and beyond when due. Counted back
 * from the stored date (decision 7: next_due_on, so "Später" and "Nächstes Mal etwa" move it); the
 * clock keeps running during a trip (decision 6). 1 without any date, 0 for other rhythms.
 */
export function flexibleProgress(chore: Chore, day: ISODate): number {
  if (chore.recurrence.type !== 'flexible') return 0;
  if (chore.recurrence.everyDays <= 0) return 1;
  const every = Math.max(1, Math.floor(chore.recurrence.everyDays));
  const due = storedDueOn(chore);
  if (due === undefined) return 1;
  return Math.max(0, daysBetween(addDays(due, -every), day) / every);
}

export type ChoreDueState = 'overdue' | 'today' | 'flexibleDue';

/**
 * Whether the chore is due on `day` (core dueChores): never "bei
 * Bedarf", never outside its season, never on a day nobody who can do it is at home (REQ-011);
 * flexible from FLEXIBLE_DUE_FROM of its interval; otherwise "today" on its Zähltag and
 * "overdue" after it.
 */
export function choreDueState(
  chore: Chore,
  day: ISODate,
  away: ChoreAway,
): ChoreDueState | undefined {
  if (chore.recurrence.type === 'asNeeded' || isPaused(chore, day)) return undefined;
  if (!canDoChoreOn(chore, day, away)) return undefined;
  if (chore.recurrence.type === 'flexible') {
    return flexibleProgress(chore, day) >= FLEXIBLE_DUE_FROM ? 'flexibleDue' : undefined;
  }
  const due = choreDueOn(chore, away);
  if (due === undefined || due > day) return undefined;
  return due === day ? 'today' : 'overdue';
}

/** Days since the Zähltag of an overdue chore (0 when it is not overdue on `day`). */
export function daysOverdue(chore: Chore, day: ISODate, away: ChoreAway): number {
  if (choreDueState(chore, day, away) !== 'overdue') return 0;
  const due = choreDueOn(chore, away);
  return due === undefined ? 0 : daysBetween(due, day);
}

/**
 * The day the chore shows up next from `day` on: `day` itself while it is due; else the first
 * free day from the later of its Zähltag and `day`. The person whose turn it is counts for this
 * day (decision 16).
 */
export function choreShownOn(chore: Chore, day: ISODate, away: ChoreAway): ISODate {
  if (choreDueState(chore, day, away) !== undefined) return day;
  const due = choreDueOn(chore, away);
  return firstFreeDay(chore, due !== undefined && due > day ? due : day, away);
}

/** The next date of a chore with the day it really is due, and whether a trip moved it. */
export interface ChoreNextDate {
  date: ISODate;
  /** The trip rule moved it past the stored date: "nach der Reise". */
  afterTrip: boolean;
}

/**
 * "Nächstes Mal Fr 11.12. · nach der Reise" (AC-033): the Zähltag while it is due, else the day it
 * shows up next. Undefined without a date.
 */
export function choreNextDate(
  chore: Chore,
  today: ISODate,
  away: ChoreAway,
): ChoreNextDate | undefined {
  const stored = storedDueOn(chore);
  const due = choreDueOn(chore, away);
  if (stored === undefined || due === undefined) return undefined;
  const date =
    choreDueState(chore, today, away) === undefined ? choreShownOn(chore, today, away) : due;
  return { date, afterTrip: date !== stored };
}

/** "Fr 11.12.", with the year when it is not today's: "Di 16.3.2027" (AC-001, AC-017). */
export function choreDayLabel(day: ISODate, today: ISODate): string {
  const year = day.slice(0, 4) === today.slice(0, 4) ? '' : day.slice(0, 4);
  return `${weekdayShort(day)} ${formatShortDate(day)}${year}`;
}

/**
 * The line of an opened chore about its next time: "Nächstes Mal Fr 11.12.", "Nächstes Mal etwa
 * Fr 11.12.", with " · nach der Reise" unless `sayAfterTrip` is false (the trip's own line says
 * it). Overdue it says since when (spec 0187, REQ-009, B10-13): "Fällig seit gestern (Mo 21.12.)",
 * never "Nächstes Mal" on a day already past. Undefined without a next time.
 */
export function choreNextLabel(
  chore: Chore,
  today: ISODate,
  away: ChoreAway,
  sayAfterTrip = true,
): string | undefined {
  // Spec 0211, REQ-004 (D13-05): outside its season no day that falls into the pause.
  const back = seasonStart(chore, today);
  if (back !== undefined) return `Pausiert – wieder ab ${monthName(back - 1)}`;
  const next = choreNextDate(chore, today, away);
  if (!next) return undefined;
  const day = choreDayLabel(next.date, today);
  if (choreDueState(chore, today, away) === 'overdue') {
    const since = overdueText(daysOverdue(chore, today, away));
    return `${since.charAt(0).toUpperCase()}${since.slice(1)} (${day})`;
  }
  const afterTrip = sayAfterTrip && next.afterTrip ? ' · nach der Reise' : '';
  // Spec 0218, REQ-008 (L15-09): due today is said as such, like the list's "heute".
  if (choreDueState(chore, today, away) === 'today') return `Fällig heute${afterTrip}`;
  const about = chore.recurrence.type === 'flexible' ? 'etwa ' : '';
  return `Nächstes Mal ${about}${day}${afterTrip}`;
}

/** "fällig seit gestern", "fällig seit 3 Tagen" (REQ-009; never "überfällig"). */
export function overdueText(days: number): string {
  return days === 1 ? 'fällig seit gestern' : `fällig seit ${days} Tagen`;
}

/**
 * The one wording for what is due (REQ-009): "heute", "heute, nach der Reise", "fällig seit
 * gestern", "fällig seit n Tagen"; before a moved date "nach der Reise am Fr 11.12."; flexible
 * "jetzt fällig" or "bald fällig". Undefined when there is nothing to say.
 */
export function choreDueLabel(chore: Chore, today: ISODate, away: ChoreAway): string | undefined {
  if (chore.recurrence.type === 'asNeeded' || isPaused(chore, today)) return undefined;
  const state = choreDueState(chore, today, away);
  if (state === 'flexibleDue') {
    return flexibleProgress(chore, today) >= 1 ? 'jetzt fällig' : 'bald fällig';
  }
  if (state === 'overdue') return overdueText(daysOverdue(chore, today, away));
  const next = choreNextDate(chore, today, away);
  if (state === 'today') return next?.afterTrip ? 'heute, nach der Reise' : 'heute';
  if (chore.recurrence.type === 'flexible') {
    // A flexible chore waits only when it would be due by now.
    if (flexibleProgress(chore, today) < FLEXIBLE_DUE_FROM || canDoChoreOn(chore, today, away)) {
      return undefined;
    }
    return `nach der Reise am ${choreDayLabel(firstFreeDay(chore, today, away), today)}`;
  }
  return next?.afterTrip ? `nach der Reise am ${choreDayLabel(next.date, today)}` : undefined;
}

export interface ChoreTurn {
  /** Whose turn it is by the rotation (stored as next_assignee_id). */
  regularId?: Id;
  /** Who does it on the day it shows up: the next one of the rotation who is at home (REQ-012). */
  actingId?: Id;
}

/**
 * Fixed: the fixed person. Alternating: the regular person and, when she is away on the day the
 * chore shows up next, the next one of the rotation who is at home; the order never changes.
 * Nobody for "egal wer" and "zu zweit".
 */
export function choreTurn(chore: Chore, today: ISODate, away: ChoreAway): ChoreTurn {
  const { assignment } = chore;
  if (assignment.type === 'fixed') {
    const id = fixedPerson(chore);
    return { regularId: id, actingId: id };
  }
  if (assignment.type !== 'rotating') return {};
  const rotation = rotationOf(chore, away);
  const regular = rotation.find((id) => id === chore.nextAssigneeId) ?? rotation[0];
  if (regular === undefined) return {};
  const day = choreShownOn(chore, today, away);
  const start = rotation.indexOf(regular);
  for (let offset = 0; offset < rotation.length; offset++) {
    const id = rotation[(start + offset) % rotation.length];
    if (id !== undefined && !isAway(id, day, away)) return { regularId: regular, actingId: id };
  }
  return { regularId: regular, actingId: regular };
}

/**
 * Member ids shown as avatars: everyone for "together", nobody for "egal wer", the fixed person,
 * and for alternating only who does it next (spec 0018, AC-016; REQ-012: the stand-in when the
 * regular person is away). Ids that are not among the members are left out.
 */
export function choreMemberIds(chore: Chore, today: ISODate, away: ChoreAway): Id[] {
  const { assignment } = chore;
  if (assignment.type === 'together') return away.members.map((member) => member.id);
  if (assignment.type === 'anyone') return [];
  const { actingId } = choreTurn(chore, today, away);
  return actingId !== undefined && knows(away, actingId) ? [actingId] : [];
}

function nameOf(away: ChoreAway, id: Id | undefined): string | undefined {
  return away.members.find((member) => member.id === id)?.name;
}

/**
 * The how-manieth time of whose turn it is (stored as next_assignee_id), when she has more than one
 * Durchgang (spec 0206, REQ-004): 1 plus her run at the end of the history, never more than her
 * Durchgänge (AC-018). Undefined otherwise.
 */
export function choreTurnPosition(
  chore: Chore,
  events: readonly ChoreEvent[],
): { position: number; of: number } | undefined {
  const { assignment, nextAssigneeId } = chore;
  if (assignment.type !== 'rotating' || nextAssigneeId === undefined) return undefined;
  const of = rotationTurns(assignment, nextAssigneeId);
  if (of <= 1) return undefined;
  const run = choreDoneRun(chore, events);
  const done = run?.memberId === nextAssigneeId ? run.count : 0;
  return { position: Math.min(done + 1, of), of };
}

/**
 * „1 von 2“ next to the avatar (spec 0206, REQ-004): only when whose turn it is does it herself
 * (no stand-in) and has more than one Durchgang; undefined otherwise.
 */
export function choreTurnPlace(
  chore: Chore,
  today: ISODate,
  away: ChoreAway,
  events: readonly ChoreEvent[],
): string | undefined {
  const { regularId, actingId } = choreTurn(chore, today, away);
  if (actingId !== regularId) return undefined;
  const place = choreTurnPosition(chore, events);
  return place ? `${place.position} von ${place.of}` : undefined;
}

function positionSuffix(
  chore: Chore,
  today: ISODate,
  away: ChoreAway,
  events: readonly ChoreEvent[] | undefined,
): string {
  const place = events === undefined ? undefined : choreTurnPlace(chore, today, away, events);
  return place ? ` (${place})` : '';
}

/**
 * What the screen reader says for the avatars of a chore: alternating "dran: Nadja" (AC-016), with
 * the history "dran: Enrico (1 von 2)" (spec 0206, AC-015); fixed the name, together everyone,
 * "Enrico und Nadja" (spec 0218, REQ-010, Y15-05); "egal wer" nothing.
 */
export function choreTurnLabel(
  chore: Chore,
  today: ISODate,
  away: ChoreAway,
  events?: readonly ChoreEvent[],
): string | undefined {
  if (chore.assignment.type === 'fixed' || chore.assignment.type === 'together') {
    const names = choreMemberIds(chore, today, away).flatMap((id) => nameOf(away, id) ?? []);
    if (names.length === 0) return undefined;
    return names.length === 1
      ? names[0]
      : `${names.slice(0, -1).join(', ')} und ${names[names.length - 1] ?? ''}`;
  }
  if (chore.assignment.type !== 'rotating') return undefined;
  const name = nameOf(away, choreTurn(chore, today, away).actingId);
  return name ? `dran: ${name}${positionSuffix(chore, today, away, events)}` : undefined;
}

/**
 * "dran: Nadja", standing in "dran: Nadja (für Enrico, unterwegs)" (AC-045); with the history and
 * several Durchgänge "dran: Enrico (1 von 2)" (spec 0206, AC-015).
 */
export function choreTurnText(
  chore: Chore,
  today: ISODate,
  away: ChoreAway,
  events?: readonly ChoreEvent[],
): string | undefined {
  if (chore.assignment.type !== 'rotating') return undefined;
  const { regularId, actingId } = choreTurn(chore, today, away);
  const acting = nameOf(away, actingId);
  if (!acting) return undefined;
  const regular = regularId !== actingId ? nameOf(away, regularId) : undefined;
  return regular
    ? `dran: ${acting} (für ${regular}, unterwegs)`
    : `dran: ${acting}${positionSuffix(chore, today, away, events)}`;
}

/**
 * "Ihr seid unterwegs – Aufgaben warten bis Fr 11.12." on days the whole household is away
 * (REQ-013); undefined otherwise, also for a trip of single people (AC-052).
 */
export function householdAwayNotice(
  day: ISODate,
  today: ISODate,
  away: ChoreAway,
): string | undefined {
  const wait = choresWaitNotice(day, today, away);
  return wait === undefined ? undefined : `Ihr seid unterwegs – ${wait}`;
}

/**
 * "Aufgaben warten bis Fr 11.12.": the overview, whose trip line says "unterwegs" already (review
 * 03.12., finding 22).
 */
export function choresWaitNotice(
  day: ISODate,
  today: ISODate,
  away: ChoreAway,
): string | undefined {
  if (!householdAwayOn(day, away)) return undefined;
  return `Aufgaben warten bis ${choreDayLabel(householdBackOn(day, away), today)}`;
}

export type ChoreBucket =
  'today' | 'overdue' | 'flexible' | 'thisWeek' | 'noDate' | 'later' | 'paused' | 'asNeeded';

/**
 * Where a chore stands in "Anstehend" and "Alle" (REQ-006, REQ-011): "bei Bedarf" in its own
 * bucket; outside its season "paused"; flexible chores "flexible"; a one-off chore without a date
 * "noDate" ("Ohne Termin"); due on today "today", "overdue"; otherwise by the day it shows up
 * next: within this Monday–Sunday week "thisWeek", else "later".
 */
export function choreBucket(chore: Chore, today: ISODate, away: ChoreAway): ChoreBucket {
  if (chore.recurrence.type === 'asNeeded') return 'asNeeded';
  if (isPaused(chore, today)) return 'paused';
  if (chore.recurrence.type === 'flexible') return 'flexible';
  if (storedDueOn(chore) === undefined)
    return chore.recurrence.type === 'once' ? 'noDate' : 'later';
  const state = choreDueState(chore, today, away);
  if (state === 'today' || state === 'overdue') return state;
  return choreShownOn(chore, today, away) <= addDays(startOfWeek(today), 6) ? 'thisWeek' : 'later';
}

const RANK: Record<ChoreDueState, number> = { overdue: 0, today: 1, flexibleDue: 2 };

/**
 * "Zu tun" on `today` (REQ-010, REQ-011): overdue chores first (the most recently due first, so
 * "fällig seit gestern" before "fällig seit 3 Tagen"), then due today, then nearly due flexible
 * ones; within that by stored date, then title (chores moved onto the same day, AC-033). "bei
 * Bedarf" never, and nothing on a day nobody who can do it is at home.
 */
export function dueChores(chores: readonly Chore[], today: ISODate, away: ChoreAway): Chore[] {
  return chores
    .flatMap((chore) => {
      const state = choreDueState(chore, today, away);
      return state === undefined
        ? []
        : [
            {
              chore,
              rank: RANK[state],
              due: choreDueOn(chore, away) ?? '',
              stored: storedDueOn(chore) ?? '',
            },
          ];
    })
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        (a.rank === 0 ? b.due.localeCompare(a.due) : 0) ||
        a.stored.localeCompare(b.stored) ||
        a.chore.title.localeCompare(b.chore.title, 'de'),
    )
    .map((entry) => entry.chore);
}

/**
 * "Was hast du erledigt?" with an empty search (spec 0031, AC-070): every chore of the household,
 * those of "Zu tun" first in its order (dueChores), then the others by name.
 */
export function doneSheetChores(
  chores: readonly Chore[],
  today: ISODate,
  away: ChoreAway,
): Chore[] {
  const due = dueChores(chores, today, away);
  const rest = chores
    .filter((chore) => !due.includes(chore))
    .sort((a, b) => a.title.localeCompare(b.title, 'de'));
  return [...due, ...rest];
}

/** The points of "Zu tun" today: the effort of every due chore (REQ-010). */
export function duePoints(chores: readonly Chore[], today: ISODate, away: ChoreAway): number {
  return dueChores(chores, today, away).reduce((sum, chore) => sum + chore.effort, 0);
}

/**
 * "Zu tun heute": "3 Aufgaben · mittlerer Aufwand" (spec 0196, REQ-009, replaces "ca. 5 Punkte"):
 * the efforts added up, up to 3 little, from 7 a lot; nearly due flexible ones apart, "2 Aufgaben,
 * 1 flexibel · …" (spec 0218, REQ-007). Undefined when nothing is due.
 */
export function dueLoadLabel(
  chores: readonly Chore[],
  today: ISODate,
  away: ChoreAway,
): string | undefined {
  const due = dueChores(chores, today, away);
  if (due.length === 0) return undefined;
  const points = duePoints(chores, today, away);
  const load = points <= 3 ? 'wenig' : points <= 6 ? 'mittlerer' : 'viel';
  // Spec 0218, REQ-007 (L15-08): flexible ones stand under „Flexibel“, so they are named apart.
  const flexible = due.filter((chore) => chore.recurrence.type === 'flexible').length;
  const dated = due.length - flexible;
  const parts = [
    dated > 0 ? `${dated} ${dated === 1 ? 'Aufgabe' : 'Aufgaben'}` : undefined,
    flexible > 0 ? `${flexible} flexibel` : undefined,
  ].filter(Boolean);
  return `${parts.join(', ')} · ${load} Aufwand`;
}

export interface PostponeOption {
  key: 'plus1' | 'plus2' | 'weekend';
  /** "Morgen · Mo 23.11.", "Einen Tag später · Sa 28.11.", "Am Wochenende · Sa 28.11.". */
  label: string;
  date: ISODate;
}

/**
 * The entries of "Später" before „Datum …“ (REQ-005, decision 10): counted from the later of today
 * and the date after trips, so "Morgen" never pulls a future date forward. +1 and +2 days, and the
 * first Saturday or Sunday after that day unless it is one of them.
 */
export function postponeOptions(chore: Chore, today: ISODate, away: ChoreAway): PostponeOption[] {
  const due = choreDueOn(chore, away);
  const base = due !== undefined && due > today ? due : today;
  const fromToday = base === today;
  const one = addDays(base, 1);
  const two = addDays(base, 2);
  const options: PostponeOption[] = [
    {
      key: 'plus1',
      label: `${fromToday ? 'Morgen' : 'Einen Tag später'} · ${choreDayLabel(one, today)}`,
      date: one,
    },
    {
      key: 'plus2',
      label: `${fromToday ? 'Übermorgen' : 'Zwei Tage später'} · ${choreDayLabel(two, today)}`,
      date: two,
    },
  ];
  let weekend = one;
  while (isoWeekday(weekend) < 6) weekend = addDays(weekend, 1);
  if (weekend !== one && weekend !== two) {
    options.push({
      key: 'weekend',
      label: `Am Wochenende · ${choreDayLabel(weekend, today)}`,
      date: weekend,
    });
  }
  return options;
}

/**
 * The hint after "Später" (AC-013, AC-043): "Verschoben auf Di 24.11.", and when a trip moves it
 * on "Verschoben auf Sa 5.12. – wegen der Reise erst Fr 11.12.".
 */
export function postponedNotice(
  chore: Chore,
  day: ISODate,
  today: ISODate,
  away: ChoreAway,
): string {
  const free = firstFreeDay(chore, day, away);
  const text = `Verschoben auf ${choreDayLabel(day, today)}`;
  return free === day ? text : `${text} – wegen der Reise erst ${choreDayLabel(free, today)}`;
}
