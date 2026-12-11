// Planning (spec 0140, spec 0148): a planned training is one whose sets carry values but no tick
// yet; taking it up today and the next Termin of a series. Pure: every change returns the whole new
// document, which the app saves through the offline queue (ADR-0024).
import { seriesPlanEntries } from '../activity-series';
import { addDays } from '../dates';
import type { ActivitySeries, ActivitySeriesException, Id, ISODate, MealPlanEntry } from '../types';
import { WORKOUT_SETS_MAX, type Workout, type WorkoutExercise } from '../workouts';
import { NO_LINK } from './calendar-link';
import { setValuesOf } from './training';

// --- Starting (REQ-003) -------------------------------------------------------------------------

/**
 * Spec 0148, REQ-011: taking up a planned training: it moves to today; the Termin stays only when
 * it was planned for today (spec 0140, Entscheidung 3). Nothing runs.
 */
export function startPlannedWorkout(workout: Workout, today: ISODate): Workout {
  if (workout.status !== 'planned' || workout.date === today) return workout;
  return { ...workout, date: today, ...NO_LINK };
}

/**
 * Spec 0148: the exercises of a template or another training for a new one: new ids, the values
 * as open sets (no tick, no Notiz), empty sets left out.
 */
export function planExercises(
  exercises: readonly WorkoutExercise[],
  newId: () => string,
): WorkoutExercise[] {
  return exercises.map((exercise) => ({
    id: newId(),
    exerciseId: exercise.exerciseId ?? null,
    name: exercise.name,
    ...(exercise.logType === undefined ? {} : { logType: exercise.logType }),
    ...(exercise.addedWeight ? { addedWeight: true as const } : {}),
    sets: exercise.sets
      .map((set) => setValuesOf(set))
      .filter((values) => Object.keys(values).length > 0)
      .slice(0, WORKOUT_SETS_MAX)
      .map((values) => ({ id: newId(), ...values })),
  }));
}

/** Entscheidung 12: my planned trainings of today or earlier, earliest first. */
export function startableWorkouts<T extends Workout>(
  workouts: readonly T[],
  memberId: string | undefined,
  today: ISODate,
): T[] {
  return byPlanDay(
    workouts.filter(
      (workout) =>
        workout.status === 'planned' && workout.memberId === memberId && workout.date <= today,
    ),
  );
}

function byPlanDay<T extends Workout>(workouts: T[]): T[] {
  return workouts.sort(
    (a, b) => a.date.localeCompare(b.date) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}
// --- Einplanen (REQ-009) ------------------------------------------------------------------------

/** How far ahead „nächster Termin der Serie“ looks (Entscheidung 10). */
const SERIES_LOOKAHEAD_DAYS = 60;

/** AC-028: the series' next Termin after today, within 60 days. */
export function nextSeriesEntry(
  seriesId: Id,
  series: readonly ActivitySeries[],
  exceptions: readonly ActivitySeriesException[],
  today: ISODate,
): MealPlanEntry | undefined {
  const own = series.filter((candidate) => candidate.id === seriesId);
  return seriesPlanEntries(
    own,
    exceptions,
    addDays(today, 1),
    addDays(today, SERIES_LOOKAHEAD_DAYS),
  )
    .filter((entry) => entry.date !== null && entry.date > today)
    .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))[0];
}

/** AC-031: the series' next Termin, else the same weekday a week later. */
export function nextPlanDay(today: ISODate, seriesDay: ISODate | undefined): ISODate {
  return seriesDay ?? addDays(today, 7);
}

/**
 * AC-028, AC-031 (Entscheidung 10): on the chosen day the Termin of the same series, else the first
 * sport Termin of the day.
 */
export function preferredPlanEntry<T extends Pick<MealPlanEntry, 'series'>>(
  candidates: readonly T[],
  seriesId: Id | null,
): T | undefined {
  return (
    candidates.find((entry) => seriesId !== null && entry.series?.seriesId === seriesId) ??
    candidates[0]
  );
}

/**
 * AC-035 (Entscheidung 11): the primary at a Termin: my plan at today's Termin starts
 * („Mein Training starten“), any other training of mine opens, else what the day offers.
 */
export function entryPrimaryAction(
  step: 'start' | 'log' | 'plan' | 'none',
  mine: Pick<Workout, 'status'> | undefined,
): 'start' | 'startPlanned' | 'open' | 'log' | 'plan' | 'none' {
  if (step === 'none') return 'none';
  if (!mine) return step;
  return step === 'start' && mine.status === 'planned' ? 'startPlanned' : 'open';
}

// --- Als Nächstes (REQ-010) ---------------------------------------------------------------------

/** How many „Als Nächstes“ shows. */
export const UPCOMING_COUNT = 5;

/**
 * AC-032, AC-033: the planned trainings of the people shown after today, earliest first; spec
 * 0150, REQ-009: one whose day passed stands under „Nicht gemacht“ instead; spec 0155, REQ-002:
 * today's stand under „Training heute“.
 */
export function upcomingWorkouts<T extends Workout>(
  workouts: readonly T[],
  shown: readonly Id[],
  today: ISODate,
  limit = UPCOMING_COUNT,
): T[] {
  return byPlanDay(
    workouts.filter(
      (workout) =>
        workout.status === 'planned' &&
        workout.date > today &&
        workout.memberId !== null &&
        shown.includes(workout.memberId),
    ),
  ).slice(0, limit);
}
