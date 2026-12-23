// Strecke und Laufen (spec 0139) as pure logic: which trainings have a Strecke, pace or speed per
// Sportart, the input of „Fertig“ and the sheet, the Bestwerte of a Strecke and the kilometres of a
// training. The Strecke's time is the training's duration (Entscheidung 2).
import { addDays } from '../dates';
import type { SportType } from '../sport-catalog';
import type { ISODate } from '../types';
import { WORKOUT_DURATION_MAX_S, WORKOUT_DURATION_MIN_S, type Workout } from '../workouts';
import {
  CADENCE_MAX,
  ELEVATION_MAX_M,
  HEART_RATE_MAX,
  HEART_RATE_MIN,
  KCAL_MAX,
  SPLIT_DURATION_MAX_S,
  STRIDE_MAX_CM,
  STRIDE_MIN_CM,
  TRACK_DISTANCE_MAX_M,
  TRACK_GOAL_MAX,
  TRACK_INTENSITIES,
  TRACK_SPLITS_MAX,
  WATTS_MAX,
  type TrackSplit,
  type WorkoutTrack,
} from './track-schema';
import { NOT_IN_LINE } from './route-schema';
import { exerciseLogType, isEarlier } from './training';
import { clockText, formatDuration } from './units';

const NARROW_SPACE = ' ';

// --- Which trainings have a Strecke --------------------------------------------------------------

/** The Sportarten of the Startkatalog with the Erfassungsform „Strecke“ (concept, section 5). */
const TRACK_SPORT_KEYS: ReadonlySet<string> = new Set([
  'running',
  'cycling',
  'swimming',
  'hiking',
  'walking',
]);

/** REQ-003: the household's Erfassungsform decides, the Startkatalog before it is loaded. */
export function isTrackSport(sportKey: string, sportTypes: readonly SportType[]): boolean {
  const own = sportTypes.find((sport) => sport.key === sportKey);
  return own ? own.logForm === 'distance' : TRACK_SPORT_KEYS.has(sportKey);
}

/** A training shows its Strecke when its Sportart has one, or when it carries one. */
export function usesTrack(workout: Workout, sportTypes: readonly SportType[]): boolean {
  return workout.track != null || isTrackSport(workout.sportKey, sportTypes);
}

// --- Units ---------------------------------------------------------------------------------------

const KM = /^(\d{1,4})(?:[.,](\d{1,3}))?(?:\s*km)?$/i;

/** Entscheidung 5: „5,2“, „5.2“, „8,215 km“ → whole metres, 1 m to 1 000 km. */
export function parseKm(text: string): number | undefined {
  const match = KM.exec(text.trim());
  if (!match) return undefined;
  const meters = Math.round(Number(`${match[1]}.${match[2] ?? '0'}`) * 1000);
  return meters >= 1 && meters <= TRACK_DISTANCE_MAX_M ? meters : undefined;
}

/** Why a typed distance is not taken; undefined when it is (or empty). */
export function kmError(text: string): string | undefined {
  const value = text.trim();
  if (value === '' || parseKm(value) !== undefined) return undefined;
  const match = KM.exec(value);
  if (match && Number(match[1]) >= 1000) return 'Höchstens 1 000 km';
  if (match) return 'Mehr als 0 km';
  return 'Nur Kilometer, z. B. 5,2';
}

/** „5,2 km“, „10 km“, „8,22 km“: two places at most, no needless zeros. */
export function formatKm(meters: number): string {
  const km = Math.round(meters / 10) / 100;
  const [whole = '0', part] = String(km).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, NARROW_SPACE);
  return `${grouped}${part ? `,${part}` : ''} km`;
}

/** A distance as typed back into a field: „8,2“. */
function kmInput(meters: number): string {
  return String(Math.round(meters) / 1000).replace('.', ',');
}

const TIME = /^(?:(\d+):)?(\d+):(\d{2})$/;

function readTime(text: string): number | undefined {
  const value = clockText(text);
  if (/^\d{1,4}$/.test(value)) return Number(value) * 60;
  const match = TIME.exec(value);
  if (!match) return undefined;
  const [, hours, minutes, seconds] = match;
  if (Number(seconds) > 59 || (hours !== undefined && Number(minutes) > 59)) return undefined;
  return Number(hours ?? 0) * 3600 + Number(minutes) * 60 + Number(seconds);
}

/** Entscheidung 6: „28:30“, „1:28:30“, „45“ (minutes) → seconds, 1:00 to 24 h. */
export function parseTrackTime(text: string): number | undefined {
  const seconds = readTime(text);
  return seconds !== undefined &&
    seconds >= WORKOUT_DURATION_MIN_S &&
    seconds <= WORKOUT_DURATION_MAX_S
    ? seconds
    : undefined;
}

/** Why a typed time is not taken; undefined when it is (or empty). */
export function trackTimeError(text: string): string | undefined {
  if (text.trim() === '' || parseTrackTime(text) !== undefined) return undefined;
  const seconds = readTime(text);
  // Spec 0200, REQ-016 (SA11-14): as the number pad writes it; „28:30“ is still read.
  if (seconds === undefined) return 'Zeit wie 28,30 oder 1,28,30';
  return seconds < WORKOUT_DURATION_MIN_S ? 'Mindestens 1:00' : 'Höchstens 24 Stunden';
}

/** The time of a Teilstrecke: „5:52“ or „45“ seconds would be ambiguous, so m:ss or h:mm:ss. */
export function parseSplitTime(text: string): number | undefined {
  const match = TIME.exec(clockText(text));
  if (!match) return undefined;
  const seconds = readTime(text);
  return seconds !== undefined && seconds >= 1 && seconds <= SPLIT_DURATION_MAX_S
    ? seconds
    : undefined;
}

// --- Pace and speed (REQ-002) --------------------------------------------------------------------

/** Entscheidung 4: min/km, min/100 m or km/h. */
export type RateKind = 'pace' | 'pace100' | 'speed';

export function rateKind(sportKey: string): RateKind {
  if (sportKey === 'cycling') return 'speed';
  if (sportKey === 'swimming') return 'pace100';
  return 'pace';
}

export interface TrackRate {
  /** „Pace“ or „Tempo“. */
  label: string;
  value: string;
  unit: string;
  /** Under a running pace: „10,6 km/h“. */
  secondary?: string;
}

const speedOf = (distanceM: number, durationS: number) => distanceM / 1000 / (durationS / 3600);
const formatSpeed = (kmh: number) => `${(Math.round(kmh * 10) / 10).toFixed(1).replace('.', ',')}`;

/** Seconds per km or per 100 m, or km/h. */
export function rateValue(distanceM: number, durationS: number, kind: RateKind): number {
  if (kind === 'speed') return speedOf(distanceM, durationS);
  return durationS / (distanceM / (kind === 'pace100' ? 100 : 1000));
}

/** A value of `rateValue` as shown: „5:30“ „/km“. */
export function rateText(value: number, kind: RateKind, secondary?: string): TrackRate {
  if (kind === 'speed') return { label: 'Tempo', value: formatSpeed(value), unit: 'km/h' };
  return {
    label: 'Pace',
    value: formatDuration(Math.round(value)),
    unit: kind === 'pace100' ? '/100 m' : '/km',
    ...(secondary ? { secondary } : {}),
  };
}

/** AC-007 – AC-009, AC-013: the rate of a Strecke; nothing without distance or duration. */
export function trackRate(
  distanceM: number | undefined,
  durationS: number | null | undefined,
  kind: RateKind,
): TrackRate | undefined {
  if (!distanceM || !durationS || distanceM <= 0 || durationS <= 0) return undefined;
  const value = rateValue(distanceM, durationS, kind);
  const secondary =
    kind === 'pace' ? `${formatSpeed(speedOf(distanceM, durationS))} km/h` : undefined;
  return rateText(value, kind, secondary);
}

/** The rate of a training's Strecke. */
export function workoutRate(workout: Workout): TrackRate | undefined {
  return trackRate(workout.track?.distanceM, workout.durationS, rateKind(workout.sportKey));
}

/** AC-034 (REQ-010): „5,2 km · 5:29 /km“ under a row; undefined without a distance. */
export function trackSummary(workout: Workout): string | undefined {
  const distanceM = workout.track?.distanceM;
  if (!distanceM) return undefined;
  const rate = workoutRate(workout);
  return rate ? `${formatKm(distanceM)} · ${rate.value} ${rate.unit}` : formatKm(distanceM);
}

/**
 * Spec 0232, AC-031: a run with Abschnitte. Its average over fast pieces and pauses is no pace of
 * the person and no time over 5 km; its kilometres count as any other's.
 */
export const hasLaps = (workout: Workout) => !!workout.track?.laps;

/** Earlier trainings of the person and Sportart with distance and duration, newest first. */
function earlierTracks(workouts: readonly Workout[], current: Workout): Workout[] {
  return workouts
    .filter(
      (workout) =>
        workout.id !== current.id &&
        workout.memberId !== null &&
        workout.memberId === current.memberId &&
        workout.sportKey === current.sportKey &&
        workout.status === 'done' &&
        !!workout.track?.distanceM &&
        !!workout.durationS &&
        !hasLaps(workout) &&
        isEarlier(workout, current),
    )
    .sort((a, b) => (isEarlier(a, b) ? 1 : -1));
}

/** AC-010 (Entscheidung 8): „Ø letzte 4: 5:52“ from up to four earlier ones. */
export function recentAverageRate(
  workouts: readonly Workout[],
  current: Workout,
  count = 4,
): string | undefined {
  const kind = rateKind(current.sportKey);
  const last = earlierTracks(workouts, current).slice(0, count);
  if (last.length === 0) return undefined;
  const values = last.map((workout) =>
    rateValue(workout.track?.distanceM ?? 0, workout.durationS ?? 0, kind),
  );
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const rate = rateText(mean, kind);
  return `Ø letzte ${last.length}: ${rate.value}${kind === 'speed' ? ' km/h' : ''}`;
}

/** AC-011: metres per step from speed and steps per minute: „1,05 m“. */
export function strideLengthText(
  distanceM: number,
  durationS: number,
  cadence: number,
): string | undefined {
  if (cadence <= 0 || durationS <= 0 || distanceM <= 0) return undefined;
  const meters = distanceM / (durationS / 60) / cadence;
  return `${meters.toFixed(2).replace('.', ',')} m`;
}

/** „G1“; nothing for a Belastung of a newer version. */
export function intensityLabel(key: string | undefined): string | undefined {
  return TRACK_INTENSITIES.find((intensity) => intensity.key === key)?.label;
}

/** Entscheidung 3: a Strecke without any value is none. */
export function normalizeTrack(track: WorkoutTrack | null | undefined): WorkoutTrack | null {
  if (!track) return null;
  const meaningful = Object.entries(track).some(
    ([key, value]) =>
      value !== undefined && !(key === 'splits' && Array.isArray(value) && value.length === 0),
  );
  return meaningful ? track : null;
}

// --- The cells of the page (spec 0161, REQ-005) --------------------------------------------------

/** The values of a Strecke on the page of a training, each a cell of its own. */
export type TrackCell =
  | 'time'
  | 'distance'
  | 'avgHr'
  | 'maxHr'
  | 'watts'
  | 'cadence'
  | 'stride'
  | 'kcal'
  | 'elevation'
  | 'goal';

type WholeKey = 'avgHr' | 'maxHr' | 'watts' | 'cadence' | 'kcal' | 'elevationM';

const WHOLE: Record<
  Exclude<TrackCell, 'time' | 'distance' | 'stride' | 'goal'>,
  { key: WholeKey; min: number; max: number; error: string }
> = {
  avgHr: { key: 'avgHr', min: HEART_RATE_MIN, max: HEART_RATE_MAX, error: 'Puls 20 bis 250' },
  maxHr: { key: 'maxHr', min: HEART_RATE_MIN, max: HEART_RATE_MAX, error: 'Puls 20 bis 250' },
  watts: { key: 'watts', min: 0, max: WATTS_MAX, error: 'Watt 0 bis 2 000' },
  cadence: { key: 'cadence', min: 0, max: CADENCE_MAX, error: 'Schritte/min 0 bis 400' },
  kcal: { key: 'kcal', min: 0, max: KCAL_MAX, error: 'kcal 0 bis 20 000' },
  elevation: {
    key: 'elevationM',
    min: 0,
    max: ELEVATION_MAX_M,
    error: 'Höhenmeter 0 bis 10 000',
  },
};

/** „1,05“ from 105 cm. */
const metersText = (centimetres: number) => (centimetres / 100).toFixed(2).replace('.', ',');

/** AC-015: what a cell shows; empty for no value. */
export function trackCellText(workout: Workout, cell: TrackCell): string {
  const track = workout.track;
  switch (cell) {
    case 'time':
      return workout.durationS ? formatDuration(workout.durationS) : '';
    case 'distance':
      return track?.distanceM ? kmInput(track.distanceM) : '';
    case 'stride':
      return track?.strideCm ? metersText(track.strideCm) : '';
    case 'goal':
      return track?.goal ?? '';
    default: {
      const value = track?.[WHOLE[cell].key];
      return value === undefined ? '' : String(value);
    }
  }
}

/** The Strecke with one value set (or removed, `undefined`); none without any value. */
function withTrackValue<K extends keyof WorkoutTrack>(
  workout: Workout,
  key: K,
  value: WorkoutTrack[K] | undefined,
): Workout {
  const track: WorkoutTrack = { ...workout.track };
  if (value === undefined) delete track[key];
  else track[key] = value;
  return { ...workout, track: normalizeTrack(track) };
}

const STRIDE = /^(\d)(?:[.,](\d{1,2}))?(?:\s*m)?$/i;

export type TrackEntry = { workout: Workout } | { error: string };

/**
 * AC-016 – AC-019: a typed cell; empty removes the value (the time: no duration). A value the
 * database would refuse comes back as the reason, and the training stays as it is.
 */
export function enterTrackCell(workout: Workout, cell: TrackCell, text: string): TrackEntry {
  const value = text.trim();
  switch (cell) {
    case 'time': {
      if (value === '') return { workout: { ...workout, durationS: null } };
      const durationS = parseTrackTime(value);
      return durationS === undefined
        ? { error: trackTimeError(value) ?? 'Zeit wie 28,30' }
        : { workout: { ...workout, durationS } };
    }
    case 'distance': {
      if (value === '') return { workout: withTrackValue(workout, 'distanceM', undefined) };
      const distanceM = parseKm(value);
      return distanceM === undefined
        ? { error: kmError(value) ?? 'Nur Kilometer, z. B. 5,2' }
        : { workout: withTrackValue(workout, 'distanceM', distanceM) };
    }
    case 'stride': {
      if (value === '') return { workout: withTrackValue(workout, 'strideCm', undefined) };
      const match = STRIDE.exec(value);
      const centimetres = match ? Math.round(Number(`${match[1]}.${match[2] ?? '0'}`) * 100) : NaN;
      return centimetres >= STRIDE_MIN_CM && centimetres <= STRIDE_MAX_CM
        ? { workout: withTrackValue(workout, 'strideCm', centimetres) }
        : { error: 'Schrittlänge 0,30 bis 3,00 m' };
    }
    case 'goal': {
      if (value === '') return { workout: withTrackValue(workout, 'goal', undefined) };
      return [...value].length <= TRACK_GOAL_MAX && !NOT_IN_LINE.test(value)
        ? { workout: withTrackValue(workout, 'goal', value) }
        : { error: 'Höchstens 80 Zeichen in einer Zeile' };
    }
    default: {
      const rule = WHOLE[cell];
      if (value === '') return { workout: withTrackValue(workout, rule.key, undefined) };
      const number = wholeIn(value, rule.min, rule.max);
      return number === undefined
        ? { error: rule.error }
        : { workout: withTrackValue(workout, rule.key, number) };
    }
  }
}

function wholeIn(text: string, min: number, max: number): number | undefined {
  if (!/^\d{1,6}$/.test(text)) return undefined;
  const number = Number(text);
  return number >= min && number <= max ? number : undefined;
}

/** The Belastung as a chip: the same one again removes it. */
export function setTrackIntensity(workout: Workout, key: string | undefined): Workout {
  return withTrackValue(workout, 'intensity', key);
}

/** AC-020 (Entscheidung 7): without a measured one, the stride from pace and steps per minute. */
export function strideHint(workout: Workout): string | undefined {
  const track = workout.track;
  if (!track?.distanceM || !track.cadence || !workout.durationS || track.strideCm) return undefined;
  return strideLengthText(track.distanceM, workout.durationS, track.cadence)?.replace(' m', '');
}

// --- Kilometerzeiten and Zwischenzeiten (REQ-006) ---------------------------------------------

const KM_M = 1000;

/**
 * AC-021, AC-024 (Entscheidung 8): the time of the kilometre at `index` (one after the last adds
 * one). A new kilometre is a whole one, the one past the Strecke its rest; empty removes it.
 */
export function enterSplitTime(workout: Workout, index: number, text: string): TrackEntry {
  const splits = workout.track?.splits ?? [];
  if (!Number.isInteger(index) || index < 0 || index > splits.length) {
    return { error: 'Erst den Kilometer davor' };
  }
  const value = text.trim();
  if (value === '') {
    if (index === splits.length) return { workout };
    const rest = splits.filter((_, at) => at !== index);
    return { workout: withTrackValue(workout, 'splits', rest.length > 0 ? rest : undefined) };
  }
  if (index >= TRACK_SPLITS_MAX) return { error: 'Höchstens 100 Kilometer' };
  const durationS = parseSplitTime(value);
  if (durationS === undefined) return { error: 'Zeit wie 5:52' };
  const total = workout.track?.distanceM;
  const left = total === undefined ? 0 : total - index * KM_M;
  const distanceM = splits[index]?.distanceM ?? (left > 0 && left < KM_M ? left : KM_M);
  const next = [...splits];
  next[index] = { distanceM, durationS };
  return { workout: withTrackValue(workout, 'splits', next) };
}

/** AC-021: one more kilometre fits while the Teilstrecken do not cover the Strecke yet. */
export function canAddSplit(track: WorkoutTrack | null | undefined): boolean {
  const splits = track?.splits ?? [];
  if (splits.length >= TRACK_SPLITS_MAX) return false;
  const covered = splits.reduce((sum, split) => sum + split.distanceM, 0);
  return !track?.distanceM || covered < track.distanceM;
}

/** „1. km“; a kilometre of another length with it: „4. km · 0,55 km“. */
export function kmSplitLabel(split: TrackSplit, index: number): string {
  const label = `${index + 1}. km`;
  return split.distanceM === KM_M ? label : `${label} · ${formatKm(split.distanceM)}`;
}

/** The marks of Enrico's table (3 km to the half marathon). */
const MARKS_M = [3000, 5000, 7000, 10_000, 15_000, 20_000, 21_100];

export interface IntermediateTime {
  label: string;
  meters: number;
  durationS: number;
  text: string;
}

/**
 * AC-022, AC-023 (Entscheidung 9): the time at 3, 5, 7, 10, 15, 20 and 21,1 km from the
 * Teilstrecken, linear inside the one that holds the mark; only as far as they reach.
 */
export function intermediateTimes(track: WorkoutTrack | null | undefined): IntermediateTime[] {
  const marks: IntermediateTime[] = [];
  let before = 0;
  let elapsed = 0;
  for (const split of track?.splits ?? []) {
    const after = before + split.distanceM;
    for (const meters of MARKS_M) {
      if (meters <= before || meters > after) continue;
      const durationS = Math.round(
        elapsed + (split.durationS * (meters - before)) / split.distanceM,
      );
      marks.push({ label: formatKm(meters), meters, durationS, text: formatDuration(durationS) });
    }
    before = after;
    elapsed += split.durationS;
  }
  return marks;
}

// --- Distanzbereich and „Läufe“ (REQ-007, REQ-008) ------------------------------------------

/** Entscheidung 10: the ranges of Enrico's table, „unter 3 km“ for shorter runs. */
export const DISTANCE_RANGES = [
  { key: 'under3', label: 'unter 3 km', from: 0 },
  { key: '3to7', label: '3–7 km', from: 3000 },
  { key: '7to12', label: '7–12 km', from: 7000 },
  { key: 'over12', label: 'über 12 km', from: 12_001 },
] as const;
export type DistanceRange = (typeof DISTANCE_RANGES)[number];
export type DistanceRangeKey = DistanceRange['key'];

/** AC-025: 7 km and 12 km are „7–12 km“; nothing without a distance. */
export function distanceRange(distanceM: number | undefined): DistanceRange | undefined {
  if (!distanceM || distanceM <= 0) return undefined;
  return [...DISTANCE_RANGES].reverse().find((range) => distanceM >= range.from);
}

export interface RunRow {
  workout: Workout;
  memberId: string;
  range: DistanceRangeKey;
  distance: string;
  time?: string;
  pace?: string;
  avgHr?: string;
  cadence?: string;
  kcal?: string;
  /** Höhenmeter (spec 0233: Wandern and Radfahren use the same list). */
  elevation?: string;
}

/**
 * AC-026, AC-028 (Entscheidung 11): the done runs with a Strecke of the people in the range,
 * newest first, with the values of the comparison. Spec 0233, REQ-006: or of another Sportart.
 */
export function runComparison(
  workouts: readonly Workout[],
  memberIds: readonly string[],
  from: ISODate,
  sportKey = 'running',
): RunRow[] {
  const rows: RunRow[] = [];
  for (const workout of workouts) {
    const distanceM = workout.track?.distanceM;
    const range = distanceRange(distanceM);
    const memberId = workout.memberId;
    if (
      workout.sportKey !== sportKey ||
      workout.status !== 'done' ||
      memberId === null ||
      !memberIds.includes(memberId) ||
      workout.date < from ||
      !distanceM ||
      !range
    ) {
      continue;
    }
    const rate = workoutRate(workout);
    const track = workout.track;
    const text = (value: number | undefined) => (value === undefined ? undefined : String(value));
    rows.push({
      workout,
      memberId,
      range: range.key,
      distance: formatKm(distanceM),
      time: workout.durationS ? formatDuration(workout.durationS) : undefined,
      pace: rate ? `${rate.value} ${rate.unit}` : undefined,
      avgHr: text(track?.avgHr),
      cadence: text(track?.cadence),
      kcal: text(track?.kcal),
      elevation: text(track?.elevationM),
    });
  }
  return rows.sort((a, b) =>
    isEarlier(a.workout, b.workout) ? 1 : isEarlier(b.workout, a.workout) ? -1 : 0,
  );
}

/** AC-027: the ranges the rows have, in their order. */
export function runRanges(rows: readonly RunRow[]): DistanceRange[] {
  return DISTANCE_RANGES.filter((range) => rows.some((row) => row.range === range.key));
}

// --- Bestwerte (REQ-011) -------------------------------------------------------------------------

export type TrackBestKind = 'fastest5k' | 'fastest10k' | 'longest';

export interface TrackBest {
  kind: TrackBestKind;
  label: string;
  value: string;
}

/** The distances with a best time when running. */
export const FASTEST_DISTANCES: {
  kind: 'fastest5k' | 'fastest10k';
  meters: number;
  label: string;
}[] = [
  { kind: 'fastest5k', meters: 5000, label: 'Schnellste 5 km' },
  { kind: 'fastest10k', meters: 10_000, label: 'Schnellste 10 km' },
];

/**
 * Entscheidung 9: seconds for `meters` at the training's pace, when it was at least that long. Spec
 * 0234, Entscheidung 5: or the fastest full kilometres in a row that make exactly `meters`, when
 * they were quicker; intervals prove no time.
 */
export function timeFor(workout: Workout, meters: number): number | undefined {
  const distanceM = workout.track?.distanceM;
  if (
    !distanceM ||
    !workout.durationS ||
    distanceM < meters ||
    hasLaps(workout) ||
    workout.track?.intensity === 'intervals'
  ) {
    return undefined;
  }
  const average = Math.round((workout.durationS * meters) / distanceM);
  return Math.min(average, fastestKilometres(workout.track?.splits ?? [], meters) ?? average);
}

function fastestKilometres(splits: readonly TrackSplit[], meters: number): number | undefined {
  const count = meters / 1000;
  if (!Number.isInteger(count)) return undefined;
  let best: number | undefined;
  for (let start = 0; start + count <= splits.length; start += 1) {
    const row = splits.slice(start, start + count);
    if (row.some((split) => split.distanceM !== 1000)) continue;
    const time = Math.round(row.reduce((sum, split) => sum + split.durationS, 0));
    if (best === undefined || time < best) best = time;
  }
  return best;
}

/** AC-035 – AC-037: the Bestwerte this training sets against the person's earlier ones. */
export function newTrackBests(workouts: readonly Workout[], current: Workout): TrackBest[] {
  const distanceM = current.track?.distanceM;
  if (current.status !== 'done' || current.memberId === null || !distanceM) return [];
  const earlier = workouts.filter(
    (workout) =>
      workout.id !== current.id &&
      workout.memberId === current.memberId &&
      workout.sportKey === current.sportKey &&
      workout.status === 'done' &&
      !!workout.track?.distanceM &&
      isEarlier(workout, current),
  );
  const bests: TrackBest[] = [];
  if (current.sportKey === 'running') {
    for (const { kind, meters, label } of FASTEST_DISTANCES) {
      const time = timeFor(current, meters);
      if (time === undefined) continue;
      const previous = earlier
        .map((workout) => timeFor(workout, meters))
        .filter((value): value is number => value !== undefined);
      if (previous.length > 0 && time < Math.min(...previous)) {
        bests.push({ kind, label, value: formatDuration(time) });
      }
    }
  }
  const longest = Math.max(0, ...earlier.map((workout) => workout.track?.distanceM ?? 0));
  if (longest > 0 && distanceM > longest) {
    bests.push({ kind: 'longest', label: 'Längste Strecke', value: formatKm(distanceM) });
  }
  return bests;
}

export interface RecentTrackBest {
  workout: Workout;
  best: TrackBest;
  memberId: string;
}

/** AC-038: the Bestwerte of a Strecke of the last 28 days of the people shown, newest first. */
export function recentTrackBests(
  workouts: readonly Workout[],
  memberIds: readonly string[],
  today: ISODate,
  days = 28,
): RecentTrackBest[] {
  const from = addDays(today, 1 - days);
  const found: RecentTrackBest[] = [];
  for (const workout of workouts) {
    const memberId = workout.memberId;
    if (memberId === null || !memberIds.includes(memberId)) continue;
    if (workout.date < from || workout.date > today) continue;
    for (const best of newTrackBests(workouts, workout)) found.push({ workout, best, memberId });
  }
  return found.sort((a, b) =>
    isEarlier(a.workout, b.workout) ? 1 : isEarlier(b.workout, a.workout) ? -1 : 0,
  );
}

// --- Kilometres (REQ-012, REQ-013) ---------------------------------------------------------------

/**
 * Entscheidung 10: the Strecke plus the ticked sets „Strecke/Zeit“ (Laufband, Rudergerät), in
 * metres. Fortschritt and the goals of spec 0138 count with it.
 */
export function trainingDistanceM(workout: Workout): number {
  let meters = workout.track?.distanceM ?? 0;
  for (const exercise of workout.exercises) {
    if (exerciseLogType(exercise) !== 'distance_time') continue;
    for (const set of exercise.sets) if (set.doneAt && set.distanceM) meters += set.distanceM;
  }
  return meters;
}
