// Spec 0235 „Vorlage auf mehrere Tage einplanen“: the days tapped in the month, what each of them
// gets (a Termin that is there, a new one, nothing) and the words for it. Pure.
import { choreDayLabel } from '../chore-schedule';
import { addDays, isoWeekday, startOfWeek } from '../dates';
import { normalizeText } from '../text';
import type { Id, ISODate, MealPlanEntry, TimeOfDay } from '../types';
import type { Workout } from '../workouts';
import { entryChoiceDefault, NEW_ENTRY, NO_ENTRY, type WorkoutLinkFields } from './calendar-link';
import { groupPartners, sharedTrainingAt } from './together';

/** Entscheidung 7: more at once is rather an accident. */
export const PLAN_DAYS_MAX = 40;
export const PLAN_DAYS_LIMIT_TEXT = `Höchstens ${PLAN_DAYS_MAX} Tage auf einmal`;

/** REQ-002: how long the tapped days are repeated; 1 = only these days. */
export const PLAN_WEEKS = [1, 2, 4, 8] as const;

/**
 * The chosen days: the `pattern` tapped in the first week repeated for `weeks`, the days `added` and
 * `removed` one by one. Kept apart so another number of weeks does not lose them (AC-008).
 */
export interface DayPick {
  pattern: readonly ISODate[];
  weeks: number;
  added: readonly ISODate[];
  removed: readonly ISODate[];
}

export const NO_DAYS: DayPick = { pattern: [], weeks: 1, added: [], removed: [] };

/** The chosen days in order, none after `max`. */
export function pickedDays(pick: DayPick, max?: ISODate): ISODate[] {
  const repeated = pick.pattern.flatMap((date) =>
    Array.from({ length: pick.weeks }, (_, week) => addDays(date, 7 * week)),
  );
  return [...new Set([...repeated, ...pick.added])]
    .filter((date) => !pick.removed.includes(date) && (max === undefined || date <= max))
    .sort();
}

const without = (days: readonly ISODate[], date: ISODate) => days.filter((day) => day !== date);

/** A tap on a day (AC-002, AC-007). */
export function togglePickedDay(pick: DayPick, date: ISODate): DayPick {
  if (pickedDays(pick).includes(date)) {
    const next = {
      ...pick,
      pattern: without(pick.pattern, date),
      added: without(pick.added, date),
    };
    // Still there as a repeat of another day: then only this one goes.
    return pickedDays(next).includes(date) ? { ...next, removed: [...next.removed, date] } : next;
  }
  if (pick.removed.includes(date)) {
    const back = { ...pick, removed: without(pick.removed, date) };
    if (pickedDays(back).includes(date)) return back;
    return togglePickedDay(back, date);
  }
  const first = [...pick.pattern].sort()[0];
  const inPattern =
    pick.weeks === 1 || first === undefined || date <= addDays(startOfWeek(first), 6);
  return inPattern
    ? { ...pick, pattern: [...pick.pattern, date] }
    : { ...pick, added: [...pick.added, date] };
}

/** Takes single days out („Weglassen“, planned already), the rest of the pattern stays. */
export function leaveOutDays(pick: DayPick, days: readonly ISODate[]): DayPick {
  const chosen = pickedDays(pick).filter((date) => days.includes(date));
  return chosen.reduce<DayPick>((current, date) => {
    if (current.weeks > 1 && current.pattern.includes(date)) {
      return {
        ...current,
        added: without(current.added, date),
        removed: [...current.removed, date],
      };
    }
    return togglePickedDay(current, date);
  }, pick);
}

/**
 * REQ-002, AC-008: another number of weeks; what was changed by hand stays.
 */
export function withPlanWeeks(pick: DayPick, weeks: number): DayPick {
  return { ...pick, weeks };
}

/**
 * AC-012: which of `memberIds` have this training on the day already: one of the Sportart with the
 * name, or hers that is gone through together with the first person's (it may be called otherwise).
 */
export function planThere(
  workouts: readonly Workout[],
  plan: { memberIds: readonly Id[]; date: ISODate; sportKey: string; name: string | null },
): Id[] {
  const name = normalizeText(plan.name ?? '');
  const onDay = workouts.filter(
    (workout) => workout.date === plan.date && workout.sportKey === plan.sportKey,
  );
  const like = onDay.filter((workout) => normalizeText(workout.name ?? '') === name);
  const firsts = like.filter((workout) => workout.memberId === plan.memberIds[0]);
  const along = firsts.flatMap((workout) => groupPartners(workout, onDay));
  return plan.memberIds.filter((memberId) =>
    [...like, ...along].some((workout) => workout.memberId === memberId),
  );
}

/**
 * Whether the day needs nothing any more: everyone has the plan, or (spec 0230, REQ-001) they share
 * a training of this Sportart at the Termin of `link`, so no second pair appears there.
 */
export function dayIsPlanned(
  workouts: readonly Workout[],
  plan: Parameters<typeof planThere>[1] & { link?: WorkoutLinkFields },
): boolean {
  if (planThere(workouts, plan).length === plan.memberIds.length) return true;
  const [first] = plan.memberIds;
  if (plan.memberIds.length < 2 || first === undefined || plan.link === undefined) return false;
  const { date, sportKey, link } = plan;
  return sharedTrainingAt(workouts, { memberId: first, date, sportKey, link }) !== undefined;
}

/** REQ-003: the Termin of a chosen day. */
export type DayTermin =
  | { kind: 'use'; entry: MealPlanEntry }
  | { kind: 'new' }
  /** Several fit: the person chooses (AC-011). */
  | { kind: 'choose' }
  /** REQ-006: it would need a new one, and there is no network. */
  | { kind: 'offline' };

/** The rules of a single day (`entryChoiceDefault`), a choice by hand first while it is there. */
export function dayTermin(
  input: Parameters<typeof entryChoiceDefault>[0] & { picked?: string },
): DayTermin {
  const { candidates, picked } = input;
  const chosen =
    picked !== undefined &&
    (picked === NEW_ENTRY || candidates.some((entry) => entry.id === picked))
      ? picked
      : entryChoiceDefault(input);
  if (chosen === undefined) return { kind: 'choose' };
  if (chosen === NEW_ENTRY || chosen === NO_ENTRY) {
    return { kind: input.online ? 'new' : 'offline' };
  }
  const entry = candidates.find((candidate) => candidate.id === chosen);
  return entry ? { kind: 'use', entry } : { kind: 'choose' };
}

/**
 * AC-010: when a new Termin of the activity usually starts: as the newest one on the same weekday,
 * else as the newest at all; undefined when none had a time.
 */
export function usualStartTime(
  entries: readonly Pick<MealPlanEntry, 'activityId' | 'startsAt' | 'date'>[],
  activityId: Id | undefined,
  date: ISODate,
): TimeOfDay | undefined {
  let newest: { date: ISODate; time: TimeOfDay } | undefined;
  let sameWeekday: { date: ISODate; time: TimeOfDay } | undefined;
  for (const entry of entries) {
    if (activityId === undefined || entry.activityId !== activityId) continue;
    if (entry.date === null || entry.startsAt === undefined) continue;
    const found = { date: entry.date, time: entry.startsAt };
    if (!newest || found.date > newest.date) newest = found;
    if (isoWeekday(entry.date) !== isoWeekday(date)) continue;
    if (!sameWeekday || found.date > sameWeekday.date) sameWeekday = found;
  }
  return (sameWeekday ?? newest)?.time;
}

/** „Mo 4.1.“: always without the year; at most a year ahead a day and its weekday are enough. */
export const planDayLabel = (date: ISODate): string => choreDayLabel(date, date);

const dayCount = (n: number) => (n === 1 ? '1 Tag' : `${n} Tage`);

/** The line under the month: „8 Tage bis Fr 29.1. · 5 neue Termine · 1 steht schon im Plan“. */
export function planDaysSummary(counts: {
  days: number;
  fresh: number;
  planned: number;
  /** The last day, which may lie in a month not shown. */
  last?: ISODate;
}): string {
  if (counts.days === 0) return 'Tipp die Tage an, an denen du trainieren willst.';
  return [
    `${dayCount(counts.days)}${counts.days > 1 && counts.last ? ` bis ${planDayLabel(counts.last)}` : ''}`,
    counts.fresh === 0
      ? undefined
      : counts.fresh === 1
        ? '1 neuer Termin'
        : `${counts.fresh} neue Termine`,
    counts.planned === 0
      ? undefined
      : `${counts.planned} ${counts.planned === 1 ? 'steht' : 'stehen'} schon im Plan`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** AC-015, AC-016: „Push A: 8 Tage geplant, auch für Nadja“. */
export function daysPlannedText(title: string, days: number, others: readonly string[]): string {
  const along = others.length > 0 ? `, auch für ${others.join(' und ')}` : '';
  return `${title}: ${dayCount(days)} geplant${along}`;
}

/** AC-022: „6 Tage geplant. Es fehlen: Mo 18.1., Fr 22.1.“. */
export function daysMissingText(planned: number, missing: readonly ISODate[]): string {
  const days = missing.map(planDayLabel).join(', ');
  const done = planned === 0 ? 'Nichts geplant.' : `${dayCount(planned)} geplant.`;
  return `${done} Es ${missing.length === 1 ? 'fehlt' : 'fehlen'}: ${days}`;
}

/** AC-018: what „Rückgängig“ left. */
export function daysKeptText(kept: number): string {
  return kept === 1
    ? '1 Training bleibt, es wurde inzwischen geändert.'
    : `${kept} Trainings bleiben, sie wurden inzwischen geändert.`;
}
