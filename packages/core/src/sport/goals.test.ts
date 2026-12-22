import { describe, expect, it } from 'vitest';

import { addDays } from '../dates';
import type { Workout, WorkoutExercise, WorkoutSet } from '../workouts';
import {
  chartGoals,
  chartGoalText,
  checkGoalDraft,
  checkGoalTarget,
  distanceHint,
  exerciseGoalChoices,
  formatGoalValue,
  goalClosedText,
  goalProgress,
  goalProgressText,
  goalSections,
  goalState,
  goalStreakText,
  goalTitle,
  goalWindow,
  goalWindowChoice,
  hasDistance,
  linearTrend,
  goalPeriodEnd,
  goalPeriodStart,
  projectionText,
  todayGoals,
  trendText,
  windowLabels,
  type SportGoal,
} from './goals';
import { trainingDistanceM } from './track';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const HOUSEHOLD = uuid(1);
const ENRICO = uuid(2);
const NADJA = uuid(3);
const BENCH = uuid(500);
const PLANK = uuid(501);
const TREADMILL = uuid(502);
/** Wednesday of KW 50 (07.–13.12.2026). */
const TODAY = '2026-12-09';

let next = 100;
const id = () => uuid(next++);

const lift = (reps: number, weightKg: number, ticked = true): WorkoutSet => ({
  id: id(),
  reps,
  weightKg,
  ...(ticked ? { doneAt: '2026-12-01T18:00:00.000Z' } : {}),
});

const bench = (sets: WorkoutSet[]): WorkoutExercise => ({
  id: id(),
  exerciseId: BENCH,
  name: 'Bankdrücken',
  logType: 'weight_reps',
  sets,
});

const treadmill = (meters: number, ticked = true): WorkoutExercise => ({
  id: id(),
  exerciseId: TREADMILL,
  name: 'Laufband',
  logType: 'distance_time',
  sets: [
    {
      id: id(),
      distanceM: meters,
      durationS: 600,
      ...(ticked ? { doneAt: '2026-12-01T18:00:00Z' } : {}),
    },
  ],
});

function training(date: string, values: Partial<Workout> & { minutes?: number } = {}): Workout {
  const { minutes = 60, ...rest } = values;
  return {
    id: id(),
    householdId: HOUSEHOLD,
    memberId: ENRICO,
    sportKey: 'strength',
    name: null,
    date,
    status: 'done',
    durationS: minutes * 60,
    note: null,
    capture: null,
    exercises: [],
    editedAt: `${date}T19:00:00.000Z`,
    planEntryId: null,
    seriesId: null,
    occurrenceDate: null,
    ...rest,
  };
}

function goal(values: Partial<SportGoal> = {}): SportGoal {
  return {
    id: id(),
    memberId: ENRICO,
    shared: false,
    kind: 'frequency',
    period: 'week',
    target: 3,
    startsOn: '2026-12-07',
    ...values,
  };
}

const benchGoal = (values: Partial<SportGoal> = {}) =>
  goal({
    kind: 'performance',
    period: undefined,
    metric: 'weight',
    exerciseId: BENCH,
    exerciseName: 'Bankdrücken',
    target: 90,
    startsOn: TODAY,
    endsOn: '2027-03-31',
    ...values,
  });

const series = (weights: [string, number][]) =>
  weights.map(([date, weight]) => training(date, { exercises: [bench([lift(5, weight)])] }));

describe('periods (Entscheidung 5)', () => {
  it('weeks are Monday to Sunday, months, quarters and years are calendar periods', () => {
    expect(goalPeriodStart(TODAY, 'week')).toBe('2026-12-07');
    expect(goalPeriodEnd(TODAY, 'week')).toBe('2026-12-13');
    expect(goalPeriodStart(TODAY, 'month')).toBe('2026-12-01');
    expect(goalPeriodEnd(TODAY, 'month')).toBe('2026-12-31');
    expect(goalPeriodStart('2026-11-15', 'quarter')).toBe('2026-10-01');
    expect(goalPeriodEnd('2026-11-15', 'quarter')).toBe('2026-12-31');
    expect(goalPeriodStart('2027-02-28', 'quarter')).toBe('2027-01-01');
    expect(goalPeriodEnd('2027-02-28', 'quarter')).toBe('2027-03-31');
    expect(goalPeriodStart(TODAY, 'year')).toBe('2026-01-01');
    expect(goalPeriodEnd(TODAY, 'year')).toBe('2026-12-31');
  });

  it('REQ-001: „Jede Woche“, „Nur diese Woche“, „Nur nächste Woche“ and back', () => {
    expect(goalWindow('ongoing', 'week', TODAY)).toEqual({ startsOn: '2026-12-07' });
    expect(goalWindow('this', 'week', TODAY)).toEqual({
      startsOn: '2026-12-07',
      endsOn: '2026-12-13',
    });
    expect(goalWindow('next', 'year', TODAY)).toEqual({
      startsOn: '2027-01-01',
      endsOn: '2027-12-31',
    });
    expect(goalWindowChoice(goal({ startsOn: '2026-11-02' }), TODAY)).toBe('ongoing');
    expect(goalWindowChoice(goal({ endsOn: '2026-12-13' }), TODAY)).toBe('this');
    expect(
      goalWindowChoice(
        goal({ period: 'year', startsOn: '2027-01-01', endsOn: '2027-12-31' }),
        TODAY,
      ),
    ).toBe('next');
    expect(goalWindowChoice(goal({ startsOn: '2026-11-30', endsOn: '2026-12-06' }), TODAY)).toBe(
      'other',
    );
  });

  it('REQ-001, AC-010: the chips say what the window is', () => {
    expect(windowLabels('week', TODAY)).toEqual({
      ongoing: 'Jede Woche',
      this: 'Nur diese Woche',
      next: 'Nur nächste Woche',
    });
    expect(windowLabels('month', TODAY)).toEqual({
      ongoing: 'Jeden Monat',
      this: 'Nur Dezember',
      next: 'Nur Januar',
    });
    expect(windowLabels('quarter', TODAY).next).toBe('Nur 1. Quartal 2027');
    expect(windowLabels('year', TODAY)).toEqual({
      ongoing: 'Jedes Jahr',
      this: 'Nur 2026',
      next: 'Nur 2027',
    });
  });
});

describe('targets (AC-002, AC-005, AC-008)', () => {
  it('AC-002: Häufigkeit 1–14 per week, 1–60 per month, whole numbers', () => {
    expect(checkGoalTarget('3', { kind: 'frequency', period: 'week' })).toEqual({ value: 3 });
    expect(checkGoalTarget('0', { kind: 'frequency', period: 'week' }).error).toBe(
      'Zwischen 1 und 14',
    );
    expect(checkGoalTarget('15', { kind: 'frequency', period: 'week' }).error).toBe(
      'Zwischen 1 und 14',
    );
    expect(checkGoalTarget('61', { kind: 'frequency', period: 'month' }).error).toBe(
      'Zwischen 1 und 60',
    );
    expect(checkGoalTarget('60', { kind: 'frequency', period: 'month' })).toEqual({ value: 60 });
    expect(checkGoalTarget('2,5', { kind: 'frequency', period: 'week' }).error).toBe(
      'Ohne Nachkommastelle',
    );
    expect(checkGoalTarget('', { kind: 'frequency', period: 'week' })).toEqual({
      value: undefined,
    });
  });

  it('AC-005: Menge 1–9 999 km, 0,5–2 000 Stunden, one decimal', () => {
    expect(checkGoalTarget('100', { kind: 'amount', metric: 'km' })).toEqual({ value: 100 });
    expect(checkGoalTarget('0', { kind: 'amount', metric: 'km' }).error).toBe(
      'Zwischen 1 und 9999 km',
    );
    expect(checkGoalTarget('10000', { kind: 'amount', metric: 'km' }).error).toBeDefined();
    expect(checkGoalTarget('2001', { kind: 'amount', metric: 'hours' }).error).toBe(
      'Zwischen 0,5 und 2000 Stunden',
    );
    expect(checkGoalTarget('0,5', { kind: 'amount', metric: 'hours' })).toEqual({ value: 0.5 });
    expect(checkGoalTarget('1,25', { kind: 'amount', metric: 'km' }).error).toBe(
      'Höchstens eine Nachkommastelle',
    );
  });

  it('AC-008: Leistung in kg, Wdh. or m:ss', () => {
    expect(checkGoalTarget('90', { kind: 'performance', metric: 'weight' })).toEqual({
      value: 90,
    });
    expect(checkGoalTarget('1001', { kind: 'performance', metric: 'weight' }).error).toBe(
      'Zwischen 1 und 1000 kg',
    );
    expect(checkGoalTarget('abc', { kind: 'performance', metric: 'weight' }).error).toBe(
      'Keine Zahl',
    );
    expect(checkGoalTarget('0', { kind: 'performance', metric: 'reps' }).error).toBeDefined();
    expect(checkGoalTarget('2:00', { kind: 'performance', metric: 'time' })).toEqual({
      value: 120,
    });
    expect(checkGoalTarget('0:00', { kind: 'performance', metric: 'time' }).error).toBe(
      'Mindestens 0:01',
    );
    expect(checkGoalTarget('2 min', { kind: 'performance', metric: 'time' }).error).toBe(
      'Zeit wie 2:00',
    );
  });

  it('AC-008, AC-011: a whole draft is checked like the database checks it', () => {
    const base = {
      kind: 'frequency' as const,
      shared: false,
      period: 'week' as const,
      target: 3,
      startsOn: '2026-12-07',
    };
    expect(checkGoalDraft(base, TODAY)).toBeUndefined();
    expect(checkGoalDraft({ ...base, target: 15 }, TODAY)).toBe('Zwischen 1 und 14');
    expect(checkGoalDraft({ ...base, period: undefined }, TODAY)).toBe('Wähle einen Zeitraum');
    const perf = {
      kind: 'performance' as const,
      shared: false,
      metric: 'weight' as const,
      exerciseId: BENCH,
      exerciseName: 'Bankdrücken',
      target: 90,
      startsOn: TODAY,
      endsOn: '2027-03-31',
    };
    expect(checkGoalDraft(perf, TODAY)).toBeUndefined();
    expect(checkGoalDraft({ ...perf, exerciseId: undefined }, TODAY)).toBe('Wähle eine Übung');
    expect(checkGoalDraft({ ...perf, endsOn: TODAY }, TODAY)).toBe('„Bis“ liegt nach heute');
    expect(checkGoalDraft({ ...perf, endsOn: TODAY }, TODAY, { endsOnChanged: false })).toBe(
      undefined,
    );
    expect(checkGoalDraft({ ...perf, shared: true }, TODAY)).toBe(
      'Ein Leistungsziel gehört einer Person',
    );
    expect(checkGoalDraft({ ...base, endsOn: '2026-12-01' }, TODAY)).toBe(
      'Das Ende liegt vor dem Anfang',
    );
  });

  it('formats values in their unit', () => {
    expect(formatGoalValue(90, 'weight')).toBe('90 kg');
    expect(formatGoalValue(77.5, 'weight')).toBe('77,5 kg');
    expect(formatGoalValue(12, 'reps')).toBe('12 Wdh.');
    expect(formatGoalValue(120, 'time')).toBe('2:00');
    expect(formatGoalValue(100, 'km')).toBe('100 km');
    expect(formatGoalValue(1, 'hours')).toBe('1 Stunde');
    expect(formatGoalValue(1.7, 'hours')).toBe('1,7 Stunden');
  });
});

describe('titles (Entscheidung 14)', () => {
  it('AC-001, AC-003, AC-006, AC-007, AC-010: the title says the goal', () => {
    expect(goalTitle(goal())).toBe('3 × pro Woche');
    expect(goalTitle(goal({ period: 'month', target: 10 }))).toBe('10 × pro Monat');
    expect(
      goalTitle(goal({ kind: 'amount', metric: 'hours', period: 'quarter', target: 20 })),
    ).toBe('20 Stunden im Quartal');
    expect(goalTitle(goal({ kind: 'amount', metric: 'km', period: 'month', target: 100 }))).toBe(
      '100 km im Monat',
    );
    expect(goalTitle(goal({ kind: 'amount', metric: 'km', period: 'week', target: 20 }))).toBe(
      '20 km pro Woche',
    );
    expect(goalTitle(benchGoal())).toBe('Bankdrücken 90 kg bis 31.3.');
    expect(
      goalTitle(
        benchGoal({ metric: 'time', exerciseId: PLANK, exerciseName: 'Plank', target: 120 }),
      ),
    ).toBe('Plank 2:00 bis 31.3.');
    expect(
      goalTitle(
        goal({
          memberId: null,
          shared: true,
          kind: 'amount',
          metric: 'km',
          period: 'year',
          target: 400,
          startsOn: '2027-01-01',
          endsOn: '2027-12-31',
        }),
      ),
    ).toBe('Gemeinsam 400 km in 2027');
  });

  it('Entscheidung 14: a goal of one period names it', () => {
    expect(goalTitle(goal({ startsOn: '2026-12-14', endsOn: '2026-12-20' }))).toBe('3 × in KW 51');
    expect(
      goalTitle(
        goal({ period: 'month', target: 10, startsOn: '2026-12-01', endsOn: '2026-12-31' }),
      ),
    ).toBe('10 × im Dezember 2026');
    expect(
      goalTitle(
        goal({
          kind: 'amount',
          metric: 'hours',
          period: 'quarter',
          target: 20,
          startsOn: '2027-01-01',
          endsOn: '2027-03-31',
        }),
      ),
    ).toBe('20 Stunden im 1. Quartal 2027');
  });
});

describe('Häufigkeit (REQ-007)', () => {
  it('AC-020: two trainings this week of three, four days left', () => {
    const workouts = [training('2026-12-07'), training('2026-12-09')];
    const g = goal();
    const progress = goalProgress(g, workouts, TODAY);
    expect(progress).toMatchObject({ value: 2, target: 3, daysLeft: 4 });
    expect(goalProgressText(g, progress, TODAY)).toBe('2 von 3 · noch 4 Tage');
    expect(goalState(g, progress, TODAY)).toBe('active');
  });

  it('AC-020: reached in the running week, and the last day', () => {
    const workouts = [training('2026-12-07'), training('2026-12-08'), training('2026-12-09')];
    const g = goal();
    expect(goalProgressText(g, goalProgress(g, workouts, TODAY), TODAY)).toBe('3 von 3 · erreicht');
    const sunday = goalProgress(g, [], '2026-12-13');
    expect(goalProgressText(g, sunday, '2026-12-13')).toBe('0 von 3 · letzter Tag');
    expect(goalProgressText(g, goalProgress(g, [], '2026-12-12'), '2026-12-12')).toBe(
      '0 von 3 · noch 1 Tag',
    );
  });

  it('AC-021: weeks in a row with the goal reached; the running week does not break it', () => {
    const weeks = (monday: string, count: number) =>
      Array.from({ length: count }, (_, day) => training(addDays(monday, day)));
    const workouts = [
      ...weeks('2026-11-09', 2), // KW 46
      ...weeks('2026-11-16', 3), // KW 47
      ...weeks('2026-11-23', 3), // KW 48
      ...weeks('2026-11-30', 3), // KW 49
      training('2026-12-07'), // KW 50
    ];
    const g = goal({ startsOn: '2026-11-09' });
    const progress = goalProgress(g, workouts, TODAY);
    expect(progress.kind === 'period' && progress.streak).toBe(3);
    expect(goalStreakText(3, 'week')).toBe('3 Wochen in Folge');
    expect(goalStreakText(2, 'month')).toBe('2 Monate in Folge');
    expect(goalStreakText(1, 'week')).toBeUndefined();
    // Weeks before the goal started do not count.
    const late = goalProgress(goal({ startsOn: '2026-11-30' }), workouts, TODAY);
    expect(late.kind === 'period' && late.streak).toBe(1);
  });

  it('AC-022: a running training and Nadja’s do not count for Enrico', () => {
    const workouts = [
      training('2026-12-08', {
        status: 'planned',
        durationS: null,
      }),
      training('2026-12-08', { memberId: NADJA }),
    ];
    expect(goalProgress(goal(), workouts, TODAY)).toMatchObject({ value: 0 });
  });
});

describe('Menge (REQ-008)', () => {
  it('AC-023: km from ticked sets with a distance, with the projection to the month’s end', () => {
    const workouts = [
      training('2026-12-02', { exercises: [treadmill(20_000)] }),
      training('2026-12-08', { exercises: [treadmill(18_000), treadmill(5_000, false)] }),
      training('2026-11-30', { exercises: [treadmill(9_000)] }),
    ];
    const g = goal({ kind: 'amount', metric: 'km', period: 'month', target: 100 });
    const progress = goalProgress(g, workouts, TODAY);
    expect(goalProgressText(g, progress, TODAY)).toBe('38 von 100 km · noch 22 Tage');
    expect(projectionText(g, progress)).toBe('Hochrechnung ≈ 131 km');
  });

  it('AC-024: hours are the trainings’ duration', () => {
    const workouts = [
      training('2026-12-07', { minutes: 58 }),
      training('2026-12-09', { minutes: 45 }),
    ];
    const g = goal({ kind: 'amount', metric: 'hours', period: 'quarter', target: 20 });
    expect(goalProgressText(g, goalProgress(g, workouts, TODAY), TODAY)).toBe(
      '1,7 von 20 Stunden · noch 22 Tage',
    );
  });

  it('AC-025: no projection on the first day of the period, nor for Häufigkeit', () => {
    const g = goal({ kind: 'amount', metric: 'km', period: 'month', target: 100 });
    const first = goalProgress(
      g,
      [training('2026-12-01', { exercises: [treadmill(5000)] })],
      '2026-12-01',
    );
    expect(projectionText(g, first)).toBeUndefined();
    expect(projectionText(goal(), goalProgress(goal(), [], TODAY))).toBeUndefined();
  });

  it('spec 0139, AC-041: a run of 8,2 km counts 8,2 km, and the hint goes', () => {
    const g = goal({ kind: 'amount', metric: 'km', period: 'month', target: 100 });
    const run = training('2026-12-07', { sportKey: 'running', track: { distanceM: 8200 } });
    expect(goalProgressText(g, goalProgress(g, [run], TODAY), TODAY)).toBe(
      '8,2 von 100 km · noch 22 Tage',
    );
    expect(hasDistance([run])).toBe(true);
    expect(distanceHint(g, [run], 'active')).toBeUndefined();
  });

  it('AC-026: without any distance in the household, km stay 0 and say so', () => {
    const workouts = [training('2026-12-07')];
    expect(hasDistance(workouts)).toBe(false);
    expect(hasDistance([training('2026-12-07', { exercises: [treadmill(1000)] })])).toBe(true);
    expect(trainingDistanceM(training('2026-12-07', { exercises: [treadmill(1500)] }))).toBe(1500);
    const g = goal({ kind: 'amount', metric: 'km', period: 'month', target: 100 });
    expect(goalProgressText(g, goalProgress(g, workouts, TODAY), TODAY)).toBe(
      '0 von 100 km · noch 22 Tage',
    );
    expect(distanceHint(g, workouts, 'active')).toBe('Noch keine Strecke erfasst');
    expect(distanceHint(g, workouts, 'upcoming')).toBeUndefined();
    expect(
      distanceHint(g, [training('2026-12-07', { exercises: [treadmill(1000)] })], 'active'),
    ).toBeUndefined();
    expect(
      distanceHint(goal({ kind: 'amount', metric: 'hours', period: 'month' }), workouts, 'active'),
    ).toBeUndefined();
  });
});

describe('Leistung (REQ-009)', () => {
  it('AC-027: the best of 12 weeks and a trend that reaches the goal', () => {
    const workouts = series([
      ['2026-10-14', 70],
      ['2026-11-11', 75],
      ['2026-12-09', 80],
    ]);
    const g = benchGoal();
    const progress = goalProgress(g, workouts, TODAY);
    expect(goalProgressText(g, progress, TODAY)).toBe('80 kg');
    expect(trendText(g, progress)).toBe('Trend reicht: ≈ 100 kg am 31.3. (geschätzt)');
  });

  it('AC-032 (spec 0201): the bar runs from the best before the start, „bis“ only in the title', () => {
    const g = benchGoal({ target: 70, endsOn: '2027-02-16' });
    const workouts = series([
      ['2026-11-25', 60],
      ['2026-12-09', 65],
    ]);
    const progress = goalProgress(g, workouts, TODAY);
    expect(progress.kind === 'performance' && progress.fraction).toBe(0.5);
    expect(goalTitle(g)).toBe('Bankdrücken 70 kg bis 16.2.');
    expect(goalProgressText(g, progress, TODAY)).toBe('65 kg');
  });

  it('AC-032: without a value before the start the bar starts at 0; at or past the target it is full', () => {
    const g = benchGoal({ target: 70 });
    const only = goalProgress(g, series([['2026-12-09', 35]]), TODAY);
    expect(only.kind === 'performance' && only.fraction).toBe(0.5);
    const above = goalProgress(
      g,
      series([
        ['2026-11-25', 75],
        ['2026-12-09', 72.5],
      ]),
      TODAY,
    );
    expect(above.kind === 'performance' && above.fraction).toBe(1);
    const below = goalProgress(
      g,
      series([
        ['2026-11-25', 60],
        ['2026-12-09', 55],
      ]),
      TODAY,
    );
    expect(below.kind === 'performance' && below.fraction).toBe(0);
  });

  it('AC-028: a flat trend does not reach it', () => {
    const workouts = series([
      ['2026-11-18', 80],
      ['2026-11-25', 80],
      ['2026-12-02', 80],
    ]);
    const g = benchGoal();
    expect(trendText(g, goalProgress(g, workouts, TODAY))).toBe(
      'Trend reicht nicht: ≈ 80 kg am 31.3. (geschätzt)',
    );
  });

  it('AC-029: too few trainings for an estimate', () => {
    const workouts = series([
      ['2026-11-18', 75],
      ['2026-12-02', 80],
    ]);
    const g = benchGoal();
    expect(trendText(g, goalProgress(g, workouts, TODAY))).toBe(
      'Für eine Schätzung braucht es 3 Trainings mit Bankdrücken',
    );
    // Three on two days within a week are too short a span too.
    const close = series([
      ['2026-12-07', 75],
      ['2026-12-08', 77.5],
      ['2026-12-09', 80],
    ]);
    expect(trendText(g, goalProgress(g, close, TODAY))).toBe(
      'Für eine Schätzung braucht es 3 Trainings mit Bankdrücken',
    );
  });

  it('AC-016: reached by the first training from the start with the target', () => {
    const workouts = series([
      ['2026-12-01', 92.5], // before the goal: it does not reach it
      ['2027-02-12', 90],
      ['2027-02-20', 92.5],
    ]);
    const g = benchGoal();
    const progress = goalProgress(g, workouts, '2027-02-25');
    expect(goalState(g, progress, '2027-02-25')).toBe('reached');
    expect(goalClosedText(g, progress, 'reached')).toBe('Erreicht am 12.2.');
    expect(goalProgressText(g, progress, '2027-02-25')).toBe('92,5 kg · erreicht');
    expect(trendText(g, progress)).toBeUndefined();
  });

  it('AC-017: expired after its day', () => {
    const g = benchGoal();
    const progress = goalProgress(g, series([['2027-03-01', 85]]), '2027-04-01');
    expect(goalState(g, progress, '2027-04-01')).toBe('expired');
    expect(goalClosedText(g, progress, 'expired')).toBe('Abgelaufen am 31.3.');
  });

  it('counts the exercise by its id, without an id by its name; reps and time too', () => {
    const plank = (seconds: number, values: Partial<WorkoutExercise> = {}): WorkoutExercise => ({
      id: id(),
      exerciseId: PLANK,
      name: 'Plank',
      logType: 'time',
      sets: [{ id: id(), durationS: seconds, doneAt: '2026-12-01T18:00:00Z' }],
      ...values,
    });
    const workouts = [
      training('2026-12-01', { exercises: [plank(90)] }),
      training('2026-12-02', { exercises: [plank(100, { exerciseId: null, name: ' plank ' })] }),
      training('2026-12-03', {
        exercises: [plank(200, { exerciseId: uuid(999), name: 'Seitstütz' })],
      }),
    ];
    const g = benchGoal({ metric: 'time', exerciseId: PLANK, exerciseName: 'Plank', target: 120 });
    expect(goalProgressText(g, goalProgress(g, workouts, TODAY), TODAY)).toBe('1:40');
    const none = goalProgress(benchGoal(), [], TODAY);
    expect(goalProgressText(benchGoal(), none, TODAY)).toBe('noch kein Wert');
  });

  it('linearTrend: least squares; undefined for too few points', () => {
    expect(
      linearTrend([
        { x: 0, y: 1 },
        { x: 1, y: 3 },
        { x: 2, y: 5 },
      ]),
    ).toEqual({ intercept: 1, slope: 2 });
    expect(linearTrend([{ x: 0, y: 1 }])).toBeUndefined();
    expect(
      linearTrend([
        { x: 3, y: 1 },
        { x: 3, y: 2 },
      ]),
    ).toBeUndefined();
  });
});

describe('Gemeinsam (REQ-010)', () => {
  it('AC-030: one bar, a part per person, former members grey', () => {
    const g = goal({ memberId: null, shared: true, period: 'month', target: 10 });
    const workouts = [
      training('2026-12-01'),
      training('2026-12-02'),
      training('2026-12-03'),
      training('2026-12-04', { memberId: NADJA }),
      training('2026-12-05', { memberId: NADJA }),
      training('2026-12-06', { memberId: null }),
    ];
    const progress = goalProgress(g, workouts, TODAY);
    expect(progress.kind === 'period' && progress.segments).toEqual([
      { memberId: ENRICO, value: 3 },
      { memberId: NADJA, value: 2 },
      { memberId: null, value: 1 },
    ]);
    expect(goalProgressText(g, progress, TODAY)).toBe('6 von 10 · noch 22 Tage');
  });

  it('AC-010: before its first day it says when it starts', () => {
    const g = goal({
      memberId: null,
      shared: true,
      kind: 'amount',
      metric: 'km',
      period: 'year',
      target: 400,
      startsOn: '2027-01-01',
      endsOn: '2027-12-31',
    });
    const progress = goalProgress(g, [], TODAY);
    expect(goalState(g, progress, TODAY)).toBe('upcoming');
    expect(goalProgressText(g, progress, TODAY)).toBe('startet am 1.1.');
  });

  it('REQ-006: a goal of one period is reached once its sum reaches the target', () => {
    const g = goal({ startsOn: '2026-12-07', endsOn: '2026-12-13' });
    const workouts = [training('2026-12-07'), training('2026-12-08'), training('2026-12-08')];
    const progress = goalProgress(g, workouts, TODAY);
    expect(goalState(g, progress, TODAY)).toBe('reached');
    expect(goalClosedText(g, progress, 'reached')).toBe('Erreicht am 8.12.');
    // A recurring goal is never closed by reaching one week.
    const ongoing = goal();
    expect(goalState(ongoing, goalProgress(ongoing, workouts, TODAY), TODAY)).toBe('active');
  });
});

describe('where goals stand (REQ-006, REQ-011, REQ-012, REQ-013, REQ-014)', () => {
  const mine = goal();
  const nadjas = goal({
    memberId: NADJA,
    kind: 'amount',
    metric: 'km',
    period: 'month',
    target: 100,
  });
  const shared = goal({ memberId: null, shared: true, period: 'month', target: 10 });
  const archived = goal({ archivedOn: TODAY });
  const former = goal({ memberId: null });
  const reachedLongAgo = benchGoal({ startsOn: '2026-11-01' });
  const workouts = [training('2026-11-20', { exercises: [bench([lift(3, 90)])] })];

  it('AC-031: „Nur ich“ shows mine and the shared ones; „Alle“ everyone’s', () => {
    const goals = [mine, nadjas, shared];
    expect(todayGoals(goals, workouts, [ENRICO], TODAY).map((each) => each.goal)).toEqual([
      mine,
      shared,
    ]);
    expect(todayGoals(goals, workouts, [ENRICO, NADJA], TODAY).map((each) => each.goal)).toEqual(
      goals,
    );
  });

  it('AC-032: archived goals and ones reached more than 7 days ago are not on „Heute“', () => {
    const reachedNow = benchGoal({ startsOn: '2026-12-01' });
    const recent = [training('2026-12-05', { exercises: [bench([lift(3, 90)])] })];
    expect(todayGoals([archived, reachedLongAgo, former], workouts, [ENRICO], TODAY)).toEqual([]);
    expect(todayGoals([reachedNow], recent, [ENRICO], TODAY)).toHaveLength(1);
    expect(todayGoals([reachedNow], recent, [ENRICO], '2026-12-13')).toHaveLength(0);
  });

  it('AC-018, AC-038: „Abgeschlossen“ holds reached, expired, archived and former members’ goals', () => {
    const expired = benchGoal({ startsOn: '2026-09-01', endsOn: '2026-11-30', target: 100 });
    const sections = goalSections(
      [mine, archived, reachedLongAgo, expired, former, shared],
      workouts,
      [ENRICO],
      true,
      TODAY,
    );
    expect(sections.active.map((each) => each.goal)).toEqual([mine, shared]);
    expect(sections.closed.map((each) => each.goal)).toEqual(
      expect.arrayContaining([archived, reachedLongAgo, expired, former]),
    );
    expect(sections.closed).toHaveLength(4);
    expect(goalClosedText(archived, goalProgress(archived, [], TODAY), 'archived')).toBe(
      'Archiviert am 9.12.',
    );
    // Without „Alle“ the former members’ goals stay out.
    expect(
      goalSections([former], workouts, [ENRICO], false, TODAY).closed.map((each) => each.goal),
    ).toEqual([]);
  });

  it('AC-019: no goals, no sections', () => {
    expect(goalSections([], [], [ENRICO], true, TODAY)).toEqual({ active: [], closed: [] });
  });

  it('AC-036, AC-037: a goal line only for the exercise’s matching value of a person shown', () => {
    const g = benchGoal();
    const exercise = { key: `id:${BENCH}`, name: 'Bankdrücken' };
    expect(chartGoals([g, nadjas], [], exercise, 'weight', [ENRICO], TODAY)).toEqual([g]);
    expect(chartGoals([g], [], exercise, 'volume', [ENRICO], TODAY)).toEqual([]);
    expect(chartGoals([g], [], exercise, 'oneRm', [ENRICO], TODAY)).toEqual([]);
    expect(chartGoals([g], [], exercise, 'weight', [NADJA], TODAY)).toEqual([]);
    expect(
      chartGoals(
        [g],
        [],
        { key: 'name:bankdrücken', name: 'Bankdrücken' },
        'weight',
        [ENRICO],
        TODAY,
      ),
    ).toEqual([g]);
    expect(
      chartGoals([benchGoal({ archivedOn: TODAY })], [], exercise, 'weight', [ENRICO], TODAY),
    ).toEqual([]);
  });

  it('AC-036: under the chart „Ziel 90 kg bis 31.3.“ with the trend', () => {
    const workouts = series([
      ['2026-10-14', 70],
      ['2026-11-11', 75],
      ['2026-12-09', 80],
    ]);
    expect(chartGoalText(benchGoal(), workouts, TODAY)).toBe(
      'Ziel 90 kg bis 31.3. · Trend reicht: ≈ 100 kg am 31.3. (geschätzt)',
    );
  });

  it('AC-009: the exercise search offers only exercises with a „better“', () => {
    const catalogue = [
      { id: BENCH, name: 'Bankdrücken', logType: 'weight_reps' },
      { id: PLANK, name: 'Plank', logType: 'time' },
      { id: TREADMILL, name: 'Laufband', logType: 'distance_time' },
      { id: uuid(503), name: 'Boulder', logType: 'attempts' },
      { id: uuid(504), name: 'Klimmzüge', logType: 'reps' },
    ];
    const recent = [training('2026-12-08', { exercises: [bench([lift(5, 80)])] })];
    expect(exerciseGoalChoices(catalogue, recent, ENRICO, '').map((each) => each.name)).toEqual([
      'Bankdrücken',
    ]);
    expect(exerciseGoalChoices(catalogue, recent, ENRICO, 'lauf')).toEqual([]);
    expect(exerciseGoalChoices(catalogue, recent, ENRICO, 'klimm')).toEqual([
      { id: uuid(504), name: 'Klimmzüge', metric: 'reps' },
    ]);
  });
});
