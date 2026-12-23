// What a training row says (spec 0111, REQ-004): title, the line under it and the month groups of
// „Trainings“. Plain text, so the screens stay thin and the wording is tested here.
import { monthTitle } from './calendar';
import { choreDayLabel } from './chore-schedule';
import { relativeDayLabel } from './dates';
import { genitive } from './sport/progress';
import type { ISODate } from './types';
import { sportTypeOf, type SportType } from './sport-catalog';
import { dayChipLabel, workoutPhase, workoutPhaseLabel } from './sport/phase';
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
 * Übungen“ before the duration (AC-044); spec 0140: „geplant“; spec 0148: no duration, none;
 * spec 0155, REQ-001: „geplant“ only ahead, „nicht gemacht“ only for a missed plan.
 */
export function workoutSubtitle(workout: Workout, person: string, today: ISODate): string {
  const parts = [person, listDayLabel(workout.date, today)];
  const count = workout.exercises.length;
  // Spec 0170, AC-030: a no-break space, so a narrow card never parts „1“ from „Übung“.
  if (count > 0) parts.push(count === 1 ? '1\u00a0Übung' : `${count}\u00a0Übungen`);
  const phase = workoutPhase(workout, today);
  if (phase === 'planned' || phase === 'missed') parts.push(workoutPhaseLabel(phase));
  else if (workout.durationS !== null) parts.push(`${Math.round(workout.durationS / 60)} min`);
  const note = workout.note?.split('\n')[0]?.trim();
  if (note) parts.push(`„${note}“`);
  return parts.join(' · ');
}

/** In a row: „heute“, „morgen“, „gestern“, else the date, whatever the state (spec 0155). */
function listDayLabel(date: ISODate, today: ISODate): string {
  const relative = relativeDayLabel(date, today);
  return relative === 'heute' || relative === 'morgen' || relative === 'gestern'
    ? relative
    : choreDayLabel(date, today);
}

/** The day chip of a training's page: „heute · Fr 11.12.“, whatever its state (spec 0155, AC-005). */
export function workoutDayLabel(workout: Pick<Workout, 'date'>, today: ISODate): string {
  return dayChipLabel(workout.date, today);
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

/**
 * Spec 0201, REQ-001 (SA11-02): what the device says when a training that waited for the network
 * was not taken — deleted or changed newer meanwhile, or refused.
 */
export function workoutNotSavedMessage(
  workout: Pick<Workout, 'name' | 'sportKey'>,
  reason: 'deleted' | 'stale' | 'rejected',
): string {
  const title = `„${workout.name ?? sportTypeOf(workout.sportKey, []).name}“`;
  if (reason === 'rejected') return `${title} wurde nicht gespeichert.`;
  const what = reason === 'deleted' ? 'gelöscht' : 'anders geändert';
  return `${title} wurde inzwischen ${what} – deine Änderung ist nicht gespeichert.`;
}

/** Spec 0229, AC-034: a plan that was to go with its Termin, trained by somebody meanwhile. */
export function workoutKeptMessage(workout: Pick<Workout, 'name' | 'sportKey'>): string {
  const title = `„${workout.name ?? sportTypeOf(workout.sportKey, []).name}“`;
  return `${title} ist schon gemacht und bleibt.`;
}

/**
 * Spec 0223, REQ-002: some places of a training were changed on another device too, and there the
 * change counts; everything else was merged. `person`: whose training it is, when it is not the
 * reader's (two people have the same exercises in a training gone through together).
 */
export function workoutMergedMessage(
  workout: Pick<Workout, 'name' | 'sportKey'>,
  lost: readonly string[],
  person?: string,
): string {
  const name = `„${workout.name ?? sportTypeOf(workout.sportKey, []).name}“`;
  const title = person ? `${name} von ${person.split(' ')[0]}` : name;
  if (lost.length === 1) {
    return `${title}: ${lost[0]} wurde inzwischen anders geändert – deine Änderung dort gilt nicht, alles andere ist gespeichert.`;
  }
  const places =
    lost.length > 3
      ? `${lost.length} Stellen`
      : `${lost.slice(0, -1).join(', ')} und ${lost.at(-1) ?? ''}`;
  return `${title}: ${places} wurden inzwischen anders geändert – deine Änderungen dort gelten nicht, alles andere ist gespeichert.`;
}

const quotedTitle = (workout: Pick<Workout, 'name' | 'sportKey'>) =>
  `„${workout.name ?? sportTypeOf(workout.sportKey, []).name}“`;

/**
 * Spec 0230, REQ-007: the pair stands on two days (one trained, the other's plan moved along with
 * its Termin, spec 0229): „Nadjas Training ist am Di 24.11.“
 */
export function partnerElsewhereText(name: string, date: ISODate, today: ISODate): string {
  return `${genitive(name)} Training ist am ${choreDayLabel(date, today)}`;
}

/**
 * Spec 0230, REQ-005: a training that was open is gone. `by`: the first name of who deleted it,
 * `me` for my other device, undefined when nobody knows.
 */
export function workoutDeletedMessage(
  workout: Pick<Workout, 'name' | 'sportKey'>,
  by: { name: string } | 'me' | undefined,
): string {
  const title = quotedTitle(workout);
  if (by === undefined) return `${title} wurde gelöscht`;
  if (by === 'me') return `${title} wurde auf deinem anderen Gerät gelöscht`;
  return `${by.name} hat ${title} gelöscht`;
}
