// Generated from packages/core/src/household-row.ts by `pnpm gen:edge` — do not edit.
import {
  choreReasons,
  postponedReason,
  standInReason,
  tripReason,
  type ChoreReason,
} from './chore-reasons.gen.ts';
import {
  canDoChoreOn,
  choreDueOn,
  choreIsPaused,
  choreMemberIds,
  choreDayLabel,
  choreTurn,
  firstFreeDay,
  scheduledDayAfterTrips,
  storedDueOn,
  type ChoreAway,
} from './chore-schedule.gen.ts';
import { choreDoneRun, nextAssignee, nextDueAfter } from './chores.gen.ts';
import { addDays } from './dates.gen.ts';
import { withTime } from './notifications.gen.ts';
import type { Chore, ChoreEvent, Id, ISODate, Member, Trip } from './types.gen.ts';

// The household row of the calendar (spec 0010, REQ-006): past days show what was done, today what
// is due or overdue, future days the dates computed from each chore's rhythm. Trips move every
// date to the first day somebody who can do the chore is at home (spec 0026, REQ-011, REQ-012).
// Nothing is stored.

export interface HouseholdRowItem {
  key: string;
  choreId?: Id;
  /** With the chore's time on open and planned days: "Müll rausbringen · 19:00" (spec 0013). */
  title: string;
  /** Avatars: who did it, or whose turn it is. */
  memberIds: Id[];
  /** done = from the history; open = due today, can be checked; planned = a computed date. */
  status: 'done' | 'open' | 'planned';
  /** Flexible chores: "etwa", drawn dashed. */
  approximate: boolean;
  /** Why it stands on this day (spec 0080, REQ-003); undefined when nothing moved it. */
  reasons?: string[];
  /** A done item's entry in the history, to take it back (spec 0035, REQ-001). */
  eventId?: Id;
}

/**
 * The title a row shows: a flexible chore's date is approximate, said after a dot like other
 * details ("Pflanzen gießen · ungefähr"); a trailing ", etwa" read like cut-off text (D-09).
 */
export function householdItemTitle(item: HouseholdRowItem): string {
  return item.approximate ? `${item.title} · ungefähr` : item.title;
}

// Guards the stepping through a rhythm against broken dates; a range is at most a year.
const MAX_STEPS = 400;

/** Whose turn it is for the avatar on `day`; "egal wer" shows nobody, "zu zweit" everyone. */
function avatarsOn(chore: Chore, day: ISODate, away: ChoreAway): Id[] {
  return choreMemberIds(chore, day, away);
}

/**
 * Open today: its Zähltag is reached and somebody who can do it is at home (AC-028, AC-037). The
 * Zähltag is the one of list, window and „Zu tun“ (choreDueOn): a date a trip moved to a later
 * weekday is not open today, even when the person is back (spec 0213, REQ-001, A14-02).
 */
function isOpenToday(chore: Chore, today: ISODate, away: ChoreAway): boolean {
  // "bei Bedarf" is never due, even with a stray date (spec 0011, AC-043).
  if (chore.recurrence.type === 'asNeeded' || choreIsPaused(chore, today)) return false;
  const due = choreDueOn(chore, away);
  return due !== undefined && due <= today && canDoChoreOn(chore, today, away);
}

interface FutureDate {
  date: ISODate;
  scheduled: ISODate;
  memberIds: Id[];
  reasons: ChoreReason[];
}

const withReasons = (reasons: ChoreReason[]) =>
  reasons.length > 0 ? { reasons: reasons.map((reason) => reason.text) } : {};

/**
 * The days a chore shows up after today up to `to`, each moved to its first free day, with who
 * does it. The rhythm goes on as if it was done on that day by that person, so dates of a trip
 * that land on the same day show once (AC-034, AC-048).
 */
function futureDates(
  chore: Chore,
  today: ISODate,
  to: ISODate,
  away: ChoreAway,
  events: readonly ChoreEvent[],
): FutureDate[] {
  const result: FutureDate[] = [];
  let date = storedDueOn(chore);
  if (date === undefined) return result;
  let current: Chore = chore;
  // Who did it last how often in a row, so Durchgänge go on from the history (spec 0206, REQ-003).
  let run = choreDoneRun(chore, events);
  const advance = (doneOn: ISODate) => {
    const doer = choreTurn(current, doneOn, away).actingId;
    const scheduled: Chore = { ...current, nextDueOn: date };
    let nextAssigneeId = current.nextAssigneeId;
    if (doer !== undefined) {
      const counts =
        chore.assignment.type === 'rotating' && chore.assignment.memberIds.includes(doer);
      const inARow = run?.memberId === doer ? run.count + 1 : 1;
      nextAssigneeId = nextAssignee(scheduled, doer, inARow) ?? current.nextAssigneeId;
      if (counts) run = { memberId: doer, count: inARow };
    }
    date =
      chore.recurrence.type === 'flexible'
        ? addDays(doneOn, Math.max(1, Math.floor(chore.recurrence.everyDays)))
        : nextDueAfter(scheduled, doneOn);
    // Only the stored date was moved by hand, not the dates after it.
    current = { ...current, nextDueOn: date, nextAssigneeId, postponed: undefined };
  };
  // Due or overdue and done today: the rhythm goes on from today (OFFEN in spec 0010's plan).
  if (date <= today && isOpenToday(chore, today, away)) advance(today);
  for (let step = 0; step < MAX_STEPS && date !== undefined; step++) {
    // A date moves past trips like the Zähltag (spec 0196, REQ-007); one not done by today waits
    // for the first free day from tomorrow on. A date due today that a trip moves to its next
    // weekday stands there only, as in list and window (spec 0211, REQ-002, L13-02).
    const moved = scheduledDayAfterTrips(current, date, away);
    const shown = moved > today ? moved : firstFreeDay(current, addDays(today, 1), away);
    if (shown > to) break;
    result.push({
      date: shown,
      scheduled: date,
      memberIds: avatarsOn(current, shown, away),
      reasons: [
        postponedReason(current, today, away),
        tripReason(current, date, shown, today, away),
        standInReason(current, shown, today, away),
      ].flatMap((reason) => reason ?? []),
    });
    advance(shown);
  }
  return result;
}

/**
 * The household row for every day from…to (both inclusive), keyed by date. Days without chores
 * are missing. Today lists the open chores first and what was done today at the end (AC-018).
 * Only the household's own trips count (AC-044); days the whole household is away stay empty but
 * for what was done (AC-051).
 */
export function householdRow(input: {
  chores: Chore[];
  events: ChoreEvent[];
  members: Member[];
  trips: Trip[];
  from: ISODate;
  to: ISODate;
  today: ISODate;
}): Record<ISODate, HouseholdRowItem[]> {
  const { chores, events, from, to, today } = input;
  const away: ChoreAway = { members: input.members, trips: input.trips };
  const row: Record<ISODate, HouseholdRowItem[]> = {};
  const push = (date: ISODate, item: HouseholdRowItem) => {
    (row[date] ??= []).push(item);
  };

  if (from <= today && today <= to) {
    for (const chore of chores) {
      if (!isOpenToday(chore, today, away)) continue;
      push(today, {
        key: `open-${chore.id}`,
        choreId: chore.id,
        title: withTime(chore.title, chore.dueTime),
        memberIds: avatarsOn(chore, today, away),
        status: 'open',
        approximate: false,
        ...withReasons(choreReasons(chore, today, away)),
      });
    }
  }

  const done = events
    .filter(
      (event) =>
        event.kind !== 'skipped' &&
        event.doneOn >= from &&
        event.doneOn <= to &&
        event.doneOn <= today,
    )
    .sort((a, b) => a.doneOn.localeCompare(b.doneOn));
  for (const event of done) {
    push(event.doneOn, {
      key: `done-${event.id}`,
      choreId: event.choreId,
      eventId: event.id,
      title: event.title,
      memberIds: [event.doneBy],
      status: 'done',
      approximate: false,
    });
  }

  if (to > today) {
    const planned: { item: HouseholdRowItem; date: ISODate; stored: ISODate; title: string }[] = [];
    for (const chore of chores) {
      if (chore.recurrence.type === 'asNeeded') continue;
      const approximate = chore.recurrence.type === 'flexible';
      for (const { date, scheduled, memberIds, reasons } of futureDates(
        chore,
        today,
        to,
        away,
        events,
      )) {
        if (date < from || choreIsPaused(chore, date)) continue;
        planned.push({
          date,
          stored: scheduled,
          title: chore.title,
          item: {
            key: `plan-${chore.id}-${date}`,
            choreId: chore.id,
            title: withTime(chore.title, chore.dueTime),
            memberIds,
            status: 'planned',
            approximate,
            ...withReasons(reasons),
          },
        });
      }
    }
    // Chores moved onto the same day stand by their stored date, then title (REQ-011).
    planned.sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        a.stored.localeCompare(b.stored) ||
        a.title.localeCompare(b.title, 'de'),
    );
    for (const { date, item } of planned) push(date, item);
  }
  return row;
}

/**
 * Spec 0218, REQ-006 (L15-05; spec 0215, REQ-017): who takes over which chore on which day when the
 * trips change from `before` to `after`, for every time a chore shows up until the last day of
 * the trips: "Müll (Do 7.1.)", done by Nadja. Computed like the calendar (`futureDates`); a time
 * counts when somebody stands in for it afterwards and was not the one to do it on that day before.
 */
export function tripStandIns(input: {
  chores: readonly Chore[];
  events: readonly ChoreEvent[];
  today: ISODate;
  before: ChoreAway;
  after: ChoreAway;
}): { title: string; name: string }[] {
  const { today, before, after } = input;
  const ends = [...before.trips, ...after.trips].map((trip) => trip.to);
  const to = ends.reduce((last, end) => (end > last ? end : last), today);
  const times = (chore: Chore, away: ChoreAway) => {
    const shown = isOpenToday(chore, today, away)
      ? [
          {
            date: today,
            memberIds: avatarsOn(chore, today, away),
            reasons: choreReasons(chore, today, away),
          },
        ]
      : [];
    return [...shown, ...futureDates(chore, today, to, away, input.events)];
  };
  return input.chores.flatMap((chore) => {
    if (chore.recurrence.type === 'asNeeded' || chore.assignment.type !== 'rotating') return [];
    const was = new Map(times(chore, before).map((time) => [time.date, time.memberIds.join()]));
    return times(chore, after).flatMap(({ date, memberIds, reasons }) => {
      if (choreIsPaused(chore, date) || !reasons.some((reason) => reason.key === 'standIn')) {
        return [];
      }
      if (was.get(date) === memberIds.join()) return [];
      const name = after.members.find((member) => member.id === memberIds[0])?.name;
      return name ? [{ title: `${chore.title} (${choreDayLabel(date, today)})`, name }] : [];
    });
  });
}
