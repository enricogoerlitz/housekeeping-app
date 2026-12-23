// „Training starten“ (spec 0150): one sheet for starting today, planning ahead and entering a past
// day, what it offers to build on, the plans whose day passed and the calendar of Sport. Pure.
import type { Activity, ActivityKind, Id, ISODate, MealPlanEntry } from '../types';
import { activityIconOf } from '../activity-kinds';
import { choreDayLabel } from '../chore-schedule';
import { joinNames } from '../calendar';
import { addDays, weekdayShort } from '../dates';
import { normalizeText } from '../text';
import { PLAN_DAYS_AHEAD, type Workout, type WorkoutExercise } from '../workouts';
import { isSportActivity } from './calendar-link';
import { isMissedPlan } from './phase';
import { isEarlier } from './training';

// --- The day and the button (REQ-001) ------------------------------------------------------------

export type StartDay = 'today' | 'future' | 'past';

export function startDay(date: ISODate, today: ISODate): StartDay {
  if (date === today) return 'today';
  return date > today ? 'future' : 'past';
}

/**
 * AC-001 (Entscheidung 3): „Starten“ today, „Planen“ ahead, „Eintragen“ for a past day; a plan of
 * another day is opened, not copied.
 */
export function startActionLabel(
  date: ISODate,
  today: ISODate,
  fromPlan: boolean,
): 'Starten' | 'Planen' | 'Eintragen' | 'Öffnen' {
  const day = startDay(date, today);
  if (day === 'today') return 'Starten';
  if (fromPlan) return 'Öffnen';
  return day === 'future' ? 'Planen' : 'Eintragen';
}

/** How far back a past training can be entered (REQ-001). */
export const START_PAST_DAYS = 366;

/**
 * AC-017: the days the sheet takes – a year back to a year ahead (`PLAN_DAYS_AHEAD`, which the
 * commands check too). The calendar offers no other day.
 */
export function isStartDay(date: ISODate, today: ISODate): boolean {
  return date >= addDays(today, -START_PAST_DAYS) && date <= addDays(today, PLAN_DAYS_AHEAD);
}

/**
 * Spec 0200, REQ-014 (SA11-17): the named days of every Sport sheet with a day: „Heute · Morgen“,
 * „Gestern“ only where a past day is entered (`past`), and a `suggested` day of its own when it is
 * none of them. „Datum …“ follows in the sheet.
 */
export function sportQuickDays(
  today: ISODate,
  options: { past: boolean; suggested?: ISODate },
): { date: ISODate; label: string }[] {
  const days = [
    { date: today, label: 'Heute' },
    { date: addDays(today, 1), label: 'Morgen' },
    ...(options.past ? [{ date: addDays(today, -1), label: 'Gestern' }] : []),
  ];
  const { suggested } = options;
  return suggested === undefined || days.some((day) => day.date === suggested)
    ? days
    : [...days, { date: suggested, label: choreDayLabel(suggested, today) }];
}

/**
 * Spec 0200, REQ-010 (SH11-02): the Sportart `memberId` did last (spec 0150, AC-004); `workouts`
 * newest first, as the cache lists them. A plan does not count.
 */
export function lastSportKey(
  workouts: readonly Pick<Workout, 'memberId' | 'status' | 'sportKey'>[],
  memberId: Id | undefined,
): string | undefined {
  if (memberId === undefined) return undefined;
  return workouts.find((workout) => workout.memberId === memberId && workout.status === 'done')
    ?.sportKey;
}

/**
 * Spec 0200, REQ-011 (SH11-11): a default that stays while what it was chosen for (`key`: person,
 * day, Sportart) stays, so a plan arriving from another device does not rebuild the sheet.
 */
export function holdDefault<T>(
  held: { key: string; value: T } | undefined,
  key: string,
  value: T,
): { key: string; value: T } {
  return held && held.key === key ? held : { key, value };
}

/** How many Sportarten the sheet shows on a phone before „Mehr …“ (REQ-001). */
export const START_SPORTS_SHOWN = 6;

/** AC-004: the first `limit` keys, and the chosen one when it lies further back. */
export function compactSportKeys(
  keys: readonly string[],
  chosen: string | undefined,
  limit = START_SPORTS_SHOWN,
): string[] {
  const shown = keys.slice(0, limit);
  return chosen !== undefined && keys.includes(chosen) && !shown.includes(chosen)
    ? [...shown, chosen]
    : shown;
}

// --- Womit (REQ-002) ------------------------------------------------------------------------------

const byDay = <T extends Workout>(a: T, b: T) =>
  a.date.localeCompare(b.date) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * AC-007: the person's plans of the day; today also those whose day passed without being done
 * (spec 0155: not a training entered afterwards), earliest first.
 */
export function dayPlans<T extends Workout>(
  workouts: readonly T[],
  memberId: Id | undefined,
  date: ISODate,
  today: ISODate,
): T[] {
  return workouts
    .filter(
      (workout) =>
        workout.status === 'planned' &&
        workout.memberId !== null &&
        workout.memberId === memberId &&
        (workout.date === date ||
          (date === today && workout.date < today && isMissedPlan(workout, today))),
    )
    .sort(byDay);
}

/** How many earlier trainings stand before „Alle früheren …“ (AC-008). */
export const EARLIER_SHOWN = 3;

/** The name a training is grouped by; one without a name is grouped with its sport. */
const titleKey = (workout: Workout) =>
  workout.name === null ? `\u0000${workout.sportKey}` : normalizeText(workout.name);

/**
 * AC-005, AC-008: the person's done trainings of the sport with exercises, the newest per name,
 * newest first.
 */
export function earlierTrainings<T extends Workout>(
  workouts: readonly T[],
  input: {
    memberId: Id | undefined;
    sportKey: string;
    /** Spec 0170, AC-014 (SP-16): only trainings up to the new one's day. */
    until?: ISODate;
  },
): T[] {
  const newest = new Map<string, T>();
  for (const workout of workouts) {
    if (workout.status !== 'done' || workout.memberId === null) continue;
    if (input.until !== undefined && workout.date > input.until) continue;
    if (workout.memberId !== input.memberId || workout.sportKey !== input.sportKey) continue;
    if (workout.exercises.length === 0) continue;
    const key = titleKey(workout);
    const before = newest.get(key);
    if (!before || isEarlier(before, workout)) newest.set(key, workout);
  }
  return [...newest.values()].sort((a, b) => (isEarlier(a, b) ? 1 : isEarlier(b, a) ? -1 : 0));
}

/** What „Womit“ chooses (REQ-002). */
export type StartChoice =
  { kind: 'plan'; id: Id } | { kind: 'earlier'; id: Id } | { kind: 'empty' };

/**
 * Spec 0155, AC-016, AC-017: preselected is the day's plan, else the last earlier training of the
 * Sportart (`earlier` newest first), else „Leer“.
 */
export function defaultStartChoice(
  plans: readonly { id: Id }[],
  earlier: readonly { id: Id }[],
): StartChoice {
  if (plans[0]) return { kind: 'plan', id: plans[0].id };
  if (earlier[0]) return { kind: 'earlier', id: earlier[0].id };
  return { kind: 'empty' };
}

// --- Nicht gemacht (REQ-009) ----------------------------------------------------------------------

/**
 * AC-021, AC-023: plans of the people shown whose day is over without a tick, newest first; spec
 * 0155, Entscheidung 1: one entered after its day is no missed plan.
 */
export function missedPlans<T extends Workout>(
  workouts: readonly T[],
  shown: readonly Id[],
  today: ISODate,
): T[] {
  return workouts
    .filter(
      (workout) =>
        isMissedPlan(workout, today) &&
        workout.memberId !== null &&
        shown.includes(workout.memberId),
    )
    .sort((a, b) => byDay(b, a));
}

/** AC-021: „Oberkörper (Di)“; a plan of last week or earlier names its day „(Di 8.12.)“. */
export function missedLabel(title: string, date: ISODate, today: ISODate): string {
  const weekday = weekdayShort(date);
  const day = date > addDays(today, -7) ? weekday : `${weekday} ${dayMonth(date)}`;
  return `${title} (${day})`;
}

const dayMonth = (date: ISODate) => `${Number(date.slice(8, 10))}.${Number(date.slice(5, 7))}.`;

// --- Nächstes Mal planen (REQ-008) ----------------------------------------------------------------

/**
 * AC-019: the day „Nächstes Mal planen“ offers: the series' next Termin, else a week after the later
 * of today and the training's day.
 */
export function nextTimeDay(
  workout: Pick<Workout, 'date'>,
  today: ISODate,
  seriesDay: ISODate | undefined,
): ISODate {
  if (seriesDay !== undefined && seriesDay > today) return seriesDay;
  return addDays(workout.date > today ? workout.date : today, 7);
}

/**
 * Spec 0155, AC-021: what „Nächstes Mal planen“ copies: per exercise only its ticked sets; an
 * exercise without a tick with all its sets (it was planned and stays so).
 */
export function nextTimeExercises(workout: Pick<Workout, 'exercises'>): WorkoutExercise[] {
  return workout.exercises.map((exercise) => {
    const ticked = exercise.sets.filter((set) => set.doneAt !== undefined);
    return ticked.length > 0 ? { ...exercise, sets: ticked } : exercise;
  });
}

const exerciseCount = (n: number) => (n === 1 ? '1 Übung' : `${n} Übungen`);

/**
 * Spec 0201, REQ-007 (SH11-04): what „Nächstes Mal planen“ says it brings: alone the exercises
 * (unchanged), together the people, each with her own values.
 */
export function nextTimeSummary(parts: readonly { name: string; exercises: number }[]): string {
  const [only] = parts;
  if (parts.length === 1 && only) {
    return only.exercises > 0
      ? `${exerciseCount(only.exercises)} · dieselben Werte, offen zum Abhaken`
      : 'Ohne Übungen';
  }
  const counts = new Set(parts.map((part) => part.exercises));
  const [same] = counts;
  if (counts.size === 1 && same !== undefined) {
    const people = joinNames(parts.map((part) => part.name));
    return same === 0
      ? `Für ${people} · ohne Übungen`
      : `Für ${people} · je ${exerciseCount(same)}, eigene Werte`;
  }
  return `Für ${joinNames(parts.map((part) => `${part.name} (${exerciseCount(part.exercises)})`))} · eigene Werte`;
}

// --- Kalender (REQ-006) ---------------------------------------------------------------------------

/** AC-015 (Entscheidung 9): an activity with a Sportart, or with the dumbbell (own or its kind's). */
export function isSportCalendarActivity(
  activity: Pick<Activity, 'sportKeys' | 'icon' | 'kindId'> | undefined,
  kindsById: Readonly<Record<Id, ActivityKind | undefined>>,
): boolean {
  if (!activity) return false;
  return isSportActivity(activity) || activityIconOf(activity, kindsById) === 'dumbbell';
}

/** AC-015: an entry of such an activity. */
export function isSportCalendarEntry(
  entry: Pick<MealPlanEntry, 'kind' | 'activityId'>,
  activitiesById: Readonly<Record<Id, Activity | undefined>>,
  kindsById: Readonly<Record<Id, ActivityKind | undefined>>,
): boolean {
  return (
    entry.kind === 'activity' &&
    entry.activityId !== undefined &&
    isSportCalendarActivity(activitiesById[entry.activityId], kindsById)
  );
}
