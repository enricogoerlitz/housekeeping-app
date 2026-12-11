// The Trainingsbuch as pure logic (spec 0132, spec 0148): every change returns the whole new
// document, which the app saves through the offline queue (ADR-0024). Also what the page shows
// about it: the columns of the set table, „Letztes Mal“, Bestwert and the totals. Nothing runs:
// the status follows the content (`settleStatus`).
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
  SET_UNSURE_FIELDS,
  type SetUnsureField,
  type Workout,
  type WorkoutExercise,
  type WorkoutSet,
} from '../workouts';
import {
  COUNT_MAX,
  formatKg,
  formatDuration,
  formatMeters,
  SET_DURATION_MAX_S,
  WEIGHT_MAX_KG,
} from './units';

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

// --- The plan of a set (spec 0154, REQ-017, Entscheidung 11) ---------------------------------------

/** Where a done set keeps each value of the plan it had while open. */
const PLAN_KEYS = {
  reps: 'planReps',
  weightKg: 'planWeightKg',
  durationS: 'planDurationS',
  distanceM: 'planDistanceM',
  attempts: 'planAttempts',
} as const;

const hasValues = (values: SetValues) => Object.keys(values).length > 0;

function storedPlan(set: WorkoutSet): SetValues {
  const plan: SetValues = {};
  for (const key of VALUE_KEYS) {
    const value = set[PLAN_KEYS[key]];
    if (value !== undefined) plan[key] = value;
  }
  return plan;
}

function withoutPlan(set: WorkoutSet): WorkoutSet {
  const rest: WorkoutSet = { ...set };
  for (const key of VALUE_KEYS) delete rest[PLAN_KEYS[key]];
  return rest;
}

/**
 * AC-024: the plan of a set: of an open one its own values, of a done one the values it had while
 * open; undefined when there is none.
 */
export function setPlan(set: WorkoutSet): SetValues | undefined {
  const plan = set.doneAt === undefined ? setValuesOf(set) : storedPlan(set);
  return hasValues(plan) ? plan : undefined;
}

/** `result` done at `now`, with the values `open` had as its plan (only when it had any). */
export function markSetDone(open: WorkoutSet, result: WorkoutSet, now: string): WorkoutSet {
  const done: WorkoutSet = { ...withoutPlan(result), doneAt: now };
  const plan = setValuesOf(open);
  for (const key of VALUE_KEYS) {
    const value = plan[key];
    if (value !== undefined) done[PLAN_KEYS[key]] = value;
  }
  return done;
}

/** AC-030: a done set emptied is open again with the values of its plan. */
function reopened(set: WorkoutSet): WorkoutSet {
  const { doneAt: _done, ...open } = withoutPlan(set);
  for (const key of VALUE_KEYS) delete open[key];
  return { ...open, ...storedPlan(set) };
}

/** The set, when the exercise and the set exist. */
function findSet(workout: Workout, exerciseId: string, setId: string) {
  const exercise = workout.exercises.find((item) => item.id === exerciseId);
  const set = exercise?.sets.find((item) => item.id === setId);
  return exercise && set ? { exercise, set } : undefined;
}

/**
 * AC-026, AC-027: an open set done at `now` with `values` (a tap on „Zuletzt“), or with its plan
 * when undefined (a tap on the plan, „wie geplant“); a done set or nothing to take stays as it is.
 */
export function completeSet(
  workout: Workout,
  exerciseId: string,
  setId: string,
  values: SetValues | undefined,
  now: string,
): Workout {
  const found = findSet(workout, exerciseId, setId);
  if (!found || found.set.doneAt !== undefined) return workout;
  const taken = values ?? setValuesOf(found.set);
  if (!hasValues(taken)) return workout;
  return mapSet(workout, exerciseId, setId, (set) => {
    const result: WorkoutSet = { ...set };
    for (const key of VALUE_KEYS) delete result[key];
    return markSetDone(set, { ...result, ...setValuesOf({ id: set.id, ...taken }) }, now);
  });
}

/** AC-028: „Alle wie geplant“: every open set with a plan done with it; the others stay open. */
export function allAsPlanned(workout: Workout, exerciseId: string, now: string): Workout {
  return mapExercise(workout, exerciseId, (exercise) => {
    const planned = (set: WorkoutSet) => set.doneAt === undefined && setPlan(set) !== undefined;
    if (!exercise.sets.some(planned)) return exercise;
    return {
      ...exercise,
      sets: exercise.sets.map((set) => (planned(set) ? markSetDone(set, set, now) : set)),
    };
  });
}

/**
 * Spec 0154, Entscheidung 5: the values of a set to take over as a Vorgabe, without the ones the
 * Mitschrift read unsure and nobody confirmed.
 */
export function sureValuesOf(set: WorkoutSet): SetValues {
  const values = setValuesOf(set);
  for (const field of unsureFields(set)) delete values[field];
  return values;
}

/** The Erfassungsart of an exercise in a training; one of a newer version shows as the first. */
export function exerciseLogType(exercise: Pick<WorkoutExercise, 'logType'>): ExerciseLogType {
  return exercise.logType && isExerciseLogType(exercise.logType) ? exercise.logType : 'weight_reps';
}

// --- A new training (spec 0148) ----------------------------------------------------------------

export interface NewWorkoutInput {
  id: string;
  householdId: string;
  memberId: string;
  sportKey: string;
  name: string | null;
  /** Its day: the device's calendar day, or the day it is planned for. */
  date: ISODate;
  /** ISO time of the change. */
  now: string;
  /** Spec 0136, REQ-007: the calendar entry it belongs to; none by default. */
  link?: WorkoutLinkFields;
}

/** Spec 0148, REQ-011: planned until something is done, no exercises yet. */
export function newWorkout(input: NewWorkoutInput): Workout {
  return {
    id: input.id,
    householdId: input.householdId,
    memberId: input.memberId,
    sportKey: input.sportKey,
    name: input.name,
    date: input.date,
    status: 'planned',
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

/**
 * Spec 0148 (in place of the running training): the person's training of that day, the one changed
 * last when there are several; „Training starten“ and „Gemeinsam trainieren“ build on it.
 */
export function workoutOfDay<T extends Workout>(
  workouts: readonly T[],
  memberId: string | undefined,
  date: ISODate,
): T | undefined {
  let newest: T | undefined;
  for (const workout of workouts) {
    if (workout.memberId !== memberId || workout.date !== date) continue;
    if (!newest || Date.parse(workout.editedAt) > Date.parse(newest.editedAt)) newest = workout;
  }
  return newest;
}

/**
 * Spec 0148, Entscheidung 1: done as soon as a set is ticked or a Route has an attempt; without
 * exercises also when a duration or a distance is entered.
 */
export function isWorkoutDone(workout: Workout): boolean {
  if (workout.exercises.some((exercise) => exercise.sets.some((set) => set.doneAt))) return true;
  if ((workout.routes ?? []).some((route) => route.attempts > 0)) return true;
  if (workout.exercises.length > 0) return false;
  return workout.durationS !== null || (workout.track?.distanceM ?? 0) > 0;
}

/** Spec 0148, REQ-001: the status as the content says; the same object when it fits. */
export function settleStatus(workout: Workout): Workout {
  const status = isWorkoutDone(workout) ? 'done' : 'planned';
  return workout.status === status ? workout : { ...workout, status };
}

/** AC-011: „Dauer“ in whole minutes, 1 to 1440; null removes it; anything else changes nothing. */
export function setDuration(workout: Workout, minutes: number | null): Workout {
  if (minutes === null)
    return workout.durationS === null ? workout : { ...workout, durationS: null };
  if (!Number.isInteger(minutes) || minutes * 60 < WORKOUT_DURATION_MIN_S) return workout;
  if (minutes * 60 > WORKOUT_DURATION_MAX_S) return workout;
  return workout.durationS === minutes * 60 ? workout : { ...workout, durationS: minutes * 60 };
}

/** The Notiz as typed; blank is none (spec 0148, REQ-002). */
const noteOf = (text: string | null): string | undefined =>
  text === null || text.trim() === '' ? undefined : text.trim();

/** A training's Notiz; blank is none. */
export function setWorkoutNote(workout: Workout, text: string | null): Workout {
  const note = noteOf(text) ?? null;
  return workout.note === note ? workout : { ...workout, note };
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

/**
 * Spec 0154, AC-003, AC-004 (R-05): „Übung hinzufügen“ with as many open sets as the person's last
 * time, with its sure values (and its „Zusatzgewicht“); never done: one empty open set.
 */
export function addExerciseFromLastTime(
  workout: Workout,
  choice: ExerciseChoice,
  workouts: readonly Workout[],
  newId: () => string,
): Workout {
  const added = addExercise(workout, choice, newId());
  if (added === workout) return workout;
  const probe = added.exercises[added.exercises.length - 1]!;
  const lastTime = lastTimeOf(workouts, workout, probe);
  const sets: WorkoutSet[] = lastTime
    ? lastTime.sets.slice(0, WORKOUT_SETS_MAX).map((set) => ({ id: newId(), ...sureValuesOf(set) }))
    : [{ id: newId() }];
  const exercise: WorkoutExercise = {
    ...probe,
    ...(lastTime?.exercise.addedWeight ? { addedWeight: true as const } : {}),
    sets,
  };
  return { ...added, exercises: [...added.exercises.slice(0, -1), exercise] };
}

/**
 * Spec 0148, AC-029: „Übung hinzufügen“ in a training of several people: each choice the training
 * does not have yet (the same catalogue entry, else the same name). A planned copy may have it
 * already, when my change of the plan it follows reached it first (spec 0143, `followPlan`).
 */
export function addExercisesOnce(
  workout: Workout,
  choices: readonly ExerciseChoice[],
  newId: () => string,
): Workout {
  return choices.reduce((current, choice) => {
    const probe: WorkoutExercise = {
      id: '',
      exerciseId: choice.exerciseId ?? null,
      name: choice.name,
      sets: [],
    };
    return current.exercises.some((exercise) => sameExercise(exercise, probe))
      ? current
      : addExercise(current, choice, newId());
  }, workout);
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

/**
 * AC-016: ticks an open set off at `now`, takes a ticked one back. Spec 0154, REQ-017: done, its
 * values are its plan; taken back, it is open with its plan again.
 */
export function toggleSet(
  workout: Workout,
  exerciseId: string,
  setId: string,
  now: string,
): Workout {
  return mapSet(workout, exerciseId, setId, (set) =>
    set.doneAt === undefined ? markSetDone(set, set, now) : reopened(set),
  );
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

// --- The set table (spec 0148) ------------------------------------------------------------------

/**
 * AC-012: „+ Satz“: the values of the set before (no tick, no Notiz), else of the same set of
 * „Letztes Mal“, else empty; at most 50.
 */
export function addNextSet(
  workout: Workout,
  exerciseId: string,
  setId: string,
  lastTime: LastTime | undefined,
): Workout {
  const exercise = workout.exercises.find((item) => item.id === exerciseId);
  if (!exercise) return workout;
  const previous = exercise.sets[exercise.sets.length - 1];
  const before = previous
    ? setValuesOf(previous)
    : sureOrNothing(lastTimeSet(lastTime, exercise.sets.length));
  return addSet(workout, exerciseId, setId, before);
}

const sureOrNothing = (set: WorkoutSet | undefined): SetValues => (set ? sureValuesOf(set) : {});

/** AC-015: the set at `index` of „Letztes Mal“. */
export function lastTimeSet(lastTime: LastTime | undefined, index: number): WorkoutSet | undefined {
  return lastTime?.sets[index];
}

/** AC-013: one value of a set typed in the table; undefined empties the field. */
export function setSetField(
  workout: Workout,
  exerciseId: string,
  setId: string,
  key: keyof SetValues,
  value: number | undefined,
): Workout {
  const exercise = workout.exercises.find((item) => item.id === exerciseId);
  const current = exercise?.sets.find((item) => item.id === setId);
  if (!current || current[key] === value) return workout;
  return mapSet(workout, exerciseId, setId, (set) => {
    const next = withoutUnsure({ ...set }, key);
    if (value === undefined) delete next[key];
    else next[key] = value;
    return next;
  });
}

/** Spec 0149, REQ-005: the values of a set marked as read unsure. */
export function unsureFields(set: Pick<WorkoutSet, 'unsure'>): SetUnsureField[] {
  const marked = new Set(set.unsure?.split(' ') ?? []);
  return SET_UNSURE_FIELDS.filter((field) => marked.has(field));
}

/** The set without the mark on `key`; the same object when it has none there. */
function withoutUnsure(set: WorkoutSet, key: string): WorkoutSet {
  const fields = unsureFields(set);
  if (!fields.some((field) => field === key)) return set;
  const rest = fields.filter((field) => field !== key);
  const { unsure: _mark, ...unmarked } = set;
  return rest.length > 0 ? { ...unmarked, unsure: rest.join(' ') } : unmarked;
}

/** Spec 0149, AC-013: leaving a marked field unchanged confirms its value. */
export function confirmSetValue(
  workout: Workout,
  exerciseId: string,
  setId: string,
  key: keyof SetValues,
): Workout {
  const set = workout.exercises
    .find((exercise) => exercise.id === exerciseId)
    ?.sets.find((item) => item.id === setId);
  if (!set || !unsureFields(set).some((field) => field === key)) return workout;
  return mapSet(workout, exerciseId, setId, (current) => withoutUnsure(current, key));
}

/**
 * Spec 0148, REQ-013 („Eintippen = gemacht“): the one rule whether entering a value ticks a set:
 * in a training up to today yes; one dated after today is a plan, nothing ticks there.
 */
export function ticksOnEntry(workout: Pick<Workout, 'date'>, today: ISODate): boolean {
  return workout.date <= today;
}

/**
 * AC-031 to AC-033: a value typed in the table (or entered by the Mitschrift): the value, and an
 * open set done at `now`, unless the training is a plan (`ticksOnEntry`). Spec 0154, REQ-017: also
 * when the value equals the plan (the field shows the plan only as a placeholder); the values it
 * had open become its plan; a done set emptied is open again with its plan (AC-025, AC-030).
 */
export function enterSetValue(
  workout: Workout,
  exerciseId: string,
  setId: string,
  key: keyof SetValues,
  value: number | undefined,
  at: { now: string; today: ISODate },
): Workout {
  const changed = setSetField(workout, exerciseId, setId, key, value);
  const found = findSet(workout, exerciseId, setId);
  if (!found || !ticksOnEntry(workout, at.today)) return changed;
  const { exercise, set: before } = found;
  if (value === undefined) {
    const after = findSet(changed, exerciseId, setId)?.set;
    if (!after || after.doneAt === undefined || hasValues(setValuesOf(after))) return changed;
    return mapSet(changed, exerciseId, setId, reopened);
  }
  // Spec 0154, AC-005 (Entscheidung 1, 12): the time of a set „Zeit“ is the plan for ▶.
  if (exerciseLogType(exercise) === 'time' || before.doneAt !== undefined) return changed;
  return mapSet(changed, exerciseId, setId, (set) => markSetDone(before, set, at.now));
}

export interface RemovedSet {
  exerciseId: string;
  set: WorkoutSet;
  index: number;
}

/** AC-017: without the set, and what „Rückgängig“ needs. */
export function removeSetWithUndo(
  workout: Workout,
  exerciseId: string,
  setId: string,
): { workout: Workout; removed?: RemovedSet } {
  const exercise = workout.exercises.find((item) => item.id === exerciseId);
  const index = exercise?.sets.findIndex((item) => item.id === setId) ?? -1;
  const set = exercise?.sets[index];
  if (!set) return { workout };
  return { workout: removeSet(workout, exerciseId, setId), removed: { exerciseId, set, index } };
}

/** „Rückgängig“: back in its place, unless it is there already or the exercise is gone. */
export function restoreSet(workout: Workout, removed: RemovedSet): Workout {
  return mapExercise(workout, removed.exerciseId, (exercise) => {
    if (exercise.sets.some((set) => set.id === removed.set.id)) return exercise;
    if (exercise.sets.length >= WORKOUT_SETS_MAX) return exercise;
    const sets = [...exercise.sets];
    sets.splice(Math.min(removed.index, sets.length), 0, removed.set);
    return { ...exercise, sets };
  });
}

/**
 * Spec 0154, AC-006: „Rückgängig“ of one set: back as it was, the rest of the training as it is
 * now; unchanged when the set is gone.
 */
export function putBackSet(workout: Workout, exerciseId: string, before: WorkoutSet): Workout {
  const exercise = workout.exercises.find((item) => item.id === exerciseId);
  if (!exercise?.sets.some((set) => set.id === before.id)) return workout;
  return mapSet(workout, exerciseId, before.id, () => before);
}

/** AC-005: the Notiz of a set; blank removes it. */
export function setSetNote(
  workout: Workout,
  exerciseId: string,
  setId: string,
  text: string | null,
): Workout {
  const note = noteOf(text);
  return mapSet(workout, exerciseId, setId, (set) => {
    if (set.note === note) return set;
    const { note: _old, ...rest } = set;
    return note === undefined ? rest : { ...rest, note };
  });
}

/** AC-005: the Notiz of an exercise; blank removes it. */
export function setExerciseNote(
  workout: Workout,
  exerciseId: string,
  text: string | null,
): Workout {
  const note = noteOf(text);
  return mapExercise(workout, exerciseId, (exercise) => {
    if (exercise.note === note) return exercise;
    const { note: _old, ...rest } = exercise;
    return note === undefined ? rest : { ...rest, note };
  });
}

/** AC-020: one place up (-1) or down (1); at the edge the same object. */
export function moveExercise(workout: Workout, exerciseId: string, by: -1 | 1): Workout {
  const index = workout.exercises.findIndex((exercise) => exercise.id === exerciseId);
  const target = index + by;
  if (index < 0 || target < 0 || target >= workout.exercises.length) return workout;
  const exercises = [...workout.exercises];
  const [moved] = exercises.splice(index, 1);
  exercises.splice(target, 0, moved!);
  return { ...workout, exercises };
}

/** AC-021: „Zusatzgewicht“ on or off (Entscheidung 6). */
export function toggleAddedWeight(workout: Workout, exerciseId: string): Workout {
  return mapExercise(workout, exerciseId, (exercise) => {
    const { addedWeight, ...rest } = exercise;
    return addedWeight ? rest : { ...rest, addedWeight: true };
  });
}

/** The value „+2,5 kg“ raises per Erfassungsart; undefined: no button (Entscheidung 5). */
const RAISED: Partial<Record<ExerciseLogType, { key: keyof SetValues; max: number }>> = {
  weight_reps: { key: 'weightKg', max: WEIGHT_MAX_KG },
  reps: { key: 'reps', max: COUNT_MAX },
  time: { key: 'durationS', max: SET_DURATION_MAX_S },
};

/** AC-019: „+2,5 kg“, „+1 Wdh.“, „+5 s“; undefined where nothing is raised. */
export function raiseLabel(logType: string, step: number): string | undefined {
  switch (exerciseLogType({ logType })) {
    case 'weight_reps':
      return `+${formatKg(step)} kg`;
    case 'reps':
      return `+${step} Wdh.`;
    case 'time':
      return `+${step} s`;
    default:
      return undefined;
  }
}

/** AC-019: every open set with a value raised by `step`, none beyond its limit. */
export function raiseOpenSets(workout: Workout, exerciseId: string, step: number): Workout {
  return mapExercise(workout, exerciseId, (exercise) => {
    const raised = RAISED[exerciseLogType(exercise)];
    if (!raised) return exercise;
    const { key, max } = raised;
    let changed = false;
    const sets = exercise.sets.map((set) => {
      const value = set[key];
      if (set.doneAt !== undefined || value === undefined) return set;
      const next = Math.round((value + step) * 100) / 100;
      if (next > max) return set;
      changed = true;
      return { ...set, [key]: next };
    });
    return changed ? { ...exercise, sets } : exercise;
  });
}

/** REQ-009: as typed; only blank is none. */
export function setCapture(workout: Workout, text: string): Workout {
  return { ...workout, capture: text.trim() === '' ? null : text };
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

/** When a training took place, for „earlier“: its day, then its last change. */
const momentOf = (workout: Workout): [string, string] => [workout.date, workout.editedAt];

/** `a` took place before `b` (its day, then its last change). */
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

/** Spec 0154, AC-010 (R-29.2): under the table only the day; the values stand in „Zuletzt“. */
export function lastTimeDay(lastTime: LastTime, today: ISODate): string {
  return `Zuletzt am ${choreDayLabel(lastTime.workout.date, today)}`;
}

/** Spec 0154, AC-011 (R-08): the cell „Zuletzt“ of a set; a value read unsure carries „?“. */
export function lastTimeCell(
  set: WorkoutSet | undefined,
  logType: string,
): { text: string; label: string } {
  if (!set) return { text: '–', label: 'Letztes Mal nichts' };
  const value = setLabel(set, logType).value;
  return unsureFields(set).length > 0
    ? { text: `${value} ?`, label: `Letztes Mal ${value}, unsicher` }
    : { text: value, label: `Letztes Mal ${value}` };
}

/** What makes a set better (REQ-007); undefined when the Erfassungsart has no Bestwert. */
function rank(set: WorkoutSet, logType: ExerciseLogType): number[] | undefined {
  // Spec 0154, AC-011 (R-08): a value read unsure counts once it is confirmed.
  if (unsureFields(set).length > 0) return undefined;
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

/** Spec 0148: when it started: its first ticked set; null when nothing is ticked. */
export function firstDoneAt(workout: Workout): string | null {
  let first: string | null = null;
  for (const exercise of workout.exercises) {
    for (const set of exercise.sets) {
      if (set.doneAt && (first === null || Date.parse(set.doneAt) < Date.parse(first))) {
        first = set.doneAt;
      }
    }
  }
  return first;
}

// --- Totals ------------------------------------------------------------------------------------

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
