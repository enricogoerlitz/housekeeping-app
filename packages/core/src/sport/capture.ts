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
import type { WorkoutCaptureReply, WorkoutCaptureRun } from '../workout-capture-contract';
import {
  WORKOUT_CAPTURE_MAX,
  WORKOUT_CAPTURE_PHOTOS_MAX,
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
import { exerciseLogType, sameExercise, type SetValues } from './training';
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
}

export interface CaptureProposal {
  /** The lines this proposal read; they get „✓“ when it is entered. */
  lines: string[];
  /** How many pictures it read. */
  photos: number;
  exercises: ProposalExercise[];
  training?: ProposalTraining;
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
): { proposal: CaptureProposal; unread: string[] } {
  const read: string[] = [];
  const unread: string[] = [];
  const exercises: ProposalExercise[] = [];
  for (const line of lines) {
    const parsed = parseCaptureLine(line);
    if (!parsed) {
      unread.push(line);
      continue;
    }
    read.push(line);
    exercises.push(proposalExercise(parsed.name, 'local', parsed.sets, catalog, training, newId));
  }
  return { proposal: { lines: read, photos: 0, exercises }, unread };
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
  const note = [reply.run ? runNote(reply.run) : '', reply.note?.trim() ?? '']
    .filter(Boolean)
    .join(' · ');
  const durationS = reply.run?.durationS;
  const allowed = context.status === 'done';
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
  const extras = [
    proposal.training?.durationChosen ? 'Dauer' : '',
    proposal.training?.noteChosen ? 'Notiz' : '',
  ].filter(Boolean);
  if (extras.length > 0) parts.push(extras.join(' und '));
  const source = sourceText(proposal.lines.length, proposal.photos, ', ') || 'Mitschrift';
  return `${source} → ${parts.join(', ') || 'nichts gewählt'}. Antippen zum Ändern.`;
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

/** REQ-007: the rows „Dauer“ and „Notiz“. */
export function toggleProposalTraining(
  proposal: CaptureProposal,
  row: 'duration' | 'note',
): CaptureProposal {
  const training = proposal.training;
  if (!training) return proposal;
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
 * AC-012, AC-017, AC-019, AC-028: the chosen sets ticked off at `now`, at the exercise of the same
 * reference or name or as a new one at the end (at most 50 each); the read lines marked; duration
 * and note when chosen. Pictures are added after their upload (addCapturePhotos).
 */
export function applyCaptureProposal(
  workout: Workout,
  proposal: CaptureProposal,
  options: { newId: () => string; now: string },
): Workout {
  const exercises = [...workout.exercises];
  for (const item of proposal.exercises) {
    const sets: WorkoutSet[] = chosenSets(item).map((set) => ({
      id: options.newId(),
      ...set.values,
      doneAt: options.now,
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
  const training = proposal.training;
  if (training?.noteChosen && training.note) {
    const note = workout.note ? `${workout.note}\n${training.note}` : training.note;
    if ([...note].length <= WORKOUT_NOTE_MAX) next.note = note;
  }
  if (
    training?.durationChosen &&
    training.durationAllowed &&
    training.durationS !== undefined &&
    workout.status === 'done'
  ) {
    next.durationS = training.durationS;
  }
  return next;
}

/** AC-025: the stored pictures, each once, at most 10. */
export function addCapturePhotos(workout: Workout, paths: readonly string[]): Workout {
  const photos = [...(workout.capturePhotos ?? [])];
  for (const path of paths) {
    if (!photos.includes(path) && photos.length < WORKOUT_CAPTURE_PHOTOS_MAX) photos.push(path);
  }
  return { ...workout, capturePhotos: photos };
}
