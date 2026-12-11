// Spec 0143 „Für mich kopieren, auch für Nadja, gemeinsam trainieren“: a copy of a training with the
// weights of the person it is for, the plan that follows its original, a group of trainings gone
// through together, the Trainingsmodus of several people, their rests and ending them. Pure: every
// change returns whole documents, which the app saves through the offline queue (ADR-0024).
import type { Id, ISODate } from '../types';
import {
  WORKOUT_DURATION_MAX_S,
  WORKOUT_DURATION_MIN_S,
  type Workout,
  type WorkoutExercise,
  type WorkoutSet,
} from '../workouts';
import { timerClock } from './interval-timer';
import { hasTarget, planWorkout, startPlannedWorkout, targetsFrom, targetValuesOf } from './plan';
import { lastTimeOf, sameExercise, setValuesOf, type LastTime, type SetValues } from './training';

// --- Copy with her weights (REQ-002) ------------------------------------------------------------

/** What a set of the original gives the copy: its Ist when ticked, else its Soll, else its values. */
function sourceValues(set: WorkoutSet): SetValues {
  if (set.doneAt !== undefined) return setValuesOf(set);
  return hasTarget(set) ? targetValuesOf(set) : setValuesOf(set);
}

/** A training of `memberId` after every other, so „her last time“ is her newest one. */
function probeOf(source: Workout, memberId: Id): Workout {
  return {
    ...source,
    id: '',
    memberId,
    date: '9999-12-31',
    startedAt: null,
    editedAt: '9999-12-31T23:59:59.000Z',
  };
}

/** Entscheidung 4: her weight of the set at `index` last time, else of her last set. */
function weightAt(lastTime: LastTime | undefined, index: number): number | undefined {
  if (!lastTime) return undefined;
  return (lastTime.sets[index] ?? lastTime.sets[lastTime.sets.length - 1])?.weightKg;
}

/** The values with her weight, or without one when she has none; a set without weight stays so. */
function withWeight(values: SetValues, weightKg: number | undefined): SetValues {
  const { weightKg: own, ...rest } = values;
  if (own === undefined || weightKg === undefined) return rest;
  return { ...rest, weightKg };
}

function copiedExercise(
  exercise: WorkoutExercise,
  lastTime: LastTime | undefined,
  newId: () => string,
): WorkoutExercise {
  return {
    id: newId(),
    ...(exercise.exerciseId === undefined ? {} : { exerciseId: exercise.exerciseId }),
    name: exercise.name,
    ...(exercise.logType === undefined ? {} : { logType: exercise.logType }),
    ...(exercise.restS === undefined ? {} : { restS: exercise.restS }),
    sets: exercise.sets.map((set, index) => ({
      id: newId(),
      ...targetsFrom(withWeight(sourceValues(set), weightAt(lastTime, index))),
    })),
  };
}

export interface CopyWorkoutInput {
  source: Workout;
  /** The person the copy is for. */
  memberId: Id;
  /** The household's trainings: her history. */
  workouts: readonly Workout[];
  id: string;
  /** „Planen“ or „Jetzt starten“ (Entscheidung 5). */
  status: 'planned' | 'running';
  /** Its day; started: today. */
  date: ISODate;
  /** ISO time of the change (and of the start). */
  now: string;
  newId: () => string;
  /** „Gemeinsam trainieren“: the group of both. */
  groupId?: string | null;
}

/**
 * AC-007 to AC-009, AC-011: the same sport, name, exercises and sets as Soll, with her weights,
 * and the Routen to try; no note, Mitschrift, pictures or Strecke. On the original's day it keeps
 * its Termin.
 */
export function copyWorkoutFor(input: CopyWorkoutInput): Workout {
  const { source } = input;
  const probe = probeOf(source, input.memberId);
  const planned: Workout = {
    ...planWorkout({
      id: input.id,
      householdId: source.householdId,
      memberId: input.memberId,
      sportKey: source.sportKey,
      name: source.name,
      date: input.date,
      now: input.now,
      link:
        input.date === source.date
          ? {
              planEntryId: source.planEntryId,
              seriesId: source.seriesId,
              occurrenceDate: source.occurrenceDate,
            }
          : undefined,
    }),
    exercises: source.exercises.map((exercise) =>
      copiedExercise(exercise, lastTimeOf(input.workouts, probe, exercise), input.newId),
    ),
    // Spec 0144: the Routen as routes to try: grade, colour and name, no attempts, no result.
    ...(source.routes === undefined
      ? {}
      : {
          routes: source.routes.map(
            ({ id: _id, attempts: _attempts, result: _result, ...route }) => ({
              ...route,
              id: input.newId(),
              attempts: 0,
            }),
          ),
        }),
    copiedFromId: source.id,
    ...(input.groupId ? { groupId: input.groupId } : {}),
  };
  return input.status === 'running'
    ? startPlannedWorkout(planned, { now: input.now, today: input.date })
    : planned;
}

// --- Groups (REQ-006) ---------------------------------------------------------------------------

/**
 * Entscheidung 16: the group a training stands for: its own group, else its id. Whoever joins
 * takes the other's key into the own training, so no device writes another person's training
 * just to go through it together (that could overwrite sets not yet synced).
 */
export function workoutGroupKey(workout: Workout): string {
  return workout.groupId ?? workout.id;
}

/** The other trainings of the group, of members (not of a former one). */
export function groupPartners<T extends Workout>(workout: Workout, workouts: readonly T[]): T[] {
  const key = workoutGroupKey(workout);
  return workouts.filter(
    (other) => other.id !== workout.id && workoutGroupKey(other) === key && other.memberId !== null,
  );
}

/**
 * AC-022: my training joins hers: it takes her group, or her id when she has none. Already
 * together: the same object (nothing to save).
 */
export function joinGroup(mine: Workout, theirs: Workout): Workout {
  const key = workoutGroupKey(theirs);
  return workoutGroupKey(mine) === key ? mine : { ...mine, groupId: key };
}

/**
 * REQ-006: who „Gemeinsam trainieren“ offers at a running or planned training: the members without
 * a training in its group yet. None at a finished one or a former member's.
 */
export function togetherCandidates(
  workout: Workout,
  workouts: readonly Workout[],
  memberIds: readonly Id[],
): Id[] {
  if (workout.status === 'done' || workout.memberId === null) return [];
  const there = new Set([
    workout.memberId,
    ...groupPartners(workout, workouts).map((w) => w.memberId),
  ]);
  return memberIds.filter((id) => !there.has(id));
}

/** AC-016: „Auch für …“ offers every member but the chosen person. */
export function otherMembers(memberIds: readonly Id[], chosen: Id): Id[] {
  return memberIds.filter((id) => id !== chosen);
}

// --- The plan that follows (REQ-005) ------------------------------------------------------------

/** The Soll of a set without its weight, to compare the build of two plans. */
const buildOf = (set: WorkoutSet) => [set.targetReps, set.targetDurationS, set.targetDistanceM];

/** Same exercises in the same order, as many sets, the same Soll but the weight (Entscheidung 6). */
export function sameStructure(a: Workout, b: Workout): boolean {
  return (
    a.exercises.length === b.exercises.length &&
    a.exercises.every((exercise, index) => {
      const other = b.exercises[index];
      return (
        other !== undefined &&
        sameExercise(exercise, other) &&
        exercise.sets.length === other.sets.length &&
        exercise.sets.every((set, at) => {
          const otherSet = other.sets[at];
          return (
            otherSet !== undefined &&
            buildOf(set).every((value, key) => value === buildOf(otherSet)[key])
          );
        })
      );
    })
  );
}

/**
 * AC-017 to AC-019: her planned copy after a change of my plan, or undefined when it does not
 * follow (not both planned, not my copy in my group, rebuilt by her) or nothing changes for her.
 * Exercises and sets she has keep their ids and her weights; a new set takes her previous weight,
 * else her history.
 */
export function followPlan(input: {
  before: Workout;
  after: Workout;
  follower: Workout;
  workouts: readonly Workout[];
  newId: () => string;
}): Workout | undefined {
  const { before, after, follower } = input;
  if (before.status !== 'planned' || after.status !== 'planned') return undefined;
  if (follower.status !== 'planned' || follower.memberId === null) return undefined;
  if (follower.copiedFromId !== after.id || workoutGroupKey(follower) !== workoutGroupKey(after)) {
    return undefined;
  }
  if (!sameStructure(before, follower) || sameStructure(after, follower)) return undefined;
  const probe = probeOf(after, follower.memberId);
  const exercises = after.exercises.map((exercise): WorkoutExercise => {
    const index = before.exercises.findIndex((old) => old.id === exercise.id);
    const own = index < 0 ? undefined : follower.exercises[index];
    const lastTime = lastTimeOf(input.workouts, probe, exercise);
    if (!own) return copiedExercise(exercise, lastTime, input.newId);
    const oldSets = before.exercises[index]?.sets ?? [];
    let previous: number | undefined;
    const sets = exercise.sets.map((set, at): WorkoutSet => {
      const position = oldSets.findIndex((old) => old.id === set.id);
      const ownSet = position < 0 ? undefined : own.sets[position];
      const weightKg = ownSet?.targetWeightKg ?? previous ?? weightAt(lastTime, at);
      if (weightKg !== undefined) previous = weightKg;
      return {
        id: ownSet?.id ?? input.newId(),
        ...targetsFrom(withWeight(targetValuesOf(set), weightKg)),
      };
    });
    return { ...own, name: exercise.name, sets };
  });
  return { ...follower, exercises };
}

// --- The Trainingsmodus of several people (REQ-007) ---------------------------------------------

export interface GroupExerciseRow {
  workout: Workout;
  exercise: WorkoutExercise;
}

export interface GroupExerciseCard {
  /** The id of its first exercise. */
  key: string;
  name: string;
  /** One row per person who has it, in the order of the trainings. */
  rows: GroupExerciseRow[];
  /** „nur Nadja“: the member who alone has it, when several train. */
  only?: Id;
}

/**
 * AC-023 (Entscheidung 9): my exercises in their order, then the others' that are not mine; the
 * same exercise is one card with a row per person.
 */
export function groupExerciseCards(workouts: readonly Workout[]): GroupExerciseCard[] {
  const cards: GroupExerciseCard[] = [];
  for (const workout of workouts) {
    for (const exercise of workout.exercises) {
      const card = cards.find(
        (candidate) =>
          !candidate.rows.some((row) => row.workout.id === workout.id) &&
          candidate.rows[0] !== undefined &&
          sameExercise(candidate.rows[0].exercise, exercise),
      );
      if (card) card.rows.push({ workout, exercise });
      else cards.push({ key: exercise.id, name: exercise.name, rows: [{ workout, exercise }] });
    }
  }
  if (workouts.length < 2) return cards;
  return cards.map((card) =>
    card.rows.length === 1 && card.rows[0]!.workout.memberId !== null
      ? { ...card, only: card.rows[0]!.workout.memberId }
      : card,
  );
}

// --- Pause je Person (REQ-008) ------------------------------------------------------------------

export interface PersonRest {
  memberId: Id;
  name: string;
  remainingMs: number;
}

/**
 * AC-027, AC-028: „Pause Nadja 0:48“ per running rest, the shorter first; one of two resting adds
 * „– dann ist Enrico dran“.
 */
export function restLines(
  rests: readonly PersonRest[],
  people: readonly { memberId: Id; name: string }[],
): { memberId: Id; text: string }[] {
  const sorted = [...rests].sort((a, b) => a.remainingMs - b.remainingMs);
  const next =
    sorted.length === 1 && people.length === 2
      ? people.find((person) => person.memberId !== sorted[0]!.memberId)
      : undefined;
  return sorted.map((rest) => ({
    memberId: rest.memberId,
    text: `Pause ${rest.name} ${timerClock(rest.remainingMs)}${next ? ` – dann ist ${next.name} dran` : ''}`,
  }));
}

/** The rest of another person on this device (Entscheidung 10): when it ends, in ms. */
export interface PartnerRest {
  memberId: Id;
  workoutId: Id;
  endsAt: number;
}

/** Entscheidung 10: how many rests of others a device keeps. */
export const PARTNER_RESTS_MAX = 8;

/** The rests still running at `now`. */
export function activePartnerRests(rests: readonly PartnerRest[], now: number): PartnerRest[] {
  return rests.filter((rest) => rest.endsAt > now);
}

/** AC-029: her rest of `restS` from `now`, in place of an earlier one of hers; ended ones go. */
export function startPartnerRest(
  rests: readonly PartnerRest[],
  source: { memberId: Id; workoutId: Id },
  restS: number,
  now: number,
): PartnerRest[] {
  const kept = activePartnerRests(rests, now).filter((rest) => rest.memberId !== source.memberId);
  return [...kept, { ...source, endsAt: now + restS * 1000 }].slice(-PARTNER_RESTS_MAX);
}

/** Stored rests are untrusted (device settings): anything malformed is dropped. */
export function parsePartnerRests(value: unknown): PartnerRest[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (item): item is PartnerRest =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as PartnerRest).memberId === 'string' &&
        typeof (item as PartnerRest).workoutId === 'string' &&
        Number.isFinite((item as PartnerRest).endsAt),
    )
    .map(({ memberId, workoutId, endsAt }) => ({ memberId, workoutId, endsAt }))
    .slice(-PARTNER_RESTS_MAX);
}

// --- Ending together (REQ-009) ------------------------------------------------------------------

/**
 * AC-030, AC-031 (Entscheidung 11): „Nadjas Training auch beenden“ is on when I changed her
 * training last, or a state of it still waits on this device.
 */
export function finishTogetherByDefault(partner: Workout, me: Id, pendingHere: boolean): boolean {
  return pendingHere || (partner.updatedBy !== null && partner.updatedBy === me);
}

/** AC-030: her duration up to her last ticked set, else up to now; 60 s to a day. */
export function partnerFinishDurationS(partner: Workout, now: number): number {
  const start = Date.parse(partner.startedAt ?? partner.editedAt);
  let end: number | undefined;
  for (const exercise of partner.exercises) {
    for (const set of exercise.sets) {
      if (set.doneAt && (end === undefined || Date.parse(set.doneAt) > end)) {
        end = Date.parse(set.doneAt);
      }
    }
  }
  const seconds = Math.round(((end ?? now) - start) / 1000);
  return Math.min(WORKOUT_DURATION_MAX_S, Math.max(WORKOUT_DURATION_MIN_S, seconds));
}
