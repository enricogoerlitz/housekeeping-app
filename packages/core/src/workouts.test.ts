import { describe, expect, it } from 'vitest';

import {
  laterEditedAt,
  planDateProblem,
  recentSportKeys,
  sortWorkouts,
  WorkoutSchema,
  type Workout,
} from './workouts';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const workout: Workout = {
  id: uuid(1),
  householdId: uuid(2),
  memberId: uuid(3),
  sportKey: 'strength',
  name: 'Oberkörper',
  date: '2026-12-09',
  status: 'done',
  durationS: 3480,
  note: 'Schulter ok',
  capture: null,
  exercises: [],
  editedAt: '2026-12-09T18:30:00.000Z',
  planEntryId: null,
  seriesId: null,
  occurrenceDate: null,
};

const exercises = (count: number, name = 'Bankdrücken') =>
  Array.from({ length: count }, (_, index) => ({
    id: uuid(100 + index),
    name,
    sets: [{ id: uuid(1000 + index), reps: 8, weightKg: 60 }],
  }));

const valid = (change: Record<string, unknown>) =>
  WorkoutSchema.safeParse({ ...workout, ...change }).success;

describe('WorkoutSchema: status and duration (spec 0132, spec 0148)', () => {
  it('spec 0148, Entscheidung 3: the duration is optional at every status', () => {
    expect(valid({ status: 'done', durationS: null })).toBe(true);
    expect(valid({ status: 'done', durationS: 3600 })).toBe(true);
    expect(valid({ status: 'planned', durationS: null })).toBe(true);
    expect(valid({ status: 'planned', durationS: 3600 })).toBe(true);
    expect(valid({ status: 'done', durationS: 59 })).toBe(false);
  });

  it('spec 0148, REQ-001: only planned and done; a stored „running“ reads as planned', () => {
    expect(valid({ status: 'finished' })).toBe(false);
    expect(WorkoutSchema.parse({ ...workout, status: 'running', durationS: null }).status).toBe(
      'planned',
    );
  });

  it('AC-051: the Mitschrift up to 4000 characters, line breaks allowed, no control characters', () => {
    expect(valid({ capture: 'bank 2x8 75\nrudern 3x12 50' })).toBe(true);
    expect(valid({ capture: 'x'.repeat(4000) })).toBe(true);
    expect(valid({ capture: 'x'.repeat(4001) })).toBe(false);
    expect(valid({ capture: '' })).toBe(false);
    expect(valid({ capture: 'a\u0007b' })).toBe(false);
  });

  it('AC-051: at most 50 sets per exercise; set values within their limits', () => {
    const exercise = (sets: unknown[]) => [{ id: uuid(100), name: 'Bankdrücken', sets }];
    const set = (values: Record<string, unknown>) => ({ id: uuid(1000), ...values });
    expect(valid({ exercises: exercise([set({ reps: 999, weightKg: 1000, attempts: 3 })]) })).toBe(
      true,
    );
    expect(valid({ exercises: exercise([set({ reps: 1000 })]) })).toBe(false);
    expect(valid({ exercises: exercise([set({ weightKg: 1000.5 })]) })).toBe(false);
    expect(valid({ exercises: exercise([set({ durationS: 86_401 })]) })).toBe(false);
    expect(valid({ exercises: exercise([set({ distanceM: 100_001 })]) })).toBe(false);
    expect(valid({ exercises: exercise([set({ doneAt: 'gestern' })]) })).toBe(false);
    expect(valid({ exercises: exercise([set({ doneAt: '2026-12-09T18:52:00.000Z' })]) })).toBe(
      true,
    );
  });

  it('AC-051: an exercise name up to 60 characters and a log type', () => {
    const exercise = (values: Record<string, unknown>) => [
      { id: uuid(100), name: 'Bankdrücken', sets: [], ...values },
    ];
    expect(valid({ exercises: exercise({ logType: 'weight_reps' }) })).toBe(true);
    expect(valid({ exercises: exercise({ name: 'x'.repeat(61) }) })).toBe(false);
  });

  it('spec 0148, REQ-002: a Notiz at a set or an exercise up to 500 characters; addedWeight only true', () => {
    const exercise = (values: Record<string, unknown>, set: Record<string, unknown> = {}) => [
      { id: uuid(100), name: 'Klimmzug', sets: [{ id: uuid(1000), ...set }], ...values },
    ];
    expect(valid({ exercises: exercise({ note: 'Griff weit', addedWeight: true }) })).toBe(true);
    expect(valid({ exercises: exercise({}, { note: 'x'.repeat(500) }) })).toBe(true);
    expect(valid({ exercises: exercise({}, { note: 'x'.repeat(501) }) })).toBe(false);
    expect(valid({ exercises: exercise({ note: '' }) })).toBe(false);
    expect(valid({ exercises: exercise({ addedWeight: false }) })).toBe(false);
  });

  it('AC-054: fields of a newer app version at an exercise or a set survive a parse', () => {
    const exercises = [
      {
        id: uuid(100),
        name: 'Bankdrücken',
        planned: true,
        sets: [{ id: uuid(1000), reps: 8, tempo: 3 }],
      },
    ];
    const parsed = WorkoutSchema.parse({ ...workout, exercises });
    expect(parsed.exercises).toEqual(exercises);
  });

  it('AC-051: an unknown field with an object or a list as value is refused, as the database does', () => {
    const exercise = (values: Record<string, unknown>, set: Record<string, unknown> = {}) => [
      {
        id: uuid(100),
        name: 'Bankdrücken',
        ...values,
        sets: [{ id: uuid(1000), reps: 8, ...set }],
      },
    ];
    expect(valid({ exercises: exercise({}, { plan: { reps: 8 } }) })).toBe(false);
    expect(valid({ exercises: exercise({}, { weights: [75] }) })).toBe(false);
    expect(valid({ exercises: exercise({ tags: ['a'] }) })).toBe(false);
    expect(valid({ exercises: exercise({ extra: null }, { rpe: 8, felt: 'gut', ok: true }) })).toBe(
      true,
    );
  });

  it('Risiken: a document of spec 0111 (cache or stored queue entry) reads as finished', () => {
    const { status: _s, capture: _c, ...old } = workout;
    expect(WorkoutSchema.parse(old)).toEqual(workout);
  });

  it('the server sets who changed it last; the document may carry it', () => {
    expect(valid({ updatedBy: uuid(3) })).toBe(true);
    expect(valid({ updatedBy: null })).toBe(true);
  });
});

describe('WorkoutSchema: a planned training with values (spec 0140, spec 0148)', () => {
  const planned = { status: 'planned', durationS: null, date: '2026-12-18' };
  const exercise = (set: Record<string, unknown>) => [
    {
      id: uuid(100),
      name: 'Bankdrücken',
      logType: 'weight_reps',
      sets: [{ id: uuid(1000), ...set }],
    },
  ];

  it('AC-001: planned without a duration, with open sets (values, no doneAt)', () => {
    expect(valid({ ...planned, exercises: exercise({ reps: 8, weightKg: 75 }) })).toBe(true);
    expect(valid({ ...planned, exercises: exercise({ durationS: 60, distanceM: 400 }) })).toBe(
      true,
    );
  });

  it('AC-002: values within the limits', () => {
    expect(valid({ ...planned, exercises: exercise({ reps: 1000 }) })).toBe(false);
    expect(valid({ ...planned, exercises: exercise({ reps: 7.5 }) })).toBe(false);
    expect(valid({ ...planned, exercises: exercise({ weightKg: -5 }) })).toBe(false);
    expect(valid({ ...planned, exercises: exercise({ weightKg: 1000.5 }) })).toBe(false);
    expect(valid({ ...planned, exercises: exercise({ durationS: 86_401 }) })).toBe(false);
    expect(valid({ ...planned, exercises: exercise({ distanceM: 100_001 }) })).toBe(false);
    expect(valid({ ...planned, exercises: exercise({ weightKg: '75' }) })).toBe(false);
  });

  it('AC-002, AC-003: a plan up to a year ahead; other trainings at most until tomorrow', () => {
    expect(planDateProblem('2026-12-18', '2026-12-11')).toBeUndefined();
    expect(planDateProblem('2026-12-01', '2026-12-11')).toBeUndefined();
    expect(planDateProblem('2027-12-11', '2026-12-11')).toBeUndefined();
    expect(planDateProblem('2027-12-12', '2026-12-11')).toBe('Höchstens ein Jahr im Voraus');
  });
});

describe('WorkoutSchema: pictures of the Mitschrift (spec 0135)', () => {
  const photo = (n: number, household = uuid(2), id = uuid(1)) =>
    `${household}/workouts/${id}/${uuid(900 + n)}.jpg`;

  it('AC-036: up to 10 paths of this training, each once', () => {
    expect(valid({ capturePhotos: [photo(1), photo(2)] })).toBe(true);
    expect(valid({ capturePhotos: Array.from({ length: 10 }, (_, n) => photo(n)) })).toBe(true);
    expect(valid({ capturePhotos: Array.from({ length: 11 }, (_, n) => photo(n)) })).toBe(false);
    expect(valid({ capturePhotos: [photo(1), photo(1)] })).toBe(false);
  });

  it('AC-036: a path of another training or household, or of another shape, is refused', () => {
    expect(valid({ capturePhotos: [photo(1, uuid(99))] })).toBe(false);
    expect(valid({ capturePhotos: [photo(1, uuid(2), uuid(98))] })).toBe(false);
    expect(valid({ capturePhotos: [`${uuid(2)}/recipes/${uuid(1)}/${uuid(901)}.jpg`] })).toBe(
      false,
    );
    expect(valid({ capturePhotos: [photo(1).replace('.jpg', '.thumb.jpg')] })).toBe(false);
  });

  it('Entscheidung 14: a document without pictures stays valid', () => {
    expect(valid({})).toBe(true);
    expect(valid({ capturePhotos: [] })).toBe(true);
  });
});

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
    // Spec 0132: names have at most 60 characters, so a field of a newer version pads the size.
    const padded = (length: number) =>
      exercises(50).map((exercise) => ({ ...exercise, pad: 'x'.repeat(length) }));
    expect(valid({ exercises: padded(1400) })).toBe(false);
    // As jsonb text an exercise padded by k characters is k + 166 bytes (the spaces jsonb writes
    // after ':' and ',' count): 50 × 1,266 bytes is about 62 KB, 50 × 1,366 over 64 KB.
    expect(valid({ exercises: padded(1100) })).toBe(true);
    expect(valid({ exercises: padded(1200) })).toBe(false);
    // Exactly at the limit: 50 × 1,308 + 100 + 11 ("Oberkörper") + 25 = 65,536 bytes, as the
    // boundary document of supabase/tests/workouts.test.sql (which pads the name instead).
    const atLimit = { exercises: padded(1142) };
    expect(valid({ ...atLimit, note: 'x'.repeat(25) })).toBe(true);
    expect(valid({ ...atLimit, note: 'x'.repeat(26) })).toBe(false);
    // The Mitschrift counts as well.
    expect(valid({ ...atLimit, note: 'x'.repeat(20), capture: 'x'.repeat(5) })).toBe(true);
    expect(valid({ ...atLimit, note: 'x'.repeat(20), capture: 'x'.repeat(6) })).toBe(false);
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

  it('spec 0140, AC-032: a planned training is not a sport used last', () => {
    const planned = {
      ...at(1, '2026-12-20', '2026-12-10T10:00:00.000Z', 'tennis'),
      status: 'planned' as const,
    };
    const list = [planned, at(2, '2026-12-08', '2026-12-08T10:00:00.000Z', 'running')];
    expect(recentSportKeys(list, 1)).toEqual(['running']);
  });

  it('AC-011: a key this version does not know is no quick start chip', () => {
    const list = [at(1, '2026-12-09', '2026-12-09T10:00:00.000Z', 'padel')];
    expect(recentSportKeys(list)).toEqual(['strength', 'cardio', 'functional']);
  });
});

describe('WorkoutSchema with group and origin (spec 0143)', () => {
  it('AC-001: a group and an origin are taken; absent or null is none', () => {
    expect(valid({ groupId: uuid(50), copiedFromId: uuid(51) })).toBe(true);
    expect(valid({ groupId: null, copiedFromId: null })).toBe(true);
    expect(valid({})).toBe(true);
    const parsed = WorkoutSchema.parse({ ...workout, groupId: uuid(50), copiedFromId: uuid(51) });
    expect([parsed.groupId, parsed.copiedFromId]).toEqual([uuid(50), uuid(51)]);
  });

  it('AC-003: a group as number, an origin that is no uuid, or the own id as origin are refused', () => {
    expect(valid({ groupId: 5 })).toBe(false);
    expect(valid({ copiedFromId: 'abc' })).toBe(false);
    expect(valid({ copiedFromId: workout.id })).toBe(false);
  });
});

describe('laterEditedAt (spec 0201, REQ-004, SC11-06)', () => {
  it('AC-011: a clock behind the shown state gives the shown state + 1 ms', () => {
    expect(laterEditedAt('2026-11-20T10:00:02.000Z', '2026-11-20T10:00:05.000Z')).toBe(
      '2026-11-20T10:00:05.001Z',
    );
    // The server's microseconds count: still after them.
    expect(laterEditedAt('2026-11-20T10:00:02.000Z', '2026-11-20T10:00:05.000700+00:00')).toBe(
      '2026-11-20T10:00:05.001Z',
    );
  });

  it('AC-011: the same time as the shown state is not later', () => {
    expect(laterEditedAt('2026-11-20T10:00:05.000Z', '2026-11-20T10:00:05.000Z')).toBe(
      '2026-11-20T10:00:05.001Z',
    );
  });

  it('AC-012: a clock after the shown state, or nothing shown, keeps the clock', () => {
    expect(laterEditedAt('2026-11-20T10:00:09.000Z', '2026-11-20T10:00:05.000Z')).toBe(
      '2026-11-20T10:00:09.000Z',
    );
    expect(laterEditedAt('2026-11-20T10:00:09.000Z', undefined)).toBe('2026-11-20T10:00:09.000Z');
  });
});
