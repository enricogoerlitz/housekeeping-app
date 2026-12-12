import { describe, expect, it } from 'vitest';

import type { Workout, WorkoutExercise, WorkoutSet } from '../workouts';
import {
  readSetSheet,
  saveSetSheet,
  setCellView,
  setSheetReference,
  setSheetTexts,
} from './set-cells';

// Spec 0159: the sets of an exercise as a row of cells and the sheet „Satz N“.

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const NOW = '2026-12-12T18:00:00.000Z';
const DONE_AT = '2026-12-12T17:00:00.000Z';
const EX = uuid(20);

function training(sets: WorkoutSet[], logType = 'weight_reps', extra = {}): Workout {
  return {
    id: uuid(10),
    householdId: uuid(11),
    memberId: uuid(12),
    date: '2026-12-12',
    sportKey: 'strength',
    exercises: [{ id: EX, exerciseId: null, name: 'Bankdrücken', logType, sets, ...extra }],
  } as unknown as Workout;
}
const exerciseOf = (workout: Workout): WorkoutExercise => workout.exercises[0]!;
const setOf = (workout: Workout, index: number): WorkoutSet => exerciseOf(workout).sets[index]!;

const done80: WorkoutSet = { id: uuid(1), reps: 8, weightKg: 80, doneAt: DONE_AT };
const open825: WorkoutSet = { id: uuid(2), reps: 8, weightKg: 82.5 };
const TRAINING = { mode: 'training' } as const;

describe('Spec 0159, REQ-001: a cell', () => {
  it('AC-001: a done set shows its values, an open one its plan faintly', () => {
    const done = setCellView(done80, 'weight_reps', TRAINING);
    expect(done).toMatchObject({ state: 'done', value: '8 × 80', caption: 'kg', tap: 'sheet' });
    const open = setCellView(open825, 'weight_reps', TRAINING);
    expect(open).toMatchObject({ state: 'open', value: '8 × 82,5', caption: 'Plan', tap: 'take' });
    expect(open.takes).toBeUndefined();
  });

  it('AC-002: without a plan an open set shows „Zuletzt“, without both „–“', () => {
    const before: WorkoutSet = { id: uuid(3), reps: 7, weightKg: 15, doneAt: DONE_AT };
    const view = setCellView({ id: uuid(4) }, 'weight_reps', { ...TRAINING, before });
    expect(view).toMatchObject({ value: '7 × 15', caption: 'Zuletzt', tap: 'take' });
    expect(view.takes).toEqual({ reps: 7, weightKg: 15 });
    const nothing = setCellView({ id: uuid(4) }, 'weight_reps', TRAINING);
    expect(nothing).toMatchObject({ value: '–', caption: '', tap: 'sheet' });
  });

  it('AC-003: an open set never says it is done', () => {
    expect(setCellView(open825, 'weight_reps', TRAINING).spoken).toBe('offen, Plan 8 × 82,5 kg');
    expect(setCellView(done80, 'weight_reps', TRAINING).spoken).toBe('gemacht, 8 × 80 kg');
  });

  it('AC-005: a value of last time read unsure is not taken', () => {
    const before: WorkoutSet = { id: uuid(3), reps: 7, weightKg: 15, unsure: 'weightKg' };
    expect(setCellView({ id: uuid(4) }, 'weight_reps', { ...TRAINING, before }).takes).toEqual({
      reps: 7,
    });
  });

  it('marks a set with a value read unsure', () => {
    expect(setCellView({ ...done80, unsure: 'reps' }, 'weight_reps', TRAINING).unsure).toBe(true);
    expect(setCellView(done80, 'weight_reps', TRAINING).unsure).toBe(false);
  });
});

describe('Spec 0159, REQ-004: a set „Zeit“', () => {
  it('AC-014: an open set with a time starts ▶ on a tap', () => {
    const view = setCellView({ id: uuid(5), durationS: 60 }, 'time', TRAINING);
    expect(view).toMatchObject({ value: '1:00', caption: 'Plan', tap: 'timer' });
  });
});

describe('Spec 0159, REQ-005: the plan', () => {
  it('AC-016: in a plan an open cell opens the sheet', () => {
    expect(setCellView(open825, 'weight_reps', { mode: 'plan' })).toMatchObject({
      value: '8 × 82,5',
      caption: 'Plan',
      tap: 'sheet',
    });
  });
});

describe('Spec 0159, REQ-003: the sheet', () => {
  const workout = training([done80, open825]);

  it('AC-008: an open set has empty fields and its plan above them', () => {
    expect(setSheetTexts(exerciseOf(workout), open825, 'training')).toEqual({
      reps: '',
      weightKg: '',
    });
    expect(setSheetReference(exerciseOf(workout), open825, 'weight_reps')).toEqual({
      label: 'Plan',
      values: { reps: 8, weightKg: 82.5 },
      text: '8 × 82,5 kg',
    });
  });

  it('AC-007: a done set shows its values', () => {
    expect(setSheetTexts(exerciseOf(workout), done80, 'training')).toEqual({
      reps: '8',
      weightKg: '80',
    });
  });

  it('AC-010: „+“ offers the set before as „Wie Satz 2“, else „Zuletzt“', () => {
    expect(setSheetReference(exerciseOf(workout), undefined, 'weight_reps')).toMatchObject({
      label: 'Wie Satz 2',
      text: '8 × 82,5 kg',
    });
    const before: WorkoutSet = { id: uuid(3), reps: 10, weightKg: 20, doneAt: DONE_AT };
    expect(
      setSheetReference(exerciseOf(training([])), undefined, 'weight_reps', before),
    ).toMatchObject({ label: 'Zuletzt', text: '10 × 20 kg' });
    expect(setSheetReference(exerciseOf(training([])), undefined, 'weight_reps')).toBeUndefined();
  });

  it('AC-009: saved with other values, the open set is done and keeps its plan', () => {
    const saved = saveSetSheet(
      workout,
      EX,
      { setId: open825.id, isNew: false, values: { reps: 7, weightKg: 82.5 }, note: null },
      { mode: 'training', now: NOW },
    );
    expect(setOf(saved, 1)).toMatchObject({
      reps: 7,
      weightKg: 82.5,
      planReps: 8,
      planWeightKg: 82.5,
      doneAt: NOW,
    });
  });

  it('AC-010: a new set is added done without a plan', () => {
    const saved = saveSetSheet(
      workout,
      EX,
      { setId: uuid(6), isNew: true, values: { reps: 6, weightKg: 85 }, note: 'schwer' },
      { mode: 'training', now: NOW },
    );
    expect(setOf(saved, 2)).toEqual({
      id: uuid(6),
      reps: 6,
      weightKg: 85,
      doneAt: NOW,
      note: 'schwer',
    });
  });

  it('AC-010: nothing typed reads as empty and saves nothing new', () => {
    expect(readSetSheet({ reps: '', weightKg: ' ' }, exerciseOf(workout))).toMatchObject({
      values: {},
      empty: true,
    });
    const same = saveSetSheet(
      workout,
      EX,
      { setId: uuid(6), isNew: true, values: {}, note: null },
      { mode: 'training', now: NOW },
    );
    expect(exerciseOf(same).sets).toHaveLength(2);
  });

  it('AC-011: a done set emptied is open again with its plan', () => {
    const half: WorkoutSet = {
      id: uuid(7),
      reps: 7,
      weightKg: 52.5,
      planReps: 8,
      planWeightKg: 52.5,
      doneAt: DONE_AT,
    };
    const saved = saveSetSheet(
      training([half]),
      EX,
      { setId: half.id, isNew: false, values: {}, note: null },
      { mode: 'training', now: NOW },
    );
    expect(setOf(saved, 0)).toEqual({ id: uuid(7), reps: 8, weightKg: 52.5 });
  });

  it('AC-012: saving a done set confirms values read unsure and keeps its plan', () => {
    const read: WorkoutSet = { ...done80, planReps: 8, planWeightKg: 80, unsure: 'weightKg' };
    const saved = saveSetSheet(
      training([read]),
      EX,
      { setId: read.id, isNew: false, values: { reps: 8, weightKg: 85 }, note: null },
      { mode: 'training', now: NOW },
    );
    expect(setOf(saved, 0)).toEqual({
      id: done80.id,
      reps: 8,
      weightKg: 85,
      planReps: 8,
      planWeightKg: 80,
      doneAt: DONE_AT,
    });
  });

  it('AC-013: a refused value says why and gives no values', () => {
    const read = readSetSheet({ reps: '8', weightKg: 'abc' }, exerciseOf(workout));
    expect(read.values).toBeUndefined();
    expect(read.errors.weightKg).toBeTruthy();
  });

  it('AC-015: a set „Zeit“ saved from the sheet is done', () => {
    const plank = training([{ id: uuid(8), durationS: 60 }], 'time');
    const saved = saveSetSheet(
      plank,
      EX,
      { setId: uuid(8), isNew: false, values: { durationS: 60 }, note: null },
      { mode: 'training', now: NOW },
    );
    expect(setOf(saved, 0)).toMatchObject({ durationS: 60, planDurationS: 60, doneAt: NOW });
  });

  it('the Notiz is saved with the set and blank removes it', () => {
    const noted = saveSetSheet(
      training([{ ...done80, note: 'alt' }]),
      EX,
      { setId: done80.id, isNew: false, values: { reps: 8, weightKg: 80 }, note: '  ' },
      { mode: 'training', now: NOW },
    );
    expect(setOf(noted, 0).note).toBeUndefined();
  });
});

describe('Spec 0159, REQ-005: the sheet in a plan', () => {
  it('AC-016: the plan stands in the fields and saving changes it, nothing is done', () => {
    const plan = training([{ id: uuid(9), reps: 8, weightKg: 60 }]);
    expect(setSheetTexts(exerciseOf(plan), setOf(plan, 0), 'plan')).toEqual({
      reps: '8',
      weightKg: '60',
    });
    const saved = saveSetSheet(
      plan,
      EX,
      { setId: uuid(9), isNew: false, values: { reps: 8, weightKg: 90 }, note: null },
      { mode: 'plan', now: NOW },
    );
    expect(setOf(saved, 0)).toEqual({ id: uuid(9), reps: 8, weightKg: 90 });
  });

  it('AC-018: „+“ starts with the values of the set before and adds an open set', () => {
    const template = training([{ id: uuid(9), reps: 10, weightKg: 20 }]);
    expect(
      setSheetTexts(exerciseOf(template), undefined, 'plan', { reps: 10, weightKg: 20 }),
    ).toEqual({ reps: '10', weightKg: '20' });
    const saved = saveSetSheet(
      template,
      EX,
      { setId: uuid(6), isNew: true, values: { reps: 10, weightKg: 20 }, note: null },
      { mode: 'plan', now: NOW },
    );
    expect(setOf(saved, 1)).toEqual({ id: uuid(6), reps: 10, weightKg: 20 });
  });

  it('a training „Wdh.“ without added weight offers no kg field', () => {
    const pullUps = training([{ id: uuid(9), reps: 8 }], 'reps');
    expect(setSheetTexts(exerciseOf(pullUps), undefined, 'training')).toEqual({ reps: '' });
  });
});
