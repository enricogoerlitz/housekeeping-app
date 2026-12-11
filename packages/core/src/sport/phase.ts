// What a training is for the eye (spec 0155, REQ-001): done, today, planned, missed or entered.
// The stored status stays as spec 0148 settles it (a tick = done); this only names it, so a
// training entered after its day or started today never reads as „geplant“ or „nicht gemacht“.
// Plus what Heute shows today and under „Zuletzt“ (REQ-002). Pure.
import { choreDayLabel } from '../chore-schedule';
import { relativeDayLabel, toISODate } from '../dates';
import type { Id, ISODate } from '../types';
import { sortWorkouts, type Workout } from '../workouts';

export type WorkoutPhase = 'done' | 'today' | 'planned' | 'missed' | 'entered';

/**
 * AC-001 to AC-004 (Entscheidung 1): a tick makes it done; without one, today's is „today“, a
 * later day's „planned“; a past one is „missed“ while it was last changed on or before its day
 * (a plan left alone), else „entered“ (made or changed afterwards, e.g. „Eintragen“ for yesterday).
 */
export function workoutPhase(
  workout: Pick<Workout, 'status' | 'date' | 'editedAt'>,
  today: ISODate,
): WorkoutPhase {
  if (workout.status === 'done') return 'done';
  if (workout.date === today) return 'today';
  if (workout.date > today) return 'planned';
  const edited = Date.parse(workout.editedAt);
  // An unreadable time keeps it what it most likely is: a plan.
  if (Number.isNaN(edited)) return 'missed';
  return toISODate(new Date(edited)) > workout.date ? 'entered' : 'missed';
}

const PHASE_LABELS: Record<WorkoutPhase, string> = {
  done: 'gemacht',
  today: 'heute',
  planned: 'geplant',
  missed: 'nicht gemacht',
  entered: 'eingetragen',
};

/** „gemacht“, „heute“, „geplant“, „nicht gemacht“, „eingetragen“. */
export function workoutPhaseLabel(phase: WorkoutPhase): string {
  return PHASE_LABELS[phase];
}

/** Spec 0150, REQ-009 with Entscheidung 1 of 0155: a plan whose day passed without a tick. */
export function isMissedPlan(
  workout: Pick<Workout, 'status' | 'date' | 'editedAt'>,
  today: ISODate,
): boolean {
  return workoutPhase(workout, today) === 'missed';
}

/** AC-005: the day chip of a training: „heute · Do 17.12.“, other days only the date. */
export function dayChipLabel(date: ISODate, today: ISODate): string {
  const relative = relativeDayLabel(date, today);
  const day = choreDayLabel(date, today);
  return relative === 'heute' || relative === 'morgen' || relative === 'gestern'
    ? `${relative} · ${day}`
    : day;
}

// --- Heute (REQ-002) -----------------------------------------------------------------------------

const shownMember = (workout: Workout, shown: readonly Id[]) =>
  workout.memberId !== null && shown.includes(workout.memberId);

/** AC-006 to AC-008: today's trainings of the people shown, done or not, mine first. */
export function todayWorkouts<T extends Workout>(
  workouts: readonly T[],
  shown: readonly Id[],
  me: Id | undefined,
  today: ISODate,
): T[] {
  const ofToday = sortWorkouts(
    workouts.filter((workout) => workout.date === today && shownMember(workout, shown)),
  );
  return [
    ...ofToday.filter((workout) => workout.memberId === me),
    ...ofToday.filter((workout) => workout.memberId !== me),
  ];
}

/** „Zuletzt“: the trainings of the people shown before today, newest first, without missed plans. */
export function recentWorkouts<T extends Workout>(
  workouts: readonly T[],
  shown: readonly Id[],
  today: ISODate,
  limit: number,
): T[] {
  return sortWorkouts(
    workouts.filter(
      (workout) =>
        workout.date < today && shownMember(workout, shown) && !isMissedPlan(workout, today),
    ),
  ).slice(0, limit);
}
