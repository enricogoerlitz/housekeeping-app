// Spec 0143: „Für mich kopieren“ and „Gemeinsam trainieren“. Every change is a whole document through
// the offline queue (ADR-0024), online and offline alike, also the training of another member: all
// in the household may change every training (spec 0111, Entscheidung 8). Each command checks every
// document before it queues one, so nothing stops halfway.
import {
  copyWorkoutFor,
  workoutGroupKey,
  groupPartners,
  joinGroup,
  planDateProblem,
  startPlannedWorkout,
  workoutOfDay,
  WorkoutSchema,
  type ISODate,
  type Workout,
} from '@housekeeping/core';

import { changeTraining } from './commands-training';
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
  options: { date: ISODate; groupId?: string },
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
  options: { date: ISODate; start: boolean; together?: boolean },
): Workout {
  const state = getState();
  const source = find(sourceId);
  if (source.memberId === state.currentMemberId) throw new Error('Das ist schon dein Training.');
  if (options.start && options.date !== state.today) throw new Error('Starten geht nur heute.');
  const problem = planDateProblem(options.date, state.today);
  if (problem) throw new Error(problem);
  // Entscheidung 16: the copy joins her group (her id when she has none); hers is not written.
  const copy = copyOf(source, state.currentMemberId, {
    date: options.date,
    groupId: options.together ? workoutGroupKey(source) : undefined,
  });
  queue(copy);
  return copy;
}

/**
 * REQ-006 at another person's training: with a training of mine on her day both are linked
 * (AC-022), else I get a copy in her group on her day (AC-020; spec 0148: in place of the running
 * training, the training of the day). Returns my training.
 */
export function trainTogether(id: string): Workout {
  const state = getState();
  const theirs = find(id);
  const mine = workoutOfDay(getData().workouts, state.currentMemberId, theirs.date);
  if (mine) {
    const linked = joinGroup(mine, theirs);
    saveChanged([[mine, linked]]);
    return linked;
  }
  return copyTraining(id, { date: theirs.date, start: false, together: true });
}

/**
 * REQ-006 at my training, for `memberId`: her training of my day is linked with mine; else she gets
 * a copy with her weights in my group on my day. Returns her training.
 */
export function addTrainingPartner(workoutId: string, memberId: string): Workout {
  const state = getState();
  const data = getData();
  const mine = find(workoutId);
  if (!data.household.memberIds.includes(memberId) || memberId === mine.memberId) {
    throw new Error('Diese Person gehört nicht zum Haushalt.');
  }
  const theirs = workoutOfDay(data.workouts, memberId, mine.date);
  if (theirs) {
    saveChanged([[mine, joinGroup(mine, theirs)]]);
    return theirs;
  }
  const copy = copyOf(mine, memberId, {
    date: mine.date,
    groupId: workoutGroupKey(mine),
  });
  queue(copy);
  return copy;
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
