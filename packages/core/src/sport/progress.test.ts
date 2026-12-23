import { describe, expect, it } from 'vitest';

import type { WeightEntry } from '../body';
import type { Workout, WorkoutExercise, WorkoutSet } from '../workouts';
import {
  bestSetText,
  duelRows,
  duelTitle,
  estimatedOneRepMax,
  exerciseHistory,
  exerciseSessions,
  formatMetric,
  metricsFor,
  metricSeries,
  minutesText,
  sessionBestText,
  sessionSetsLabel,
  sessionSetsText,
  parseSportPersonFilters,
  peopleShown,
  personWeeks,
  progressExercises,
  progressHeadline,
  rangeWeekStarts,
  recentBestItems,
  recentBests,
  relativeStrength,
  sportPersonFilter,
  streakText,
  trainingsText,
  weekChangeText,
  weekLabel,
  weekNumbers,
  weekMeasures,
  trainingSeconds,
  weekStreak,
  weeklyExerciseVolume,
} from './progress';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const HOUSEHOLD = uuid(1);
const ENRICO = uuid(2);
const NADJA = uuid(3);
const BENCH = uuid(500);
const SQUAT = uuid(501);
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

const bench = (sets: WorkoutSet[], values: Partial<WorkoutExercise> = {}): WorkoutExercise => ({
  id: id(),
  exerciseId: BENCH,
  name: 'Bankdrücken',
  logType: 'weight_reps',
  sets,
  ...values,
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

const weight = (date: string, weightKg: number, memberId = ENRICO): WeightEntry => ({
  id: id(),
  memberId,
  date,
  weightKg,
});

describe('Duell der Woche (REQ-001)', () => {
  it('AC-001: trainings, minutes, volume and days per person in KW 50', () => {
    const workouts = [
      training('2026-12-07', { minutes: 58 }),
      training('2026-12-09', { minutes: 45, exercises: [bench([lift(8, 80), lift(8, 80)])] }),
      training('2026-12-08', { memberId: NADJA, sportKey: 'running', minutes: 30 }),
    ];
    const enrico = weekNumbers(workouts, ENRICO, '2026-12-07');
    expect(enrico).toMatchObject({ trainings: 2, minutes: 103, volumeKg: 1280 });
    expect(enrico.days).toEqual([true, false, true, false, false, false, false]);
    const nadja = weekNumbers(workouts, NADJA, '2026-12-07');
    expect(nadja).toMatchObject({ trainings: 1, minutes: 30, volumeKg: 0 });
    expect(nadja.days).toEqual([false, true, false, false, false, false, false]);
    expect(trainingsText(2)).toBe('2 Trainings');
    expect(trainingsText(1)).toBe('1 Training');
  });

  it('AC-002: a running training and one of the week before do not count', () => {
    const workouts = [
      training(TODAY, { status: 'planned', durationS: null }),
      training('2026-12-06'),
    ];
    expect(weekNumbers(workouts, ENRICO, '2026-12-07').trainings).toBe(0);
  });

  it('AC-003: a former member is in no row of the duel', () => {
    const workouts = [training(TODAY, { memberId: null }), training(TODAY)];
    const rows = duelRows(workouts, [ENRICO, NADJA], TODAY);
    expect(rows.map((row) => row.memberId)).toEqual([ENRICO, NADJA]);
    expect(rows[0]?.week.trainings).toBe(1);
    expect(rows[1]?.week.trainings).toBe(0);
  });

  it('AC-004, AC-022: the title says whose week it is', () => {
    const names = { [ENRICO]: 'Enrico', [NADJA]: 'Nadja', [uuid(9)]: 'Klaus' };
    expect(duelTitle([ENRICO, NADJA], ENRICO, names, TODAY)).toBe('Duell · KW 50');
    expect(duelTitle([ENRICO], ENRICO, names, TODAY)).toBe('Meine Woche · KW 50');
    expect(duelTitle([NADJA], ENRICO, names, TODAY)).toBe('Nadjas Woche · KW 50');
    expect(duelTitle([uuid(9)], ENRICO, names, TODAY)).toBe('Klaus’ Woche · KW 50');
  });

  it('AC-005: an empty week is zero everywhere', () => {
    const row = duelRows([], [ENRICO], TODAY)[0];
    expect(row?.week).toEqual({
      trainings: 0,
      minutes: 0,
      volumeKg: 0,
      days: [false, false, false, false, false, false, false],
    });
    expect(row?.streak).toBe(0);
    expect(row?.change).toBeUndefined();
  });
});

describe('Wochenserie (REQ-002)', () => {
  const weeks = (...mondays: string[]) => mondays.map((monday) => training(monday));

  it('AC-006: four weeks in a row with the current one', () => {
    const workouts = weeks('2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07');
    expect(weekStreak(workouts, ENRICO, TODAY)).toBe(4);
    expect(streakText(4)).toBe('4 Wochen in Folge');
  });

  it('AC-007: the current week without a training does not break it yet', () => {
    const workouts = weeks('2026-11-16', '2026-11-23', '2026-11-30');
    expect(weekStreak(workouts, ENRICO, TODAY)).toBe(3);
  });

  it('AC-008: a gap ends it; one week shows nothing', () => {
    const workouts = weeks('2026-11-09', '2026-11-23', '2026-12-07');
    expect(weekStreak(workouts, ENRICO, TODAY)).toBe(1);
    expect(streakText(1)).toBeUndefined();
  });

  it('AC-009: last training two weeks ago is no streak', () => {
    const workouts = weeks('2026-11-23');
    expect(weekStreak(workouts, ENRICO, TODAY)).toBe(0);
    expect(streakText(0)).toBeUndefined();
  });

  it('counts only the person and only finished trainings', () => {
    const workouts = [
      training('2026-11-30', { memberId: NADJA }),
      training('2026-12-07', {
        status: 'planned',
        durationS: null,
      }),
    ];
    expect(weekStreak(workouts, ENRICO, TODAY)).toBe(0);
  });
});

describe('Vergleich mit der Vorwoche (REQ-003)', () => {
  it('AC-010: the same span of the week before', () => {
    const workouts = [
      training('2026-12-07', { minutes: 58 }),
      training('2026-12-09', { minutes: 45 }),
      training('2026-11-30', { minutes: 38 }),
      training('2026-12-04', { minutes: 60 }),
    ];
    const row = duelRows(workouts, [ENRICO], TODAY)[0];
    expect(row?.change).toBe('+1 Training · +65 min ggü. Vorwoche');
  });

  it('AC-011, AC-012, AC-013: same, fewer minutes, nothing', () => {
    const a = { trainings: 2, minutes: 90, volumeKg: 0, days: [] };
    expect(weekChangeText(a, { ...a })).toBe('wie Vorwoche');
    expect(weekChangeText(a, { ...a, minutes: 110 })).toBe('−20 min ggü. Vorwoche');
    expect(weekChangeText(a, { ...a, trainings: 4, minutes: 90 })).toBe(
      '−2 Trainings ggü. Vorwoche',
    );
    const none = { trainings: 0, minutes: 0, volumeKg: 0, days: [] };
    expect(weekChangeText(none, none)).toBeUndefined();
  });
});

describe('Neue Bestwerte (REQ-004)', () => {
  it('AC-014: the newest Bestwert with its set', () => {
    const workouts = [
      training('2026-11-23', { exercises: [bench([lift(5, 75)])] }),
      training('2026-12-02', { exercises: [bench([lift(5, 70), lift(5, 80)])] }),
    ];
    const bests = recentBests(workouts, [ENRICO], TODAY);
    expect(bests).toHaveLength(1);
    expect(bests[0]?.exercise.name).toBe('Bankdrücken');
    expect(bests[0]?.workout.date).toBe('2026-12-02');
    expect(bests[0]?.memberId).toBe(ENRICO);
    expect(bestSetText(bests[0]!.set, 'weight_reps')).toBe('80 kg × 5');
  });

  it('AC-015: the first time ever is no Bestwert', () => {
    const workouts = [training('2026-12-02', { exercises: [bench([lift(5, 80)])] })];
    expect(recentBests(workouts, [ENRICO], TODAY)).toEqual([]);
  });

  it('AC-016: older than 28 days is gone', () => {
    const workouts = [
      training('2026-10-01', { exercises: [bench([lift(5, 75)])] }),
      training('2026-11-05', { exercises: [bench([lift(5, 80)])] }),
    ];
    expect(recentBests(workouts, [ENRICO], TODAY)).toEqual([]);
    expect(recentBests(workouts, [ENRICO], '2026-11-30')).toHaveLength(1);
  });

  it('AC-017: at most the three newest; only the people shown; only finished trainings', () => {
    const workouts = [training('2026-11-12', { exercises: [bench([lift(5, 60)])] })];
    ['2026-11-14', '2026-11-16', '2026-11-18', '2026-11-20', '2026-11-22'].forEach((date, i) =>
      workouts.push(training(date, { exercises: [bench([lift(5, 62 + i)])] })),
    );
    workouts.push(
      training('2026-12-08', {
        status: 'planned',
        durationS: null,
        exercises: [bench([lift(5, 100)])],
      }),
    );
    const bests = recentBests(workouts, [ENRICO], TODAY);
    expect(bests.map((best) => best.workout.date)).toEqual([
      '2026-11-22',
      '2026-11-20',
      '2026-11-18',
    ]);
    expect(recentBests(workouts, [NADJA], TODAY)).toEqual([]);
  });

  it('spec 0139, AC-038: Bestwerte of sets and of a Strecke together, newest first, at most three', () => {
    const run = (date: string, distanceM: number, minutes: number) =>
      training(date, { sportKey: 'running', minutes, track: { distanceM } });
    const workouts = [
      training('2026-11-23', { exercises: [bench([lift(5, 75)])] }),
      training('2026-12-02', { exercises: [bench([lift(5, 80)])] }),
      run('2026-11-20', 5000, 30),
      run('2026-12-05', 5200, 28),
    ];
    const items = recentBestItems(workouts, [ENRICO], TODAY);
    expect(items.map((item) => [item.workout.date, item.title, item.value])).toEqual([
      ['2026-12-05', 'Schnellste 5 km', '26:55'],
      ['2026-12-05', 'Längste Strecke', '5,2 km'],
      ['2026-12-02', 'Bankdrücken', '80 kg × 5'],
    ]);
    expect(new Set(items.map((item) => item.key)).size).toBe(3);
    expect(recentBestItems(workouts, [NADJA], TODAY)).toEqual([]);
  });

  it('names the best of other Erfassungsarten', () => {
    expect(bestSetText({ id: id(), reps: 12 }, 'reps')).toBe('12 Wdh.');
    expect(bestSetText({ id: id(), durationS: 90 }, 'time')).toBe('1:30');
    expect(bestSetText({ id: id(), distanceM: 5000 }, 'distance_time')).toBe('5\u202f000 m');
    expect(bestSetText({ id: id(), weightKg: 20 }, 'weight_reps')).toBe('20 kg');
  });
});

describe('Personen-Filter (REQ-006)', () => {
  it('AC-024: an unknown value or a former member is „Alle“', () => {
    expect(sportPersonFilter('all', [ENRICO, NADJA])).toBe('all');
    expect(sportPersonFilter(NADJA, [ENRICO, NADJA])).toBe(NADJA);
    expect(sportPersonFilter(uuid(77), [ENRICO, NADJA])).toBe('all');
    expect(sportPersonFilter(42, [ENRICO, NADJA])).toBe('all');
    expect(sportPersonFilter(undefined, [ENRICO])).toBe('all');
  });

  it('AC-023: the stored choices per signed-in person keep only ids', () => {
    expect(parseSportPersonFilters({ [ENRICO]: ENRICO, [NADJA]: 'all' })).toEqual({
      [ENRICO]: ENRICO,
      [NADJA]: 'all',
    });
    expect(parseSportPersonFilters({ [ENRICO]: 'Nadja', x: 3 })).toEqual({});
    expect(parseSportPersonFilters('all')).toEqual({});
    expect(parseSportPersonFilters(null)).toEqual({});
  });

  it('AC-022: „Alle“ shows me first, a person only herself', () => {
    expect(peopleShown('all', [NADJA, ENRICO], ENRICO)).toEqual([ENRICO, NADJA]);
    expect(peopleShown(ENRICO, [NADJA, ENRICO], ENRICO)).toEqual([ENRICO]);
    expect(peopleShown(uuid(77), [NADJA, ENRICO], ENRICO)).toEqual([ENRICO, NADJA]);
  });
});

describe('Fortschritt: Übung über die Zeit (REQ-007)', () => {
  const benchHistory = () => [
    training('2026-11-23', { exercises: [bench([lift(8, 72.5), lift(8, 70)])] }),
    training('2026-11-27', { exercises: [bench([lift(8, 75)])] }),
    training('2026-12-02', { exercises: [bench([lift(5, 80), lift(5, 80, false)])] }),
  ];

  it('AC-025: the exercise with most trainings first, its best weight per training', () => {
    const squat: WorkoutExercise = {
      id: id(),
      exerciseId: SQUAT,
      name: 'Kniebeuge',
      logType: 'weight_reps',
      sets: [lift(5, 100)],
    };
    const workouts = [...benchHistory(), training('2026-12-03', { exercises: [squat] })];
    const from = '2026-09-21';
    const exercises = progressExercises(workouts, [ENRICO], from);
    expect(exercises.map((exercise) => [exercise.name, exercise.trainings])).toEqual([
      ['Bankdrücken', 3],
      ['Kniebeuge', 1],
    ]);
    const sessions = exerciseSessions(workouts, exercises[0]!.key, [ENRICO], from);
    expect(sessions.map((session) => session.date)).toEqual([
      '2026-11-23',
      '2026-11-27',
      '2026-12-02',
    ]);
    const series = metricSeries(sessions, ENRICO, 'weight', []);
    expect(series.map((point) => point.value)).toEqual([72.5, 75, 80]);
    expect(progressHeadline(series, 'weight')).toEqual({
      value: '80 kg',
      change: '+7,5 kg seit 23.11.',
    });
    expect(sessions[2]?.record).toBe(true);
    expect(sessions[0]?.record).toBe(false);
  });

  it('AC-026, AC-027: the estimated 1RM after Epley', () => {
    expect(estimatedOneRepMax(80, 5)).toBe(93.5);
    expect(estimatedOneRepMax(100, 1)).toBe(100);
    expect(estimatedOneRepMax(100, 0)).toBeUndefined();
    expect(estimatedOneRepMax(60, 13)).toBeUndefined();
    expect(estimatedOneRepMax(60, 12)).toBe(84);
    const sessions = exerciseSessions(benchHistory(), `id:${BENCH}`, [ENRICO], '2026-09-21');
    const series = metricSeries(sessions, ENRICO, 'oneRm', []);
    expect(series.at(-1)?.value).toBe(93.5);
    expect(formatMetric(93.5, 'oneRm')).toBe('≈ 93,5 kg');
  });

  it('AC-028: volume per week of the range', () => {
    const workouts = [
      training('2026-11-23', { exercises: [bench([lift(10, 60), lift(10, 60)])] }),
      training('2026-11-26', { exercises: [bench([lift(10, 90)])] }),
    ];
    const weekStarts = ['2026-11-23', '2026-11-30'];
    const sessions = exerciseSessions(workouts, `id:${BENCH}`, [ENRICO], '2026-11-23');
    expect(weeklyExerciseVolume(sessions, ENRICO, weekStarts)).toEqual([2100, 0]);
    expect(formatMetric(2100, 'volume')).toBe('2,1 t');
  });

  it('AC-029: strength relative to body weight', () => {
    const entries = [weight('2026-11-01', 82), weight('2026-12-01', 80)];
    expect(relativeStrength(93.5, '2026-12-02', entries)).toBeCloseTo(1.16875);
    // Before the first entry: the first one after it.
    expect(relativeStrength(82, '2026-10-01', entries)).toBe(1);
    expect(relativeStrength(82, '2026-10-01', [])).toBeUndefined();
    expect(formatMetric(1.16875, 'relative')).toBe('1,17 ×');
    const sessions = exerciseSessions(benchHistory(), `id:${BENCH}`, [ENRICO], '2026-09-21');
    const series = metricSeries(sessions, ENRICO, 'relative', entries);
    expect(series.at(-1)?.value).toBeCloseTo(1.16875);
    expect(metricSeries(sessions, ENRICO, 'relative', [])).toEqual([]);
  });

  it('AC-030: two people, one exercise; their own sessions each', () => {
    const workouts = [
      ...benchHistory(),
      training('2026-12-01', { memberId: NADJA, exercises: [bench([lift(8, 45)])] }),
    ];
    const exercises = progressExercises(workouts, [ENRICO, NADJA], '2026-09-21');
    expect(exercises).toHaveLength(1);
    const sessions = exerciseSessions(workouts, exercises[0]!.key, [ENRICO, NADJA], '2026-09-21');
    expect(metricSeries(sessions, NADJA, 'weight', []).map((point) => point.value)).toEqual([45]);
    expect(metricSeries(sessions, ENRICO, 'weight', [])).toHaveLength(3);
  });

  it('AC-031: nothing ticked, no attempts, no former member → no exercise', () => {
    const workouts = [
      training('2026-12-01', { exercises: [bench([lift(5, 80, false)])] }),
      training('2026-12-01', {
        exercises: [
          bench([{ id: id(), attempts: 3, doneAt: '2026-12-01T18:00:00Z' }], {
            exerciseId: null,
            name: 'Boulder',
            logType: 'attempts',
          }),
        ],
      }),
      training('2026-12-01', { memberId: null, exercises: [bench([lift(5, 80)])] }),
    ];
    expect(progressExercises(workouts, [ENRICO, NADJA], '2026-09-21')).toEqual([]);
  });

  it('the metrics each Erfassungsart offers', () => {
    expect(metricsFor('weight_reps', true)).toEqual(['weight', 'oneRm', 'volume', 'relative']);
    expect(metricsFor('weight_reps', false)).toEqual(['weight', 'oneRm', 'volume']);
    expect(metricsFor('reps', true)).toEqual(['reps']);
    expect(metricsFor('time', true)).toEqual(['time']);
    expect(metricsFor('distance_time', true)).toEqual(['distance']);
    expect(formatMetric(12, 'reps')).toBe('12 Wdh.');
    expect(formatMetric(95, 'time')).toBe('1:35');
    expect(formatMetric(5200, 'distance')).toBe('5\u202f200 m');
  });

  it('a headline without change and with a drop', () => {
    expect(progressHeadline([{ date: '2026-12-02', value: 80 }], 'weight')).toEqual({
      value: '80 kg',
    });
    expect(
      progressHeadline(
        [
          { date: '2026-11-02', value: 80 },
          { date: '2026-12-02', value: 77.5 },
        ],
        'weight',
      ),
    ).toEqual({ value: '77,5 kg', change: '−2,5 kg seit 2.11.' });
    expect(progressHeadline([], 'weight')).toBeUndefined();
  });

  it('AC-031 (spec 0201): two trainings on the last day count with the better one', () => {
    expect(
      progressHeadline(
        [
          { date: '2026-12-01', value: 55 },
          { date: '2026-12-22', value: 65 },
          { date: '2026-12-22', value: 60 },
        ],
        'weight',
      ),
    ).toEqual({ value: '65 kg', change: '+10 kg seit 1.12.' });
    expect(
      progressHeadline(
        [
          { date: '2026-12-22', value: 65 },
          { date: '2026-12-22', value: 60 },
        ],
        'weight',
      ),
    ).toEqual({ value: '65 kg' });
  });

  it('AC-033: the range leaves older trainings out', () => {
    const workouts = [
      training('2026-07-22', { exercises: [bench([lift(5, 70)])] }),
      ...benchHistory(),
    ];
    const twelve = rangeWeekStarts(TODAY, 12);
    expect(twelve).toHaveLength(12);
    expect(twelve[0]).toBe('2026-09-21');
    expect(twelve.at(-1)).toBe('2026-12-07');
    expect(exerciseSessions(workouts, `id:${BENCH}`, [ENRICO], twelve[0]!)).toHaveLength(3);
    const half = rangeWeekStarts(TODAY, 26);
    expect(exerciseSessions(workouts, `id:${BENCH}`, [ENRICO], half[0]!)).toHaveLength(4);
  });

  it('exercises without catalogue entry are the same by name', () => {
    const workouts = [
      training('2026-12-01', {
        exercises: [bench([lift(5, 20)], { exerciseId: null, name: ' rudern ' })],
      }),
      training('2026-12-02', {
        exercises: [bench([lift(5, 22)], { exerciseId: null, name: 'Rudern' })],
      }),
    ];
    const exercises = progressExercises(workouts, [ENRICO], '2026-11-30');
    expect(exercises.map((exercise) => [exercise.name, exercise.trainings])).toEqual([
      ['Rudern', 2],
    ]);
  });
});

describe('Trainings je Woche (REQ-008)', () => {
  it('AC-032: trainings and minutes per week of the range', () => {
    const workouts = [
      training('2026-12-07', { minutes: 40 }),
      training('2026-12-08', { minutes: 50 }),
      training('2026-12-09', { minutes: 50 }),
      training('2026-11-30', { minutes: 30 }),
      training('2026-12-08', { memberId: NADJA, minutes: 99 }),
    ];
    const weeks = personWeeks(workouts, ENRICO, ['2026-11-30', '2026-12-07']);
    expect(weeks).toEqual([
      { trainings: 1, minutes: 30, km: 0 },
      { trainings: 3, minutes: 140, km: 0 },
    ]);
    expect(weekLabel('2026-12-07', TODAY)).toBe('jetzt');
    expect(weekLabel('2026-11-30', TODAY)).toBe('KW 49');
  });
});

describe('Texte der Tabelle und Summen (REQ-007, REQ-008)', () => {
  it('AC-025: „8·8·6“ and „77,5“ for weight and repetitions; the others as in the training', () => {
    const workouts = [
      training('2026-12-09', { exercises: [bench([lift(8, 75), lift(8, 77.5), lift(6, 77.5)])] }),
    ];
    const [session] = exerciseSessions(workouts, `id:${BENCH}`, [ENRICO], '2026-12-01');
    expect(sessionSetsText(session!)).toBe('8 · 8 · 6');
    expect(sessionBestText(session!)).toBe('77,5');
    const plank = training('2026-12-09', {
      exercises: [
        bench([{ id: id(), durationS: 60, doneAt: '2026-12-09T18:00:00Z' }], {
          exerciseId: null,
          name: 'Plank',
          logType: 'time',
        }),
      ],
    });
    const [timed] = exerciseSessions([plank], 'name:plank', [ENRICO], '2026-12-01');
    expect(sessionSetsText(timed!)).toBe('1:00');
    expect(sessionBestText(timed!)).toBe('1:00');
  });

  it('AC-032: minutes with a thin space from a thousand on', () => {
    expect(minutesText(140)).toBe('140 min');
    expect(minutesText(1260)).toBe('1 260 min');
  });
});

describe('Kilometer je Woche (spec 0139, REQ-012)', () => {
  const rowing = () =>
    training('2026-12-09', {
      exercises: [
        {
          id: id(),
          name: 'Rudergerät',
          logType: 'distance_time',
          sets: [{ id: id(), distanceM: 2000, durationS: 480, doneAt: '2026-12-09T18:00:00Z' }],
        },
      ],
    });

  it('AC-039: runs and rowing sets of KW 50', () => {
    const workouts = [
      training('2026-12-07', { sportKey: 'running', track: { distanceM: 5200 } }),
      training('2026-12-08', { sportKey: 'running', track: { distanceM: 10_000 } }),
      rowing(),
      training('2026-12-08', { sportKey: 'running', track: { distanceM: 9000 }, memberId: NADJA }),
      training('2026-12-09', {
        sportKey: 'running',
        status: 'planned',
        durationS: null,
        track: { distanceM: 3000 },
      }),
    ];
    expect(personWeeks(workouts, ENRICO, ['2026-12-07'])).toEqual([
      { trainings: 3, minutes: 180, km: 17.2 },
    ]);
    expect(weekMeasures(workouts, [ENRICO], ['2026-11-30', '2026-12-07'])).toEqual([
      'trainings',
      'minutes',
      'km',
    ]);
  });

  it('AC-040: without a Strecke in the range only minutes and trainings', () => {
    const workouts = [
      training('2026-12-08'),
      training('2026-11-02', { sportKey: 'running', track: { distanceM: 5000 } }),
      training('2026-12-08', { sportKey: 'running', track: { distanceM: 5000 }, memberId: NADJA }),
    ];
    expect(weekMeasures(workouts, [ENRICO], ['2026-11-30', '2026-12-07'])).toEqual([
      'trainings',
      'minutes',
    ]);
  });
});

describe('Trainingszeit ohne Dauer (0155 REQ-009)', () => {
  const at = (time: string): WorkoutSet => ({ id: id(), reps: 8, weightKg: 60, doneAt: time });

  it('AC-023: from the first to the last tick when no duration is set', () => {
    const ticked = training('2026-12-08', {
      durationS: null,
      exercises: [bench([at('2026-12-08T18:47:00.000Z'), at('2026-12-08T18:02:00.000Z')])],
    });
    expect(trainingSeconds(ticked)).toBe(45 * 60);
    expect(weekNumbers([ticked], ENRICO, '2026-12-07').minutes).toBe(45);
    // A set duration wins.
    expect(trainingSeconds({ ...ticked, durationS: 3600 })).toBe(3600);
  });

  it('AC-024: ticks at one moment, under a minute or over four hours count nothing', () => {
    const sameMoment = training('2026-12-08', {
      durationS: null,
      exercises: [bench([at('2026-12-08T18:00:00.000Z'), at('2026-12-08T18:00:00.000Z')])],
    });
    expect(trainingSeconds(sameMoment)).toBe(0);
    const spread = training('2026-12-08', {
      durationS: null,
      exercises: [bench([at('2026-12-08T08:00:00.000Z'), at('2026-12-08T13:00:00.000Z')])],
    });
    expect(trainingSeconds(spread)).toBe(0);
    expect(trainingSeconds(training('2026-12-08', { durationS: null }))).toBe(0);
  });
});

describe('Übungsseite und Wdh. je Satz (spec 0152)', () => {
  it('AC-029: „8 · 8 · 6“ under „Wdh. je Satz“, a set without repetitions as „–“', () => {
    const workouts = [
      training('2026-12-09', {
        exercises: [
          bench([lift(8, 75), { id: id(), weightKg: 80, doneAt: '2026-12-09T18:00:00Z' }]),
        ],
      }),
    ];
    const [session] = exerciseSessions(workouts, `id:${BENCH}`, [ENRICO], '2026-12-01');
    expect(sessionSetsText(session!)).toBe('8 · –');
    expect(sessionSetsLabel('weight_reps')).toBe('Wdh. je Satz');
    expect(sessionSetsLabel('reps')).toBe('Wdh. je Satz');
    expect(sessionSetsLabel('time')).toBe('Sätze');
  });

  it('AC-013: newest training first, the best per person over all of them', () => {
    const older = training('2026-10-01', {
      exercises: [bench([lift(8, 77.5), lift(8, 77.5), lift(6, 77.5)])],
    });
    const newer = training('2026-12-08', { exercises: [bench([lift(8, 80)])] });
    const hers = training('2026-12-07', {
      memberId: NADJA,
      exercises: [bench([lift(10, 40)])],
    });
    const history = exerciseHistory([older, hers, newer], BENCH, [ENRICO, NADJA]);
    expect(history.sessions.map((session) => session.workout.id)).toEqual([
      newer.id,
      hers.id,
      older.id,
    ]);
    expect(history.bests).toEqual([
      { memberId: ENRICO, date: '2026-12-08', text: '80 kg × 8', workoutId: newer.id },
      { memberId: NADJA, date: '2026-12-07', text: '40 kg × 10', workoutId: hers.id },
    ]);
  });

  it('AC-016: open sets, plans and other exercises do not count; none is empty', () => {
    const plan = training('2026-12-12', {
      status: 'planned',
      exercises: [bench([lift(8, 100, false)])],
    });
    const open = training('2026-12-08', { exercises: [bench([lift(8, 90, false)])] });
    const squat = training('2026-12-08', {
      exercises: [bench([lift(5, 120)], { exerciseId: SQUAT, name: 'Kniebeugen' })],
    });
    const history = exerciseHistory([plan, open, squat], BENCH, [ENRICO]);
    expect(history.sessions).toEqual([]);
    expect(history.bests).toEqual([]);
  });

  it('AC-013: only the people shown', () => {
    const hers = training('2026-12-07', { memberId: NADJA, exercises: [bench([lift(10, 40)])] });
    expect(exerciseHistory([hers], BENCH, [ENRICO]).sessions).toEqual([]);
  });
});
