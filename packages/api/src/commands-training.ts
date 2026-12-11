// The Trainingsbuch (spec 0132, REQ-013; spec 0148): every tap changes the training as the pure
// functions of core do and saves the whole document through the offline queue (ADR-0024), online
// and offline alike. Each change builds on the training as this device shows it (with its waiting
// entries), so no tap is lost; the queue keeps one entry per training. The status follows the
// content (`settleStatus`).
import {
  copyWorkoutFor,
  firstDoneAt,
  followPlan,
  isSportKey,
  newWorkout,
  planDateProblem,
  planExercises,
  settleStatus,
  slotForStartTime,
  startPlannedWorkout,
  startTimeOfDay,
  workoutsAtActivity,
  workoutsAtEntry,
  WorkoutSchema,
  type Id,
  type ISODate,
  type MealPlanEntry,
  type Workout,
  type WorkoutExercise,
  type WorkoutLinkFields,
} from '@housekeeping/core';
import { useMemo } from 'react';

import { addPlanEntry } from './commands-plan';
import type { WorkoutListItem } from './commands-workouts';
import {
  commitWatched,
  getData,
  getState,
  newId,
  nowISO,
  queueStoreAction,
  useDataSelector,
} from './store';

/**
 * Spec 0148, REQ-011: „Training starten“: a new training of mine for today, returned; nothing runs.
 * Spec 0142, REQ-005: with the exercises of a Vorlage or of „Wie letztes Mal“ as open sets.
 * Works offline.
 */
export function startTraining(input: {
  sportKey: string;
  name: string | null;
  /** Spec 0136, REQ-007: the calendar entry it starts at. */
  link?: WorkoutLinkFields;
  /** Spec 0142: the exercises with their values; they get new ids. */
  exercises?: readonly WorkoutExercise[];
}): Workout {
  const state = getState();
  if (!isSportKey(input.sportKey)) throw new Error('Unbekannte Sportart.');
  const workout = WorkoutSchema.parse({
    ...newWorkout({
      id: newId(),
      householdId: state.activeHouseholdId,
      memberId: state.currentMemberId,
      sportKey: input.sportKey,
      name: input.name,
      date: state.today,
      now: nowISO(),
      link: input.link,
    }),
    ...(input.exercises ? { exercises: planExercises(input.exercises, newId) } : {}),
    // As the device shows it until the server's answer sets it (Entscheidung 19).
    updatedBy: null,
  });
  queueStoreAction({ kind: 'saveWorkout', householdId: workout.householdId, workout });
  return workout;
}

const queueWorkout = (workout: Workout) =>
  queueStoreAction({ kind: 'saveWorkout', householdId: workout.householdId, workout });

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
  // Spec 0148, REQ-001: the status follows the content.
  const workout = WorkoutSchema.parse({ ...settleStatus(changed), editedAt: nowISO() });
  // Spec 0143, REQ-005: the plans planned along with mine follow my change (each checked before
  // anything is queued, so a refused follower stops nothing halfway).
  const followers = getData().workouts.flatMap((follower) => {
    const followed = followPlan({
      before: current,
      after: workout,
      follower,
      workouts: getData().workouts,
      newId,
    });
    return followed ? [WorkoutSchema.parse({ ...followed, editedAt: workout.editedAt })] : [];
  });
  queueStoreAction({ kind: 'saveWorkout', householdId: workout.householdId, workout });
  for (const follower of followers) queueWorkout(follower);
  return workout;
}

/**
 * Spec 0140, REQ-002: a planned training of a member, without exercises yet; its page adds them.
 * Works offline. Throws before anything is queued for an unknown sport, a person outside the
 * household or a day more than a year ahead (AC-002). Spec 0142, REQ-004: with the exercises of a
 * Vorlage or of „Wie letztes Mal“ (new ids, values as open sets).
 */
export function planTraining(input: {
  sportKey: string;
  name: string | null;
  date: ISODate;
  memberId: string;
  link?: WorkoutLinkFields;
  exercises?: readonly WorkoutExercise[];
  /**
   * Spec 0143, REQ-004 „Auch für Nadja“: these members get their own plan as a copy, all in one
   * group; their plans follow this one (REQ-005).
   */
  alsoFor?: readonly string[];
}): Workout {
  const state = getState();
  const members = getData().household.memberIds;
  if (!isSportKey(input.sportKey)) throw new Error('Unbekannte Sportart.');
  const others = (input.alsoFor ?? []).filter((id) => id !== input.memberId);
  if (![input.memberId, ...others].every((id) => members.includes(id))) {
    throw new Error('Diese Person gehört nicht zum Haushalt.');
  }
  const problem = planDateProblem(input.date, state.today);
  if (problem) throw new Error(problem);
  const workout = WorkoutSchema.parse({
    ...newWorkout({
      id: newId(),
      householdId: state.activeHouseholdId,
      memberId: input.memberId,
      sportKey: input.sportKey,
      name: input.name,
      date: input.date,
      now: nowISO(),
      link: input.link,
    }),
    ...(input.exercises ? { exercises: planExercises(input.exercises, newId) } : {}),
    updatedBy: null,
  });
  // Entscheidung 16: the plan's id is the group; the plan itself carries none.
  const copies = others.map((memberId) =>
    WorkoutSchema.parse({
      ...copyWorkoutFor({
        source: workout,
        memberId,
        workouts: getData().workouts,
        id: newId(),
        date: workout.date,
        now: workout.editedAt,
        newId,
        groupId: workout.id,
      }),
      updatedBy: null,
    }),
  );
  queueWorkout(workout);
  for (const copy of copies) queueWorkout(copy);
  return workout;
}

/**
 * Spec 0140, REQ-003; spec 0148: takes up my planned training today (it moves to today, nothing
 * runs) and returns it. Someone else's plan is refused (AC-012). Works offline.
 */
export function startPlannedTraining(id: string): Workout | undefined {
  const state = getState();
  const plan = getData().workouts.find((workout) => workout.id === id);
  if (!plan) return undefined;
  if (plan.memberId !== state.currentMemberId) {
    throw new Error('Nur eigene Trainings lassen sich starten.');
  }
  return changeTraining(id, (workout) => startPlannedWorkout(workout, state.today)) ?? plan;
}

/**
 * Spec 0150, REQ-009 „Auf heute verschieben“: a plan whose day passed moves to today without its
 * Termin; any member's (every member may change every training, spec 0111). undefined for an
 * unknown id or a training that is not planned. Works offline.
 */
export function moveTrainingToToday(id: string): Workout | undefined {
  const plan = getData().workouts.find((workout) => workout.id === id);
  if (!plan || plan.status !== 'planned') return undefined;
  return changeTraining(id, (workout) => startPlannedWorkout(workout, getState().today));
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

/**
 * Spec 0136, REQ-008: hangs the training at an entry or Termin (or takes it off with all null).
 * A change of the document like any other: offline too, through the queue.
 */
export function linkTraining(id: string, link: WorkoutLinkFields): Workout | undefined {
  return changeTraining(id, (workout) =>
    workout.planEntryId === link.planEntryId &&
    workout.seriesId === link.seriesId &&
    workout.occurrenceDate === link.occurrenceDate
      ? workout
      : { ...workout, ...link },
  );
}

/**
 * Spec 0136, REQ-008 „Neu eintragen“: a new entry of the activity on the training's day, with the
 * Tageszeit and Uhrzeit of its start and its person as „dabei“ (Entscheidung 14), then the
 * training hangs at it. Online only (an entry is an online write); the training is linked only
 * once the server has the entry, so save_workout finds it (Entscheidung 13). Resolves with the
 * entry's id.
 */
export async function planTrainingEntry(workoutId: string, activityId: Id): Promise<Id> {
  const data = getData();
  const workout = data.workouts.find((candidate) => candidate.id === workoutId);
  if (!workout) throw new Error('Dieses Training gibt es nicht mehr.');
  if (workout.memberId === null) {
    throw new Error('Ehemaliges Mitglied: Das Training kann nur gelöscht werden.');
  }
  const startsAt = startTimeOfDay(firstDoneAt(workout), data.household.timeZone);
  const slot = slotForStartTime(data.household.mealSlots, startsAt ?? '18:00');
  if (!slot) throw new Error('Der Haushalt hat keine Tageszeit.');
  const entryId = await commitWatched(() =>
    addPlanEntry({
      date: workout.date,
      slotId: slot.id,
      kind: 'activity',
      activityId,
      ...(startsAt === undefined ? {} : { startsAt }),
      eaterIds: [workout.memberId ?? ''],
    }),
  );
  linkTraining(workoutId, { planEntryId: entryId, seriesId: null, occurrenceDate: null });
  return entryId;
}

/** Spec 0136, REQ-001: every training at an entry or Termin, with its queue mark, newest first. */
export function useWorkoutsAtEntry(entry: MealPlanEntry | undefined): WorkoutListItem[] {
  const workouts = useDataSelector((data) => data.workouts);
  const marks = useDataSelector((data) => data.workoutSync);
  const series = useDataSelector((data) => data.activitySeries);
  const exceptions = useDataSelector((data) => data.activitySeriesExceptions);
  return useMemo(
    () =>
      entry
        ? workoutsAtEntry(entry, workouts, { series, exceptions }).map((workout) => ({
            ...workout,
            sync: marks[workout.id] ?? 'saved',
          }))
        : [],
    [entry, workouts, marks, series, exceptions],
  );
}

/** Spec 0136, REQ-009: the trainings at entries and Termine of an activity, newest first. */
export function useWorkoutsAtActivity(activityId: Id | undefined): WorkoutListItem[] {
  const workouts = useDataSelector((data) => data.workouts);
  const marks = useDataSelector((data) => data.workoutSync);
  const entries = useDataSelector((data) => data.planEntries);
  const series = useDataSelector((data) => data.activitySeries);
  return useMemo(
    () =>
      activityId
        ? workoutsAtActivity(activityId, workouts, { entries, series }).map((workout) => ({
            ...workout,
            sync: marks[workout.id] ?? 'saved',
          }))
        : [],
    [activityId, workouts, marks, entries, series],
  );
}
