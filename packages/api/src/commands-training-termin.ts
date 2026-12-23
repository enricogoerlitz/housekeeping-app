// Spec 0201, REQ-006 (SA11-04, SH11-13): a Termin made for one training only moves or goes with it,
// so no empty Termin stays behind in the shared calendar. The training is an offline write
// (ADR-0024); the Termin is an online write, so without network it stays as before. Spec 0229: a
// shared plan moves for everyone in it, a Termin goes with its plans when asked to, and both come back.
import {
  hasLink,
  linkedEntry,
  NO_LINK,
  shareOfPlan,
  startPlannedWorkout,
  terminOnlyFor,
  workoutsAtEntry,
  type Id,
  type ISODate,
  type MealPlanEntry,
  type Workout,
  type WorkoutLinkFields,
} from '@housekeeping/core';

import { pullQuietly } from './backend';
import { addPlanEntry, removePlanEntry } from './commands-plan';
import { changeTraining, moveTraining, startPlannedTraining } from './commands-training';
import { deleteWorkout, restoreWorkout } from './commands-workouts';
import {
  commit,
  commitSaved,
  commitWatched,
  getData,
  getState,
  isOffline,
  OfflineError,
  snapshot,
  updateData,
} from './store';

/**
 * The Termin that would go with this training (moved away or deleted); undefined if it stays. With
 * `shared` as it is moved: the plans of the others go along (spec 0229, Entscheidung 7).
 */
export function terminGoingWith(workoutId: Id, shared = false): MealPlanEntry | undefined {
  const data = getData();
  const workout = data.workouts.find((candidate) => candidate.id === workoutId);
  if (!workout || !hasLink(workout)) return undefined;
  const context = { series: data.activitySeries, exceptions: data.activitySeriesExceptions };
  const entry = linkedEntry(workout, { ...context, entries: data.planEntries });
  if (!entry) return undefined;
  const atEntry = workoutsAtEntry(entry, data.workouts, context);
  const going = shared ? [workout, ...shareOfPlan(workout, data.workouts).along] : [workout];
  return terminOnlyFor(entry, going, atEntry) ? entry : undefined;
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

/** Spec 0229, REQ-005: what moving a plan did. */
export interface MovedTraining {
  /** The moved training. */
  workout: Workout;
  /** The other people's plans that went along, and the trainings done already, which stayed. */
  along: Workout[];
  staying: Workout[];
  /**
   * „Rückgängig“: every plan that is still where this put it goes back, with the Termin that went,
   * and a Termin made for the move goes. Throws OfflineError when a Termin has to come back.
   */
  undo: () => Promise<void>;
}

const linkOf = ({ planEntryId, seriesId, occurrenceDate }: Workout): WorkoutLinkFields => ({
  planEntryId,
  seriesId,
  occurrenceDate,
});
const samePlace = (a: Workout, b: Workout) =>
  a.date === b.date &&
  a.planEntryId === b.planEntryId &&
  a.seriesId === b.seriesId &&
  a.occurrenceDate === b.occurrenceDate;
const current = (id: Id) => getData().workouts.find((candidate) => candidate.id === id);

/** Moves `id` and the plans going along with `move`; undefined when nothing changed. */
function moveShared(
  id: Id,
  move: (id: Id) => Workout | undefined,
  termine: { leaving?: MealPlanEntry; created?: Id },
): MovedTraining | undefined {
  const before = current(id);
  if (!before) return undefined;
  const { along, staying } = shareOfPlan(before, getData().workouts);
  const own = move(id);
  // The place it had already: then nobody else's plan moves either.
  if (!own) return undefined;
  const moves = [{ was: before, now: own }];
  for (const was of along) {
    const now = move(was.id);
    if (now) moves.push({ was, now });
  }
  const { leaving, created } = termine;
  const gone = leaving !== undefined && removeTermin(leaving.id) ? leaving : undefined;
  const undo = async () => {
    // AC-028: a plan someone moved again or began stays where it is.
    const back = moves.filter(({ now }) => {
      const at = current(now.id);
      return at?.status === now.status && samePlace(at, now);
    });
    if (back.length === 0) return;
    const returned = gone === undefined || (await restoreTermin(gone));
    const alone =
      created !== undefined &&
      terminOfOnly(
        created,
        back.map(({ was }) => was),
      );
    for (const { was } of back) moveTraining(was.id, was.date, returned ? linkOf(was) : NO_LINK);
    if (alone) removeTermin(created);
  };
  return { workout: own, along: moves.slice(1).map(({ now }) => now), staying, undo };
}

/** Whether nothing and nobody but `going` is at the entry. */
export function terminOfOnly(entryId: Id, going: readonly Workout[]): boolean {
  const data = getData();
  const entry = data.planEntries.find((candidate) => candidate.id === entryId);
  if (!entry) return false;
  const context = { series: data.activitySeries, exceptions: data.activitySeriesExceptions };
  return terminOnlyFor(entry, going, workoutsAtEntry(entry, data.workouts, context));
}

/** The removed Termin again, with its id; false when the server does not take it any more. */
async function restoreTermin(entry: MealPlanEntry): Promise<boolean> {
  if (isOffline()) throw new OfflineError();
  try {
    await commitWatched(() =>
      commit({ path: 'diff' }, () =>
        updateData((data) =>
          data.planEntries.some((candidate) => candidate.id === entry.id)
            ? data
            : { ...data, planEntries: [...data.planEntries, entry] },
        ),
      ),
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * „Termin ändern“: the training moves, with the plans of the others when it is a shared one (spec
 * 0229, REQ-005), and the Termin it leaves goes when it was there for them only. `created`: the
 * Termin of `link` was made for this move, so „Rückgängig“ removes it.
 */
export function moveTrainingWithTermin(
  id: Id,
  date: ISODate,
  link: WorkoutLinkFields,
  options: { created?: boolean } = {},
): MovedTraining | undefined {
  const leaving = terminGoingWith(id, true);
  return moveShared(id, (each) => moveTraining(each, date, link), {
    leaving: leaving?.id === link.planEntryId ? undefined : leaving,
    created: options.created ? (link.planEntryId ?? undefined) : undefined,
  });
}

/**
 * Spec 0229, REQ-005: `startPlannedTraining` for a shared plan: a missed one comes to today for
 * everyone in it. Undefined when the training is unknown; `along` is empty when nothing moved.
 */
export function startPlanWithPartners(id: Id): MovedTraining | undefined {
  const plan = current(id);
  if (!plan) return undefined;
  const { today } = getState();
  // Refuses someone else's plan before any other is touched.
  if (plan.status !== 'planned' || plan.date === today) {
    const workout = startPlannedTraining(id) ?? plan;
    return { workout, along: [], staying: [], undo: () => Promise.resolve() };
  }
  return moveShared(
    id,
    (each) =>
      each === id
        ? startPlannedTraining(id)
        : changeTraining(each, (workout) => startPlannedWorkout(workout, today)),
    {},
  );
}

/**
 * Spec 0229, REQ-004: removes a Termin (or cancels it, or deletes its series: `remove`, an online
 * command) and the planned `trainings` at it. They go only once the server has removed the Termin and
 * this device knows the newest state: refused or cut off, nothing is lost (AC-021), and what somebody
 * did meanwhile stays (AC-020), also at the server when the deletion had to wait (AC-034). Without
 * the newest state the plans stay and `onKept` hears it. `undo` brings back both: the queue is FIFO, so the server has the
 * Termin first and the trainings keep their link.
 */
export function removeWithTrainings<T>(
  remove: () => T,
  trainings: readonly Workout[],
  onKept?: () => void,
): { result: T; undo: () => void } {
  const restore = snapshot();
  if (trainings.length === 0) return { result: remove(), undo: restore };
  const { result, saved } = commitSaved(remove);
  let undone = false;
  const removed: Workout[] = [];
  saved
    .then(async () => {
      const pulled = await pullQuietly();
      if (undone) return;
      if (!pulled) {
        onKept?.();
        return;
      }
      for (const planned of trainings) {
        const workout =
          current(planned.id)?.status === 'planned'
            ? deleteWorkout(planned.id, { onlyPlanned: true })
            : undefined;
        // As it hung at the Termin: the pull has cleared the link by now.
        if (workout) removed.push({ ...workout, date: planned.date, ...linkOf(planned) });
      }
    })
    // The refusal is said already (onWriteRejected).
    .catch(() => undefined);
  return {
    result,
    undo: () => {
      restore();
      undone = true;
      for (const workout of removed.splice(0)) restoreWorkout(workout);
    },
  };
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
