// Sport's Auswertung (spec 0137): the Duell der Woche on „Heute“, the Wochenserie, the comparison
// with last week, the newest Bestwerte, and „Fortschritt“ per exercise and per person. Everything
// is computed from the cached trainings, so it reads the same with and without network.
import type { WeightEntry } from '../body';
import { addDays, formatShortDate, isoWeekday, isoWeekNumber, startOfWeek } from '../dates';
import type { ExerciseLogType } from '../sport-catalog';
import { normalizeText } from '../text';
import type { Id, ISODate } from '../types';
import type { Workout, WorkoutExercise, WorkoutSet } from '../workouts';
import { recentRouteBests } from './routes';
import { recentTrackBests, trainingDistanceM } from './track';
import { bestSetId, exerciseLogType, formatVolume, setsSummary, unsureFields } from './training';
import { formatDuration, formatKg, formatMeters } from './units';

// --- Personen-Filter ----------------------------------------------------------------------------

/** „Alle“ or one member (Entscheidung 10). */
export type SportPersonFilter = 'all' | Id;

/** AC-024: a stored value read back; anything else than a current member is „Alle“. */
export function sportPersonFilter(raw: unknown, memberIds: readonly Id[]): SportPersonFilter {
  return typeof raw === 'string' && memberIds.includes(raw) ? raw : 'all';
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * AC-023: the choices kept on the device, per signed-in person (her id → `all` or a member's id).
 * Stored values are untrusted: anything else is dropped.
 */
export function parseSportPersonFilters(raw: unknown): Record<Id, SportPersonFilter> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  const filters: Record<Id, SportPersonFilter> = {};
  for (const [me, value] of Object.entries(raw)) {
    if (UUID.test(me) && typeof value === 'string' && (value === 'all' || UUID.test(value))) {
      filters[me] = value;
    }
  }
  return filters;
}

/** AC-022: the people a page shows: me first, then the others in their order; or one person. */
export function peopleShown(
  filter: SportPersonFilter,
  memberIds: readonly Id[],
  me: Id | undefined,
): Id[] {
  if (filter !== 'all' && memberIds.includes(filter)) return [filter];
  return [
    ...memberIds.filter((member) => member === me),
    ...memberIds.filter((member) => member !== me),
  ];
}

// --- Weeks --------------------------------------------------------------------------------------

/** Entscheidung 2: only finished trainings of a person count. */
const counts = (workout: Workout, memberId: Id) =>
  workout.status === 'done' && workout.memberId === memberId;

export interface WeekNumbers {
  trainings: number;
  minutes: number;
  /** Repetitions × kg of the ticked sets (Entscheidung 6). */
  volumeKg: number;
  /** Monday … Sunday: a training that day. */
  days: boolean[];
}

function volumeOf(exercises: readonly WorkoutExercise[]): number {
  let volume = 0;
  for (const exercise of exercises) {
    for (const set of exercise.sets) {
      if (set.doneAt && set.reps !== undefined && set.weightKg !== undefined) {
        volume += set.reps * set.weightKg;
      }
    }
  }
  return volume;
}

/**
 * AC-001: a person's week from its Monday; `untilWeekday` (1 = Monday … 7 = Sunday) cuts it off,
 * for the same span of last week (Entscheidung 4).
 */
export function weekNumbers(
  workouts: readonly Workout[],
  memberId: Id,
  weekStart: ISODate,
  untilWeekday = 7,
): WeekNumbers {
  const end = addDays(weekStart, untilWeekday - 1);
  const days = [false, false, false, false, false, false, false];
  let trainings = 0;
  let seconds = 0;
  let volumeKg = 0;
  for (const workout of workouts) {
    if (!counts(workout, memberId) || workout.date < weekStart || workout.date > end) continue;
    trainings += 1;
    seconds += trainingSeconds(workout);
    volumeKg += volumeOf(workout.exercises);
    days[isoWeekday(workout.date) - 1] = true;
  }
  return { trainings, minutes: Math.round(seconds / 60), volumeKg, days };
}

/** Spec 0155, AC-023, AC-024: a spread of ticks this short or long says nothing about the time. */
const DERIVED_MIN_S = 60;
const DERIVED_MAX_S = 4 * 60 * 60;

/**
 * Spec 0155, REQ-009: how long a training counts: its Dauer, else the time from its first to its
 * last tick (1 min to 4 h; ticks at one moment, e.g. from the Mitschrift, count nothing).
 */
export function trainingSeconds(workout: Pick<Workout, 'durationS' | 'exercises'>): number {
  if (workout.durationS !== null) return workout.durationS;
  let first = Number.POSITIVE_INFINITY;
  let last = Number.NEGATIVE_INFINITY;
  for (const exercise of workout.exercises) {
    for (const set of exercise.sets) {
      const at = set.doneAt === undefined ? Number.NaN : Date.parse(set.doneAt);
      if (Number.isNaN(at)) continue;
      first = Math.min(first, at);
      last = Math.max(last, at);
    }
  }
  const seconds = Math.round((last - first) / 1000);
  return Number.isFinite(seconds) && seconds >= DERIVED_MIN_S && seconds <= DERIVED_MAX_S
    ? seconds
    : 0;
}

/** „1 Training“, „2 Trainings“. */
export function trainingsText(count: number): string {
  return `${count} ${count === 1 ? 'Training' : 'Trainings'}`;
}

/**
 * REQ-002 (Entscheidung 3): weeks in a row with a finished training; the current week counts once
 * it has one and does not break the streak while it runs.
 */
export function weekStreak(workouts: readonly Workout[], memberId: Id, today: ISODate): number {
  const weeks = new Set<ISODate>();
  for (const workout of workouts) {
    if (counts(workout, memberId) && workout.date <= today) weeks.add(startOfWeek(workout.date));
  }
  let week = startOfWeek(today);
  if (!weeks.has(week)) week = addDays(week, -7);
  let streak = 0;
  while (weeks.has(week)) {
    streak += 1;
    week = addDays(week, -7);
  }
  return streak;
}

/** „4 Wochen in Folge“; nothing under two weeks. */
export function streakText(weeks: number): string | undefined {
  return weeks >= 2 ? `${weeks} Wochen in Folge` : undefined;
}

const signed = (value: number) => (value > 0 ? `+${value}` : `−${-value}`);

/** AC-010 to AC-013: „+1 Training · +65 min ggü. Vorwoche“, „wie Vorwoche“, or nothing. */
export function weekChangeText(current: WeekNumbers, previous: WeekNumbers): string | undefined {
  if (current.trainings === 0 && previous.trainings === 0) return undefined;
  const trainings = current.trainings - previous.trainings;
  const minutes = current.minutes - previous.minutes;
  if (trainings === 0 && minutes === 0) return 'wie Vorwoche';
  const parts: string[] = [];
  if (trainings !== 0) {
    parts.push(`${signed(trainings)} ${Math.abs(trainings) === 1 ? 'Training' : 'Trainings'}`);
  }
  if (minutes !== 0) parts.push(`${signed(minutes)} min`);
  return `${parts.join(' · ')} ggü. Vorwoche`;
}

export interface DuelRow {
  memberId: Id;
  week: WeekNumbers;
  streak: number;
  change?: string;
}

/** REQ-001 to REQ-003: one row per person shown, in the order given. */
export function duelRows(
  workouts: readonly Workout[],
  memberIds: readonly Id[],
  today: ISODate,
): DuelRow[] {
  const monday = startOfWeek(today);
  const weekday = isoWeekday(today);
  return memberIds.map((memberId) => {
    const week = weekNumbers(workouts, memberId, monday);
    const before = weekNumbers(workouts, memberId, addDays(monday, -7), weekday);
    const change = weekChangeText(weekNumbers(workouts, memberId, monday, weekday), before);
    return {
      memberId,
      week,
      streak: weekStreak(workouts, memberId, today),
      ...(change ? { change } : {}),
    };
  });
}

/** „Nadjas“, „Klaus’“. */
export function genitive(name: string): string {
  return /[sßxz]$/i.test(name) ? `${name}’` : `${name}s`;
}

/** AC-004: „Duell · KW 50“, „Meine Woche · KW 50“, „Nadjas Woche · KW 50“. */
export function duelTitle(
  shown: readonly Id[],
  me: Id | undefined,
  names: Record<string, string>,
  today: ISODate,
): string {
  const week = `KW ${isoWeekNumber(today)}`;
  if (shown.length !== 1) return `Duell · ${week}`;
  const only = shown[0]!;
  if (only === me) return `Meine Woche · ${week}`;
  return `${genitive(names[only] ?? 'Ihre')} Woche · ${week}`;
}

// --- Bestwerte ----------------------------------------------------------------------------------

/** REQ-004: how far back „Neue Bestwerte“ look. */
export const RECENT_BEST_DAYS = 28;
export const RECENT_BEST_LIMIT = 3;

export interface RecentBest {
  workout: Workout;
  exercise: WorkoutExercise;
  set: WorkoutSet;
  memberId: Id;
}

/** AC-014 to AC-017 (Entscheidung 9): the Bestwerte of the Trainingsmodus, newest first. */
export function recentBests(
  workouts: readonly Workout[],
  memberIds: readonly Id[],
  today: ISODate,
  limit = RECENT_BEST_LIMIT,
): RecentBest[] {
  const from = addDays(today, 1 - RECENT_BEST_DAYS);
  const found: RecentBest[] = [];
  for (const workout of workouts) {
    const memberId = workout.memberId;
    if (memberId === null || !memberIds.includes(memberId) || workout.status !== 'done') continue;
    if (workout.date < from || workout.date > today) continue;
    for (const exercise of workout.exercises) {
      const setId = bestSetId(workouts, workout, exercise);
      const set = exercise.sets.find((candidate) => candidate.id === setId);
      if (set) found.push({ workout, exercise, set, memberId });
    }
  }
  return found
    .sort(
      (a, b) =>
        b.workout.date.localeCompare(a.workout.date) ||
        b.workout.editedAt.localeCompare(a.workout.editedAt),
    )
    .slice(0, limit);
}

const newestFirst = (a: { workout: Workout }, b: { workout: Workout }) =>
  b.workout.date.localeCompare(a.workout.date) ||
  b.workout.editedAt.localeCompare(a.workout.editedAt);

/** One line of „Neue Bestwerte“: a set or a Bestwert of a Strecke (spec 0139, REQ-011). */
export interface RecentBestItem {
  key: string;
  title: string;
  value: string;
  workout: Workout;
  memberId: Id;
}

/** Spec 0139, AC-038: the Bestwerte of sets and of a Strecke together, newest first. */
export function recentBestItems(
  workouts: readonly Workout[],
  memberIds: readonly Id[],
  today: ISODate,
  limit = RECENT_BEST_LIMIT,
): RecentBestItem[] {
  const tracks = recentTrackBests(workouts, memberIds, today, RECENT_BEST_DAYS).map((found) => ({
    key: `${found.workout.id}-${found.best.kind}`,
    title: found.best.label,
    value: found.best.value,
    workout: found.workout,
    memberId: found.memberId,
  }));
  // Spec 0144, REQ-006: „Schwerster Top · Bouldern“ among them.
  const routes = recentRouteBests(workouts, memberIds, today, RECENT_BEST_DAYS).map((found) => ({
    key: `${found.workout.id}-${found.best.kind}`,
    title: found.best.label,
    value: found.best.value,
    workout: found.workout,
    memberId: found.memberId,
  }));
  const sets = recentBests(workouts, memberIds, today, Infinity).map((found) => ({
    key: `${found.workout.id}-${found.exercise.id}`,
    title: found.exercise.name,
    value: bestSetText(found.set, found.exercise.logType ?? 'weight_reps'),
    workout: found.workout,
    memberId: found.memberId,
  }));
  return [...tracks, ...routes, ...sets].sort(newestFirst).slice(0, limit);
}

/** „80 kg × 5“, „12 Wdh.“, „1:30“, „5 000 m“. */
export function bestSetText(set: WorkoutSet, logType: string): string {
  switch (exerciseLogType({ logType })) {
    case 'reps':
      return set.weightKg !== undefined && set.weightKg > 0
        ? `${formatKg(set.weightKg)} kg × ${set.reps ?? 0}`
        : `${set.reps ?? 0} Wdh.`;
    case 'time':
      return formatDuration(set.durationS ?? 0);
    case 'distance_time':
      return formatMeters(set.distanceM ?? 0);
    case 'attempts':
      return `${set.attempts ?? 0} Versuche`;
    default:
      return set.reps !== undefined
        ? `${formatKg(set.weightKg ?? 0)} kg × ${set.reps}`
        : `${formatKg(set.weightKg ?? 0)} kg`;
  }
}

// --- Fortschritt --------------------------------------------------------------------------------

/** REQ-009: the ranges, weeks up to and including the current one. */
export const PROGRESS_RANGES = [
  { weeks: 4, label: '4 Wochen' },
  { weeks: 12, label: '12 Wochen' },
  { weeks: 26, label: '6 Monate' },
  { weeks: 52, label: '1 Jahr' },
] as const;
export const DEFAULT_PROGRESS_WEEKS = 12;

/** The Mondays of the last `weeks` weeks, oldest first, the current one last. */
export function rangeWeekStarts(today: ISODate, weeks: number): ISODate[] {
  const current = startOfWeek(today);
  return Array.from({ length: weeks }, (_, index) => addDays(current, (index - weeks + 1) * 7));
}

/** „KW 49“, the current week „jetzt“. */
export function weekLabel(weekStart: ISODate, today: ISODate): string {
  return weekStart === startOfWeek(today) ? 'jetzt' : `KW ${isoWeekNumber(weekStart)}`;
}

/** A person's kilometres of the week, one decimal (spec 0139, REQ-012, Entscheidung 10). */
function weekKm(workouts: readonly Workout[], memberId: Id, weekStart: ISODate): number {
  const end = addDays(weekStart, 6);
  let meters = 0;
  for (const workout of workouts) {
    if (!counts(workout, memberId) || workout.date < weekStart || workout.date > end) continue;
    meters += trainingDistanceM(workout);
  }
  return Math.round(meters / 100) / 10;
}

/** AC-032: a person's trainings, minutes and (spec 0139, AC-039) kilometres per week. */
export function personWeeks(
  workouts: readonly Workout[],
  memberId: Id,
  weekStarts: readonly ISODate[],
): { trainings: number; minutes: number; km: number }[] {
  return weekStarts.map((weekStart) => {
    const week = weekNumbers(workouts, memberId, weekStart);
    return {
      trainings: week.trainings,
      minutes: week.minutes,
      km: weekKm(workouts, memberId, weekStart),
    };
  });
}

export type WeekMeasure = 'minutes' | 'trainings' | 'km';

/** Spec 0139, AC-039, AC-040: „Kilometer“ only when the people shown have a Strecke in the range. */
export function weekMeasures(
  workouts: readonly Workout[],
  memberIds: readonly Id[],
  weekStarts: readonly ISODate[],
): WeekMeasure[] {
  const km = memberIds.some((memberId) =>
    weekStarts.some((weekStart) => weekKm(workouts, memberId, weekStart) > 0),
  );
  // Spec 0155, AC-025: „Trainings“ first, most trainings carry no Dauer.
  return km ? ['trainings', 'minutes', 'km'] : ['trainings', 'minutes'];
}

/** What a chart of an exercise shows (REQ-007). */
export type ProgressMetric =
  'weight' | 'oneRm' | 'volume' | 'relative' | 'reps' | 'time' | 'distance';

export const METRIC_LABELS: Record<ProgressMetric, string> = {
  weight: 'Gewicht',
  oneRm: '1RM geschätzt',
  volume: 'Volumen',
  relative: '× Körpergewicht',
  reps: 'Wiederholungen',
  time: 'Zeit',
  distance: 'Strecke',
};

/** The metrics an Erfassungsart offers; „× Körpergewicht“ only with weight entries (AC-029). */
export function metricsFor(logType: ExerciseLogType, hasWeights: boolean): ProgressMetric[] {
  switch (logType) {
    case 'weight_reps':
      return hasWeights ? ['weight', 'oneRm', 'volume', 'relative'] : ['weight', 'oneRm', 'volume'];
    case 'reps':
      return ['reps'];
    case 'time':
      return ['time'];
    case 'distance_time':
      return ['distance'];
    default:
      return [];
  }
}

/** Epley up to this many repetitions (Entscheidung 7). */
export const ONE_REP_MAX_REPS = 12;

/** AC-026, AC-027: Epley, rounded to 0.5 kg; one repetition is the weight itself. */
export function estimatedOneRepMax(weightKg: number, reps: number): number | undefined {
  if (reps < 1 || reps > ONE_REP_MAX_REPS || weightKg <= 0) return undefined;
  const estimate = reps === 1 ? weightKg : weightKg * (1 + reps / 30);
  return Math.round(estimate * 2) / 2;
}

/** The Erfassungsarten with a best value (attempts have none). */
const RANKED: ReadonlySet<ExerciseLogType> = new Set([
  'weight_reps',
  'reps',
  'time',
  'distance_time',
]);

/** Entscheidung 15: one key for the same exercise across trainings and people. */
export function exerciseKey(exercise: Pick<WorkoutExercise, 'exerciseId' | 'name'>): string {
  return exercise.exerciseId ? `id:${exercise.exerciseId}` : `name:${normalizeText(exercise.name)}`;
}

export interface ProgressExercise {
  key: string;
  name: string;
  logType: ExerciseLogType;
  /** Trainings with ticked sets in the range. */
  trainings: number;
}

const tickedSets = (exercise: WorkoutExercise) => exercise.sets.filter((set) => set.doneAt);

/** A person's finished trainings in the range, of the people shown. */
function inRange(workout: Workout, memberIds: readonly Id[], from: ISODate): boolean {
  return (
    workout.status === 'done' &&
    workout.memberId !== null &&
    memberIds.includes(workout.memberId) &&
    workout.date >= from
  );
}

/** AC-025, AC-031: the exercises with ticked sets in the range, most trainings first. */
export function progressExercises(
  workouts: readonly Workout[],
  memberIds: readonly Id[],
  from: ISODate,
): ProgressExercise[] {
  const byKey = new Map<string, ProgressExercise & { newest: ISODate }>();
  for (const workout of workouts) {
    if (!inRange(workout, memberIds, from)) continue;
    const seen = new Set<string>();
    for (const exercise of workout.exercises) {
      const logType = exerciseLogType(exercise);
      if (!RANKED.has(logType) || tickedSets(exercise).length === 0) continue;
      const key = exerciseKey(exercise);
      if (seen.has(key)) continue;
      seen.add(key);
      const known = byKey.get(key);
      if (!known) {
        byKey.set(key, {
          key,
          name: exercise.name.trim(),
          logType,
          trainings: 1,
          newest: workout.date,
        });
      } else {
        known.trainings += 1;
        // The name of the newest training, as the catalogue may have renamed it.
        if (workout.date > known.newest) {
          known.name = exercise.name.trim();
          known.newest = workout.date;
        }
      }
    }
  }
  return [...byKey.values()]
    .sort((a, b) => b.trainings - a.trainings || a.name.localeCompare(b.name, 'de'))
    .map(({ newest: _newest, ...exercise }) => exercise);
}

/** One training with an exercise, for the chart and the table (REQ-007). */
export interface ExerciseSession {
  workout: Workout;
  memberId: Id;
  date: ISODate;
  exercise: WorkoutExercise;
  /** Its ticked sets. */
  sets: WorkoutSet[];
  /** The heaviest ticked set; for other Erfassungsarten the best one. */
  best: WorkoutSet;
  /** A Bestwert of that training (the Trainingsmodus' frame). */
  record: boolean;
}

function bestOf(sets: readonly WorkoutSet[], logType: ExerciseLogType): WorkoutSet {
  const value = (set: WorkoutSet): number[] => {
    switch (logType) {
      case 'reps':
        return [set.reps ?? 0, set.weightKg ?? 0];
      case 'time':
        return [set.durationS ?? 0];
      case 'distance_time':
        return [set.distanceM ?? 0];
      default:
        return [set.weightKg ?? 0, set.reps ?? 0];
    }
  };
  // Spec 0154 (R-08): a value read unsure is no Bestwert while a sure set is there.
  const sure = sets.filter((set) => unsureFields(set).length === 0);
  const candidates = sure.length > 0 ? sure : sets;
  let best = candidates[0]!;
  for (const set of candidates.slice(1)) {
    const [a, b] = [value(set), value(best)];
    const index = a.findIndex((item, i) => item !== b[i]);
    if (index >= 0 && a[index]! > b[index]!) best = set;
  }
  return best;
}

/** AC-025, AC-033: the trainings of the exercise in the range, oldest first. */
export function exerciseSessions(
  workouts: readonly Workout[],
  key: string,
  memberIds: readonly Id[],
  from: ISODate,
): ExerciseSession[] {
  const sessions: ExerciseSession[] = [];
  for (const workout of workouts) {
    if (!inRange(workout, memberIds, from)) continue;
    const exercise = workout.exercises.find(
      (candidate) => exerciseKey(candidate) === key && tickedSets(candidate).length > 0,
    );
    if (!exercise) continue;
    const sets = tickedSets(exercise);
    sessions.push({
      workout,
      memberId: workout.memberId!,
      date: workout.date,
      exercise,
      sets,
      best: bestOf(sets, exerciseLogType(exercise)),
      record: bestSetId(workouts, workout, exercise) !== undefined,
    });
  }
  return sessions.sort(
    (a, b) => a.date.localeCompare(b.date) || a.workout.editedAt.localeCompare(b.workout.editedAt),
  );
}

/** AC-029 (Entscheidung 8): the weight on or before the day, else the first one after it. */
export function relativeStrength(
  oneRmKg: number,
  date: ISODate,
  entries: readonly WeightEntry[],
): number | undefined {
  let before: WeightEntry | undefined;
  let after: WeightEntry | undefined;
  for (const entry of entries) {
    if (entry.date <= date) {
      if (!before || entry.date >= before.date) before = entry;
    } else if (!after || entry.date < after.date) {
      after = entry;
    }
  }
  const body = (before ?? after)?.weightKg;
  return body ? oneRmKg / body : undefined;
}

function sessionValue(
  session: ExerciseSession,
  metric: ProgressMetric,
  entries: readonly WeightEntry[],
): number | undefined {
  const oneRm = () => {
    let best: number | undefined;
    for (const set of session.sets) {
      if (set.weightKg === undefined || set.reps === undefined) continue;
      const estimate = estimatedOneRepMax(set.weightKg, set.reps);
      if (estimate !== undefined && (best === undefined || estimate > best)) best = estimate;
    }
    return best;
  };
  switch (metric) {
    case 'weight':
      return session.best.weightKg;
    case 'oneRm':
      return oneRm();
    case 'relative': {
      const estimate = oneRm();
      return estimate === undefined ? undefined : relativeStrength(estimate, session.date, entries);
    }
    case 'volume':
      return volumeOf([{ ...session.exercise, sets: session.sets }]);
    case 'reps':
      return session.best.reps;
    case 'time':
      return session.best.durationS;
    case 'distance':
      return session.best.distanceM;
  }
}

export interface MetricPoint {
  date: ISODate;
  value: number;
}

/** A person's line of a metric, one point per training (AC-025, AC-026, AC-029). */
export function metricSeries(
  sessions: readonly ExerciseSession[],
  memberId: Id,
  metric: ProgressMetric,
  weightEntries: readonly WeightEntry[],
): MetricPoint[] {
  const own = weightEntries.filter((entry) => entry.memberId === memberId);
  const points: MetricPoint[] = [];
  for (const session of sessions) {
    if (session.memberId !== memberId) continue;
    const value = sessionValue(session, metric, own);
    if (value !== undefined) points.push({ date: session.date, value });
  }
  return points;
}

/** AC-028: the exercise's volume per week of the range. */
export function weeklyExerciseVolume(
  sessions: readonly ExerciseSession[],
  memberId: Id,
  weekStarts: readonly ISODate[],
): number[] {
  return weekStarts.map((weekStart) => {
    const end = addDays(weekStart, 6);
    return sessions
      .filter((session) => session.memberId === memberId)
      .filter((session) => session.date >= weekStart && session.date <= end)
      .reduce((sum, session) => sum + (sessionValue(session, 'volume', []) ?? 0), 0);
  });
}

/** „80 kg“, „≈ 93,5 kg“, „2,1 t“, „1,17 ×“, „12 Wdh.“, „1:35“, „5 200 m“. */
export function formatMetric(value: number, metric: ProgressMetric): string {
  switch (metric) {
    case 'weight':
      return `${formatKg(value)} kg`;
    case 'oneRm':
      return `≈ ${formatKg(value)} kg`;
    case 'volume':
      return formatVolume(value);
    case 'relative':
      return `${(Math.round(value * 100) / 100).toFixed(2).replace('.', ',')} ×`;
    case 'reps':
      return `${value} Wdh.`;
    case 'time':
      return formatDuration(value);
    case 'distance':
      return formatMeters(value);
  }
}

const repsBased = (logType: ExerciseLogType) => logType === 'weight_reps' || logType === 'reps';

/**
 * AC-025; spec 0152, AC-029 (S-20): „8 · 8 · 6“ for weight and repetitions, the training's own
 * summary for the others.
 */
export function sessionSetsText(session: ExerciseSession): string {
  const logType = exerciseLogType(session.exercise);
  if (repsBased(logType)) {
    return session.sets.map((set) => (set.reps === undefined ? '–' : String(set.reps))).join(' · ');
  }
  return setsSummary(session.sets, logType);
}

/** Spec 0152, AC-029: the column's heading, „Wdh. je Satz“ where it lists repetitions. */
export function sessionSetsLabel(logType: string): string {
  return repsBased(exerciseLogType({ logType })) ? 'Wdh. je Satz' : 'Sätze';
}

/** A person's best set of an exercise over all trainings (spec 0152, REQ-005). */
export interface ExerciseBest {
  memberId: Id;
  date: ISODate;
  /** „80 kg × 8“, „1:30“. */
  text: string;
  workoutId: Id;
}

/** Spec 0152, REQ-005: an exercise's page — its trainings newest first and each person's best. */
export interface ExerciseHistory {
  sessions: ExerciseSession[];
  bests: ExerciseBest[];
}

/**
 * Spec 0152, AC-013, AC-016: the trainings of the catalogue exercise of the people shown, all of
 * them, newest first; only ticked sets of finished trainings count, as in „Fortschritt“. Bests in
 * the order of `memberIds`, none for a person without the exercise.
 */
export function exerciseHistory(
  workouts: readonly Workout[],
  exerciseId: Id,
  memberIds: readonly Id[],
): ExerciseHistory {
  const sessions = exerciseSessions(workouts, `id:${exerciseId}`, memberIds, '0000-01-01');
  const bests: ExerciseBest[] = [];
  for (const memberId of memberIds) {
    const own = sessions.filter((session) => session.memberId === memberId);
    const first = own[0];
    if (!first) continue;
    const logType = exerciseLogType(first.exercise);
    const best = bestOf(
      own.map((session) => session.best),
      logType,
    );
    const session = own.find((candidate) => candidate.best === best) ?? first;
    bests.push({
      memberId,
      date: session.date,
      text: bestSetText(best, logType),
      workoutId: session.workout.id,
    });
  }
  return { sessions: [...sessions].reverse(), bests };
}

/** AC-025: the best set's weight („77,5“), else its value as in „Neue Bestwerte“. */
export function sessionBestText(session: ExerciseSession): string {
  const logType = exerciseLogType(session.exercise);
  return logType === 'weight_reps' && session.best.weightKg !== undefined
    ? formatKg(session.best.weightKg)
    : bestSetText(session.best, logType);
}

/** AC-032: „140 min“, „1 260 min“ (thin space). */
export function minutesText(minutes: number): string {
  return `${String(minutes).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} min`;
}

/** The change since the first point, in the metric's own unit. */
function changeText(change: number, metric: ProgressMetric): string {
  const sign = change > 0 ? '+' : '−';
  const amount = Math.abs(change);
  switch (metric) {
    case 'relative':
      return `${sign}${(Math.round(amount * 100) / 100).toFixed(2).replace('.', ',')} ×`;
    case 'oneRm':
      return `${sign}${formatKg(amount)} kg`;
    default:
      return `${sign}${formatMetric(amount, metric)}`;
  }
}

/** AC-025: the newest value big, and „+7,5 kg seit 23.11.“ against the first in the range. */
export function progressHeadline(
  series: readonly MetricPoint[],
  metric: ProgressMetric,
): { value: string; change?: string } | undefined {
  const lastPoint = series[series.length - 1];
  const firstPoint = series[0];
  if (!lastPoint || !firstPoint) return undefined;
  // Spec 0201, REQ-013 (SA11-10): a day with several trainings counts with its best one, not with
  // whichever was edited last.
  const bestOn = (date: ISODate) =>
    Math.max(...series.filter((point) => point.date === date).map((point) => point.value));
  const last = bestOn(lastPoint.date);
  const value = formatMetric(last, metric);
  if (firstPoint.date === lastPoint.date) return { value };
  const change = last - bestOn(firstPoint.date);
  if (Math.abs(change) < 1e-9) return { value };
  return {
    value,
    change: `${changeText(change, metric)} seit ${formatShortDate(firstPoint.date)}`,
  };
}
