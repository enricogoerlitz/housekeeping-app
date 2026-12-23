// Spec 0232, REQ-005 to REQ-007: the Abschnitte of an interval run (Einlaufen, 400 m, Pause …) as
// pure logic. They are one text at the Strecke (`track.laps`, „w2000/750 l400/105 r200/80“):
// every app version and the database keep a scalar they do not know, a list they refuse
// (Entscheidung 3). Each lap has the distance and time that are known, never an invented one.
import { WORKOUT_DURATION_MAX_S, WORKOUT_DURATION_MIN_S, type Workout } from '../workouts';
import { formatKm, normalizeTrack, parseKm, parseSplitTime, type TrackEntry } from './track';
import {
  SPLIT_DISTANCE_MAX_M,
  SPLIT_DURATION_MAX_S,
  TRACK_DISTANCE_MAX_M,
  type WorkoutTrack,
} from './track-schema';
import { formatDuration } from './units';

export type LapKind = 'lap' | 'warmup' | 'cooldown' | 'rest';

export interface Lap {
  kind: LapKind;
  distanceM?: number;
  durationS?: number;
}

export const LAPS_MAX = 100;
/** Below it a whole number was hardly meant as metres („5“ for 5 km). */
const LAP_DISTANCE_MIN_M = 10;

const LETTERS: Record<LapKind, string> = { lap: 'l', warmup: 'w', cooldown: 'c', rest: 'r' };
const KINDS = Object.fromEntries(
  Object.entries(LETTERS).map(([kind, letter]) => [letter, kind as LapKind]),
);
const LAP = /^([lwcr])(\d{1,6})?\/(\d{1,5})?$/;

/** AC-022: read tolerantly; a piece this version does not know is left out. */
export function readLaps(track: WorkoutTrack | null | undefined): Lap[] {
  const text: unknown = track?.laps;
  if (typeof text !== 'string') return [];
  const laps = text.split(' ').flatMap((piece): Lap[] => {
    const match = LAP.exec(piece);
    const kind = KINDS[match?.[1] ?? ''];
    if (!match || !kind) return [];
    const distanceM = match[2] === undefined ? undefined : Number(match[2]);
    const durationS = match[3] === undefined ? undefined : Number(match[3]);
    if (distanceM !== undefined && !inside(distanceM, SPLIT_DISTANCE_MAX_M)) return [];
    if (durationS !== undefined && !inside(durationS, SPLIT_DURATION_MAX_S)) return [];
    return [lapOf(kind, distanceM, durationS)];
  });
  return laps.slice(0, LAPS_MAX);
}

const inside = (value: number, max: number) => value >= 1 && value <= max;

function lapOf(kind: LapKind, distanceM: number | undefined, durationS: number | undefined): Lap {
  return {
    kind,
    ...(distanceM === undefined ? {} : { distanceM }),
    ...(durationS === undefined ? {} : { durationS }),
  };
}

/** The laps as stored; undefined for none. */
export function lapsText(laps: readonly Lap[]): string | undefined {
  if (laps.length === 0) return undefined;
  return laps
    .slice(0, LAPS_MAX)
    .map((lap) => `${LETTERS[lap.kind]}${lap.distanceM ?? ''}/${lap.durationS ?? ''}`)
    .join(' ');
}

interface Sum {
  /** Of the laps that have one; undefined when none has. */
  known?: number;
  /** `known` when it follows from all laps, else undefined (Entscheidung 5). */
  whole?: number;
}

function sum(values: readonly (number | undefined)[]): Sum {
  const known = values.filter((value) => value !== undefined);
  if (known.length === 0) return {};
  const total = known.reduce((all, value) => all + value, 0);
  return { known: total, ...(known.length === values.length ? { whole: total } : {}) };
}

/** Distance and time of all laps; a Pause with only a time is a Stehpause, 0 m. */
export function lapTotals(laps: readonly Lap[]): { distance: Sum; duration: Sum } {
  const standing = (lap: Lap) => lap.kind === 'rest' && lap.durationS !== undefined;
  return {
    distance: sum(laps.map((lap) => lap.distanceM ?? (standing(lap) ? 0 : undefined))),
    duration: sum(laps.map((lap) => lap.durationS)),
  };
}

/** AC-017: a total that was empty or the laps' sum follows them; one typed in stays. */
function followed(current: number | undefined, before: Sum, after: Sum): number | undefined {
  if (current === undefined) return after.whole;
  return current === before.known ? after.known : current;
}

/** The training with these laps; its Strecke and Zeit follow them (AC-017). */
export function withLaps(workout: Workout, laps: readonly Lap[]): Workout {
  const next = laps.slice(0, LAPS_MAX);
  const before = lapTotals(readLaps(workout.track));
  const after = lapTotals(next);
  const track: WorkoutTrack = { ...workout.track };
  const text = lapsText(next);
  if (text === undefined) delete track.laps;
  else track.laps = text;
  const distanceM = followed(track.distanceM, before.distance, after.distance);
  if (distanceM === undefined || distanceM < 1) delete track.distanceM;
  else if (distanceM <= TRACK_DISTANCE_MAX_M) track.distanceM = distanceM;
  const duration = followed(workout.durationS ?? undefined, before.duration, after.duration);
  const durationS =
    duration !== undefined &&
    duration >= WORKOUT_DURATION_MIN_S &&
    duration <= WORKOUT_DURATION_MAX_S
      ? duration
      : null;
  return { ...workout, durationS, track: normalizeTrack(track) };
}

/**
 * AC-016 (Entscheidung 9): one more Abschnitt with the distance of the last one, its time still
 * empty; one more Pause as the last one.
 */
export function addLap(workout: Workout, kind: 'lap' | 'rest'): Workout {
  const laps = readLaps(workout.track);
  if (laps.length >= LAPS_MAX) return workout;
  const last = laps.filter((lap) => lap.kind === kind).at(-1);
  return withLaps(workout, [
    ...laps,
    lapOf(kind, last?.distanceM, kind === 'rest' ? last?.durationS : undefined),
  ]);
}

export function removeLap(workout: Workout, index: number): Workout {
  return withLaps(
    workout,
    readLaps(workout.track).filter((_, at) => at !== index),
  );
}

/** Entscheidung 10: „400“ metres, „1,5“ or „2 km“ kilometres. */
function parseLapDistance(text: string): number | undefined {
  const whole = /^(\d{1,6})(?:\s*m)?$/.exec(text);
  const meters = whole ? Number(whole[1]) : parseKm(text);
  return meters !== undefined && meters >= LAP_DISTANCE_MIN_M && meters <= SPLIT_DISTANCE_MAX_M
    ? meters
    : undefined;
}

/** AC-016, AC-018: a typed cell of a lap; empty removes the value. */
export function enterLapCell(
  workout: Workout,
  index: number,
  cell: 'distance' | 'time',
  text: string,
): TrackEntry {
  const laps = readLaps(workout.track);
  const lap = laps[index];
  if (!lap) return { error: 'Diesen Abschnitt gibt es nicht mehr' };
  const value = text.trim();
  const read = cell === 'distance' ? parseLapDistance(value) : parseSplitTime(value);
  if (value !== '' && read === undefined) {
    return {
      error:
        cell === 'distance'
          ? 'Strecke in Metern, z. B. 400, oder 1,5 km'
          : 'Zeit wie 1,45 oder 0,45',
    };
  }
  const next = [...laps];
  next[index] =
    cell === 'distance'
      ? lapOf(lap.kind, read, lap.durationS)
      : lapOf(lap.kind, lap.distanceM, read);
  return { workout: withLaps(workout, next) };
}

const ENDS: Record<string, readonly [string, string]> = {
  running: ['Einlaufen', 'Auslaufen'],
  cycling: ['Einfahren', 'Ausfahren'],
  swimming: ['Einschwimmen', 'Ausschwimmen'],
};

/** „Einlaufen“, „1“, „Pause“, „2“, „Auslaufen“: only the Abschnitte between are counted. */
export function lapLabels(laps: readonly Lap[], sportKey: string): string[] {
  const [before, after] = ENDS[sportKey] ?? ['Aufwärmen', 'Ausklang'];
  let number = 0;
  return laps.map((lap) => {
    if (lap.kind === 'warmup') return before;
    if (lap.kind === 'cooldown') return after;
    if (lap.kind === 'rest') return 'Pause';
    number += 1;
    return String(number);
  });
}

/** „Zusammen 6,6 km · 33:12“; a time that does not follow from all laps is not given. */
export function lapsSummary(laps: readonly Lap[]): string | undefined {
  const { distance, duration } = lapTotals(laps);
  const parts = [
    distance.whole ? formatKm(distance.whole) : '',
    duration.whole
      ? formatDuration(duration.whole)
      : duration.known !== undefined
        ? 'noch nicht alle Zeiten'
        : '',
  ].filter(Boolean);
  return parts.length > 0 ? `Zusammen ${parts.join(' · ')}` : undefined;
}
