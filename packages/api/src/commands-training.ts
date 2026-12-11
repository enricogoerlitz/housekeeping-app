// The Trainingsmodus (spec 0132, REQ-013): every tap changes the training as the pure functions of
// core do and saves the whole document through the offline queue (ADR-0024), online and offline
// alike. Each change builds on the training as this device shows it (with its waiting entries), so
// no tap is lost; the queue keeps one entry per training.
import {
  isSportKey,
  runningWorkoutOf,
  startWorkout,
  WorkoutSchema,
  type Workout,
} from '@housekeeping/core';
import { useMemo } from 'react';

import type { WorkoutListItem } from './commands-workouts';
import {
  getData,
  getState,
  newId,
  nowISO,
  queueStoreAction,
  useAppSelector,
  useDataSelector,
} from './store';

/**
 * REQ-001: starts a training of mine, running from now, and returns it; with a running training of
 * mine already (AC-002) that one, and nothing is added. Works offline.
 */
export function startTraining(input: { sportKey: string; name: string | null }): Workout {
  const state = getState();
  const data = getData();
  const running = runningWorkoutOf(data.workouts, state.currentMemberId);
  if (running) return running;
  if (!isSportKey(input.sportKey)) throw new Error('Unbekannte Sportart.');
  const workout = WorkoutSchema.parse({
    ...startWorkout({
      id: newId(),
      householdId: state.activeHouseholdId,
      memberId: state.currentMemberId,
      sportKey: input.sportKey,
      name: input.name,
      date: state.today,
      now: nowISO(),
    }),
    // As the device shows it until the server's answer sets it (Entscheidung 19).
    updatedBy: null,
  });
  queueStoreAction({ kind: 'saveWorkout', householdId: workout.householdId, workout });
  return workout;
}

/**
 * Applies `change` to the training as shown and saves the result with a fresh editedAt; undefined
 * when the training is unknown or nothing changed. Throws for a former member's training (REQ-009 of
 * spec 0111) and for an invalid result, before anything is queued.
 */
export function changeTraining(
  id: string,
  change: (workout: Workout) => Workout,
): Workout | undefined {
  const current = getData().workouts.find((workout) => workout.id === id);
  if (!current) return undefined;
  if (current.memberId === null) {
    throw new Error('Ehemaliges Mitglied: Das Training kann nur gelöscht werden.');
  }
  const changed = change(current);
  if (changed === current) return undefined;
  const workout = WorkoutSchema.parse({ ...changed, editedAt: nowISO() });
  queueStoreAction({ kind: 'saveWorkout', householdId: workout.householdId, workout });
  return workout;
}

/** One training of the current household with its queue mark (REQ-012). */
export function useWorkout(id: string | undefined): WorkoutListItem | undefined {
  const workout = useDataSelector((data) => data.workouts.find((item) => item.id === id));
  const mark = useDataSelector((data) => (id ? data.workoutSync[id] : undefined));
  return useMemo(
    () => (workout ? { ...workout, sync: mark ?? 'saved' } : undefined),
    [workout, mark],
  );
}

/** My newest running training, for „Training starten“ and the bar back to it (REQ-001, REQ-002). */
export function useRunningWorkout(): WorkoutListItem | undefined {
  const me = useAppSelector((state) => state.currentMemberId);
  const workouts = useDataSelector((data) => data.workouts);
  const marks = useDataSelector((data) => data.workoutSync);
  return useMemo(() => {
    const running = runningWorkoutOf(workouts, me);
    return running ? { ...running, sync: marks[running.id] ?? 'saved' } : undefined;
  }, [workouts, marks, me]);
}
