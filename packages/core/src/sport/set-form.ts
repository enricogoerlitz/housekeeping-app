// „Satz bearbeiten“ (spec 0132, REQ-004, REQ-005): which fields an Erfassungsart has, the texts of
// a set in them, and reading them back with a reason for each refused value.
import type { WorkoutExercise, WorkoutSet } from '../workouts';
import { exerciseLogType, type SetValues } from './training';
import {
  formatKg,
  formatDuration,
  parseCount,
  parseDuration,
  parseMeters,
  parseWeight,
  weightError,
} from './units';

export type SetField = keyof SetValues;

export interface SetFormField {
  key: SetField;
  label: string;
  required: boolean;
  /** The keyboard the field wants. */
  keyboard: 'number' | 'decimal' | 'time';
  placeholder: string;
}

const REPS: SetFormField = {
  key: 'reps',
  label: 'Wdh.',
  required: true,
  keyboard: 'number',
  placeholder: '8',
};
const WEIGHT: SetFormField = {
  key: 'weightKg',
  label: 'kg',
  required: true,
  keyboard: 'decimal',
  placeholder: '77,5',
};
const TIME: SetFormField = {
  key: 'durationS',
  label: 'Zeit',
  required: true,
  keyboard: 'time',
  placeholder: '1:30',
};

const EXTRA_WEIGHT: SetFormField = { ...WEIGHT, label: 'kg (optional)', required: false };

const FIELDS = {
  weight_reps: [REPS, WEIGHT],
  // Spec 0144, Entscheidung 10: Matte and body weight without a weight field; „Zusatzgewicht“ adds it.
  reps: [REPS],
  time: [TIME],
  distance_time: [
    { key: 'distanceM', label: 'Meter', required: true, keyboard: 'number', placeholder: '2000' },
    { ...TIME, label: 'Zeit (optional)', required: false, placeholder: '8:10' },
  ],
  attempts: [
    { key: 'attempts', label: 'Versuche', required: true, keyboard: 'number', placeholder: '3' },
  ],
} satisfies Record<string, SetFormField[]>;

export interface SetFormOptions {
  /** „Zusatzgewicht“ was tapped (spec 0144, REQ-010); only „Wiederholungen“ has it. */
  extraWeight?: boolean;
}

/** Spec 0144, AC-030: „Satz bearbeiten“ offers „Zusatzgewicht“ for this Erfassungsart. */
export function offersExtraWeight(logType: string): boolean {
  return exerciseLogType({ logType }) === 'reps';
}

/** Spec 0144, AC-032: a set with a weight shows its weight field from the start. */
export function hasExtraWeight(values: SetValues | undefined): boolean {
  return values?.weightKg !== undefined;
}

/** The fields of „Satz bearbeiten“ for an Erfassungsart (REQ-004; spec 0144, REQ-010). */
export function setFormFields(logType: string, options: SetFormOptions = {}): SetFormField[] {
  const fields = FIELDS[exerciseLogType({ logType })];
  return options.extraWeight && offersExtraWeight(logType) ? [...fields, EXTRA_WEIGHT] : fields;
}

export type SetFormTexts = Partial<Record<SetField, string>>;

/**
 * Spec 0148, REQ-005: the columns of the set table: by Erfassungsart; „Wdh.“ shows kg with
 * „Zusatzgewicht“ or once a set has a weight (AC-021).
 */
export function tableFields(
  exercise: Pick<WorkoutExercise, 'logType' | 'addedWeight' | 'sets'>,
): SetFormField[] {
  const logType = exercise.logType ?? 'weight_reps';
  const extraWeight =
    exercise.addedWeight === true || exercise.sets.some((set) => set.weightKg !== undefined);
  return setFormFields(logType, { extraWeight }).map((field) =>
    field.key === 'weightKg' ? { ...WEIGHT, required: false } : field,
  );
}

/** Spec 0148: what a table field shows for a value. */
export function setFieldText(key: SetField, value: number | undefined): string {
  return text(key, value);
}

/**
 * Spec 0157, REQ-003: what a field of the set table shows: the set's own value or nothing, never a
 * grey hint („weil in den Inputfeldern grau Zahlen stehen, dachte ich die wären schon drin“). An
 * open set in a training up to today stays empty, its plan stands in the column beside it; except
 * a set „Zeit“, whose time is the Vorgabe for ▶ (spec 0154, Entscheidung 12), and „Plan ändern“.
 */
export function setFieldShown(
  set: WorkoutSet,
  key: SetField,
  view: { ticks: boolean; timed: boolean; planning: boolean },
): string {
  const shows = set.doneAt !== undefined || !view.ticks || view.timed || view.planning;
  return shows ? text(key, set[key]) : '';
}

/**
 * Spec 0148, AC-013: a typed table field: the value, `null` for empty, undefined when refused
 * (then the field shows the old value again).
 */
export function parseSetField(key: SetField, typed: string): number | null | undefined {
  const trimmed = typed.trim();
  if (trimmed === '') return null;
  return parse(key, trimmed);
}

function text(key: SetField, value: number | undefined): string {
  if (value === undefined) return '';
  if (key === 'weightKg') return formatKg(value);
  if (key === 'durationS') return formatDuration(value);
  return String(value);
}

/** What the fields show for a set, or empty ones for a new set. */
export function setFormTexts(values: SetValues | undefined, logType: string): SetFormTexts {
  const texts: SetFormTexts = {};
  for (const field of setFormFields(logType, { extraWeight: hasExtraWeight(values) }))
    texts[field.key] = text(field.key, values?.[field.key]);
  return texts;
}

const REASONS: Record<Exclude<SetField, 'weightKg'>, string> = {
  reps: 'Eine ganze Zahl von 0 bis 999',
  attempts: 'Eine ganze Zahl von 0 bis 999',
  distanceM: 'Ganze Meter bis 100 000',
  // Spec 0200, REQ-016 (SA11-14): the comma of the number pad.
  durationS: 'Zeit wie 1,30 oder 1,28,30, bis 24 h',
};

function parse(key: SetField, value: string): number | undefined {
  switch (key) {
    case 'weightKg':
      return parseWeight(value);
    case 'durationS':
      return parseDuration(value);
    case 'distanceM':
      return parseMeters(value);
    default:
      return parseCount(value);
  }
}

export interface SetFormResult {
  /** The values to save; undefined while something is refused or missing. */
  values: SetValues | undefined;
  /** The reason per refused field (AC-020). */
  errors: Partial<Record<SetField, string>>;
  /** The first empty required field, as the hint of „Speichern“. */
  missing?: string;
}

/** Reads the fields back into the values of a set (AC-017, AC-019, AC-020). */
export function readSetForm(
  texts: SetFormTexts,
  logType: string,
  options: SetFormOptions = {},
): SetFormResult {
  const values: SetValues = {};
  const errors: Partial<Record<SetField, string>> = {};
  let missing: string | undefined;
  for (const field of setFormFields(logType, options)) {
    const typed = (texts[field.key] ?? '').trim();
    if (typed === '') {
      if (field.required && missing === undefined) missing = `${field.label} fehlt`;
      continue;
    }
    const value = parse(field.key, typed);
    if (value === undefined) {
      errors[field.key] =
        field.key === 'weightKg' ? (weightError(typed) ?? 'Nur Zahlen') : REASONS[field.key];
    } else {
      values[field.key] = value;
    }
  }
  const valid = missing === undefined && Object.keys(errors).length === 0;
  return { values: valid ? values : undefined, errors, ...(missing ? { missing } : {}) };
}
