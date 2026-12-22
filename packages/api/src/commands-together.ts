// Spec 0143: „Für mich kopieren“ and „Gemeinsam trainieren“. Every change is a whole document through
// the offline queue (ADR-0024), online and offline alike, also the training of another member: all
// in the household may change every training (spec 0111, Entscheidung 8). Each command checks every
// document before it queues one, so nothing stops halfway.
import {
  copyWorkoutFor,
  workoutGroupKey,
  groupPartners,
  joinGroup,
  newWorkout,
  nextTimeExercises,
  planDateProblem,
  planExercises,
  startPlannedWorkout,
  togetherWorkoutFor,
  WorkoutSchema,
  type ISODate,
  type Workout,
  type WorkoutLinkFields,
} from '@housekeeping/core';

import { changeTraining, checkTrainingPlan } from './commands-training';
import { deleteWorkout, restoreWorkout } from './commands-workouts';
import { getData, getState, newId, nowISO, queueStoreAction } from './store';

const queue = (workout: Workout) =>
  queueStoreAction({ kind: 'saveWorkout', householdId: workout.householdId, workout });

function find(id: string): Workout {
  const workout = getData().workouts.find((candidate) => candidate.id === id);
  if (!workout) throw new Error('Dieses Training gibt es nicht mehr.');
  if (workout.memberId === null) {
    throw new Error('Ehemaliges Mitglied: Das Training kann nur gelöscht werden.');
  }
  return workout;
}

/** Saves the documents that changed (a document already as it should be is left). */
function saveChanged(pairs: readonly [Workout, Workout][]): void {
  const changed = pairs
    .filter(([before, after]) => before !== after)
    .map(([, after]) => WorkoutSchema.parse({ ...after, editedAt: nowISO() }));
  for (const workout of changed) queue(workout);
}

/** A copy of `source` for `memberId`, valid before anything is queued. */
function copyOf(
  source: Workout,
  memberId: string,
  options: { date: ISODate; groupId?: string; link?: WorkoutLinkFields },
): Workout {
  return WorkoutSchema.parse({
    ...copyWorkoutFor({
      source,
      memberId,
      workouts: getData().workouts,
      id: newId(),
      date: options.date,
      now: nowISO(),
      newId,
      groupId: options.groupId,
      link: options.link,
    }),
    // As the device shows it until the server's answer sets it (spec 0132, Entscheidung 19).
    updatedBy: null,
  });
}

/**
 * REQ-003 „Für mich kopieren“: my copy of another person's training with my weights, on `date`
 * (`start`: today; spec 0148: nothing runs, the copy's sets are open). `together` puts both into
 * one group. Returns the copy. Works offline.
 */
export function copyTraining(
  sourceId: string,
  options: {
    date: ISODate;
    start: boolean;
    together?: boolean;
    /** Spec 0148, REQ-004 „Für Nadja kopieren“: whose copy it is; without it mine. */
    memberId?: string;
    /** Spec 0158, REQ-008: the Termin of the copy (on another day). */
    link?: WorkoutLinkFields;
  },
): Workout {
  const state = getState();
  const source = find(sourceId);
  const memberId = options.memberId ?? state.currentMemberId;
  const mine = memberId === state.currentMemberId;
  if (!getData().household.memberIds.includes(memberId)) {
    throw new Error('Diese Person gehört nicht zum Haushalt.');
  }
  if (source.memberId === memberId) {
    throw new Error(
      mine ? 'Das ist schon dein Training.' : 'Das ist schon das Training dieser Person.',
    );
  }
  if (options.start && !mine) throw new Error('Starten geht nur für dich.');
  if (options.start && options.date !== state.today) throw new Error('Starten geht nur heute.');
  const problem = planDateProblem(options.date, state.today);
  if (problem) throw new Error(problem);
  // Entscheidung 16: the copy joins her group (her id when she has none); hers is not written.
  const copy = copyOf(source, memberId, {
    date: options.date,
    groupId: options.together ? workoutGroupKey(source) : undefined,
    link: options.link,
  });
  queue(copy);
  return copy;
}

/**
 * Spec 0151, Entscheidung 4: the person's training of that day of the same Sportart. One already
 * together with another training of `like`'s person is skipped, so a group never holds two
 * trainings of one person.
 */
function trainingOfDay(memberId: string, like: Workout): Workout | undefined {
  const workouts = getData().workouts;
  let newest: Workout | undefined;
  for (const workout of workouts) {
    if (workout.memberId !== memberId || workout.date !== like.date) continue;
    if (workout.sportKey !== like.sportKey) continue;
    const partners = groupPartners(workout, workouts);
    if (partners.some((other) => other.memberId === like.memberId && other.id !== like.id))
      continue;
    if (!newest || Date.parse(workout.editedAt) > Date.parse(newest.editedAt)) newest = workout;
  }
  return newest;
}

/** Spec 0151, REQ-001: the training of `memberId` joining `source`, valid before it is queued. */
function joiningOf(source: Workout, memberId: string, withExercises: boolean): Workout {
  return WorkoutSchema.parse({
    ...togetherWorkoutFor({
      source,
      memberId,
      workouts: getData().workouts,
      id: newId(),
      now: nowISO(),
      newId,
      withExercises,
    }),
    updatedBy: null,
  });
}

/**
 * REQ-006 at another person's training, spec 0151 „Mitmachen“: with a training of mine on her day
 * of her Sportart both are linked (AC-022), else I get mine in her group on her day, with the same
 * exercises and my values (spec 0151, AC-001, AC-002). Returns my training.
 */
export function trainTogether(id: string): Workout {
  const state = getState();
  const theirs = find(id);
  const mine = trainingOfDay(state.currentMemberId, theirs);
  if (mine) {
    const linked = joinGroup(mine, theirs);
    saveChanged([[mine, linked]]);
    return linked;
  }
  const joining = joiningOf(theirs, state.currentMemberId, true);
  queue(joining);
  return joining;
}

/**
 * REQ-006 at my training, spec 0151 „Nadja dazunehmen“ (REQ-001): her training of my day and
 * Sportart is linked with mine (only mine is written); else she gets hers in my group on my day,
 * with the same exercises and her values of last time (`withExercises: false`: none, for the
 * Mitschrift). Returns her training. Spec 0150 calls it for „Für: Gemeinsam“. Works offline.
 */
export function addTrainingPartner(
  workoutId: string,
  memberId: string,
  options: { withExercises?: boolean } = {},
): Workout {
  const data = getData();
  const mine = find(workoutId);
  if (!data.household.memberIds.includes(memberId) || memberId === mine.memberId) {
    throw new Error('Diese Person gehört nicht zum Haushalt.');
  }
  const theirs = trainingOfDay(memberId, mine);
  if (theirs) {
    saveChanged([[mine, joinGroup(mine, theirs)]]);
    return theirs;
  }
  const joining = joiningOf(mine, memberId, options.withExercises !== false);
  queue(joining);
  return joining;
}

/**
 * Spec 0155, REQ-005 („Für: Gemeinsam“ in the start sheet): every other member of the household
 * joins `workoutId` as with „Nadja dazunehmen“ (her own values, no plan follows); never the
 * training's own person, also when it is someone else's plan (R-40). Returns their trainings.
 */
export function addEveryoneToTraining(workoutId: string): Workout[] {
  const training = find(workoutId);
  return getData()
    .household.memberIds.filter((memberId) => memberId !== training.memberId)
    .map((memberId) => addTrainingPartner(workoutId, memberId));
}

/**
 * REQ-007 „Nadjas Training ist geplant · Starten“: takes up a planned training of the group today,
 * also another person's (Entscheidung 8); outside a group only my own (spec 0140, Entscheidung 13).
 */
export function startGroupTraining(id: string): Workout | undefined {
  const state = getState();
  const plan = find(id);
  if (
    plan.memberId !== state.currentMemberId &&
    groupPartners(plan, getData().workouts).length === 0
  ) {
    throw new Error('Nur eigene Trainings lassen sich starten.');
  }
  if (plan.status !== 'planned') return plan;
  return changeTraining(id, (workout) => startPlannedWorkout(workout, state.today)) ?? plan;
}

/**
 * Spec 0201, REQ-007 (SH11-04): „Nächstes Mal planen“ in a training gone through together: one plan
 * per person of `sourceIds` (the page's training first), each with what she did
 * (`nextTimeExercises` of her own part, her own values), on `date` at `link`, the others in the
 * group of the first, so they train together again. A former member's part is left out. Every plan
 * is checked before one is queued. Works offline. Returns the plans, the first one's first.
 */
export function planNextTimeTogether(
  sourceIds: readonly string[],
  options: { date: ISODate; link?: WorkoutLinkFields },
): Workout[] {
  const state = getState();
  const sources = sourceIds.flatMap((id) => {
    const source = getData().workouts.find((candidate) => candidate.id === id);
    return source && source.memberId !== null ? [{ ...source, memberId: source.memberId }] : [];
  });
  if (sources.length === 0) throw new Error('Dieses Training gibt es nicht mehr.');
  for (const source of sources) {
    checkTrainingPlan({ sportKey: source.sportKey, date: options.date, memberId: source.memberId });
  }
  const leadId = newId();
  const plans = sources.map((source, index) =>
    WorkoutSchema.parse({
      ...newWorkout({
        id: index === 0 ? leadId : newId(),
        householdId: state.activeHouseholdId,
        memberId: source.memberId,
        sportKey: source.sportKey,
        name: source.name,
        date: options.date,
        now: nowISO(),
        link: options.link,
      }),
      exercises: planExercises(nextTimeExercises(source), newId),
      ...(index === 0 ? {} : { groupId: leadId }),
      // As the device shows it until the server's answer sets it (spec 0132, Entscheidung 19).
      updatedBy: null,
    }),
  );
  for (const plan of plans) queue(plan);
  return plans;
}

/** What `removeTrainingPartner` took out, for „Rückgängig“. */
export interface TakenPartner {
  /** Her training that had joined the group, deleted. */
  deleted?: Workout;
  /** The trainings that left her group (her own training was the group's key), as they were. */
  unlinked: Workout[];
}

/**
 * Spec 0201, REQ-010 (SH11-16) „Nadja herausnehmen“ and „Rückgängig“ of „Nadja trainiert mit“: her
 * part leaves the group of `workoutId`. Her training that joined the group is deleted (offline too,
 * returned for „Rückgängig“); when her own training is the group's key (it was only linked), it
 * stays and the others leave her group instead, the first of them keeping the rest together.
 */
export function removeTrainingPartner(workoutId: string, memberId: string): TakenPartner {
  const workouts = getData().workouts;
  const training = find(workoutId);
  const group = [training, ...groupPartners(training, workouts)];
  const hers = group.find((workout) => workout.memberId === memberId);
  if (!hers || hers.id === training.id) throw new Error('Diese Person trainiert hier nicht mit.');
  if (hers.groupId) {
    const deleted = deleteWorkout(hers.id);
    return deleted ? { deleted, unlinked: [] } : { unlinked: [] };
  }
  const others = group.filter((workout) => workout.groupId === hers.id);
  const [anchor] = others;
  for (const other of others) {
    changeTraining(other.id, (workout) => {
      const { groupId: _her, ...rest } = workout;
      return other === anchor ? rest : { ...rest, groupId: anchor?.id };
    });
  }
  return { unlinked: others };
}

/** „Rückgängig“ of `removeTrainingPartner`: her training comes back, or the group as it was. */
export function restoreTrainingPartner(taken: TakenPartner): void {
  if (taken.deleted) restoreWorkout(taken.deleted);
  for (const before of taken.unlinked) {
    changeTraining(before.id, (workout) =>
      workout.groupId === before.groupId ? workout : { ...workout, groupId: before.groupId },
    );
  }
}
