// Spec 0201, REQ-006 (SA11-04, SH11-13): a Termin made for one training only moves or goes with it,
// so no empty Termin stays behind in the shared calendar. The training is an offline write
// (ADR-0024); the Termin is an online write, so without network it stays as before.
import {
  hasLink,
  linkedEntry,
  NO_LINK,
  terminOnlyFor,
  workoutsAtEntry,
  type Id,
  type ISODate,
  type MealPlanEntry,
  type Workout,
  type WorkoutLinkFields,
} from '@housekeeping/core';

import { addPlanEntry, removePlanEntry } from './commands-plan';
import { moveTraining } from './commands-training';
import { deleteWorkout, restoreWorkout } from './commands-workouts';
import { commitWatched, getData, OfflineError } from './store';

/** The Termin that would go with this training (moved away or deleted); undefined if it stays. */
export function terminGoingWith(workoutId: Id): MealPlanEntry | undefined {
  const data = getData();
  const workout = data.workouts.find((candidate) => candidate.id === workoutId);
  if (!workout || !hasLink(workout)) return undefined;
  const context = { series: data.activitySeries, exceptions: data.activitySeriesExceptions };
  const entry = linkedEntry(workout, { ...context, entries: data.planEntries });
  if (!entry) return undefined;
  const atEntry = workoutsAtEntry(entry, data.workouts, context);
  return terminOnlyFor(entry, workout, atEntry) ? entry : undefined;
}

/** Removes the Termin; false offline (it stays, the training's change goes on regardless). */
function removeTermin(entryId: Id): boolean {
  try {
    removePlanEntry(entryId);
    return true;
  } catch (error) {
    if (error instanceof OfflineError) return false;
    throw error;
  }
}

/** „Termin ändern“: the training moves, and the Termin it leaves goes when it was there for it. */
export function moveTrainingWithTermin(
  id: Id,
  date: ISODate,
  link: WorkoutLinkFields,
): Workout | undefined {
  const leaving = terminGoingWith(id);
  const moved = moveTraining(id, date, link);
  if (moved && leaving && leaving.id !== link.planEntryId) removeTermin(leaving.id);
  return moved;
}

/**
 * „Training löschen“: the training (offline too) and, online, the Termin made for it. Returns what
 * „Rückgängig“ needs: the training's document and the Termin that went with it.
 */
export function deleteTrainingWithTermin(id: Id): { workout?: Workout; termin?: MealPlanEntry } {
  const leaving = terminGoingWith(id);
  const workout = deleteWorkout(id);
  if (!workout) return {};
  return leaving && removeTermin(leaving.id) ? { workout, termin: leaving } : { workout };
}

/**
 * „Rückgängig“ after `deleteTrainingWithTermin`: the Termin comes back (a new entry, confirmed by
 * the server first, since save_workout drops a link to an entry it does not know), then the
 * training at it. When the Termin cannot come back (offline, its activity is gone) the training
 * comes back without a Termin; when its removal was refused, the training goes back to it.
 */
export async function restoreTrainingWithTermin(
  workout: Workout,
  termin: MealPlanEntry | undefined,
): Promise<void> {
  // A removal the server refused put the Termin back in the cache: the training goes back to it.
  const kept = termin && getData().planEntries.some((entry) => entry.id === termin.id);
  if (!termin || kept || termin.date === null || termin.activityId === undefined) {
    restoreWorkout(workout);
    return;
  }
  const { date, activityId } = termin;
  let entryId: Id | undefined;
  try {
    entryId = await commitWatched(() =>
      addPlanEntry({
        date,
        slotId: termin.slotId,
        kind: 'activity',
        activityId,
        ...(termin.startsAt === undefined ? {} : { startsAt: termin.startsAt }),
        ...(termin.endsAt === undefined ? {} : { endsAt: termin.endsAt }),
        eaterIds: termin.eaterIds,
      }),
    );
  } catch {
    entryId = undefined;
  }
  restoreWorkout(
    entryId === undefined
      ? { ...workout, ...NO_LINK }
      : { ...workout, planEntryId: entryId, seriesId: null, occurrenceDate: null },
  );
}
