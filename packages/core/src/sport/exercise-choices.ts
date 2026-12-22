import {
  BODY_PARTS,
  bodyPartLabel,
  exerciseLogTypeLabel,
  isExerciseLogType,
  searchCatalog,
  type BodyPart,
  type Exercise,
} from '../sport-catalog';
import { normalizeText } from '../text';
import { WORKOUT_EXERCISE_NAME_MAX, type WorkoutExercise } from '../workouts';
import { sameExercise, type ExerciseChoice } from './training';

// „Übung hinzufügen“ (spec 0148, REQ-009): every exercise at once, „Zuletzt“ first, then A–Z, with
// Körperteil chips as filter; the search filters; several are ticked and go in together.

export interface ExercisePickerRow {
  /** Same exercise, same key in every section: one tick shows in „Zuletzt“ and in A–Z. */
  key: string;
  choice: ExerciseChoice;
  detail: string;
  /** Spec 0154, AC-016 (R-18): the training has it already („im Training“). */
  taken?: true;
}

export interface ExercisePickerSection {
  key: 'chosen' | 'recent' | 'all' | 'hits';
  label: string;
  rows: ExercisePickerRow[];
}

export interface ExercisePickerSources {
  exercises: readonly Exercise[];
  /** `recentExerciseChoices`: my exercises of the last trainings, also ones outside the catalogue. */
  recent: readonly ExerciseChoice[];
  /** Created in the sheet while offline, so only for the training (AC-026), oldest first. */
  added?: readonly ExerciseChoice[];
}

export interface ExercisePickerInput extends ExercisePickerSources {
  query: string;
  /** The chip; absent = „Alle“. */
  bodyPart?: BodyPart;
  /** Spec 0154, AC-016: the exercises the training has already. */
  taken?: readonly WorkoutExercise[];
  /** Spec 0154, AC-017: the ticked keys, which stay in sight while searching. */
  selected?: readonly string[];
}

export interface ExercisePickerView {
  sections: ExercisePickerSection[];
  /** The Körperteile the catalogue uses, in their order: the chips. */
  bodyParts: BodyPart[];
  /** The name for „„xyz“ anlegen“, when the search has no exact hit. */
  create?: string;
  /** „Meinst du …?“ before creating a look-alike. */
  similar?: ExercisePickerRow;
}

/** The catalogue entry's id; an exercise outside the catalogue by its name (ignoring case). */
export function exerciseChoiceKey(choice: ExerciseChoice): string {
  return choice.exerciseId ?? `name:${normalizeText(choice.name).trim()}`;
}

const catalogChoice = (exercise: Exercise): ExerciseChoice => ({
  exerciseId: exercise.id,
  name: exercise.name,
  logType: exercise.logType,
});

const logTypeDetail = (logType: string) =>
  isExerciseLogType(logType) ? exerciseLogTypeLabel(logType) : '';

const catalogRow = (exercise: Exercise, detail?: string): ExercisePickerRow => ({
  key: exercise.id,
  choice: catalogChoice(exercise),
  detail:
    detail ?? (exercise.bodyParts.map(bodyPartLabel).join(', ') || logTypeDetail(exercise.logType)),
});

const byName = (a: Exercise, b: Exercise) =>
  a.name.localeCompare(b.name, 'de', { sensitivity: 'base' });

/** AC-024 to AC-026: the sections of the sheet, the chips and what the search offers to create. */
export function exercisePickerView(input: ExercisePickerInput): ExercisePickerView {
  const view = pickerSections(input);
  const taken = input.taken ?? [];
  const mark = (row: ExercisePickerRow): ExercisePickerRow =>
    taken.some((exercise) =>
      sameExercise(exercise, {
        id: '',
        exerciseId: row.choice.exerciseId ?? null,
        name: row.choice.name,
        sets: [],
      }),
    )
      ? { ...row, taken: true }
      : row;
  const sections = view.sections.map((section) => ({ ...section, rows: section.rows.map(mark) }));
  // Spec 0154, AC-017 (R-18): searching, the ticked ones outside the hits stay in sight; spec 0200,
  // REQ-004 (SH11-01): below the hits, so a hit is never pushed under the keyboard.
  if (input.query.trim() !== '' && (input.selected ?? []).length > 0) {
    const shown = new Set(sections.flatMap((section) => section.rows.map((row) => row.key)));
    const rows = pickerRows(input).filter(
      (row) => input.selected!.includes(row.key) && !shown.has(row.key),
    );
    const ordered = input.selected!.flatMap((key) => rows.filter((row) => row.key === key));
    if (ordered.length > 0) {
      sections.push({ key: 'chosen', label: 'Ausgewählt', rows: ordered.map(mark) });
    }
  }
  return { ...view, sections };
}

/**
 * Every row the sheet knows without a search, once each: „Zuletzt“, the catalogue, the ones
 * created (an exercise of „Zuletzt“ stands in the catalogue too).
 */
function pickerRows(input: ExercisePickerInput): ExercisePickerRow[] {
  const rows = pickerSections({ ...input, query: '', bodyPart: undefined }).sections.flatMap(
    (section) => section.rows,
  );
  return rows.filter((row, at) => rows.findIndex((other) => other.key === row.key) === at);
}

function pickerSections(input: ExercisePickerInput): ExercisePickerView {
  const byId = new Map(input.exercises.map((exercise) => [exercise.id, exercise]));
  const inPart = (exercise: Exercise) =>
    input.bodyPart === undefined || exercise.bodyParts.includes(input.bodyPart);
  const used = new Set(input.exercises.flatMap((exercise) => exercise.bodyParts));
  const bodyParts = BODY_PARTS.map((part) => part.key).filter((key) => used.has(key));

  // The chip filters what has a catalogue entry; one outside the catalogue has no Körperteil.
  const row = (choice: ExerciseChoice): ExercisePickerRow | undefined => {
    const known = choice.exerciseId ? byId.get(choice.exerciseId) : undefined;
    if (known) return inPart(known) ? catalogRow(known) : undefined;
    return { key: exerciseChoiceKey(choice), choice, detail: logTypeDetail(choice.logType) };
  };

  const added = input.added ?? [];
  const name = input.query.trim().slice(0, WORKOUT_EXERCISE_NAME_MAX);
  if (name !== '') {
    const addedByKey = new Map(added.map((choice) => [exerciseChoiceKey(choice), choice]));
    const entries = [
      ...input.exercises,
      ...[...addedByKey].map(([key, choice]) => ({ id: key, name: choice.name, aliases: [] })),
    ];
    const result = searchCatalog(name, entries);
    const rows = result.matches.flatMap(({ item, matchedSynonym }) => {
      const known = byId.get(item.id);
      if (known) {
        if (!inPart(known)) return [];
        return [catalogRow(known, matchedSynonym ? `auch: ${matchedSynonym}` : undefined)];
      }
      const choice = addedByKey.get(item.id);
      return choice ? [{ key: item.id, choice, detail: logTypeDetail(choice.logType) }] : [];
    });
    const similar = result.similar ? byId.get(result.similar.id) : undefined;
    return {
      sections: rows.length > 0 ? [{ key: 'hits', label: 'Treffer', rows }] : [],
      bodyParts,
      create: result.canCreate ? name : undefined,
      similar: similar ? catalogRow(similar) : undefined,
    };
  }

  const recent: ExercisePickerRow[] = [];
  for (const choice of [...added].reverse().concat(input.recent)) {
    const next = row(choice);
    if (next && !recent.some((other) => other.key === next.key)) recent.push(next);
  }
  const all = input.exercises
    .filter(inPart)
    .sort(byName)
    .map((exercise) => catalogRow(exercise));
  const sections: ExercisePickerSection[] = [];
  if (recent.length > 0) sections.push({ key: 'recent', label: 'Zuletzt', rows: recent });
  if (all.length > 0) sections.push({ key: 'all', label: 'A–Z', rows: all });
  return { sections, bodyParts };
}

/** AC-025: the ticked exercises in the order they were ticked; unknown keys are left out. */
export function exercisePickerChoices(
  keys: readonly string[],
  sources: ExercisePickerSources,
): ExerciseChoice[] {
  const byKey = new Map<string, ExerciseChoice>();
  for (const choice of [...sources.recent, ...(sources.added ?? [])]) {
    byKey.set(exerciseChoiceKey(choice), choice);
  }
  // The catalogue's current name wins over the one stored in an old training.
  for (const exercise of sources.exercises) byKey.set(exercise.id, catalogChoice(exercise));
  return keys.flatMap((key) => {
    const choice = byKey.get(key);
    return choice ? [choice] : [];
  });
}

/** AC-025: „2 hinzufügen“; without a selection „Hinzufügen“ (the button is then off). */
export function exercisePickerAddLabel(count: number): string {
  return count === 0 ? 'Hinzufügen' : `${count} hinzufügen`;
}
