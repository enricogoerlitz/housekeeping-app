import { describe, expect, it } from 'vitest';

import { WorkoutSchema, type Workout } from './workouts';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const workout: Workout = {
  id: uuid(1),
  householdId: uuid(2),
  memberId: uuid(3),
  sportKey: 'strength',
  name: 'Oberkörper',
  date: '2026-12-09',
  durationS: 3480,
  note: 'Schulter ok',
  exercises: [],
  editedAt: '2026-12-09T18:30:00.000Z',
};

const exercises = (count: number, name = 'Bankdrücken') =>
  Array.from({ length: count }, (_, index) => ({
    id: uuid(100 + index),
    name,
    sets: [{ id: uuid(1000 + index), reps: 8, weightKg: 60 }],
  }));

const valid = (change: Record<string, unknown>) =>
  WorkoutSchema.safeParse({ ...workout, ...change }).success;

describe('WorkoutSchema (spec 0111, Entscheidung 1)', () => {
  it('AC-001: a whole document is valid, also with a Postgres timestamp', () => {
    expect(WorkoutSchema.parse(workout)).toEqual(workout);
    expect(valid({ editedAt: '2026-12-09T18:30:00.123456+00:00' })).toBe(true);
  });

  it('AC-011: any sport key survives, also one this version does not know', () => {
    expect(valid({ sportKey: 'padel' })).toBe(true);
    expect(valid({ sportKey: '' })).toBe(false);
  });

  it('AC-037: a former member has no person; name and note may be empty', () => {
    expect(valid({ memberId: null, name: null, note: null })).toBe(true);
  });

  it('AC-034: duration from one minute to one day, in whole seconds', () => {
    expect(valid({ durationS: 0 })).toBe(false);
    expect(valid({ durationS: 59 })).toBe(false);
    expect(valid({ durationS: 60 })).toBe(true);
    expect(valid({ durationS: 86_400 })).toBe(true);
    expect(valid({ durationS: 86_401 })).toBe(false);
    expect(valid({ durationS: 60.5 })).toBe(false);
  });

  it('AC-034: a name up to 80 characters, not blank, on one line', () => {
    expect(valid({ name: 'x'.repeat(80) })).toBe(true);
    expect(valid({ name: '😀'.repeat(80) })).toBe(true);
    expect(valid({ name: 'x'.repeat(81) })).toBe(false);
    expect(valid({ name: '   ' })).toBe(false);
    expect(valid({ name: 'Ober\nkörper' })).toBe(false);
  });

  it('AC-034: a note up to 2000 characters, line breaks allowed, no control characters', () => {
    expect(valid({ note: `${'x'.repeat(1999)}\n` })).toBe(true);
    expect(valid({ note: 'x'.repeat(2001) })).toBe(false);
    expect(valid({ note: '' })).toBe(false);
    expect(valid({ note: 'a\u0007b' })).toBe(false);
    expect(valid({ note: 'a\u200bb' })).toBe(false);
  });

  it('AC-034: exercises are an array of at most 50, each with at most 50 sets', () => {
    expect(valid({ exercises: {} })).toBe(false);
    expect(valid({ exercises: exercises(50) })).toBe(true);
    expect(valid({ exercises: exercises(51) })).toBe(false);
    const sets = Array.from({ length: 51 }, (_, index) => ({ id: uuid(2000 + index), reps: 5 }));
    expect(valid({ exercises: [{ id: uuid(100), name: 'Kniebeuge', sets }] })).toBe(false);
    expect(valid({ exercises: [{ id: uuid(100), name: 'Kniebeuge', sets: sets.slice(1) }] })).toBe(
      true,
    );
  });

  it('Entscheidung 1: a set has an id and optional reps, weight, duration and distance', () => {
    const set = { id: uuid(9), reps: 10, weightKg: 22.5, durationS: 30, distanceM: 5000 };
    expect(valid({ exercises: [{ id: uuid(8), name: 'Lauf', sets: [set] }] })).toBe(true);
    expect(valid({ exercises: [{ id: uuid(8), name: 'Lauf', sets: [{ id: uuid(9) }] }] })).toBe(
      true,
    );
    expect(valid({ exercises: [{ id: uuid(8), name: 'Lauf', sets: [{ reps: 3 }] }] })).toBe(false);
    expect(valid({ exercises: [{ id: uuid(8), name: '', sets: [] }] })).toBe(false);
    expect(
      valid({ exercises: [{ id: uuid(8), name: 'Lauf', sets: [{ id: uuid(9), reps: -1 }] }] }),
    ).toBe(false);
  });

  it('AC-034: name, note and exercises together at most 64 KB, as the database counts them', () => {
    expect(valid({ exercises: exercises(50, 'x'.repeat(1400)) })).toBe(false);
    // As jsonb text an exercise is its name plus 143 bytes: 50 × 1,243 bytes is about 62 KB, but
    // 50 × 1,343 bytes is over 64 KB (the spaces jsonb writes after ':' and ',' count).
    expect(valid({ exercises: exercises(50, 'x'.repeat(1100)) })).toBe(true);
    expect(valid({ exercises: exercises(50, 'x'.repeat(1200)) })).toBe(false);
    // Exactly at the limit: 50 × 1,308 + 100 + 11 ("Oberkörper") + 25 = 65,536 bytes. The same
    // document is the boundary in supabase/tests/workouts.test.sql.
    const atLimit = { exercises: exercises(50, 'x'.repeat(1165)) };
    expect(valid({ ...atLimit, note: 'x'.repeat(25) })).toBe(true);
    expect(valid({ ...atLimit, note: 'x'.repeat(26) })).toBe(false);
  });

  it('AC-004, Entscheidung 7: the date is an ISO calendar day', () => {
    expect(valid({ date: '2026-12-10' })).toBe(true);
    expect(valid({ date: '10.12.2026' })).toBe(false);
    expect(valid({ date: '2026-02-30' })).toBe(false);
  });

  it('ADR-0024: ids are UUIDs and editedAt a timestamp', () => {
    expect(valid({ id: 'kein-uuid' })).toBe(false);
    expect(valid({ householdId: '' })).toBe(false);
    expect(valid({ editedAt: 'gestern' })).toBe(false);
  });
});
