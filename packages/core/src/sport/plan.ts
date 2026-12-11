// Planning (spec 0140, spec 0148): a planned training is one whose sets carry values but no tick
// yet; taking it up today, the step of „+2,5 kg“ and the next Termin of a series. Pure: every
// change returns the whole new document, which the app saves through the offline queue (ADR-0024).
import { seriesPlanEntries } from '../activity-series';
import { addDays } from '../dates';
import {
  PROGRESSION_STEP_MAX,
  PROGRESSION_STEP_MIN,
  type Equipment,
  type Exercise,
  type ProgressionRule,
} from '../sport-catalog';
import { normalizeText } from '../text';
import type { ActivitySeries, ActivitySeriesException, Id, ISODate, MealPlanEntry } from '../types';
import { WORKOUT_SETS_MAX, type Workout, type WorkoutExercise } from '../workouts';
import { NO_LINK } from './calendar-link';
import { exerciseLogType, setValuesOf } from './training';
import { formatKg } from './units';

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

// --- The step of „+2,5 kg“ (spec 0140, REQ-007; spec 0148, Entscheidung 5) ----------------------------------------------------------

/** Entscheidung 5: the standard step of an exercise; undefined = hold. */
export function defaultProgressionStep(
  logType: string,
  exercise: { name: string; bodyParts?: readonly string[]; equipmentName?: string },
): number | undefined {
  switch (exerciseLogType({ logType })) {
    case 'weight_reps': {
      const names = normalizeText(`${exercise.name} ${exercise.equipmentName ?? ''}`);
      if (names.includes('kurzhantel')) return 1;
      if (exercise.bodyParts?.includes('legs') || names.includes('kreuzheben')) return 5;
      return 2.5;
    }
    case 'reps':
      return 1;
    case 'time':
      return 5;
    default:
      return undefined;
  }
}

/** „Standard: 2,5 kg“: the placeholder of „Steigern um“ (REQ-007). */
export function defaultStepLabel(
  logType: string,
  exercise: { name: string; bodyParts?: readonly string[]; equipmentName?: string },
): string {
  const step = defaultProgressionStep(logType, exercise);
  if (step === undefined) return 'Standard: halten';
  switch (exerciseLogType({ logType })) {
    case 'reps':
      return `Standard: ${step} Wdh.`;
    case 'time':
      return `Standard: ${step} s`;
    default:
      return `Standard: ${formatKg(step)} kg`;
  }
}

const STEP = /^(\d{1,4})(?:[.,](\d{1,2}))?$/;

/** AC-023: „1,25“ → 1.25; empty or outside 0,25 to 1000 → undefined. */
export function parseProgressionStep(text: string): number | undefined {
  const match = STEP.exec(text.trim());
  if (!match) return undefined;
  const value = Number(`${match[1]}.${match[2] ?? '0'}`);
  return value >= PROGRESSION_STEP_MIN && value <= PROGRESSION_STEP_MAX ? value : undefined;
}

/** AC-025: why a typed step is not taken; undefined when it is or the field is empty. */
export function progressionStepProblem(text: string): string | undefined {
  if (text.trim() === '' || parseProgressionStep(text) !== undefined) return undefined;
  return 'Zwischen 0,25 und 1000';
}

export interface ProgressionSettings {
  rule: ProgressionRule;
  /** undefined: this Erfassungsart is held. */
  step?: number;
}

/**
 * REQ-007: the exercise's own step and rule from the catalogue, else the standard (by the catalogue
 * entry's body parts and device, or by the name of an exercise outside the catalogue).
 */
export function progressionSettings(
  exercise: WorkoutExercise,
  catalog: readonly Exercise[],
  equipment: readonly Equipment[],
): ProgressionSettings {
  const own = exercise.exerciseId
    ? catalog.find((entry) => entry.id === exercise.exerciseId)
    : undefined;
  const device = own?.equipmentId
    ? equipment.find((entry) => entry.id === own.equipmentId)
    : undefined;
  const step =
    own?.progressionStep ??
    defaultProgressionStep(exerciseLogType(exercise), {
      name: own?.name ?? exercise.name,
      bodyParts: own?.bodyParts,
      equipmentName: device?.name,
    });
  return { rule: own?.progressionRule ?? 'increase', ...(step === undefined ? {} : { step }) };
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
