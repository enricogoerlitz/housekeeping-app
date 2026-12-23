// „Werde ich schneller?“ and the Bestzeiten of „Fortschritt“ (spec 0233, REQ-004, REQ-005): the
// pace of a Strecken-Sportart now against the time before in the range, its line, and the best
// times ever and in the range. Distances and times come only from the helpers of track.ts.
import { addDays, daysBetween, startOfWeek } from '../dates';
import type { Id, ISODate } from '../types';
import type { Workout } from '../workouts';
import {
  distanceRange,
  FASTEST_DISTANCES,
  formatKm,
  hasLaps,
  rateText,
  rateValue,
  rateKind,
  timeFor,
  type DistanceRangeKey,
  type RateKind,
} from './track';
import { formatDuration } from './units';

export interface RateAverage {
  /** Seconds per km or 100 m, or km/h; weighted by distance. */
  value: number;
  trainings: number;
}

export interface PaceTrend {
  points: { date: ISODate; value: number }[];
  /** The points are the Ø per week (AC-014). */
  weekly: boolean;
  all?: RateAverage;
  recent?: RateAverage;
  before?: RateAverage;
  recentDays: 14 | 28;
  /** Trainings with „Intervalle“ or Abschnitte (spec 0232, AC-031), left out (AC-013). */
  intervals: number;
}

/** AC-014: more trainings than this are drawn as weeks. */
const POINTS_MAX = 40;
/** AC-012: fewer say nothing about a trend. */
const COMPARED_MIN = 2;

function average(workouts: readonly Workout[], kind: RateKind): RateAverage | undefined {
  if (workouts.length === 0) return undefined;
  let distanceM = 0;
  let durationS = 0;
  for (const workout of workouts) {
    distanceM += workout.track?.distanceM ?? 0;
    durationS += workout.durationS ?? 0;
  }
  return { value: rateValue(distanceM, durationS, kind), trainings: workouts.length };
}

/** REQ-004: a person's pace or speed over the range up to today. */
export function paceTrend(
  workouts: readonly Workout[],
  memberId: Id,
  sportKey: string,
  options: { from: ISODate; today: ISODate; range?: DistanceRangeKey },
): PaceTrend {
  const { from, today, range } = options;
  const kind = rateKind(sportKey);
  const recentDays = daysBetween(from, today) < 28 ? 14 : 28;
  const recentFrom = addDays(today, 1 - recentDays);
  const measured: Workout[] = [];
  let intervals = 0;
  for (const workout of workouts) {
    const distanceM = workout.track?.distanceM;
    if (
      workout.status !== 'done' ||
      workout.memberId !== memberId ||
      workout.sportKey !== sportKey ||
      workout.date < from ||
      !distanceM ||
      !workout.durationS ||
      (range !== undefined && distanceRange(distanceM)?.key !== range)
    ) {
      continue;
    }
    if (workout.track?.intensity === 'intervals' || hasLaps(workout)) intervals += 1;
    else measured.push(workout);
  }
  measured.sort((a, b) => a.date.localeCompare(b.date) || a.editedAt.localeCompare(b.editedAt));
  const weekly = measured.length > POINTS_MAX;
  const groups = new Map<string, Workout[]>();
  for (const workout of measured) {
    const key = weekly ? startOfWeek(workout.date) : workout.id;
    groups.set(key, [...(groups.get(key) ?? []), workout]);
  }
  return {
    points: [...groups].map(([key, group]) => ({
      date: weekly ? key : group[0]!.date,
      value: average(group, kind)!.value,
    })),
    weekly,
    all: average(measured, kind),
    recent: average(
      measured.filter((workout) => workout.date >= recentFrom),
      kind,
    ),
    before: average(
      measured.filter((workout) => workout.date < recentFrom),
      kind,
    ),
    recentDays,
    intervals,
  };
}

export interface PaceTrendText {
  /** „5:32“ */
  value: string;
  /** „/km“ */
  unit: string;
  /** What it covers: „letzte 4 Wochen“, „im Zeitraum“. */
  span: string;
  /** „14 s schneller als davor“; none with too few trainings on either side. */
  change?: string;
}

/** AC-011, AC-012: the headline of the trend; undefined without a measured training. */
export function paceTrendText(trend: PaceTrend, kind: RateKind): PaceTrendText | undefined {
  const { all, recent, before } = trend;
  if (!all) return undefined;
  const compared =
    recent && before && recent.trainings >= COMPARED_MIN && before.trainings >= COMPARED_MIN;
  const { value, unit } = rateText((compared ? recent : all).value, kind);
  if (!compared) return { value, unit, span: 'im Zeitraum' };
  return {
    value,
    unit,
    span: `letzte ${trend.recentDays / 7} Wochen`,
    change: changeText(recent.value, before.value, kind),
  };
}

/** So little says nothing: wind, a hill, a traffic light. In s, s and 0,1 km/h. */
const SAME_RATE: Record<RateKind, number> = { pace: 2, pace100: 1, speed: 2 };

function changeText(recent: number, before: number, kind: RateKind): string {
  // As shown: the difference of the two rounded values, so it never contradicts them.
  const step = kind === 'speed' ? 0.1 : 1;
  const change = Math.round(recent / step) - Math.round(before / step);
  if (Math.abs(change) <= SAME_RATE[kind]) return 'etwa so schnell wie davor';
  const faster = kind === 'speed' ? change > 0 : change < 0;
  const amount =
    kind === 'speed'
      ? `${(Math.abs(change) / 10).toFixed(1).replace('.', ',')} km/h`
      : `${Math.abs(change)} s`;
  return `${amount} ${faster ? 'schneller' : 'langsamer'} als davor`;
}

export interface TrackRecordValue {
  text: string;
  date: ISODate;
  workoutId: Id;
}

export interface TrackRecord {
  key: 'fastest5k' | 'fastest10k' | 'longest';
  label: string;
  ever: TrackRecordValue;
  /** The best in the range; none without a training that long in it. */
  period?: TrackRecordValue;
}

/** AC-015, AC-016: „5 km“, „10 km“ (Laufen) and „Längste“, ever and since `from`. */
export function trackRecords(
  workouts: readonly Workout[],
  memberId: Id,
  sportKey: string,
  from: ISODate,
): TrackRecord[] {
  // Oldest first: of two equal ones the earlier set the record.
  const own = workouts
    .filter(
      (workout) =>
        workout.status === 'done' &&
        workout.memberId === memberId &&
        workout.sportKey === sportKey &&
        !!workout.track?.distanceM,
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.editedAt.localeCompare(b.editedAt));
  const best = (
    candidates: readonly Workout[],
    valueOf: (workout: Workout) => number | undefined,
    text: (value: number) => string,
  ): TrackRecordValue | undefined => {
    let found: { workout: Workout; value: number } | undefined;
    for (const workout of candidates) {
      const value = valueOf(workout);
      if (value !== undefined && (!found || value < found.value)) found = { workout, value };
    }
    return found
      ? { text: text(found.value), date: found.workout.date, workoutId: found.workout.id }
      : undefined;
  };
  const record = (
    key: TrackRecord['key'],
    label: string,
    valueOf: (workout: Workout) => number | undefined,
    text: (value: number) => string,
  ): TrackRecord[] => {
    const ever = best(own, valueOf, text);
    if (!ever) return [];
    const period = best(
      own.filter((workout) => workout.date >= from),
      valueOf,
      text,
    );
    return [{ key, label, ever, ...(period ? { period } : {}) }];
  };
  return [
    ...(sportKey === 'running'
      ? FASTEST_DISTANCES.flatMap(({ kind, meters }) =>
          record(kind, formatKm(meters), (workout) => timeFor(workout, meters), formatDuration),
        )
      : []),
    ...record(
      'longest',
      'Längste',
      (workout) => -(workout.track?.distanceM ?? 0),
      (value) => formatKm(-value),
    ),
  ];
}
