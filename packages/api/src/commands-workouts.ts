// Trainings (spec 0111, ADR-0024): every change goes through the offline queue, online and offline
// alike, as the whole document with an id from the device. The queue shows it at once ("Wird
// gesendet"), merges changes per training and keeps a refused one as "Nicht gespeichert" until it
// is changed again or discarded.
import {
  isSportKey,
  laterEditedAt,
  NO_LINK,
  planDateProblem,
  sortWorkouts,
  settleStatus,
  WorkoutSchema,
  type Workout,
  type WorkoutLinkFields,
  type WorkoutTrack,
} from '@housekeeping/core';
import { useMemo } from 'react';

import {
  discardRejectedWorkout,
  getData,
  getState,
  newId,
  nowISO,
  queueStoreAction,
  useDataSelector,
} from './store';

export { recentSportKeys, SPORT_TYPES, sportType, type Workout } from '@housekeeping/core';

export interface WorkoutInput {
  /** Absent: a new training, with an id from the device. */
  id?: string;
  memberId: string;
  sportKey: string;
  name: string | null;
  /** YYYY-MM-DD, the device's calendar day. */
  date: string;
  /** null only for a running training (spec 0132, REQ-012: „Bearbeiten“ without a duration). */
  durationS: number | null;
  note: string | null;
  /**
   * Spec 0136, REQ-007: the calendar entry it belongs to („Training eintragen“ at a Termin);
   * absent keeps the training's link.
   */
  link?: WorkoutLinkFields;
  /**
   * Spec 0139: the Strecke; null clears it, absent keeps the training's (also one this version
   * cannot read).
   */
  track?: WorkoutTrack | null;
}

export type WorkoutSyncState = 'saved' | 'pending' | 'rejected';
export type WorkoutListItem = Workout & { sync: WorkoutSyncState };

/** Current household's trainings with the queue overlay, newest first. */
export function useWorkouts(): WorkoutListItem[] {
  const workouts = useDataSelector((data) => data.workouts);
  const marks = useDataSelector((data) => data.workoutSync);
  return useMemo(
    () =>
      sortWorkouts(workouts).map((workout) => ({ ...workout, sync: marks[workout.id] ?? 'saved' })),
    [workouts, marks],
  );
}

/**
 * Validates with WorkoutSchema (throws on invalid), keeps existing exercises and an unknown
 * sportKey unchanged, sets editedAt = now, enqueues saveWorkout. Works offline. Returns the saved
 * doc.
 */
export function saveWorkout(input: WorkoutInput): Workout {
  const householdId = getState().activeHouseholdId;
  const data = getData();
  const existing =
    input.id === undefined ? undefined : data.workouts.find((workout) => workout.id === input.id);
  // REQ-009, AC-038: a former member's training can only be deleted.
  if (existing && existing.memberId === null) {
    throw new Error('Ehemaliges Mitglied: Das Training kann nur gelöscht werden.');
  }
  // AC-011: only a key this version knows, or the one the training already has.
  if (!isSportKey(input.sportKey) && existing?.sportKey !== input.sportKey) {
    throw new Error('Unbekannte Sportart.');
  }
  if (!data.household.memberIds.includes(input.memberId)) {
    throw new Error('Diese Person gehört nicht zum Haushalt.');
  }
  // Spec 0148, Entscheidung 2: a day up to a year ahead at every status.
  const problem = planDateProblem(input.date, getState().today);
  if (problem) throw new Error(problem);
  const workout = WorkoutSchema.parse(
    settleStatus({
      id: input.id ?? newId(),
      householdId,
      memberId: input.memberId,
      sportKey: input.sportKey,
      name: input.name,
      date: input.date,
      // Spec 0148: the status follows the content (settleStatus below); sets and Mitschrift stay.
      status: existing?.status ?? 'done',
      durationS: input.durationS,
      note: input.note,
      capture: existing?.capture ?? null,
      exercises: existing?.exercises ?? [],
      // Spec 0201, REQ-004: never before the state it builds on.
      editedAt: laterEditedAt(nowISO(), existing?.editedAt),
      // As the device shows it until the server's answer sets it (spec 0132, Entscheidung 19).
      updatedBy: existing?.updatedBy ?? null,
      ...(input.link ??
        (existing
          ? {
              planEntryId: existing.planEntryId,
              seriesId: existing.seriesId,
              occurrenceDate: existing.occurrenceDate,
            }
          : NO_LINK)),
      ...trackFor(input, existing),
      // Spec 0144: the sheet keeps the training's Routen (also unknown ones); a new one has none.
      ...(existing
        ? existing.routes !== undefined
          ? { routes: existing.routes }
          : {}
        : { routes: [] }),
    }),
  );
  queueStoreAction({ kind: 'saveWorkout', householdId, workout });
  return workout;
}

/** Spec 0139: the given Strecke, else the training's; a new one without any has none. */
function trackFor(input: WorkoutInput, existing: Workout | undefined): Pick<Workout, 'track'> {
  // A Strecke this version cannot read shows empty; „none“ from the sheet must not clear it.
  if (input.track === null && existing && existing.track === undefined) return {};
  if (input.track !== undefined) return { track: input.track };
  if (!existing) return { track: null };
  return existing.track !== undefined ? { track: existing.track } : {};
}

/** Enqueues deleteWorkout; returns the doc for „Rückgängig“ (undefined if unknown). Works offline. */
export function deleteWorkout(id: string): Workout | undefined {
  const householdId = getState().activeHouseholdId;
  const workout = getData().workouts.find((candidate) => candidate.id === id);
  if (!workout) return undefined;
  queueStoreAction({
    kind: 'deleteWorkout',
    householdId,
    id,
    editedAt: laterEditedAt(nowISO(), workout.editedAt),
  });
  return workout;
}

/**
 * „Rückgängig“: saveWorkout with restore = true and a fresh editedAt; the pictures of the
 * Mitschrift go along when it is sent (spec 0201, REQ-003).
 */
export function restoreWorkout(workout: Workout): void {
  const restored = WorkoutSchema.parse({
    ...workout,
    editedAt: laterEditedAt(nowISO(), workout.editedAt),
  });
  queueStoreAction({
    kind: 'saveWorkout',
    householdId: restored.householdId,
    workout: restored,
    restore: true,
  });
}

/**
 * „Verwerfen“ of a rejected training: drops its rejected entry (the training then shows the server
 * state or disappears if it never reached the server).
 */
export function discardWorkout(id: string): void {
  discardRejectedWorkout(id);
}
