// The Trainingsmodus (spec 0132, REQ-013): every tap changes the training as the pure functions of
// core do and saves the whole document through the offline queue (ADR-0024), online and offline
// alike. Each change builds on the training as this device shows it (with its waiting entries), so
// no tap is lost; the queue keeps one entry per training.
import {
  copyWorkoutFor,
  finishWorkout,
  followPlan,
  workoutGroupKey,
  isSportKey,
  partnerFinishDurationS,
  planDateProblem,
  planExercises,
  planNextWorkout,
  planWorkout,
  runningWorkoutOf,
  slotForStartTime,
  startPlannedWorkout,
  startTimeOfDay,
  startWorkout,
  workoutsAtActivity,
  workoutsAtEntry,
  WorkoutSchema,
  type Id,
  type ISODate,
  type MealPlanEntry,
  type NextSuggestion,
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
  useAppSelector,
  useDataSelector,
} from './store';

/**
 * REQ-001: starts a training of mine, running from now, and returns it; with a running training of
 * mine already (AC-002) that one, and nothing is added. Works offline. Spec 0142, REQ-005: with the
 * exercises of a Vorlage or of „Wie letztes Mal“ it starts as a planned training would (0140): each
 * Soll-Satz open with its Soll as value (Entscheidung 9).
 */
export function startTraining(input: {
  sportKey: string;
  name: string | null;
  /** Spec 0136, REQ-007: the calendar entry it starts at. */
  link?: WorkoutLinkFields;
  /** Spec 0142: the exercises with their Soll; they get new ids. */
  exercises?: readonly WorkoutExercise[];
}): Workout {
  const state = getState();
  const data = getData();
  const running = runningWorkoutOf(data.workouts, state.currentMemberId);
  if (running) return running;
  if (!isSportKey(input.sportKey)) throw new Error('Unbekannte Sportart.');
  const fields = {
    id: newId(),
    householdId: state.activeHouseholdId,
    memberId: state.currentMemberId,
    sportKey: input.sportKey,
    name: input.name,
    date: state.today,
    now: nowISO(),
    link: input.link,
  };
  const workout = WorkoutSchema.parse({
    ...(input.exercises
      ? startPlannedWorkout(
          { ...planWorkout(fields), exercises: planExercises(input.exercises, newId) },
          { now: fields.now, today: state.today },
        )
      : startWorkout(fields)),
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
  const workout = WorkoutSchema.parse({ ...changed, editedAt: nowISO() });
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
 * Vorlage or of „Wie letztes Mal“ (new ids, only the Soll).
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
    ...planWorkout({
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
        status: 'planned',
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
 * Spec 0140, REQ-003: starts my planned training from now and returns it; with a running training
 * of mine already that one, and the plan stays planned (AC-011). Someone else's plan is refused
 * (AC-012). Works offline.
 */
export function startPlannedTraining(id: string): Workout | undefined {
  const state = getState();
  const data = getData();
  const plan = data.workouts.find((workout) => workout.id === id);
  if (!plan) return undefined;
  if (plan.memberId !== state.currentMemberId) {
    throw new Error('Nur eigene Trainings lassen sich starten.');
  }
  const running = runningWorkoutOf(data.workouts, state.currentMemberId);
  if (running) return running;
  if (plan.status !== 'planned') return plan;
  return changeTraining(id, (workout) =>
    startPlannedWorkout(workout, { now: nowISO(), today: state.today }),
  );
}

/**
 * Spec 0140, REQ-009: „Speichern“ of „Fertig“: the training is finished, and with `next` a second
 * training is planned with the suggestions as Soll. Two documents, each through the offline queue
 * (concept, section 15); the plan is checked before anything is queued, so nothing stops halfway.
 */
export function finishTrainingAndPlan(
  id: string,
  values: {
    durationS: number;
    note: string | null;
    /** Spec 0139: the Strecke of „Fertig“; absent leaves the training's. */
    track?: Workout['track'];
    next?: { date: ISODate; link: WorkoutLinkFields; suggestions: readonly NextSuggestion[] };
    /**
     * Spec 0143, REQ-009: running trainings of the group that end too, each with its own duration
     * up to its last set and its own note.
     */
    partners?: readonly string[];
  },
): { finished?: Workout; planned?: Workout } {
  const current = getData().workouts.find((workout) => workout.id === id);
  if (!current) return {};
  let planned: Workout | undefined;
  if (values.next) {
    const problem = planDateProblem(values.next.date, getState().today);
    if (problem) throw new Error(problem);
    planned = WorkoutSchema.parse({
      ...planNextWorkout({
        from: current,
        suggestions: values.next.suggestions,
        id: newId(),
        date: values.next.date,
        link: values.next.link,
        now: nowISO(),
        newId,
      }),
      updatedBy: null,
    });
  }
  const finished = changeTraining(id, (workout) =>
    finishWorkout(workout, {
      durationS: values.durationS,
      note: values.note,
      ...(values.track === undefined ? {} : { track: values.track }),
    }),
  );
  if (planned) queueWorkout(planned);
  const now = Date.parse(nowISO());
  for (const partnerId of values.partners ?? []) {
    const partner = getData().workouts.find((workout) => workout.id === partnerId);
    if (!partner || partner.status !== 'running' || partner.memberId === null) continue;
    if (workoutGroupKey(partner) !== workoutGroupKey(current)) continue;
    changeTraining(partnerId, (workout) =>
      finishWorkout(workout, {
        durationS: partnerFinishDurationS(workout, now),
        note: workout.note,
      }),
    );
  }
  return { finished, planned };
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
  const startsAt = startTimeOfDay(workout.startedAt, data.household.timeZone);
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
