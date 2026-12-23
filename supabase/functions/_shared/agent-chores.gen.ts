// Generated from packages/core/src/agent-chores.ts by `pnpm gen:edge` — do not edit.
import {
  choreDueLabel,
  choreDueOn,
  choreMemberIds,
  choreNextLabel,
  choreTurnText,
  dueChores,
  type ChoreAway,
} from './chore-schedule.gen.ts';
import { rotationFrom, rotationSummary } from './chores.gen.ts';
import { addDays } from './dates.gen.ts';
import { householdRow } from './household-row.gen.ts';
import type {
  Assignment,
  Chore,
  ChoreEvent,
  ISODate,
  Member,
  Recurrence,
  Trip,
} from './types.gen.ts';

// Spec 0214, REQ-001 to REQ-003 (K14-01, K14-03, K14-04): the agent reads the chores as the app
// shows them. The rows the edge function read become the app's types, and the same core functions
// as calendar, list and window say when a chore stands, whose turn it is and what pauses it. The
// agent never computes a rhythm or a turn itself.

type Row = Record<string, unknown>;

/** What the edge function read: chores, their history and trips, plus the household's members. */
export interface AgentChoreInput {
  chores: readonly Row[];
  events: readonly Row[];
  trips: readonly Row[];
  tripMembers: readonly Row[];
  members: readonly { id: string; name: string }[];
  today: ISODate;
}

/** One chore on one day, as the calendar's household row shows it. */
export interface AgentChoreDay {
  date: ISODate;
  title: string;
  people: string[];
  /** erledigt (from the history), offen (due today), geplant (computed from the rhythm). */
  status: 'erledigt' | 'offen' | 'geplant';
  /** A flexible chore's day is approximate. */
  approximate: boolean;
  /** Why it stands on this day: a trip, moved by hand, standing in. */
  reasons: string[];
}

/** A chore of „Zu tun“ today: how it is due, and who is up today. */
export interface AgentDueChore {
  id: string;
  title: string;
  /** „fällig seit gestern“, „heute“, „heute, nach der Reise“, „jetzt fällig“. */
  due: string;
  people: string[];
}

/** How far ahead `upcoming` looks; a monthly chore shows its next times too. */
const UPCOMING_DAYS = 120;
/** At most this many next times per chore. */
const UPCOMING_MAX = 4;

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined;
const count = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;
const isObject = (value: unknown): value is Row => typeof value === 'object' && value !== null;

/** A stored rhythm or assignment the functions can read; anything else counts as none. */
const shaped = <T>(value: unknown, fallback: T): T =>
  isObject(value) && typeof value.type === 'string' ? (value as T) : fallback;

function choreOf(row: Row): Chore {
  const from = text(row.postponed_from);
  const at = text(row.postponed_at);
  const months = Array.isArray(row.active_months)
    ? row.active_months.filter((month): month is number => typeof month === 'number')
    : undefined;
  const effort = count(row.effort);
  return {
    id: String(row.id),
    title: text(row.title) ?? '',
    room: text(row.room),
    recurrence: shaped<Recurrence>(row.recurrence, { type: 'asNeeded' }),
    assignment: shaped<Assignment>(row.assignment, { type: 'anyone' }),
    effort: effort === 2 || effort === 3 ? effort : 1,
    nextDueOn: text(row.next_due_on),
    nextAssigneeId: text(row.next_assignee_id),
    lastDoneOn: text(row.last_done_on),
    activeMonths: months && months.length > 0 ? months : undefined,
    dueTime: text(row.due_time)?.slice(0, 5),
    remindAtDueTime: row.remind_at_due_time === false ? false : undefined,
    noticeDaysBefore: count(row.notice_days_before),
    postponed:
      from !== undefined && at !== undefined ? { from, by: text(row.postponed_by), at } : undefined,
  };
}

function eventOf(row: Row): ChoreEvent {
  return {
    id: String(row.id),
    choreId: text(row.chore_id),
    title: text(row.title) ?? '',
    kind: row.kind === 'skipped' ? 'skipped' : 'done',
    doneOn: text(row.done_on) ?? '',
    doneBy: text(row.done_by) ?? '',
    createdAt: text(row.created_at),
  };
}

function tripOf(row: Row, tripMembers: readonly Row[]): Trip {
  return {
    id: String(row.id),
    from: text(row.from_on) ?? '',
    to: text(row.to_on) ?? '',
    members: tripMembers
      .filter((member) => member.trip_id === row.id)
      .map((member) => ({ id: String(member.id), memberId: String(member.member_id) })),
    ...(row.draft === true ? { draft: true } : {}),
    ...(row.kind === 'holiday' ? { kind: 'holiday' as const } : {}),
  };
}

/** Only id and name matter for chores; the rest of a member never reaches the agent. */
const memberOf = (member: { id: string; name: string }): Member => ({
  id: member.id,
  name: member.name,
  color: '',
  dietPreference: 'flexible',
  dislikes: [],
});

interface Household {
  chores: Chore[];
  events: ChoreEvent[];
  members: Member[];
  trips: Trip[];
  away: ChoreAway;
  today: ISODate;
}

function householdOf(input: AgentChoreInput): Household {
  const members = input.members.map(memberOf);
  const trips = input.trips.map((row) => tripOf(row, input.tripMembers));
  return {
    chores: input.chores.map(choreOf),
    events: input.events.map(eventOf),
    members,
    trips,
    away: { members, trips },
    today: input.today,
  };
}

const namesOf = (household: Household, ids: readonly string[]): string[] =>
  ids.flatMap((id) => household.members.find((member) => member.id === id)?.name ?? []);

const STATUS = { done: 'erledigt', open: 'offen', planned: 'geplant' } as const;

function daysOf(household: Household, chores: Chore[], from: ISODate, to: ISODate) {
  const row = householdRow({
    chores,
    events: household.events,
    members: household.members,
    trips: household.trips,
    from,
    to,
    today: household.today,
  });
  return Object.keys(row)
    .sort()
    .flatMap((date) =>
      (row[date] ?? []).map((item) => ({
        choreId: item.choreId,
        day: {
          date,
          // Without the time: the chore's own field says it.
          title: household.chores.find((chore) => chore.id === item.choreId)?.title ?? item.title,
          people: namesOf(household, item.memberIds),
          status: STATUS[item.status],
          approximate: item.approximate,
          reasons: item.reasons ?? [],
        } satisfies AgentChoreDay,
      })),
    );
}

/** The calendar's household row from…to, day by day (AC-001). */
export function agentChoreDays(
  input: AgentChoreInput,
  from: ISODate,
  to: ISODate,
): AgentChoreDay[] {
  const household = householdOf(input);
  return daysOf(household, household.chores, from, to).map(({ day }) => day);
}

/** What „Zu tun“ shows today, overdue first, with how it is due (AC-002). */
export function agentDueChores(input: AgentChoreInput): AgentDueChore[] {
  const household = householdOf(input);
  const { away, today } = household;
  return dueChores(household.chores, today, away).map((chore) => ({
    id: chore.id,
    title: chore.title,
    due: choreDueLabel(chore, today, away) ?? 'heute',
    people: namesOf(household, choreMemberIds(chore, today, away)),
  }));
}

/** What the list and the window say about one chore (AC-003 to AC-005). */
export interface AgentChoreState {
  /** The Zähltag list, window and calendar use: the stored date moved past trips (AC-006). */
  dueOn: ISODate | null;
  /** „Pausiert – wieder ab April“, „Fällig seit gestern (Di 22.12.)“, „Nächstes Mal Mo 28.12.“. */
  status: string | null;
  /** „dran: Enrico (1 von 2)“, „dran: Nadja (für Enrico, unterwegs)“; only when alternating. */
  turn: string | null;
  /** „abwechselnd Enrico 2×, dann Nadja 1×“, „Enrico“, „zusammen“, „egal wer“. */
  assignment: string;
  /** The next days with who does them, as the calendar shows them (after trips, Durchgänge). */
  upcoming: { date: ISODate; people: string[]; approximate: boolean; reasons: string[] }[];
}

function assignmentText(household: Household, chore: Chore): string {
  const { assignment } = chore;
  if (assignment.type === 'fixed')
    return namesOf(household, [assignment.memberId])[0] ?? 'egal wer';
  if (assignment.type === 'rotating') {
    const members = assignment.memberIds.flatMap(
      (id) => household.members.find((member) => member.id === id) ?? [],
    );
    // Spec 0216 (C15-04): from who is up, as the window says it.
    const next = chore.nextAssigneeId ?? undefined;
    return assignment.turns && members.length > 0
      ? `abwechselnd ${rotationSummary(members, assignment.turns, next)}`
      : `abwechselnd ${rotationFrom(members, next)
          .map((member) => member.name)
          .join(', ')}`;
  }
  return assignment.type === 'together' ? 'zusammen' : 'egal wer';
}

/** Each chore's state, by id. */
export function agentChoreStates(input: AgentChoreInput): Map<string, AgentChoreState> {
  const household = householdOf(input);
  const { away, today, events } = household;
  const to = addDays(today, UPCOMING_DAYS);
  return new Map(
    household.chores.map((chore) => [
      chore.id,
      {
        dueOn: choreDueOn(chore, away) ?? null,
        status: choreNextLabel(chore, today, away) ?? null,
        turn: choreTurnText(chore, today, away, events) ?? null,
        assignment: assignmentText(household, chore),
        upcoming: daysOf(household, [chore], today, to)
          .filter(({ day }) => day.status !== 'erledigt')
          .slice(0, UPCOMING_MAX)
          .map(({ day }) => ({
            date: day.date,
            people: day.people,
            approximate: day.approximate,
            reasons: day.reasons,
          })),
      },
    ]),
  );
}
