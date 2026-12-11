// Spec 0143: „Für mich kopieren“ and „Gemeinsam trainieren“. Every change is a whole document through
// the offline queue (ADR-0024), online and offline alike, also the training of another member: all
// in the household may change every training (spec 0111, Entscheidung 8). Each command checks every
// document before it queues one, so nothing stops halfway.
import {
  copyWorkoutFor,
  joinGroup,
  planDateProblem,
  runningWorkoutOf,
  startPlannedWorkout,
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
  options: { status: 'planned' | 'running'; date: ISODate; groupId?: string },
): Workout {
  return WorkoutSchema.parse({
    ...copyWorkoutFor({
      source,
      memberId,
      workouts: getData().workouts,
      id: newId(),
      status: options.status,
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
 * REQ-003 „Für mich kopieren“: my copy of another person's training with my weights, planned on
 * `date` or started now (today only, and not beside a running training of mine). `together` puts
 * both into one group. Returns the copy. Works offline.
 */
export function copyTraining(
  sourceId: string,
  options: { date: ISODate; start: boolean; together?: boolean },
): Workout {
  const state = getState();
  const source = find(sourceId);
  if (source.memberId === state.currentMemberId) throw new Error('Das ist schon dein Training.');
  if (options.start) {
    if (options.date !== state.today) throw new Error('Starten geht nur heute.');
    if (runningWorkoutOf(getData().workouts, state.currentMemberId)) {
      throw new Error('Erst das laufende Training beenden');
    }
  } else {
    const problem = planDateProblem(options.date, state.today);
    if (problem) throw new Error(problem);
  }
  const groupId = options.together ? (source.groupId ?? newId()) : undefined;
  const copy = copyOf(source, state.currentMemberId, {
    status: options.start ? 'running' : 'planned',
    date: options.date,
    groupId,
  });
  if (groupId) saveChanged([[source, joinGroup(source, copy, groupId)[0]]]);
  queue(copy);
  return copy;
}

/**
 * REQ-006 at another person's running training: with a running training of mine both are linked
 * (AC-022), else I get a running copy in her group from now (AC-020). Returns my training.
 */
export function trainTogether(id: string): Workout {
  const state = getState();
  const theirs = find(id);
  const mine = runningWorkoutOf(getData().workouts, state.currentMemberId);
  if (mine) {
    const [linkedMine, linkedTheirs] = joinGroup(mine, theirs, newId());
    saveChanged([
      [mine, linkedMine],
      [theirs, linkedTheirs],
    ]);
    return linkedMine;
  }
  return copyTraining(id, { date: state.today, start: true, together: true });
}

/**
 * REQ-006 at my training, for `memberId`: her running training is linked with my running one;
 * else she gets a copy with her weights in my group, running from now while mine runs, else
 * planned on my day. Returns her training.
 */
export function addTrainingPartner(workoutId: string, memberId: string): Workout {
  const state = getState();
  const data = getData();
  const mine = find(workoutId);
  if (!data.household.memberIds.includes(memberId) || memberId === mine.memberId) {
    throw new Error('Diese Person gehört nicht zum Haushalt.');
  }
  if (mine.status === 'done') throw new Error('Das Training ist schon fertig.');
  const theirs = mine.status === 'running' ? runningWorkoutOf(data.workouts, memberId) : undefined;
  if (theirs) {
    const [linkedMine, linkedTheirs] = joinGroup(mine, theirs, newId());
    saveChanged([
      [mine, linkedMine],
      [theirs, linkedTheirs],
    ]);
    return linkedTheirs;
  }
  const groupId = mine.groupId ?? newId();
  const copy = copyOf(mine, memberId, {
    status: mine.status === 'running' ? 'running' : 'planned',
    date: mine.status === 'running' ? state.today : mine.date,
    groupId,
  });
  saveChanged([[mine, joinGroup(mine, copy, groupId)[0]]]);
  queue(copy);
  return copy;
}

/**
 * REQ-007 „Nadjas Training ist geplant · Starten“: starts a planned training of the group from now,
 * also another person's (Entscheidung 8); outside a group only my own (spec 0140, Entscheidung 13).
 */
export function startGroupTraining(id: string): Workout | undefined {
  const state = getState();
  const plan = find(id);
  if (plan.memberId !== state.currentMemberId && !plan.groupId) {
    throw new Error('Nur eigene Trainings lassen sich starten.');
  }
  if (plan.status !== 'planned') return plan;
  return changeTraining(id, (workout) =>
    startPlannedWorkout(workout, { now: nowISO(), today: state.today }),
  );
}
