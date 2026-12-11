import { describe, expect, it } from 'vitest';

import { WorkoutSchema, type Workout, type WorkoutExercise, type WorkoutSet } from '../workouts';
import {
  addExercise,
  addSet,
  bestSetId,
  DEFAULT_REST_S,
  elapsedS,
  finishMinutes,
  finishWorkout,
  forgottenSuggestion,
  forgottenText,
  formatVolume,
  lastTimeLabel,
  lastTimeOf,
  nextSetValues,
  removeExercise,
  removeSet,
  restFor,
  restoreExercise,
  runningWorkoutOf,
  setCapture,
  setExerciseRest,
  setLabel,
  setsSummary,
  startWorkout,
  toggleSet,
  updateSet,
  recentExerciseChoices,
  usesExercises,
  workoutTotals,
} from './training';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const HOUSEHOLD = uuid(1);
const ENRICO = uuid(2);
const NADJA = uuid(3);
const BENCH = uuid(500);
const SQUAT = uuid(501);

const set = (n: number, values: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id: uuid(2000 + n),
  ...values,
});
const done = (n: number, reps: number, weightKg: number, at = '2026-12-07T18:10:00.000Z') =>
  set(n, { reps, weightKg, doneAt: at });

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

const finished = (n: number, values: Partial<Workout>): Workout => ({
  id: uuid(100 + n),
  householdId: HOUSEHOLD,
  memberId: ENRICO,
  sportKey: 'strength',
  name: null,
  date: '2026-12-07',
  status: 'done',
  startedAt: null,
  durationS: 3600,
  note: null,
  capture: null,
  exercises: [],
  editedAt: '2026-12-07T19:00:00.000Z',
  planEntryId: null,
  seriesId: null,
  occurrenceDate: null,
  ...values,
});

const started = () =>
  startWorkout({
    id: uuid(10),
    householdId: HOUSEHOLD,
    memberId: ENRICO,
    sportKey: 'strength',
    name: 'Oberkörper',
    date: '2026-12-09',
    now: '2026-12-09T18:00:00.000Z',
  });

const withBench = (sets: WorkoutSet[], values: Partial<WorkoutExercise> = {}) => ({
  ...started(),
  exercises: [exercise(1, sets, values)],
});

describe('starting (REQ-001)', () => {
  it('AC-001: a started training runs, has its start and no duration, and is a valid document', () => {
    const workout = started();
    expect(workout).toMatchObject({
      status: 'running',
      startedAt: '2026-12-09T18:00:00.000Z',
      durationS: null,
      exercises: [],
      editedAt: '2026-12-09T18:00:00.000Z',
    });
    expect(WorkoutSchema.safeParse(workout).success).toBe(true);
  });

  it('AC-043: the newest running training of the person is hers; others and finished ones not', () => {
    const early = { ...started(), id: uuid(11), startedAt: '2026-12-09T17:00:00.000Z' };
    const late = { ...started(), id: uuid(12), startedAt: '2026-12-09T18:00:00.000Z' };
    const nadjas = { ...started(), id: uuid(13), memberId: NADJA };
    const old = finished(1, {});
    expect(runningWorkoutOf([early, late, nadjas, old], ENRICO)?.id).toBe(uuid(12));
    expect(runningWorkoutOf([late, early], ENRICO)?.id).toBe(uuid(12));
    expect(runningWorkoutOf([old, nadjas], ENRICO)).toBeUndefined();
  });

  it('AC-006: the time since the start', () => {
    const now = Date.parse('2026-12-09T18:34:12.000Z');
    expect(elapsedS(started(), now)).toBe(34 * 60 + 12);
    expect(elapsedS(started(), Date.parse('2026-12-09T17:00:00.000Z'))).toBe(0);
    expect(elapsedS(finished(1, {}), now)).toBe(0);
  });
});

describe('exercises and sets (REQ-003, REQ-004)', () => {
  it('AC-011: an exercise goes at the end with name, reference and Erfassungsart, without sets', () => {
    const workout = addExercise(
      started(),
      { exerciseId: BENCH, name: 'Bankdrücken', logType: 'weight_reps' },
      uuid(1001),
    );
    expect(workout.exercises).toEqual([
      { id: uuid(1001), exerciseId: BENCH, name: 'Bankdrücken', logType: 'weight_reps', sets: [] },
    ]);
    const second = addExercise(workout, { name: 'Landmine Press', logType: 'reps' }, uuid(1002));
    expect(second.exercises.map((item) => item.name)).toEqual(['Bankdrücken', 'Landmine Press']);
    expect(second.exercises[1]?.exerciseId).toBeNull();
  });

  it('REQ-003: at most 50 exercises', () => {
    let workout = started();
    for (let index = 0; index < 50; index += 1) {
      workout = addExercise(
        workout,
        { name: `Übung ${index}`, logType: 'reps' },
        uuid(3000 + index),
      );
    }
    expect(addExercise(workout, { name: 'Zu viel', logType: 'reps' }, uuid(4000))).toBe(workout);
  });

  it('AC-014: removing an exercise keeps what „Rückgängig“ needs to put it back in its place', () => {
    const workout = {
      ...started(),
      exercises: [exercise(1, [done(1, 8, 75)]), exercise(2, [], { name: 'Latzug' })],
    };
    const { workout: without, removed } = removeExercise(workout, uuid(1001));
    expect(without.exercises.map((item) => item.name)).toEqual(['Latzug']);
    expect(restoreExercise(without, removed!).exercises).toEqual(workout.exercises);
    expect(removeExercise(workout, uuid(9999)).removed).toBeUndefined();
  });

  it('AC-015: + copies the values of the last set, open, without its tick or unknown fields', () => {
    const last = { ...done(2, 8, 75), targetReps: 8 };
    const workout = withBench([done(1, 6, 70), last]);
    const ex = workout.exercises[0]!;
    expect(nextSetValues(ex, undefined)).toEqual({ reps: 8, weightKg: 75 });
    const added = addSet(workout, ex.id, uuid(2003), { reps: 8, weightKg: 75 });
    expect(added.exercises[0]?.sets[2]).toEqual({ id: uuid(2003), reps: 8, weightKg: 75 });
  });

  it('AC-019: the first set takes the last set of „Letztes Mal“, without both there is none', () => {
    const empty = exercise(1, []);
    const sets = [done(9, 8, 72.5)];
    const lastTime = { workout: finished(1, {}), exercise: exercise(9, sets), sets };
    expect(nextSetValues(empty, lastTime)).toEqual({ reps: 8, weightKg: 72.5 });
    expect(nextSetValues(empty, undefined)).toBeUndefined();
  });

  it('REQ-004: at most 50 sets per exercise', () => {
    const sets = Array.from({ length: 50 }, (_, index) => set(index, { reps: 1 }));
    const workout = withBench(sets);
    expect(addSet(workout, uuid(1001), uuid(9000), { reps: 1 })).toBe(workout);
  });

  it('AC-016: a tap ticks a set off with its time, a second tap takes it back', () => {
    const workout = withBench([set(1, { reps: 8, weightKg: 75 })]);
    const ticked = toggleSet(workout, uuid(1001), uuid(2001), '2026-12-09T18:10:00.000Z');
    expect(ticked.exercises[0]?.sets[0]?.doneAt).toBe('2026-12-09T18:10:00.000Z');
    const back = toggleSet(ticked, uuid(1001), uuid(2001), '2026-12-09T18:11:00.000Z');
    expect(back.exercises[0]?.sets[0]).toEqual({ id: uuid(2001), reps: 8, weightKg: 75 });
  });

  it('AC-017: editing replaces the values, keeps the tick and fields of a newer version', () => {
    const workout = withBench([{ ...done(1, 8, 75), targetReps: 8 }]);
    const edited = updateSet(workout, uuid(1001), uuid(2001), { reps: 6, weightKg: 77.5 });
    expect(edited.exercises[0]?.sets[0]).toEqual({
      id: uuid(2001),
      reps: 6,
      weightKg: 77.5,
      doneAt: '2026-12-07T18:10:00.000Z',
      targetReps: 8,
    });
    // An emptied value goes.
    const cleared = updateSet(edited, uuid(1001), uuid(2001), { reps: 6 });
    expect(cleared.exercises[0]?.sets[0]?.weightKg).toBeUndefined();
  });

  it('AC-018: deleting a set', () => {
    const workout = withBench([done(1, 8, 75), done(2, 8, 75)]);
    expect(removeSet(workout, uuid(1001), uuid(2001)).exercises[0]?.sets).toEqual([done(2, 8, 75)]);
  });

  it('AC-054: fields of a newer version at the exercise survive a tick', () => {
    const workout = withBench([set(1, { reps: 8 })], { planned: true } as Partial<WorkoutExercise>);
    const ticked = toggleSet(workout, uuid(1001), uuid(2001), '2026-12-09T18:10:00.000Z');
    expect(ticked.exercises[0]).toMatchObject({ planned: true });
  });

  it('an unknown exercise or set changes nothing', () => {
    const workout = withBench([set(1)]);
    expect(toggleSet(workout, uuid(9), uuid(2001), '2026-12-09T18:10:00.000Z')).toBe(workout);
    expect(updateSet(workout, uuid(1001), uuid(9), { reps: 1 })).toBe(workout);
    expect(addSet(workout, uuid(9), uuid(9), { reps: 1 })).toBe(workout);
  });
});

describe('the labels of a set (REQ-004, REQ-005)', () => {
  it('shows the values of each Erfassungsart', () => {
    expect(setLabel(set(1, { reps: 8, weightKg: 77.5 }), 'weight_reps')).toEqual({
      value: '8 × 77,5',
      unit: 'kg',
    });
    expect(setLabel(set(1, { reps: 8 }), 'weight_reps')).toEqual({ value: '8', unit: 'Wdh.' });
    expect(setLabel(set(1, { reps: 20 }), 'reps')).toEqual({ value: '20', unit: 'Wdh.' });
    expect(setLabel(set(1, { reps: 10, weightKg: 5 }), 'reps')).toEqual({
      value: '10 × 5',
      unit: 'kg',
    });
    expect(setLabel(set(1, { durationS: 60 }), 'time')).toEqual({ value: '1:00', unit: 'Zeit' });
    expect(setLabel(set(1, { distanceM: 2000, durationS: 490 }), 'distance_time')).toEqual({
      value: '2 000 m',
      unit: '8:10',
    });
    expect(setLabel(set(1, { attempts: 3 }), 'attempts')).toEqual({
      value: '3',
      unit: 'Versuche',
    });
    expect(setLabel(set(1), 'weight_reps')).toEqual({ value: '–', unit: 'leer' });
    // An Erfassungsart of a newer version shows like „Gewicht × Wdh.“ (Entscheidung 11).
    expect(setLabel(set(1, { reps: 8, weightKg: 75 }), 'rounds')).toEqual({
      value: '8 × 75',
      unit: 'kg',
    });
  });
});

describe('„Letztes Mal“ (REQ-006)', () => {
  const monday = finished(1, {
    date: '2026-12-07',
    exercises: [exercise(1, [done(1, 8, 72.5), done(2, 8, 72.5), done(3, 8, 72.5)])],
  });

  it('AC-025: the newest earlier training of the same person with ticked sets of the exercise', () => {
    const older = finished(2, { date: '2026-12-02', exercises: [exercise(1, [done(1, 5, 70)])] });
    const current = withBench([]);
    const last = lastTimeOf([older, monday, current], current, current.exercises[0]!);
    expect(last?.workout.id).toBe(monday.id);
    expect(lastTimeLabel(last!, '2026-12-09')).toBe('Letztes Mal (Mo 7.12.): 3 × 8 · 72,5 kg');
  });

  it('AC-026: another person’s training does not count', () => {
    const nadjas = { ...monday, memberId: NADJA };
    const current = withBench([]);
    expect(lastTimeOf([nadjas], current, current.exercises[0]!)).toBeUndefined();
  });

  it('REQ-006: a training without ticked sets, a later one or the same one does not count', () => {
    const open = finished(3, { exercises: [exercise(1, [set(1, { reps: 8 })])] });
    const later = finished(4, { date: '2026-12-10', exercises: [exercise(1, [done(1, 9, 80)])] });
    const current = withBench([done(1, 6, 77.5)]);
    expect(lastTimeOf([open, later, current], current, current.exercises[0]!)).toBeUndefined();
  });

  it('Entscheidung 8: the same exercise by reference, otherwise by its name', () => {
    const byName = finished(5, {
      exercises: [exercise(1, [done(1, 8, 70)], { exerciseId: null, name: 'bankdrücken ' })],
    });
    const other = finished(6, {
      date: '2026-12-08',
      exercises: [exercise(1, [done(1, 8, 70)], { exerciseId: SQUAT, name: 'Bankdrücken' })],
    });
    const current = withBench([]);
    expect(lastTimeOf([byName, other], current, current.exercises[0]!)?.workout.id).toBe(byName.id);
  });

  it('AC-027: different sets as „8·8·6 · bis 77,5 kg“; one weight once', () => {
    expect(setsSummary([done(1, 8, 75), done(2, 8, 75), done(3, 6, 77.5)], 'weight_reps')).toBe(
      '8·8·6 · bis 77,5 kg',
    );
    expect(setsSummary([done(1, 8, 75), done(2, 6, 75)], 'weight_reps')).toBe('8·6 · 75 kg');
    expect(setsSummary([done(1, 8, 75)], 'weight_reps')).toBe('8 × 75 kg');
    expect(setsSummary([set(1, { reps: 20 }), set(2, { reps: 20 })], 'reps')).toBe('2 × 20 Wdh.');
    expect(setsSummary([set(1, { reps: 20 }), set(2, { reps: 15 })], 'reps')).toBe('20·15 Wdh.');
    expect(setsSummary([set(1, { durationS: 60 }), set(2, { durationS: 60 })], 'time')).toBe(
      '2 × 1:00',
    );
    expect(setsSummary([set(1, { durationS: 60 }), set(2, { durationS: 45 })], 'time')).toBe(
      '1:00·0:45',
    );
    expect(setsSummary([set(1, { distanceM: 2000, durationS: 490 })], 'distance_time')).toBe(
      '2 000 m · 8:10',
    );
    expect(setsSummary([set(1, { attempts: 2 }), set(2, { attempts: 3 })], 'attempts')).toBe(
      '2·3 Versuche',
    );
    expect(setsSummary([], 'weight_reps')).toBe('');
  });
});

describe('Bestwert (REQ-007)', () => {
  const before = finished(1, { exercises: [exercise(1, [done(1, 8, 75), done(2, 10, 70)])] });

  it('AC-028: a heavier set beats the best so far', () => {
    const current = withBench([done(3, 8, 75), done(4, 6, 77.5)]);
    expect(bestSetId([before, current], current, current.exercises[0]!)).toBe(uuid(2004));
  });

  it('AC-029: at the same weight more repetitions; only the best set of the training', () => {
    const current = withBench([done(3, 8, 75), done(4, 9, 75)]);
    expect(bestSetId([before, current], current, current.exercises[0]!)).toBe(uuid(2004));
    const equal = withBench([done(3, 8, 75)]);
    expect(bestSetId([before, equal], equal, equal.exercises[0]!)).toBeUndefined();
  });

  it('AC-030: without an earlier set there is no frame; open sets do not count', () => {
    const current = withBench([done(3, 8, 75), set(4, { reps: 20, weightKg: 100 })]);
    expect(bestSetId([current], current, current.exercises[0]!)).toBeUndefined();
    expect(bestSetId([before, current], current, current.exercises[0]!)).toBeUndefined();
  });

  it('REQ-007: repetitions, time and distance compare their own value; attempts never', () => {
    const of = (logType: string, old: Partial<WorkoutSet>, now: Partial<WorkoutSet>) => {
      const earlier = finished(1, {
        exercises: [
          exercise(1, [set(1, { ...old, doneAt: '2026-12-07T18:00:00.000Z' })], { logType }),
        ],
      });
      const current = withBench([set(2, { ...now, doneAt: '2026-12-09T18:00:00.000Z' })], {
        logType,
      });
      return bestSetId([earlier, current], current, current.exercises[0]!);
    };
    expect(of('reps', { reps: 20 }, { reps: 21 })).toBe(uuid(2002));
    expect(of('time', { durationS: 60 }, { durationS: 50 })).toBeUndefined();
    expect(of('time', { durationS: 60 }, { durationS: 75 })).toBe(uuid(2002));
    expect(of('distance_time', { distanceM: 2000 }, { distanceM: 2500 })).toBe(uuid(2002));
    expect(of('attempts', { attempts: 1 }, { attempts: 9 })).toBeUndefined();
  });
});

describe('rest when ticking off (REQ-008)', () => {
  it('AC-031: 90 s without a rest of its own and without „Letztes Mal“', () => {
    const current = withBench([]);
    expect(restFor([current], current, current.exercises[0]!)).toBe(DEFAULT_REST_S);
    expect(DEFAULT_REST_S).toBe(90);
  });

  it('AC-033: the rest of the same exercise last time', () => {
    const before = finished(1, {
      exercises: [
        exercise(1, [done(1, 5, 100)], { exerciseId: SQUAT, name: 'Kniebeuge', restS: 150 }),
      ],
    });
    const current = withBench([], { exerciseId: SQUAT, name: 'Kniebeuge' });
    expect(restFor([before, current], current, current.exercises[0]!)).toBe(150);
  });

  it('AC-032: the rest chosen in this training wins and is kept at the exercise', () => {
    const current = setExerciseRest(withBench([]), uuid(1001), 105);
    expect(current.exercises[0]?.restS).toBe(105);
    expect(restFor([current], current, current.exercises[0]!)).toBe(105);
    expect(setExerciseRest(current, uuid(1001), 105)).toBe(current);
  });
});

describe('Mitschrift and Fertig (REQ-009, REQ-010)', () => {
  it('REQ-009: the Mitschrift is kept as typed, empty is none', () => {
    expect(setCapture(started(), 'rudern 3x12 50\n').capture).toBe('rudern 3x12 50\n');
    expect(setCapture(started(), '  ').capture).toBeNull();
  });

  it('AC-037: sets done of all and the volume of the ticked ones', () => {
    const workout = withBench([
      done(1, 8, 75),
      done(2, 8, 75),
      done(3, 6, 77.5),
      set(4, { reps: 8, weightKg: 75 }),
    ]);
    expect(workoutTotals(workout)).toEqual({ doneSets: 3, totalSets: 4, volumeKg: 1665 });
    expect(formatVolume(1665)).toBe('1,7 t');
    expect(formatVolume(6200)).toBe('6,2 t');
    expect(formatVolume(850)).toBe('850 kg');
    expect(formatVolume(0)).toBe('0 kg');
  });

  it('AC-037: the minutes since the start, at least 1 and at most a day', () => {
    expect(finishMinutes(started(), Date.parse('2026-12-09T18:58:20.000Z'))).toBe(58);
    expect(finishMinutes(started(), Date.parse('2026-12-09T18:00:10.000Z'))).toBe(1);
    expect(finishMinutes(started(), Date.parse('2026-12-12T18:00:00.000Z'))).toBe(1440);
  });

  it('AC-038: „Speichern“ makes it finished with duration and note', () => {
    const workout = finishWorkout(started(), { durationS: 55 * 60, note: 'Schulter ok' });
    expect(workout).toMatchObject({ status: 'done', durationS: 3300, note: 'Schulter ok' });
    expect(WorkoutSchema.safeParse(workout).success).toBe(true);
  });
});

describe('a forgotten training (REQ-011)', () => {
  const at = (iso: string) => Date.parse(iso);
  const workout = withBench([
    done(1, 8, 75, '2026-12-09T18:30:00.000Z'),
    done(2, 8, 75, '2026-12-09T18:52:00.000Z'),
    set(3, { reps: 8 }),
  ]);

  it('AC-041: after 6 h it suggests „fertig“ at the last ticked set', () => {
    const suggestion = forgottenSuggestion(workout, at('2026-12-10T01:30:00.000Z'));
    expect(suggestion).toEqual({
      hours: 7,
      endAt: '2026-12-09T18:52:00.000Z',
      durationS: 52 * 60,
    });
    expect(forgottenText(suggestion!, '18:52')).toBe(
      'Läuft seit 7 h – fertig mit dem letzten Satz um 18:52?',
    );
  });

  it('AC-042: not before 6 h, not for a finished one', () => {
    expect(forgottenSuggestion(workout, at('2026-12-09T23:59:00.000Z'))).toBeUndefined();
    expect(forgottenSuggestion(finished(1, {}), at('2026-12-12T00:00:00.000Z'))).toBeUndefined();
  });

  it('REQ-011: without a ticked set there is no end time', () => {
    const suggestion = forgottenSuggestion(started(), at('2026-12-10T08:00:00.000Z'));
    expect(suggestion).toEqual({ hours: 14 });
    expect(forgottenText(suggestion!)).toBe('Läuft seit 14 h – fertig?');
  });
});

describe('which trainings use exercises (REQ-002, Entscheidung 21)', () => {
  const sport = (key: string, logForm: 'exercises' | 'distance' | 'simple') => ({
    id: uuid(900),
    key,
    name: key,
    icon: 'dumbbell' as const,
    logForm,
    sort: 1,
  });

  it('AC-009: the household Sportart decides; „einfach“ and „Strecke“ have no exercises', () => {
    expect(usesExercises(started(), [sport('strength', 'exercises')])).toBe(true);
    expect(usesExercises({ ...started(), sportKey: 'tennis' }, [sport('tennis', 'simple')])).toBe(
      false,
    );
    expect(
      usesExercises({ ...started(), sportKey: 'running' }, [sport('running', 'distance')]),
    ).toBe(false);
  });

  it('AC-009: before the Sportarten are loaded the Startkatalog decides', () => {
    expect(usesExercises(started(), [])).toBe(true);
    expect(usesExercises({ ...started(), sportKey: 'tennis' }, [])).toBe(false);
  });

  it('a training that already has exercises keeps showing them', () => {
    expect(
      usesExercises({ ...withBench([]), sportKey: 'tennis' }, [sport('tennis', 'simple')]),
    ).toBe(true);
  });
});

describe('recent exercises in „Übung hinzufügen“ (REQ-003)', () => {
  it('lists my exercises, newest training first, each once', () => {
    const squat = exercise(2, [], { exerciseId: SQUAT, name: 'Kniebeuge' });
    const workouts = [
      finished(1, { date: '2026-12-08', exercises: [exercise(1, []), squat] }),
      finished(2, { date: '2026-12-07', exercises: [exercise(3, [], { exerciseId: null })] }),
      finished(3, {
        memberId: NADJA,
        exercises: [exercise(4, [], { name: 'Latzug', exerciseId: null })],
      }),
    ];
    expect(recentExerciseChoices(workouts, ENRICO)).toEqual([
      { exerciseId: BENCH, name: 'Bankdrücken', logType: 'weight_reps' },
      { exerciseId: SQUAT, name: 'Kniebeuge', logType: 'weight_reps' },
    ]);
    expect(recentExerciseChoices(workouts, null)).toEqual([]);
  });
});
