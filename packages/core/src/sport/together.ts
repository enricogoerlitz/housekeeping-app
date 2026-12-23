// Spec 0143 „Für mich kopieren, auch für Nadja, gemeinsam trainieren“: a copy of a training with the
// weights of the person it is for, the plan that follows its original, a group of trainings gone
// through together and its exercises per person. Spec 0148: values instead of Soll, no rests, no
// ending. Pure: every change returns whole documents, which the app saves through the offline
// queue (ADR-0024).
import type { Id, ISODate } from '../types';
import type { SportType } from '../sport-catalog';
import {
  atEntryState,
  hasLink,
  trainingAtEntryLabel,
  type WorkoutLinkFields,
} from './calendar-link';
import type { Workout, WorkoutExercise, WorkoutSet } from '../workouts';
import { WORKOUT_EXERCISES_MAX } from '../workouts';
import {
  lastTimeOf,
  newWorkout,
  sameExercise,
  setValuesOf,
  type LastTime,
  type SetValues,
} from './training';

// --- Copy with her weights (REQ-002) ------------------------------------------------------------

/** A training of `memberId` after every other, so „her last time“ is her newest one. */
function probeOf(source: Workout, memberId: Id): Workout {
  return {
    ...source,
    id: '',
    memberId,
    date: '9999-12-31',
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
    ...(exercise.addedWeight ? { addedWeight: true as const } : {}),
    sets: exercise.sets.map((set, index) => ({
      id: newId(),
      ...withWeight(setValuesOf(set), weightAt(lastTime, index)),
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
  /** Its day. */
  date: ISODate;
  /** ISO time of the change. */
  now: string;
  newId: () => string;
  /** „Gemeinsam trainieren“: the group of both. */
  groupId?: string | null;
  /** Spec 0158, REQ-008: the Termin of the copy on another day. */
  link?: WorkoutLinkFields;
}

/**
 * AC-007 to AC-009, AC-011: the same sport, name, exercises and sets as open sets, with her weights,
 * and the Routen to try; no note, Mitschrift, pictures or Strecke. On the original's day it keeps
 * its Termin.
 */
export function copyWorkoutFor(input: CopyWorkoutInput): Workout {
  const { source } = input;
  const probe = probeOf(source, input.memberId);
  return {
    ...newWorkout({
      id: input.id,
      householdId: source.householdId,
      memberId: input.memberId,
      sportKey: source.sportKey,
      name: source.name,
      date: input.date,
      now: input.now,
      link:
        input.link ??
        (input.date === source.date
          ? {
              planEntryId: source.planEntryId,
              seriesId: source.seriesId,
              occurrenceDate: source.occurrenceDate,
            }
          : undefined),
    }),
    exercises: source.exercises.map((exercise) =>
      copiedExercise(exercise, lastTimeOf(input.workouts, probe, exercise), input.newId),
    ),
    // Spec 0144: the Routen as routes to try: grade, colour and name, no attempts, no result; a
    // list this version cannot read (absent) stays absent.
    routes: source.routes?.map(({ id: _id, attempts: _attempts, result: _result, ...route }) => ({
      ...route,
      id: input.newId(),
      attempts: 0,
    })),
    copiedFromId: source.id,
    ...(input.groupId ? { groupId: input.groupId } : {}),
  };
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
 * REQ-006; spec 0151, AC-004 (Entscheidung 3): who „dazunehmen“ offers: the members without a
 * training in its group yet, at any status (a training with a tick goes on all day). Spec 0230,
 * AC-021: also on a day gone by, when only one of us wrote it down. None at a former member's.
 */
export function togetherCandidates(
  workout: Workout,
  workouts: readonly Workout[],
  memberIds: readonly Id[],
): Id[] {
  if (workout.memberId === null) return [];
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

/** The values of a set without its weight, to compare the build of two plans. */
const buildOf = (set: WorkoutSet) => [set.reps, set.durationS, set.distanceM];

/** Same exercises in the same order, as many sets, the same values but the weight (Entscheidung 6). */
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
      const weightKg = ownSet?.weightKg ?? previous ?? weightAt(lastTime, at);
      if (weightKg !== undefined) previous = weightKg;
      return {
        id: ownSet?.id ?? input.newId(),
        ...withWeight(setValuesOf(set), weightKg),
      };
    });
    return { ...own, name: exercise.name, sets };
  });
  return { ...follower, exercises };
}

// --- The exercises of several people (REQ-007; spec 0148, Entscheidung 9) ---------------------------------------------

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

// --- Together, each with their own values (spec 0151) ----------------------------------------------

/**
 * Spec 0151, AC-012 to AC-014 „Mitmachen“: `exercise` (another person's) at the end of `target`,
 * with the values of the target person's last time as open sets; never done: as many empty sets
 * as the other ticked (spec 0155), all of them without a tick. Unchanged (the same object) when it is there already, the training is full or
 * a former member's.
 */
export function joinExercise(
  target: Workout,
  exercise: WorkoutExercise,
  workouts: readonly Workout[],
  newId: () => string,
): Workout {
  if (target.memberId === null || target.exercises.length >= WORKOUT_EXERCISES_MAX) return target;
  if (target.exercises.some((own) => sameExercise(own, exercise))) return target;
  const lastTime = lastTimeOf(workouts, target, exercise);
  const sets: WorkoutSet[] = lastTime
    ? lastTime.sets.map((set) => ({ id: newId(), ...setValuesOf(set) }))
    : // Spec 0155, Entscheidung 5: as many empty sets as the other ticked, all without a tick.
      (exercise.sets.some((set) => set.doneAt !== undefined)
        ? exercise.sets.filter((set) => set.doneAt !== undefined)
        : exercise.sets
      ).map(() => ({ id: newId() }));
  const addedWeight = lastTime ? lastTime.exercise.addedWeight : exercise.addedWeight;
  const joined: WorkoutExercise = {
    id: newId(),
    ...(exercise.exerciseId === undefined ? {} : { exerciseId: exercise.exerciseId }),
    name: exercise.name,
    ...(exercise.logType === undefined ? {} : { logType: exercise.logType }),
    ...(addedWeight ? { addedWeight: true as const } : {}),
    sets,
  };
  return { ...target, exercises: [...target.exercises, joined] };
}

/**
 * Spec 0151, AC-001, AC-002 (Entscheidung 1, 2): the training of `memberId` who joins `source`: the
 * same day, Sportart, name and Termin, in its group, without an origin (no plan follows another);
 * its exercises each with her values of last time (`joinExercise`), or none for the Mitschrift
 * (`withExercises: false`). Routen as in a copy, to try.
 */
export function togetherWorkoutFor(input: {
  source: Workout;
  memberId: Id;
  workouts: readonly Workout[];
  id: string;
  now: string;
  newId: () => string;
  withExercises?: boolean;
}): Workout {
  const { source } = input;
  const copy = copyWorkoutFor({
    source,
    memberId: input.memberId,
    workouts: input.workouts,
    id: input.id,
    date: source.date,
    now: input.now,
    newId: input.newId,
    groupId: workoutGroupKey(source),
  });
  const { copiedFromId: _origin, ...joined } = copy;
  const empty: Workout = { ...joined, exercises: [] };
  // For the Mitschrift only what it enters: no Routen to try either.
  if (input.withExercises === false) return joined.routes ? { ...empty, routes: [] } : empty;
  return source.exercises.reduce(
    (current, exercise) => joinExercise(current, exercise, input.workouts, input.newId),
    empty,
  );
}

// --- One row per group (spec 0155, REQ-004) -----------------------------------------------------------------

export interface TogetherRow<T extends Workout> {
  /** The training a tap opens and whose state the row shows: mine, else the first shown. */
  lead: T;
  /** The shown trainings of the group, the lead first. */
  members: T[];
  /** The members of the group's other trainings that are not shown (person filter). */
  hidden: Id[];
}

/**
 * AC-010 to AC-012 (Entscheidung 6): `shown` (in its order) with the trainings of one group in one
 * row at the place of the first; `all` knows the partners the filter hides. A former member's
 * training stands alone.
 */
export function togetherRows<T extends Workout>(
  shown: readonly T[],
  all: readonly T[],
  me: Id | undefined,
  shownIds: readonly Id[],
): TogetherRow<T>[] {
  const rows: TogetherRow<T>[] = [];
  const byKey = new Map<string, TogetherRow<T>>();
  for (const workout of shown) {
    const partners = workout.memberId === null ? [] : groupPartners(workout, all);
    if (partners.length === 0) {
      rows.push({ lead: workout, members: [workout], hidden: [] });
      continue;
    }
    const key = workoutGroupKey(workout);
    const row = byKey.get(key);
    if (row) row.members.push(workout);
    else {
      const created = { lead: workout, members: [workout], hidden: [] };
      byKey.set(key, created);
      rows.push(created);
    }
  }
  for (const row of byKey.values()) {
    const mine = row.members.find((workout) => workout.memberId === me);
    if (mine) {
      row.lead = mine;
      row.members = [mine, ...row.members.filter((workout) => workout !== mine)];
    }
    row.hidden = groupPartners(row.lead, all)
      .filter((partner) => !row.members.includes(partner))
      .flatMap((partner) =>
        partner.memberId !== null && !shownIds.includes(partner.memberId) ? [partner.memberId] : [],
      );
  }
  return rows;
}

/** „Enrico + Nadja“; with people filtered out „Nadja · mit Enrico“. */
export function togetherPeopleLabel(
  row: TogetherRow<Workout>,
  namesById: Readonly<Record<string, string>>,
): string {
  const name = (id: Id | null) => (id === null ? '' : (namesById[id] ?? ''));
  const shown = row.members.map((workout) => name(workout.memberId)).join(' + ');
  return row.hidden.length === 0
    ? shown
    : `${shown} · mit ${row.hidden.map((id) => name(id)).join(' + ')}`;
}

/**
 * Spec 0201, REQ-008 (SH11-05, SA11-08): a group at its Termin is one row, „Enrico + Nadja · Push ·
 * heute“ (the lead's name and state); a training alone keeps its line (`together`: its partner
 * trains elsewhere, „· gemeinsam“).
 */
export function togetherAtEntryLabel(
  row: TogetherRow<Workout>,
  namesById: Record<string, string>,
  sportTypes: readonly SportType[],
  today: ISODate,
  together: boolean,
): string {
  if (row.members.length < 2) {
    return trainingAtEntryLabel(row.lead, namesById, sportTypes, today, together);
  }
  return `${togetherPeopleLabel(row, namesById)} · ${atEntryState(row.lead, sportTypes, today)}`;
}

// --- One shared training, not two (spec 0230) ---------------------------------------------------

/**
 * Spec 0230, REQ-001: the training of `memberId` in the shared one that is there already on this day, of this
 * Sportart, at this Termin. Without a `link` (a new Termin is wanted) only one the person had no way
 * to see: it is not in `known`, the trainings there when the sheet opened (AC-002).
 */
export function sharedTrainingAt<T extends Workout>(
  workouts: readonly T[],
  input: {
    memberId: Id;
    date: ISODate;
    sportKey: string;
    link?: WorkoutLinkFields;
    known?: ReadonlySet<Id>;
  },
): T | undefined {
  const { link, known } = input;
  return workouts
    .filter(
      (workout) =>
        workout.memberId === input.memberId &&
        workout.date === input.date &&
        workout.sportKey === input.sportKey &&
        (link
          ? workout.planEntryId === link.planEntryId &&
            workout.seriesId === link.seriesId &&
            workout.occurrenceDate === link.occurrenceDate
          : !known?.has(workout.id)) &&
        groupPartners(workout, workouts).length > 0,
    )
    .sort((a, b) => (workoutGroupKey(a) < workoutGroupKey(b) ? -1 : 1))[0];
}

/**
 * Spec 0230, REQ-002: the other shared trainings on the same day, of the same Sportart, at the same
 * Termin that `workout`'s person is in too: hers in each, by the id of the group. Both started
 * „Gemeinsam“ without knowing of each other. Nothing is joined; the people decide. Empty for a
 * training alone. Without a Termin (started offline, spec 0229) the day and the Sportart count.
 */
export function otherSharedTrainings<T extends Workout>(
  workout: Workout,
  workouts: readonly T[],
): T[] {
  const { memberId, date, sportKey } = workout;
  if (memberId === null || groupPartners(workout, workouts).length === 0) {
    return [];
  }
  const own = workoutGroupKey(workout);
  return workouts
    .filter(
      (other) =>
        other.memberId === memberId &&
        other.date === date &&
        other.sportKey === sportKey &&
        other.planEntryId === workout.planEntryId &&
        other.seriesId === workout.seriesId &&
        other.occurrenceDate === workout.occurrenceDate &&
        workoutGroupKey(other) !== own &&
        groupPartners(other, workouts).length > 0,
    )
    .sort((a, b) => (workoutGroupKey(a) < workoutGroupKey(b) ? -1 : 1));
}

/** Spec 0230, REQ-002: `others` beside `workout`. */
export function sharedTwiceText(others: number, workout: WorkoutLinkFields): string {
  const where = hasLink(workout) ? 'an diesem Termin' : 'an diesem Tag';
  return `Es gibt ${others === 1 ? 'zwei' : others + 1} gemeinsame Trainings ${where}`;
}
