// „Fortschritt“ over all Sportarten (spec 0233, REQ-001 to REQ-003): which ones a person does, how
// often, how far and how long this week, this month and this year, and the year month by month.
// Kilometres are only ever summed within one Sportart. A training counts on its stored calendar
// day, so no time zone moves it over a border.
import { addDays, startOfWeek } from '../dates';
import type { Id, ISODate } from '../types';
import type { Workout } from '../workouts';
import { trainingSeconds } from './progress';
import { isTopped } from './routes';
import { formatKm, trainingDistanceM } from './track';

export interface SportSums {
  trainings: number;
  /** Of this Sportart alone; shown only where it is a Strecken-Sportart (AC-008). */
  distanceM: number;
  seconds: number;
  /** Top and Flash of its Routen. */
  tops: number;
}

export const PERIODS = [
  { key: 'week', label: 'Woche' },
  { key: 'month', label: 'Monat' },
  { key: 'year', label: 'Jahr' },
] as const;
export type Period = (typeof PERIODS)[number]['key'];
export type PeriodSums = Record<Period, SportSums>;

const noSums = (): SportSums => ({ trainings: 0, distanceM: 0, seconds: 0, tops: 0 });

function addTraining(sums: SportSums, workout: Workout, seconds: number, distanceM: number) {
  sums.trainings += 1;
  sums.distanceM += distanceM;
  sums.seconds += seconds;
  sums.tops += (workout.routes ?? []).filter(isTopped).length;
}

/** Only finished trainings of a current member among those shown count (AC-006). */
function owner(workout: Workout, memberIds: readonly Id[]): Id | undefined {
  return workout.status === 'done' &&
    workout.memberId !== null &&
    memberIds.includes(workout.memberId)
    ? workout.memberId
    : undefined;
}

/** What someone does now stands first: the weeks that decide the order (Entscheidung 3). */
const RECENT_SPORT_DAYS = 84;

/** AC-001, AC-002: the Sportarten of the people shown, the most trained of 12 weeks first. */
export function practicedSports(
  workouts: readonly Workout[],
  memberIds: readonly Id[],
  today: ISODate,
): string[] {
  const from = addDays(today, 1 - RECENT_SPORT_DAYS);
  const counts = new Map<string, { recent: number; all: number }>();
  for (const workout of workouts) {
    if (owner(workout, memberIds) === undefined) continue;
    const count = counts.get(workout.sportKey) ?? { recent: 0, all: 0 };
    count.all += 1;
    if (workout.date >= from) count.recent += 1;
    counts.set(workout.sportKey, count);
  }
  return [...counts]
    .sort(([a, x], [b, y]) => y.recent - x.recent || y.all - x.all || a.localeCompare(b))
    .map(([key]) => key);
}

/** AC-004 to AC-008: per person and Sportart this week (from Monday), this month, this year. */
export function periodTotals(
  workouts: readonly Workout[],
  memberIds: readonly Id[],
  today: ISODate,
): Record<Id, Partial<Record<string, PeriodSums>>> {
  const monday = startOfWeek(today);
  const sunday = addDays(monday, 6);
  const month = today.slice(0, 7);
  const year = today.slice(0, 4);
  const totals: Record<Id, Partial<Record<string, PeriodSums>>> = {};
  for (const workout of workouts) {
    const memberId = owner(workout, memberIds);
    if (memberId === undefined) continue;
    const sports = (totals[memberId] ??= {});
    const sums = (sports[workout.sportKey] ??= {
      week: noSums(),
      month: noSums(),
      year: noSums(),
    });
    const { date } = workout;
    const inWeek = date >= monday && date <= sunday;
    const inYear = date.startsWith(year);
    if (!inWeek && !inYear) continue;
    const seconds = trainingSeconds(workout);
    const distanceM = trainingDistanceM(workout);
    if (inWeek) addTraining(sums.week, workout, seconds, distanceM);
    if (date.startsWith(month)) addTraining(sums.month, workout, seconds, distanceM);
    if (inYear) addTraining(sums.year, workout, seconds, distanceM);
  }
  return totals;
}

export interface YearRow {
  memberId: Id;
  /** January … December. */
  months: number[];
  trainings: number;
  /** The most trained first. */
  sports: (SportSums & { sportKey: string })[];
}

/** AC-009: the calendar year per person, in the order given. */
export function yearOverview(
  workouts: readonly Workout[],
  memberIds: readonly Id[],
  year: number,
): YearRow[] {
  const prefix = `${year}-`;
  const rows = memberIds.map((memberId) => ({
    memberId,
    months: Array.from({ length: 12 }, () => 0),
    trainings: 0,
    sports: new Map<string, SportSums>(),
  }));
  for (const workout of workouts) {
    const memberId = owner(workout, memberIds);
    if (memberId === undefined || !workout.date.startsWith(prefix)) continue;
    const row = rows.find((each) => each.memberId === memberId)!;
    const month = Number(workout.date.slice(5, 7)) - 1;
    row.months[month] = (row.months[month] ?? 0) + 1;
    row.trainings += 1;
    const sums = row.sports.get(workout.sportKey) ?? noSums();
    addTraining(sums, workout, trainingSeconds(workout), trainingDistanceM(workout));
    row.sports.set(workout.sportKey, sums);
  }
  return rows.map((row) => ({
    ...row,
    sports: [...row.sports]
      .map(([sportKey, sums]) => ({ sportKey, ...sums }))
      .sort((a, b) => b.trainings - a.trainings || a.sportKey.localeCompare(b.sportKey)),
  }));
}

export const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mär',
  'Apr',
  'Mai',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Okt',
  'Nov',
  'Dez',
] as const;

/** AC-031: a person's last `count` calendar months, the running one last as „jetzt“. */
export function personMonths(
  workouts: readonly Workout[],
  memberId: Id,
  today: ISODate,
  count: number,
): { label: string; trainings: number; minutes: number; km: number }[] {
  const index = (date: ISODate) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
  const first = index(today) - count + 1;
  const months = Array.from({ length: count }, noSums);
  for (const workout of workouts) {
    if (owner(workout, [memberId]) === undefined) continue;
    const month = months[index(workout.date) - first];
    if (month) addTraining(month, workout, trainingSeconds(workout), trainingDistanceM(workout));
  }
  return months.map((month, at) => ({
    label: at === count - 1 ? 'jetzt' : MONTH_LABELS[(first + at) % 12]!,
    trainings: month.trainings,
    minutes: Math.round(month.seconds / 60),
    km: Math.round(month.distanceM / 100) / 10,
  }));
}

/** AC-010: how far ‹ and › of the year go. */
export function yearsWithTrainings(
  workouts: readonly Workout[],
  memberIds: readonly Id[],
  today: ISODate,
): { first: number; last: number } {
  const last = Number(today.slice(0, 4));
  let first = last;
  for (const workout of workouts) {
    if (owner(workout, memberIds) === undefined) continue;
    first = Math.min(first, Number(workout.date.slice(0, 4)));
  }
  return { first, last };
}

/** „1,25 km“, „31,4 km“, „575 km“: fewer places the longer it is; „–“ for none. */
export function sumKmText(meters: number): string {
  if (meters <= 0) return '–';
  if (meters < 10_000) return formatKm(meters);
  const step = meters < 100_000 ? 100 : 1000;
  return formatKm(Math.round(meters / step) * step);
}

/** „28 min“, „2:51 h“, from ten hours on „52 h“; „–“ for none. */
export function sumTimeText(seconds: number): string {
  if (seconds <= 0) return '–';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  if (minutes >= 600) return `${Math.round(minutes / 60)} h`;
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')} h`;
}
