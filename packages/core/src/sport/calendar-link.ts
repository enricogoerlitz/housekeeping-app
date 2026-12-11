import { isSeriesDay, seriesPlanEntries } from '../activity-series';
import { startOfWeek, addDays } from '../dates';
import { matchMealSlot } from '../meal-slot-match';
import type {
  Activity,
  ActivitySeries,
  ActivitySeriesException,
  Id,
  ISODate,
  MealPlanEntry,
  TimeOfDay,
} from '../types';
import { workoutPerson, workoutTitle } from '../workout-labels';
import type { SportType } from '../sport-catalog';
import { sortWorkouts, type Workout } from '../workouts';

// Spec 0136 "Sport: Kalender und Aktivitäten": a training at a calendar entry, sport in the
// calendar, „Alle · Nur ich“ and the week. Pure; the app reads the cache and calls these.

/** The three link fields of a training's document (REQ-001). */
export interface WorkoutLinkFields {
  planEntryId: Id | null;
  seriesId: Id | null;
  occurrenceDate: ISODate | null;
}

export const NO_LINK: WorkoutLinkFields = {
  planEntryId: null,
  seriesId: null,
  occurrenceDate: null,
};

/** What a training at `entry` stores: a Termin by its series and own day, an entry by its id. */
export function entryLinkFields(entry: Pick<MealPlanEntry, 'id' | 'series'>): WorkoutLinkFields {
  return entry.series
    ? { planEntryId: null, seriesId: entry.series.seriesId, occurrenceDate: entry.series.on }
    : { planEntryId: entry.id, seriesId: null, occurrenceDate: null };
}

export function hasLink(workout: WorkoutLinkFields): boolean {
  return workout.planEntryId !== null || workout.seriesId !== null;
}

/** Whether the Termin (series, day) still exists: its rule gives the day and it is not cancelled. */
function occurrenceExists(
  seriesId: Id,
  on: ISODate,
  seriesById: ReadonlyMap<Id, ActivitySeries>,
  exceptions: readonly ActivitySeriesException[],
): boolean {
  const series = seriesById.get(seriesId);
  if (!series || !isSeriesDay(series, on)) return false;
  return !exceptions.some(
    (exception) =>
      exception.seriesId === seriesId && exception.on === on && exception.movedTo === undefined,
  );
}

export interface SeriesContext {
  series: readonly ActivitySeries[];
  exceptions: readonly ActivitySeriesException[];
}

/**
 * REQ-001: every training at an entry or Termin, newest first. Entscheidung 9: a training whose
 * Termin no longer exists (it became a single entry, or the series was changed from that day on)
 * belongs to the entry or Termin of the same activity on that day, without writing anything.
 */
export function workoutsAtEntry<T extends Workout>(
  entry: MealPlanEntry,
  workouts: readonly T[],
  context: SeriesContext,
): T[] {
  const seriesById = new Map(context.series.map((series) => [series.id, series]));
  const found = workouts.filter((workout) => {
    if (entry.series) {
      if (
        workout.seriesId === entry.series.seriesId &&
        workout.occurrenceDate === entry.series.on
      ) {
        return true;
      }
    } else if (workout.planEntryId === entry.id) {
      return true;
    }
    // A Termin that is gone: the same activity on its day takes it.
    if (workout.seriesId === null || workout.occurrenceDate === null) return false;
    if (entry.kind !== 'activity' || entry.date !== workout.occurrenceDate) return false;
    const origin = seriesById.get(workout.seriesId);
    if (!origin || origin.activityId !== entry.activityId) return false;
    return !occurrenceExists(
      workout.seriesId,
      workout.occurrenceDate,
      seriesById,
      context.exceptions,
    );
  });
  return sortWorkouts(found);
}

/**
 * AC-026: the entry or Termin a training hangs at, as the calendar shows it (a moved Termin on its
 * new day); for a Termin that is gone the entry of its activity on that day (Entscheidung 9).
 */
export function linkedEntry(
  workout: WorkoutLinkFields,
  context: SeriesContext & { entries: readonly MealPlanEntry[] },
): MealPlanEntry | undefined {
  if (workout.planEntryId !== null) {
    return context.entries.find((entry) => entry.id === workout.planEntryId);
  }
  const { seriesId, occurrenceDate: on } = workout;
  if (seriesId === null || on === null) return undefined;
  const origin = context.series.find((series) => series.id === seriesId);
  if (!origin) return undefined;
  const moved = context.exceptions.find(
    (exception) => exception.seriesId === seriesId && exception.on === on,
  )?.movedTo;
  const day = moved ?? on;
  const termin = seriesPlanEntries([origin], context.exceptions, day, day).find(
    (entry) => entry.series?.on === on,
  );
  if (termin) return termin;
  const sameDay = [
    ...context.entries.filter((entry) => entry.date === on),
    ...seriesPlanEntries(context.series, context.exceptions, on, on),
  ];
  return sameDay.find(
    (entry) => entry.kind === 'activity' && entry.activityId === origin.activityId,
  );
}

/** AC-016: „Nadja · Beine · läuft“, a training in the window of its entry. */
export function trainingAtEntryLabel(
  workout: Workout,
  namesById: Record<string, string>,
  sportTypes: readonly SportType[] = [],
): string {
  const state = workout.status === 'running' ? 'läuft' : 'fertig';
  return `${workoutPerson(workout, namesById)} · ${workoutTitle(workout, sportTypes)} · ${state}`;
}

/** REQ-009: the trainings at entries and Termine of an activity, newest first. */
export function workoutsAtActivity<T extends Workout>(
  activityId: Id,
  workouts: readonly T[],
  context: { entries: readonly MealPlanEntry[]; series: readonly ActivitySeries[] },
): T[] {
  const entries = new Set(
    context.entries.filter((entry) => entry.activityId === activityId).map((entry) => entry.id),
  );
  const series = new Set(
    context.series.filter((item) => item.activityId === activityId).map((item) => item.id),
  );
  return sortWorkouts(
    workouts.filter(
      (workout) =>
        (workout.planEntryId !== null && entries.has(workout.planEntryId)) ||
        (workout.seriesId !== null && series.has(workout.seriesId)),
    ),
  );
}

/** Spec 0130, Entscheidung 3: an activity with at least one Sportart is sport. */
export function isSportActivity(activity: Pick<Activity, 'sportKeys'> | undefined): boolean {
  return (activity?.sportKeys?.length ?? 0) > 0;
}

/** REQ-004, Entscheidung 4: an entry of an activity with a Sportart. */
export function isSportEntry(
  entry: Pick<MealPlanEntry, 'kind' | 'activityId'>,
  activitiesById: Readonly<Record<Id, Activity | undefined>>,
): boolean {
  return (
    entry.kind === 'activity' &&
    entry.activityId !== undefined &&
    isSportActivity(activitiesById[entry.activityId])
  );
}

/** REQ-007, Entscheidung 10: start today, enter afterwards, nothing ahead or without a day. */
export function entryTrainingAction(
  date: ISODate | null,
  today: ISODate,
): 'start' | 'log' | 'none' {
  if (date === null || date > today) return 'none';
  return date === today ? 'start' : 'log';
}

/** AC-025: the Sportarten of the activity first, then the recent ones, each once. */
export function startSportKeys(
  activityKeys: readonly string[],
  recentKeys: readonly string[],
): string[] {
  return [...new Set([...activityKeys, ...recentKeys])];
}

/** „Alle · Nur ich“ (REQ-010). */
export type PersonFilter = 'all' | 'me';

export function filterWorkoutsByPerson<T extends Pick<Workout, 'memberId'>>(
  workouts: readonly T[],
  filter: PersonFilter,
  me: Id,
): T[] {
  return filter === 'all' ? [...workouts] : workouts.filter((workout) => workout.memberId === me);
}

/**
 * AC-034, Entscheidung 17: with „Nur ich“ an entry shows when I am there (an empty list is
 * everyone) or a training of mine hangs at it.
 */
export function entryShownFor(
  entry: Pick<MealPlanEntry, 'eaterIds'>,
  filter: PersonFilter,
  me: Id,
  trainingsHere: readonly Pick<Workout, 'memberId'>[],
): boolean {
  if (filter === 'all') return true;
  if (entry.eaterIds.length === 0 || entry.eaterIds.includes(me)) return true;
  return trainingsHere.some((workout) => workout.memberId === me);
}

export interface WeekSummary {
  count: number;
  durationS: number;
}

/**
 * REQ-011, Entscheidung 18: the trainings of today's week, Monday to Sunday, by their day `date`
 * (the day they started), whatever their start time says; a running one counts without minutes.
 */
export function weekSummary(
  workouts: readonly Pick<Workout, 'date' | 'durationS'>[],
  today: ISODate,
): WeekSummary {
  const first = startOfWeek(today);
  const last = addDays(first, 6);
  let count = 0;
  let durationS = 0;
  for (const workout of workouts) {
    if (workout.date < first || workout.date > last) continue;
    count += 1;
    durationS += workout.durationS ?? 0;
  }
  return { count, durationS };
}

/** „Diese Woche: 3 Trainings · 2:40 h“ (AC-037), „… · 45 min“, „Diese Woche: noch kein Training“. */
export function weekSummaryText(summary: WeekSummary): string {
  if (summary.count === 0) return 'Diese Woche: noch kein Training';
  const minutes = Math.round(summary.durationS / 60);
  const count = summary.count === 1 ? '1 Training' : `${summary.count} Trainings`;
  if (minutes === 0) return `Diese Woche: ${count}`;
  const time =
    minutes < 60
      ? `${minutes} min`
      : `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')} h`;
  return `Diese Woche: ${count} · ${time}`;
}

/** AC-026: the sport entries and Termine of the training's day. */
export function linkCandidates(
  workout: Pick<Workout, 'date'>,
  dayEntries: readonly MealPlanEntry[],
  activitiesById: Readonly<Record<Id, Activity | undefined>>,
): MealPlanEntry[] {
  return dayEntries.filter(
    (entry) => entry.date === workout.date && isSportEntry(entry, activitiesById),
  );
}

/** AC-027: the household's sport activities, those with this Sportart first, by name. */
export function activityChoices(activities: readonly Activity[], sportKey: string): Activity[] {
  const sport = activities.filter(isSportActivity);
  const byName = (a: Activity, b: Activity) => a.name.localeCompare(b.name, 'de');
  const withKey = sport.filter((activity) => activity.sportKeys?.includes(sportKey)).sort(byName);
  const others = sport.filter((activity) => !activity.sportKeys?.includes(sportKey)).sort(byName);
  return [...withKey, ...others];
}

/**
 * Entscheidung 14: the Tageszeit of a new entry from the start time („09:30“) through the usual
 * names of the household's Tageszeiten; without a match the last one.
 */
export function slotForStartTime<T extends { name: string }>(
  slots: readonly T[],
  time: string,
): T | undefined {
  const hour = Number(time.slice(0, 2));
  const name = hour < 11 ? 'vormittag' : hour < 14 ? 'mittag' : hour < 17 ? 'nachmittag' : 'abend';
  return matchMealSlot(slots, name) ?? slots[slots.length - 1];
}

/**
 * Entscheidung 14: the Uhrzeit of a new entry is the start of the training in the household's time
 * zone, down to five minutes (entries take only five-minute steps); none without a start.
 */
export function startTimeOfDay(startedAt: string | null, timeZone: string): TimeOfDay | undefined {
  if (startedAt === null) return undefined;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(startedAt));
  const hour = parts.find((part) => part.type === 'hour')?.value ?? '00';
  const minute = Number(parts.find((part) => part.type === 'minute')?.value ?? '0');
  return `${hour}:${String(minute - (minute % 5)).padStart(2, '0')}`;
}
