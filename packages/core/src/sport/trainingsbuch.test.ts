import { describe, expect, it } from 'vitest';

import { WorkoutSchema, type Workout, type WorkoutExercise, type WorkoutSet } from '../workouts';
import {
  addExercisesOnce,
  addNextSet,
  enterSetValue,
  isWorkoutDone,
  lastTimeOf,
  lastTimeSet,
  moveExercise,
  newWorkout,
  raiseLabel,
  raiseOpenSets,
  removeSetWithUndo,
  restoreSet,
  setDuration,
  setExerciseNote,
  setSetField,
  setSetNote,
  settleStatus,
  toggleAddedWeight,
  ticksOnEntry,
  toggleSet,
  workoutOfDay,
  allAsPlanned,
} from './training';
import { parseSetField, tableFields } from './set-form';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const HOUSEHOLD = uuid(1);
const ENRICO = uuid(2);
const NOW = '2026-12-11T18:00:00.000Z';

const set = (n: number, values: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id: uuid(2000 + n),
  ...values,
});

const exercise = (
  n: number,
  sets: WorkoutSet[],
  values: Partial<WorkoutExercise> = {},
): WorkoutExercise => ({
  id: uuid(1000 + n),
  exerciseId: uuid(500),
  name: 'Bankdrücken',
  logType: 'weight_reps',
  sets,
  ...values,
});

const workout = (values: Partial<Workout> = {}): Workout => ({
  id: uuid(100),
  householdId: HOUSEHOLD,
  memberId: ENRICO,
  sportKey: 'strength',
  name: null,
  date: '2026-12-11',
  status: 'planned',
  durationS: null,
  note: null,
  capture: null,
  exercises: [],
  editedAt: NOW,
  planEntryId: null,
  seriesId: null,
  occurrenceDate: null,
  ...values,
});

describe('REQ-001: kein laufendes Training', () => {
  it('AC-001: ein abgehakter Satz macht es „done“, zurückgenommen wieder „planned“', () => {
    const open = workout({ exercises: [exercise(1, [set(1, { reps: 10, weightKg: 20 })])] });
    expect(isWorkoutDone(open)).toBe(false);
    const ticked = settleStatus(toggleSet(open, uuid(1001), uuid(2001), NOW));
    expect(ticked.status).toBe('done');
    const back = settleStatus(toggleSet(ticked, uuid(1001), uuid(2001), NOW));
    expect(back.status).toBe('planned');
  });

  it('AC-002: ohne Übungen macht eine Dauer oder Strecke es „done“, leer wieder „planned“', () => {
    const run = workout({ sportKey: 'running' });
    expect(settleStatus(run).status).toBe('planned');
    expect(settleStatus({ ...run, durationS: 1800 }).status).toBe('done');
    expect(settleStatus({ ...run, track: { distanceM: 5000 } }).status).toBe('done');
    expect(settleStatus({ ...run, status: 'done', durationS: null, track: null }).status).toBe(
      'planned',
    );
  });

  it('AC-002: eine Route mit Versuchen macht Bouldern „done“', () => {
    const boulder = workout({
      sportKey: 'bouldering',
      routes: [{ id: uuid(3000), attempts: 2 }],
    });
    expect(isWorkoutDone(boulder)).toBe(true);
    expect(isWorkoutDone({ ...boulder, routes: [{ id: uuid(3000), attempts: 0 }] })).toBe(false);
  });

  it('AC-001: eine Dauer allein macht ein Krafttraining mit offenen Sätzen nicht „done“', () => {
    const open = workout({
      durationS: 3600,
      exercises: [exercise(1, [set(1, { reps: 10 })])],
    });
    expect(isWorkoutDone(open)).toBe(false);
  });

  it('AC-003: „running“ und eine Startzeit gibt es nicht mehr', () => {
    expect(WorkoutSchema.safeParse(workout({ status: 'paused' as never })).success).toBe(false);
    // A stored queue entry of the Trainingsmodus reads as planned, without its start.
    const parsed = WorkoutSchema.parse({ ...workout(), status: 'running', startedAt: NOW });
    expect(parsed.status).toBe('planned');
    expect('startedAt' in parsed).toBe(false);
  });

  it('AC-004: Dauer optional bei jedem Status, 60 s bis 24 h', () => {
    expect(WorkoutSchema.safeParse(workout({ status: 'done', durationS: null })).success).toBe(
      true,
    );
    expect(WorkoutSchema.safeParse(workout({ status: 'planned', durationS: 600 })).success).toBe(
      true,
    );
    expect(WorkoutSchema.safeParse(workout({ durationS: 0 })).success).toBe(false);
    expect(WorkoutSchema.safeParse(workout({ durationS: 86_401 })).success).toBe(false);
  });

  it('AC-011: Dauer in Minuten setzen, leer entfernt sie, 0 und über 1440 nicht', () => {
    expect(setDuration(workout(), 45).durationS).toBe(2700);
    expect(setDuration(workout({ durationS: 600 }), null).durationS).toBeNull();
    const before = workout({ durationS: 600 });
    expect(setDuration(before, 0)).toBe(before);
    expect(setDuration(before, 1441)).toBe(before);
  });

  it('workoutOfDay: das zuletzt geänderte Training der Person an dem Tag', () => {
    const a = workout({ id: uuid(110), editedAt: '2026-12-11T10:00:00.000Z' });
    const b = workout({ id: uuid(111), editedAt: '2026-12-11T12:00:00.000Z' });
    const other = workout({ id: uuid(112), memberId: uuid(3) });
    const yesterday = workout({ id: uuid(113), date: '2026-12-10' });
    expect(workoutOfDay([a, b, other, yesterday], ENRICO, '2026-12-11')?.id).toBe(uuid(111));
    expect(workoutOfDay([other, yesterday], ENRICO, '2026-12-11')).toBeUndefined();
  });

  it('newWorkout: heute, geplant, ohne Übungen', () => {
    const created = newWorkout({
      id: uuid(100),
      householdId: HOUSEHOLD,
      memberId: ENRICO,
      sportKey: 'strength',
      name: 'Push',
      date: '2026-12-11',
      now: NOW,
    });
    expect(created).toMatchObject({ status: 'planned', durationS: null, exercises: [] });
    expect(WorkoutSchema.safeParse(created).success).toBe(true);
  });
});

describe('REQ-002: Notiz an Satz und Übung', () => {
  const base = workout({ exercises: [exercise(1, [set(1, { reps: 8 })])] });

  it('AC-005: Notiz am Satz und an der Übung, leer entfernt sie', () => {
    const noted = setExerciseNote(
      setSetNote(base, uuid(1001), uuid(2001), 'Schulter zwickt'),
      uuid(1001),
      'eng greifen',
    );
    expect(noted.exercises[0]?.sets[0]?.note).toBe('Schulter zwickt');
    expect(noted.exercises[0]?.note).toBe('eng greifen');
    expect(WorkoutSchema.safeParse(noted).success).toBe(true);
    const cleared = setSetNote(noted, uuid(1001), uuid(2001), '   ');
    expect('note' in (cleared.exercises[0]?.sets[0] ?? {})).toBe(false);
  });

  it('AC-006: 501 Zeichen oder ein Steuerzeichen lehnt das Schema ab', () => {
    const long = setSetNote(base, uuid(1001), uuid(2001), 'x'.repeat(501));
    expect(WorkoutSchema.safeParse(long).success).toBe(false);
    const control = setExerciseNote(base, uuid(1001), 'a\u0007b');
    expect(WorkoutSchema.safeParse(control).success).toBe(false);
    const lines = setExerciseNote(base, uuid(1001), 'Zeile 1\nZeile 2');
    expect(WorkoutSchema.safeParse(lines).success).toBe(true);
  });
});

describe('REQ-005: Satz-Tabelle', () => {
  const earlier = workout({
    id: uuid(101),
    date: '2026-12-08',
    status: 'done',
    exercises: [
      exercise(9, [
        set(91, { reps: 10, weightKg: 20, doneAt: '2026-12-08T18:00:00.000Z' }),
        set(92, { reps: 8, weightKg: 50, doneAt: '2026-12-08T18:05:00.000Z' }),
      ]),
    ],
  });

  it('AC-012: „+ Satz“ übernimmt die Werte davor, ohne Haken und ohne Notiz', () => {
    const before = workout({
      exercises: [exercise(1, [set(1, { reps: 10, weightKg: 20, doneAt: NOW, note: 'leicht' })])],
    });
    const next = addNextSet(before, uuid(1001), uuid(2002), undefined);
    expect(next.exercises[0]?.sets[1]).toEqual({ id: uuid(2002), reps: 10, weightKg: 20 });
  });

  it('AC-012: ohne Satz davor Satz 1 von „Letztes Mal“, sonst leer', () => {
    const today = workout({ exercises: [exercise(1, [])] });
    const last = lastTimeOf([earlier], today, today.exercises[0]!);
    expect(addNextSet(today, uuid(1001), uuid(2002), last).exercises[0]?.sets[0]).toEqual({
      id: uuid(2002),
      reps: 10,
      weightKg: 20,
    });
    expect(addNextSet(today, uuid(1001), uuid(2002), undefined).exercises[0]?.sets[0]).toEqual({
      id: uuid(2002),
    });
  });

  it('AC-013: ein Feld setzen und leeren', () => {
    const before = workout({ exercises: [exercise(1, [set(1, { reps: 8, weightKg: 50 })])] });
    const changed = setSetField(before, uuid(1001), uuid(2001), 'weightKg', 55);
    expect(changed.exercises[0]?.sets[0]?.weightKg).toBe(55);
    const cleared = setSetField(changed, uuid(1001), uuid(2001), 'weightKg', undefined);
    expect(cleared.exercises[0]?.sets[0]).toEqual({ id: uuid(2001), reps: 8 });
    expect(setSetField(changed, uuid(1001), uuid(2001), 'weightKg', 55)).toBe(changed);
  });

  it('AC-013: ein getipptes Feld: Wert, leer oder verworfen', () => {
    expect(parseSetField('weightKg', '52,5')).toBe(52.5);
    expect(parseSetField('weightKg', ' ')).toBeNull();
    expect(parseSetField('weightKg', 'abc')).toBeUndefined();
    expect(parseSetField('weightKg', '1001')).toBeUndefined();
    expect(parseSetField('durationS', '1:30')).toBe(90);
  });

  it('AC-015: „Letztes Mal“ je Zeile: derselbe Satz des letzten Trainings', () => {
    const today = workout({ exercises: [exercise(1, [set(1), set(2), set(3)])] });
    const last = lastTimeOf([earlier], today, today.exercises[0]!);
    expect(lastTimeSet(last, 0)?.reps).toBe(10);
    expect(lastTimeSet(last, 1)?.weightKg).toBe(50);
    expect(lastTimeSet(last, 2)).toBeUndefined();
  });

  it('REQ-005: Spalten je Erfassungsart; „Zusatzgewicht“ oder ein Gewicht zeigt kg', () => {
    expect(tableFields(exercise(1, [])).map((field) => field.key)).toEqual(['reps', 'weightKg']);
    const pullUps = exercise(2, [set(1, { reps: 8 })], { name: 'Klimmzüge', logType: 'reps' });
    expect(tableFields(pullUps).map((field) => field.key)).toEqual(['reps']);
    expect(tableFields({ ...pullUps, addedWeight: true }).map((field) => field.key)).toEqual([
      'reps',
      'weightKg',
    ]);
    expect(
      tableFields({ ...pullUps, sets: [set(1, { reps: 8, weightKg: 5 })] }).map(
        (field) => field.key,
      ),
    ).toEqual(['reps', 'weightKg']);
    expect(
      tableFields(exercise(3, [], { logType: 'distance_time' })).map((field) => field.key),
    ).toEqual(['distanceM', 'durationS']);
    expect(tableFields(exercise(4, [], { logType: 'time' })).map((field) => field.key)).toEqual([
      'durationS',
    ]);
  });
});

describe('REQ-006: ⋯ am Satz und an der Übung, Steigern', () => {
  const three = workout({
    exercises: [
      exercise(1, [
        set(1, { reps: 8, weightKg: 50 }),
        set(2, { reps: 8, weightKg: 55 }),
        set(3, { reps: 8, weightKg: 40, doneAt: NOW }),
        set(4, { reps: 8 }),
      ]),
      exercise(2, [set(5, { reps: 10 })], { name: 'Klimmzüge', logType: 'reps' }),
    ],
  });

  it('AC-017: Satz löschen und „Rückgängig“ an seiner Stelle', () => {
    const { workout: without, removed } = removeSetWithUndo(three, uuid(1001), uuid(2002));
    expect(without.exercises[0]?.sets.map((item) => item.id)).toEqual([
      uuid(2001),
      uuid(2003),
      uuid(2004),
    ]);
    expect(removed).toBeDefined();
    const back = restoreSet(without, removed!);
    expect(back.exercises[0]?.sets.map((item) => item.id)).toEqual([
      uuid(2001),
      uuid(2002),
      uuid(2003),
      uuid(2004),
    ]);
    expect(restoreSet(back, removed!)).toBe(back);
  });

  it('AC-019: „+2,5 kg“ erhöht nur offene Sätze mit Gewicht, höchstens 1000 kg', () => {
    const raised = raiseOpenSets(three, uuid(1001), 2.5);
    expect(raised.exercises[0]?.sets.map((item) => item.weightKg)).toEqual([
      52.5,
      57.5,
      40,
      undefined,
    ]);
    const heavy = workout({ exercises: [exercise(1, [set(1, { reps: 1, weightKg: 999 })])] });
    expect(raiseOpenSets(heavy, uuid(1001), 2.5).exercises[0]?.sets[0]?.weightKg).toBe(999);
  });

  it('AC-019: „+1 Wdh.“ bei „Wdh.“ erhöht die Wiederholungen', () => {
    const raised = raiseOpenSets(three, uuid(1002), 1);
    expect(raised.exercises[1]?.sets[0]?.reps).toBe(11);
    expect(raiseLabel('weight_reps', 2.5)).toBe('+2,5 kg');
    expect(raiseLabel('reps', 1)).toBe('+1 Wdh.');
    expect(raiseLabel('time', 5)).toBe('+5 s');
    expect(raiseLabel('distance_time', 5)).toBeUndefined();
  });

  // Spec 0154, REQ-017: „Alle wie geplant“ replaces „Alle Sätze abhaken“.
  it('AC-020: „Alle wie geplant“, verschieben nach oben und unten', () => {
    const ticked = allAsPlanned(three, uuid(1001), NOW);
    expect(ticked.exercises[0]?.sets.every((item) => item.doneAt !== undefined)).toBe(true);
    expect(ticked.exercises[0]?.sets[2]?.doneAt).toBe(NOW);
    const moved = moveExercise(three, uuid(1002), -1);
    expect(moved.exercises.map((item) => item.name)).toEqual(['Klimmzüge', 'Bankdrücken']);
    expect(moveExercise(three, uuid(1001), -1)).toBe(three);
    expect(moveExercise(three, uuid(1002), 1)).toBe(three);
  });

  it('AC-021: „Zusatzgewicht“ an und aus', () => {
    const on = toggleAddedWeight(three, uuid(1002));
    expect(on.exercises[1]?.addedWeight).toBe(true);
    expect(WorkoutSchema.safeParse(on).success).toBe(true);
    const off = toggleAddedWeight(on, uuid(1002));
    expect('addedWeight' in (off.exercises[1] ?? {})).toBe(false);
  });
});

describe('REQ-013: Eintippen = gemacht', () => {
  const TODAY = '2026-12-11';
  const LATER = '2026-12-11T18:30:00.000Z';
  const planned = workout({
    exercises: [exercise(1, [set(1, { reps: 8, weightKg: 50 }), set(2, { reps: 8 })])],
  });

  it('AC-031: ein getippter Wert hakt den Satz sofort ab', () => {
    const typed = enterSetValue(planned, uuid(1001), uuid(2001), 'weightKg', 55, {
      now: LATER,
      today: TODAY,
    });
    expect(typed.exercises[0]?.sets[0]).toMatchObject({ weightKg: 55, doneAt: LATER });
    expect(settleStatus(typed).status).toBe('done');
  });

  // Spec 0154, REQ-017: the field shows the plan only as a placeholder, so typing it is done.
  it('AC-032: übernommene Werte bleiben offen, bis man einen einträgt, auch den geplanten', () => {
    expect(planned.exercises[0]?.sets[0]?.doneAt).toBeUndefined();
    const typed = enterSetValue(planned, uuid(1001), uuid(2001), 'weightKg', 50, {
      now: LATER,
      today: TODAY,
    });
    expect(typed.exercises[0]?.sets[0]).toMatchObject({
      weightKg: 50,
      planWeightKg: 50,
      doneAt: LATER,
    });
  });

  it('AC-032: ein abgehakter Satz behält seine Zeit', () => {
    const ticked = toggleSet(planned, uuid(1001), uuid(2001), NOW);
    const typed = enterSetValue(ticked, uuid(1001), uuid(2001), 'reps', 10, {
      now: LATER,
      today: TODAY,
    });
    expect(typed.exercises[0]?.sets[0]).toMatchObject({ reps: 10, doneAt: NOW });
  });

  it('AC-033: in einem Training nach heute hakt nichts ab', () => {
    const tomorrow = { ...planned, date: '2026-12-12' };
    expect(ticksOnEntry(tomorrow, TODAY)).toBe(false);
    expect(ticksOnEntry(planned, TODAY)).toBe(true);
    expect(ticksOnEntry({ ...planned, date: '2026-12-01' }, TODAY)).toBe(true);
    const typed = enterSetValue(tomorrow, uuid(1001), uuid(2001), 'weightKg', 55, {
      now: LATER,
      today: TODAY,
    });
    expect(typed.exercises[0]?.sets[0]).toEqual({ id: uuid(2001), reps: 8, weightKg: 55 });
  });

  it('AC-031: ein geleertes Feld hakt nicht ab', () => {
    const cleared = enterSetValue(planned, uuid(1001), uuid(2001), 'weightKg', undefined, {
      now: LATER,
      today: TODAY,
    });
    expect(cleared.exercises[0]?.sets[0]).toEqual({ id: uuid(2001), reps: 8 });
  });
});

describe('REQ-011: ein gemeinsames Training', () => {
  it('AC-029: „Übung hinzufügen“ für alle fügt nur hinzu, was einem Training fehlt', () => {
    // Her plan's change already reached my planned copy (spec 0143, followPlan).
    const mine = workout({
      exercises: [exercise(1, [], { name: 'Wadenheben', exerciseId: null })],
    });
    const ids = [uuid(9001), uuid(9002)];
    const added = addExercisesOnce(
      mine,
      [
        { exerciseId: null, name: 'wadenheben', logType: 'weight_reps' },
        { exerciseId: uuid(500), name: 'Bankdrücken', logType: 'weight_reps' },
      ],
      () => ids.shift() ?? uuid(9999),
    );
    expect(added.exercises.map((item) => [item.id, item.name])).toEqual([
      [uuid(1001), 'Wadenheben'],
      [uuid(9001), 'Bankdrücken'],
    ]);
    const again = addExercisesOnce(
      added,
      [{ exerciseId: uuid(500), name: 'Bankdrücken', logType: 'weight_reps' }],
      () => uuid(9003),
    );
    expect(again).toBe(added);
  });
});
