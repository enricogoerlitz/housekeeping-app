// Spec 0235 „Vorlage auf mehrere Tage einplanen“: one plan per chosen day and person, each made by
// the command of a single day, so it gets the same values. The new Termine go first, all in one
// apply_changes call (an online write); the trainings follow through the offline queue (ADR-0024),
// since save_workout drops a link to an entry the server does not know (spec 0136, Entscheidung 13).
import {
  changedSince,
  dayIsPlanned,
  hasLink,
  linkedEntry,
  PLAN_DAYS_LIMIT_TEXT,
  PLAN_DAYS_MAX,
  planThere,
  slotForStartTime,
  type Id,
  type ISODate,
  type TimeOfDay,
  type Workout,
  type WorkoutExercise,
  type WorkoutLinkFields,
} from '@housekeeping/core';

import { pullQuietly } from './backend';
import { createActivity } from './commands-activities';
import { addPlanEntry, removePlanEntry } from './commands-plan';
import {
  addTrainingPartnerWithUndo,
  copyTraining,
  planNextTimeTogether,
  refreshBriefly,
  undoJoin,
  type JoinUndo,
} from './commands-together';
import { adoptSportKey, checkTrainingPlan, planTraining } from './commands-training';
import { terminOfOnly } from './commands-training-termin';
import { deleteWorkout } from './commands-workouts';
import { commit, commitWatched, getData, getState, isOffline, OfflineError } from './store';

/** A chosen day: at the Termin of `link`, else at a new one (from `startsAt`). */
export interface PlanDay {
  date: ISODate;
  link?: WorkoutLinkFields;
  startsAt?: TimeOfDay;
}

/** What one day got; `undo` parts of a join to a training that was there before. */
interface DayParts {
  created: Workout[];
  joined?: JoinUndo[];
}

export interface PlannedDay {
  date: ISODate;
  created: Workout[];
  joined: JoinUndo[];
  /** The Termin made for it. */
  entryId?: Id;
}

export interface DaysPlanned {
  planned: PlannedDay[];
  /** AC-022: the days that did not work; trying again plans only them. */
  missing: ISODate[];
}

/** Whose plan it is and what it is called: what makes a day „steht schon im Plan“ (AC-012). */
export interface DaysPlan {
  sportKey: string;
  name: string | null;
  /** The person it is opened for first, then everyone who trains along. */
  memberIds: readonly Id[];
  /** Throws when what it copies is gone; asked again once the newest state is there. */
  check?: () => void;
  /** Makes the plans of one day, as for a single day. */
  make: (date: ISODate, link: WorkoutLinkFields) => DayParts;
}

/** „Training planen“ on several days: a new training, for `memberIds` after the first as „Gemeinsam“. */
export function newTrainingPlan(input: {
  sportKey: string;
  name: string | null;
  memberIds: readonly Id[];
  exercises?: readonly WorkoutExercise[];
}): DaysPlan {
  const { sportKey, name, memberIds, exercises } = input;
  return {
    sportKey,
    name,
    memberIds,
    make: (date, link) => {
      const [lead, ...others] = memberIds;
      if (lead === undefined) return { created: [] };
      // AC-016: mine is there already: only the others join it.
      const like = { date, sportKey, name, memberIds: [lead] };
      const there = getData().workouts.find(
        (workout) => workout.memberId === lead && planThere([workout], like).length > 0,
      );
      const own = there ?? planTraining({ sportKey, name, date, memberId: lead, link, exercises });
      const joined = others.map((other) => addTrainingPartnerWithUndo(own.id, other).undo);
      return {
        created: [
          ...(there ? [] : [own]),
          ...joined.flatMap((undo) => (undo.created ? [undo.created] : [])),
        ],
        // My own new training is deleted by „Rückgängig“, not only unlinked.
        joined: joined.filter((undo) => undo.linked !== undefined && there !== undefined),
      };
    },
  };
}

/** „Nächstes Mal planen“ on several days: a copy of each person's part. */
export function nextTimePlan(sourceIds: readonly Id[]): DaysPlan {
  const sources = getData().workouts.filter((workout) => sourceIds.includes(workout.id));
  const first = sources.find((workout) => workout.id === sourceIds[0]);
  if (!first) throw new Error('Dieses Training gibt es nicht mehr.');
  const { sportKey, name } = first;
  const people = sources.flatMap((workout) => (workout.memberId ? [workout.memberId] : []));
  return {
    sportKey,
    name,
    memberIds: people,
    check: () => assertThere(sources),
    make: (date, link) => {
      const there = planThere(getData().workouts, { date, sportKey, name, memberIds: people });
      const missing = sourceIds.filter((id) => {
        const memberId = sources.find((workout) => workout.id === id)?.memberId;
        return memberId != null && !there.includes(memberId);
      });
      return { created: planNextTimeTogether(missing, { date, link }) };
    },
  };
}

/** „Für mich kopieren“ and „Für Nadja kopieren“ on several days. */
export function copyPlan(source: Workout, memberId: Id): DaysPlan {
  return {
    sportKey: source.sportKey,
    name: source.name,
    memberIds: [memberId],
    check: () => assertThere([source]),
    make: (date, link) => ({
      created: [copyTraining(source.id, { date, start: false, memberId, link })],
    }),
  };
}

function assertThere(sources: readonly Workout[]): void {
  if (sources.some(({ id }) => !currentTraining(id))) {
    throw new Error('Dieses Training gibt es nicht mehr.');
  }
}

const uniqueDays = (days: readonly PlanDay[]) =>
  days.filter((day, index) => days.findIndex((other) => other.date === day.date) === index);

/** Whether the Termin of `link` is still there on `date`. */
function terminThere(date: ISODate, link: WorkoutLinkFields): boolean {
  const data = getData();
  const at = { ...link, status: 'planned' as const, date };
  const entry = linkedEntry(at, {
    entries: data.planEntries,
    series: data.activitySeries,
    exceptions: data.activitySeriesExceptions,
  });
  return entry?.date === date;
}

/**
 * REQ-004, REQ-005: plans every day of `days` that does not have the plan yet. Everything is checked
 * before anything is written; the new Termine are one change, so all or none; a refusal throws and
 * nothing is planned (AC-021). A day whose Termin is gone comes back in `missing`. Offline only days
 * with a Termin (REQ-006).
 */
export async function planOnDays(
  days: readonly PlanDay[],
  plan: DaysPlan,
  newEntry: {
    activityId?: Id;
    newActivity?: { name: string; sportKeys: string[] };
  } = {},
): Promise<DaysPlanned> {
  const { today, activeHouseholdId, currentMemberId } = getState();
  const assertSameSession = () => {
    const now = getState();
    if (now.activeHouseholdId !== activeHouseholdId || now.currentMemberId !== currentMemberId) {
      throw new Error('Der Haushalt wurde gewechselt – es fehlen noch Trainings.');
    }
  };
  if (plan.memberIds.length === 0) throw new Error('Für wen soll das Training sein?');
  if (days.length > PLAN_DAYS_MAX) throw new Error(PLAN_DAYS_LIMIT_TEXT);
  const check = () => {
    plan.check?.();
    for (const { date } of days) {
      if (date < today) throw new Error('Mehrere Tage gehen erst ab heute.');
      for (const memberId of plan.memberIds) {
        checkTrainingPlan({ sportKey: plan.sportKey, date, memberId });
      }
    }
  };
  check();
  if (isOffline() && days.some((day) => day.link === undefined)) throw new OfflineError();
  if (!isOffline()) {
    // What the other person did this very moment: the same pair (Entscheidung 11), a deleted source,
    // a member gone. Checked again, so no Termin is written for a plan that cannot be made.
    await refreshBriefly();
    assertSameSession();
    check();
  }
  const open = uniqueDays(days).filter(
    ({ date, link }) =>
      !dayIsPlanned(getData().workouts, {
        memberIds: plan.memberIds,
        date,
        sportKey: plan.sportKey,
        name: plan.name,
        link,
      }),
  );
  const entryIds = await addTermine(
    open.filter((day) => day.link === undefined),
    plan,
    newEntry,
  );
  assertSameSession();

  const result: DaysPlanned = { planned: [], missing: [] };
  for (const { date, link: chosen } of open) {
    const entryId = entryIds.get(date);
    const link: WorkoutLinkFields | undefined =
      chosen ??
      (entryId === undefined
        ? undefined
        : { planEntryId: entryId, seriesId: null, occurrenceDate: null });
    const before = new Set(getData().workouts.map(({ id }) => id));
    try {
      if (!link || !hasLink(link) || !terminThere(date, link)) throw new Error('Termin weg');
      const { created, joined = [] } = plan.make(date, link);
      result.planned.push({
        date,
        // As they stand after every join of the day, what „Rückgängig“ compares with.
        created: created.map((workout) => currentTraining(workout.id) ?? workout),
        joined,
        ...(entryId === undefined ? {} : { entryId }),
      });
    } catch {
      // Missing means nothing of the day is there: a half pair and its Termin go again.
      const created = getData().workouts.filter(({ id }) => !before.has(id));
      takeBack([{ date, created, joined: [], ...(entryId === undefined ? {} : { entryId }) }]);
      result.missing.push(date);
    }
  }
  return result;
}

const currentTraining = (id: Id) => getData().workouts.find((workout) => workout.id === id);

/** The new Termine of the days, one change; resolves with their ids once the server has them. */
async function addTermine(
  days: readonly PlanDay[],
  plan: DaysPlan,
  target: { activityId?: Id; newActivity?: { name: string; sportKeys: string[] } },
): Promise<Map<ISODate, Id>> {
  if (days.length === 0) return new Map();
  const { mealSlots } = getData().household;
  const { newActivity } = target;
  if (target.activityId === undefined && newActivity === undefined) {
    throw new Error('Wähl eine Aktivität');
  }
  return commitWatched(() =>
    commit({ path: 'diff' }, () => {
      const activityId =
        target.activityId ??
        createActivity({ name: newActivity?.name ?? '', sportKeys: newActivity?.sportKeys });
      if (target.activityId !== undefined) adoptSportKey(activityId, plan.sportKey);
      return new Map(
        days.map(({ date, startsAt }) => {
          const slot = slotForStartTime(mealSlots, startsAt ?? '18:00');
          if (!slot) throw new Error('Der Haushalt hat keine Tageszeit.');
          const entryId = addPlanEntry({
            date,
            slotId: slot.id,
            kind: 'activity',
            activityId,
            ...(startsAt === undefined ? {} : { startsAt }),
            eaterIds: [...plan.memberIds],
          });
          return [date, entryId] as const;
        }),
      );
    }),
  );
}

/**
 * „Rückgängig“ for everything at once (AC-017): the plans it made and the Termine it wrote go. What
 * somebody changed, moved or trained since stays with its Termin (AC-018), also when this device did
 * not know it yet: with network it asks for the newest state first and undoes nothing without it.
 * Returns how many stay. Offline refused when a Termin would have to go (AC-027).
 */
export async function undoPlannedDays(planned: readonly PlannedDay[]): Promise<number> {
  if (isOffline()) {
    if (planned.some((day) => day.entryId !== undefined)) throw new OfflineError();
    return takeBack(planned);
  }
  const { activeHouseholdId, currentMemberId } = getState();
  if (!(await pullQuietly())) throw new Error('Kein Abgleich möglich.');
  const now = getState();
  if (now.activeHouseholdId !== activeHouseholdId || now.currentMemberId !== currentMemberId) {
    throw new Error('Der Haushalt wurde gewechselt.');
  }
  // A refused change rejects, so the notice offers it again.
  return commitWatched(() => takeBack(planned));
}

/** What the server lets one `apply_changes` delete. */
const MAX_DELETES = 20;

/** Removes what is still as it was made; returns how many trainings stay. */
function takeBack(planned: readonly PlannedDay[]): number {
  const me = getState().currentMemberId;
  let kept = 0;
  const lonely: Id[] = [];
  for (const { created, joined, entryId } of planned) {
    // Newest first: each holds the training as it was before that join.
    for (const undo of [...joined].reverse()) undoJoin({ linked: undo.linked });
    const gone: Workout[] = [];
    for (const workout of created) {
      const now = currentTraining(workout.id);
      // Deleted meanwhile: nothing left to do.
      if (!now) gone.push(workout);
      else if (now.status !== 'planned' || changedSince(workout, now, me)) kept += 1;
      else {
        deleteWorkout(workout.id, { onlyPlanned: true });
        gone.push(workout);
      }
    }
    if (entryId !== undefined && terminOfOnly(entryId, gone)) lonely.push(entryId);
  }
  // Offline a Termin stays; planning the day again uses it.
  if (lonely.length > 0 && !isOffline()) {
    for (let start = 0; start < lonely.length; start += MAX_DELETES) {
      const part = lonely.slice(start, start + MAX_DELETES);
      commit({ path: 'diff', maxDeletes: { meal_plan_entries: part.length } }, () => {
        for (const entryId of part) removePlanEntry(entryId);
      });
    }
  }
  return kept;
}
