import { describe, expect, it } from 'vitest';

import type { ActivitySeries } from '../types';
import type { Workout, WorkoutExercise, WorkoutSet } from '../workouts';
import { WorkoutSchema } from '../workouts';
import { startPlannedWorkout } from './plan';
import { sportUsesExercises } from './training';
import {
  canSaveAsTemplate,
  likeLastTime,
  planExercises,
  sortTemplates,
  templateChoices,
  templateFromWorkout,
  templateLastUsed,
  templateNameProblem,
  templatePlanDay,
  templateSubtitle,
  templateWorkout,
  WorkoutTemplateSchema,
  type WorkoutTemplate,
} from './templates';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const HOUSEHOLD = uuid(1);
const ENRICO = uuid(2);
const NADJA = uuid(3);
const BENCH = uuid(500);
const ROW = uuid(501);
const SERIES = uuid(600);

let ids = 9000;
const newId = () => uuid((ids += 1));

const done = (
  n: number,
  reps: number,
  weightKg: number,
  target?: [number, number],
): WorkoutSet => ({
  id: uuid(2000 + n),
  reps,
  weightKg,
  doneAt: '2026-12-15T18:10:00.000Z',
  ...(target ? { targetReps: target[0], targetWeightKg: target[1] } : {}),
});
const open = (n: number, reps: number, weightKg: number): WorkoutSet => ({
  id: uuid(2000 + n),
  reps,
  weightKg,
});
const soll = (n: number, reps: number, weightKg: number): WorkoutSet => ({
  id: uuid(2000 + n),
  targetReps: reps,
  targetWeightKg: weightKg,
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

const template = (n: number, values: Partial<WorkoutTemplate> = {}): WorkoutTemplate => ({
  id: uuid(300 + n),
  name: 'Oberkörper A',
  sportKey: 'strength',
  exercises: [exercise(1, [soll(1, 8, 75)])],
  createdBy: ENRICO,
  ...values,
});

const increase = () => ({ rule: 'increase' as const, step: 2.5 });

describe('Als Vorlage speichern (REQ-001)', () => {
  it('AC-001: ticked sets become the Soll with their Ist, open sets without Soll and empty exercises go', () => {
    const from = workout(1, {
      exercises: [
        exercise(1, [done(1, 8, 75), done(2, 8, 75), done(3, 6, 77.5)]),
        exercise(2, [open(4, 12, 50)], { exerciseId: ROW, name: 'Latzug' }),
      ],
    });
    const saved = templateFromWorkout(from, {
      id: uuid(301),
      name: '  Oberkörper A ',
      createdBy: ENRICO,
      newId,
    });
    expect(saved).toMatchObject({ id: uuid(301), name: 'Oberkörper A', sportKey: 'strength' });
    expect(saved.exercises).toHaveLength(1);
    const [bench] = saved.exercises;
    expect(bench).toMatchObject({ exerciseId: BENCH, name: 'Bankdrücken', logType: 'weight_reps' });
    expect(bench!.sets.map(({ id: _id, ...rest }) => rest)).toEqual([
      { targetReps: 8, targetWeightKg: 75 },
      { targetReps: 8, targetWeightKg: 75 },
      { targetReps: 6, targetWeightKg: 77.5 },
    ]);
    // New ids: the template does not share ids with the training.
    expect(bench!.id).not.toBe(uuid(1001));
    expect(bench!.sets[0]!.id).not.toBe(uuid(2001));
    expect(WorkoutTemplateSchema.safeParse(saved).success).toBe(true);
  });

  it('AC-001: a done Soll-Satz takes its Ist, an open one keeps its Soll', () => {
    const from = workout(2, {
      exercises: [exercise(1, [done(1, 7, 75, [8, 75]), soll(2, 8, 75)])],
    });
    const saved = templateFromWorkout(from, { id: uuid(302), name: 'A', createdBy: ENRICO, newId });
    expect(saved.exercises[0]!.sets.map(({ id: _id, ...rest }) => rest)).toEqual([
      { targetReps: 7, targetWeightKg: 75 },
      { targetReps: 8, targetWeightKg: 75 },
    ]);
  });

  it('AC-002: a planned training keeps its Soll and an exercise without a set', () => {
    const from = workout(3, {
      status: 'planned',
      startedAt: null,
      durationS: null,
      name: 'Beine',
      exercises: [
        exercise(1, [soll(1, 5, 100), soll(2, 5, 100), soll(3, 5, 100)], { name: 'Kniebeuge' }),
        exercise(2, [], { exerciseId: null, name: 'Wadenheben', restS: 60 }),
      ],
    });
    const saved = templateFromWorkout(from, {
      id: uuid(303),
      name: 'Beine',
      createdBy: ENRICO,
      newId,
    });
    expect(saved.exercises.map((item) => [item.name, item.sets.length])).toEqual([
      ['Kniebeuge', 3],
      ['Wadenheben', 0],
    ]);
    expect(saved.exercises[1]).toMatchObject({ exerciseId: null, restS: 60 });
  });

  it('AC-003: only finished or planned trainings with exercises of a present member', () => {
    const bench = [exercise(1, [done(1, 8, 75)])];
    expect(canSaveAsTemplate(workout(4, { exercises: bench }))).toBe(true);
    expect(
      canSaveAsTemplate(
        workout(4, { status: 'planned', startedAt: null, durationS: null, exercises: bench }),
      ),
    ).toBe(true);
    expect(
      canSaveAsTemplate(workout(4, { status: 'running', durationS: null, exercises: bench })),
    ).toBe(false);
    expect(canSaveAsTemplate(workout(4, { exercises: [] }))).toBe(false);
    expect(canSaveAsTemplate(workout(4, { memberId: null, exercises: bench }))).toBe(false);
  });

  it('AC-029: a Sportart of a newer app version is not saved, the database would refuse it', () => {
    const bench = [exercise(1, [done(1, 8, 75)])];
    expect(canSaveAsTemplate(workout(4, { sportKey: 'quidditch', exercises: bench }))).toBe(false);
  });

  it('AC-004: the name has 1 to 80 characters, not only spaces, one line', () => {
    expect(templateNameProblem('Oberkörper A')).toBeUndefined();
    expect(templateNameProblem('')).toBe('1 bis 80 Zeichen');
    expect(templateNameProblem('   ')).toBe('1 bis 80 Zeichen');
    expect(templateNameProblem('x'.repeat(81))).toBe('1 bis 80 Zeichen');
    expect(templateNameProblem(` ${'x'.repeat(80)} `)).toBeUndefined();
    expect(templateNameProblem('a\u0007b')).toBe('1 bis 80 Zeichen');
  });
});

describe('Vorlagen unter „Pläne“ (REQ-002)', () => {
  const upper = template(1, { name: 'Oberkörper A' });
  const legs = template(2, { name: 'Beine' });
  const back = template(3, { name: 'Rücken' });
  const history = [
    workout(10, { name: 'oberkörper  a', date: '2026-12-07' }),
    workout(11, { name: 'Beine', date: '2026-12-09' }),
    // Another sport with the same name does not count, nor does a planned one.
    workout(12, { name: 'Rücken', sportKey: 'running', date: '2026-12-10' }),
    workout(13, {
      name: 'Rücken',
      status: 'planned',
      startedAt: null,
      durationS: null,
      date: '2026-12-20',
    }),
  ];

  it('AC-006: recently used first, then never used by name', () => {
    expect(sortTemplates([back, upper, legs], history).map((item) => item.name)).toEqual([
      'Beine',
      'Oberkörper A',
      'Rücken',
    ]);
    expect(templateLastUsed(upper, history)?.id).toBe(uuid(110));
    expect(templateLastUsed(back, history)).toBeUndefined();
  });

  it('AC-006: „6 Übungen · zuletzt Mo 7.12.“; one exercise, none, never used', () => {
    const six = template(4, {
      exercises: Array.from({ length: 6 }, (_, index) => exercise(10 + index, [])),
    });
    expect(templateSubtitle(six, history, '2026-12-11')).toBe('6 Übungen · zuletzt Mo 7.12.');
    expect(templateSubtitle(template(5), [], '2026-12-11')).toBe('1 Übung');
    expect(templateSubtitle(template(6, { exercises: [] }), [], '2026-12-11')).toBe('Keine Übung');
  });

  it('AC-019: the templates of the chosen sport, recently used first', () => {
    const run = template(7, { name: 'Intervalle', sportKey: 'running' });
    expect(
      templateChoices([upper, run, legs], 'strength', history).map((item) => item.name),
    ).toEqual(['Beine', 'Oberkörper A']);
  });
});

describe('Seite der Vorlage (REQ-003)', () => {
  it('AC-009: the editor shows the Vorlage as a planned training of mine with its exercises', () => {
    const upper = template(8, { name: 'Oberkörper A' });
    const shown = templateWorkout(upper, {
      householdId: HOUSEHOLD,
      memberId: ENRICO,
      today: '2026-12-11',
    });
    expect(shown).toMatchObject({
      id: upper.id,
      status: 'planned',
      memberId: ENRICO,
      sportKey: 'strength',
      name: 'Oberkörper A',
      date: '2026-12-11',
      exercises: upper.exercises,
    });
    expect(WorkoutSchema.safeParse(shown).success).toBe(true);
  });
});

describe('Einplanen aus der Vorlage (REQ-004)', () => {
  const mcfit: ActivitySeries = {
    id: SERIES,
    activityId: uuid(700),
    rule: { type: 'weekly', every: 1, weekdays: [2, 5] },
    startsOn: '2026-12-01',
    slotId: uuid(800),
    startsAt: '18:00',
    eaterIds: [],
    guests: 0,
  };

  it('AC-014: the next Termin of the series it was last trained at', () => {
    const history = [
      workout(20, {
        name: 'Oberkörper A',
        date: '2026-12-15',
        seriesId: SERIES,
        occurrenceDate: '2026-12-15',
      }),
    ];
    expect(templatePlanDay(template(1), history, [mcfit], [], '2026-12-16')).toEqual({
      date: '2026-12-18',
      seriesId: SERIES,
    });
  });

  it('AC-014: never used or without series: in a week', () => {
    expect(templatePlanDay(template(1), [], [mcfit], [], '2026-12-16')).toEqual({
      date: '2026-12-23',
      seriesId: null,
    });
  });
});

describe('Starten und Planen mit Übungen (REQ-005, REQ-006)', () => {
  it('AC-017, AC-020: fresh ids, only the Soll; started it shows the Soll as open sets', () => {
    const source = [exercise(1, [done(1, 8, 75, [8, 75]), soll(2, 8, 75)])];
    const copied = planExercises(source, newId);
    expect(copied[0]!.id).not.toBe(source[0]!.id);
    expect(copied[0]!.sets.map(({ id: _id, ...rest }) => rest)).toEqual([
      { targetReps: 8, targetWeightKg: 75 },
      { targetReps: 8, targetWeightKg: 75 },
    ]);
    const plan = WorkoutSchema.parse(
      workout(30, { status: 'planned', startedAt: null, durationS: null, exercises: copied }),
    );
    const started = startPlannedWorkout(plan, {
      now: '2026-12-16T18:00:00.000Z',
      today: '2026-12-16',
    });
    expect(started.exercises[0]!.sets[0]).toMatchObject({ reps: 8, weightKg: 75 });
    expect(started.exercises[0]!.sets[0]!.doneAt).toBeUndefined();
  });

  it('AC-021: only Sportarten with exercises', () => {
    expect(sportUsesExercises('strength', [])).toBe(true);
    expect(sportUsesExercises('running', [])).toBe(false);
    expect(
      sportUsesExercises('running', [
        { key: 'running', name: 'Laufen', icon: 'run', logForm: 'exercises' } as never,
      ]),
    ).toBe(true);
  });
});

describe('Wie letztes Mal (REQ-007)', () => {
  const lastMonday = workout(40, {
    date: '2026-12-14',
    startedAt: '2026-12-14T18:00:00.000Z',
    seriesId: SERIES,
    occurrenceDate: '2026-12-14',
    exercises: [exercise(1, [done(1, 8, 75), done(2, 8, 75)])],
  });
  const tuesday = workout(41, {
    name: 'John Reed',
    date: '2026-12-15',
    startedAt: '2026-12-15T18:00:00.000Z',
    exercises: [exercise(2, [done(3, 10, 60)], { exerciseId: ROW, name: 'Rudern' })],
  });

  it('AC-023: without Soll the Ist becomes the Soll', () => {
    const like = likeLastTime(
      [lastMonday],
      { memberId: ENRICO, sportKey: 'strength' },
      increase,
      newId,
    );
    expect(like?.from.id).toBe(lastMonday.id);
    expect(like?.exercises).toHaveLength(1);
    expect(like!.exercises[0]!.sets.map(({ id: _id, ...rest }) => rest)).toEqual([
      { targetReps: 8, targetWeightKg: 75 },
      { targetReps: 8, targetWeightKg: 75 },
    ]);
  });

  it('AC-023: the newest finished training of the sport', () => {
    expect(
      likeLastTime(
        [lastMonday, tuesday],
        { memberId: ENRICO, sportKey: 'strength' },
        increase,
        newId,
      )?.from.id,
    ).toBe(tuesday.id);
  });

  it('AC-024: the Fortschreibung wins: reached → + step, missed → the old Soll', () => {
    const reached = workout(42, {
      date: '2026-12-16',
      exercises: [
        exercise(1, [done(1, 8, 75, [8, 75]), done(2, 8, 75, [8, 75]), done(3, 8, 75, [8, 75])]),
        exercise(2, [done(4, 8, 50, [10, 50])], { exerciseId: ROW, name: 'Rudern' }),
      ],
    });
    const like = likeLastTime(
      [reached],
      { memberId: ENRICO, sportKey: 'strength' },
      increase,
      newId,
    );
    expect(like!.exercises[0]!.sets.map((set) => set.targetWeightKg)).toEqual([77.5, 77.5, 77.5]);
    expect(like!.exercises[1]!.sets.map(({ id: _id, ...rest }) => rest)).toEqual([
      { targetReps: 10, targetWeightKg: 50 },
    ]);
  });

  it('AC-025: at a Termin the last training at the same activity comes first', () => {
    const like = likeLastTime(
      [lastMonday, tuesday],
      { memberId: ENRICO, sportKey: 'strength', preferIds: new Set([lastMonday.id]) },
      increase,
      newId,
    );
    expect(like?.from.id).toBe(lastMonday.id);
    // Nothing there yet: the newest of the sport.
    expect(
      likeLastTime(
        [lastMonday, tuesday],
        { memberId: ENRICO, sportKey: 'strength', preferIds: new Set() },
        increase,
        newId,
      )?.from.id,
    ).toBe(tuesday.id);
  });

  it('AC-026: only finished trainings with something to take over', () => {
    const plannedOne = workout(43, {
      memberId: NADJA,
      status: 'planned',
      startedAt: null,
      durationS: null,
      exercises: [exercise(1, [soll(1, 8, 40)])],
    });
    const running = workout(44, {
      memberId: NADJA,
      status: 'running',
      durationS: null,
      exercises: [exercise(1, [done(1, 8, 40)])],
    });
    const nothingTicked = workout(45, {
      memberId: NADJA,
      exercises: [exercise(1, [open(1, 8, 40)])],
    });
    const otherSport = workout(46, {
      memberId: NADJA,
      sportKey: 'cardio',
      exercises: [exercise(1, [done(1, 8, 40)])],
    });
    expect(
      likeLastTime(
        [plannedOne, running, nothingTicked, otherSport],
        { memberId: NADJA, sportKey: 'strength' },
        increase,
        newId,
      ),
    ).toBeUndefined();
  });

  it('AC-027: the chosen person’s last training, not mine', () => {
    const nadja = workout(47, {
      memberId: NADJA,
      date: '2026-12-10',
      exercises: [exercise(1, [done(1, 10, 30)])],
    });
    expect(
      likeLastTime([lastMonday, nadja], { memberId: NADJA, sportKey: 'strength' }, increase, newId)
        ?.from.id,
    ).toBe(nadja.id);
  });
});

describe('WorkoutTemplateSchema (REQ-008)', () => {
  it('AC-029: refuses a blank name, an unknown shape or more than 50 exercises', () => {
    expect(WorkoutTemplateSchema.safeParse(template(1)).success).toBe(true);
    expect(WorkoutTemplateSchema.safeParse(template(1, { createdBy: null })).success).toBe(true);
    expect(WorkoutTemplateSchema.safeParse(template(1, { name: ' ' })).success).toBe(false);
    expect(WorkoutTemplateSchema.safeParse(template(1, { name: 'x'.repeat(81) })).success).toBe(
      false,
    );
    expect(
      WorkoutTemplateSchema.safeParse({ ...template(1), exercises: 'Bankdrücken' }).success,
    ).toBe(false);
    expect(
      WorkoutTemplateSchema.safeParse(
        template(1, {
          exercises: Array.from({ length: 51 }, (_, index) => exercise(100 + index, [])),
        }),
      ).success,
    ).toBe(false);
    expect(
      WorkoutTemplateSchema.safeParse(
        template(1, {
          exercises: [exercise(1, [], { name: 'x'.repeat(60) }), exercise(2, [])].map(
            (item, index) => ({ ...item, note: 'y'.repeat(index === 0 ? 70_000 : 1) }),
          ),
        }),
      ).success,
    ).toBe(false);
  });
});
