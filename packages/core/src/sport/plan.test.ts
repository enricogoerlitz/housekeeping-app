import { describe, expect, it } from 'vitest';

import type { Exercise, Equipment } from '../sport-catalog';
import type { ActivitySeries } from '../types';
import { WorkoutSchema, type Workout, type WorkoutExercise, type WorkoutSet } from '../workouts';
import { weekNumbers } from './progress';
import {
  entryPrimaryAction,
  preferredPlanEntry,
  defaultProgressionStep,
  defaultStepLabel,
  nextPlanDay,
  nextSeriesEntry,
  parseProgressionStep,
  planExercises,
  progressionSettings,
  progressionStepProblem,
  startableWorkouts,
  startPlannedWorkout,
  upcomingWorkouts,
} from './plan';
import { newWorkout, toggleSet } from './training';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const HOUSEHOLD = uuid(1);
const ENRICO = uuid(2);
const NADJA = uuid(3);
const BENCH = uuid(500);
const SERIES = uuid(600);

let ids = 9000;
const newId = () => uuid((ids += 1));

/** A planned set: values, no tick. */
const open = (n: number, reps: number, weightKg?: number): WorkoutSet => ({
  id: uuid(2000 + n),
  reps,
  ...(weightKg === undefined ? {} : { weightKg }),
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
    durationS: null,
    date: '2026-12-18',
    exercises: [exercise(1, [open(1, 8, 75), open(2, 8, 75), open(3, 8, 75)])],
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
  it('AC-005: a new training is planned without a duration, valid for the schema', () => {
    const plan = newWorkout({
      id: uuid(70),
      householdId: HOUSEHOLD,
      memberId: ENRICO,
      sportKey: 'strength',
      name: 'Oberkörper',
      date: '2026-12-12',
      now: '2026-12-11T10:00:00.000Z',
    });
    expect(plan).toMatchObject({ status: 'planned', durationS: null });
    expect(plan).not.toHaveProperty('startedAt');
    expect(WorkoutSchema.safeParse(plan).success).toBe(true);
  });

  it('spec 0148: planExercises copies the values as open sets with new ids and drops empty sets', () => {
    const source = [
      exercise(
        1,
        [
          { ...open(1, 8, 75), doneAt: '2026-12-15T18:10:00.000Z', note: 'schwer' },
          open(2, 8, 75),
          { id: uuid(2003) },
        ],
        { addedWeight: true, note: 'Griff weit' },
      ),
    ];
    const copied = planExercises(source, newId);
    expect(copied[0]).toMatchObject({ exerciseId: BENCH, name: 'Bankdrücken', addedWeight: true });
    expect(copied[0]).not.toHaveProperty('note');
    expect(copied[0]!.id).not.toBe(source[0]!.id);
    expect(copied[0]!.sets.map(({ id: _id, ...rest }) => rest)).toEqual([
      { reps: 8, weightKg: 75 },
      { reps: 8, weightKg: 75 },
    ]);
    expect(copied[0]!.sets[0]!.id).not.toBe(uuid(2001));
  });
});

describe('starting a planned training (REQ-003)', () => {
  it('spec 0148: on its day nothing changes: it stays planned, the sets stay open', () => {
    const plan = planned({ date: '2026-12-15' });
    expect(startPlannedWorkout(plan, '2026-12-15')).toBe(plan);
    expect(plan.exercises[0]!.sets[0]).toEqual({ id: uuid(2001), reps: 8, weightKg: 75 });
  });

  it('AC-010: started on another day it takes that day and leaves the Termin', () => {
    const plan = planned({ seriesId: SERIES, occurrenceDate: '2026-12-18' });
    const moved = startPlannedWorkout(plan, '2026-12-17');
    expect(moved).toMatchObject({
      status: 'planned',
      date: '2026-12-17',
      seriesId: null,
      occurrenceDate: null,
    });
    expect(WorkoutSchema.safeParse(moved).success).toBe(true);
    const onTheDay = startPlannedWorkout(plan, '2026-12-18');
    expect(onTheDay).toMatchObject({ seriesId: SERIES, occurrenceDate: '2026-12-18' });
  });

  it('spec 0148: ticking the first set of the moved training is what makes it done', () => {
    const moved = startPlannedWorkout(planned(), '2026-12-17');
    const ticked = toggleSet(moved, uuid(1001), uuid(2001), '2026-12-17T18:05:00.000Z');
    expect(ticked.exercises[0]!.sets[0]!.doneAt).toBe('2026-12-17T18:05:00.000Z');
  });

  it('a training that is not planned stays as it is', () => {
    const done = workout(1);
    expect(startPlannedWorkout(done, '2026-12-15')).toBe(done);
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

describe('the standard step and the settings (spec 0140, REQ-006, REQ-007)', () => {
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
});

describe('Als Nächstes (REQ-010)', () => {
  it('AC-032: planned ones after today, earliest first, of the people shown, at most five', () => {
    const mine = planned({ id: uuid(80), date: '2026-12-16' });
    const hers = planned({ id: uuid(81), date: '2026-12-17', memberId: NADJA });
    const earlier = planned({ id: uuid(82), date: '2026-12-11' });
    // Spec 0155, REQ-002: today's stands under „Training heute“.
    const today = planned({ id: uuid(83), date: '2026-12-10' });
    const done = workout(1);
    expect(
      upcomingWorkouts([hers, done, mine, earlier, today], [ENRICO, NADJA], '2026-12-10').map(
        (w) => w.id,
      ),
    ).toEqual([uuid(82), uuid(80), uuid(81)]);
    expect(upcomingWorkouts([hers, mine], [ENRICO], '2026-12-10').map((w) => w.id)).toEqual([
      uuid(80),
    ]);
    const many = Array.from({ length: 7 }, (_, index) =>
      planned({ id: uuid(300 + index), date: `2026-12-2${index}` }),
    );
    expect(upcomingWorkouts(many, [ENRICO], '2026-12-10')).toHaveLength(5);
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
    expect(entryPrimaryAction('start', { status: 'done' })).toBe('open');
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
