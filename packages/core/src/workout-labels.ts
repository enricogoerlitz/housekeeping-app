// What a training row says (spec 0111, REQ-004): title, the line under it and the month groups of
// „Trainings“. Plain text, so the screens stay thin and the wording is tested here.
import { monthTitle } from './calendar';
import { choreDayLabel } from './chore-schedule';
import { relativeDayLabel } from './dates';
import type { ISODate } from './types';
import { sportTypeOf, type SportType } from './sport-catalog';
import { sortWorkouts, type Workout } from './workouts';

/** The person of a training whose member left the household (spec 0111, REQ-009). */
export const FORMER_MEMBER = 'Ehemaliges Mitglied';

/**
 * The training's name, otherwise its sport („Sonstiges“ for a key of a newer app); named as in the
 * household's Sportarten when they are given (spec 0130, Entscheidung 13).
 */
export function workoutTitle(workout: Workout, sportTypes: readonly SportType[] = []): string {
  return workout.name ?? sportTypeOf(workout.sportKey, sportTypes).name;
}

/** The member's name, „Ehemaliges Mitglied“ without one. */
export function workoutPerson(workout: Workout, namesById: Record<string, string>): string {
  if (workout.memberId === null) return FORMER_MEMBER;
  return namesById[workout.memberId] ?? FORMER_MEMBER;
}

/**
 * „Nadja · Fr 4.12. · 90 min · „Aufschlag üben““ — only the note's first line. Spec 0132: „· 2
 * Übungen“ before the duration (AC-044), „läuft“ instead of it while the training runs; spec 0140:
 * „geplant“.
 */
export function workoutSubtitle(workout: Workout, person: string, today: ISODate): string {
  const parts = [person, workoutDayLabel(workout, today)];
  const count = workout.exercises.length;
  if (count > 0) parts.push(count === 1 ? '1 Übung' : `${count} Übungen`);
  parts.push(
    workout.status === 'planned'
      ? 'geplant'
      : workout.status === 'running' || workout.durationS === null
        ? 'läuft'
        : `${Math.round(workout.durationS / 60)} min`,
  );
  const note = workout.note?.split('\n')[0]?.trim();
  if (note) parts.push(`„${note}“`);
  return parts.join(' · ');
}

/** The day of a training; a planned one says „heute“ and „morgen“ (spec 0140, AC-032). */
export function workoutDayLabel(workout: Workout, today: ISODate): string {
  const relative = relativeDayLabel(workout.date, today);
  return workout.status === 'planned' && (relative === 'heute' || relative === 'morgen')
    ? relative
    : choreDayLabel(workout.date, today);
}

/** The exercises of a training under its row: „Bankdrücken · Latzug“ (spec 0132, AC-044). */
export function workoutExerciseNames(workout: Workout): string {
  return workout.exercises.map((exercise) => exercise.name).join(' · ');
}

export interface WorkoutMonthGroup<T extends Workout> {
  /** „Dezember 2026“. */
  title: string;
  workouts: T[];
}

/** „Trainings“: newest first, one group per month (AC-014). */
export function workoutMonthGroups<T extends Workout>(
  workouts: readonly T[],
): WorkoutMonthGroup<T>[] {
  const groups: WorkoutMonthGroup<T>[] = [];
  for (const workout of sortWorkouts(workouts)) {
    const title = monthTitle(workout.date);
    const last = groups[groups.length - 1];
    if (last?.title === title) last.workouts.push(workout);
    else groups.push({ title, workouts: [workout] });
  }
  return groups;
}

/** Minutes as typed in the sheet: whole numbers from 1 to 1440 (REQ-001), else why not. */
export function durationMinutesError(text: string): string | undefined {
  const value = text.trim();
  if (value === '') return 'Dauer fehlt';
  if (!/^\d+$/.test(value)) return 'Nur ganze Minuten';
  const minutes = Number(value);
  if (minutes < 1) return 'Mindestens 1 Minute';
  if (minutes > 1440) return 'Höchstens 1440 Minuten';
  return undefined;
}
