// Planning with Soll and Ist (spec 0140): a planned training, starting it, Soll and Ist on a tile,
// „Geplant ↔ gemacht“, the rules of the Fortschreibung and the next planned training. Pure: every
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
import { WORKOUT_SETS_MAX, type Workout, type WorkoutExercise, type WorkoutSet } from '../workouts';
import { NO_LINK, type WorkoutLinkFields } from './calendar-link';
import {
  exerciseLogType,
  sameExercise,
  setLabel,
  setsSummary,
  setValuesOf,
  type LastTime,
  type SetValues,
} from './training';
import { COUNT_MAX, formatKg, SET_DURATION_MAX_S, WEIGHT_MAX_KG } from './units';

// --- Soll of a set ------------------------------------------------------------------------------

/** The Soll fields of a set and the Ist field each stands for (Entscheidung 1). */
const TARGETS = [
  ['targetReps', 'reps'],
  ['targetWeightKg', 'weightKg'],
  ['targetDurationS', 'durationS'],
  ['targetDistanceM', 'distanceM'],
] as const;

export type SetTargets = Pick<
  WorkoutSet,
  'targetReps' | 'targetWeightKg' | 'targetDurationS' | 'targetDistanceM'
>;

export function hasTarget(set: WorkoutSet): boolean {
  return TARGETS.some(([key]) => set[key] !== undefined);
}

/** The Soll as values („8 × 75“), to show and to compare. */
export function targetValuesOf(set: WorkoutSet): SetValues {
  const values: SetValues = {};
  for (const [key, value] of TARGETS) if (set[key] !== undefined) values[value] = set[key];
  return values;
}

/** Values as Soll; Versuche have no Soll. */
export function targetsFrom(values: SetValues): SetTargets {
  const targets: SetTargets = {};
  for (const [key, value] of TARGETS) if (values[value] !== undefined) targets[key] = values[value];
  return targets;
}

function withoutTargets(set: WorkoutSet): WorkoutSet {
  const kept: WorkoutSet = { ...set };
  for (const [key] of TARGETS) delete kept[key];
  return kept;
}

function mapSets(
  workout: Workout,
  exerciseId: string,
  change: (sets: WorkoutSet[]) => WorkoutSet[],
): Workout {
  return {
    ...workout,
    exercises: workout.exercises.map((exercise) =>
      exercise.id === exerciseId ? { ...exercise, sets: change(exercise.sets) } : exercise,
    ),
  };
}

// --- Planning by hand (REQ-002) -----------------------------------------------------------------

export interface PlanWorkoutInput {
  id: string;
  householdId: string;
  memberId: string;
  sportKey: string;
  name: string | null;
  date: ISODate;
  /** ISO time of the change. */
  now: string;
  link?: WorkoutLinkFields;
}

/** AC-005: planned, without start and duration, no exercises yet. */
export function planWorkout(input: PlanWorkoutInput): Workout {
  return {
    id: input.id,
    householdId: input.householdId,
    memberId: input.memberId,
    sportKey: input.sportKey,
    name: input.name,
    date: input.date,
    status: 'planned',
    startedAt: null,
    durationS: null,
    note: null,
    capture: null,
    exercises: [],
    editedAt: input.now,
    ...(input.link ?? NO_LINK),
  };
}

/** AC-006: a new Soll-Satz at the end; at most 50. */
export function addTargetSet(
  workout: Workout,
  exerciseId: string,
  setId: string,
  values: SetValues,
): Workout {
  return mapSets(workout, exerciseId, (sets) =>
    sets.length >= WORKOUT_SETS_MAX ? sets : [...sets, { id: setId, ...targetsFrom(values) }],
  );
}

/** AC-006: a new Soll; the rest of the set stays. */
export function updateTargets(
  workout: Workout,
  exerciseId: string,
  setId: string,
  values: SetValues,
): Workout {
  return mapSets(workout, exerciseId, (sets) =>
    sets.map((set) =>
      set.id === setId ? { ...withoutTargets(set), ...targetsFrom(values) } : set,
    ),
  );
}

/** `+` while planning: the last Soll, else the last set of „Letztes Mal“. */
export function nextTargetValues(
  exercise: WorkoutExercise,
  lastTime: LastTime | undefined,
): SetValues | undefined {
  const last = exercise.sets[exercise.sets.length - 1];
  if (last) return hasTarget(last) ? targetValuesOf(last) : setValuesOf(last);
  const before = lastTime?.sets[lastTime.sets.length - 1];
  return before ? setValuesOf(before) : undefined;
}

// --- Starting (REQ-003) -------------------------------------------------------------------------

/**
 * AC-009, AC-010: running from `now` on today's day; each Soll-Satz open with its Soll as value.
 * The Termin stays only when it was planned for today (Entscheidung 3).
 */
export function startPlannedWorkout(
  workout: Workout,
  at: { now: string; today: ISODate },
): Workout {
  if (workout.status !== 'planned') return workout;
  const sameDay = workout.date === at.today;
  return {
    ...workout,
    status: 'running',
    startedAt: at.now,
    durationS: null,
    date: at.today,
    ...(sameDay ? {} : NO_LINK),
    exercises: workout.exercises.map((exercise) => ({
      ...exercise,
      sets: exercise.sets.map((set) =>
        hasTarget(set) && set.doneAt === undefined ? { ...set, ...targetValuesOf(set) } : set,
      ),
    })),
  };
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

// --- Soll and Ist on a tile (REQ-004) -----------------------------------------------------------

export interface SetTileLabel {
  value: string;
  unit: string;
  /** „Soll 8 × 75“ under a ticked set that differs from its Soll. */
  target: string | undefined;
  /** What a screen reader says (AC-014). */
  spoken: string;
}

const sameValues = (a: SetValues, b: SetValues) => TARGETS.every(([, key]) => a[key] === b[key]);

/** AC-009, AC-013 to AC-015. */
export function setTileLabel(set: WorkoutSet, logType: string): SetTileLabel {
  const planned = hasTarget(set);
  const goal = planned ? setLabel({ id: set.id, ...targetValuesOf(set) }, logType) : undefined;
  const values = setValuesOf(set);
  const hasIst = TARGETS.some(([, key]) => values[key] !== undefined);
  if (goal && (set.doneAt === undefined || !hasIst)) {
    // Open: the value it will be ticked with, else the Soll.
    const shown = hasIst ? setLabel(set, logType) : goal;
    return { value: shown.value, unit: 'Soll', target: undefined, spoken: `Soll ${shown.value}` };
  }
  const label = setLabel(set, logType);
  if (goal && !sameValues(values, targetValuesOf(set))) {
    return {
      value: label.value,
      unit: label.unit,
      target: `Soll ${goal.value}`,
      spoken: `Soll ${goal.value} · Ist ${label.value}`,
    };
  }
  return {
    value: label.value,
    unit: label.unit,
    target: undefined,
    spoken: `${label.value} ${label.unit}`,
  };
}

// --- Geplant ↔ gemacht (REQ-005) ----------------------------------------------------------------

/** Entscheidung 6. */
export type ExerciseOutcome = 'reached' | 'missed' | 'skipped' | 'extra' | 'none';

function reaches(set: WorkoutSet): boolean {
  if (set.doneAt === undefined) return false;
  return TARGETS.every(([key, value]) => {
    const goal = set[key];
    if (goal === undefined) return true;
    const actual = set[value];
    return actual !== undefined && actual >= goal;
  });
}

export function exerciseOutcome(exercise: WorkoutExercise): ExerciseOutcome {
  const planned = exercise.sets.filter(hasTarget);
  const done = exercise.sets.filter((set) => set.doneAt !== undefined);
  if (planned.length === 0) return done.length > 0 ? 'extra' : 'none';
  if (planned.every(reaches)) return 'reached';
  return planned.some((set) => set.doneAt !== undefined) ? 'missed' : 'skipped';
}

export type PlanMark = 'as_planned' | 'more' | 'less' | 'skipped' | 'extra' | 'none';

const asValueSet = (set: WorkoutSet, values: SetValues): WorkoutSet => ({ id: set.id, ...values });

/** AC-016, AC-017 (Entscheidung 8). */
export function planComparison(exercise: WorkoutExercise): { mark: PlanMark; text: string } {
  const logType = exerciseLogType(exercise);
  const planned = exercise.sets.filter(hasTarget);
  const done = exercise.sets.filter((set) => set.doneAt !== undefined);
  const goal = setsSummary(
    planned.map((set) => asValueSet(set, targetValuesOf(set))),
    logType,
  );
  const made = setsSummary(done, logType);
  switch (exerciseOutcome(exercise)) {
    case 'none':
      return { mark: 'none', text: 'Kein Satz abgehakt' };
    case 'extra':
      return { mark: 'extra', text: `nicht geplant · ${made}` };
    case 'skipped':
      if (done.length > 0) return { mark: 'less', text: `Soll ${goal} → ${made}` };
      return { mark: 'skipped', text: `Soll ${goal} · ausgelassen` };
    case 'missed':
      return { mark: 'less', text: `Soll ${goal} → ${made}` };
    case 'reached': {
      const exact =
        done.length === planned.length &&
        planned.every((set) => sameValues(setValuesOf(set), targetValuesOf(set)));
      return exact
        ? { mark: 'as_planned', text: `${goal} wie geplant` }
        : { mark: 'more', text: `Soll ${goal} → ${made}` };
    }
  }
}

// --- Fortschreibung (REQ-006, REQ-007) ----------------------------------------------------------

/** −10 % after missing twice (concept, section 18, question 3). */
const DELOAD = 0.9;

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

/** Why the suggestion is what it is: „+2,5 kg“, „halten“, „−10 %“, „wie heute“. */
export type SuggestionReason = 'increase' | 'hold' | 'deload' | 'repeat';

/** „Nächstes Mal“ for one exercise (REQ-008). */
export interface NextSuggestion {
  /** The Übung of the catalogue, if any. */
  exerciseId: Id | null;
  name: string;
  logType: string;
  restS?: number;
  reason: SuggestionReason;
  step?: number;
  /** The Soll of each set. */
  sets: SetValues[];
}

const round2 = (value: number) => Math.round(value * 100) / 100;
const clamp = (value: number, max: number) => Math.min(max, Math.max(0, value));

const withWeight = (sets: readonly SetValues[]) => sets.some((set) => set.weightKg !== undefined);

/** What `+ step` changes: the weight, else repetitions, else the time. */
function shifted(
  sets: readonly SetValues[],
  logType: string,
  step: number,
  direction: 1 | -1,
): SetValues[] {
  const type = exerciseLogType({ logType });
  if (type === 'weight_reps' && withWeight(sets)) {
    return sets.map((set) =>
      set.weightKg === undefined
        ? set
        : { ...set, weightKg: clamp(round2(set.weightKg + direction * step), WEIGHT_MAX_KG) },
    );
  }
  if (type === 'weight_reps' || type === 'reps') {
    // Entscheidung 7: without weight one repetition is the step.
    const by = type === 'reps' ? step : 1;
    return sets.map((set) =>
      set.reps === undefined
        ? set
        : { ...set, reps: clamp(Math.round(set.reps + direction * by), COUNT_MAX) },
    );
  }
  if (type === 'time') {
    return sets.map((set) =>
      set.durationS === undefined
        ? set
        : {
            ...set,
            durationS: clamp(Math.round(set.durationS + direction * step), SET_DURATION_MAX_S),
          },
    );
  }
  return [...sets];
}

function deloaded(sets: readonly SetValues[], step: number): SetValues[] {
  return sets.map((set) =>
    set.weightKg === undefined
      ? set
      : {
          ...set,
          weightKg: Math.max(0, round2(Math.round((set.weightKg * DELOAD) / step) * step)),
        },
  );
}

const earlier = (a: Workout, b: Workout) =>
  a.date < b.date ||
  (a.date === b.date &&
    Date.parse(a.startedAt ?? a.editedAt) < Date.parse(b.startedAt ?? b.editedAt));

/**
 * Entscheidung 6: the outcome of the exercise the last time the person had a Soll for it and did
 * not skip it, in a finished training before this one.
 */
function previousOutcome(
  workouts: readonly Workout[],
  current: Workout,
  exercise: WorkoutExercise,
): ExerciseOutcome | undefined {
  let found: { workout: Workout; outcome: ExerciseOutcome } | undefined;
  for (const workout of workouts) {
    if (workout.id === current.id || workout.status !== 'done') continue;
    if (workout.memberId === null || workout.memberId !== current.memberId) continue;
    if (!earlier(workout, current)) continue;
    if (found && !earlier(found.workout, workout)) continue;
    for (const candidate of workout.exercises) {
      if (!sameExercise(candidate, exercise)) continue;
      const outcome = exerciseOutcome(candidate);
      if (outcome === 'reached' || outcome === 'missed') {
        found = { workout, outcome };
        break;
      }
    }
  }
  return found?.outcome;
}

/** AC-018 to AC-024: one suggestion per exercise that had a Soll or a ticked set. */
export function nextTimeSuggestions(
  workout: Workout,
  workouts: readonly Workout[],
  settingsOf: (exercise: WorkoutExercise) => ProgressionSettings,
): NextSuggestion[] {
  const suggestions: NextSuggestion[] = [];
  for (const exercise of workout.exercises) {
    const outcome = exerciseOutcome(exercise);
    if (outcome === 'none') continue;
    const logType = exerciseLogType(exercise);
    const settings = settingsOf(exercise);
    const base = {
      exerciseId: exercise.exerciseId ?? null,
      name: exercise.name,
      logType,
      ...(exercise.restS === undefined ? {} : { restS: exercise.restS }),
      ...(settings.step === undefined ? {} : { step: settings.step }),
    };
    if (outcome === 'extra') {
      const sets = exercise.sets
        .filter((set) => set.doneAt !== undefined)
        .map((set) => strip(setValuesOf(set)));
      suggestions.push({ ...base, reason: 'repeat', sets });
      continue;
    }
    const goal = exercise.sets.filter(hasTarget).map(targetValuesOf);
    const step = settings.step;
    if (settings.rule === 'hold' || step === undefined || outcome === 'skipped') {
      suggestions.push({ ...base, reason: 'hold', sets: goal });
    } else if (outcome === 'reached') {
      suggestions.push({ ...base, reason: 'increase', sets: shifted(goal, logType, step, 1) });
    } else if (
      logType === 'weight_reps' &&
      withWeight(goal) &&
      previousOutcome(workouts, workout, exercise) === 'missed'
    ) {
      suggestions.push({ ...base, reason: 'deload', sets: deloaded(goal, step) });
    } else {
      suggestions.push({ ...base, reason: 'hold', sets: goal });
    }
  }
  return suggestions;
}

/** Only the values a Soll can have (Versuche have none). */
function strip(values: SetValues): SetValues {
  const kept: SetValues = {};
  for (const [, key] of TARGETS) if (values[key] !== undefined) kept[key] = values[key];
  return kept;
}

/** „3 × 8 · 77,5 kg“. */
export function suggestionLabel(suggestion: NextSuggestion): string {
  return setsSummary(
    suggestion.sets.map((values, index) => ({ id: String(index), ...values })),
    suggestion.logType,
  );
}

/** „+2,5 kg“, „+1 Wdh.“, „+5 s“, „halten“, „−10 %“, „wie heute“. */
export function reasonLabel(suggestion: NextSuggestion): string {
  switch (suggestion.reason) {
    case 'hold':
      return 'halten';
    case 'deload':
      return '−10 %';
    case 'repeat':
      return 'wie heute';
    case 'increase': {
      const type = exerciseLogType(suggestion);
      const step = suggestion.step ?? 0;
      if (type === 'weight_reps' && withWeight(suggestion.sets)) return `+${formatKg(step)} kg`;
      if (type === 'time') return `+${step} s`;
      return `+${type === 'reps' ? step : 1} Wdh.`;
    }
  }
}

/** AC-026, AC-027: `−` and `+` exist where there is a step. */
export function canAdjust(suggestion: NextSuggestion): boolean {
  return suggestion.step !== undefined && suggestion.sets.length > 0;
}

/** AC-026, AC-027: the Soll of this one next time by one step; never below 0. */
export function adjustSuggestion(suggestion: NextSuggestion, direction: 1 | -1): NextSuggestion {
  if (suggestion.step === undefined) return suggestion;
  return {
    ...suggestion,
    sets: shifted(suggestion.sets, suggestion.logType, suggestion.step, direction),
  };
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

/** AC-028: the second training: planned, same person, sport and name, the suggestions as Soll. */
export function planNextWorkout(input: {
  from: Workout;
  suggestions: readonly NextSuggestion[];
  id: string;
  date: ISODate;
  link: WorkoutLinkFields;
  now: string;
  newId: () => string;
}): Workout {
  const { from } = input;
  return {
    ...planWorkout({
      id: input.id,
      householdId: from.householdId,
      memberId: from.memberId ?? '',
      sportKey: from.sportKey,
      name: from.name,
      date: input.date,
      now: input.now,
      link: input.link,
    }),
    exercises: exercisesFromSuggestions(input.suggestions, input.newId),
  };
}

/** The suggestions as exercises with Soll-Sätze, each with a new id (also spec 0142, REQ-007). */
export function exercisesFromSuggestions(
  suggestions: readonly NextSuggestion[],
  newId: () => string,
): WorkoutExercise[] {
  return suggestions.map((suggestion) => ({
    id: newId(),
    exerciseId: suggestion.exerciseId,
    name: suggestion.name,
    logType: suggestion.logType,
    ...(suggestion.restS === undefined ? {} : { restS: suggestion.restS }),
    sets: suggestion.sets
      .slice(0, WORKOUT_SETS_MAX)
      .map((values) => ({ id: newId(), ...targetsFrom(values) })),
  }));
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

/** AC-032, AC-033: the planned trainings of the people shown, earliest first. */
export function upcomingWorkouts<T extends Workout>(
  workouts: readonly T[],
  shown: readonly Id[],
  limit = UPCOMING_COUNT,
): T[] {
  return byPlanDay(
    workouts.filter(
      (workout) =>
        workout.status === 'planned' &&
        workout.memberId !== null &&
        shown.includes(workout.memberId),
    ),
  ).slice(0, limit);
}
