// Spec 0232, REQ-008: „Auch für Nadja“ at a run, ride or hike done together. Her training is
// changed as a whole document through the offline queue (ADR-0024), only where she has nothing.
import { groupPartners, shareTrack, unshareTrack, type Workout } from '@housekeeping/core';

import { changeTraining } from './commands-training';
import { getData } from './store';

/** The trainings of the group of `workoutId` that lack what is entered there. */
export function trackTakers(workoutId: string): Workout[] {
  const { workouts } = getData();
  const from = workouts.find((workout) => workout.id === workoutId);
  if (!from) return [];
  return groupPartners(from, workouts).filter((partner) => shareTrack(from, partner));
}

/**
 * Fills the trainings `partnerIds` with what they lack of the Strecke of `workoutId`, checked on
 * their state now. Returns „Rückgängig“: what was filled and is still the same goes again.
 */
export function shareTrackWith(workoutId: string, partnerIds: readonly string[]): () => void {
  const from = getData().workouts.find((workout) => workout.id === workoutId);
  const taken: { before: Workout; filled: Workout }[] = [];
  if (from) {
    for (const id of partnerIds) {
      changeTraining(id, (before) => {
        const filled = shareTrack(from, before);
        if (!filled) return before;
        taken.push({ before, filled });
        return filled;
      });
    }
  }
  return () => {
    for (const { before, filled } of taken) {
      changeTraining(before.id, (current) => unshareTrack(current, before, filled));
    }
  };
}
