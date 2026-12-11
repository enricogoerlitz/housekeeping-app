// „Training starten“ (spec 0150): one sheet for starting today, planning ahead and entering a past
// day, what it offers to build on, the plans whose day passed and the calendar of Sport. Pure.
import type { Activity, ActivityKind, Id, ISODate, MealPlanEntry } from '../types';
import { activityIconOf } from '../activity-kinds';
import { addDays, weekdayShort } from '../dates';
import { SPORT_TYPES } from '../sport-types';
import type { SportType } from '../sport-catalog';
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
  input: { memberId: Id | undefined; sportKey: string },
): T[] {
  const newest = new Map<string, T>();
  for (const workout of workouts) {
    if (workout.status !== 'done' || workout.memberId === null) continue;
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

/**
 * Spec 0155, Entscheidung 7: word starts that name a Sportart, beyond its own name. „McFit“, „Gym“
 * and „Fitness“ stand for Krafttraining.
 */
const SPORT_WORDS: Readonly<Record<string, readonly string[]>> = {
  strength: ['kraft', 'gym', 'fitness', 'mcfit', 'hantel'],
  cardio: ['kardio', 'cardio', 'crosstrainer', 'ergometer'],
  functional: ['functional', 'crossfit', 'hiit'],
  mat: ['matte', 'core', 'pilates'],
  mobility: ['mobility', 'dehnen', 'stretching', 'gymnastik'],
  running: ['lauf', 'jogg', 'running'],
  cycling: ['radfahr', 'fahrrad', 'radtour', 'rennrad', 'bike', 'mtb'],
  swimming: ['schwimm', 'swim'],
  hiking: ['wander'],
  walking: ['spazier'],
  bouldering: ['boulder'],
  climbing: ['kletter'],
  tennis: ['tennis'],
  table_tennis: ['tischtennis'],
  badminton: ['badminton'],
  yoga: ['yoga'],
  class: ['kurs'],
};

/**
 * Spec 0155, AC-018: the Sportarten a Termin's name points to, in the order they appear: a word
 * starting with a sport word above or with the name of one of the household's Sportarten (word
 * starts only, so „Tischtennis“ is not „Tennis“; the longest stem wins). None for „Kino“.
 */
export function sportKeysFromText(text: string, sportTypes: readonly SportType[] = []): string[] {
  const words = normalizeText(text)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 0);
  const stems: [string, string][] = [
    ...Object.entries(SPORT_WORDS).flatMap(([key, list]) =>
      list.map((stem): [string, string] => [key, stem]),
    ),
    ...[...SPORT_TYPES, ...sportTypes].flatMap((sport): [string, string][] => {
      const first = normalizeText(sport.name).split(/[^a-z0-9]+/)[0] ?? '';
      return first.length >= 4 ? [[sport.key, first.replace(/(en|n)$/, '')]] : [];
    }),
  ];
  const keys: string[] = [];
  for (const word of words) {
    // The longest stem wins: „Gymnastik“ is not „Gym“.
    let best: [string, string] | undefined;
    for (const candidate of stems) {
      if (word.startsWith(candidate[1]) && candidate[1].length > (best?.[1].length ?? 0)) {
        best = candidate;
      }
    }
    if (best && !keys.includes(best[0])) keys.push(best[0]);
  }
  return keys;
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

export interface SportCalendarDay<W extends Workout, E> {
  date: ISODate;
  entries: E[];
  /** Done ones first, then planned; within each by their order in `workouts`. */
  trainings: W[];
}

/**
 * AC-014, AC-016: per day the sport Termine (in the order given) and the trainings of the people
 * shown. `entries` carry their day; anything outside `dates` is left out.
 */
export function sportCalendarDays<W extends Workout, E extends { date: ISODate | null }>(
  dates: readonly ISODate[],
  workouts: readonly W[],
  entries: readonly E[],
  shown: readonly Id[],
): SportCalendarDay<W, E>[] {
  const days = new Map<ISODate, SportCalendarDay<W, E>>(
    dates.map((date) => [date, { date, entries: [], trainings: [] }]),
  );
  for (const entry of entries) {
    if (entry.date !== null) days.get(entry.date)?.entries.push(entry);
  }
  for (const workout of workouts) {
    if (workout.memberId === null || !shown.includes(workout.memberId)) continue;
    days.get(workout.date)?.trainings.push(workout);
  }
  for (const day of days.values()) {
    day.trainings = [
      ...day.trainings.filter((workout) => workout.status === 'done'),
      ...day.trainings.filter((workout) => workout.status === 'planned'),
    ];
  }
  return dates.map((date) => days.get(date) ?? { date, entries: [], trainings: [] });
}
