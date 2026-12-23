// Spec 0143: „Für mich kopieren“ and „Gemeinsam trainieren“. Every change is a whole document through
// the offline queue (ADR-0024), online and offline alike, also the training of another member: all
// in the household may change every training (spec 0111, Entscheidung 8). Each command checks every
// document before it queues one, so nothing stops halfway.
import {
  changedSince,
  copyWorkoutFor,
  workoutGroupKey,
  groupPartners,
  joinGroup,
  laterEditedAt,
  newWorkout,
  nextTimeExercises,
  planDateProblem,
  planExercises,
  sharedTrainingAt,
  startPlannedWorkout,
  togetherWorkoutFor,
  undoRefusedMessage,
  WorkoutSchema,
  type ISODate,
  type Workout,
  type WorkoutLinkFields,
} from '@housekeeping/core';

import { pullQuietly } from './backend';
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
    .map(([before, after]) =>
      WorkoutSchema.parse({ ...after, editedAt: laterEditedAt(nowISO(), before.editedAt) }),
    );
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
 * Spec 0201, Entscheidung 9: what „Rückgängig“ in the hint of a join undoes, exactly what the join
 * did: the training it made is deleted, a training that was there before only leaves the group.
 */
export interface JoinUndo {
  /** The training the join made. */
  created?: Workout;
  /** The training the join linked, as it was before. */
  linked?: Workout;
}

/** A training that was there before is linked by writing `before` as `after`. */
function linkExisting(before: Workout, after: Workout): JoinUndo {
  saveChanged([[before, after]]);
  return before === after ? {} : { linked: before };
}

/**
 * REQ-006 at another person's training, spec 0151 „Mitmachen“: with a training of mine on her day
 * of her Sportart both are linked (AC-022), else I get mine in her group on her day, with the same
 * exercises and my values (spec 0151, AC-001, AC-002). Returns my training and its undo.
 */
export function trainTogetherWithUndo(id: string): { workout: Workout; undo: JoinUndo } {
  const state = getState();
  const theirs = find(id);
  const mine = trainingOfDay(state.currentMemberId, theirs);
  if (mine) {
    const linked = joinGroup(mine, theirs);
    return { workout: linked, undo: linkExisting(mine, linked) };
  }
  const joining = joiningOf(theirs, state.currentMemberId, true);
  queue(joining);
  return { workout: joining, undo: { created: joining } };
}

/** `trainTogetherWithUndo` without its undo. */
export function trainTogether(id: string): Workout {
  return trainTogetherWithUndo(id).workout;
}

/**
 * REQ-006 at my training, spec 0151 „Nadja dazunehmen“ (REQ-001): her training of my day and
 * Sportart is linked with mine (only mine is written); else she gets hers in my group on my day,
 * with the same exercises and her values of last time (`withExercises: false`: none, for the
 * Mitschrift). Returns her training and the undo. Works offline.
 */
export function addTrainingPartnerWithUndo(
  workoutId: string,
  memberId: string,
  options: { withExercises?: boolean } = {},
): { workout: Workout; undo: JoinUndo } {
  const data = getData();
  const mine = find(workoutId);
  if (!data.household.memberIds.includes(memberId) || memberId === mine.memberId) {
    throw new Error('Diese Person gehört nicht zum Haushalt.');
  }
  const theirs = trainingOfDay(memberId, mine);
  if (theirs) return { workout: theirs, undo: linkExisting(mine, joinGroup(mine, theirs)) };
  const joining = joiningOf(mine, memberId, options.withExercises !== false);
  queue(joining);
  return { workout: joining, undo: { created: joining } };
}

/** `addTrainingPartnerWithUndo` without its undo; spec 0150 calls it for „Für: Gemeinsam“. */
export function addTrainingPartner(
  workoutId: string,
  memberId: string,
  options: { withExercises?: boolean } = {},
): Workout {
  return addTrainingPartnerWithUndo(workoutId, memberId, options).workout;
}

/**
 * „Rückgängig“ of a join: the training it made goes, a linked one gets its group back. Spec 0221,
 * REQ-001: a training someone worked in since is not deleted; throws the hint that says so.
 */
export function undoJoin(undo: JoinUndo): void {
  const { created } = undo;
  if (created) {
    const now = getData().workouts.find((workout) => workout.id === created.id);
    const { currentMemberId, members } = getState();
    const conflict = changedSince(created, now, currentMemberId);
    if (conflict) throw new Error(undoRefusedMessage(conflict, currentMemberId, members));
    deleteWorkout(created.id);
  }
  const before = undo.linked;
  if (!before) return;
  changeTraining(before.id, (workout) => ({ ...workout, groupId: before.groupId ?? before.id }));
}

/**
 * A training leaves its group by becoming its own group key: save_workout keeps a stored group when
 * the document has none (spec 0143, Entscheidung 2), so removing `groupId` would not reach the
 * server.
 */
const joinedAnother = (workout: Workout) => !!workout.groupId && workout.groupId !== workout.id;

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

/** Longer than a normal pull, short enough not to wait at the bench. */
const REFRESH_LIMIT_MS = 2500;

/** The newest state, unless the network is slow. */
export async function refreshBriefly(): Promise<void> {
  await Promise.race([
    pullQuietly(),
    new Promise((resolve) => setTimeout(resolve, REFRESH_LIMIT_MS)),
  ]);
}

/** My part of a shared training, and whose training is the group's key: who started it. */
export interface SharedTraining {
  id: string;
  startedBy: string | undefined;
}

/**
 * Spec 0230, REQ-001: my part of the shared training that is there already for „Für: Gemeinsam“, so a
 * start opens it instead of making a second pair. At an existing Termin (`link`) by it; for a new
 * one (AC-002) only a training that is not in `known`, those there when the sheet opened. With
 * network it pulls once more first, for one the other device made this very moment; a slow network
 * holds the start up for `REFRESH_LIMIT_MS` at most.
 */
export async function sharedTrainingToOpen(input: {
  date: ISODate;
  sportKey: string;
  link?: WorkoutLinkFields;
  known?: ReadonlySet<string>;
}): Promise<SharedTraining | undefined> {
  await refreshBriefly();
  const memberId = getState().currentMemberId;
  const { workouts } = getData();
  const mine = sharedTrainingAt(workouts, { ...input, memberId });
  if (!mine) return undefined;
  const lead = workouts.find((workout) => workout.id === workoutGroupKey(mine));
  return { id: mine.id, startedBy: lead?.memberId ?? undefined };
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
 * Spec 0201, REQ-010 (SH11-16) „Nadja herausnehmen“ (⋯, asks first when she has sets): her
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
  if (joinedAnother(hers)) {
    const deleted = deleteWorkout(hers.id);
    return deleted ? { deleted, unlinked: [] } : { unlinked: [] };
  }
  const others = group.filter((workout) => workout.groupId === hers.id);
  const [anchor] = others;
  if (!anchor) return { unlinked: [] };
  for (const other of others) {
    changeTraining(other.id, (workout) => ({ ...workout, groupId: anchor.id }));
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
