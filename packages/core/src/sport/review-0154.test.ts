import { describe, expect, it } from 'vitest';

import type { Exercise } from '../sport-catalog';
import { WorkoutSetSchema, type Workout, type WorkoutExercise, type WorkoutSet } from '../workouts';
import {
  applyCaptureReading,
  captureAiPart,
  capturePlaceholder,
  parseCaptureLine,
  readCaptureLocally,
} from './capture';
import { exercisePickerView } from './exercise-choices';
import { tickTimedSet } from './interval-timer';
import { planExercises } from './plan';
import { exerciseSessions } from './progress';
import {
  addExerciseFromLastTime,
  addNextSet,
  allAsPlanned,
  bestSetId,
  completeSet,
  enterSetValue,
  lastTimeCell,
  lastTimeDay,
  lastTimeOf,
  putBackSet,
  setPlan,
} from './training';

// Spec 0154: the review fixes of the training page and the Mitschrift in core.

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const HOUSEHOLD = uuid(1);
const ENRICO = uuid(2);
const DIPS = uuid(501);
const PLANK = uuid(502);
const PULL = uuid(503);
const NOW = '2026-12-11T18:00:00.000Z';
const TODAY = '2026-12-11';

let counter = 3000;
const newId = () => uuid((counter += 1));

const done = (values: Partial<WorkoutSet>, n: number): WorkoutSet => ({
  id: uuid(2000 + n),
  doneAt: '2026-12-10T17:00:00.000Z',
  ...values,
});

const exercise = (
  n: number,
  exerciseId: string,
  name: string,
  logType: string,
  sets: WorkoutSet[],
): WorkoutExercise => ({ id: uuid(1000 + n), exerciseId, name, logType, sets });

const workout = (n: number, date: string, exercises: WorkoutExercise[]): Workout => ({
  id: uuid(100 + n),
  householdId: HOUSEHOLD,
  memberId: ENRICO,
  sportKey: 'strength',
  name: null,
  date,
  status: 'done',
  durationS: null,
  note: null,
  capture: null,
  exercises,
  editedAt: `${date}T18:00:00.000Z`,
  planEntryId: null,
  seriesId: null,
  occurrenceDate: null,
});

const yesterday = workout(1, '2026-12-10', [
  exercise(
    1,
    DIPS,
    'Dips',
    'reps',
    [10, 10, 10, 12, 12].map((reps, i) => done({ reps }, i)),
  ),
  exercise(2, PULL, 'Klimmzüge', 'reps', [
    done({ reps: 8, weightKg: 25, unsure: 'weightKg' }, 10),
    done({ reps: 8, weightKg: 15 }, 11),
  ]),
]);
const today = workout(2, TODAY, []);

describe('REQ-003 (R-05): Übung kommt mit den Sätzen vom letzten Mal', () => {
  it('AC-003: Dips mit fünf offenen Sätzen 10, 10, 10, 12, 12', () => {
    const next = addExerciseFromLastTime(
      today,
      { exerciseId: DIPS, name: 'Dips', logType: 'reps' },
      [yesterday, today],
      newId,
    );
    const added = next.exercises[0]!;
    expect(added.name).toBe('Dips');
    expect(added.sets.map((set) => set.reps)).toEqual([10, 10, 10, 12, 12]);
    expect(added.sets.every((set) => set.doneAt === undefined)).toBe(true);
    expect(new Set(added.sets.map((set) => set.id)).size).toBe(5);
  });

  it('AC-004: ohne letztes Mal ein leerer offener Satz', () => {
    const next = addExerciseFromLastTime(
      today,
      { exerciseId: uuid(599), name: 'Hip Thrust', logType: 'weight_reps' },
      [yesterday, today],
      newId,
    );
    expect(next.exercises[0]!.sets).toHaveLength(1);
    expect(Object.keys(next.exercises[0]!.sets[0]!)).toEqual(['id']);
  });

  it('a value read unsure last time is left empty, the sure ones stay (Entscheidung 5)', () => {
    const next = addExerciseFromLastTime(
      today,
      { exerciseId: PULL, name: 'Klimmzüge', logType: 'reps' },
      [yesterday, today],
      newId,
    );
    const sets = next.exercises[0]!.sets;
    expect(sets.map((set) => [set.reps, set.weightKg])).toEqual([
      [8, undefined],
      [8, 15],
    ]);
    expect(sets.some((set) => set.unsure !== undefined)).toBe(false);
  });

  it('a full training stays as it is', () => {
    const full = {
      ...today,
      exercises: Array.from({ length: 50 }, (_, i) =>
        exercise(i + 100, uuid(700 + i), `Ü${i}`, 'reps', []),
      ),
    };
    expect(
      addExerciseFromLastTime(full, { exerciseId: DIPS, name: 'Dips', logType: 'reps' }, [], newId),
    ).toBe(full);
  });

  it('„+ Satz“ from „Letztes Mal“ leaves an unsure value empty', () => {
    const pull = exercise(5, PULL, 'Klimmzüge', 'reps', []);
    const current = { ...today, exercises: [pull] };
    const lastTime = lastTimeOf([yesterday, current], current, pull);
    const next = addNextSet(current, pull.id, uuid(4000), lastTime);
    expect(next.exercises[0]!.sets[0]).toEqual({ id: uuid(4000), reps: 8 });
  });
});

describe('REQ-004 (R-06): Zeitsätze', () => {
  const plank = exercise(6, PLANK, 'Plank', 'time', [{ id: uuid(2100) }]);
  const current = { ...today, exercises: [plank] };

  it('AC-005: eine getippte Zeit hakt einen Zeitsatz nicht ab', () => {
    const next = enterSetValue(current, plank.id, uuid(2100), 'durationS', 60, {
      now: NOW,
      today: TODAY,
    });
    expect(next.exercises[0]!.sets[0]).toEqual({ id: uuid(2100), durationS: 60 });
  });

  it('AC-006: „Rückgängig“ stellt den Satz wie vorher her, sonst nichts', () => {
    const before: WorkoutSet = { id: uuid(2100), durationS: 60 };
    const stopped = {
      ...current,
      name: 'später geändert',
      exercises: [{ ...plank, sets: [{ id: uuid(2100), durationS: 2, doneAt: NOW }] }],
    };
    const back = putBackSet(stopped, plank.id, before);
    expect(back.exercises[0]!.sets[0]).toEqual(before);
    expect(back.name).toBe('später geändert');
    expect(putBackSet(current, uuid(9999), before)).toBe(current);
  });
});

describe('REQ-007 (R-29.2): „Zuletzt am …“', () => {
  it('AC-010: nur der Tag', () => {
    const dips = exercise(7, DIPS, 'Dips', 'reps', []);
    const lastTime = lastTimeOf([yesterday], { ...today, exercises: [dips] }, dips)!;
    expect(lastTimeDay(lastTime, TODAY)).toBe('Zuletzt am Do 10.12.');
  });
});

describe('REQ-008 (R-08): unsichere Werte zählen nicht', () => {
  const pullToday = exercise(8, PULL, 'Klimmzüge', 'weight_reps', [
    { id: uuid(2200), reps: 8, weightKg: 20, doneAt: NOW },
  ]);
  const current = { ...today, exercises: [pullToday] };

  it('AC-011: heute 8 × 20 kg ist ein Bestwert, weil 25 kg gestern gelb war', () => {
    expect(bestSetId([yesterday, current], current, pullToday)).toBe(uuid(2200));
  });

  it('AC-011: „Zuletzt“ zeigt den gelben Wert mit „?“', () => {
    const lastTime = lastTimeOf([yesterday, current], current, pullToday)!;
    expect(lastTimeCell(lastTime.sets[0]!, 'reps')).toEqual({
      text: '8 × 25 ?',
      label: 'Letztes Mal 8 × 25, unsicher',
    });
    expect(lastTimeCell(lastTime.sets[1]!, 'reps')).toEqual({
      text: '8 × 15',
      label: 'Letztes Mal 8 × 15',
    });
    expect(lastTimeCell(undefined, 'reps')).toEqual({ text: '–', label: 'Letztes Mal nichts' });
  });

  it('an unsure set is no Bestwert in „Fortschritt“ while a sure one is there', () => {
    const sessions = exerciseSessions([yesterday], `id:${PULL}`, [ENRICO], '2026-01-01');
    expect(sessions[0]!.best.weightKg).toBe(15);
  });
});

describe('REQ-013 (R-18): „im Training“ und „Ausgewählt“', () => {
  const catalog: Exercise[] = [
    { id: DIPS, name: 'Dips', aliases: [], bodyParts: ['chest'], logType: 'reps' },
    { id: PULL, name: 'Klimmzüge', aliases: [], bodyParts: ['back'], logType: 'reps' },
  ];

  it('AC-016: eine Übung im Training trägt „im Training“', () => {
    const view = exercisePickerView({
      exercises: catalog,
      recent: [],
      query: '',
      taken: [exercise(9, DIPS, 'Dips', 'reps', [])],
    });
    const rows = view.sections.flatMap((section) => section.rows);
    expect(rows.find((row) => row.key === DIPS)?.taken).toBe(true);
    expect(rows.find((row) => row.key === PULL)?.taken).toBeUndefined();
  });

  // Spec 0200, REQ-004: „Ausgewählt“ now follows the hits.
  it('AC-017: beim Suchen stehen gewählte Übungen ohne Treffer unter „Ausgewählt“', () => {
    const view = exercisePickerView({
      exercises: catalog,
      recent: [],
      query: 'Klimm',
      selected: [DIPS, PULL],
    });
    expect(
      view.sections.map((section) => [section.key, section.rows.map((row) => row.key)]),
    ).toEqual([
      ['hits', [PULL]],
      ['chosen', [DIPS]],
    ]);
    expect(view.sections[1]!.label).toBe('Ausgewählt');
  });

  it('AC-017: eine Übung aus „Zuletzt“ steht unter „Ausgewählt“ nur einmal', () => {
    const view = exercisePickerView({
      exercises: catalog,
      recent: [{ exerciseId: DIPS, name: 'Dips', logType: 'reps' }],
      query: 'Klimm',
      selected: [DIPS],
    });
    expect(view.sections.at(-1)!.rows.map((row) => row.key)).toEqual([DIPS]);
  });
});

describe('REQ-016 (R-11): Mitschrift', () => {
  it('AC-021: „Dips 10, 10, 8“ sind drei Sätze ohne KI', () => {
    expect(parseCaptureLine('Dips 10, 10, 8')?.sets.map((set) => set.values)).toEqual([
      { reps: 10 },
      { reps: 10 },
      { reps: 8 },
    ]);
    // A single bare number stays unread: it may be a weight.
    expect(parseCaptureLine('Dips 10')).toBeUndefined();
  });

  it('AC-022: braucht eine Zeile die KI, bekommt sie den ganzen Text', () => {
    const lines = ['Bankdrücken 1x8 60', 'letzter Satz war schwer'];
    const local = readCaptureLocally(lines, [], [], { form: 'exercises', sportKey: 'strength' });
    const part = captureAiPart(lines, local, 'exercises');
    expect(part.lines).toEqual(lines);
    expect(part.base.exercises).toEqual([]);
    expect(part.fallback).toBe(local.reading);
  });

  it('AC-022: der ganze Text auch bei Strecke (0232, Entscheidung 11), nichts ohne Rest', () => {
    const lines = ['5,2 km 28:30', 'schön war es'];
    const local = readCaptureLocally(lines, [], [], { form: 'track', sportKey: 'running' });
    expect(captureAiPart(lines, local, 'track').lines).toEqual(lines);
    const read = readCaptureLocally(['Dips 3x10'], [], [], {
      form: 'exercises',
      sportKey: 'strength',
    });
    expect(captureAiPart(['Dips 3x10'], read, 'exercises').lines).toEqual([]);
  });
});

describe('spec 0154, REQ-014: the placeholder of the Mitschrift fits one line (R-37, R-07)', () => {
  it('AC-018: short examples, „Für Nadja: …“ with a shorter one still', () => {
    expect(capturePlaceholder('exercises')).toBe('z. B. Bankdrücken 8x60');
    expect(capturePlaceholder('exercises', 'Nadja')).toBe('Für Nadja: Dips 3x10');
    expect(capturePlaceholder('track', 'Nadja')).toBe('Für Nadja: 5 km 28:30');
    expect(capturePlaceholder('routes', 'Nadja')).toBe('Für Nadja: gelb top');
    expect(capturePlaceholder('note', 'Nadja')).toBe('Für Nadja: 90 min');
    for (const form of ['exercises', 'track', 'routes', 'note'] as const) {
      expect(capturePlaceholder(form).length).toBeLessThanOrEqual(26);
    }
  });
});

describe('REQ-017 (R-42): kein Haken, Plan statt Zuletzt', () => {
  const BENCH = uuid(504);
  const at = { now: NOW, today: TODAY };
  const open = (n: number, values: Partial<WorkoutSet>): WorkoutSet => ({
    id: uuid(2200 + n),
    ...values,
  });
  const bench = exercise(8, BENCH, 'Bankdrücken', 'weight_reps', [
    done({ reps: 10, weightKg: 20, planReps: 10, planWeightKg: 20 }, 200),
    done({ reps: 7, weightKg: 52.5, planReps: 8, planWeightKg: 52.5 }, 201),
    open(3, { reps: 8, weightKg: 82.5 }),
    open(4, { reps: 8, weightKg: 87.5 }),
    open(5, {}),
  ]);
  const training = { ...today, exercises: [bench] };
  const setOf = (next: Workout, n: number) =>
    next.exercises[0]!.sets.find((set) => set.id === uuid(2200 + n))!;

  it('AC-024: the plan of an open set is its values, of a done one what it had while open', () => {
    expect(setPlan(bench.sets[2]!)).toEqual({ reps: 8, weightKg: 82.5 });
    expect(setPlan(bench.sets[1]!)).toEqual({ reps: 8, weightKg: 52.5 });
    expect(setPlan(bench.sets[4]!)).toBeUndefined();
    expect(setPlan(done({ reps: 5 }, 202))).toBeUndefined();
  });

  it('AC-025: entering a value makes the set done and keeps its plan', () => {
    const next = enterSetValue(training, bench.id, uuid(2203), 'reps', 7, at);
    expect(setOf(next, 3)).toEqual({
      id: uuid(2203),
      reps: 7,
      weightKg: 82.5,
      planReps: 8,
      planWeightKg: 82.5,
      doneAt: NOW,
    });
  });

  it('AC-025: entering the planned value itself makes the set done as well', () => {
    const next = enterSetValue(training, bench.id, uuid(2203), 'reps', 8, at);
    expect(setOf(next, 3)).toMatchObject({ reps: 8, planReps: 8, doneAt: NOW });
  });

  it('AC-025: an open set without a plan gets no plan when it is done', () => {
    const next = enterSetValue(training, bench.id, uuid(2205), 'reps', 6, at);
    expect(setOf(next, 5)).toEqual({ id: uuid(2205), reps: 6, doneAt: NOW });
  });

  it('AC-025: changing a done set keeps the plan it had', () => {
    const next = enterSetValue(training, bench.id, uuid(2201), 'reps', 6, at);
    expect(setOf(next, 1)).toEqual({ ...bench.sets[1], reps: 6 });
  });

  it('AC-026: tapping the plan takes it over as done', () => {
    const next = completeSet(training, bench.id, uuid(2204), undefined, NOW);
    expect(setOf(next, 4)).toEqual({
      id: uuid(2204),
      reps: 8,
      weightKg: 87.5,
      planReps: 8,
      planWeightKg: 87.5,
      doneAt: NOW,
    });
  });

  it('AC-027: tapping „Zuletzt“ takes those values over as done, without a plan', () => {
    const next = completeSet(training, bench.id, uuid(2205), { reps: 7, weightKg: 15 }, NOW);
    expect(setOf(next, 5)).toEqual({ id: uuid(2205), reps: 7, weightKg: 15, doneAt: NOW });
    // A done set stays as it is.
    expect(completeSet(training, bench.id, uuid(2201), undefined, NOW)).toBe(training);
  });

  it('AC-028: „Alle wie geplant“ makes the open sets with a plan done, the rest stays open', () => {
    const next = allAsPlanned(training, bench.id, NOW);
    expect(setOf(next, 3)).toMatchObject({ reps: 8, weightKg: 82.5, planReps: 8, doneAt: NOW });
    expect(setOf(next, 4)).toMatchObject({ reps: 8, weightKg: 87.5, planWeightKg: 87.5 });
    expect(setOf(next, 5)).toEqual({ id: uuid(2205) });
    expect(setOf(next, 1)).toEqual(bench.sets[1]);
  });

  it('AC-030: emptying a done set opens it again with its plan', () => {
    const half = enterSetValue(training, bench.id, uuid(2201), 'reps', undefined, at);
    expect(setOf(half, 1)).toMatchObject({ weightKg: 52.5, planReps: 8 });
    const empty = enterSetValue(half, bench.id, uuid(2201), 'weightKg', undefined, at);
    expect(setOf(empty, 1)).toEqual({ id: uuid(2201), reps: 8, weightKg: 52.5 });
    // Without a plan it is open and empty.
    const plain = { ...training, exercises: [{ ...bench, sets: [done({ reps: 5 }, 203)] }] };
    const cleared = enterSetValue(plain, bench.id, uuid(2203), 'reps', undefined, at);
    expect(cleared.exercises[0]!.sets[0]).toEqual({ id: uuid(2203) });
  });

  it('AC-031: in a training after today typing changes the plan and makes nothing done', () => {
    const plan = { ...training, date: '2026-12-15' };
    const next = enterSetValue(plan, bench.id, uuid(2203), 'weightKg', 90, at);
    expect(setOf(next, 3)).toEqual({ id: uuid(2203), reps: 8, weightKg: 90 });
  });

  it('AC-032: the Mitschrift fills an open set and keeps its plan', () => {
    const reading = {
      lines: ['Bankdrücken 7x82,5'],
      photos: 0,
      exercises: [
        {
          typed: 'Bankdrücken',
          origin: 'local' as const,
          kind: 'known' as const,
          choice: { exerciseId: BENCH, name: 'Bankdrücken', logType: 'weight_reps' as const },
          sets: [{ values: { reps: 7, weightKg: 82.5 } }],
        },
      ],
    };
    const next = applyCaptureReading(training, reading, { newId, now: NOW, today: TODAY }).workout;
    expect(setOf(next, 3)).toEqual({
      id: uuid(2203),
      reps: 7,
      weightKg: 82.5,
      planReps: 8,
      planWeightKg: 82.5,
      doneAt: NOW,
    });
  });

  it('AC-033: a copy takes the values as the plan, never the old plan', () => {
    const [copy] = planExercises([bench], newId);
    expect(copy!.sets[1]).toEqual({ id: expect.any(String), reps: 7, weightKg: 52.5 });
  });

  it('▶ stopped early keeps the planned time as the plan', () => {
    const plank = exercise(9, PLANK, 'Plank', 'time', [open(6, { durationS: 60 })]);
    const next = tickTimedSet(
      { ...today, exercises: [plank] },
      { workoutId: today.id, exerciseId: plank.id, setId: uuid(2206) },
      NOW,
      2,
    );
    expect(next.exercises[0]!.sets[0]).toEqual({
      id: uuid(2206),
      durationS: 2,
      planDurationS: 60,
      doneAt: NOW,
    });
  });

  it('the plan values are read tolerantly: one that cannot be read is dropped, the set stays', () => {
    const set = WorkoutSetSchema.parse({
      id: uuid(2207),
      reps: 5,
      planReps: 'acht',
      planWeightKg: 60,
    });
    expect(set).toEqual({ id: uuid(2207), reps: 5, planWeightKg: 60 });
    expect(WorkoutSetSchema.safeParse({ id: uuid(2207), planReps: 5000 }).data).toEqual({
      id: uuid(2207),
    });
  });
});
