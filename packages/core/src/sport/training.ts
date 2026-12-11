// The Trainingsmodus as pure logic (spec 0132): every change returns the whole new document, which
// the app saves through the offline queue (ADR-0024). Also what the screens show about it: „Letztes
// Mal“, Bestwert, the rest when ticking off, the totals of „Fertig“ and the forgotten training.
import { NO_LINK, type WorkoutLinkFields } from './calendar-link';
import { choreDayLabel } from '../chore-schedule';
import { isExerciseLogType, type ExerciseLogType, type SportType } from '../sport-catalog';
import { normalizeText } from '../text';
import type { ISODate } from '../types';
import {
  WORKOUT_DURATION_MAX_S,
  WORKOUT_DURATION_MIN_S,
  WORKOUT_EXERCISES_MAX,
  WORKOUT_SETS_MAX,
  type Workout,
  type WorkoutExercise,
  type WorkoutSet,
} from '../workouts';
import { formatKg, formatDuration, formatMeters } from './units';

/** The rest without one of its own and without „Letztes Mal“ (Entscheidung 7). */
export const DEFAULT_REST_S = 90;
/** After this a running training counts as forgotten (REQ-011, Entscheidung 3). */
export const FORGOTTEN_AFTER_MS = 6 * 3600_000;

/** The values of a set, without its id, its tick and fields of newer versions. */
export type SetValues = Pick<
  WorkoutSet,
  'reps' | 'weightKg' | 'durationS' | 'distanceM' | 'attempts'
>;
const VALUE_KEYS = ['reps', 'weightKg', 'durationS', 'distanceM', 'attempts'] as const;

export function setValuesOf(set: WorkoutSet): SetValues {
  const values: SetValues = {};
  for (const key of VALUE_KEYS) if (set[key] !== undefined) values[key] = set[key];
  return values;
}

/** The Erfassungsart of an exercise in a training; one of a newer version shows as the first. */
export function exerciseLogType(exercise: Pick<WorkoutExercise, 'logType'>): ExerciseLogType {
  return exercise.logType && isExerciseLogType(exercise.logType) ? exercise.logType : 'weight_reps';
}

// --- Starting ---------------------------------------------------------------------------------

export interface StartWorkoutInput {
  id: string;
  householdId: string;
  memberId: string;
  sportKey: string;
  name: string | null;
  /** The device's calendar day at the start (Entscheidung 22). */
  date: ISODate;
  /** ISO time of the start. */
  now: string;
  /** Spec 0136, REQ-007: the calendar entry it starts at; none by default. */
  link?: WorkoutLinkFields;
}

/** AC-001: running, with its start and no duration yet. */
export function startWorkout(input: StartWorkoutInput): Workout {
  return {
    id: input.id,
    householdId: input.householdId,
    memberId: input.memberId,
    sportKey: input.sportKey,
    name: input.name,
    date: input.date,
    status: 'running',
    startedAt: input.now,
    durationS: null,
    note: null,
    capture: null,
    exercises: [],
    editedAt: input.now,
    ...(input.link ?? NO_LINK),
    track: null,
    routes: [],
  };
}

/** AC-043: the person's newest running training (two can arrive from two devices). */
export function runningWorkoutOf<T extends Workout>(
  workouts: readonly T[],
  memberId: string | undefined,
): T | undefined {
  let newest: T | undefined;
  for (const workout of workouts) {
    if (workout.status !== 'running' || workout.memberId !== memberId) continue;
    if (!newest || (workout.startedAt ?? '') > (newest.startedAt ?? '')) newest = workout;
  }
  return newest;
}

/** AC-006: whole seconds since the start; 0 for a finished training. */
export function elapsedS(workout: Workout, now: number): number {
  if (workout.status !== 'running' || !workout.startedAt) return 0;
  return Math.max(0, Math.floor((now - Date.parse(workout.startedAt)) / 1000));
}

// --- Exercises and sets -----------------------------------------------------------------------

export interface ExerciseChoice {
  exerciseId?: string | null;
  name: string;
  logType: string;
}

function mapExercise(
  workout: Workout,
  exerciseId: string,
  change: (exercise: WorkoutExercise) => WorkoutExercise,
): Workout {
  const index = workout.exercises.findIndex((exercise) => exercise.id === exerciseId);
  const current = workout.exercises[index];
  if (!current) return workout;
  const next = change(current);
  if (next === current) return workout;
  const exercises = [...workout.exercises];
  exercises[index] = next;
  return { ...workout, exercises };
}

function mapSet(
  workout: Workout,
  exerciseId: string,
  setId: string,
  change: (set: WorkoutSet) => WorkoutSet | undefined,
): Workout {
  return mapExercise(workout, exerciseId, (exercise) => {
    const index = exercise.sets.findIndex((set) => set.id === setId);
    const current = exercise.sets[index];
    if (!current) return exercise;
    const next = change(current);
    const sets = [...exercise.sets];
    if (next) sets[index] = next;
    else sets.splice(index, 1);
    return { ...exercise, sets };
  });
}

/** The Sportarten of the Startkatalog with the Erfassungsform „Übungen“ (sport_types seed). */
const EXERCISE_SPORT_KEYS: ReadonlySet<string> = new Set([
  'strength',
  'cardio',
  'functional',
  'mat',
  'mobility',
]);

/**
 * AC-009: exercises and sets only for Sportarten with the Erfassungsform „Übungen“ (Entscheidung
 * 21); the Startkatalog decides before the household's Sportarten are loaded, and a training that
 * already has exercises keeps them visible.
 */
export function usesExercises(workout: Workout, sportTypes: readonly SportType[]): boolean {
  if (workout.exercises.length > 0) return true;
  return sportUsesExercises(workout.sportKey, sportTypes);
}

/** A Sportart with the Erfassungsform „Übungen“ (spec 0142, AC-021: Vorlagen only there). */
export function sportUsesExercises(sportKey: string, sportTypes: readonly SportType[]): boolean {
  const own = sportTypes.find((sport) => sport.key === sportKey);
  return own ? own.logForm === 'exercises' : EXERCISE_SPORT_KEYS.has(sportKey);
}

/** „Übung hinzufügen“ before typing: my exercises, newest training first, each once. */
export function recentExerciseChoices(
  workouts: readonly Workout[],
  memberId: string | null,
  limit = 8,
): ExerciseChoice[] {
  if (memberId === null) return [];
  const mine = workouts
    .filter((workout) => workout.memberId === memberId)
    .sort((a, b) => (isEarlier(a, b) ? 1 : -1));
  const choices: ExerciseChoice[] = [];
  const seen: WorkoutExercise[] = [];
  for (const workout of mine) {
    for (const exercise of workout.exercises) {
      if (seen.some((other) => sameExercise(other, exercise))) continue;
      seen.push(exercise);
      choices.push({
        exerciseId: exercise.exerciseId ?? null,
        name: exercise.name,
        logType: exerciseLogType(exercise),
      });
      if (choices.length >= limit) return choices;
    }
  }
  return choices;
}

/** AC-011: at the end, with name, reference and Erfassungsart; at most 50 (REQ-003). */
export function addExercise(workout: Workout, choice: ExerciseChoice, id: string): Workout {
  if (workout.exercises.length >= WORKOUT_EXERCISES_MAX) return workout;
  const exercise: WorkoutExercise = {
    id,
    exerciseId: choice.exerciseId ?? null,
    name: choice.name,
    logType: choice.logType,
    sets: [],
  };
  return { ...workout, exercises: [...workout.exercises, exercise] };
}

export interface RemovedExercise {
  exercise: WorkoutExercise;
  index: number;
}

/** AC-014: without the exercise, and what „Rückgängig“ needs. */
export function removeExercise(
  workout: Workout,
  exerciseId: string,
): { workout: Workout; removed?: RemovedExercise } {
  const index = workout.exercises.findIndex((exercise) => exercise.id === exerciseId);
  const exercise = workout.exercises[index];
  if (!exercise) return { workout };
  return {
    workout: { ...workout, exercises: workout.exercises.filter((item) => item.id !== exerciseId) },
    removed: { exercise, index },
  };
}

/** „Rückgängig“: back in its place, unless it is there already. */
export function restoreExercise(workout: Workout, removed: RemovedExercise): Workout {
  if (workout.exercises.some((exercise) => exercise.id === removed.exercise.id)) return workout;
  const exercises = [...workout.exercises];
  exercises.splice(Math.min(removed.index, exercises.length), 0, removed.exercise);
  return { ...workout, exercises: exercises.slice(0, WORKOUT_EXERCISES_MAX) };
}

/**
 * AC-015, AC-019: the values `+` gives a new set: those of the last set, else of the last set of
 * „Letztes Mal“; undefined when there is neither (then the editor opens).
 */
export function nextSetValues(
  exercise: WorkoutExercise,
  lastTime: LastTime | undefined,
): SetValues | undefined {
  const last = exercise.sets[exercise.sets.length - 1] ?? lastTime?.sets[lastTime.sets.length - 1];
  return last ? setValuesOf(last) : undefined;
}

/** A new open set at the end; at most 50 (REQ-004). */
export function addSet(
  workout: Workout,
  exerciseId: string,
  setId: string,
  values: SetValues,
): Workout {
  return mapExercise(workout, exerciseId, (exercise) =>
    exercise.sets.length >= WORKOUT_SETS_MAX
      ? exercise
      : {
          ...exercise,
          sets: [...exercise.sets, { id: setId, ...setValuesOf({ id: setId, ...values }) }],
        },
  );
}

/** AC-016: ticks an open set off at `now`, takes a ticked one back. */
export function toggleSet(
  workout: Workout,
  exerciseId: string,
  setId: string,
  now: string,
): Workout {
  return mapSet(workout, exerciseId, setId, (set) => {
    if (set.doneAt === undefined) return { ...set, doneAt: now };
    const { doneAt: _taken, ...open } = set;
    return open;
  });
}

/** AC-017: new values; keeps id, tick and fields of newer versions. */
export function updateSet(
  workout: Workout,
  exerciseId: string,
  setId: string,
  values: SetValues,
): Workout {
  return mapSet(workout, exerciseId, setId, (set) => {
    const kept: WorkoutSet = { ...set };
    for (const key of VALUE_KEYS) delete kept[key];
    return { ...kept, ...setValuesOf({ id: set.id, ...values }) };
  });
}

/** AC-018. */
export function removeSet(workout: Workout, exerciseId: string, setId: string): Workout {
  return mapSet(workout, exerciseId, setId, () => undefined);
}

/** AC-032: the rest this exercise keeps in this training. */
export function setExerciseRest(workout: Workout, exerciseId: string, restS: number): Workout {
  return mapExercise(workout, exerciseId, (exercise) =>
    exercise.restS === restS ? exercise : { ...exercise, restS },
  );
}

/** REQ-009: as typed; only blank is none. */
export function setCapture(workout: Workout, text: string): Workout {
  return { ...workout, capture: text.trim() === '' ? null : text };
}

/** AC-038: finished with its duration and note. */
export function finishWorkout(
  workout: Workout,
  /** Spec 0139: `track` sets the Strecke of „Fertig“; absent leaves the training's. */
  values: { durationS: number; note: string | null; track?: Workout['track'] },
): Workout {
  return {
    ...workout,
    status: 'done',
    durationS: values.durationS,
    note: values.note,
    // A Strecke this version cannot read (absent) is not cleared by an empty form (AC-004).
    ...(values.track !== undefined && !(values.track === null && workout.track === undefined)
      ? { track: values.track }
      : {}),
  };
}

/** AC-037: the minutes „Fertig“ proposes, from 1 to 1440. */
export function finishMinutes(workout: Workout, now: number): number {
  return Math.min(1440, Math.max(1, Math.round(elapsedS(workout, now) / 60)));
}

// --- Labels -----------------------------------------------------------------------------------

/** A tile of a set: the big value and the small line under it. */
export function setLabel(set: WorkoutSet, logType: string): { value: string; unit: string } {
  const type = exerciseLogType({ logType });
  const reps = set.reps;
  const weight = set.weightKg;
  switch (type) {
    case 'time':
      if (set.durationS !== undefined)
        return { value: formatDuration(set.durationS), unit: 'Zeit' };
      break;
    case 'distance_time':
      if (set.distanceM !== undefined) {
        return {
          value: formatMeters(set.distanceM),
          unit: set.durationS !== undefined ? formatDuration(set.durationS) : 'Strecke',
        };
      }
      if (set.durationS !== undefined)
        return { value: formatDuration(set.durationS), unit: 'Zeit' };
      break;
    case 'attempts':
      if (set.attempts !== undefined) return { value: String(set.attempts), unit: 'Versuche' };
      break;
    default:
      if (reps !== undefined && weight !== undefined) {
        return { value: `${reps} × ${formatKg(weight)}`, unit: 'kg' };
      }
      if (reps !== undefined) return { value: String(reps), unit: 'Wdh.' };
      if (weight !== undefined) return { value: formatKg(weight), unit: 'kg' };
  }
  return { value: '–', unit: 'leer' };
}

const same = <T>(values: T[]) => values.every((value) => value === values[0]);

function weightPart(sets: readonly WorkoutSet[]): string | undefined {
  const weights = sets.map((set) => set.weightKg).filter((value) => value !== undefined);
  if (weights.length === 0) return undefined;
  return same(weights) ? `${formatKg(weights[0]!)} kg` : `bis ${formatKg(Math.max(...weights))} kg`;
}

/** AC-025, AC-027: „3 × 8 · 72,5 kg“, „8·8·6 · bis 77,5 kg“, „2 × 1:00“. */
export function setsSummary(sets: readonly WorkoutSet[], logType: string): string {
  if (sets.length === 0) return '';
  const type = exerciseLogType({ logType });
  const show = (value: number | undefined, format: (value: number) => string = String) =>
    value === undefined ? '–' : format(value);
  const counted = (values: string[], unit = '') => {
    const suffix = unit ? ` ${unit}` : '';
    if (values.length > 1 && same(values)) return `${values.length} × ${values[0]}${suffix}`;
    return `${values.join('·')}${suffix}`;
  };
  switch (type) {
    case 'time':
      return counted(sets.map((set) => show(set.durationS, formatDuration)));
    case 'distance_time':
      return sets
        .map((set) =>
          [
            set.distanceM !== undefined ? formatMeters(set.distanceM) : undefined,
            set.durationS !== undefined ? formatDuration(set.durationS) : undefined,
          ]
            .filter(Boolean)
            .join(' · '),
        )
        .join(' / ');
    case 'attempts':
      return `${sets.map((set) => show(set.attempts)).join('·')} Versuche`;
    case 'reps': {
      const weight = weightPart(sets);
      const reps = sets.map((set) => show(set.reps));
      return weight ? `${counted(reps)} · ${weight}` : counted(reps, 'Wdh.');
    }
    default: {
      const reps = sets.map((set) => show(set.reps));
      const weight = weightPart(sets);
      if (sets.length === 1) return weight ? `${reps[0]} × ${weight}` : `${reps[0]} Wdh.`;
      return weight ? `${counted(reps)} · ${weight}` : counted(reps, 'Wdh.');
    }
  }
}

// --- „Letztes Mal“, Bestwert, rest --------------------------------------------------------------

/** Entscheidung 8: the same catalogue entry, else the same name. */
export function sameExercise(a: WorkoutExercise, b: WorkoutExercise): boolean {
  if (a.exerciseId && b.exerciseId) return a.exerciseId === b.exerciseId;
  return normalizeText(a.name) === normalizeText(b.name);
}

const doneSets = (exercise: WorkoutExercise) => exercise.sets.filter((set) => set.doneAt);

/** When a training took place, for „earlier“: its day, then its start or last change. */
const momentOf = (workout: Workout): [string, string] => [
  workout.date,
  workout.startedAt ?? workout.editedAt,
];

/** `a` took place before `b` (its day, then its start or last change). */
export function isEarlier(a: Workout, b: Workout): boolean {
  const [dayA, timeA] = momentOf(a);
  const [dayB, timeB] = momentOf(b);
  return dayA < dayB || (dayA === dayB && Date.parse(timeA) < Date.parse(timeB));
}

/** The same person's earlier trainings with ticked sets of the exercise, newest first. */
function earlierOccurrences(
  workouts: readonly Workout[],
  current: Workout,
  exercise: WorkoutExercise,
): LastTime[] {
  const found: LastTime[] = [];
  for (const workout of workouts) {
    if (workout.id === current.id || workout.memberId !== current.memberId) continue;
    if (workout.memberId === null || !isEarlier(workout, current)) continue;
    for (const candidate of workout.exercises) {
      const sets = doneSets(candidate);
      if (sets.length > 0 && sameExercise(candidate, exercise)) {
        found.push({ workout, exercise: candidate, sets });
        break;
      }
    }
  }
  return found.sort((a, b) => (isEarlier(a.workout, b.workout) ? 1 : -1));
}

export interface LastTime {
  workout: Workout;
  exercise: WorkoutExercise;
  /** Its ticked sets. */
  sets: WorkoutSet[];
}

/** REQ-006: the newest earlier training of the same person with ticked sets of the exercise. */
export function lastTimeOf(
  workouts: readonly Workout[],
  current: Workout,
  exercise: WorkoutExercise,
): LastTime | undefined {
  return earlierOccurrences(workouts, current, exercise)[0];
}

/** AC-025: „Letztes Mal (Mo 7.12.): 3 × 8 · 72,5 kg“. */
export function lastTimeLabel(lastTime: LastTime, today: ISODate): string {
  const day = choreDayLabel(lastTime.workout.date, today);
  return `Letztes Mal (${day}): ${setsSummary(lastTime.sets, exerciseLogType(lastTime.exercise))}`;
}

/** What makes a set better (REQ-007); undefined when the Erfassungsart has no Bestwert. */
function rank(set: WorkoutSet, logType: ExerciseLogType): number[] | undefined {
  switch (logType) {
    case 'weight_reps':
      return set.weightKg !== undefined && set.reps !== undefined && set.reps > 0
        ? [set.weightKg, set.reps]
        : undefined;
    case 'reps':
      return set.reps !== undefined ? [set.reps] : undefined;
    case 'time':
      return set.durationS !== undefined ? [set.durationS] : undefined;
    case 'distance_time':
      return set.distanceM !== undefined ? [set.distanceM] : undefined;
    default:
      return undefined;
  }
}

function better(a: number[], b: number[]): boolean {
  for (let index = 0; index < a.length; index += 1) {
    if (a[index]! !== b[index]!) return a[index]! > b[index]!;
  }
  return false;
}

/** AC-028 to AC-030: the set with the frame, if this training beats the person's best so far. */
export function bestSetId(
  workouts: readonly Workout[],
  current: Workout,
  exercise: WorkoutExercise,
): string | undefined {
  const logType = exerciseLogType(exercise);
  let best: { id: string; rank: number[] } | undefined;
  for (const set of doneSets(exercise)) {
    const value = rank(set, logType);
    if (value && (!best || better(value, best.rank))) best = { id: set.id, rank: value };
  }
  if (!best) return undefined;
  let previous: number[] | undefined;
  for (const occurrence of earlierOccurrences(workouts, current, exercise)) {
    for (const set of occurrence.sets) {
      const value = rank(set, logType);
      if (value && (!previous || better(value, previous))) previous = value;
    }
  }
  return previous && better(best.rank, previous) ? best.id : undefined;
}

/** AC-031, AC-033: this exercise's rest, else last time's, else 90 s. */
export function restFor(
  workouts: readonly Workout[],
  current: Workout,
  exercise: WorkoutExercise,
): number {
  return (
    exercise.restS ?? lastTimeOf(workouts, current, exercise)?.exercise.restS ?? DEFAULT_REST_S
  );
}

// --- Fertig and the forgotten training ----------------------------------------------------------

/** AC-037: ticked sets of all, and the volume (repetitions × kg of the ticked ones). */
export function workoutTotals(workout: Workout): {
  doneSets: number;
  totalSets: number;
  volumeKg: number;
} {
  let done = 0;
  let total = 0;
  let volume = 0;
  for (const exercise of workout.exercises) {
    for (const set of exercise.sets) {
      total += 1;
      if (!set.doneAt) continue;
      done += 1;
      if (set.reps !== undefined && set.weightKg !== undefined) volume += set.reps * set.weightKg;
    }
  }
  return { doneSets: done, totalSets: total, volumeKg: volume };
}

/** „850 kg“, from 1 000 kg in t with one decimal: „1,7 t“. */
export function formatVolume(kg: number): string {
  return kg < 1000 ? `${formatKg(Math.round(kg))} kg` : `${formatKg(Math.round(kg / 100) / 10)} t`;
}

/** The time of the last ticked set. */
function lastDoneAt(workout: Workout): string | undefined {
  let last: string | undefined;
  for (const exercise of workout.exercises) {
    for (const set of exercise.sets) {
      if (set.doneAt && (!last || Date.parse(set.doneAt) > Date.parse(last))) last = set.doneAt;
    }
  }
  return last;
}

export interface ForgottenSuggestion {
  /** Whole hours since the start. */
  hours: number;
  /** The last ticked set, if any. */
  endAt?: string;
  /** From the start to that set, 60 s to a day. */
  durationS?: number;
}

/** AC-041, AC-042: a running training older than 6 h. */
export function forgottenSuggestion(
  workout: Workout,
  now: number,
): ForgottenSuggestion | undefined {
  if (workout.status !== 'running' || !workout.startedAt) return undefined;
  const start = Date.parse(workout.startedAt);
  if (now - start <= FORGOTTEN_AFTER_MS) return undefined;
  const hours = Math.floor((now - start) / 3600_000);
  const endAt = lastDoneAt(workout);
  if (!endAt) return { hours };
  const durationS = Math.min(
    WORKOUT_DURATION_MAX_S,
    Math.max(WORKOUT_DURATION_MIN_S, Math.round((Date.parse(endAt) - start) / 1000)),
  );
  return { hours, endAt, durationS };
}

/** „Läuft seit 7 h – fertig mit dem letzten Satz um 18:52?“; `endTime` is the local clock. */
export function forgottenText(suggestion: ForgottenSuggestion, endTime?: string): string {
  const since = `Läuft seit ${suggestion.hours} h`;
  return endTime ? `${since} – fertig mit dem letzten Satz um ${endTime}?` : `${since} – fertig?`;
}
