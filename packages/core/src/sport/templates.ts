// Vorlagen und „Wie letztes Mal“ (spec 0142): a template of the household with exercises and
// Soll-Sätze in the shape of the training document, and the exercises „Wie letztes Mal“ takes over
// from the person's last training. Pure; the app saves templates online (diff path) and plans or
// starts trainings through the 0140 path with the exercises these functions give.
import { z } from 'zod';

import { choreDayLabel } from '../chore-schedule';
import { isSportKey } from '../sport-types';
import { normalizeText } from '../text';
import type { ActivitySeries, ActivitySeriesException, Id, ISODate } from '../types';
import {
  WORKOUT_EXERCISES_MAX,
  WORKOUT_NAME_MAX,
  WORKOUT_TEXT_MAX_BYTES,
  WorkoutExerciseSchema,
  jsonbTextBytes,
  type Workout,
  type WorkoutExercise,
  type WorkoutSet,
} from '../workouts';
import {
  exercisesFromSuggestions,
  hasTarget,
  nextPlanDay,
  nextSeriesEntry,
  nextTimeSuggestions,
  planWorkout,
  targetsFrom,
  targetValuesOf,
  type ProgressionSettings,
} from './plan';
import { isEarlier, setValuesOf } from './training';

// [[:cntrl:]] of Postgres, as for the name of a training.
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
const length = (text: string) => [...text].length;

const nameValid = (name: string) =>
  /[^ ]/.test(name) && length(name) <= WORKOUT_NAME_MAX && !CONTROL.test(name);

/**
 * A Vorlage (REQ-008): the household's, with who created it (null once she left). Its exercises
 * have the shape of the training document; the database checks the same rules
 * (`private.workout_exercises_valid`, at most 64 KiB).
 */
export const WorkoutTemplateSchema = z.object({
  id: z.uuid(),
  name: z.string().refine(nameValid),
  /** Any key, so a key of a newer app version survives. */
  sportKey: z.string().min(1),
  exercises: z
    .array(WorkoutExerciseSchema)
    .max(WORKOUT_EXERCISES_MAX)
    .refine((exercises) => jsonbTextBytes(exercises) <= WORKOUT_TEXT_MAX_BYTES, 'too_large'),
  createdBy: z.uuid().nullable(),
});

export type WorkoutTemplate = z.infer<typeof WorkoutTemplateSchema>;

const NAME_PROBLEM = '1 bis 80 Zeichen';

/** AC-004: the name, trimmed, has 1 to 80 characters on one line. */
export function templateNameProblem(name: string): string | undefined {
  return nameValid(name.trim()) && name.trim() !== '' ? undefined : NAME_PROBLEM;
}

/** AC-003 (Entscheidung 13): finished or planned, with exercises, of a present member. */
export function canSaveAsTemplate(workout: Workout): boolean {
  return (
    (workout.status === 'done' || workout.status === 'planned') &&
    workout.memberId !== null &&
    workout.exercises.length > 0 &&
    // AC-029: the database knows only the Sportarten of this version.
    isSportKey(workout.sportKey)
  );
}

/** Entscheidung 4: a ticked set's Ist, an open set's Soll, else nothing. */
function templateSet(set: WorkoutSet, newId: () => string): WorkoutSet | undefined {
  if (set.doneAt !== undefined) {
    const targets = targetsFrom(setValuesOf(set));
    return Object.keys(targets).length > 0 ? { id: newId(), ...targets } : undefined;
  }
  return hasTarget(set) ? { id: newId(), ...targetsFrom(targetValuesOf(set)) } : undefined;
}

/** The fields of an exercise a plan takes over: its catalogue entry, name, Erfassungsart, rest. */
function exerciseHead(exercise: WorkoutExercise, newId: () => string): WorkoutExercise {
  return {
    id: newId(),
    exerciseId: exercise.exerciseId ?? null,
    name: exercise.name,
    ...(exercise.logType === undefined ? {} : { logType: exercise.logType }),
    ...(exercise.restS === undefined ? {} : { restS: exercise.restS }),
    sets: [],
  };
}

/** AC-001, AC-002: a template of the training; new ids, its name trimmed. */
export function templateFromWorkout(
  workout: Workout,
  input: { id: Id; name: string; createdBy: Id | null; newId: () => string },
): WorkoutTemplate {
  const exercises: WorkoutExercise[] = [];
  for (const exercise of workout.exercises) {
    const sets = exercise.sets
      .map((set) => templateSet(set, input.newId))
      .filter((set): set is WorkoutSet => set !== undefined);
    if (sets.length === 0 && workout.status !== 'planned') continue;
    exercises.push({ ...exerciseHead(exercise, input.newId), sets });
  }
  return {
    id: input.id,
    name: input.name.trim(),
    sportKey: workout.sportKey,
    exercises,
    createdBy: input.createdBy,
  };
}

/**
 * AC-017, AC-020, AC-022 (Entscheidung 9): the exercises of a template for a new training: new ids
 * and only the Soll, so starting it goes through `startPlannedWorkout` of spec 0140.
 */
export function planExercises(
  exercises: readonly WorkoutExercise[],
  newId: () => string,
): WorkoutExercise[] {
  return exercises.map((exercise) => ({
    ...exerciseHead(exercise, newId),
    sets: exercise.sets
      .filter(hasTarget)
      .map((set) => ({ id: newId(), ...targetsFrom(targetValuesOf(set)) })),
  }));
}

/**
 * AC-009: the Vorlage as a planned training of `memberId`, so its page edits exercises and
 * Soll-Sätze with the plan editor of spec 0140. Only for showing; it is never saved as a training.
 */
export function templateWorkout(
  template: WorkoutTemplate,
  input: { householdId: Id; memberId: Id; today: ISODate },
): Workout {
  return {
    ...planWorkout({
      id: template.id,
      householdId: input.householdId,
      memberId: input.memberId,
      sportKey: template.sportKey,
      name: template.name,
      date: input.today,
      now: `${input.today}T00:00:00.000Z`,
    }),
    exercises: template.exercises,
  };
}

// --- „zuletzt benutzt“ (Entscheidung 6) ---------------------------------------------------------

const sameName = (a: string | null, b: string) =>
  a !== null && normalizeText(a) === normalizeText(b);

/** AC-006: the newest running or finished training of the household with its sport and name. */
export function templateLastUsed(
  template: Pick<WorkoutTemplate, 'name' | 'sportKey'>,
  workouts: readonly Workout[],
): Workout | undefined {
  let last: Workout | undefined;
  for (const workout of workouts) {
    if (workout.status === 'planned' || workout.sportKey !== template.sportKey) continue;
    if (!sameName(workout.name, template.name)) continue;
    if (!last || isEarlier(last, workout)) last = workout;
  }
  return last;
}

/** AC-006: recently used first, never used after them by name. Returns a new array. */
export function sortTemplates<T extends WorkoutTemplate>(
  templates: readonly T[],
  workouts: readonly Workout[],
): T[] {
  const used = new Map(templates.map((item) => [item.id, templateLastUsed(item, workouts)]));
  return [...templates].sort((a, b) => {
    const lastA = used.get(a.id);
    const lastB = used.get(b.id);
    if (lastA && lastB && lastA.id !== lastB.id) return isEarlier(lastA, lastB) ? 1 : -1;
    if (lastA && !lastB) return -1;
    if (lastB && !lastA) return 1;
    return a.name.localeCompare(b.name, 'de') || (a.id < b.id ? -1 : 1);
  });
}

/** AC-019: the templates of a sport for the start and plan sheets, recently used first. */
export function templateChoices<T extends WorkoutTemplate>(
  templates: readonly T[],
  sportKey: string,
  workouts: readonly Workout[],
): T[] {
  return sortTemplates(
    templates.filter((item) => item.sportKey === sportKey),
    workouts,
  );
}

/** AC-006: „6 Übungen · zuletzt Mo 7.12.“, „1 Übung“, „Keine Übung“. */
export function templateSubtitle(
  template: WorkoutTemplate,
  workouts: readonly Workout[],
  today: ISODate,
): string {
  const count = template.exercises.length;
  const parts = [count === 0 ? 'Keine Übung' : count === 1 ? '1 Übung' : `${count} Übungen`];
  const last = templateLastUsed(template, workouts);
  if (last) parts.push(`zuletzt ${choreDayLabel(last.date, today)}`);
  return parts.join(' · ');
}

/**
 * AC-014 (Entscheidung 10): „Einplanen“ of a template: the next Termin of the series it was last
 * trained at, else a week later (spec 0140, Entscheidung 10).
 */
export function templatePlanDay(
  template: Pick<WorkoutTemplate, 'name' | 'sportKey'>,
  workouts: readonly Workout[],
  series: readonly ActivitySeries[],
  exceptions: readonly ActivitySeriesException[],
  today: ISODate,
): { date: ISODate; seriesId: Id | null } {
  const seriesId = templateLastUsed(template, workouts)?.seriesId ?? null;
  const next = seriesId ? nextSeriesEntry(seriesId, series, exceptions, today) : undefined;
  return {
    date: nextPlanDay(today, next?.date ?? undefined),
    seriesId: next ? seriesId : null,
  };
}

// --- „Wie letztes Mal“ (REQ-007) ----------------------------------------------------------------

export interface LikeLastTime {
  /** The training it comes from. */
  from: Workout;
  /** Its exercises with the Fortschreibung as Soll (Entscheidung 7), new ids. */
  exercises: WorkoutExercise[];
}

/**
 * AC-023 to AC-027 (Entscheidungen 7, 8): the person's newest finished training of the sport with
 * something to take over – at a Termin the newest of `preferIds` (the trainings at the same
 * activity) first – and its exercises with the suggestions of the Fortschreibung as Soll.
 */
export function likeLastTime(
  workouts: readonly Workout[],
  input: { memberId: Id | undefined; sportKey: string; preferIds?: ReadonlySet<Id> },
  settingsOf: (exercise: WorkoutExercise) => ProgressionSettings,
  newId: () => string,
): LikeLastTime | undefined {
  const candidates = workouts
    .filter(
      (workout) =>
        workout.status === 'done' &&
        workout.memberId !== null &&
        workout.memberId === input.memberId &&
        workout.sportKey === input.sportKey,
    )
    .sort((a, b) => (isEarlier(a, b) ? 1 : isEarlier(b, a) ? -1 : 0));
  const preferred = input.preferIds
    ? candidates.filter((workout) => input.preferIds?.has(workout.id))
    : [];
  for (const from of [...preferred, ...candidates]) {
    const suggestions = nextTimeSuggestions(from, workouts, settingsOf);
    if (suggestions.length === 0) continue;
    return { from, exercises: exercisesFromSuggestions(suggestions, newId) };
  }
  return undefined;
}
