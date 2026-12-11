import { describe, expect, it } from 'vitest';

import { recentSportKeys, sortWorkouts, WorkoutSchema, type Workout } from './workouts';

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

  it('spec 0130, AC-019: an exercise keeps its reference to the catalogue next to its name', () => {
    const linked = { id: uuid(8), exerciseId: uuid(7), name: 'Bankdrücken', sets: [] };
    expect(WorkoutSchema.parse({ ...workout, exercises: [linked] }).exercises).toEqual([linked]);
    // A reference cleared or pointing to a deleted catalogue entry is still a valid document.
    expect(valid({ exercises: [{ ...linked, exerciseId: null }] })).toBe(true);
    expect(valid({ exercises: [{ ...linked, exerciseId: 'Bankdrücken' }] })).toBe(false);
  });

  it('spec 0130, AC-020: an exercise without a reference stays valid (trainings of spec 0111)', () => {
    expect(valid({ exercises: [{ id: uuid(8), name: 'Bankdrücken', sets: [] }] })).toBe(true);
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

describe('the list of trainings (spec 0111, REQ-002, REQ-004)', () => {
  const at = (n: number, date: string, editedAt: string, sportKey = 'strength'): Workout => ({
    ...workout,
    id: uuid(n),
    date,
    editedAt,
    sportKey,
  });
  const ids = (list: Workout[]) => list.map((entry) => entry.id);

  it('AC-014: newest first by date, then by the last change; the input stays as it is', () => {
    const older = at(1, '2026-12-07', '2026-12-09T20:00:00.000Z');
    const morning = at(2, '2026-12-09', '2026-12-09T08:00:00.000Z');
    const evening = at(3, '2026-12-09', '2026-12-09T19:00:00.000Z');
    const input = [older, morning, evening];
    expect(ids(sortWorkouts(input))).toEqual([uuid(3), uuid(2), uuid(1)]);
    expect(ids(input)).toEqual([uuid(1), uuid(2), uuid(3)]);
    // The same date and time: by id, so two devices show the same order.
    const twin = at(4, '2026-12-09', '2026-12-09T19:00:00.000Z');
    expect(ids(sortWorkouts([evening, twin]))).toEqual(ids(sortWorkouts([twin, evening])));
    // A Postgres timestamp with microseconds compares by time, not by text.
    const precise = at(5, '2026-12-09', '2026-12-09T19:00:00.000001+00:00');
    expect(ids(sortWorkouts([evening, precise]))[0]).toBe(uuid(5));
    expect(sortWorkouts([])).toEqual([]);
  });

  it('AC-007: the sport of the newest training comes first, each sport once', () => {
    const list = [
      at(1, '2026-12-01', '2026-12-01T10:00:00.000Z', 'running'),
      at(2, '2026-12-09', '2026-12-09T10:00:00.000Z', 'tennis'),
      at(3, '2026-12-05', '2026-12-05T10:00:00.000Z', 'running'),
      at(4, '2026-12-04', '2026-12-04T10:00:00.000Z', 'yoga'),
    ];
    expect(recentSportKeys(list)).toEqual(['tennis', 'running', 'yoga']);
    expect(recentSportKeys(list, 2)).toEqual(['tennis', 'running']);
    expect(recentSportKeys(list, 5)).toEqual(['tennis', 'running', 'yoga', 'strength', 'cardio']);
  });

  it('REQ-002: without trainings the first sports of the list; fewer are filled up', () => {
    expect(recentSportKeys([])).toEqual(['strength', 'cardio', 'functional']);
    expect(recentSportKeys([at(1, '2026-12-01', '2026-12-01T10:00:00.000Z', 'cardio')])).toEqual([
      'cardio',
      'strength',
      'functional',
    ]);
    expect(recentSportKeys([], 0)).toEqual([]);
  });

  it('AC-011: a key this version does not know is no quick start chip', () => {
    const list = [at(1, '2026-12-09', '2026-12-09T10:00:00.000Z', 'padel')];
    expect(recentSportKeys(list)).toEqual(['strength', 'cardio', 'functional']);
  });
});
