import { describe, expect, it } from 'vitest';

import type { Workout, WorkoutSet } from '../workouts';
import { captureCanFill, captureNotUnderstood } from './capture';
import { setFieldShown } from './set-form';
import { enterSetValue } from './training';

// Spec 0157, REQ-003: the fields of the set table hold values only, never a grey plan or „Zuletzt“.

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const TODAY = { ticks: true, timed: false, planning: false };

describe('Spec 0157, REQ-003: fields without grey values', () => {
  const open: WorkoutSet = { id: uuid(1), reps: 8, weightKg: 82.5 };
  const finished: WorkoutSet = {
    id: uuid(2),
    reps: 8,
    weightKg: 82.5,
    planReps: 8,
    planWeightKg: 82.5,
    doneAt: '2026-12-12T17:00:00.000Z',
  };

  it('AC-004: an open set with a plan shows empty fields today', () => {
    expect(setFieldShown(open, 'reps', TODAY)).toBe('');
    expect(setFieldShown(open, 'weightKg', TODAY)).toBe('');
  });

  it('AC-005: a done set shows its values', () => {
    expect(setFieldShown(finished, 'reps', TODAY)).toBe('8');
    expect(setFieldShown(finished, 'weightKg', TODAY)).toBe('82,5');
  });

  it('AC-006: an open set without a plan shows nothing either', () => {
    expect(setFieldShown({ id: uuid(3) }, 'reps', TODAY)).toBe('');
  });

  it('AC-007: a done set emptied is open with its plan and empty fields', () => {
    const training = {
      id: uuid(10),
      householdId: uuid(11),
      memberId: uuid(12),
      date: '2026-12-12',
      sportKey: 'strength',
      exercises: [
        {
          id: uuid(20),
          exerciseId: null,
          name: 'Bankdrücken',
          logType: 'weight_reps',
          sets: [{ ...finished, reps: 7, weightKg: 52.5, planWeightKg: 52.5 }],
        },
      ],
    } as unknown as Workout;
    const at = { now: '2026-12-12T18:00:00.000Z', today: '2026-12-12' };
    const half = enterSetValue(training, uuid(20), uuid(2), 'reps', undefined, at);
    const empty = enterSetValue(half, uuid(20), uuid(2), 'weightKg', undefined, at);
    const set = empty.exercises[0]!.sets[0]!;
    expect(set.doneAt).toBeUndefined();
    expect(setFieldShown(set, 'reps', TODAY)).toBe('');
    expect(setFieldShown(set, 'weightKg', TODAY)).toBe('');
  });

  it('AC-008: in a plan after today the fields are the plan; an empty one stays empty', () => {
    const plan = { ticks: false, timed: false, planning: false };
    expect(setFieldShown({ id: uuid(4), reps: 8 }, 'reps', plan)).toBe('8');
    expect(setFieldShown({ id: uuid(4), reps: 8 }, 'weightKg', plan)).toBe('');
  });

  it('AC-009: the time of an open set „Zeit“ is a value (the Vorgabe for ▶)', () => {
    const timed = { ticks: true, timed: true, planning: false };
    expect(setFieldShown({ id: uuid(5), durationS: 60 }, 'durationS', timed)).toBe('1:00');
    expect(setFieldShown({ id: uuid(6) }, 'durationS', timed)).toBe('');
  });

  it('„Plan ändern“ shows the plan of open sets as values', () => {
    expect(setFieldShown(open, 'reps', { ...TODAY, planning: true })).toBe('8');
  });
});

describe('Spec 0157, REQ-004, REQ-005: „Mit KI ausfüllen“', () => {
  const ready = { readable: true, forAi: false, reading: false, offline: false };

  it('AC-011: offline nothing is filled, not even what the app reads itself', () => {
    expect(captureCanFill({ ...ready, offline: true })).toBe(false);
    expect(captureCanFill({ ...ready, readable: false, forAi: true, offline: true })).toBe(false);
  });

  it('AC-014, AC-015: a readable text or a picture for the AI can be filled', () => {
    expect(captureCanFill(ready)).toBe(true);
    expect(captureCanFill({ ...ready, readable: false, forAi: true })).toBe(true);
  });

  it('AC-018: an empty field without a picture cannot be filled; nor while it reads', () => {
    expect(captureCanFill({ ...ready, readable: false })).toBe(false);
    expect(captureCanFill({ ...ready, reading: true })).toBe(false);
  });

  it('AC-016: the first line nobody could read, with an example of the Sportart', () => {
    expect(captureNotUnderstood(['', ' Dips zehn '], 'exercises')).toBe(
      '„Dips zehn“ nicht verstanden – schreib z. B. Bankdrücken 8x60',
    );
    expect(captureNotUnderstood(['x'.repeat(50)], 'track')).toBe(
      `„${'x'.repeat(39)}…“ nicht verstanden – schreib z. B. 5,2 km 28:30`,
    );
    expect(captureNotUnderstood([' '], 'exercises')).toBeUndefined();
  });
});
