// „Eintragen“ aus der Mitschrift (spec 0135): the app's own recognition of note lines, the matching
// to the household's catalogue, the proposal the sheet edits, and entering it into the training as
// one new state of the document (ADR-0024). The AI's answer joins the same proposal. Pure logic.
import {
  bodyPartLabel,
  searchCatalog,
  type BodyPart,
  type Exercise,
  type ExerciseLogType,
} from '../sport-catalog';
import { normalizeText } from '../text';
import type { ISODate } from '../types';
import type { WorkoutCaptureReply, WorkoutCaptureRun } from '../workout-capture-contract';
import {
  WORKOUT_CAPTURE_MAX,
  WORKOUT_DURATION_MAX_S,
  WORKOUT_DURATION_MIN_S,
  WORKOUT_EXERCISES_MAX,
  WORKOUT_NOTE_MAX,
  WORKOUT_SETS_MAX,
  type Workout,
  type WorkoutExercise,
  type WorkoutSet,
  type WorkoutStatus,
} from '../workouts';
import { GRADE_PATTERN, ROUTES_MAX, type WorkoutRoute } from './route-schema';
import { normalizeGrade, routeStatusText, routeTitle, type RouteValues } from './routes';
import { formatKm, normalizeTrack, parseKm, rateKind, trackRate } from './track';
import {
  CADENCE_MAX,
  ELEVATION_MAX_M,
  HEART_RATE_MAX,
  HEART_RATE_MIN,
  KCAL_MAX,
  SPLIT_DISTANCE_MAX_M,
  SPLIT_DURATION_MAX_S,
  TRACK_DISTANCE_MAX_M,
  TRACK_SPLITS_MAX,
  type TrackSplit,
  type WorkoutTrack,
} from './track-schema';
import { exerciseLogType, sameExercise, ticksOnEntry, type SetValues } from './training';
import {
  COUNT_MAX,
  formatDuration,
  formatKg,
  formatMeters,
  METERS_MAX,
  parseDuration,
  parseWeight,
  SET_DURATION_MAX_S,
  WEIGHT_MAX_KG,
} from './units';

/** A line of the Mitschrift that was entered starts with this (Entscheidung 2). */
export const CAPTURE_DONE_MARK = '✓';
const DONE_PREFIX = `${CAPTURE_DONE_MARK} `;
const NAME_MAX = 60;

// --- Lines of the Mitschrift ---------------------------------------------------------------------

const linesOf = (capture: string | null) => (capture ?? '').split('\n');
const isDone = (line: string) => line.trimStart().startsWith(CAPTURE_DONE_MARK);

/** AC-007: the lines not entered yet, trimmed, without empty ones. */
export function newCaptureLines(capture: string | null): string[] {
  return linesOf(capture)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !isDone(line));
}

/**
 * AC-017: puts „✓ “ before each read line, once per time it was read; a mark that would pass the
 * 4 000 characters of the Mitschrift is left out (Entscheidung 2).
 */
export function markCaptureLines(capture: string | null, read: readonly string[]): string | null {
  if (capture === null) return null;
  const waiting = [...read];
  let length = [...capture].length;
  const lines = linesOf(capture).map((line) => {
    const text = line.trim();
    if (text === '' || isDone(text)) return line;
    const at = waiting.indexOf(text);
    if (at < 0 || length + DONE_PREFIX.length > WORKOUT_CAPTURE_MAX) return line;
    waiting.splice(at, 1);
    length += DONE_PREFIX.length;
    return `${line.slice(0, line.length - line.trimStart().length)}${DONE_PREFIX}${line.trimStart()}`;
  });
  return lines.join('\n');
}

/** AC-017: the lines as the Mitschrift shows them; entered ones without their mark. */
export function captureDisplayLines(capture: string | null): { text: string; done: boolean }[] {
  return linesOf(capture).map((line) =>
    isDone(line)
      ? { text: line.trim().slice(CAPTURE_DONE_MARK.length).trim(), done: true }
      : { text: line, done: false },
  );
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const lineCount = (n: number) => count(n, 'Zeile', 'Zeilen');
const photoCount = (n: number) => count(n, 'Bild', 'Bilder');

function sourceText(lines: number, photos: number, join: string): string {
  return [lines > 0 ? lineCount(lines) : '', photos > 0 ? photoCount(photos) : '']
    .filter(Boolean)
    .join(join);
}

/** AC-013, AC-016, AC-024: „2 Zeilen eintragen“, „1 Bild eintragen“, „Eintragen“. */
export function captureButtonLabel(lines: number, photos: number): string {
  const source = sourceText(lines, photos, ', ');
  return source ? `${source} eintragen` : 'Eintragen';
}

/** AC-021, AC-023: what waits for the network. */
export function captureWaitingText(lines: number, photos: number): string {
  return `${sourceText(lines, photos, ' und ')} liest die KI, sobald wieder Netz da ist.`;
}

/** REQ-005: while the AI reads. */
export function captureReadingText(lines: number, photos: number): string {
  return `KI liest ${sourceText(lines, photos, ' und ')} …`;
}

// --- Recognising a line (REQ-001) ---------------------------------------------------------------

export interface ParsedCaptureLine {
  name: string;
  sets: SetValues[];
}

const NUMBER = String.raw`\d+(?:[.,]\d{1,2})?`;
const TIME = String.raw`\d+:[0-5]\d(?::[0-5]\d)?|\d+(?:s|sek|sec)|\d+(?:[.,]\d)?min`;
const DISTANCE = String.raw`\d+(?:[.,]\d{1,3})?(?:km|m)`;

/** „45s“, „2min“, „1:30“ → seconds. */
function readTime(token: string): number | undefined {
  let match: RegExpExecArray | null;
  if ((match = /^(\d+)(?:s|sek|sec)$/.exec(token)))
    return within(Number(match[1]), SET_DURATION_MAX_S);
  if ((match = /^(\d+(?:[.,]\d)?)min$/.exec(token))) {
    return within(Math.round(Number(match[1]!.replace(',', '.')) * 60), SET_DURATION_MAX_S);
  }
  return token.includes(':') ? parseDuration(token) : undefined;
}

/** „2000m“, „2,5km“ → whole metres. */
function readDistance(token: string): number | undefined {
  const match = /^(\d+(?:[.,]\d{1,3})?)(km|m)$/.exec(token);
  if (!match) return undefined;
  const value = Number(match[1]!.replace(',', '.')) * (match[2] === 'km' ? 1000 : 1);
  return Number.isInteger(Math.round(value)) ? within(Math.round(value), METERS_MAX) : undefined;
}

function within(value: number, max: number): number | undefined {
  return Number.isFinite(value) && value >= 0 && value <= max ? value : undefined;
}

const readCount = (text: string) => (/^\d{1,3}$/.test(text) ? Number(text) : undefined);

interface Group {
  sets: number;
  reps: number[];
  weightKg?: number;
  durationS?: number;
  distanceM?: number;
}

/** One group of values („3x8 75“); undefined for anything the rules do not know. */
function parseGroup(text: string): SetValues[] | undefined {
  const tokens = text.split(' ').filter(Boolean);
  const group: Group = { sets: 1, reps: [] };
  const bare: string[] = [];
  let shape = false;
  let atWeight = false;
  for (const token of tokens) {
    let match: RegExpExecArray | null;
    if (token === '@') {
      atWeight = true;
      continue;
    }
    if (atWeight) {
      atWeight = false;
      const weight = parseWeight(token.replace(/kg$/, ''));
      if (weight === undefined || group.weightKg !== undefined) return undefined;
      group.weightKg = weight;
      continue;
    }
    if ((match = new RegExp(`^(\\d+)x(\\d+)x(${NUMBER})(?:kg)?$`).exec(token))) {
      if (shape) return undefined;
      shape = true;
      const weight = parseWeight(match[3]!);
      const sets = readCount(match[1]!);
      const reps = readCount(match[2]!);
      if (weight === undefined || sets === undefined || reps === undefined) return undefined;
      group.sets = sets;
      group.reps = [reps];
      group.weightKg = weight;
    } else if ((match = new RegExp(`^(\\d+)x(${TIME})$`).exec(token))) {
      if (shape) return undefined;
      shape = true;
      const sets = readCount(match[1]!);
      const time = readTime(match[2]!);
      if (sets === undefined || time === undefined) return undefined;
      group.sets = sets;
      group.durationS = time;
    } else if ((match = new RegExp(`^(\\d+)x(${DISTANCE})$`).exec(token))) {
      if (shape) return undefined;
      shape = true;
      const sets = readCount(match[1]!);
      const distance = readDistance(match[2]!);
      if (sets === undefined || distance === undefined) return undefined;
      group.sets = sets;
      group.distanceM = distance;
    } else if ((match = new RegExp(`^(\\d+)x(${NUMBER})(kg)?$`).exec(token))) {
      if (shape) return undefined;
      shape = true;
      const first = readCount(match[1]!);
      const second = match[2]!;
      if (first === undefined) return undefined;
      // Entscheidung 6: „8x77,5“, „8x75“ (over 50) or „8x75kg“ are repetitions × kg in one set.
      if (match[3] || /[.,]/.test(second) || Number(second) > 50) {
        const weight = parseWeight(second);
        if (weight === undefined || group.weightKg !== undefined) return undefined;
        group.reps = [first];
        group.weightKg = weight;
      } else {
        group.sets = first;
        group.reps = [Number(second)];
      }
    } else if (/^\d+(?:\/\d+)+$/.test(token)) {
      if (shape) return undefined;
      shape = true;
      const reps = token.split('/').map(readCount);
      if (reps.some((value) => value === undefined)) return undefined;
      group.reps = reps as number[];
    } else if ((match = new RegExp(`^(${NUMBER})(kg|er)$`).exec(token))) {
      const weight = parseWeight(match[1]!);
      if (weight === undefined || group.weightKg !== undefined) return undefined;
      group.weightKg = weight;
    } else if (new RegExp(`^(?:${TIME})$`).test(token)) {
      const time = readTime(token);
      if (time === undefined || group.durationS !== undefined) return undefined;
      group.durationS = time;
    } else if (new RegExp(`^${DISTANCE}$`).test(token)) {
      const distance = readDistance(token);
      if (distance === undefined || group.distanceM !== undefined) return undefined;
      group.distanceM = distance;
    } else if (new RegExp(`^${NUMBER}$`).test(token)) {
      bare.push(token);
    } else {
      return undefined;
    }
  }
  if (atWeight) return undefined;

  // Bare numbers: the weight after „NxM“, else repetitions („10 12 12 @ 40“, „80kg 5“).
  if (bare.length > 0) {
    if (group.reps.length > 0 && !shape) return undefined;
    if (shape && group.reps.length > 0 && group.weightKg === undefined && bare.length === 1) {
      group.weightKg = parseWeight(bare[0]!);
      if (group.weightKg === undefined) return undefined;
    } else if (!shape && (bare.length >= 2 || group.weightKg !== undefined)) {
      const reps = bare.map(readCount);
      if (reps.some((value) => value === undefined)) return undefined;
      group.reps = reps as number[];
    } else {
      return undefined;
    }
  }

  const base: SetValues = {};
  if (group.weightKg !== undefined) base.weightKg = group.weightKg;
  if (group.durationS !== undefined) base.durationS = group.durationS;
  if (group.distanceM !== undefined) base.distanceM = group.distanceM;
  const sets: SetValues[] =
    group.reps.length > 1
      ? group.reps.map((reps) => ({ reps, ...base }))
      : Array.from({ length: group.sets }, () =>
          group.reps.length === 1 ? { reps: group.reps[0]!, ...base } : { ...base },
        );
  const measured = (set: SetValues) =>
    set.reps !== undefined || set.durationS !== undefined || set.distanceM !== undefined;
  if (sets.length === 0 || !sets.every(measured)) return undefined;
  return sets;
}

/** Spellings the groups do not need to know: „3 x 8“, „×“, „à 60“, „80 kg“, „45 sek“. */
function normalizeValues(text: string): string {
  return ` ${text.toLowerCase()} `
    .replace(/×/g, 'x')
    .replace(/(\d)\s*x\s*(\d)/g, '$1x$2')
    .replace(/(\d)\s*x\s*(\d)/g, '$1x$2')
    .replace(/\s(?:à|a|mit)\s+(?=\d)/g, ' @ ')
    .replace(/@\s*/g, ' @ ')
    .replace(/(\d)\s+(kg|er|s|sek|sec|min|km|m)(?=\s)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * REQ-001: „Bankdrücken 3x8 75“ → the name and its sets; undefined when the line has something the
 * rules do not know (it goes to the AI), when it was entered („✓“) or has no name.
 */
export function parseCaptureLine(line: string): ParsedCaptureLine | undefined {
  const text = line.trim();
  if (text === '' || isDone(text)) return undefined;
  const start = /(?:^|\s)(?=[\d@])/.exec(text);
  if (!start || (start.index === 0 && /^[\d@]/.test(text))) return undefined;
  const name = text
    .slice(0, start.index)
    .trim()
    .replace(/[:\-–]+$/, '')
    .trim();
  if (!/\p{L}/u.test(name) || [...name].length > NAME_MAX) return undefined;
  const values = normalizeValues(text.slice(start.index));
  const sets: SetValues[] = [];
  for (const group of values.split(/;|,\s+/)) {
    const parsed = parseGroup(group.trim());
    if (!parsed) return undefined;
    sets.push(...parsed);
  }
  if (sets.length === 0 || sets.length > WORKOUT_SETS_MAX) return undefined;
  return { name, sets };
}

// --- A line of a Strecke (spec 0139, REQ-006) ---------------------------------------------------

const TRACK_LINE =
  /^(\d{1,4}(?:[.,]\d{1,3})?)\s*km(?:\s+(?:in\s+)?(\d{1,2}(?::\d{2}){1,2})(?:\s*min)?)?$/;

/** AC-023: „5,2 km 28:30“, „10 km in 52:10“, „8,2 km“ → distance and time; else undefined. */
export function parseTrackLine(
  line: string,
): { distanceM: number; durationS?: number } | undefined {
  const match = TRACK_LINE.exec(line.trim().toLowerCase().replace(/\s+/g, ' '));
  if (!match) return undefined;
  const distanceM = parseKm(match[1]!);
  if (distanceM === undefined) return undefined;
  if (match[2] === undefined) return { distanceM };
  const durationS = parseDuration(match[2]);
  return durationS === undefined || durationS < 1 ? undefined : { distanceM, durationS };
}

// --- A line of Routen (spec 0144, REQ-009, Entscheidung 12) ------------------------------------

const COLOR_WORDS: Record<string, string> = {
  gelb: 'yellow',
  grün: 'green',
  gruen: 'green',
  blau: 'blue',
  rot: 'red',
  schwarz: 'black',
  weiß: 'white',
  weiss: 'white',
  lila: 'purple',
  orange: 'orange',
  pink: 'pink',
  grau: 'grey',
};
const RESULT_WORDS: Record<string, string> = {
  flash: 'flash',
  top: 'top',
  projekt: 'project',
  project: 'project',
  nicht: 'fail',
  fail: 'fail',
};

/** One route of a line: grade and/or colour, result and/or attempts; each at most once. */
function parseRoute(segment: string, sportKey: string): RouteValues | undefined {
  const words = segment.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const route: Partial<RouteValues> = {};
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index]!;
    const next = words[index + 1];
    const attempts = /^(\d{1,3})(v)?$/.exec(word);
    if (attempts && (attempts[2] || (next && /^(versuche?|v)$/.test(next)))) {
      if (route.attempts !== undefined) return undefined;
      route.attempts = Number(attempts[1]);
      if (!attempts[2]) index += 1;
      continue;
    }
    if (GRADE_PATTERN.test(word)) {
      if (route.grade !== undefined) return undefined;
      route.grade = normalizeGrade(word, sportKey);
      continue;
    }
    if (COLOR_WORDS[word]) {
      if (route.color !== undefined) return undefined;
      route.color = COLOR_WORDS[word];
      continue;
    }
    if (RESULT_WORDS[word]) {
      if (route.result !== undefined) return undefined;
      route.result = RESULT_WORDS[word];
      // „nicht geschafft“ is one result.
      if (word === 'nicht' && next === 'geschafft') index += 1;
      continue;
    }
    return undefined;
  }
  const named = route.grade !== undefined || route.color !== undefined;
  const logged = route.result !== undefined || route.attempts !== undefined;
  if (!named || !logged) return undefined;
  if (route.result === 'flash') route.attempts = 1;
  return { ...route, attempts: route.attempts ?? 0 };
}

/**
 * AC-026, AC-027: „6a flash“, „gelb top 3 Versuche“, „blau 3 versuche top, schwarz nicht“ → one
 * route per part (comma or semicolon); undefined when a part is no route.
 */
export function parseRouteLine(line: string, sportKey: string): RouteValues[] | undefined {
  const parts = line.split(/[,;]/);
  const routes: RouteValues[] = [];
  for (const part of parts) {
    const route = parseRoute(part, sportKey);
    if (!route) return undefined;
    routes.push(route);
  }
  return routes.length > 0 ? routes : undefined;
}

/** AC-029: „Gelb · Top“, „Blau · Top · 3 Versuche“. */
export function proposalRouteText(values: RouteValues, index: number): string {
  const route = { id: '', ...values } as WorkoutRoute;
  return `${routeTitle(route, index)} · ${routeStatusText(route)}`;
}

// --- Matching (REQ-002) -------------------------------------------------------------------------

/** Where the sets of a proposed exercise go: an exercise of the catalogue or training, or a new one. */
export interface CaptureTarget {
  exerciseId: string | null;
  name: string;
  logType: string;
  bodyPart?: BodyPart;
  /** „anlegen“: a new exercise (in the catalogue when online). */
  create?: true;
}

export type CaptureMatchKind = 'known' | 'guess' | 'new';

export interface CaptureMatch {
  kind: CaptureMatchKind;
  choice: CaptureTarget;
  /** „Meintest du“: at most two catalogue exercises (guess only). */
  options: CaptureTarget[];
}

const targetOf = (exercise: Exercise): CaptureTarget => ({
  exerciseId: exercise.id,
  name: exercise.name,
  logType: exercise.logType,
  ...(exercise.bodyParts[0] ? { bodyPart: exercise.bodyParts[0] } : {}),
});

/** Entscheidung 7: the Erfassungsart a new exercise gets from its values. */
function logTypeOf(sets: readonly SetValues[]): ExerciseLogType {
  if (sets.some((set) => set.distanceM !== undefined)) return 'distance_time';
  if (sets.some((set) => set.weightKg !== undefined)) return 'weight_reps';
  if (sets.some((set) => set.reps !== undefined)) return 'reps';
  if (sets.some((set) => set.durationS !== undefined)) return 'time';
  return 'weight_reps';
}

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The new exercise „anlegen“ would make for this word. */
function createTarget(typed: string, sets: readonly SetValues[], logType?: string): CaptureTarget {
  return {
    exerciseId: null,
    name: capitalized(typed.trim()).slice(0, NAME_MAX),
    logType: logType ?? logTypeOf(sets),
    create: true,
  };
}

/**
 * AC-008 – AC-010: an exercise of the training by name, else the catalogue by name or alias
 * (known), by spelling or part (guess, the first chosen), else „anlegen“ (Entscheidung 7).
 */
export function matchCaptureExercise(
  typed: string,
  catalog: readonly Exercise[],
  training: readonly WorkoutExercise[],
  sets: readonly SetValues[] = [],
  logType?: string,
): CaptureMatch {
  const key = normalizeText(typed);
  const own = training.find((exercise) => normalizeText(exercise.name) === key);
  if (own) {
    const inCatalog = catalog.find((exercise) => exercise.id === own.exerciseId);
    return {
      kind: 'known',
      choice: inCatalog
        ? targetOf(inCatalog)
        : { exerciseId: own.exerciseId ?? null, name: own.name, logType: exerciseLogType(own) },
      options: [],
    };
  }
  const result = searchCatalog(typed, catalog);
  if (result.exact) return { kind: 'known', choice: targetOf(result.exact), options: [] };
  const options = result.matches.slice(0, 2).map((match) => targetOf(match.item));
  if (options.length > 0) return { kind: 'guess', choice: options[0]!, options };
  return { kind: 'new', choice: createTarget(typed, sets, logType), options: [] };
}

// --- The proposal (REQ-003) ---------------------------------------------------------------------

export interface ProposalSet {
  key: string;
  values: SetValues;
  chosen: boolean;
}

export interface ProposalExercise {
  key: string;
  /** As written in the Mitschrift or named by the AI („rudern“). */
  typed: string;
  origin: 'local' | 'ai';
  kind: CaptureMatchKind;
  choice: CaptureTarget;
  options: CaptureTarget[];
  sets: ProposalSet[];
}

/** REQ-007: duration and note for the training as a whole. */
export interface ProposalTraining {
  durationS?: number;
  /** Only a finished training takes a duration (AC-029). */
  durationAllowed: boolean;
  durationChosen: boolean;
  note?: string;
  noteChosen: boolean;
  /** Spec 0139, REQ-006, REQ-007: the values of a Strecke; entered over the stored ones. */
  track?: WorkoutTrack;
  trackChosen?: boolean;
}

/** Spec 0144, REQ-009: a route read from the Mitschrift. */
export interface ProposalRoute {
  key: string;
  values: RouteValues;
  chosen: boolean;
}

export interface CaptureProposal {
  /** The lines this proposal read; they get „✓“ when it is entered. */
  lines: string[];
  /** How many pictures it read. */
  photos: number;
  exercises: ProposalExercise[];
  training?: ProposalTraining;
  /** Spec 0144: Routen, in a training of a Routen-Sportart. */
  routes?: ProposalRoute[];
}

function proposalExercise(
  typed: string,
  origin: ProposalExercise['origin'],
  values: readonly SetValues[],
  catalog: readonly Exercise[],
  training: readonly WorkoutExercise[],
  newId: () => string,
  logType?: string,
): ProposalExercise {
  const match = matchCaptureExercise(typed, catalog, training, values, logType);
  return {
    key: newId(),
    typed,
    origin,
    ...match,
    sets: values.map((set) => ({ key: newId(), values: set, chosen: true })),
  };
}

/** AC-013, AC-021: what the app reads itself, and the lines left for the AI. */
export function localCaptureProposal(
  lines: readonly string[],
  catalog: readonly Exercise[],
  training: readonly WorkoutExercise[],
  newId: () => string,
  /** Spec 0139: a training of a Strecken-Sportart reads Strecke lines itself (Entscheidung 11). */
  options: { track?: boolean; status?: WorkoutStatus; routeSport?: string } = {},
): { proposal: CaptureProposal; unread: string[] } {
  const read: string[] = [];
  const unread: string[] = [];
  const exercises: ProposalExercise[] = [];
  const tracks: TrackLine[] = [];
  const routes: ProposalRoute[] = [];
  for (const line of lines) {
    // Spec 0144, AC-028: Routen only in a training of a Routen-Sportart (Entscheidung 12).
    const found = options.routeSport ? parseRouteLine(line, options.routeSport) : undefined;
    if (found) {
      read.push(line);
      for (const values of found) routes.push({ key: newId(), values, chosen: true });
      continue;
    }
    const track = options.track ? parseTrackLine(line) : undefined;
    if (track) {
      tracks.push({ line, ...track });
      continue;
    }
    const parsed = parseCaptureLine(line);
    if (!parsed) {
      unread.push(line);
      continue;
    }
    read.push(line);
    exercises.push(proposalExercise(parsed.name, 'local', parsed.sets, catalog, training, newId));
  }
  const proposal: CaptureProposal = {
    lines: read,
    photos: 0,
    exercises,
    ...(routes.length > 0 ? { routes } : {}),
  };
  const local = localTrack(tracks, unread);
  if (local) {
    read.push(...local.lines);
    const training = trackTraining(local.track, local.durationS, undefined);
    if (training) proposal.training = training;
  }
  return { proposal, unread };
}

interface TrackLine {
  line: string;
  distanceM: number;
  durationS?: number;
}

/** AC-022, AC-024: one line is the Strecke; several with a time are Teilstrecken and their sum. */
function localTrack(
  tracks: readonly TrackLine[],
  unread: string[],
): { track: WorkoutTrack; durationS?: number; lines: string[] } | undefined {
  const [only] = tracks;
  if (!only) return undefined;
  if (tracks.length === 1) {
    return {
      track: { distanceM: only.distanceM },
      ...(only.durationS !== undefined ? { durationS: only.durationS } : {}),
      lines: [only.line],
    };
  }
  const splits: TrackSplit[] = [];
  const lines: string[] = [];
  for (const track of tracks) {
    if (
      track.durationS === undefined ||
      track.distanceM > SPLIT_DISTANCE_MAX_M ||
      splits.length >= TRACK_SPLITS_MAX
    ) {
      unread.push(track.line);
      continue;
    }
    splits.push({ distanceM: track.distanceM, durationS: track.durationS });
    lines.push(track.line);
  }
  if (splits.length === 0) return undefined;
  const distanceM = splits.reduce((sum, split) => sum + split.distanceM, 0);
  const durationS = splits.reduce((sum, split) => sum + split.durationS, 0);
  return {
    track: { ...(distanceM <= TRACK_DISTANCE_MAX_M ? { distanceM } : {}), splits },
    durationS,
    lines,
  };
}

/** The rows „Strecke“, „Dauer“ and „Notiz“; spec 0148: the duration at every status. */
function trackTraining(
  track: WorkoutTrack | null,
  durationS: number | undefined,
  note: string | undefined,
): ProposalTraining | undefined {
  const usable =
    durationS !== undefined &&
    durationS >= WORKOUT_DURATION_MIN_S &&
    durationS <= WORKOUT_DURATION_MAX_S;
  const allowed = true;
  if (!track && !usable && !note) return undefined;
  return {
    ...(usable ? { durationS } : {}),
    durationAllowed: allowed,
    durationChosen: usable && allowed,
    ...(note ? { note } : {}),
    noteChosen: !!note,
    ...(track ? { track, trackChosen: true } : {}),
  };
}

const inRange = (value: number | undefined, min: number, max: number) =>
  value !== undefined &&
  Number.isFinite(value) &&
  Math.round(value) >= min &&
  Math.round(value) <= max
    ? Math.round(value)
    : undefined;

/** AC-027, AC-030: the AI's run as a Strecke; values outside the limits are left out. */
function trackOfRun(run: WorkoutCaptureRun): WorkoutTrack | null {
  const track: WorkoutTrack = {};
  const put = <K extends keyof WorkoutTrack>(key: K, value: WorkoutTrack[K] | undefined) => {
    if (value !== undefined) track[key] = value;
  };
  put('distanceM', inRange(run.distanceM, 1, TRACK_DISTANCE_MAX_M));
  put('avgHr', inRange(run.avgHeartRate, HEART_RATE_MIN, HEART_RATE_MAX));
  put('maxHr', inRange(run.maxHeartRate, HEART_RATE_MIN, HEART_RATE_MAX));
  put('elevationM', inRange(run.elevationGainM, 0, ELEVATION_MAX_M));
  put('kcal', inRange(run.kcal, 0, KCAL_MAX));
  put('cadence', inRange(run.cadence, 0, CADENCE_MAX));
  const splits: TrackSplit[] = [];
  for (const split of run.splits ?? []) {
    const distanceM = inRange(split.distanceM, 1, SPLIT_DISTANCE_MAX_M);
    const durationS = inRange(split.durationS, 1, SPLIT_DURATION_MAX_S);
    if (distanceM !== undefined && durationS !== undefined && splits.length < TRACK_SPLITS_MAX) {
      splits.push({ distanceM, durationS });
    }
  }
  if (splits.length > 0) track.splits = splits;
  return normalizeTrack(track);
}

const SET_VALUE_KEYS = ['reps', 'weightKg', 'durationS', 'distanceM'] as const;

function aiSetValues(set: WorkoutCaptureReply['exercises'][number]['sets'][number]): SetValues {
  const values: SetValues = {};
  for (const key of SET_VALUE_KEYS) if (set[key] !== undefined) values[key] = set[key];
  return values;
}

const hasValue = (values: SetValues) => SET_VALUE_KEYS.some((key) => values[key] !== undefined);

/** AC-020, AC-028: the AI's answer joins the proposal; empty sets and exercises are left out. */
export function mergeAiProposal(
  proposal: CaptureProposal,
  reply: WorkoutCaptureReply,
  context: {
    /** The lines the AI was given. */
    lines: readonly string[];
    photos: number;
    catalog: readonly Exercise[];
    training: readonly WorkoutExercise[];
    status: WorkoutStatus;
    /** Spec 0139: a Strecken-Sportart takes a run as its Strecke, not as a note. */
    track?: boolean;
  },
  newId: () => string,
): CaptureProposal {
  const exercises = reply.exercises
    .map((exercise) =>
      proposalExercise(
        exercise.name,
        'ai',
        exercise.sets.map(aiSetValues).filter(hasValue),
        context.catalog,
        context.training,
        newId,
        exercise.logType,
      ),
    )
    .filter((exercise) => exercise.sets.length > 0);
  if (context.track) {
    const own = reply.run ? trackOfRun(reply.run) : null;
    const before = proposal.training;
    const track = own || before?.track ? { ...before?.track, ...own } : null;
    const durationS = reply.run?.durationS ?? before?.durationS;
    const note = reply.note?.trim() || before?.note;
    const training = trackTraining(track, durationS, note);
    return {
      lines: [...proposal.lines, ...context.lines],
      photos: proposal.photos + context.photos,
      exercises: [...proposal.exercises, ...exercises],
      ...(training ? { training } : {}),
      ...(proposal.routes ? { routes: proposal.routes } : {}),
    };
  }
  const note = [reply.run ? runNote(reply.run) : '', reply.note?.trim() ?? '']
    .filter(Boolean)
    .join(' · ');
  const durationS = reply.run?.durationS;
  const allowed = true;
  const usable =
    durationS !== undefined &&
    durationS >= WORKOUT_DURATION_MIN_S &&
    durationS <= WORKOUT_DURATION_MAX_S;
  const training: ProposalTraining | undefined =
    usable || note
      ? {
          ...(usable ? { durationS } : {}),
          durationAllowed: allowed,
          durationChosen: usable && allowed,
          ...(note ? { note } : {}),
          noteChosen: note !== '',
        }
      : proposal.training;
  return {
    lines: [...proposal.lines, ...context.lines],
    photos: proposal.photos + context.photos,
    exercises: [...proposal.exercises, ...exercises],
    ...(training ? { training } : {}),
    ...(proposal.routes ? { routes: proposal.routes } : {}),
  };
}

/** AC-030: „8,20 km · 46:30 · 5:40 /km · Puls Ø 148 · max 171 · 168 Schritte/min“. */
export function runNote(run: WorkoutCaptureRun): string {
  const parts: string[] = [];
  const { distanceM, durationS } = run;
  if (distanceM !== undefined) parts.push(`${(distanceM / 1000).toFixed(2).replace('.', ',')} km`);
  if (durationS !== undefined) parts.push(formatDuration(durationS));
  if (distanceM !== undefined && durationS !== undefined && distanceM > 0) {
    parts.push(`${formatDuration(Math.round(durationS / (distanceM / 1000)))} /km`);
  }
  if (run.avgHeartRate !== undefined) parts.push(`Puls Ø ${run.avgHeartRate}`);
  if (run.maxHeartRate !== undefined) {
    parts.push(
      run.avgHeartRate !== undefined ? `max ${run.maxHeartRate}` : `Puls max ${run.maxHeartRate}`,
    );
  }
  if (run.cadence !== undefined) parts.push(`${run.cadence} Schritte/min`);
  if (run.elevationGainM !== undefined) parts.push(`${run.elevationGainM} Hm`);
  if (run.kcal !== undefined) parts.push(`${run.kcal} kcal`);
  return parts.join(' · ');
}

const chosenSets = (exercise: ProposalExercise) => exercise.sets.filter((set) => set.chosen);

/** AC-013, AC-015, AC-028: „2 Zeilen → 2 Übungen, 5 Sätze. Antippen zum Ändern.“ */
export function captureProposalSummary(proposal: CaptureProposal): string {
  const exercises = proposal.exercises.filter((exercise) => chosenSets(exercise).length > 0);
  const sets = exercises.reduce((sum, exercise) => sum + chosenSets(exercise).length, 0);
  const parts: string[] = [];
  if (exercises.length > 0) {
    parts.push(`${count(exercises.length, 'Übung', 'Übungen')}, ${count(sets, 'Satz', 'Sätze')}`);
  }
  const routes = proposal.routes?.filter((route) => route.chosen).length ?? 0;
  if (routes > 0) parts.push(count(routes, 'Route', 'Routen'));
  const extras = [
    proposal.training?.track && proposal.training.trackChosen ? 'Strecke' : '',
    proposal.training?.durationChosen ? 'Dauer' : '',
    proposal.training?.noteChosen ? 'Notiz' : '',
  ].filter(Boolean);
  if (extras.length > 0) parts.push(joinAnd(extras));
  const source = sourceText(proposal.lines.length, proposal.photos, ', ') || 'Mitschrift';
  return `${source} → ${parts.join(', ') || 'nichts gewählt'}. Antippen zum Ändern.`;
}

/** „Strecke, Dauer und Notiz“. */
function joinAnd(items: readonly string[]): string {
  return items.length <= 1
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} und ${items[items.length - 1]}`;
}

/** AC-022, AC-027: „8,2 km · 46:30 · 5:40 /km · Puls Ø 148 · 42 Hm · 3 Teilstrecken“. */
export function proposalTrackText(training: ProposalTraining, sportKey: string): string {
  const track = training.track ?? {};
  const parts: string[] = [];
  if (track.distanceM) parts.push(formatKm(track.distanceM));
  if (training.durationS !== undefined) parts.push(formatDuration(training.durationS));
  const rate = trackRate(track.distanceM, training.durationS, rateKind(sportKey));
  if (rate) parts.push(`${rate.value} ${rate.unit}`);
  if (track.avgHr !== undefined) parts.push(`Puls Ø ${track.avgHr}`);
  if (track.elevationM !== undefined) parts.push(`${track.elevationM} Hm`);
  const splits = track.splits?.length ?? 0;
  if (splits > 0) parts.push(count(splits, 'Teilstrecke', 'Teilstrecken'));
  return parts.join(' · ');
}

/** The body part and „bekannt“ or „Neu?“ beside the name. */
export function proposalBadge(exercise: ProposalExercise): string {
  if (exercise.choice.create) return 'Neu?';
  const part = exercise.choice.bodyPart ? bodyPartLabel(exercise.choice.bodyPart) : undefined;
  return [part, exercise.kind === 'known' ? 'bekannt' : undefined].filter(Boolean).join(' · ');
}

// --- Changing the proposal ----------------------------------------------------------------------

export type ProposalField = 'reps' | 'weightKg' | 'durationS' | 'distanceM';

export interface ProposalFieldInfo {
  key: ProposalField;
  step: number;
  max: number;
  format: (value: number) => string;
}

const FIELDS: Record<ProposalField, ProposalFieldInfo> = {
  reps: { key: 'reps', step: 1, max: COUNT_MAX, format: String },
  weightKg: { key: 'weightKg', step: 2.5, max: WEIGHT_MAX_KG, format: (v) => `${formatKg(v)} kg` },
  durationS: { key: 'durationS', step: 5, max: SET_DURATION_MAX_S, format: formatDuration },
  distanceM: { key: 'distanceM', step: 100, max: METERS_MAX, format: formatMeters },
};

const BASE_FIELDS: Record<ExerciseLogType, ProposalField[]> = {
  weight_reps: ['reps', 'weightKg'],
  reps: ['reps'],
  time: ['durationS'],
  distance_time: ['distanceM', 'durationS'],
  attempts: ['reps'],
};

/** AC-014: the values a set shows with `−`/`+`: those of the Erfassungsart and those it has. */
export function proposalSetFields(logType: string, values: SetValues): ProposalFieldInfo[] {
  const keys = new Set<ProposalField>(BASE_FIELDS[exerciseLogType({ logType })]);
  for (const key of SET_VALUE_KEYS) if (values[key] !== undefined) keys.add(key);
  return SET_VALUE_KEYS.filter((key) => keys.has(key)).map((key) => FIELDS[key]);
}

/** AC-014: one step up or down (1 Wdh., 2,5 kg, 5 s, 100 m), within 0 and the limit. */
export function stepProposalSet(
  values: SetValues,
  field: ProposalField,
  direction: 1 | -1,
): SetValues {
  const info = FIELDS[field];
  const next = Math.round(((values[field] ?? 0) + info.step * direction) * 100) / 100;
  return { ...values, [field]: Math.min(info.max, Math.max(0, next)) };
}

function mapProposalExercise(
  proposal: CaptureProposal,
  key: string,
  change: (exercise: ProposalExercise) => ProposalExercise,
): CaptureProposal {
  return {
    ...proposal,
    exercises: proposal.exercises.map((exercise) =>
      exercise.key === key ? change(exercise) : exercise,
    ),
  };
}

/** AC-015: ✓ on a set. */
export function toggleProposalSet(
  proposal: CaptureProposal,
  exerciseKey: string,
  setKey: string,
): CaptureProposal {
  return mapProposalExercise(proposal, exerciseKey, (exercise) => ({
    ...exercise,
    sets: exercise.sets.map((set) => (set.key === setKey ? { ...set, chosen: !set.chosen } : set)),
  }));
}

/** AC-014: new values of a set. */
export function changeProposalSet(
  proposal: CaptureProposal,
  exerciseKey: string,
  setKey: string,
  values: SetValues,
): CaptureProposal {
  return mapProposalExercise(proposal, exerciseKey, (exercise) => ({
    ...exercise,
    sets: exercise.sets.map((set) => (set.key === setKey ? { ...set, values } : set)),
  }));
}

/** AC-009: a „Meintest du“ choice (an exercise id) or „anlegen“ (`create`). */
export function chooseProposalTarget(
  proposal: CaptureProposal,
  exerciseKey: string,
  target: string,
): CaptureProposal {
  return mapProposalExercise(proposal, exerciseKey, (exercise) => {
    if (target === 'create') {
      return {
        ...exercise,
        choice: createTarget(
          exercise.typed,
          exercise.sets.map((set) => set.values),
          exercise.choice.create ? exercise.choice.logType : undefined,
        ),
      };
    }
    const option = exercise.options.find((candidate) => candidate.exerciseId === target);
    return option ? { ...exercise, choice: option } : exercise;
  });
}

/** Spec 0144, AC-029: ✓ on a route. */
export function toggleProposalRoute(proposal: CaptureProposal, key: string): CaptureProposal {
  return {
    ...proposal,
    routes: proposal.routes?.map((route) =>
      route.key === key ? { ...route, chosen: !route.chosen } : route,
    ),
  };
}

/** REQ-007: the rows „Dauer“ and „Notiz“. */
export function toggleProposalTraining(
  proposal: CaptureProposal,
  row: 'duration' | 'note' | 'track',
): CaptureProposal {
  const training = proposal.training;
  if (!training) return proposal;
  if (row === 'track') {
    return training.track
      ? { ...proposal, training: { ...training, trackChosen: !training.trackChosen } }
      : proposal;
  }
  if (row === 'duration') {
    return training.durationAllowed
      ? { ...proposal, training: { ...training, durationChosen: !training.durationChosen } }
      : proposal;
  }
  return { ...proposal, training: { ...training, noteChosen: !training.noteChosen } };
}

/**
 * AC-011, Entscheidung 8: the words a chosen „Meintest du“ teaches its exercise; not when the word
 * is already a name or alias of an exercise, and at most 20 aliases.
 */
export function aliasesToLearn(
  proposal: CaptureProposal,
  catalog: readonly Exercise[],
): { exerciseId: string; alias: string }[] {
  const learned: { exerciseId: string; alias: string }[] = [];
  for (const exercise of proposal.exercises) {
    if (exercise.kind !== 'guess' || exercise.choice.create || !exercise.choice.exerciseId)
      continue;
    if (chosenSets(exercise).length === 0) continue;
    const word = exercise.typed.trim();
    const key = normalizeText(word);
    const taken = catalog.some(
      (entry) =>
        normalizeText(entry.name) === key ||
        entry.aliases.some((alias) => normalizeText(alias) === key),
    );
    const target = catalog.find((entry) => entry.id === exercise.choice.exerciseId);
    const already = learned.some((item) => normalizeText(item.alias) === key);
    if (taken || already || !target || target.aliases.length >= 20 || [...word].length > 40)
      continue;
    learned.push({ exerciseId: target.id, alias: word });
  }
  return learned;
}

// --- Entering it (REQ-004) ----------------------------------------------------------------------

/**
 * AC-012, AC-017, AC-019, AC-028: the chosen sets ticked off at `now` (spec 0148, REQ-013: not in a
 * training after today, which is a plan), at the exercise of the same
 * reference or name or as a new one at the end (at most 50 each); the read lines marked; duration
 * and note when chosen. Pictures are added on the server after their upload
 * (add_workout_capture_photos).
 */
export function applyCaptureProposal(
  workout: Workout,
  proposal: CaptureProposal,
  options: { newId: () => string; now: string; today: ISODate },
): Workout {
  const exercises = [...workout.exercises];
  const ticks = ticksOnEntry(workout, options.today);
  for (const item of proposal.exercises) {
    const sets: WorkoutSet[] = chosenSets(item).map((set) => ({
      id: options.newId(),
      ...set.values,
      ...(ticks ? { doneAt: options.now } : {}),
    }));
    if (sets.length === 0) continue;
    const target: WorkoutExercise = {
      id: '',
      exerciseId: item.choice.exerciseId,
      name: item.choice.name,
      sets: [],
    };
    const at = exercises.findIndex((exercise) => sameExercise(exercise, target));
    const existing = exercises[at];
    if (existing) {
      exercises[at] = {
        ...existing,
        sets: [...existing.sets, ...sets].slice(0, WORKOUT_SETS_MAX),
      };
    } else if (exercises.length < WORKOUT_EXERCISES_MAX) {
      exercises.push({
        id: options.newId(),
        exerciseId: item.choice.exerciseId,
        name: item.choice.name,
        logType: item.choice.logType,
        sets: sets.slice(0, WORKOUT_SETS_MAX),
      });
    }
  }
  const next: Workout = {
    ...workout,
    exercises,
    capture: markCaptureLines(workout.capture, proposal.lines),
  };
  const routes = proposal.routes?.filter((route) => route.chosen) ?? [];
  // Spec 0144, AC-029: chosen Routen at the end, at most 100; never into a list this version cannot
  // read (absent), which the server keeps.
  if (routes.length > 0 && workout.routes) {
    next.routes = [
      ...workout.routes,
      ...routes.map((route) => ({ id: options.newId(), ...route.values }) as WorkoutRoute),
    ].slice(0, ROUTES_MAX);
  }
  const training = proposal.training;
  if (training?.noteChosen && training.note) {
    const note = workout.note ? `${workout.note}\n${training.note}` : training.note;
    if ([...note].length <= WORKOUT_NOTE_MAX) next.note = note;
  }
  if (training?.track && training.trackChosen) {
    // Entscheidung 12: the proposal's values over the stored ones; the others (Belastung) stay.
    next.track = normalizeTrack({ ...workout.track, ...training.track });
  }
  if (training?.durationChosen && training.durationAllowed && training.durationS !== undefined) {
    next.durationS = training.durationS;
  }
  return next;
}
