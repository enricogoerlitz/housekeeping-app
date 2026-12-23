import { formatDecimal, weightHistory, type WeightEntry } from '../body';
import { choreDayLabel } from '../chore-schedule';
import { addDays, dayInMonth, daysBetween, formatShortDate } from '../dates';
import { openNotices, START_OF_DAY, type Notice } from '../notices';
import { isOnTrip } from '../trips';
import type { Id, ISODate, Trip } from '../types';
import { workoutTitle } from '../workout-labels';
import type { Workout } from '../workouts';
import {
  goalClosedText,
  goalProgress,
  goalProgressText,
  goalState,
  goalTitle,
  REACHED_SHOWN_DAYS,
  type SportGoal,
} from './goals';

// Spec 0141 „Sport: eigene Glocke“: what the bell in Sport shows, derived from the local cache like
// Zuhause's (ADR-0017): „Gewicht nachtragen?“ (spec 0133), a goal reached and a goal running out
// (spec 0138). Acknowledged keys are the same synced row as Zuhause's.

export interface SportNoticeInput {
  me: Id;
  /** The household's day. */
  today: ISODate;
  /** Nothing while `me` is on a trip (spec 0051, Decision 3; Entscheidung 9). */
  trips: readonly Trip[];
  /** The own acknowledged keys (notification_settings.acknowledged_notices). */
  acknowledged: readonly string[];
  /**
   * Spec 0133, REQ-006: the household's Gewichtseinträge and whether `me` wants the monthly
   * reminder (REQ-007); none = no weight notice.
   */
  weight?: { entries: readonly WeightEntry[]; reminder: boolean };
  /** The household's goals and trainings; none = no goal notices. */
  goals?: { goals: readonly SportGoal[]; workouts: readonly Workout[] };
  /**
   * Spec 0143, REQ-011: the household's trainings and the members' names, for „Enrico hat für dich
   * geplant“; none = no such notice.
   */
  planned?: { workouts: readonly Workout[]; names: Record<Id, string> };
}

/** „Gewicht nachtragen?“ not before this many days after the last entry (spec 0133, Entscheidung 8). */
export const WEIGHT_REMINDER_MIN_DAYS = 28;
/** „Läuft bald ab“ in the last this many days of a goal (Entscheidung 6) … */
export const GOAL_ENDING_NOTICE_DAYS = 7;
/** … of a goal lasting at least this many days. */
export const GOAL_ENDING_MIN_DAYS = 28;

/** The open notices of `me` at the bell in Sport (REQ-002), newest first. */
export function sportNotices(input: SportNoticeInput): Notice[] {
  if (isOnTrip(input.me, input.today, input.trips)) return [];
  const notices: Notice[] = [];
  const weight = weightNotice(input);
  if (weight) notices.push(weight);
  notices.push(...goalNotices(input));
  notices.push(...plannedForMeNotices(input));
  return openNotices(notices, input.acknowledged);
}

/**
 * Spec 0143, REQ-011 (Entscheidung 12): my planned trainings from today on that someone else
 * created or changed last: „Enrico hat für dich geplant“ with „Oberkörper · Fr 18.12.“. Changing the
 * plan myself makes me its last editor, and the notice goes.
 */
function plannedForMeNotices(input: SportNoticeInput): Notice[] {
  const { planned, today, me } = input;
  if (!planned) return [];
  const notices: Notice[] = [];
  for (const workout of planned.workouts) {
    if (workout.status !== 'planned' || workout.memberId !== me || workout.date < today) continue;
    const by = workout.updatedBy;
    if (!by || by === me) continue;
    const edited = workout.editedAt.slice(0, 10);
    notices.push({
      key: `plannedforme:${workout.id}:${workout.date}`,
      kind: 'plannedForMe',
      title: `${planned.names[by] ?? 'Jemand'} hat für dich geplant`,
      detail: `${workoutTitle(workout)} · ${choreDayLabel(workout.date, today)}`,
      target: { screen: 'workout', workoutId: workout.id },
      since: `${edited < today ? edited : today} ${START_OF_DAY}`,
    });
  }
  return notices;
}

/**
 * Spec 0133, REQ-006: „Gewicht nachtragen?“ for `me` when she weighed before, not yet this month
 * and not in the last 28 days, unless switched off (REQ-007). The key carries the month and its
 * last day, so an acknowledgement holds until the month is over (Entscheidung 8).
 */
function weightNotice(input: SportNoticeInput): Notice | undefined {
  const { weight, today, me } = input;
  if (!weight?.reminder) return;
  const last = weightHistory(weight.entries, me).at(-1);
  if (!last) return;
  const month = today.slice(0, 7);
  if (last.date.slice(0, 7) >= month) return;
  const first = `${month}-01`;
  const earliest = addDays(last.date, WEIGHT_REMINDER_MIN_DAYS);
  const start = earliest > first ? earliest : first;
  if (start > today) return;
  return {
    key: `weight:${month}:${dayInMonth(today, 0, 31)}`,
    kind: 'weight',
    title: 'Gewicht nachtragen?',
    detail: `Zuletzt ${formatDecimal(last.weightKg)} kg · ${formatShortDate(last.date)}`,
    target: { screen: 'weight' },
    since: `${start} ${START_OF_DAY}`,
  };
}

/**
 * REQ-004 and REQ-005: the own and shared goals, reached (7 days from the day) or in their last 7
 * days without being reached („Strecke in Zeit“ reminds of nothing, spec 0234). A period of a running goal reached is no notice (Entscheidung 4).
 */
function goalNotices(input: SportNoticeInput): Notice[] {
  const { goals, today, me } = input;
  if (!goals) return [];
  const notices: Notice[] = [];
  for (const goal of goals.goals) {
    if (!goal.shared && goal.memberId !== me) continue;
    const progress = goalProgress(goal, goals.workouts, today);
    const state = goalState(goal, progress, today);
    const title = goalTitle(goal);
    const target = { screen: 'goals' } as const;
    if (state === 'reached' && progress.reachedOn) {
      const on = progress.reachedOn;
      if (daysBetween(on, today) >= REACHED_SHOWN_DAYS) continue;
      notices.push({
        key: `goalreached:${goal.id}:${on}`,
        kind: 'goalReached',
        title,
        detail: goalClosedText(goal, progress, state) ?? '',
        target,
        since: `${on} ${START_OF_DAY}`,
      });
    } else if (state === 'active' && goal.endsOn !== undefined && goal.kind !== 'distance') {
      const end = goal.endsOn;
      if (daysBetween(goal.startsOn, end) + 1 < GOAL_ENDING_MIN_DAYS) continue;
      const from = addDays(end, 1 - GOAL_ENDING_NOTICE_DAYS);
      if (today < from) continue;
      notices.push({
        key: `goalending:${goal.id}:${end}`,
        kind: 'goalEnding',
        title,
        detail: `Läuft bald ab · ${goalProgressText(goal, progress, today)}`,
        target,
        since: `${from} ${START_OF_DAY}`,
      });
    }
  }
  return notices;
}
