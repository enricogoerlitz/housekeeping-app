import { describe, expect, it } from 'vitest';

import type { Workout, WorkoutExercise, WorkoutSet } from '../workouts';
import { addExercise, addSet, updateSet } from './training';
import {
  copyWorkoutFor,
  followPlan,
  groupExerciseCards,
  workoutGroupKey,
  groupPartners,
  joinGroup,
  otherMembers,
  togetherCandidates,
  sameStructure,
} from './together';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ENRICO = uuid(1);
const NADJA = uuid(2);
const HOME = uuid(3);

let next = 5000;
const newId = () => uuid(next++);

const set = (values: Partial<WorkoutSet>, n: number): WorkoutSet => ({ id: uuid(n), ...values });
const exercise = (
  n: number,
  name: string,
  sets: WorkoutSet[],
  more: Partial<WorkoutExercise> = {},
): WorkoutExercise => ({ id: uuid(n), name, logType: 'weight_reps', sets, ...more });

const training = (n: number, memberId: string, change: Partial<Workout> = {}): Workout => ({
  id: uuid(n),
  householdId: HOME,
  memberId,
  sportKey: 'strength',
  name: 'Oberkörper',
  date: '2026-12-18',
  status: 'planned',
  durationS: null,
  note: null,
  capture: null,
  exercises: [],
  editedAt: '2026-12-11T10:00:00.000Z',
  planEntryId: null,
  seriesId: null,
  occurrenceDate: null,
  ...change,
});

const done = (n: number, memberId: string, date: string, exercises: WorkoutExercise[]) =>
  training(n, memberId, {
    status: 'done',
    date,
    durationS: 3600,
    exercises,
  });

const ticked = (values: Partial<WorkoutSet>, n: number) =>
  set({ ...values, doneAt: '2026-12-01T17:10:00.000Z' }, n);

// Enrico's planned Bankdrücken 3 × 8 × 75 and Latzug 3 × 12 × 57,5 (open sets).
const enricosPlan = training(10, ENRICO, {
  planEntryId: uuid(90),
  exercises: [
    exercise(
      11,
      'Bankdrücken',
      [100, 101, 102].map((n) => set({ reps: 8, weightKg: 75 }, n)),
      { exerciseId: uuid(80) },
    ),
    exercise(
      12,
      'Latzug',
      [103, 104, 105].map((n) => set({ reps: 12, weightKg: 57.5 }, n)),
    ),
  ],
});

// Nadja's last Bankdrücken: 10 × 30, 10 × 35.
const nadjasHistory = [
  done(20, NADJA, '2026-12-01', [
    exercise(
      21,
      'Bankdrücken',
      [ticked({ reps: 10, weightKg: 30 }, 200), ticked({ reps: 10, weightKg: 35 }, 201)],
      {
        exerciseId: uuid(80),
      },
    ),
  ]),
  // An older one with other weights: not the last time.
  done(22, NADJA, '2026-11-20', [
    exercise(23, 'Bankdrücken', [ticked({ reps: 10, weightKg: 20 }, 202)], {
      exerciseId: uuid(80),
    }),
  ]),
];

const copyFor = (source: Workout, change: Partial<Parameters<typeof copyWorkoutFor>[0]> = {}) =>
  copyWorkoutFor({
    source,
    memberId: NADJA,
    workouts: [source, ...nadjasHistory],
    id: uuid(30),
    date: source.date,
    now: '2026-12-11T12:00:00.000Z',
    newId,
    ...change,
  });

describe('copyWorkoutFor (REQ-002)', () => {
  it('AC-007: Nadja gets the same sets as open sets with her weights, set by set', () => {
    const copy = copyFor(enricosPlan);
    const bench = copy.exercises[0]!;
    expect(bench).toMatchObject({
      name: 'Bankdrücken',
      exerciseId: uuid(80),
      logType: 'weight_reps',
    });
    expect(bench.sets.map((s) => [s.reps, s.weightKg])).toEqual([
      [8, 30],
      [8, 35],
      [8, 35],
    ]);
    expect(bench.sets.every((s) => s.doneAt === undefined)).toBe(true);
    expect(copy).toMatchObject({
      memberId: NADJA,
      status: 'planned',
      copiedFromId: enricosPlan.id,
      date: '2026-12-18',
      planEntryId: uuid(90),
    });
    // New ids for exercises and sets.
    expect(bench.id).not.toBe(enricosPlan.exercises[0]!.id);
    expect(bench.sets[0]!.id).not.toBe(enricosPlan.exercises[0]!.sets[0]!.id);
  });

  it('AC-008: an exercise she never did keeps the reps and leaves the weight open', () => {
    const lat = copyFor(enricosPlan).exercises[1]!;
    expect(lat.sets.map((s) => [s.reps, s.weightKg])).toEqual([
      [12, undefined],
      [12, undefined],
      [12, undefined],
    ]);
  });

  it('AC-009: ticked and open sets give their values as open sets; note, Mitschrift and Strecke stay behind', () => {
    const finished = training(40, ENRICO, {
      status: 'done',
      date: '2026-12-10',
      durationS: 3600,
      note: 'Schulter ok',
      capture: 'bank 8 75',
      track: null,
      capturePhotos: [],
      exercises: [
        exercise(
          41,
          'Sit-ups',
          [ticked({ reps: 20 }, 400), set({ reps: 25 }, 401), set({ reps: 15, attempts: 2 }, 402)],
          { logType: 'reps' },
        ),
      ],
    });
    const copy = copyFor(finished, { date: '2026-12-11' });
    expect(copy.exercises[0]!.sets.map((s) => s.reps)).toEqual([20, 25, 15]);
    expect(copy.exercises[0]!.sets.every((s) => s.doneAt === undefined)).toBe(true);
    expect([copy.note, copy.capture, copy.capturePhotos, copy.track]).toEqual([
      null,
      null,
      undefined,
      null,
    ]);
  });

  it('AC-009 with spec 0144: the Routen come along as open routes to try (no attempts, no result)', () => {
    const boulder = training(42, ENRICO, {
      sportKey: 'bouldering',
      routes: [
        { id: uuid(420), grade: '6A', color: 'blue', name: 'Dach', attempts: 3, result: 'top' },
        { id: uuid(421), attempts: 1 },
      ],
    });
    const copy = copyFor(boulder);
    expect(copy.routes?.map(({ id: _id, ...route }) => route)).toEqual([
      { grade: '6A', color: 'blue', name: 'Dach', attempts: 0 },
      { attempts: 0 },
    ]);
    expect(copy.routes?.[0]?.id).not.toBe(uuid(420));
    // A source whose Routen are unknown (absent) gives a copy without the key: the server keeps them.
    expect(copyFor(enricosPlan).routes).toBeUndefined();
  });

  it('REQ-003: another day leaves the Termin; the same day keeps it', () => {
    expect(copyFor(enricosPlan, { date: '2026-12-19' }).planEntryId).toBeNull();
    expect(copyFor(enricosPlan).planEntryId).toBe(uuid(90));
  });

  it('AC-011, AC-020: a copy for today in a group is planned with its values as open sets', () => {
    const copy = copyFor(enricosPlan, {
      date: '2026-12-18',
      now: '2026-12-18T17:00:00.000Z',
      groupId: uuid(70),
    });
    expect(copy).toMatchObject({ status: 'planned', groupId: uuid(70), durationS: null });
    expect(copy).not.toHaveProperty('startedAt');
    expect(copy.exercises[0]!.sets[0]).toMatchObject({ reps: 8, weightKg: 30 });
    expect(copy.exercises[0]!.sets[0]!.doneAt).toBeUndefined();
  });

  it('spec 0148: an exercise keeps „Zusatzgewicht“, the Notiz and the tick stay behind', () => {
    const source = training(43, ENRICO, {
      exercises: [
        exercise(44, 'Klimmzug', [ticked({ reps: 8, weightKg: 10, note: 'zäh' }, 440)], {
          logType: 'weight_reps',
          addedWeight: true,
          note: 'Griff weit',
        }),
      ],
    });
    const copied = copyFor(source).exercises[0]!;
    expect(copied.addedWeight).toBe(true);
    expect(copied).not.toHaveProperty('note');
    expect(copied.sets[0]).not.toHaveProperty('note');
    expect(copied.sets[0]!.doneAt).toBeUndefined();
  });
});

describe('groups (REQ-006)', () => {
  it('AC-022, Entscheidung 16: joining changes only my training: her group, else her id', () => {
    const mine = training(50, ENRICO, { status: 'planned' });
    const hers = training(51, NADJA, { status: 'planned' });
    expect(joinGroup(mine, hers).groupId).toBe(hers.id);
    expect(groupPartners(joinGroup(mine, hers), [hers]).map((w) => w.id)).toEqual([hers.id]);
    expect(groupPartners(hers, [joinGroup(mine, hers)]).map((w) => w.id)).toEqual([mine.id]);
    const grouped = { ...hers, groupId: uuid(72) };
    expect(joinGroup(mine, grouped).groupId).toBe(uuid(72));
    // Already together: the same object (nothing to save).
    const together = { ...mine, groupId: uuid(72) };
    expect(joinGroup(together, grouped)).toBe(together);
    expect(workoutGroupKey(hers)).toBe(hers.id);
    expect(workoutGroupKey(grouped)).toBe(uuid(72));
  });

  it('REQ-006: „Gemeinsam trainieren“ offers who is not yet there, never at a finished one', () => {
    const members = [ENRICO, NADJA, uuid(60)];
    const mine = training(53, ENRICO, { status: 'planned', groupId: uuid(73) });
    const hers = training(54, NADJA, { status: 'planned', groupId: uuid(73) });
    expect(togetherCandidates(mine, [mine, hers], members)).toEqual([uuid(60)]);
    expect(togetherCandidates(mine, [mine], members)).toEqual([NADJA, uuid(60)]);
    expect(togetherCandidates({ ...mine, status: 'done' }, [mine], members)).toEqual([]);
    expect(togetherCandidates({ ...mine, memberId: null }, [mine], members)).toEqual([]);
    expect(togetherCandidates(mine, [mine], [ENRICO])).toEqual([]);
  });

  it('REQ-006: the partners are the other trainings of the group', () => {
    const mine = training(50, ENRICO, { groupId: uuid(70) });
    const hers = training(51, NADJA, { groupId: uuid(70) });
    const alone = training(52, NADJA);
    expect(groupPartners(mine, [mine, hers, alone]).map((w) => w.id)).toEqual([hers.id]);
    expect(groupPartners(alone, [mine, hers, alone])).toEqual([]);
    // A copy in the group of a training without one: its id is the group (Entscheidung 16).
    const copy = training(55, ENRICO, { groupId: alone.id });
    expect(groupPartners(alone, [mine, hers, alone, copy]).map((w) => w.id)).toEqual([copy.id]);
  });

  it('AC-016: „Auch für“ offers every other member of the household', () => {
    expect(otherMembers([ENRICO, NADJA, uuid(9)], NADJA)).toEqual([ENRICO, uuid(9)]);
    expect(otherMembers([ENRICO], ENRICO)).toEqual([]);
  });
});

describe('followPlan (REQ-005)', () => {
  const empty = training(60, ENRICO, { groupId: uuid(70) });
  const hersEmpty = training(61, NADJA, { groupId: uuid(70), copiedFromId: empty.id });
  const history = nadjasHistory;
  const follow = (before: Workout, after: Workout, follower: Workout) =>
    followPlan({ before, after, follower, workouts: history, newId });

  it('AC-017: an exercise added to my plan comes into hers with her weights', () => {
    const withBench = addExercise(
      empty,
      { exerciseId: uuid(80), name: 'Bankdrücken', logType: 'weight_reps' },
      uuid(62),
    );
    const first = follow(empty, withBench, hersEmpty);
    expect(first?.exercises.map((e) => e.name)).toEqual(['Bankdrücken']);
    const withSet = addSet(withBench, uuid(62), uuid(63), { reps: 8, weightKg: 75 });
    const second = follow(withBench, withSet, first!);
    expect(second?.exercises[0]!.sets.map((s) => [s.reps, s.weightKg])).toEqual([[8, 30]]);
    // Her exercise keeps its id.
    expect(second?.exercises[0]!.id).toBe(first?.exercises[0]!.id);
  });

  it('AC-018: her own weight stays, a new set takes her previous weight', () => {
    const mine = training(60, ENRICO, {
      groupId: uuid(70),
      exercises: [
        exercise(62, 'Bankdrücken', [set({ reps: 8, weightKg: 75 }, 63)], {
          exerciseId: uuid(80),
        }),
      ],
    });
    const hers = training(61, NADJA, {
      groupId: uuid(70),
      copiedFromId: mine.id,
      exercises: [
        exercise(64, 'Bankdrücken', [set({ reps: 8, weightKg: 32.5 }, 65)], {
          exerciseId: uuid(80),
        }),
      ],
    });
    const more = addSet(mine, uuid(62), uuid(66), { reps: 8, weightKg: 75 });
    const followed = follow(mine, more, hers);
    expect(followed?.exercises[0]!.sets.map((s) => [s.id, s.reps, s.weightKg])).toEqual([
      [uuid(65), 8, 32.5],
      [expect.any(String), 8, 32.5],
    ]);
    // A changed build (not the weight) comes too; my weight never does.
    const changed = updateSet(mine, uuid(62), uuid(63), { reps: 10, weightKg: 80 });
    expect(follow(mine, changed, hers)?.exercises[0]!.sets[0]).toMatchObject({
      reps: 10,
      weightKg: 32.5,
    });
    // Only my weight changed: nothing to follow.
    expect(
      follow(mine, updateSet(mine, uuid(62), uuid(63), { reps: 8, weightKg: 80 }), hers),
    ).toBeUndefined();
  });

  it('AC-019: a plan she rebuilt stays as it is; mine never follows hers', () => {
    const hersRebuilt = addExercise(
      hersEmpty,
      { name: 'Hip Thrust', logType: 'weight_reps' },
      uuid(67),
    );
    const withBench = addExercise(empty, { name: 'Bankdrücken', logType: 'weight_reps' }, uuid(62));
    expect(follow(empty, withBench, hersRebuilt)).toBeUndefined();
    // The original is no copy of hers.
    expect(follow(hersEmpty, hersRebuilt, empty)).toBeUndefined();
  });

  it('REQ-005: only while both are planned, in the same group', () => {
    const withBench = addExercise(empty, { name: 'Bankdrücken', logType: 'weight_reps' }, uuid(62));
    expect(
      follow(empty, withBench, {
        ...hersEmpty,
        status: 'done',
      }),
    ).toBeUndefined();
    expect(follow(empty, { ...withBench, status: 'done' }, hersEmpty)).toBeUndefined();
    expect(follow(empty, withBench, { ...hersEmpty, groupId: uuid(79) })).toBeUndefined();
    // Entscheidung 16: my plan without a group of its own, hers in the group of its id.
    const plain = { ...empty, groupId: undefined };
    const hersOfPlain = { ...hersEmpty, groupId: plain.id };
    const plainWithBench = { ...withBench, groupId: undefined };
    expect(follow(plain, plainWithBench, hersOfPlain)?.exercises).toHaveLength(1);
  });

  it('sameStructure: same exercises, set counts and values but the weight', () => {
    const a = training(1, ENRICO, {
      exercises: [exercise(2, 'Bank', [set({ reps: 8, weightKg: 75 }, 3)])],
    });
    const b = training(4, NADJA, { exercises: [exercise(5, 'bank', [set({ reps: 8 }, 6)])] });
    expect(sameStructure(a, b)).toBe(true);
    expect(
      sameStructure(a, { ...b, exercises: [exercise(5, 'Bank', [set({ reps: 9 }, 6)])] }),
    ).toBe(false);
    expect(sameStructure(a, { ...b, exercises: [] })).toBe(false);
  });
});

describe('the Trainingsmodus of several people (REQ-007)', () => {
  it('AC-023: one card per exercise with a row per person, „nur Nadja“ for hers alone', () => {
    const mine = training(1, ENRICO, {
      exercises: [
        exercise(2, 'Bankdrücken', [], { exerciseId: uuid(80) }),
        exercise(3, 'Latzug', []),
      ],
    });
    const hers = training(4, NADJA, {
      exercises: [
        exercise(5, 'Hip Thrust', []),
        exercise(6, 'Bankdrücken', [], { exerciseId: uuid(80) }),
      ],
    });
    const cards = groupExerciseCards([mine, hers]);
    expect(
      cards.map((card) => [card.name, card.rows.map((row) => row.workout.memberId), card.only]),
    ).toEqual([
      ['Bankdrücken', [ENRICO, NADJA], undefined],
      ['Latzug', [ENRICO], ENRICO],
      ['Hip Thrust', [NADJA], NADJA],
    ]);
    // Alone: no „nur“.
    expect(groupExerciseCards([mine]).map((card) => card.only)).toEqual([undefined, undefined]);
  });
});
