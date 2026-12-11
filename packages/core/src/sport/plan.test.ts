import { describe, expect, it } from 'vitest';

import type { Exercise, Equipment } from '../sport-catalog';
import type { ActivitySeries } from '../types';
import { WorkoutSchema, type Workout, type WorkoutExercise, type WorkoutSet } from '../workouts';
import { weekNumbers } from './progress';
import {
  addTargetSet,
  adjustSuggestion,
  canAdjust,
  entryPrimaryAction,
  preferredPlanEntry,
  defaultProgressionStep,
  defaultStepLabel,
  exerciseOutcome,
  nextPlanDay,
  nextSeriesEntry,
  nextTargetValues,
  nextTimeSuggestions,
  planComparison,
  planNextWorkout,
  planWorkout,
  parseProgressionStep,
  progressionSettings,
  progressionStepProblem,
  reasonLabel,
  setTileLabel,
  startableWorkouts,
  startPlannedWorkout,
  suggestionLabel,
  targetValuesOf,
  upcomingWorkouts,
  updateTargets,
  type NextSuggestion,
} from './plan';
import { toggleSet, updateSet } from './training';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const HOUSEHOLD = uuid(1);
const ENRICO = uuid(2);
const NADJA = uuid(3);
const BENCH = uuid(500);
const SERIES = uuid(600);

let ids = 9000;
const newId = () => uuid((ids += 1));

const target = (n: number, reps: number, weightKg?: number): WorkoutSet => ({
  id: uuid(2000 + n),
  targetReps: reps,
  ...(weightKg === undefined ? {} : { targetWeightKg: weightKg }),
});
/** A Soll-Satz worked through: ticked with `reps` × `weightKg`. */
const worked = (
  n: number,
  goal: [number, number],
  actual: [number, number] | undefined,
): WorkoutSet => ({
  ...target(n, goal[0], goal[1]),
  reps: actual?.[0] ?? goal[0],
  weightKg: actual?.[1] ?? goal[1],
  ...(actual ? { doneAt: '2026-12-15T18:10:00.000Z' } : {}),
});
const extraSet = (n: number, reps: number, weightKg: number): WorkoutSet => ({
  id: uuid(2000 + n),
  reps,
  weightKg,
  doneAt: '2026-12-15T18:20:00.000Z',
});

const exercise = (
  n: number,
  sets: WorkoutSet[],
  values: Partial<WorkoutExercise> = {},
): WorkoutExercise => ({
  id: uuid(1000 + n),
  exerciseId: BENCH,
  name: 'Bankdrücken',
  logType: 'weight_reps',
  sets,
  ...values,
});

const workout = (n: number, values: Partial<Workout> = {}): Workout => ({
  id: uuid(100 + n),
  householdId: HOUSEHOLD,
  memberId: ENRICO,
  sportKey: 'strength',
  name: 'Oberkörper',
  date: '2026-12-15',
  status: 'done',
  startedAt: '2026-12-15T18:00:00.000Z',
  durationS: 3600,
  note: null,
  capture: null,
  exercises: [],
  editedAt: '2026-12-15T19:00:00.000Z',
  planEntryId: null,
  seriesId: null,
  occurrenceDate: null,
  ...values,
});

const planned = (values: Partial<Workout> = {}): Workout =>
  workout(50, {
    status: 'planned',
    startedAt: null,
    durationS: null,
    date: '2026-12-18',
    exercises: [exercise(1, [target(1, 8, 75), target(2, 8, 75), target(3, 8, 75)])],
    ...values,
  });

const catalog = (values: Partial<Exercise>): Exercise => ({
  id: BENCH,
  name: 'Bankdrücken',
  aliases: [],
  bodyParts: ['chest'],
  logType: 'weight_reps',
  ...values,
});

describe('planning by hand (REQ-002)', () => {
  it('AC-005: a planned training without start and duration, valid for the schema', () => {
    const plan = planWorkout({
      id: uuid(70),
      householdId: HOUSEHOLD,
      memberId: ENRICO,
      sportKey: 'strength',
      name: 'Oberkörper',
      date: '2026-12-12',
      now: '2026-12-11T10:00:00.000Z',
    });
    expect(plan).toMatchObject({ status: 'planned', startedAt: null, durationS: null });
    expect(WorkoutSchema.safeParse(plan).success).toBe(true);
  });

  it('AC-006: `+` and the editor write the Soll, not the Ist', () => {
    const plan = { ...planned(), exercises: [exercise(1, [])] };
    const added = addTargetSet(plan, uuid(1001), uuid(2001), { reps: 8, weightKg: 75 });
    expect(added.exercises[0]!.sets).toEqual([
      { id: uuid(2001), targetReps: 8, targetWeightKg: 75 },
    ]);
    const changed = updateTargets(added, uuid(1001), uuid(2001), { reps: 10 });
    expect(changed.exercises[0]!.sets).toEqual([{ id: uuid(2001), targetReps: 10 }]);
    expect(targetValuesOf(changed.exercises[0]!.sets[0]!)).toEqual({ reps: 10 });
  });

  it('AC-006: `+` repeats the last Soll, else the last time; nothing without either', () => {
    const plan = planned();
    expect(nextTargetValues(plan.exercises[0]!, undefined)).toEqual({ reps: 8, weightKg: 75 });
    expect(nextTargetValues(exercise(2, []), undefined)).toBeUndefined();
  });
});

describe('starting a planned training (REQ-003)', () => {
  it('AC-009: running from now, the Soll as the open Ist of each set', () => {
    const plan = planned({ date: '2026-12-15' });
    const running = startPlannedWorkout(plan, {
      now: '2026-12-15T18:00:00.000Z',
      today: '2026-12-15',
    });
    expect(running).toMatchObject({
      status: 'running',
      startedAt: '2026-12-15T18:00:00.000Z',
      durationS: null,
      date: '2026-12-15',
    });
    expect(running.exercises[0]!.sets[0]).toEqual({
      id: uuid(2001),
      targetReps: 8,
      targetWeightKg: 75,
      reps: 8,
      weightKg: 75,
    });
    expect(WorkoutSchema.safeParse(running).success).toBe(true);
  });

  it('AC-010: started on another day it takes that day and leaves the Termin', () => {
    const plan = planned({ seriesId: SERIES, occurrenceDate: '2026-12-18' });
    const running = startPlannedWorkout(plan, {
      now: '2026-12-17T18:00:00.000Z',
      today: '2026-12-17',
    });
    expect(running).toMatchObject({ date: '2026-12-17', seriesId: null, occurrenceDate: null });
    const onTheDay = startPlannedWorkout(plan, {
      now: '2026-12-18T18:00:00.000Z',
      today: '2026-12-18',
    });
    expect(onTheDay).toMatchObject({ seriesId: SERIES, occurrenceDate: '2026-12-18' });
  });

  it('a training that is not planned stays as it is', () => {
    const done = workout(1);
    expect(
      startPlannedWorkout(done, { now: '2026-12-15T18:00:00.000Z', today: '2026-12-15' }),
    ).toBe(done);
  });

  it('AC-012, Entscheidung 12: only my own planned ones of today or earlier can be started', () => {
    const mine = planned({ id: uuid(80), date: '2026-12-15' });
    const earlier = planned({ id: uuid(81), date: '2026-12-10' });
    const later = planned({ id: uuid(82), date: '2026-12-16' });
    const hers = planned({ id: uuid(83), date: '2026-12-15', memberId: NADJA });
    const list = startableWorkouts([later, hers, mine, earlier, workout(1)], ENRICO, '2026-12-15');
    expect(list.map((item) => item.id)).toEqual([uuid(81), uuid(80)]);
  });
});

describe('Soll and Ist on a tile (REQ-004)', () => {
  const running = () =>
    startPlannedWorkout(planned({ date: '2026-12-15' }), {
      now: '2026-12-15T18:00:00.000Z',
      today: '2026-12-15',
    });

  it('AC-009: an open Soll-Satz says „Soll“', () => {
    const set = running().exercises[0]!.sets[0]!;
    expect(setTileLabel(set, 'weight_reps')).toEqual({
      value: '8 × 75',
      unit: 'Soll',
      target: undefined,
      spoken: 'Soll 8 × 75',
    });
  });

  it('AC-013: ticked as planned it shows only the value', () => {
    const ticked = toggleSet(running(), uuid(1001), uuid(2001), '2026-12-15T18:05:00.000Z');
    expect(setTileLabel(ticked.exercises[0]!.sets[0]!, 'weight_reps')).toEqual({
      value: '8 × 75',
      unit: 'kg',
      target: undefined,
      spoken: '8 × 75 kg',
    });
  });

  it('AC-014: ticked with another value it shows the Soll beside the Ist', () => {
    let changed = updateSet(running(), uuid(1001), uuid(2001), { reps: 7, weightKg: 75 });
    changed = toggleSet(changed, uuid(1001), uuid(2001), '2026-12-15T18:05:00.000Z');
    expect(setTileLabel(changed.exercises[0]!.sets[0]!, 'weight_reps')).toEqual({
      value: '7 × 75',
      unit: 'kg',
      target: 'Soll 8 × 75',
      spoken: 'Soll 8 × 75 · Ist 7 × 75',
    });
  });

  it('AC-015: a set without Soll is labelled as in spec 0132', () => {
    expect(setTileLabel(extraSet(9, 12, 50), 'weight_reps')).toEqual({
      value: '12 × 50',
      unit: 'kg',
      target: undefined,
      spoken: '12 × 50 kg',
    });
  });

  it('a planned set before the start shows its Soll', () => {
    expect(setTileLabel(target(1, 8, 75), 'weight_reps').value).toBe('8 × 75');
    expect(setTileLabel({ id: uuid(1), targetDurationS: 60 }, 'time').value).toBe('1:00');
  });
});

describe('Geplant ↔ gemacht (REQ-005)', () => {
  it('AC-016: more than planned', () => {
    const bench = exercise(1, [
      worked(1, [8, 75], [8, 75]),
      worked(2, [8, 75], [8, 75]),
      worked(3, [8, 75], [6, 77.5]),
    ]);
    // 6 × 77,5 misses the 8 repetitions: less, by the rule „every Soll reached“.
    expect(planComparison(bench).mark).toBe('less');
    const more = exercise(1, [
      worked(1, [8, 75], [8, 75]),
      worked(2, [8, 75], [8, 75]),
      worked(3, [8, 75], [8, 77.5]),
    ]);
    expect(planComparison(more)).toEqual({
      mark: 'more',
      text: 'Soll 3 × 8 · 75 kg → 3 × 8 · bis 77,5 kg',
    });
  });

  it('AC-016: the numbers of a mixed result', () => {
    const bench = exercise(1, [
      worked(1, [8, 75], [8, 75]),
      worked(2, [8, 75], [8, 75]),
      worked(3, [8, 75], [6, 77.5]),
    ]);
    expect(planComparison(bench).text).toBe('Soll 3 × 8 · 75 kg → 8·8·6 · bis 77,5 kg');
  });

  it('AC-017: less, as planned, skipped and extra', () => {
    const lat = exercise(1, [
      worked(1, [12, 57.5], [12, 57.5]),
      worked(2, [12, 57.5], [10, 57.5]),
      worked(3, [12, 57.5], [9, 57.5]),
    ]);
    expect(planComparison(lat)).toEqual({
      mark: 'less',
      text: 'Soll 3 × 12 · 57,5 kg → 12·10·9 · 57,5 kg',
    });
    const shoulder = exercise(2, [worked(4, [10, 20], [10, 20]), worked(5, [10, 20], [10, 20])]);
    expect(planComparison(shoulder)).toEqual({
      mark: 'as_planned',
      text: '2 × 10 · 20 kg wie geplant',
    });
    const skipped = exercise(3, [worked(6, [12, 57.5], undefined)]);
    expect(planComparison(skipped)).toEqual({
      mark: 'skipped',
      text: 'Soll 12 × 57,5 kg · ausgelassen',
    });
    const extra = exercise(4, [extraSet(7, 12, 50), extraSet(8, 12, 50), extraSet(9, 12, 50)]);
    expect(planComparison(extra)).toEqual({
      mark: 'extra',
      text: 'nicht geplant · 3 × 12 · 50 kg',
    });
    expect(planComparison(exercise(5, [])).mark).toBe('none');
  });

  it('a Soll reached plus an extra set counts as more', () => {
    const bench = exercise(1, [worked(1, [8, 75], [8, 75]), extraSet(2, 8, 75)]);
    expect(planComparison(bench).mark).toBe('more');
  });
});

describe('the rules of the Fortschreibung (REQ-006, REQ-007)', () => {
  const settings = { rule: 'increase' as const };
  const reachedBench = exercise(1, [
    worked(1, [8, 75], [8, 75]),
    worked(2, [8, 75], [8, 75]),
    worked(3, [8, 75], [8, 75]),
  ]);

  it('AC-018: all reached → + 2,5 kg', () => {
    const today = workout(1, { exercises: [reachedBench] });
    const [bench] = nextTimeSuggestions(today, [today], () => ({ ...settings, step: 2.5 }));
    expect(bench).toMatchObject({ reason: 'increase', name: 'Bankdrücken', exerciseId: BENCH });
    expect(bench!.sets).toEqual([
      { reps: 8, weightKg: 77.5 },
      { reps: 8, weightKg: 77.5 },
      { reps: 8, weightKg: 77.5 },
    ]);
    expect(suggestionLabel(bench!)).toBe('3 × 8 · 77,5 kg');
    expect(reasonLabel(bench!)).toBe('+2,5 kg');
  });

  it('AC-019: the standard step by body part, device and log type', () => {
    expect(
      defaultProgressionStep('weight_reps', { name: 'Bankdrücken', bodyParts: ['chest'] }),
    ).toBe(2.5);
    expect(defaultProgressionStep('weight_reps', { name: 'Kniebeuge', bodyParts: ['legs'] })).toBe(
      5,
    );
    expect(defaultProgressionStep('weight_reps', { name: 'Kreuzheben', bodyParts: ['back'] })).toBe(
      5,
    );
    expect(
      defaultProgressionStep('weight_reps', { name: 'Kurzhantel-Curls', bodyParts: ['arms'] }),
    ).toBe(1);
    expect(
      defaultProgressionStep('weight_reps', {
        name: 'Ausfallschritte',
        bodyParts: ['legs'],
        equipmentName: 'Kurzhanteln',
      }),
    ).toBe(1);
    expect(defaultProgressionStep('reps', { name: 'Sit-ups', bodyParts: ['core'] })).toBe(1);
    expect(defaultProgressionStep('time', { name: 'Plank', bodyParts: ['core'] })).toBe(5);
    expect(
      defaultProgressionStep('distance_time', { name: 'Rudern', bodyParts: [] }),
    ).toBeUndefined();
    expect(defaultProgressionStep('attempts', { name: 'Boulder', bodyParts: [] })).toBeUndefined();
  });

  it('AC-019: + 1 Wdh. for repetitions, + 5 s for time', () => {
    const situps = exercise(
      2,
      [{ ...target(4, 20), reps: 20, doneAt: '2026-12-15T18:00:00.000Z' }],
      {
        exerciseId: null,
        name: 'Sit-ups',
        logType: 'reps',
      },
    );
    const plank = exercise(
      3,
      [{ id: uuid(2005), targetDurationS: 60, durationS: 65, doneAt: '2026-12-15T18:00:00.000Z' }],
      { exerciseId: null, name: 'Plank', logType: 'time' },
    );
    const today = workout(1, { exercises: [situps, plank] });
    const [first, second] = nextTimeSuggestions(today, [today], (item) =>
      progressionSettings(item, [], []),
    );
    expect(first!.sets).toEqual([{ reps: 21 }]);
    expect(reasonLabel(first!)).toBe('+1 Wdh.');
    expect(second!.sets).toEqual([{ durationS: 65 }]);
    expect(reasonLabel(second!)).toBe('+5 s');
  });

  const missedLat = (n: number) =>
    exercise(
      n,
      [
        worked(n * 10 + 1, [12, 57.5], [12, 57.5]),
        worked(n * 10 + 2, [12, 57.5], [10, 57.5]),
        worked(n * 10 + 3, [12, 57.5], [9, 57.5]),
      ],
      { exerciseId: uuid(510), name: 'Latzug' },
    );

  it('AC-020: not reached → hold; the second time in a row → −10 %', () => {
    const last = workout(2, {
      date: '2026-12-11',
      exercises: [
        exercise(9, [worked(91, [12, 57.5], [12, 57.5])], {
          exerciseId: uuid(510),
          name: 'Latzug',
        }),
      ],
    });
    const today = workout(1, { exercises: [missedLat(1)] });
    const [held] = nextTimeSuggestions(today, [today, last], () => ({
      rule: 'increase',
      step: 2.5,
    }));
    expect(held).toMatchObject({ reason: 'hold' });
    expect(held!.sets).toEqual([
      { reps: 12, weightKg: 57.5 },
      { reps: 12, weightKg: 57.5 },
      { reps: 12, weightKg: 57.5 },
    ]);
    expect(reasonLabel(held!)).toBe('halten');

    const missedBefore = workout(2, { date: '2026-12-11', exercises: [missedLat(9)] });
    const [lower] = nextTimeSuggestions(today, [today, missedBefore], () => ({
      rule: 'increase',
      step: 2.5,
    }));
    expect(lower).toMatchObject({ reason: 'deload' });
    expect(lower!.sets[0]).toEqual({ reps: 12, weightKg: 52.5 });
    expect(reasonLabel(lower!)).toBe('−10 %');
  });

  it('AC-020: only the person’s own, finished, earlier trainings count', () => {
    const today = workout(1, { exercises: [missedLat(1)] });
    const hers = workout(2, { date: '2026-12-11', memberId: NADJA, exercises: [missedLat(9)] });
    const later = workout(3, { date: '2026-12-16', exercises: [missedLat(8)] });
    const plan = workout(4, {
      date: '2026-12-11',
      status: 'planned',
      startedAt: null,
      durationS: null,
      exercises: [missedLat(7)],
    });
    const [held] = nextTimeSuggestions(today, [today, hers, later, plan], () => ({
      rule: 'increase',
      step: 2.5,
    }));
    expect(held!.reason).toBe('hold');
  });

  it('AC-021: an exercise without Soll comes again as done („wie heute“); one without ticks goes', () => {
    const extra = exercise(
      1,
      [extraSet(1, 12, 50), extraSet(2, 12, 50), { id: uuid(2003), reps: 12 }],
      {
        name: 'Rudern am Kabel',
        exerciseId: null,
      },
    );
    const empty = exercise(2, [{ id: uuid(2004), reps: 10 }], { name: 'Dips', exerciseId: null });
    const today = workout(1, { exercises: [extra, empty] });
    const list = nextTimeSuggestions(today, [today], () => ({ rule: 'increase', step: 2.5 }));
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ reason: 'repeat', name: 'Rudern am Kabel' });
    expect(list[0]!.sets).toEqual([
      { reps: 12, weightKg: 50 },
      { reps: 12, weightKg: 50 },
    ]);
    expect(reasonLabel(list[0]!)).toBe('wie heute');
  });

  it('AC-022: skipped → hold, and it does not count as a miss next time', () => {
    const skipped = exercise(1, [worked(1, [12, 57.5], undefined)], {
      exerciseId: uuid(510),
      name: 'Latzug',
    });
    const today = workout(1, { exercises: [skipped] });
    const [held] = nextTimeSuggestions(today, [today], () => ({ rule: 'increase', step: 2.5 }));
    expect(held).toMatchObject({ reason: 'hold' });
    expect(exerciseOutcome(skipped)).toBe('skipped');

    // Missed now, skipped before, missed before that: the skipped one is passed over.
    const before = workout(2, { date: '2026-12-11', exercises: [{ ...skipped, id: uuid(1080) }] });
    const earlier = workout(3, { date: '2026-12-08', exercises: [missedLat(7)] });
    const now = workout(4, { exercises: [missedLat(1)] });
    const [lower] = nextTimeSuggestions(now, [now, before, earlier], () => ({
      rule: 'increase',
      step: 2.5,
    }));
    expect(lower!.reason).toBe('deload');
  });

  it('Entscheidung 7: without weight an increase is one more repetition', () => {
    const pullups = exercise(
      1,
      [{ ...target(1, 8), reps: 8, doneAt: '2026-12-15T18:00:00.000Z' }],
      {
        name: 'Klimmzüge',
      },
    );
    const today = workout(1, { exercises: [pullups] });
    const [next] = nextTimeSuggestions(today, [today], () => ({ rule: 'increase', step: 2.5 }));
    expect(next!.sets).toEqual([{ reps: 9 }]);
    expect(reasonLabel(next!)).toBe('+1 Wdh.');
  });

  it('AC-023: the exercise’s own step', () => {
    const today = workout(1, { exercises: [reachedBench] });
    const own = [catalog({ progressionStep: 1.25 })];
    const [bench] = nextTimeSuggestions(today, [today], (item) =>
      progressionSettings(item, own, []),
    );
    expect(bench!.sets[0]).toEqual({ reps: 8, weightKg: 76.25 });
    expect(reasonLabel(bench!)).toBe('+1,25 kg');
  });

  it('AC-024: „Halten“ keeps the Soll, reached or missed twice', () => {
    const own = [catalog({ id: uuid(510), name: 'Latzug', progressionRule: 'hold' })];
    const missedBefore = workout(2, { date: '2026-12-11', exercises: [missedLat(9)] });
    const today = workout(1, { exercises: [missedLat(1)] });
    const [held] = nextTimeSuggestions(today, [today, missedBefore], (item) =>
      progressionSettings(item, own, []),
    );
    expect(held!.reason).toBe('hold');
    expect(held!.sets[0]).toEqual({ reps: 12, weightKg: 57.5 });
  });

  it('progressionSettings: the catalogue entry with its device, else the standard by name', () => {
    const equipment: Equipment[] = [
      { id: uuid(700), name: 'Kurzhanteln', aliases: [], bodyParts: [] },
    ];
    const own = [
      catalog({
        id: uuid(520),
        name: 'Ausfallschritte',
        bodyParts: ['legs'],
        equipmentId: uuid(700),
      }),
    ];
    expect(
      progressionSettings(
        exercise(1, [], { exerciseId: uuid(520), name: 'Ausfallschritte' }),
        own,
        equipment,
      ),
    ).toEqual({ rule: 'increase', step: 1 });
    expect(
      progressionSettings(exercise(1, [], { exerciseId: null, name: 'Kniebeuge' }), own, equipment),
    ).toEqual({ rule: 'increase', step: 2.5 });
    expect(
      progressionSettings(exercise(1, [], { exerciseId: null, name: 'Sumo-Kreuzheben' }), [], []),
    ).toEqual({ rule: 'increase', step: 5 });
  });

  it('a reached distance or attempts exercise is held', () => {
    const row = exercise(
      1,
      [
        {
          id: uuid(2001),
          targetDistanceM: 500,
          distanceM: 500,
          doneAt: '2026-12-15T18:00:00.000Z',
        },
      ],
      { name: 'Rudergerät', logType: 'distance_time', exerciseId: null },
    );
    const today = workout(1, { exercises: [row] });
    const [next] = nextTimeSuggestions(today, [today], (item) => progressionSettings(item, [], []));
    expect(next!.reason).toBe('hold');
    expect(next!.sets).toEqual([{ distanceM: 500 }]);
  });
});

describe('Nächstes Mal with − and + (REQ-008)', () => {
  const bench: NextSuggestion = {
    exerciseId: BENCH,
    name: 'Bankdrücken',
    logType: 'weight_reps',
    reason: 'increase',
    step: 2.5,
    sets: [
      { reps: 8, weightKg: 77.5 },
      { reps: 8, weightKg: 77.5 },
      { reps: 8, weightKg: 77.5 },
    ],
  };

  it('AC-026: − lowers every weight by the step', () => {
    const lower = adjustSuggestion(bench, -1);
    expect(suggestionLabel(lower)).toBe('3 × 8 · 75 kg');
    expect(bench.sets[0]!.weightKg).toBe(77.5);
  });

  it('AC-027: + adds a repetition to Sit-ups; never below 0', () => {
    const situps: NextSuggestion = {
      exerciseId: null,
      name: 'Sit-ups',
      logType: 'reps',
      reason: 'hold',
      step: 1,
      sets: [{ reps: 20 }, { reps: 20 }, { reps: 20 }],
    };
    expect(suggestionLabel(adjustSuggestion(situps, 1))).toBe('3 × 21 Wdh.');
    const light = { ...bench, sets: [{ reps: 8, weightKg: 1 }] };
    expect(adjustSuggestion(light, -1).sets[0]!.weightKg).toBe(0);
  });

  it('no − and + without a step', () => {
    expect(canAdjust(bench)).toBe(true);
    expect(canAdjust({ ...bench, logType: 'distance_time', step: undefined })).toBe(false);
  });
});

describe('Einplanen (REQ-009)', () => {
  const series: ActivitySeries = {
    id: SERIES,
    activityId: uuid(800),
    rule: { type: 'weekly', every: 1, weekdays: [2, 5] },
    startsOn: '2026-12-01',
    slotId: uuid(801),
    startsAt: '18:00',
    eaterIds: [],
    guests: 0,
  };

  it('AC-028: the next Termin of the same series', () => {
    const next = nextSeriesEntry(SERIES, [series], [], '2026-12-15');
    expect(next?.date).toBe('2026-12-18');
    expect(next?.series).toEqual({ seriesId: SERIES, on: '2026-12-18' });
    expect(nextSeriesEntry(uuid(999), [series], [], '2026-12-15')).toBeUndefined();
  });

  it('AC-031: without a series the same weekday a week later', () => {
    expect(nextPlanDay('2026-12-16', undefined)).toBe('2026-12-23');
    expect(nextPlanDay('2026-12-16', '2026-12-18')).toBe('2026-12-18');
  });

  it('AC-028: the second training: planned, same person, sport and name, the Soll from the suggestions', () => {
    const today = workout(1, { name: 'Oberkörper' });
    const plan = planNextWorkout({
      from: today,
      suggestions: [
        {
          exerciseId: BENCH,
          name: 'Bankdrücken',
          logType: 'weight_reps',
          restS: 120,
          reason: 'increase',
          step: 2.5,
          sets: [
            { reps: 8, weightKg: 77.5 },
            { reps: 8, weightKg: 77.5 },
          ],
        },
      ],
      id: uuid(90),
      date: '2026-12-18',
      link: { planEntryId: null, seriesId: SERIES, occurrenceDate: '2026-12-18' },
      now: '2026-12-15T19:00:00.000Z',
      newId,
    });
    expect(plan).toMatchObject({
      id: uuid(90),
      status: 'planned',
      memberId: ENRICO,
      sportKey: 'strength',
      name: 'Oberkörper',
      date: '2026-12-18',
      startedAt: null,
      durationS: null,
      note: null,
      capture: null,
      seriesId: SERIES,
      occurrenceDate: '2026-12-18',
    });
    expect(plan.exercises[0]).toMatchObject({
      exerciseId: BENCH,
      name: 'Bankdrücken',
      logType: 'weight_reps',
      restS: 120,
    });
    expect(plan.exercises[0]!.sets.map(({ id: _id, ...rest }) => rest)).toEqual([
      { targetReps: 8, targetWeightKg: 77.5 },
      { targetReps: 8, targetWeightKg: 77.5 },
    ]);
    expect(WorkoutSchema.safeParse(plan).success).toBe(true);
  });
});

describe('Als Nächstes (REQ-010)', () => {
  it('AC-032: planned ones, earliest first, of the people shown, at most five', () => {
    const mine = planned({ id: uuid(80), date: '2026-12-16' });
    const hers = planned({ id: uuid(81), date: '2026-12-17', memberId: NADJA });
    const earlier = planned({ id: uuid(82), date: '2026-12-10' });
    const done = workout(1);
    expect(upcomingWorkouts([hers, done, mine, earlier], [ENRICO, NADJA]).map((w) => w.id)).toEqual(
      [uuid(82), uuid(80), uuid(81)],
    );
    expect(upcomingWorkouts([hers, mine], [ENRICO]).map((w) => w.id)).toEqual([uuid(80)]);
    const many = Array.from({ length: 7 }, (_, index) =>
      planned({ id: uuid(300 + index), date: `2026-12-2${index}` }),
    );
    expect(upcomingWorkouts(many, [ENRICO])).toHaveLength(5);
  });

  it('AC-036: planned trainings do not count in the week of the Duell', () => {
    const plan = planned({ date: '2026-12-15' });
    expect(weekNumbers([plan], ENRICO, '2026-12-14').trainings).toBe(0);
  });
});

describe('the Termin of the next training and my training at a Termin (spec 0140)', () => {
  const gym = { id: 'gym', series: undefined };
  const mcfit = { id: 'mcfit', series: { seriesId: SERIES, on: '2026-12-18' } };

  it('AC-028: the Termin of the same series is preselected', () => {
    expect(preferredPlanEntry([gym, mcfit], SERIES)).toBe(mcfit);
  });

  it('AC-031: without a series the first sport Termin of the day; none without one', () => {
    expect(preferredPlanEntry([gym, mcfit], null)).toBe(gym);
    expect(preferredPlanEntry([], SERIES)).toBeUndefined();
  });

  it('AC-035: my planned training at today’s Termin is what „Mein Training starten“ starts', () => {
    expect(entryPrimaryAction('start', { status: 'planned' })).toBe('startPlanned');
    expect(entryPrimaryAction('start', { status: 'running' })).toBe('open');
    expect(entryPrimaryAction('start', undefined)).toBe('start');
    // A plan of mine at a Termin ahead opens („Mein Training öffnen“).
    expect(entryPrimaryAction('plan', { status: 'planned' })).toBe('open');
    expect(entryPrimaryAction('plan', undefined)).toBe('plan');
    expect(entryPrimaryAction('none', { status: 'planned' })).toBe('none');
  });
});

describe('„Steigern um“ in „Übung bearbeiten“ (spec 0140, REQ-007)', () => {
  it('AC-025: 0, −1, 1001 and text are refused with „Zwischen 0,25 und 1000“', () => {
    for (const text of ['0', '-1', '1001', 'viel', '0,1']) {
      expect(progressionStepProblem(text)).toBe('Zwischen 0,25 und 1000');
    }
    expect(progressionStepProblem('')).toBeUndefined();
    expect(progressionStepProblem(' 1,25 ')).toBeUndefined();
  });

  it('AC-023: „1,25“ is 1.25; empty is the standard', () => {
    expect(parseProgressionStep('1,25')).toBe(1.25);
    expect(parseProgressionStep('2.5')).toBe(2.5);
    expect(parseProgressionStep('')).toBeUndefined();
    expect(parseProgressionStep('0')).toBeUndefined();
  });

  it('REQ-007: the placeholder names the standard of the exercise', () => {
    expect(defaultStepLabel('weight_reps', { name: 'Bankdrücken', bodyParts: ['chest'] })).toBe(
      'Standard: 2,5 kg',
    );
    expect(defaultStepLabel('weight_reps', { name: 'Kniebeuge', bodyParts: ['legs'] })).toBe(
      'Standard: 5 kg',
    );
    expect(defaultStepLabel('reps', { name: 'Sit-ups' })).toBe('Standard: 1 Wdh.');
    expect(defaultStepLabel('time', { name: 'Plank' })).toBe('Standard: 5 s');
    expect(defaultStepLabel('distance_time', { name: 'Rudern' })).toBe('Standard: halten');
  });
});
