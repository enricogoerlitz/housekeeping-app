// Strecke und Laufen (spec 0139) as pure logic: which trainings have a Strecke, pace or speed per
// Sportart, the input of „Fertig“ and the sheet, the Bestwerte of a Strecke and the kilometres of a
// training. The Strecke's time is the training's duration (Entscheidung 2).
import type { WeightEntry } from '../body';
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
  SPLIT_DISTANCE_MAX_M,
  SPLIT_DURATION_MAX_S,
  TRACK_DISTANCE_MAX_M,
  TRACK_INTENSITIES,
  TRACK_SPLITS_MAX,
  type TrackSplit,
  type WorkoutTrack,
} from './track-schema';
import { exerciseLogType, isEarlier } from './training';
import { formatDuration } from './units';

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
  const value = text.trim();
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
  if (seconds === undefined) return 'Zeit wie 28:30 oder 1:28:30';
  return seconds < WORKOUT_DURATION_MIN_S ? 'Mindestens 1:00' : 'Höchstens 24 Stunden';
}

/** The time of a Teilstrecke: „5:52“ or „45“ seconds would be ambiguous, so m:ss or h:mm:ss. */
function parseSplitTime(text: string): number | undefined {
  const match = TIME.exec(text.trim());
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

function rateValue(distanceM: number, durationS: number, kind: RateKind): number {
  if (kind === 'speed') return speedOf(distanceM, durationS);
  return durationS / (distanceM / (kind === 'pace100' ? 100 : 1000));
}

function rateText(value: number, kind: RateKind, secondary?: string): TrackRate {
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

/** Entscheidung 7: MET of the Sportarten without the distance rule of running. */
const MET: Record<string, number> = { cycling: 8, swimming: 7, hiking: 6, walking: 3.5 };

/** The weight on or before the day, else the first one after it (as spec 0137). */
function weightOn(entries: readonly WeightEntry[], memberId: string, date: ISODate) {
  let before: WeightEntry | undefined;
  let after: WeightEntry | undefined;
  for (const entry of entries) {
    if (entry.memberId !== memberId) continue;
    if (entry.date <= date) {
      if (!before || entry.date >= before.date) before = entry;
    } else if (!after || entry.date < after.date) {
      after = entry;
    }
  }
  return (before ?? after)?.weightKg;
}

/** AC-012 (Entscheidung 7): kcal estimated from weight and Strecke; never stored. */
export function estimatedKcal(
  workout: Workout,
  entries: readonly WeightEntry[],
): number | undefined {
  const distanceM = workout.track?.distanceM;
  if (!distanceM || workout.memberId === null) return undefined;
  const weight = weightOn(entries, workout.memberId, workout.date);
  if (!weight) return undefined;
  const met = MET[workout.sportKey];
  if (met === undefined) return Math.round(weight * (distanceM / 1000));
  if (!workout.durationS) return undefined;
  return Math.round(met * weight * (workout.durationS / 3600));
}

export interface TrackDetail {
  key: 'avgHr' | 'maxHr' | 'cadence' | 'stride' | 'elevation' | 'kcal';
  label: string;
  value: string;
  /** „berechnet“ or „geschätzt“. */
  note?: string;
}

/** REQ-009: the further values of a Strecke, as the card „Weitere Werte“ shows them. */
export function trackDetails(workout: Workout, entries: readonly WeightEntry[]): TrackDetail[] {
  const track = workout.track;
  if (!track) return [];
  const details: TrackDetail[] = [];
  if (track.avgHr !== undefined)
    details.push({ key: 'avgHr', label: 'Puls Ø', value: String(track.avgHr) });
  if (track.maxHr !== undefined)
    details.push({ key: 'maxHr', label: 'Puls max', value: String(track.maxHr) });
  if (track.cadence !== undefined) {
    details.push({ key: 'cadence', label: 'Schritte/min', value: String(track.cadence) });
    const stride =
      track.distanceM && workout.durationS
        ? strideLengthText(track.distanceM, workout.durationS, track.cadence)
        : undefined;
    if (stride)
      details.push({ key: 'stride', label: 'Schrittlänge', value: stride, note: 'berechnet' });
  }
  if (track.elevationM !== undefined) {
    details.push({ key: 'elevation', label: 'Höhenmeter', value: `${track.elevationM} m` });
  }
  if (track.kcal !== undefined) {
    details.push({ key: 'kcal', label: 'Kalorien', value: `${track.kcal} kcal` });
  } else {
    const estimate = estimatedKcal(workout, entries);
    if (estimate !== undefined) {
      details.push({
        key: 'kcal',
        label: 'Kalorien',
        value: `≈ ${estimate} kcal`,
        note: 'geschätzt',
      });
    }
  }
  return details;
}

/** „G1“; nothing for a Belastung of a newer version. */
export function intensityLabel(key: string | undefined): string | undefined {
  return TRACK_INTENSITIES.find((intensity) => intensity.key === key)?.label;
}

/** „1 · 1 km · 5:52“ per Teilstrecke (AC-032). */
export function splitText(split: TrackSplit, index: number): string {
  return `${index + 1} · ${formatKm(split.distanceM)} · ${formatDuration(split.durationS)}`;
}

// --- The fields of „Fertig“ and the sheet (REQ-003, REQ-004) -------------------------------------

export interface TrackForm {
  distance: string;
  time: string;
  intensity: string | undefined;
  avgHr: string;
  maxHr: string;
  elevation: string;
  kcal: string;
  cadence: string;
  splits: { distance: string; time: string }[];
}

export type TrackFormErrors = Partial<Record<Exclude<keyof TrackForm, 'intensity'>, string>>;

/** AC-014: empty, with the proposed time. */
export function emptyTrackForm(time: string): TrackForm {
  return {
    distance: '',
    time,
    intensity: undefined,
    avgHr: '',
    maxHr: '',
    elevation: '',
    kcal: '',
    cadence: '',
    splits: [],
  };
}

const numberText = (value: number | undefined) => (value === undefined ? '' : String(value));

/** The fields of a training, its time „46:30“ (empty while it runs). */
export function trackFormOf(workout: Workout, time?: string): TrackForm {
  const track = workout.track;
  return {
    distance: track?.distanceM ? kmInput(track.distanceM) : '',
    time: time ?? (workout.durationS ? formatDuration(workout.durationS) : ''),
    intensity: track?.intensity,
    avgHr: numberText(track?.avgHr),
    maxHr: numberText(track?.maxHr),
    elevation: numberText(track?.elevationM),
    kcal: numberText(track?.kcal),
    cadence: numberText(track?.cadence),
    splits: (track?.splits ?? []).map((split) => ({
      distance: kmInput(split.distanceM),
      time: formatDuration(split.durationS),
    })),
  };
}

function wholeIn(text: string, min: number, max: number): number | undefined {
  const value = text.trim();
  if (!/^\d{1,6}$/.test(value)) return undefined;
  const number = Number(value);
  return number >= min && number <= max ? number : undefined;
}

function wholeError(text: string, min: number, max: number, message: string) {
  return text.trim() === '' || wholeIn(text, min, max) !== undefined ? undefined : message;
}

function splitOf(split: { distance: string; time: string }): TrackSplit | undefined {
  const distanceM = parseKm(split.distance);
  const durationS = parseSplitTime(split.time);
  return distanceM !== undefined && distanceM <= SPLIT_DISTANCE_MAX_M && durationS !== undefined
    ? { distanceM, durationS }
    : undefined;
}

/** AC-016: what is wrong, per field; the time is needed for a finished training. */
export function trackFormErrors(form: TrackForm, timeRequired = true): TrackFormErrors {
  const errors: TrackFormErrors = {};
  const set = (key: keyof TrackFormErrors, message: string | undefined) => {
    if (message) errors[key] = message;
  };
  set('distance', kmError(form.distance));
  set('time', timeRequired && form.time.trim() === '' ? 'Zeit fehlt' : trackTimeError(form.time));
  const pulse = 'Puls 20 bis 250';
  set('avgHr', wholeError(form.avgHr, HEART_RATE_MIN, HEART_RATE_MAX, pulse));
  set('maxHr', wholeError(form.maxHr, HEART_RATE_MIN, HEART_RATE_MAX, pulse));
  set('elevation', wholeError(form.elevation, 0, ELEVATION_MAX_M, 'Höchstens 10 000 m'));
  set('kcal', wholeError(form.kcal, 0, KCAL_MAX, 'Nur ganze Zahlen bis 20 000'));
  set('cadence', wholeError(form.cadence, 0, CADENCE_MAX, 'Höchstens 400'));
  if (form.splits.length > TRACK_SPLITS_MAX) set('splits', 'Höchstens 100 Teilstrecken');
  else if (form.splits.some((split) => !splitOf(split))) {
    set('splits', 'Jede Teilstrecke braucht Distanz und Zeit');
  }
  return errors;
}

/**
 * AC-015, AC-017, AC-020: the Strecke (null when nothing is set) and the duration from valid
 * fields; fields the form does not show (of newer versions) stay.
 */
export function trackFromForm(
  form: TrackForm,
  existing: WorkoutTrack | null | undefined,
): { track: WorkoutTrack | null; durationS: number | undefined } {
  const {
    distanceM: _distance,
    intensity: _intensity,
    avgHr: _avgHr,
    maxHr: _maxHr,
    elevationM: _elevation,
    kcal: _kcal,
    cadence: _cadence,
    splits: _splits,
    ...kept
  } = existing ?? {};
  const track: WorkoutTrack = { ...kept };
  const distanceM = parseKm(form.distance);
  if (distanceM !== undefined) track.distanceM = distanceM;
  if (form.intensity) track.intensity = form.intensity;
  const whole = (text: string, min: number, max: number) => wholeIn(text, min, max);
  const avgHr = whole(form.avgHr, HEART_RATE_MIN, HEART_RATE_MAX);
  if (avgHr !== undefined) track.avgHr = avgHr;
  const maxHr = whole(form.maxHr, HEART_RATE_MIN, HEART_RATE_MAX);
  if (maxHr !== undefined) track.maxHr = maxHr;
  const elevationM = whole(form.elevation, 0, ELEVATION_MAX_M);
  if (elevationM !== undefined) track.elevationM = elevationM;
  const kcal = whole(form.kcal, 0, KCAL_MAX);
  if (kcal !== undefined) track.kcal = kcal;
  const cadence = whole(form.cadence, 0, CADENCE_MAX);
  if (cadence !== undefined) track.cadence = cadence;
  const splits = form.splits
    .map(splitOf)
    .filter((split): split is TrackSplit => split !== undefined)
    .slice(0, TRACK_SPLITS_MAX);
  if (splits.length > 0) track.splits = splits;
  return { track: normalizeTrack(track), durationS: parseTrackTime(form.time) };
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

/** The live rate of the form, while typing (AC-015). */
export function formRate(form: TrackForm, sportKey: string): TrackRate | undefined {
  return trackRate(parseKm(form.distance), parseTrackTime(form.time), rateKind(sportKey));
}

// --- Bestwerte (REQ-011) -------------------------------------------------------------------------

export type TrackBestKind = 'fastest5k' | 'fastest10k' | 'longest';

export interface TrackBest {
  kind: TrackBestKind;
  label: string;
  value: string;
}

const FASTEST: { kind: TrackBestKind; meters: number; label: string }[] = [
  { kind: 'fastest5k', meters: 5000, label: 'Schnellste 5 km' },
  { kind: 'fastest10k', meters: 10_000, label: 'Schnellste 10 km' },
];

/** Entscheidung 9: seconds for `meters` at the training's pace, when it was at least that long. */
function timeFor(workout: Workout, meters: number): number | undefined {
  const distanceM = workout.track?.distanceM;
  if (!distanceM || !workout.durationS || distanceM < meters) return undefined;
  return Math.round((workout.durationS * meters) / distanceM);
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
    for (const { kind, meters, label } of FASTEST) {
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
