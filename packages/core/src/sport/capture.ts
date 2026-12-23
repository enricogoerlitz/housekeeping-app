// The Mitschrift (spec 0135, spec 0149): the app's own reading of what was typed, the matching to
// the household's catalogue, the AI's answer joined to it, and entering it straight into the
// training as one new state of the document (ADR-0024): open sets of an exercise are filled first,
// unsure values marked, „Rückgängig“ restores what entering changed. Pure logic.
import {
  searchCatalog,
  type BodyPart,
  type Exercise,
  type ExerciseLogType,
  type SportType,
} from '../sport-catalog';
import { normalizeText } from '../text';
import type { Id, ISODate } from '../types';
import type { WorkoutCaptureReply, WorkoutCaptureRun } from '../workout-capture-contract';
import {
  SET_UNSURE_FIELDS,
  textValid,
  WORKOUT_DURATION_MAX_S,
  WORKOUT_DURATION_MIN_S,
  WORKOUT_EXERCISES_MAX,
  WORKOUT_ITEM_NOTE_MAX,
  WORKOUT_NOTE_MAX,
  WORKOUT_SETS_MAX,
  type SetUnsureField,
  type Workout,
  type WorkoutExercise,
  type WorkoutSet,
} from '../workouts';
import { bestFits, EXERCISE_FIT } from './exercise-match';
import { LAPS_MAX, lapsText, lapTotals, type Lap } from './laps';
import {
  GRADE_PATTERN,
  NOT_IN_LINE,
  ROUTE_NAME_MAX,
  ROUTE_NOTE_MAX,
  ROUTES_MAX,
  type WorkoutRoute,
} from './route-schema';
import { normalizeGrade, usesRoutes, type RouteValues } from './routes';
import { normalizeTrack, parseKm, usesTrack } from './track';
import {
  CADENCE_MAX,
  ELEVATION_MAX_M,
  HEART_RATE_MAX,
  HEART_RATE_MIN,
  KCAL_MAX,
  SPLIT_DISTANCE_MAX_M,
  SPLIT_DURATION_MAX_S,
  STRIDE_MAX_CM,
  STRIDE_MIN_CM,
  TRACK_DISTANCE_MAX_M,
  TRACK_SPLITS_MAX,
  WATTS_MAX,
  type TrackSplit,
  type WorkoutTrack,
} from './track-schema';
import {
  exerciseLogType,
  markSetDone,
  sameExercise,
  ticksOnEntry,
  usesExercises,
  type ExerciseChoice,
  type SetValues,
} from './training';
import {
  formatDuration,
  METERS_MAX,
  parseDuration,
  parseWeight,
  SET_DURATION_MAX_S,
} from './units';

const NAME_MAX = 60;

/**
 * How a Sportart is written down (spec 0149, REQ-007): exercises with sets, a Strecke, Routen, or
 * only Dauer and Notiz (Tennis, Yoga …).
 */
export type CaptureForm = 'exercises' | 'track' | 'routes' | 'note';

/** REQ-007: how the training of the page is written down, as its page shows it. */
export function captureForm(workout: Workout, sportTypes: readonly SportType[]): CaptureForm {
  if (usesRoutes(workout, sportTypes)) return 'routes';
  if (usesTrack(workout, sportTypes)) return 'track';
  if (usesExercises(workout, sportTypes)) return 'exercises';
  return 'note';
}

// --- Lines of the Mitschrift ---------------------------------------------------------------------

/**
 * Spec 0149, AC-010: the lines to read, trimmed, without empty ones; „ / “ before a name starts
 * another exercise („Bankdrücken: 10x20 / Klimmzüge: 8x5kg“), „8 / 8 / 6“ stays.
 */
export function captureLines(capture: string | null): string[] {
  return (capture ?? '')
    .split('\n')
    .flatMap((line) => line.split(/\s+\/\s+(?=\p{L})/u))
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

/** A member the Mitschrift may name at the start of a line („Nadja: …“, spec 0151). */
export interface CapturePerson {
  memberId: Id;
  /** The member's name; its first word counts as well. */
  name: string;
}

/** The lines of the Mitschrift for one person. */
export interface CapturePart {
  memberId: Id;
  lines: string[];
}

const NAMED_LINE = /^\s*([\p{L}][\p{L}'’.\- ]{0,59}?)\s*:\s*(.*)$/u;

function personNamed(word: string, people: readonly CapturePerson[]): Id | undefined {
  const key = normalizeText(word);
  return people.find((person) => {
    const full = normalizeText(person.name);
    return full === key || normalizeText(person.name.split(/\s+/)[0] ?? '') === key;
  })?.memberId;
}

/**
 * Spec 0151, AC-017 to AC-020 (Entscheidung 7): the lines of the Mitschrift by person. A line
 * „Nadja: Bankdrücken 8x30“ goes to Nadja (all of it, „ / “ parts too); „Nadja:“ alone holds for
 * the lines below until the next name; everything else goes to `targetId`. Only members' names
 * count (first name or full name, any case); „Klaus: …“ stays an ordinary line. In order of first
 * appearance, without people with no lines.
 */
export function splitCaptureByPerson(
  capture: string | null,
  people: readonly CapturePerson[],
  targetId: Id,
): CapturePart[] {
  const parts: CapturePart[] = [];
  const add = (memberId: Id, lines: string[]) => {
    if (lines.length === 0) return;
    const part = parts.find((candidate) => candidate.memberId === memberId);
    if (part) part.lines.push(...lines);
    else parts.push({ memberId, lines: [...lines] });
  };
  let current = targetId;
  for (const raw of (capture ?? '').split('\n')) {
    const named = NAMED_LINE.exec(raw);
    const memberId = named ? personNamed(named[1] ?? '', people) : undefined;
    if (!named || memberId === undefined) {
      add(current, captureLines(raw));
      continue;
    }
    const rest = (named[2] ?? '').trim();
    if (rest === '') current = memberId;
    else add(memberId, captureLines(rest));
  }
  return parts;
}

/**
 * Spec 0151, AC-022: the lines still waiting (offline, for the AI) as the text that stays in the
 * field: the target's as they are, another person's with her first name („Nadja: …“), so the next
 * „Eintragen“ gives them to her again. Null when nothing waits.
 */
export function capturePartsRest(
  parts: readonly CapturePart[],
  people: readonly CapturePerson[],
  targetId: Id,
): string | null {
  const lines = parts.flatMap((part) => {
    if (part.memberId === targetId) return part.lines;
    const person = people.find((candidate) => candidate.memberId === part.memberId);
    const name = person?.name.split(/\s+/)[0] ?? '';
    return part.lines.map((line) => (name ? `${name}: ${line}` : line));
  });
  return lines.length > 0 ? lines.join('\n') : null;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const lineCount = (n: number) => count(n, 'Zeile', 'Zeilen');
const photoCount = (n: number) => count(n, 'Bild', 'Bilder');

function sourceText(lines: number, photos: number, join: string): string {
  return [lines > 0 ? lineCount(lines) : '', photos > 0 ? photoCount(photos) : '']
    .filter(Boolean)
    .join(join);
}

/**
 * Spec 0157, REQ-004, REQ-005: whether „Ausfüllen“ can go: something to read (a line the app reads,
 * or lines and pictures for the AI) and network. Offline nothing goes, not even what the app could
 * read itself (Entscheidung 6): the AI is online-only and the button is greyed out as a whole.
 */
export function captureCanFill(state: {
  readable: boolean;
  forAi: boolean;
  reading: boolean;
  offline: boolean;
}): boolean {
  return !state.offline && !state.reading && (state.readable || state.forAi);
}

/**
 * Spec 0154, AC-023 (R-11): „„Dips zehn“ nicht verstanden – schreib z. B. Bankdrücken 8x60“ for the
 * first line nobody could read.
 */
export function captureNotUnderstood(
  lines: readonly string[],
  form: CaptureForm,
): string | undefined {
  const line = lines.find((one) => one.trim() !== '')?.trim();
  if (!line) return undefined;
  const shown = line.length > 40 ? `${line.slice(0, 39)}…` : line;
  return `„${shown}“ nicht verstanden – schreib ${capturePlaceholder(form)}`;
}

/**
 * Spec 0230, REQ-004: the AI did not answer (no network, time-out, refusal, server error): that is
 * no fault of the text, and nothing of it is gone.
 */
export function captureAiUnavailable(lines: boolean, photos: boolean): string {
  const kept =
    lines && photos
      ? 'dein Text und deine Bilder bleiben'
      : photos
        ? 'deine Bilder bleiben'
        : 'dein Text bleibt';
  return `Die KI ist gerade nicht erreichbar – ${kept} hier.`;
}

/** REQ-005 (spec 0135): while the AI reads. */
export function captureReadingText(lines: number, photos: number): string {
  return `KI liest ${sourceText(lines, photos, ' und ')} …`;
}

/** Spec 0149, AC-001, AC-002 (S-08): an example that fits the Sportart. */
export function capturePlaceholder(form: CaptureForm, forPerson?: string): string {
  // Spec 0154, AC-018 (R-37): one line beside ＋, 🎤 and „Eintragen“ on a phone.
  if (forPerson) return `Für ${forPerson}: ${PERSON_EXAMPLES[form]}`;
  switch (form) {
    case 'exercises':
      return 'z. B. Bankdrücken 8x60';
    case 'track':
      return 'z. B. 5,2 km 28:30';
    case 'routes':
      return 'z. B. gelb top 3 Versuche';
    case 'note':
      return 'z. B. 90 min, gut gespielt';
  }
}

/** Shorter still behind „Für Nadja:“. */
const PERSON_EXAMPLES: Record<CaptureForm, string> = {
  exercises: 'Dips 3x10',
  track: '5 km 28:30',
  routes: 'gelb top',
  note: '90 min',
};

// --- Recognising a line (REQ-001) ---------------------------------------------------------------

/** A set as read: its values, the ones read unsure (REQ-005) and a remark of the AI (REQ-006). */
export interface CaptureSet {
  values: SetValues;
  unsure?: SetUnsureField[];
  note?: string;
}

export interface ParsedCaptureLine {
  name: string;
  sets: CaptureSet[];
  /**
   * Spec 0170, REQ-003 (SP-04): a lone „NxM“ read as N sets × M repetitions, which at an exercise
   * „Gewicht × Wdh.“ may mean M kg (`byLogType`).
   */
  pair?: { first: number; second: number };
}

/** Above these a lone „NxM“ at a weight exercise is repetitions × kg (spec 0170, Entscheidung 1). */
const PAIR_REPS_MAX = 20;
const PAIR_SETS_MAX = 10;

/**
 * Spec 0170, REQ-003 (SP-04): the sets of a parsed line for the exercise it lands at: at a weight
 * exercise „8x40“ is 8 repetitions × 40 kg, „3x10“ stays three sets of 10.
 */
function byLogType(parsed: ParsedCaptureLine, logType: string): CaptureSet[] {
  const { pair } = parsed;
  if (!pair || exerciseLogType({ logType }) !== 'weight_reps') return parsed.sets;
  if (pair.second <= PAIR_REPS_MAX && pair.first <= PAIR_SETS_MAX) return parsed.sets;
  return [{ values: { reps: pair.first, weightKg: pair.second } }];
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
  /** Spec 0149, REQ-004: „25g“ or „25k“, a typo of kg. */
  weightUnsure?: true;
}

/** „g“ and „k“ after a weight: most likely kg, read as kg and marked (spec 0149, REQ-004). */
const TYPO_UNIT = new Set(['g', 'k']);

/**
 * One group of values („3x8 75“); undefined for anything the rules do not know. `many`: the line has
 * several groups, where a group of only „NxM“ is one set N repetitions × M kg (spec 0149, REQ-004);
 * `bareReps`: every group is a whole number, the repetitions of one set (spec 0154).
 */
function parseGroup(text: string, many: boolean, bareReps = false): CaptureSet[] | undefined {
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
    if ((match = new RegExp(`^(\\d+)x(\\d+)x(${NUMBER})(kg|g|k)?$`).exec(token))) {
      if (shape) return undefined;
      shape = true;
      if (TYPO_UNIT.has(match[4] ?? '')) group.weightUnsure = true;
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
    } else if ((match = new RegExp(`^(\\d+)x(${NUMBER})(kg|g|k)?$`).exec(token))) {
      if (shape) return undefined;
      shape = true;
      const first = readCount(match[1]!);
      const second = match[2]!;
      if (first === undefined) return undefined;
      if (TYPO_UNIT.has(match[3] ?? '')) group.weightUnsure = true;
      // Entscheidung 6: „8x77,5“, „8x75“ (over 50) or „8x75kg“ are repetitions × kg in one set;
      // spec 0149: so is „10x20“ alone in one of several groups („10x20, 8x50“).
      const alone = many && tokens.length === 1;
      if (match[3] || /[.,]/.test(second) || Number(second) > 50 || alone) {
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
    } else if ((match = new RegExp(`^(${NUMBER})(kg|er|g|k)$`).exec(token))) {
      if (TYPO_UNIT.has(match[2]!)) group.weightUnsure = true;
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
    } else if (!shape && (bare.length >= 2 || group.weightKg !== undefined || bareReps)) {
      // Spec 0154, AC-021: „Dips 10, 10, 8“: a group of only a whole number among several is one
      // set of that many repetitions.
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
  const unsure = group.weightUnsure && group.weightKg !== undefined;
  return sets.map((values) => (unsure ? { values, unsure: ['weightKg'] } : { values }));
}

/** Spellings the groups do not need to know: „3 x 8“, „×“, „à 60“, „80 kg“, „45 sek“. */
function normalizeValues(text: string): string {
  return ` ${text.toLowerCase()} `
    .replace(/×/g, 'x')
    .replace(/(\d)\s*x\s*(\d)/g, '$1x$2')
    .replace(/(\d)\s*x\s*(\d)/g, '$1x$2')
    .replace(/\s(?:à|a|mit)\s+(?=\d)/g, ' @ ')
    .replace(/@\s*/g, ' @ ')
    .replace(/(\d)\s+(kg|er|g|s|sek|sec|min|km|m)(?=\s)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * REQ-001: „Bankdrücken 3x8 75“ → the name and its sets; undefined when the line has something the
 * rules do not know (it goes to the AI) or has no name.
 */
export function parseCaptureLine(line: string): ParsedCaptureLine | undefined {
  const text = line.trim();
  if (text === '') return undefined;
  const start = /(?:^|\s)(?=[\d@])/.exec(text);
  if (!start || (start.index === 0 && /^[\d@]/.test(text))) return undefined;
  const name = text
    .slice(0, start.index)
    .trim()
    .replace(/[:\-–]+$/, '')
    .trim();
  if (!/\p{L}/u.test(name) || [...name].length > NAME_MAX) return undefined;
  const values = normalizeValues(text.slice(start.index));
  const sets: CaptureSet[] = [];
  const groups = values.split(/;|,\s+/);
  // Spec 0154, AC-021: „Dips 10, 10, 8“, only whole numbers in several groups, are repetitions.
  const bareReps = groups.length > 1 && groups.every((group) => /^\d{1,3}$/.test(group.trim()));
  for (const group of groups) {
    const parsed = parseGroup(group.trim(), groups.length > 1, bareReps);
    if (!parsed) return undefined;
    sets.push(...parsed);
  }
  if (sets.length === 0 || sets.length > WORKOUT_SETS_MAX) return undefined;
  const lone = /^(\d+)x(\d+)$/.exec(values);
  const pair =
    lone && sets.every((set) => set.values.weightKg === undefined)
      ? { first: Number(lone[1]), second: Number(lone[2]) }
      : undefined;
  return pair ? { name, sets, pair } : { name, sets };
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

/** `ambiguous` (spec 0231): several exercises of the training fit equally well. */
export type CaptureMatchKind = 'known' | 'guess' | 'ambiguous' | 'new';

export interface CaptureMatch {
  kind: CaptureMatchKind;
  choice: CaptureTarget;
  /** A guess: at most two of the catalogue; `ambiguous`: all that fit, `choice` is the first. */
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

interface MatchCandidate {
  name: string;
  aliases: string[];
  target: CaptureTarget;
}

/** An exercise of the training or one done before, with the other names of the catalogue. */
function candidateOf(
  exercise: Pick<WorkoutExercise, 'exerciseId' | 'name' | 'logType'>,
  catalog: readonly Exercise[],
): MatchCandidate {
  const known = catalog.find((entry) => entry.id === exercise.exerciseId);
  return {
    name: exercise.name,
    aliases: known ? [known.name, ...known.aliases] : [],
    target: known
      ? targetOf(known)
      : {
          exerciseId: exercise.exerciseId ?? null,
          name: exercise.name,
          logType: exerciseLogType(exercise),
        },
  };
}

/**
 * Which exercise a typed name means (spec 0135, AC-008 – AC-010; spec 0231, REQ-001). A full name
 * is meant as written. Otherwise the exercises of the training come first, then those the person
 * did lately (`recent`, newest first), then the catalogue by another name, a part or a typo; no hit
 * is „anlegen“ (0135, Entscheidung 7). Two that fit equally well in the training are `ambiguous`.
 */
export function matchCaptureExercise(
  typed: string,
  catalog: readonly Exercise[],
  training: readonly WorkoutExercise[],
  sets: readonly SetValues[] = [],
  logType?: string,
  recent: readonly ExerciseChoice[] = [],
): CaptureMatch {
  const key = normalizeText(typed);
  const isKey = (exercise: { name: string }) => normalizeText(exercise.name) === key;
  const own = training.find(isKey);
  if (own) return { kind: 'known', choice: candidateOf(own, catalog).target, options: [] };
  const named = catalog.find(isKey);
  if (named) return { kind: 'known', choice: targetOf(named), options: [] };

  // The same exercise twice in the training is one choice: its sets go to the first.
  const here = training
    .filter((exercise, index) => !training.slice(0, index).some((a) => sameExercise(a, exercise)))
    .map((exercise) => candidateOf(exercise, catalog));
  const before = recent.map((choice) => candidateOf(choice, catalog));
  const among = (from: number, to: number): CaptureMatch | undefined => {
    const fits = bestFits(typed, here, from, to);
    if (fits.length > 1) {
      const options = fits.map((fit) => fit.target);
      return { kind: 'ambiguous', choice: options[0]!, options };
    }
    const one = fits[0] ?? bestFits(typed, before, from, to)[0];
    return one ? { kind: 'guess', choice: one.target, options: [one.target] } : undefined;
  };

  const part = among(EXERCISE_FIT.word, EXERCISE_FIT.start);
  if (part) return part;
  const result = searchCatalog(typed, catalog);
  if (result.exact) return { kind: 'known', choice: targetOf(result.exact), options: [] };
  const guesses = (exercises: readonly Exercise[]): CaptureMatch | undefined =>
    exercises[0]
      ? {
          kind: 'guess',
          choice: targetOf(exercises[0]),
          options: exercises.slice(0, 2).map(targetOf),
        }
      : undefined;
  const found = result.matches.map((match) => match.item);
  return (
    guesses(bestFits(typed, found, EXERCISE_FIT.word)) ??
    among(EXERCISE_FIT.typo, EXERCISE_FIT.typo) ??
    guesses(result.similar ? [result.similar] : []) ??
    among(EXERCISE_FIT.loose, EXERCISE_FIT.loose) ??
    guesses(found) ?? { kind: 'new', choice: createTarget(typed, sets, logType), options: [] }
  );
}

/** A line whose exercise only the person knows (spec 0231, AC-004): it stays until she says so. */
export interface AmbiguousCaptureLine {
  typed: string;
  /** The names of the exercises in the training that fit. */
  names: string[];
}

/** AC-004: „„latz“ kann „Latzug breit“ oder „Latzug eng“ sein – …“ for the first such line. */
export function captureQuestion(ambiguous: readonly AmbiguousCaptureLine[]): string | undefined {
  const line = ambiguous[0];
  if (!line) return undefined;
  const names = line.names.map((name) => `„${name}“`);
  const listed = `${names.slice(0, -1).join(', ')} oder ${names[names.length - 1]}`;
  return `„${line.typed}“ kann ${listed} sein – schreib dazu, welche Übung du meinst`;
}

// --- Dauer and Notiz of a Sportart without exercises (spec 0149, REQ-007) -----------------------

const NOTE_TIME =
  /(?:^|\s)(?:(\d{1,2}):([0-5]\d)\s*h|(\d{1,4}(?:[.,]\d)?)\s*(min|minuten|h|std|stunden))(?=$|[\s,.;:!?])/i;

/**
 * AC-017: „90 min Doppel, gut gespielt“ → Dauer 90 min and the Notiz „Doppel, gut gespielt“; a time
 * outside 1 min – 24 h stays in the note. Blank is nothing.
 */
export function parseNoteText(text: string): { durationS?: number; note?: string } {
  const match = NOTE_TIME.exec(text);
  let durationS: number | undefined;
  if (match) {
    const hours = /^(h|std|stunden)$/i.test(match[4] ?? '');
    const seconds =
      match[1] !== undefined
        ? Number(match[1]) * 3600 + Number(match[2]) * 60
        : Math.round(Number(match[3]!.replace(',', '.')) * (hours ? 3600 : 60));
    durationS = usableDuration(seconds);
  }
  const rest =
    durationS !== undefined && match
      ? `${text.slice(0, match.index)} ${text.slice(match.index + match[0].length)}`
      : text;
  const note = rest
    .split('\n')
    .map((line) => line.trim().replace(/\s+/g, ' '))
    .join('\n')
    .replace(/^[\s,.;:–-]+|[\s,;:–-]+$/g, '');
  return {
    ...(durationS !== undefined ? { durationS } : {}),
    ...(note !== '' ? { note } : {}),
  };
}

// --- What was read --------------------------------------------------------------------------------

/** An exercise as read: where its sets go, the sets, and a remark of the AI (REQ-006). */
export interface CaptureReadExercise {
  /** As written in the Mitschrift or named by the AI („rudern“). */
  typed: string;
  origin: 'local' | 'ai';
  kind: CaptureMatchKind;
  choice: CaptureTarget;
  sets: CaptureSet[];
  note?: string;
}

/** Everything one „Eintragen“ read, from the app itself and from the AI. */
export interface CaptureReading {
  /** The lines that were read. */
  lines: string[];
  /** How many pictures the AI read. */
  photos: number;
  exercises: CaptureReadExercise[];
  /** Of the training as a whole. */
  durationS?: number;
  note?: string;
  /** Spec 0139: the values of a Strecke; entered over the stored ones. */
  track?: WorkoutTrack;
  /** Spec 0144: Routen, in a training of a Routen-Sportart; spec 0232: with their Notiz. */
  routes?: (RouteValues & { note?: string })[];
}

function readExercise(
  typed: string,
  origin: CaptureReadExercise['origin'],
  sets: CaptureSet[],
  catalog: readonly Exercise[],
  training: readonly WorkoutExercise[],
  recent: readonly ExerciseChoice[],
  logType?: string,
  note?: string,
): CaptureReadExercise & { options: CaptureTarget[] } {
  const values = sets.map((set) => set.values);
  const match = matchCaptureExercise(typed, catalog, training, values, logType, recent);
  return {
    typed,
    origin,
    kind: match.kind,
    choice: match.choice,
    options: match.options,
    sets,
    ...(note ? { note } : {}),
  };
}

function usableDuration(durationS: number | undefined): number | undefined {
  return durationS !== undefined &&
    durationS >= WORKOUT_DURATION_MIN_S &&
    durationS <= WORKOUT_DURATION_MAX_S
    ? durationS
    : undefined;
}

/**
 * AC-013, AC-021 (spec 0135), spec 0149 REQ-007: what the app reads itself, and the lines left for
 * the AI. A Sportart without exercises reads all text as Dauer and Notiz; a Strecken- or
 * Routen-Sportart reads its own lines first.
 */
export function readCaptureLocally(
  lines: readonly string[],
  catalog: readonly Exercise[],
  training: readonly WorkoutExercise[],
  options: {
    form: CaptureForm;
    sportKey: string;
    /** Spec 0231: what the person did lately, newest first (`recentExerciseChoices`). */
    recent?: readonly ExerciseChoice[];
  },
): {
  reading: CaptureReading;
  unread: string[];
  /** Spec 0231, AC-004: lines of `unread` that fit several exercises of the training. */
  ambiguous: AmbiguousCaptureLine[];
} {
  if (options.form === 'note') {
    const parsed = parseNoteText(lines.join('\n'));
    return {
      reading: { lines: [...lines], photos: 0, exercises: [], ...parsed },
      unread: [],
      ambiguous: [],
    };
  }
  const ambiguous: AmbiguousCaptureLine[] = [];
  const read: string[] = [];
  const unread: string[] = [];
  const exercises: CaptureReadExercise[] = [];
  const tracks: TrackLine[] = [];
  const routes: RouteValues[] = [];
  for (const line of lines) {
    // Spec 0144, AC-028: Routen only in a training of a Routen-Sportart (Entscheidung 12).
    const found = options.form === 'routes' ? parseRouteLine(line, options.sportKey) : undefined;
    if (found) {
      read.push(line);
      routes.push(...found);
      continue;
    }
    const track = options.form === 'track' ? parseTrackLine(line) : undefined;
    if (track) {
      tracks.push({ line, ...track });
      continue;
    }
    const parsed = parseCaptureLine(line);
    if (!parsed) {
      unread.push(line);
      continue;
    }
    const { options: fits, ...exercise } = readExercise(
      parsed.name,
      'local',
      parsed.sets,
      catalog,
      training,
      options.recent ?? [],
    );
    if (exercise.kind === 'ambiguous') {
      unread.push(line);
      ambiguous.push({ typed: parsed.name, names: fits.map((fit) => fit.name) });
      continue;
    }
    read.push(line);
    exercises.push({ ...exercise, sets: byLogType(parsed, exercise.choice.logType) });
  }
  const reading: CaptureReading = {
    lines: read,
    photos: 0,
    exercises,
    ...(routes.length > 0 ? { routes } : {}),
  };
  const local = localTrack(tracks, unread);
  if (local) {
    read.push(...local.lines);
    reading.track = local.track;
    const durationS = usableDuration(local.durationS);
    if (durationS !== undefined) reading.durationS = durationS;
  }
  return { reading, unread, ambiguous };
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
    track: {
      ...(distanceM <= TRACK_DISTANCE_MAX_M ? { distanceM } : {}),
      ...(areKilometres(splits) ? { splits } : { laps: lapsText(splits.map(lapOfSplit)) }),
    },
    durationS,
    lines,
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
  // Spec 0161, AC-029, AC-030.
  put('watts', inRange(run.avgPowerW, 0, WATTS_MAX));
  put(
    'strideCm',
    inRange(
      run.strideLengthM === undefined ? undefined : run.strideLengthM * 100,
      STRIDE_MIN_CM,
      STRIDE_MAX_CM,
    ),
  );
  const splits = splitsOfRun(run);
  const laps = lapsOfRun(run);
  if (laps.length > 0) {
    // Spec 0232, REQ-005: its Strecke is the sum, when all laps have one and none was named.
    track.laps = lapsText(laps);
    track.distanceM ??= inRange(lapTotals(laps).distance.whole, 1, TRACK_DISTANCE_MAX_M);
    if (track.distanceM === undefined) delete track.distanceM;
  } else if (splits.length > 0) track.splits = splits;
  return normalizeTrack(track);
}

/** The usable Teilstrecken of the AI (spec 0139, AC-030). */
function splitsOfRun(run: WorkoutCaptureRun): TrackSplit[] {
  return (run.splits ?? [])
    .flatMap((split) => {
      const distanceM = inRange(split.distanceM, 1, SPLIT_DISTANCE_MAX_M);
      const durationS = inRange(split.durationS, 1, SPLIT_DURATION_MAX_S);
      return distanceM === undefined || durationS === undefined ? [] : [{ distanceM, durationS }];
    })
    .slice(0, TRACK_SPLITS_MAX);
}

/** Spec 0232, AC-014: whole kilometres, the last one may be a rest. */
const areKilometres = (splits: readonly TrackSplit[]) =>
  splits.every((split, index) =>
    index === splits.length - 1 ? split.distanceM <= 1000 : split.distanceM === 1000,
  );

const lapOfSplit = (split: TrackSplit): Lap => ({ kind: 'lap', ...split });

/**
 * Spec 0232, REQ-005 (Entscheidungen 4, 6): the AI's Abschnitte written out, a Pause between two of
 * them; Teilstrecken that are no kilometres are Abschnitte too.
 */
function lapsOfRun(run: WorkoutCaptureRun): Lap[] {
  const lap = (kind: Lap['kind'], distance?: number, duration?: number): Lap[] => {
    const distanceM = inRange(distance, 1, SPLIT_DISTANCE_MAX_M);
    const durationS = inRange(duration, 1, SPLIT_DURATION_MAX_S);
    if (distanceM === undefined && durationS === undefined) return [];
    return [
      {
        kind,
        ...(distanceM === undefined ? {} : { distanceM }),
        ...(durationS === undefined ? {} : { durationS }),
      },
    ];
  };
  const laps = (run.laps ?? [])
    .flatMap((entry) =>
      Array.from({ length: entry.times }, () => [
        ...lap(entry.kind, entry.distanceM, entry.durationS),
        ...lap('rest', entry.restDistanceM, entry.restDurationS),
      ]).flat(),
    )
    .slice(0, LAPS_MAX);
  if (laps.at(-1)?.kind === 'rest') laps.pop();
  if (laps.length > 0) return laps;
  const splits = splitsOfRun(run);
  return areKilometres(splits) ? [] : splits.map(lapOfSplit);
}

type AiRoute = NonNullable<WorkoutCaptureReply['routes']>[number];

/** One line of at most `max` characters, or undefined when nothing is left. */
function oneLine(text: string, max: number): string | undefined {
  const line = [...text.replace(new RegExp(NOT_IN_LINE, 'g'), ' ').replace(/\s+/g, ' ').trim()]
    .slice(0, max)
    .join('')
    .trim();
  return line === '' ? undefined : line;
}

/** Spec 0232, AC-005, AC-008: a route of the AI; a grade this app does not know goes to its Notiz. */
function aiRoute(route: AiRoute, sportKey: string): RouteValues & { note?: string } {
  const typed = route.grade?.trim() ?? '';
  const grade = normalizeGrade(typed, sportKey);
  const name = oneLine(route.name ?? '', ROUTE_NAME_MAX);
  const remarks = [grade === undefined ? typed : '', route.note ?? ''].filter(Boolean);
  // It stands in the route's line („Schwarz · an der Höhle“), not as a sentence.
  const note = oneLine(remarks.join(' · ').replace(/\.\s*$/, ''), ROUTE_NOTE_MAX);
  return {
    ...(grade === undefined ? {} : { grade }),
    ...(route.color === undefined ? {} : { color: route.color }),
    ...(name === undefined ? {} : { name }),
    ...(note === undefined ? {} : { note }),
    ...(route.result === undefined ? {} : { result: route.result }),
    attempts: route.result === 'flash' ? 1 : (route.attempts ?? 0),
  };
}

const SET_VALUE_KEYS = ['reps', 'weightKg', 'durationS', 'distanceM'] as const;

type AiSet = WorkoutCaptureReply['exercises'][number]['sets'][number];

/** A set of the AI with its values, the fields it read unsure and its remark (REQ-005, REQ-006). */
function aiSet(set: AiSet): CaptureSet {
  const values: SetValues = {};
  for (const key of SET_VALUE_KEYS) if (set[key] !== undefined) values[key] = set[key];
  const unsure = SET_UNSURE_FIELDS.filter(
    (field) => set.unsure?.includes(field) === true && values[field] !== undefined,
  );
  const note = set.note?.trim();
  return {
    values,
    ...(unsure.length > 0 ? { unsure } : {}),
    ...(note ? { note } : {}),
  };
}

const hasValue = (set: CaptureSet) => SET_VALUE_KEYS.some((key) => set.values[key] !== undefined);

/** The set with every value marked to be checked (spec 0149, REQ-005). */
function allUnsure(set: CaptureSet): CaptureSet {
  return { ...set, unsure: SET_UNSURE_FIELDS.filter((field) => set.values[field] !== undefined) };
}

/** Both as two lines; the added text stays out when the two would pass `max` or are no valid text. */
function joinNote(
  before: string | null | undefined,
  added: string | undefined,
  max: number,
): string | undefined {
  const text = added?.trim();
  if (!text) return before ?? undefined;
  const joined = before ? `${before}\n${text}` : text;
  return textValid(joined, max) ? joined : (before ?? undefined);
}

/**
 * Spec 0154, AC-022 (Entscheidung 4): what goes to the AI of one person's lines. A line the app
 * cannot read goes with the whole text, so a remark („letzter Satz war schwer“) finds its exercise
 * and Routen and Abschnitte keep their order (spec 0232, Entscheidung 11); the AI's reading then
 * takes the place of the app's (`base` is empty), which stays the `fallback` offline or when the AI
 * fails. Spec 0231, AC-007: a line the app read goes with the full name of the exercise it found
 * („latz“ → „Latzug breit“), so the AI does not choose another one.
 */
export function captureAiPart(
  lines: readonly string[],
  local: { reading: CaptureReading; unread: readonly string[] },
  form: CaptureForm,
): { lines: string[]; base: CaptureReading; fallback: CaptureReading } {
  const whole = form !== 'note' && local.unread.length > 0 && local.reading.lines.length > 0;
  // In a Sportart with exercises every line read is one exercise, in the same order.
  const named = (line: string) => {
    if (form !== 'exercises') return line;
    const exercise = local.reading.exercises[local.reading.lines.indexOf(line)];
    return exercise && exercise.kind !== 'new' && line.startsWith(exercise.typed)
      ? `${exercise.choice.name}${line.slice(exercise.typed.length)}`
      : line;
  };
  return whole
    ? {
        lines: lines.map(named),
        base: { lines: [], photos: 0, exercises: [] },
        fallback: local.reading,
      }
    : { lines: [...local.unread], base: local.reading, fallback: local.reading };
}

/** AC-020, AC-028 (spec 0135), spec 0149 REQ-006: the AI's answer joins what the app read. */
export function mergeAiReading(
  reading: CaptureReading,
  reply: WorkoutCaptureReply,
  context: {
    /** The lines the AI was given. */
    lines: readonly string[];
    photos: number;
    catalog: readonly Exercise[];
    training: readonly WorkoutExercise[];
    form: CaptureForm;
    recent?: readonly ExerciseChoice[];
    /** How the Sportart writes grades (spec 0232). */
    sportKey?: string;
  },
): CaptureReading {
  const exercises = reply.exercises
    .map((exercise): CaptureReadExercise => {
      const { options: _fits, ...read } = readExercise(
        exercise.name,
        'ai',
        exercise.sets.map(aiSet).filter(hasValue),
        context.catalog,
        context.training,
        context.recent ?? [],
        exercise.logType,
        exercise.note?.trim(),
      );
      // Spec 0231, AC-008: from a picture nobody can be asked: the values are to be checked.
      return read.kind === 'ambiguous' ? { ...read, sets: read.sets.map(allUnsure) } : read;
    })
    .filter((exercise) => exercise.sets.length > 0);
  const merged: CaptureReading = {
    ...reading,
    lines: [...reading.lines, ...context.lines],
    photos: reading.photos + context.photos,
    exercises: [...reading.exercises, ...exercises],
  };
  let note = reply.note?.trim() || undefined;
  if (context.form === 'track') {
    // Spec 0139: a Strecken-Sportart takes a run as its Strecke, not as a note.
    const own = reply.run ? trackOfRun(reply.run) : null;
    const track = own || reading.track ? normalizeTrack({ ...reading.track, ...own }) : null;
    if (track) merged.track = track;
  } else if (reply.run) {
    note = [runNote(reply.run), note].filter(Boolean).join(' · ');
  }
  if (context.form === 'routes' && reply.routes?.length) {
    // Spec 0232, REQ-003: only in a training with Routen (AC-009).
    const routes = reply.routes.map((route) => aiRoute(route, context.sportKey ?? ''));
    merged.routes = [...(reading.routes ?? []), ...routes];
  }
  const laps = context.form === 'track' && reply.run ? lapsOfRun(reply.run) : [];
  const durationS =
    usableDuration(reply.run?.durationS) ??
    usableDuration(reply.durationS) ??
    usableDuration(lapTotals(laps).duration.whole);
  if (durationS !== undefined) merged.durationS = durationS;
  const joined = [reading.note, note].filter(Boolean).join('\n');
  if (joined) merged.note = joined;
  return merged;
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

// --- Unsure values (spec 0149, REQ-005) ----------------------------------------------------------

/** Above it a weight is surely a typo in a household's training. */
const WEIGHT_SURE_MAX_KG = 300;
const REPS_SURE_MAX = 100;
/** A weight this many times the largest other one of the same entry, and this much more. */
const WEIGHT_JUMP_FACTOR = 4;
const WEIGHT_JUMP_MIN_KG = 40;

/**
 * AC-014: the sets of one entry with absurd values marked: a weight over 300 kg, over 100
 * repetitions, or a weight over four times and at least 40 kg above the largest other one.
 */
function withPlausibility(sets: readonly CaptureSet[]): CaptureSet[] {
  return sets.map((set, index) => {
    const marks = new Set<SetUnsureField>(set.unsure ?? []);
    const { weightKg, reps } = set.values;
    if (weightKg !== undefined) {
      const others = sets
        .filter((_, at) => at !== index)
        .map((other) => other.values.weightKg)
        .filter((value) => value !== undefined);
      const largest = others.length > 0 ? Math.max(...others) : undefined;
      const jump =
        largest !== undefined &&
        weightKg > WEIGHT_JUMP_FACTOR * largest &&
        weightKg - largest >= WEIGHT_JUMP_MIN_KG;
      if (weightKg > WEIGHT_SURE_MAX_KG || jump) marks.add('weightKg');
    }
    if (reps !== undefined && reps > REPS_SURE_MAX) marks.add('reps');
    const unsure = SET_UNSURE_FIELDS.filter((field) => marks.has(field));
    return unsure.length > 0 ? { ...set, unsure } : set;
  });
}

// --- Entering it (spec 0149, REQ-002, REQ-003) ---------------------------------------------------

/** What one „Eintragen“ wrote: for the toast and for the rows that light up. */
export interface CaptureEntered {
  /** Sets filled or added. */
  sets: number;
  setIds: string[];
  /** Sets with a value to check. */
  unsure: number;
  routes: number;
  track: boolean;
  duration: boolean;
  /** A Notiz of the training, an exercise or a set. */
  note: boolean;
}

/** A set as written: the values read, ticked or not, their marks and the remark. */
function writtenSet(base: WorkoutSet, read: CaptureSet, doneAt: string | undefined): WorkoutSet {
  const kept: WorkoutSet = { ...base };
  for (const key of [...SET_VALUE_KEYS, 'attempts', 'unsure', 'doneAt', 'note'] as const) {
    delete kept[key];
  }
  const note = joinNote(base.note, read.note, WORKOUT_ITEM_NOTE_MAX);
  const written: WorkoutSet = {
    ...kept,
    ...read.values,
    ...(read.unsure && read.unsure.length > 0 ? { unsure: read.unsure.join(' ') } : {}),
    ...(note !== undefined ? { note } : {}),
  };
  // Spec 0154, REQ-017 (AC-032): what the open set had stays its plan.
  return doneAt ? markSetDone(base, written, doneAt) : written;
}

/** AC-009: a weight at an exercise of repetitions only shows the column kg. */
function withAddedWeight(exercise: WorkoutExercise): WorkoutExercise {
  const weighted =
    exerciseLogType(exercise) === 'reps' &&
    !exercise.addedWeight &&
    exercise.sets.some((set) => set.weightKg !== undefined);
  return weighted ? { ...exercise, addedWeight: true } : exercise;
}

/**
 * AC-003, AC-007 – AC-009: the sets go to the exercise of the same reference or name, first into its
 * open sets in order (values replaced, ticked), the rest as new sets behind; a new exercise at the
 * end (at most 50 each). In a training after today (a plan) nothing is ticked or overwritten
 * (spec 0148, REQ-013). Then Routen, Strecke, Dauer and Notiz; the Mitschrift becomes `rest`.
 * Pictures are added on the server after their upload (add_workout_capture_photos).
 */
export function applyCaptureReading(
  workout: Workout,
  reading: CaptureReading,
  options: {
    newId: () => string;
    now: string;
    today: ISODate;
    /** The Mitschrift afterwards; undefined keeps it (spec 0151: another person's training). */
    rest?: string | null;
  },
): { workout: Workout; entered: CaptureEntered } {
  const exercises = [...workout.exercises];
  const ticks = ticksOnEntry(workout, options.today);
  const doneAt = ticks ? options.now : undefined;
  const entered: CaptureEntered = {
    sets: 0,
    setIds: [],
    unsure: 0,
    routes: 0,
    track: false,
    duration: false,
    note: false,
  };
  const wrote = (set: WorkoutSet) => {
    entered.sets += 1;
    entered.setIds.push(set.id);
    if (set.unsure) entered.unsure += 1;
    return set;
  };
  for (const item of reading.exercises) {
    const queue = withPlausibility(item.sets);
    if (queue.length === 0) continue;
    if (queue.some((set) => set.note)) entered.note = true;
    const target: WorkoutExercise = {
      id: '',
      exerciseId: item.choice.exerciseId,
      name: item.choice.name,
      sets: [],
    };
    const at = exercises.findIndex((exercise) => sameExercise(exercise, target));
    const existing = exercises[at];
    if (!existing && exercises.length >= WORKOUT_EXERCISES_MAX) continue;
    const base: WorkoutExercise = existing ?? {
      id: options.newId(),
      exerciseId: item.choice.exerciseId,
      name: item.choice.name,
      logType: item.choice.logType,
      sets: [],
    };
    const sets = [...base.sets];
    if (ticks) {
      for (let index = 0; index < sets.length && queue.length > 0; index += 1) {
        const open = sets[index]!;
        if (open.doneAt === undefined)
          sets[index] = wrote(writtenSet(open, queue.shift()!, doneAt));
      }
    }
    for (const read of queue) {
      if (sets.length >= WORKOUT_SETS_MAX) break;
      sets.push(wrote(writtenSet({ id: options.newId() }, read, doneAt)));
    }
    const note = joinNote(base.note, item.note, WORKOUT_ITEM_NOTE_MAX);
    if (note !== base.note) entered.note = true;
    const next = withAddedWeight({ ...base, sets, ...(note !== undefined ? { note } : {}) });
    if (existing) exercises[at] = next;
    else exercises.push(next);
  }
  const next: Workout = {
    ...workout,
    exercises,
    capture:
      options.rest === undefined ? workout.capture : options.rest?.trim() ? options.rest : null,
  };
  // Spec 0144, AC-029: Routen at the end, at most 100; never into a list this version cannot read
  // (absent), which the server keeps.
  const routes = reading.routes ?? [];
  if (routes.length > 0 && workout.routes) {
    const all = [
      ...workout.routes,
      ...routes.map((route) => ({ id: options.newId(), ...route }) as WorkoutRoute),
    ].slice(0, ROUTES_MAX);
    entered.routes = all.length - workout.routes.length;
    next.routes = all;
  }
  const note = joinNote(workout.note, reading.note, WORKOUT_NOTE_MAX);
  if (note !== undefined && note !== workout.note) {
    next.note = note;
    entered.note = true;
  }
  if (reading.track) {
    // Spec 0139, Entscheidung 12: the values read over the stored ones; the others (Belastung) stay.
    const track: WorkoutTrack = { ...workout.track, ...reading.track };
    // Spec 0232: Kilometerzeiten or Abschnitte, whichever was read last; two Abschnitte make it an
    // interval run unless a Belastung was chosen (Entscheidung 7).
    if (reading.track.laps !== undefined) {
      delete track.splits;
      if ((reading.track.laps.match(/l/g)?.length ?? 0) >= 2) track.intensity ??= 'intervals';
    } else if (reading.track.splits !== undefined) delete track.laps;
    next.track = normalizeTrack(track);
    entered.track = true;
  }
  if (reading.durationS !== undefined) {
    next.durationS = reading.durationS;
    entered.duration = true;
  }
  return { workout: next, entered };
}

/** AC-003: „7 Sätze eingetragen · 1 Wert prüfen“; undefined when nothing was entered. */
export function captureEnteredText(entered: CaptureEntered): string | undefined {
  const parts = [
    entered.sets > 0 ? count(entered.sets, 'Satz', 'Sätze') : '',
    entered.routes > 0 ? count(entered.routes, 'Route', 'Routen') : '',
    entered.track ? 'Strecke' : '',
    entered.duration ? 'Dauer' : '',
    entered.note ? 'Notiz' : '',
  ].filter(Boolean);
  if (parts.length === 0) return undefined;
  const check = entered.unsure > 0 ? ` · ${count(entered.unsure, 'Wert', 'Werte')} prüfen` : '';
  return `${joinAnd(parts)} eingetragen${check}`;
}

/** „Strecke, Dauer und Notiz“. */
function joinAnd(items: readonly string[]): string {
  return items.length <= 1
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} und ${items[items.length - 1]}`;
}

/**
 * AC-004, Entscheidung 5: „Rückgängig“: what entering changes (exercises, Routen, Strecke, Dauer,
 * Notiz and the text of the Mitschrift) as it was before; other changes since then (a new name)
 * stay.
 */
export function undoCapture(current: Workout, before: Workout): Workout {
  const next: Workout = {
    ...current,
    exercises: before.exercises,
    durationS: before.durationS,
    note: before.note,
    capture: before.capture,
  };
  if (before.routes === undefined) delete next.routes;
  else next.routes = before.routes;
  if (before.track === undefined) delete next.track;
  else next.track = before.track;
  return next;
}
