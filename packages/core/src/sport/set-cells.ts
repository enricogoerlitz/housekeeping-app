// Spec 0159: the sets of an exercise as a row of cells, and the sheet „Satz N“ behind them.
import type { Workout, WorkoutExercise, WorkoutSet } from '../workouts';
import { parseSetField, setFieldShown, tableFields, type SetFormTexts } from './set-form';
import {
  addSet,
  completeSet,
  confirmSetValue,
  exerciseLogType,
  lastTimeCell,
  lastTimeSet,
  setLabel,
  setPlan,
  setSetNote,
  setValuesOf,
  sureValuesOf,
  toggleSet,
  unsureFields,
  updateSet,
  type LastTime,
  type SetValues,
} from './training';

/**
 * `training`: a training up to today, outside „Plan ändern“: a tap makes an open set done.
 * `plan`: a training after today, a Vorlage, or „Plan ändern“: the open sets are the plan.
 */
export type SetCellMode = 'training' | 'plan';

export interface SetCellView {
  state: 'done' | 'open';
  /** The big line: a done set's values, an open one's plan or „Zuletzt“ (faint), else „–“. */
  value: string;
  /** The small line: the unit of a done set; „Plan“ or „Zuletzt“ of an open one. */
  caption: string;
  /** What a tap does: take over as done, start ▶ (a set „Zeit“), or open the sheet. */
  tap: 'take' | 'timer' | 'sheet';
  /** What `take` takes; undefined takes the set's own plan (`completeSet`). */
  takes?: SetValues;
  /** A value read unsure by the Mitschrift, not confirmed yet. */
  unsure: boolean;
  /** For the screen reader, after „Bankdrücken Satz 2“. */
  spoken: string;
  /**
   * Spec 0201, REQ-011 (SA11-03): under an open set's plan „Zuletzt 8 × 65“ when last time was
   * different, so the plan of a Vorlage never hides what was done.
   */
  hint?: string;
}

const hasValues = (values: SetValues) => Object.keys(values).length > 0;

const sameValues = (a: SetValues, b: SetValues) =>
  [...new Set([...Object.keys(a), ...Object.keys(b)] as (keyof SetValues)[])].every(
    (key) => a[key] === b[key],
  );

/** „8 × 82,5 kg“, „8 Wdh.“, „1:00“, „2.000 m · 8:10“: values with their unit, for a sentence. */
export function setValuesText(values: SetValues, logType: string): string {
  const label = setLabel({ id: '', ...values }, logType);
  if (label.unit === 'kg' || label.unit === 'Wdh.') return `${label.value} ${label.unit}`;
  if (exerciseLogType({ logType }) === 'distance_time' && values.durationS !== undefined)
    return values.distanceM !== undefined ? `${label.value} · ${label.unit}` : label.value;
  return label.value;
}

/**
 * REQ-001, REQ-002, REQ-004, REQ-005: what the cell of a set shows and what a tap on it does.
 * `before` is the same set of „Letztes Mal“.
 */
export function setCellView(
  set: WorkoutSet,
  logType: string,
  context: { mode: SetCellMode; before?: WorkoutSet },
): SetCellView {
  const unsure = unsureFields(set).length > 0;
  if (set.doneAt !== undefined) {
    const label = setLabel(set, logType);
    return {
      state: 'done',
      value: label.value,
      caption: label.unit,
      tap: 'sheet',
      unsure,
      spoken: `gemacht, ${setValuesText(setValuesOf(set), logType)}`,
    };
  }
  const plan = setPlan(set);
  if (plan) {
    const timed = exerciseLogType({ logType }) === 'time' && set.durationS !== undefined;
    const last = lastDiffering(plan, context.before);
    return {
      state: 'open',
      value: setLabel(set, logType).value,
      caption: 'Plan',
      tap: context.mode === 'plan' ? 'sheet' : timed ? 'timer' : 'take',
      unsure,
      spoken: `offen, Plan ${setValuesText(plan, logType)}${
        last ? `, zuletzt ${setValuesText(last, logType)}` : ''
      }`,
      ...(last && context.before
        ? { hint: `Zuletzt ${lastTimeCell(context.before, logType).text}` }
        : {}),
    };
  }
  const last = context.before ? sureValuesOf(context.before) : {};
  if (hasValues(last)) {
    const cell = lastTimeCell(context.before, logType);
    return {
      state: 'open',
      value: cell.text,
      caption: 'Zuletzt',
      tap: context.mode === 'plan' ? 'sheet' : 'take',
      ...(context.mode === 'plan' ? {} : { takes: last }),
      unsure,
      spoken: `offen, ${cell.label}`,
    };
  }
  return { state: 'open', value: '–', caption: '', tap: 'sheet', unsure, spoken: 'offen' };
}

/** The sure values of last time when they differ from `values`; undefined when the same or none. */
function lastDiffering(values: SetValues, before: WorkoutSet | undefined): SetValues | undefined {
  if (!before) return undefined;
  const last = sureValuesOf(before);
  if (!hasValues(last)) return undefined;
  return sameValues(values, last) ? undefined : last;
}

export interface SetSheetReference {
  /** „Plan“, „Zuletzt“ or „Wie Satz 2“. */
  label: string;
  values: SetValues;
  /** „8 × 82,5 kg“. */
  text: string;
}

/**
 * REQ-003: the line above the fields that fills them with one tap: a set's plan, else „Zuletzt“
 * (`before`); for a new set the set before it („Wie Satz N“), else „Zuletzt“.
 */
export function setSheetReference(
  exercise: Pick<WorkoutExercise, 'sets'>,
  set: WorkoutSet | undefined,
  logType: string,
  before?: WorkoutSet,
): SetSheetReference | undefined {
  const reference = (label: string, values: SetValues) =>
    hasValues(values) ? { label, values, text: setValuesText(values, logType) } : undefined;
  if (set) {
    const plan = setPlan(set);
    if (plan) return reference('Plan', plan);
  } else {
    const previous = exercise.sets[exercise.sets.length - 1];
    const copied = previous
      ? reference(`Wie Satz ${exercise.sets.length}`, sureValuesOf(previous))
      : undefined;
    if (copied) return copied;
  }
  return before ? reference('Zuletzt', sureValuesOf(before)) : undefined;
}

/**
 * Spec 0201, REQ-011 (SA11-03): beside „Plan … übernehmen“ the sheet offers „Zuletzt …
 * übernehmen“ when last time was different; undefined when the first line is „Zuletzt“ already.
 */
export function setSheetLastReference(
  exercise: Pick<WorkoutExercise, 'sets'>,
  set: WorkoutSet | undefined,
  logType: string,
  before: WorkoutSet | undefined,
): SetSheetReference | undefined {
  const first = setSheetReference(exercise, set, logType, before);
  if (!first || first.label === 'Zuletzt') return undefined;
  const last = lastDiffering(first.values, before);
  return last ? { label: 'Zuletzt', values: last, text: setValuesText(last, logType) } : undefined;
}

/** The set done last; of several done at the same moment (the Mitschrift) the later in the row. */
function lastDoneIndex(sets: readonly WorkoutSet[]): number {
  let at = -1;
  let latest = Number.NEGATIVE_INFINITY;
  sets.forEach((set, index) => {
    const time = set.doneAt === undefined ? Number.NaN : Date.parse(set.doneAt);
    if (time >= latest) {
      at = index;
      latest = time;
    }
  });
  return at;
}

/** What a tap on the open set enters (or entered on a done one): its plan, else „Zuletzt“. */
const tappedValues = (set: WorkoutSet, before: WorkoutSet | undefined): SetValues =>
  setPlan(set) ?? (before ? sureValuesOf(before) : {});

/**
 * Spec 0231, REQ-003: „Wie Satz 1: 8 × 62,5 kg“: the set of this exercise done last, for an open or
 * a new one (`set` undefined). Undefined for a done set, without a done one, when it was read
 * unsure, and when it says the same as the plan (or „Zuletzt“) a tap on the open set enters.
 */
export function setSheetRepeat(
  exercise: Pick<WorkoutExercise, 'sets'>,
  set: WorkoutSet | undefined,
  logType: string,
  before?: WorkoutSet,
): SetSheetReference | undefined {
  if (set?.doneAt !== undefined) return undefined;
  const at = lastDoneIndex(exercise.sets);
  const last = exercise.sets[at];
  if (!last || unsureFields(last).length > 0) return undefined;
  const values = setValuesOf(last);
  if (!hasValues(values) || (set && sameValues(values, tappedValues(set, before))))
    return undefined;
  return { label: `Wie Satz ${at + 1}`, values, text: setValuesText(values, logType) };
}

/**
 * Spec 0231, AC-016: the same for the first open set as the button below the cells; none where a
 * tap starts a countdown, because holding the time is the set, and none while the set done last
 * went as planned (AC-014), so a plan that gets heavier shows no button at every set.
 */
export function repeatForNextSet(
  exercise: Pick<WorkoutExercise, 'sets' | 'logType'>,
  lastTime: LastTime | undefined,
): { set: WorkoutSet; values: SetValues; label: string } | undefined {
  const logType = exerciseLogType(exercise);
  const index = exercise.sets.findIndex((item) => item.doneAt === undefined);
  const set = exercise.sets[index];
  if (!set) return undefined;
  const before = lastTimeSet(lastTime, index);
  const { tap } = setCellView(set, logType, { mode: 'training', before });
  if (tap === 'timer') return undefined;
  const at = lastDoneIndex(exercise.sets);
  const last = exercise.sets[at];
  if (tap === 'take' && last) {
    const planned = tappedValues(last, lastTimeSet(lastTime, at));
    if (sameValues(setValuesOf(last), planned)) return undefined;
  }
  const repeat = setSheetRepeat(exercise, set, logType, before);
  return repeat
    ? {
        set,
        values: repeat.values,
        label: `Satz ${index + 1} ${repeat.label.replace('Wie', 'wie')}: ${repeat.text}`,
      }
    : undefined;
}

/**
 * REQ-003, REQ-005: what the fields of the sheet start with: in a training empty for an open or new
 * set (never the plan as if entered), a done set's own values; in a plan the plan, a new one the
 * `start` values (the set before).
 */
export function setSheetTexts(
  exercise: Pick<WorkoutExercise, 'logType' | 'addedWeight' | 'sets'>,
  set: WorkoutSet | undefined,
  mode: SetCellMode,
  start?: SetValues,
): SetFormTexts {
  const texts: SetFormTexts = {};
  const shown = set ?? (mode === 'plan' && start ? { id: '', ...start } : { id: '' });
  for (const field of tableFields(exercise))
    texts[field.key] = setFieldShown(shown, field.key, {
      ticks: mode === 'training',
      timed: false,
      planning: false,
    });
  return texts;
}

export interface SetSheetRead {
  /** Undefined while a value is refused. */
  values: SetValues | undefined;
  errors: SetFormTexts;
  /** Nothing typed at all. */
  empty: boolean;
}

const REASONS: Record<keyof SetValues, string> = {
  reps: 'Eine ganze Zahl von 0 bis 999',
  attempts: 'Eine ganze Zahl von 0 bis 999',
  distanceM: 'Ganze Meter bis 100 000',
  // Spec 0200, REQ-016 (SA11-14): the comma of the number pad.
  durationS: 'Zeit wie 1,30 oder 1,28,30, bis 24 h',
  weightKg: 'Gewicht wie 82,5, bis 1000 kg',
};

/** AC-013: the fields read back; a refused value says why. Every field is optional. */
export function readSetSheet(
  texts: SetFormTexts,
  exercise: Pick<WorkoutExercise, 'logType' | 'addedWeight' | 'sets'>,
): SetSheetRead {
  const values: SetValues = {};
  const errors: SetFormTexts = {};
  for (const field of tableFields(exercise)) {
    const value = parseSetField(field.key, texts[field.key] ?? '');
    if (value === undefined) errors[field.key] = REASONS[field.key];
    else if (value !== null) values[field.key] = value;
  }
  const valid = Object.keys(errors).length === 0;
  return { values: valid ? values : undefined, errors, empty: valid && !hasValues(values) };
}

export interface SetSheetInput {
  setId: string;
  isNew: boolean;
  values: SetValues;
  note: string | null;
}

/**
 * REQ-003, REQ-005: „Speichern“ of the sheet. In a training a set becomes done with the values (an
 * open one keeps its plan), a done one takes them and its unsure values count as confirmed, a done
 * one emptied is open again with its plan. In a plan the values are the plan; nothing is done.
 */
export function saveSetSheet(
  workout: Workout,
  exerciseId: string,
  input: SetSheetInput,
  at: { mode: SetCellMode; now: string },
): Workout {
  const exercise = workout.exercises.find((item) => item.id === exerciseId);
  if (!exercise) return workout;
  const empty = !hasValues(input.values);
  let next = workout;
  if (input.isNew) {
    if (empty) return workout;
    next = addSet(workout, exerciseId, input.setId, at.mode === 'plan' ? input.values : {});
    if (at.mode === 'training')
      next = completeSet(next, exerciseId, input.setId, input.values, at.now);
  } else {
    const set = exercise.sets.find((item) => item.id === input.setId);
    if (!set) return workout;
    if (at.mode === 'plan' || set.doneAt !== undefined) {
      if (empty && set.doneAt !== undefined && at.mode === 'training')
        next = toggleSet(workout, exerciseId, set.id, at.now);
      else if (!empty) {
        next = updateSet(workout, exerciseId, set.id, input.values);
        for (const field of unsureFields(set))
          next = confirmSetValue(next, exerciseId, set.id, field);
      }
    } else if (!empty) {
      next = completeSet(workout, exerciseId, set.id, input.values, at.now);
    }
  }
  const saved = next.exercises
    .find((item) => item.id === exerciseId)
    ?.sets.some((item) => item.id === input.setId);
  return saved ? setSetNote(next, exerciseId, input.setId, input.note) : next;
}

/**
 * Spec 0201, REQ-005 (SA11-12): an open „Satz N“ while someone else saves that set. `base` is what
 * the fields were last set to, `typed` what they hold now, `incoming` the set as it arrived. A
 * field not touched shows the new value; a touched one keeps mine, and `clash` says that hers came
 * in (like spec 0191, REQ-004: saving, mine wins).
 */
export function followSetSheet(input: {
  base: SetFormTexts;
  typed: SetFormTexts;
  incoming: SetFormTexts;
}): { texts: SetFormTexts; clash: boolean } {
  const texts: SetFormTexts = { ...input.typed };
  let clash = false;
  for (const key of Object.keys(input.incoming) as (keyof SetFormTexts)[]) {
    const base = input.base[key] ?? '';
    const typed = input.typed[key] ?? '';
    const incoming = input.incoming[key] ?? '';
    if (incoming === base) continue;
    if (typed === base) texts[key] = incoming;
    else if (typed !== incoming) clash = true;
  }
  return { texts, clash };
}
