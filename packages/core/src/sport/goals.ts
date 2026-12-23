// Sport's Ziele (spec 0138): what a goal is, how far a person or the household is, the projection
// of a Mengenziel, the trend of a Leistungsziel, and where a goal stands (Heute, „Ziele“,
// „Fortschritt“). Everything is computed from the cached trainings, so it reads the same offline.
import { checkNumber, formatDecimal, type NumberLimits } from '../body';
import {
  addDays,
  addMonths,
  daysBetween,
  formatShortDate,
  isoWeekNumber,
  startOfWeek,
} from '../dates';
import { sportType } from '../sport-types';
import { normalizeText } from '../text';
import type { Id, ISODate } from '../types';
import type { Workout, WorkoutExercise } from '../workouts';
import type { ProgressMetric } from './progress';
import { formatKm, parseTrackTime, timeFor, trackTimeError, trainingDistanceM } from './track';
import { TRACK_DISTANCE_MAX_M } from './track-schema';
import { exerciseLogType } from './training';
import { formatDuration, parseDuration } from './units';

/** „distance“ is „Strecke in Zeit“ (spec 0234); apps before it leave such a goal out. */
export const GOAL_KINDS = ['frequency', 'amount', 'performance', 'distance'] as const;
export type GoalKind = (typeof GOAL_KINDS)[number];
export const GOAL_PERIODS = ['week', 'month', 'quarter', 'year'] as const;
export type GoalPeriod = (typeof GOAL_PERIODS)[number];
/** Häufigkeit only per week or month (Entscheidung 4). */
export const FREQUENCY_PERIODS: readonly GoalPeriod[] = ['week', 'month'];
export type AmountMetric = 'km' | 'hours';
export type PerformanceMetric = 'weight' | 'reps' | 'time';
export type GoalMetric = AmountMetric | PerformanceMetric;
const GOAL_METRICS: readonly GoalMetric[] = ['km', 'hours', 'weight', 'reps', 'time'];

export const isGoalKind = (value: string): value is GoalKind =>
  (GOAL_KINDS as readonly string[]).includes(value);
export const isGoalPeriod = (value: string): value is GoalPeriod =>
  (GOAL_PERIODS as readonly string[]).includes(value);
export const isGoalMetric = (value: string): value is GoalMetric =>
  (GOAL_METRICS as readonly string[]).includes(value);

/** A Ziel (spec 0138): of a person, or of the household when shared („Gemeinsam“). */
export interface SportGoal {
  id: Id;
  /** null for a shared goal, and once the person left the household (REQ-014). */
  memberId: Id | null;
  shared: boolean;
  kind: GoalKind;
  /** Häufigkeit and Menge. */
  period?: GoalPeriod;
  /** Menge: km or hours; Leistung: weight, reps or time. */
  metric?: GoalMetric;
  /** Leistung: the exercise of the catalogue and its name as a copy (Entscheidung 18). */
  exerciseId?: Id;
  exerciseName?: string;
  /**
   * Spec 0234: a Häufigkeits- or Mengenziel counts only this Sportart, none = all of them;
   * „Strecke in Zeit“ always has one.
   */
  sportKey?: string;
  /** „Strecke in Zeit“: the distance in metres. */
  distanceM?: number;
  /** Trainings, km, hours, kg, repetitions or seconds. */
  target: number;
  /** A period goal: the first day of its first period (Entscheidung 5). */
  startsOn: ISODate;
  /** The last day; none = laufend. Required for Leistung („Bis“). */
  endsOn?: ISODate;
  archivedOn?: ISODate;
}

/** What „Ziel setzen“ sends (REQ-001 to REQ-004). */
export type GoalDraft = Omit<SportGoal, 'id' | 'memberId' | 'archivedOn'>;

// --- Periods -------------------------------------------------------------------------------------

const firstOfMonth = (date: ISODate) => `${date.slice(0, 8)}01`;

/** The first day of the period the date lies in (Entscheidung 5). */
export function goalPeriodStart(date: ISODate, period: GoalPeriod): ISODate {
  switch (period) {
    case 'week':
      return startOfWeek(date);
    case 'month':
      return firstOfMonth(date);
    case 'quarter': {
      const month = Number(date.slice(5, 7));
      const first = month - ((month - 1) % 3);
      return `${date.slice(0, 4)}-${String(first).padStart(2, '0')}-01`;
    }
    case 'year':
      return `${date.slice(0, 4)}-01-01`;
  }
}

const MONTHS_OF: Record<GoalPeriod, number> = { week: 0, month: 1, quarter: 3, year: 12 };

/** The first day of the next period. */
export function goalNextPeriodStart(date: ISODate, period: GoalPeriod): ISODate {
  const start = goalPeriodStart(date, period);
  return period === 'week' ? addDays(start, 7) : addMonths(start, MONTHS_OF[period]);
}

/** The last day of the period the date lies in. */
export function goalPeriodEnd(date: ISODate, period: GoalPeriod): ISODate {
  return addDays(goalNextPeriodStart(date, period), -1);
}

const goalPreviousPeriodStart = (start: ISODate, period: GoalPeriod) =>
  period === 'week' ? addDays(start, -7) : addMonths(start, -MONTHS_OF[period]);

/** „Jede Woche“, „Nur diese Woche“, „Nur nächste Woche“ (REQ-001). */
export type GoalWindowChoice = 'ongoing' | 'this' | 'next';

export function goalWindow(
  choice: GoalWindowChoice,
  period: GoalPeriod,
  today: ISODate,
): { startsOn: ISODate; endsOn?: ISODate } {
  const start =
    choice === 'next' ? goalNextPeriodStart(today, period) : goalPeriodStart(today, period);
  return choice === 'ongoing'
    ? { startsOn: start }
    : { startsOn: start, endsOn: goalPeriodEnd(start, period) };
}

/** The choice a stored goal shows when it is changed; „other“ keeps its own window. */
export function goalWindowChoice(
  goal: Pick<SportGoal, 'period' | 'startsOn' | 'endsOn'>,
  today: ISODate,
): GoalWindowChoice | 'other' {
  if (!goal.period) return 'other';
  if (goal.endsOn === undefined) return 'ongoing';
  for (const choice of ['this', 'next'] as const) {
    const window = goalWindow(choice, goal.period, today);
    if (window.startsOn === goal.startsOn && window.endsOn === goal.endsOn) return choice;
  }
  return 'other';
}

const MONTH_NAMES = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
];
const monthName = (date: ISODate) => MONTH_NAMES[Number(date.slice(5, 7)) - 1] ?? '';
const quarterOf = (date: ISODate) => Math.floor((Number(date.slice(5, 7)) - 1) / 3) + 1;

/** The chips of the window (REQ-001, AC-010). */
export function windowLabels(period: GoalPeriod, today: ISODate): Record<GoalWindowChoice, string> {
  const next = goalNextPeriodStart(today, period);
  switch (period) {
    case 'week':
      return { ongoing: 'Jede Woche', this: 'Nur diese Woche', next: 'Nur nächste Woche' };
    case 'month':
      return {
        ongoing: 'Jeden Monat',
        this: `Nur ${monthName(today)}`,
        next: `Nur ${monthName(next)}`,
      };
    case 'quarter':
      return {
        ongoing: 'Jedes Quartal',
        this: `Nur ${quarterOf(today)}. Quartal ${today.slice(0, 4)}`,
        next: `Nur ${quarterOf(next)}. Quartal ${next.slice(0, 4)}`,
      };
    case 'year':
      return {
        ongoing: 'Jedes Jahr',
        this: `Nur ${today.slice(0, 4)}`,
        next: `Nur ${next.slice(0, 4)}`,
      };
  }
}

/** A goal whose window is exactly one period („Gemeinsam 400 km in 2027“). */
function singlePeriod(goal: SportGoal): boolean {
  return (
    goal.period !== undefined &&
    goal.endsOn !== undefined &&
    goalPeriodStart(goal.startsOn, goal.period) === goal.startsOn &&
    goalPeriodEnd(goal.startsOn, goal.period) === goal.endsOn
  );
}

// --- Values and limits ---------------------------------------------------------------------------

const FREQUENCY_LIMITS: Record<'week' | 'month', NumberLimits> = {
  week: { min: 1, max: 14, decimals: 0, unit: '' },
  month: { min: 1, max: 60, decimals: 0, unit: '' },
};
const METRIC_LIMITS: Record<Exclude<GoalMetric, 'time'>, NumberLimits> = {
  km: { min: 1, max: 9999, decimals: 1, unit: 'km' },
  hours: { min: 0.5, max: 2000, decimals: 1, unit: 'Stunden' },
  weight: { min: 1, max: 1000, decimals: 1, unit: 'kg' },
  reps: { min: 1, max: 999, decimals: 0, unit: 'Wdh.' },
};
const TIME_MAX_S = 86_400;
/** „Strecke in Zeit“ (spec 0234, AC-010). */
const GOAL_DISTANCE_MIN_M = 100;

export function goalDistanceError(meters: number | undefined): string | undefined {
  if (meters === undefined) return 'Trag eine Strecke ein';
  if (meters < GOAL_DISTANCE_MIN_M) return 'Mindestens 0,1 km';
  return meters > TRACK_DISTANCE_MAX_M ? 'Höchstens 1 000 km' : undefined;
}

/** A typed Zielwert (AC-002, AC-005, AC-008): blank → no value; otherwise the value or a hint. */
export function checkGoalTarget(
  text: string,
  what: { kind: GoalKind; period?: GoalPeriod; metric?: GoalMetric },
): { value: number | undefined; error?: string } {
  if (what.kind === 'distance') {
    const error = trackTimeError(text);
    return { value: parseTrackTime(text), ...(error ? { error } : {}) };
  }
  if (what.kind === 'performance' && what.metric === 'time') {
    const trimmed = text.trim();
    if (trimmed === '') return { value: undefined };
    const seconds = parseDuration(trimmed);
    if (seconds === undefined) return { value: undefined, error: 'Zeit wie 2:00' };
    if (seconds < 1) return { value: undefined, error: 'Mindestens 0:01' };
    if (seconds > TIME_MAX_S) return { value: undefined, error: 'Höchstens 24:00:00' };
    return { value: seconds };
  }
  const limits =
    what.kind === 'frequency'
      ? FREQUENCY_LIMITS[what.period === 'month' ? 'month' : 'week']
      : what.metric && what.metric !== 'time'
        ? METRIC_LIMITS[what.metric]
        : undefined;
  if (!limits) return { value: undefined, error: 'Keine Zahl' };
  return checkNumber(text, limits);
}

/** „90 kg“, „12 Wdh.“, „2:00“, „100 km“, „1 Stunde“, „1,7 Stunden“, „3 ×“. */
export function formatGoalValue(value: number, metric: GoalMetric | undefined): string {
  switch (metric) {
    case 'weight':
      return `${formatDecimal(value)} kg`;
    case 'reps':
      return `${Math.round(value)} Wdh.`;
    case 'time':
      return formatDuration(value);
    case 'km':
      return `${formatDecimal(value)} km`;
    case 'hours':
      return `${formatDecimal(value)} ${formatDecimal(value) === '1' ? 'Stunde' : 'Stunden'}`;
    default:
      return `${Math.round(value)} ×`;
  }
}

/**
 * A whole draft, checked as the database checks it (AC-008, AC-011): the first problem, or
 * undefined. „Bis“ must lie after today when it is set or changed.
 */
export function checkGoalDraft(
  draft: GoalDraft,
  today: ISODate,
  options: { endsOnChanged?: boolean } = {},
): string | undefined {
  if (draft.kind === 'distance') {
    if (draft.shared) return 'Dieses Ziel gehört einer Person';
    if (!draft.sportKey) return 'Wähle eine Sportart';
    const distance = goalDistanceError(draft.distanceM);
    if (distance) return distance;
    if (!draft.endsOn) return 'Wähle, bis wann';
    if ((options.endsOnChanged ?? true) && draft.endsOn <= today) return '„Bis“ liegt nach heute';
  } else if (draft.kind === 'performance') {
    if (draft.shared) return 'Ein Leistungsziel gehört einer Person';
    if (!draft.exerciseId || !draft.exerciseName?.trim()) return 'Wähle eine Übung';
    if (draft.metric !== 'weight' && draft.metric !== 'reps' && draft.metric !== 'time') {
      return 'Für diese Übung gibt es kein Leistungsziel';
    }
    if (!draft.endsOn) return 'Wähle, bis wann';
    if ((options.endsOnChanged ?? true) && draft.endsOn <= today) return '„Bis“ liegt nach heute';
  } else {
    if (!draft.period) return 'Wähle einen Zeitraum';
    if (draft.kind === 'frequency' && !FREQUENCY_PERIODS.includes(draft.period)) {
      return 'Wähle einen Zeitraum';
    }
    if (draft.kind === 'amount' && draft.metric !== 'km' && draft.metric !== 'hours') {
      return 'Wähle km oder Stunden';
    }
  }
  const text =
    draft.metric === 'time' || draft.kind === 'distance'
      ? formatDuration(draft.target)
      : formatDecimal(draft.target);
  const target = checkGoalTarget(text, draft);
  if (target.error) return target.error;
  if (target.value === undefined || Math.abs(target.value - draft.target) > 1e-9) {
    return 'Trag einen Zielwert ein';
  }
  if (draft.endsOn !== undefined && draft.endsOn < draft.startsOn) {
    return 'Das Ende liegt vor dem Anfang';
  }
  return undefined;
}

// --- Titles ---------------------------------------------------------------------------------------

const RECURRING: Record<GoalPeriod, string> = {
  week: 'pro Woche',
  month: 'im Monat',
  quarter: 'im Quartal',
  year: 'im Jahr',
};

function singlePeriodName(start: ISODate, period: GoalPeriod): string {
  switch (period) {
    case 'week':
      return `in KW ${isoWeekNumber(start)}`;
    case 'month':
      return `im ${monthName(start)} ${start.slice(0, 4)}`;
    case 'quarter':
      return `im ${quarterOf(start)}. Quartal ${start.slice(0, 4)}`;
    case 'year':
      return `in ${start.slice(0, 4)}`;
  }
}

/** „5 km unter 25:00“; another Sportart than Laufen stands in front („Radfahren: 40 km …“). */
function distanceTitle(goal: SportGoal): string {
  const sport =
    goal.sportKey && goal.sportKey !== 'running' ? `${sportType(goal.sportKey).name}: ` : '';
  return `${sport}${formatKm(goal.distanceM ?? 0)} unter ${formatDuration(goal.target)}`;
}

/** Spec 0234, AC-003: a goal that counts every training says so. */
export function goalScopeText(goal: SportGoal): string | undefined {
  return goal.period && !goal.sportKey && (goal.kind === 'frequency' || goal.kind === 'amount')
    ? 'alle Sportarten'
    : undefined;
}

/**
 * „3 × pro Woche“, „100 km im Monat“, „10 km Laufen pro Woche“, „Bankdrücken 90 kg bis 31.3.“
 * (Entscheidung 14; spec 0234).
 */
export function goalTitle(goal: SportGoal): string {
  if (goal.kind === 'distance') {
    return `${distanceTitle(goal)}${goal.endsOn ? ` bis ${formatShortDate(goal.endsOn)}` : ''}`;
  }
  if (goal.kind === 'performance') {
    const by = goal.endsOn ? ` bis ${formatShortDate(goal.endsOn)}` : '';
    return `${goal.exerciseName ?? ''} ${formatGoalValue(goal.target, goal.metric)}${by}`;
  }
  const period = goal.period ?? 'week';
  const when = singlePeriod(goal)
    ? singlePeriodName(goal.startsOn, period)
    : goal.kind === 'frequency'
      ? period === 'week'
        ? 'pro Woche'
        : 'pro Monat'
      : RECURRING[period];
  const amount =
    goal.kind === 'frequency'
      ? `${Math.round(goal.target)} ×`
      : formatGoalValue(goal.target, goal.metric);
  const sport = goal.sportKey ? ` ${sportType(goal.sportKey).name}` : '';
  return `${goal.shared ? 'Gemeinsam ' : ''}${amount}${sport} ${when}`;
}

// --- Counting ------------------------------------------------------------------------------------

/**
 * AC-026: any finished training of the household with a distance: a Strecke or ticked sets
 * „Strecke/Zeit“ (spec 0139, `trainingDistanceM`).
 */
export function hasDistance(workouts: readonly Workout[]): boolean {
  return workouts.some((workout) => workout.status === 'done' && trainingDistanceM(workout) > 0);
}

/**
 * AC-026 (Entscheidung 6): a started km goal says „Noch keine Strecke erfasst“ while no finished
 * training of the household has a distance.
 */
export function distanceHint(
  goal: SportGoal,
  workouts: readonly Workout[],
  state: GoalState,
): string | undefined {
  if (goal.metric !== 'km' || state === 'upcoming') return undefined;
  const own = goal.sportKey
    ? workouts.filter((workout) => workout.sportKey === goal.sportKey)
    : workouts;
  if (hasDistance(own)) return undefined;
  return 'Noch keine Strecke erfasst';
}

/**
 * The finished trainings a goal counts: the person's, or everyone's when shared (AC-022), of its
 * Sportart when it has one (spec 0234, REQ-001).
 */
function counted(goal: SportGoal, workout: Workout): boolean {
  return (
    workout.status === 'done' &&
    (goal.shared || workout.memberId === goal.memberId) &&
    (goal.sportKey === undefined || workout.sportKey === goal.sportKey)
  );
}

/** What one training adds to a Häufigkeits- or Mengenziel: 1, km or hours. */
function contribution(goal: SportGoal, workout: Workout): number {
  if (goal.kind === 'frequency') return 1;
  if (goal.metric === 'km') return trainingDistanceM(workout) / 1000;
  return (workout.durationS ?? 0) / 3600;
}

function periodWorkouts(goal: SportGoal, workouts: readonly Workout[], from: ISODate, to: ISODate) {
  return workouts.filter(
    (workout) => counted(goal, workout) && workout.date >= from && workout.date <= to,
  );
}

const sumOf = (goal: SportGoal, list: readonly Workout[]) =>
  list.reduce((sum, workout) => sum + contribution(goal, workout), 0);

/** Exercise of a Leistungsziel: by its id; without an id by its name (Entscheidung 18). */
function matchesExercise(
  goal: Pick<SportGoal, 'exerciseId' | 'exerciseName'>,
  exercise: WorkoutExercise,
) {
  if (exercise.exerciseId) return exercise.exerciseId === goal.exerciseId;
  return normalizeText(exercise.name) === normalizeText(goal.exerciseName ?? '');
}

/** The best value of a ticked set of the exercise in one training, in the goal's unit. */
function sessionValue(goal: SportGoal, workout: Workout): number | undefined {
  let best: number | undefined;
  for (const exercise of workout.exercises) {
    if (!matchesExercise(goal, exercise)) continue;
    for (const set of exercise.sets) {
      if (!set.doneAt) continue;
      const value =
        goal.metric === 'reps' ? set.reps : goal.metric === 'time' ? set.durationS : set.weightKg;
      if (value !== undefined && value > 0 && (best === undefined || value > best)) best = value;
    }
  }
  return best;
}

// --- Progress ------------------------------------------------------------------------------------

/** How far back the current value and the trend of a Leistungsziel look (Entscheidung 10). */
export const TREND_WEEKS = 12;
export const TREND_MIN_TRAININGS = 3;
const TREND_MIN_DAYS = 7;
/** How long a reached goal stays on „Heute“ (Entscheidung 12). */
export const REACHED_SHOWN_DAYS = 7;

export interface GoalSegment {
  /** null: trainings of former members (grey). */
  memberId: Id | null;
  value: number;
}

export interface PeriodProgress {
  kind: 'period';
  /** The period shown: the running one, the first before the start, the last after the end. */
  from: ISODate;
  to: ISODate;
  value: number;
  target: number;
  /** 0…1 of the bar. */
  fraction: number;
  daysLeft: number;
  /** One part per person, in the order of their first training (REQ-010). */
  segments: GoalSegment[];
  /** Mengenziel: the sum at the end of the period, from the second day on (REQ-008). */
  projection?: number;
  /** Periods in a row with the goal reached (REQ-007). */
  streak: number;
  /** A goal of one period: the day its sum reached the target. */
  reachedOn?: ISODate;
}

export type GoalTrend = { status: 'enough' | 'short'; projected: number } | { status: 'unknown' };

export interface PerformanceProgress {
  kind: 'performance';
  /** The best value of the last 12 weeks. */
  current?: number;
  fraction: number;
  reachedOn?: ISODate;
  trend: GoalTrend;
}

export interface DistanceTime {
  date: ISODate;
  durationS: number;
}

/** „Strecke in Zeit“ (spec 0234, REQ-002). */
export interface DistanceProgress {
  kind: 'distance';
  /** The best time so far in seconds; once an older one beats the goal, the best since its start. */
  best?: number;
  fraction: number;
  reachedOn?: ISODate;
  /** The course from 12 weeks before the goal, oldest first. */
  times: DistanceTime[];
  /** There is a time under the goal from before it started: only a new one reaches it. */
  beatenBefore: boolean;
}

export type GoalProgress = PeriodProgress | PerformanceProgress | DistanceProgress;

/** Least squares through the points; undefined for fewer than two different x. */
export function linearTrend(
  points: readonly { x: number; y: number }[],
): { intercept: number; slope: number } | undefined {
  const n = points.length;
  if (n < 2) return undefined;
  const meanX = points.reduce((sum, point) => sum + point.x, 0) / n;
  const meanY = points.reduce((sum, point) => sum + point.y, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (const point of points) {
    sxx += (point.x - meanX) ** 2;
    sxy += (point.x - meanX) * (point.y - meanY);
  }
  if (sxx === 0) return undefined;
  const slope = sxy / sxx;
  return { intercept: meanY - slope * meanX, slope };
}

const roundFor = (value: number, metric: GoalMetric | undefined) =>
  metric === 'weight' ? Math.round(value * 2) / 2 : Math.round(value);

/**
 * Spec 0201, REQ-014 (SA11-11): the bar runs from the best value before the goal started to the
 * target, so 65 of 70 kg after 60 kg is half way, not 93 %. Without a value before: from 0.
 */
function performanceFraction(
  current: number | undefined,
  before: number | undefined,
  target: number,
): number {
  if (current === undefined) return 0;
  if (current >= target) return 1;
  const from = before !== undefined && before < target ? before : 0;
  return Math.min(1, Math.max(0, (current - from) / (target - from)));
}

function performanceProgress(goal: SportGoal, workouts: readonly Workout[], today: ISODate) {
  const from = addDays(today, 1 - TREND_WEEKS * 7);
  const points: { date: ISODate; value: number }[] = [];
  let reachedOn: ISODate | undefined;
  let before: number | undefined;
  for (const workout of workouts) {
    if (!counted(goal, workout) || workout.date > today) continue;
    const value = sessionValue(goal, workout);
    if (value === undefined) continue;
    if (workout.date < goal.startsOn && (before === undefined || value > before)) before = value;
    if (workout.date >= from) points.push({ date: workout.date, value });
    if (
      workout.date >= goal.startsOn &&
      value >= goal.target &&
      (!reachedOn || workout.date < reachedOn)
    ) {
      reachedOn = workout.date;
    }
  }
  points.sort((a, b) => a.date.localeCompare(b.date));
  const current = points.length > 0 ? Math.max(...points.map((point) => point.value)) : undefined;
  const first = points[0]?.date;
  const last = points[points.length - 1]?.date;
  let trend: GoalTrend = { status: 'unknown' };
  if (
    first &&
    last &&
    goal.endsOn &&
    points.length >= TREND_MIN_TRAININGS &&
    daysBetween(first, last) >= TREND_MIN_DAYS
  ) {
    const line = linearTrend(
      points.map((point) => ({ x: daysBetween(first, point.date), y: point.value })),
    );
    if (line) {
      const projected = roundFor(
        line.intercept + line.slope * daysBetween(first, goal.endsOn),
        goal.metric,
      );
      trend = { status: projected >= goal.target ? 'enough' : 'short', projected };
    }
  }
  return {
    kind: 'performance' as const,
    ...(current !== undefined ? { current } : {}),
    fraction: performanceFraction(current, before, goal.target),
    ...(reachedOn ? { reachedOn } : {}),
    trend,
  };
}

/** The person's fastest time over a distance so far, for „Ziel setzen“ (spec 0234, AC-005). */
export function bestDistanceTime(
  workouts: readonly Workout[],
  memberId: Id,
  sportKey: string,
  meters: number,
  today: ISODate,
): number | undefined {
  const times = workouts.flatMap((workout) =>
    workout.status === 'done' &&
    workout.memberId === memberId &&
    workout.sportKey === sportKey &&
    workout.date <= today
      ? (timeFor(workout, meters) ?? [])
      : [],
  );
  return times.length > 0 ? Math.min(...times) : undefined;
}

/** Times only from `timeFor`: whole trainings or full kilometres, never intervals (AC-006, AC-007). */
function distanceProgress(
  goal: SportGoal,
  workouts: readonly Workout[],
  today: ISODate,
): DistanceProgress {
  const all = workouts
    .flatMap((workout): DistanceTime[] => {
      if (!counted(goal, workout) || workout.date > today) return [];
      const durationS = timeFor(workout, goal.distanceM ?? Number.POSITIVE_INFINITY);
      return durationS === undefined ? [] : [{ date: workout.date, durationS }];
    })
    .sort((a, b) => a.date.localeCompare(b.date));
  const fastest = (times: readonly DistanceTime[]) =>
    times.length > 0 ? Math.min(...times.map((time) => time.durationS)) : undefined;
  const before = fastest(all.filter((time) => time.date < goal.startsOn));
  const since = all.filter((time) => time.date >= goal.startsOn);
  const beatenBefore = before !== undefined && before < goal.target;
  const best = beatenBefore ? fastest(since) : fastest(all);
  const reachedOn = since.find((time) => time.durationS < goal.target)?.date;
  const from = addDays(goal.startsOn, -TREND_WEEKS * 7);
  let fraction = 0;
  if (reachedOn) fraction = 1;
  else if (best !== undefined) {
    // From the best before the goal to the goal; without a slower one before, how near the best is.
    fraction =
      before !== undefined && before > goal.target
        ? (before - best) / (before - goal.target)
        : goal.target / best;
  }
  return {
    kind: 'distance',
    ...(best !== undefined ? { best } : {}),
    // A time equal to the goal is not under it: the bar is full only once it is reached.
    fraction: reachedOn ? 1 : Math.min(0.99, fraction),
    ...(reachedOn ? { reachedOn } : {}),
    times: all.filter((time) => time.date >= from),
    beatenBefore,
  };
}

function periodProgress(
  goal: SportGoal,
  workouts: readonly Workout[],
  today: ISODate,
): PeriodProgress {
  const period = goal.period ?? 'week';
  const firstStart = goalPeriodStart(goal.startsOn, period);
  const reference =
    today < firstStart
      ? firstStart
      : goal.endsOn !== undefined && today > goal.endsOn
        ? goal.endsOn
        : today;
  const from = goalPeriodStart(reference, period);
  const to = goalPeriodEnd(reference, period);
  const list = periodWorkouts(goal, workouts, from, to).filter((workout) => workout.date <= today);
  const segments: GoalSegment[] = [];
  for (const workout of list) {
    const value = contribution(goal, workout);
    const known = segments.find((segment) => segment.memberId === workout.memberId);
    if (known) known.value += value;
    else segments.push({ memberId: workout.memberId, value });
  }
  const value = segments.reduce((sum, segment) => sum + segment.value, 0);
  const running = today >= from && today <= to;
  const elapsed = daysBetween(from, today) + 1;
  const projection =
    goal.kind === 'amount' && running && elapsed >= 2 && value > 0
      ? (value / elapsed) * (daysBetween(from, to) + 1)
      : undefined;

  let reachedOn: ISODate | undefined;
  if (singlePeriod(goal)) {
    let sum = 0;
    for (const workout of [...list].sort((a, b) => a.date.localeCompare(b.date))) {
      sum += contribution(goal, workout);
      if (sum >= goal.target - 1e-9) {
        reachedOn = workout.date;
        break;
      }
    }
  }

  let streak = 0;
  if (goal.kind === 'frequency' && running) {
    const reached = (start: ISODate) =>
      sumOf(goal, periodWorkouts(goal, workouts, start, goalPeriodEnd(start, period))) >=
      goal.target;
    let start = from;
    if (!reached(start)) start = goalPreviousPeriodStart(start, period);
    while (start >= firstStart && reached(start)) {
      streak += 1;
      start = goalPreviousPeriodStart(start, period);
    }
  }

  return {
    kind: 'period',
    from,
    to,
    value,
    target: goal.target,
    fraction: Math.min(1, value / goal.target),
    daysLeft: Math.max(0, daysBetween(today, to)),
    segments,
    ...(projection !== undefined ? { projection } : {}),
    streak,
    ...(reachedOn ? { reachedOn } : {}),
  };
}

/** REQ-007 to REQ-010: how far the goal is on the day. */
export function goalProgress(
  goal: SportGoal,
  workouts: readonly Workout[],
  today: ISODate,
): GoalProgress {
  if (goal.kind === 'distance') return distanceProgress(goal, workouts, today);
  return goal.kind === 'performance'
    ? performanceProgress(goal, workouts, today)
    : periodProgress(goal, workouts, today);
}

export type GoalState = 'upcoming' | 'active' | 'reached' | 'expired' | 'archived';

/** REQ-006 (Entscheidung 11): archived, reached, expired, not yet begun, or running. */
export function goalState(goal: SportGoal, progress: GoalProgress, today: ISODate): GoalState {
  if (goal.archivedOn) return 'archived';
  if (progress.reachedOn) return 'reached';
  if (goal.endsOn !== undefined && goal.endsOn < today) return 'expired';
  const firstStart = goal.period ? goalPeriodStart(goal.startsOn, goal.period) : goal.startsOn;
  return today < firstStart ? 'upcoming' : 'active';
}

/** A former member's goal: no person, not shared (REQ-014). */
export const isFormerGoal = (goal: SportGoal) => goal.memberId === null && !goal.shared;

// --- Texts ---------------------------------------------------------------------------------------

function amountText(value: number, goal: SportGoal): string {
  return goal.kind === 'frequency' ? String(Math.round(value)) : formatDecimal(value);
}

function unitText(goal: SportGoal): string {
  if (goal.kind === 'frequency') return '';
  return goal.metric === 'km' ? ' km' : ' Stunden';
}

function daysLeftText(daysLeft: number): string {
  if (daysLeft === 0) return 'letzter Tag';
  return `noch ${daysLeft} ${daysLeft === 1 ? 'Tag' : 'Tage'}`;
}

/** „2 von 3 · noch 4 Tage“, „80 kg · bis 31.3.“, „startet am 1.1.“ (REQ-007 to REQ-010). */
export function goalProgressText(goal: SportGoal, progress: GoalProgress, today: ISODate): string {
  const state = goalState(goal, progress, today);
  if (state === 'upcoming') return `startet am ${formatShortDate(goal.startsOn)}`;
  if (progress.kind === 'distance') {
    const { best } = progress;
    if (best === undefined) {
      return progress.beatenBefore
        ? `seit dem ${formatShortDate(goal.startsOn)} noch keine Zeit`
        : 'noch keine Zeit';
    }
    if (progress.reachedOn) return `${formatDuration(best)} · erreicht`;
    // „Unter 25:00“: 25:00 itself is a second short.
    const missing = Math.max(1, best - goal.target);
    return `bisher ${formatDuration(best)} · noch ${formatDuration(missing)}`;
  }
  if (progress.kind === 'performance') {
    const value =
      progress.current === undefined
        ? 'noch kein Wert'
        : formatGoalValue(progress.current, goal.metric);
    if (progress.reachedOn) return `${value} · erreicht`;
    // Spec 0201, REQ-014: „bis 16.2.“ stands in the title already.
    return value;
  }
  const amounts = `${amountText(progress.value, goal)} von ${amountText(goal.target, goal)}${unitText(goal)}`;
  if (progress.value >= goal.target - 1e-9) return `${amounts} · erreicht`;
  if (today < progress.from || today > progress.to) return amounts;
  return `${amounts} · ${daysLeftText(progress.daysLeft)}`;
}

/** Spec 0234, AC-005: the course in words, „Zuletzt 27:10 · 26:40 · 26:10“ (the newest last). */
export function goalCourseText(progress: GoalProgress): string | undefined {
  if (progress.kind !== 'distance' || progress.times.length === 0) return undefined;
  return `Zuletzt ${progress.times
    .slice(-3)
    .map((time) => formatDuration(time.durationS))
    .join(' · ')}`;
}

/** REQ-008: „Hochrechnung ≈ 131 km“. */
export function projectionText(goal: SportGoal, progress: GoalProgress): string | undefined {
  if (progress.kind !== 'period' || progress.projection === undefined) return undefined;
  const value = goal.metric === 'km' ? Math.round(progress.projection) : progress.projection;
  return `Hochrechnung ≈ ${formatDecimal(value)}${unitText(goal)}`;
}

/** REQ-009: whether the trend reaches the target by „Bis“, always as an estimate. */
export function trendText(goal: SportGoal, progress: GoalProgress): string | undefined {
  if (progress.kind !== 'performance' || progress.reachedOn || !goal.endsOn) return undefined;
  if (progress.trend.status === 'unknown') {
    return `Für eine Schätzung braucht es ${TREND_MIN_TRAININGS} Trainings mit ${goal.exerciseName ?? 'der Übung'}`;
  }
  const value = `≈ ${formatGoalValue(progress.trend.projected, goal.metric)} am ${formatShortDate(goal.endsOn)}`;
  return progress.trend.status === 'enough'
    ? `Trend reicht: ${value} (geschätzt)`
    : `Trend reicht nicht: ${value} (geschätzt)`;
}

/** REQ-007: „3 Wochen in Folge“, „2 Monate in Folge“; nothing under two. */
export function goalStreakText(streak: number, period: GoalPeriod | undefined): string | undefined {
  if (streak < 2) return undefined;
  const unit =
    period === 'month'
      ? 'Monate'
      : period === 'quarter'
        ? 'Quartale'
        : period === 'year'
          ? 'Jahre'
          : 'Wochen';
  return `${streak} ${unit} in Folge`;
}

/** REQ-006: „Erreicht am 12.2.“, „Abgelaufen am 31.3.“, „Archiviert am 9.12.“. */
export function goalClosedText(
  goal: SportGoal,
  progress: GoalProgress,
  state: GoalState,
): string | undefined {
  if (state === 'archived' && goal.archivedOn)
    return `Archiviert am ${formatShortDate(goal.archivedOn)}`;
  if (state === 'reached' && progress.reachedOn)
    return `Erreicht am ${formatShortDate(progress.reachedOn)}`;
  if (state === 'expired' && goal.endsOn) return `Abgelaufen am ${formatShortDate(goal.endsOn)}`;
  return undefined;
}

// --- Where goals stand ---------------------------------------------------------------------------

export interface ShownGoal {
  goal: SportGoal;
  progress: GoalProgress;
  state: GoalState;
}

function shownGoal(goal: SportGoal, workouts: readonly Workout[], today: ISODate): ShownGoal {
  const progress = goalProgress(goal, workouts, today);
  return { goal, progress, state: goalState(goal, progress, today) };
}

/** Entscheidung 15: the goals of the people shown, and the shared ones. */
const ofPeople = (goal: SportGoal, shown: readonly Id[]) =>
  goal.shared || (goal.memberId !== null && shown.includes(goal.memberId));

/** REQ-011 (AC-031, AC-032): running and coming goals, and those reached in the last 7 days. */
export function todayGoals(
  goals: readonly SportGoal[],
  workouts: readonly Workout[],
  shown: readonly Id[],
  today: ISODate,
): ShownGoal[] {
  const since = addDays(today, 1 - REACHED_SHOWN_DAYS);
  return goals
    .filter((goal) => ofPeople(goal, shown))
    .map((goal) => shownGoal(goal, workouts, today))
    .filter(
      (each) =>
        each.state === 'active' ||
        each.state === 'upcoming' ||
        (each.state === 'reached' && (each.progress.reachedOn ?? '') >= since),
    );
}

const closingDay = (each: ShownGoal) =>
  each.goal.archivedOn ?? each.progress.reachedOn ?? each.goal.endsOn ?? each.goal.startsOn;

/** REQ-012: „Aktiv“ and „Abgeschlossen“ (newest first); former members' goals with „Alle“. */
export function goalSections(
  goals: readonly SportGoal[],
  workouts: readonly Workout[],
  shown: readonly Id[],
  includeFormer: boolean,
  today: ISODate,
): { active: ShownGoal[]; closed: ShownGoal[] } {
  const active: ShownGoal[] = [];
  const closed: ShownGoal[] = [];
  for (const goal of goals) {
    const former = isFormerGoal(goal);
    if (former ? !includeFormer : !ofPeople(goal, shown)) continue;
    const each = shownGoal(goal, workouts, today);
    if (!former && (each.state === 'active' || each.state === 'upcoming')) active.push(each);
    else closed.push(each);
  }
  closed.sort((a, b) => closingDay(b).localeCompare(closingDay(a)));
  return { active, closed };
}

const CHART_METRIC: Partial<Record<ProgressMetric, PerformanceMetric>> = {
  weight: 'weight',
  reps: 'reps',
  time: 'time',
};

/**
 * REQ-013 (AC-036, AC-037): the running Leistungsziele of the people shown for the exercise of the
 * chart and its value; none for volume, 1RM or × body weight.
 */
export function chartGoals(
  goals: readonly SportGoal[],
  workouts: readonly Workout[],
  exercise: { key: string; name: string },
  metric: ProgressMetric,
  shown: readonly Id[],
  today: ISODate,
): SportGoal[] {
  const wanted = CHART_METRIC[metric];
  if (!wanted) return [];
  return goals.filter((goal) => {
    if (goal.kind !== 'performance' || goal.metric !== wanted) return false;
    if (goal.memberId === null || !shown.includes(goal.memberId)) return false;
    const same =
      exercise.key === `id:${goal.exerciseId}` ||
      normalizeText(exercise.name) === normalizeText(goal.exerciseName ?? '');
    return same && shownGoal(goal, workouts, today).state === 'active';
  });
}

/** REQ-013 (AC-036): the line under the chart, „Ziel 90 kg bis 31.3. · Trend reicht: …“. */
export function chartGoalText(
  goal: SportGoal,
  workouts: readonly Workout[],
  today: ISODate,
): string {
  const by = goal.endsOn ? ` bis ${formatShortDate(goal.endsOn)}` : '';
  const trend = trendText(goal, goalProgress(goal, workouts, today));
  return `Ziel ${formatGoalValue(goal.target, goal.metric)}${by}${trend ? ` · ${trend}` : ''}`;
}

/** The Leistungsziel's value of an Erfassungsart; none for „Strecke/Zeit“ and „Versuch“. */
export function performanceMetricOf(logType: string): PerformanceMetric | undefined {
  const type = exerciseLogType({ logType });
  if (type === 'weight_reps') return 'weight';
  if (type === 'reps') return 'reps';
  if (type === 'time') return 'time';
  return undefined;
}

export interface ExerciseGoalChoice {
  id: Id;
  name: string;
  metric: PerformanceMetric;
}

/**
 * AC-009: the exercises of the catalogue a Leistungsziel can have; without a query the person's
 * from her newest trainings, otherwise those whose name or alias contains the query.
 */
export function exerciseGoalChoices(
  catalogue: readonly { id: Id; name: string; logType: string; aliases?: readonly string[] }[],
  workouts: readonly Workout[],
  memberId: Id,
  query: string,
  limit = 8,
): ExerciseGoalChoice[] {
  const choices = catalogue.flatMap((item) => {
    const metric = performanceMetricOf(item.logType);
    return metric ? [{ id: item.id, name: item.name, metric, aliases: item.aliases ?? [] }] : [];
  });
  const q = normalizeText(query);
  if (q !== '') {
    return choices
      .filter((item) =>
        [item.name, ...item.aliases].some((name) => normalizeText(name).includes(q)),
      )
      .slice(0, limit)
      .map(({ aliases: _aliases, ...choice }) => choice);
  }
  const recent: ExerciseGoalChoice[] = [];
  const mine = workouts
    .filter((workout) => workout.memberId === memberId && workout.status === 'done')
    .sort((a, b) => b.date.localeCompare(a.date));
  for (const workout of mine) {
    for (const exercise of workout.exercises) {
      const item = choices.find((choice) => choice.id === exercise.exerciseId);
      if (item && !recent.some((choice) => choice.id === item.id)) {
        recent.push({ id: item.id, name: item.name, metric: item.metric });
      }
    }
  }
  return recent.slice(0, limit);
}
