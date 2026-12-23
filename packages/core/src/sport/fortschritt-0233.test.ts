// Spec 0233: „Fortschritt“ answers per Sportart — how often, how far, how long (week, month, year),
// „Werde ich schneller?“, which grades go, open projects, and when a Körperteil was last trained.
import { describe, expect, it } from 'vitest';

import type { Exercise } from '../sport-catalog';
import type { Workout, WorkoutExercise } from '../workouts';
import { bodyPartRows, bodyPartDayText } from './body-parts';
import { paceTrend, paceTrendText, trackRecords } from './pace';
import {
  periodTotals,
  personMonths,
  practicedSports,
  sumKmText,
  sumTimeText,
  yearOverview,
  yearsWithTrainings,
} from './overview';
import { gradeRows, openProjects, projectChoices } from './projects';
import type { WorkoutRoute } from './route-schema';
import { addRoute } from './routes';
import { runComparison } from './track';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ENRICO = uuid(2);
const NADJA = uuid(3);
const BOTH = [ENRICO, NADJA];
/** A Wednesday. */
const TODAY = '2026-12-23';

let next = 100;
const id = () => uuid(next++);

function training(values: Partial<Workout> = {}): Workout {
  return {
    id: id(),
    householdId: uuid(1),
    memberId: ENRICO,
    sportKey: 'running',
    name: null,
    date: TODAY,
    status: 'done',
    durationS: null,
    note: null,
    capture: null,
    exercises: [],
    editedAt: `${values.date ?? TODAY}T08:00:00.000Z`,
    planEntryId: null,
    seriesId: null,
    occurrenceDate: null,
    routes: [],
    ...values,
  };
}

const run = (date: string, km: number, minutes: number, values: Partial<Workout> = {}) =>
  training({
    date,
    durationS: Math.round(minutes * 60),
    track: { distanceM: Math.round(km * 1000) },
    ...values,
  });

const climb = (date: string, routes: Partial<WorkoutRoute>[], values: Partial<Workout> = {}) =>
  training({
    date,
    sportKey: 'bouldering',
    routes: routes.map((route) => ({ id: id(), attempts: 1, ...route })),
    ...values,
  });

function exercise(name: string, sets: number, exerciseId?: string, open = 0): WorkoutExercise {
  return {
    id: id(),
    name,
    logType: 'weight_reps',
    ...(exerciseId ? { exerciseId } : {}),
    sets: Array.from({ length: sets + open }, (_, index) => ({
      id: id(),
      reps: 8,
      weightKg: 60,
      ...(index < sets ? { doneAt: '2026-12-01T10:00:00.000Z' } : {}),
    })),
  };
}

const strength = (date: string, exercises: WorkoutExercise[], values: Partial<Workout> = {}) =>
  training({ date, sportKey: 'strength', exercises, ...values });

describe('Sportarten zur Wahl (REQ-001)', () => {
  it('AC-001: the sports done, the most of the last 12 weeks first, older ones after', () => {
    const workouts = [
      run('2025-12-01', 3, 60, { sportKey: 'hiking' }),
      run('2025-12-02', 3, 60, { sportKey: 'hiking' }),
      run('2025-12-03', 3, 60, { sportKey: 'hiking' }),
      climb('2026-12-18', [{}]),
      run('2026-12-20', 5, 28),
      run('2026-12-21', 5, 28),
    ];
    expect(practicedSports(workouts, BOTH, TODAY)).toEqual(['running', 'bouldering', 'hiking']);
  });

  it('AC-002: planned trainings, former members and people not shown offer nothing', () => {
    const workouts = [
      training({ sportKey: 'swimming', status: 'planned' }),
      training({ sportKey: 'tennis', memberId: null }),
      training({ sportKey: 'yoga', memberId: NADJA }),
    ];
    expect(practicedSports(workouts, [ENRICO], TODAY)).toEqual([]);
    expect(practicedSports(workouts, BOTH, TODAY)).toEqual(['yoga']);
  });
});

describe('Woche, Monat, Jahr (REQ-002)', () => {
  const totals = (workouts: Workout[], today = TODAY, member = ENRICO) =>
    periodTotals(workouts, [member], today)[member]?.running;

  it('AC-004: week from Monday, calendar month and calendar year', () => {
    const running = totals([
      run('2026-12-21', 5.2, 28),
      run('2026-12-20', 3, 18, { sportKey: 'cycling' }),
      run('2026-12-11', 8, 44),
      run('2026-02-03', 10, 55),
      run('2025-12-23', 9, 50),
    ]);
    expect(running?.week).toEqual({ trainings: 1, distanceM: 5200, seconds: 1680, tops: 0 });
    expect(running?.month).toMatchObject({ trainings: 2, distanceM: 13_200 });
    expect(running?.year).toMatchObject({ trainings: 3, distanceM: 23_200, seconds: 127 * 60 });
  });

  it('AC-005: on New Year the week reaches back, month and year do not', () => {
    const running = totals([run('2026-12-31', 5, 28)], '2027-01-01');
    expect(running?.week.trainings).toBe(1);
    expect(running?.month.trainings).toBe(0);
    expect(running?.year.trainings).toBe(0);
  });

  it('AC-005: the last day of a month and the first of the next stay apart', () => {
    const workouts = [run('2026-11-30', 5, 28), run('2026-12-01', 6, 33)];
    expect(totals(workouts, '2026-12-01')).toMatchObject({
      week: { trainings: 2 },
      month: { trainings: 1, distanceM: 6000 },
    });
    expect(totals(workouts, '2026-11-30')?.month).toMatchObject({ trainings: 1, distanceM: 5000 });
  });

  it('AC-005: the stored calendar day counts, whatever the clock of the entry says', () => {
    // Entered at 0:30 in Berlin (still the 30th in UTC), and late in the evening elsewhere.
    const workouts = [
      run('2026-12-01', 5, 28, { editedAt: '2026-11-30T23:30:00.000Z' }),
      run('2026-11-30', 7, 40, { editedAt: '2026-12-01T06:00:00.000Z' }),
    ];
    expect(totals(workouts, '2026-12-01')?.month).toMatchObject({ trainings: 1, distanceM: 5000 });
  });

  it('AC-006: planned, others’ and former members’ trainings never count', () => {
    const workouts = [
      run(TODAY, 5, 28, { status: 'planned' }),
      run(TODAY, 5, 28, { memberId: null }),
      run(TODAY, 5, 28, { memberId: NADJA }),
    ];
    expect(totals(workouts)).toBeUndefined();
    expect(totals(workouts, TODAY, NADJA)?.week.trainings).toBe(1);
  });

  it('AC-007: every Sportart keeps its own kilometres', () => {
    const sums = periodTotals(
      [run(TODAY, 5, 28), run(TODAY, 30, 80, { sportKey: 'cycling' })],
      [ENRICO],
      TODAY,
    )[ENRICO];
    expect(sums?.running?.week.distanceM).toBe(5000);
    expect(sums?.cycling?.week.distanceM).toBe(30_000);
  });

  it('counts the tops of a week for Bouldern', () => {
    const sums = periodTotals(
      [climb(TODAY, [{ result: 'flash' }, { result: 'top' }, {}])],
      [ENRICO],
      TODAY,
    )[ENRICO];
    expect(sums?.bouldering?.week.tops).toBe(2);
  });

  it('writes sums short', () => {
    expect(sumKmText(0)).toBe('–');
    expect(sumKmText(1250)).toBe('1,25 km');
    expect(sumKmText(31_440)).toBe('31,4 km');
    expect(sumKmText(575_300)).toBe('575 km');
    expect(sumKmText(1_575_300)).toBe('1\u202f575 km');
    expect(sumTimeText(0)).toBe('–');
    expect(sumTimeText(28 * 60)).toBe('28 min');
    expect(sumTimeText(59 * 60 + 40)).toBe('1:00 h');
    expect(sumTimeText(171 * 60)).toBe('2:51 h');
    expect(sumTimeText(52 * 3600 + 600)).toBe('52 h');
  });
});

describe('Das Jahr (REQ-003)', () => {
  it('AC-009: New Year’s Eve and New Year’s Day fall into their own year', () => {
    const workouts = [run('2025-12-31', 5, 28), run('2026-01-01', 6, 33)];
    const [last] = yearOverview(workouts, [ENRICO], 2025);
    const [current] = yearOverview(workouts, [ENRICO], 2026);
    expect(last?.months).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
    expect(current?.months).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(current?.sports).toEqual([
      { sportKey: 'running', trainings: 1, distanceM: 6000, seconds: 1980, tops: 0 },
    ]);
  });

  it('sums per Sportart, most trainings first, one row per person in the order given', () => {
    const rows = yearOverview(
      [
        run('2026-03-01', 30, 80, { sportKey: 'cycling' }),
        run('2026-04-01', 5, 28),
        run('2026-05-01', 5, 28),
        run('2026-05-01', 5, 28, { status: 'planned' }),
        run('2026-05-01', 5, 28, { memberId: null }),
      ],
      [NADJA, ENRICO],
      2026,
    );
    expect(rows.map((row) => [row.memberId, row.trainings])).toEqual([
      [NADJA, 0],
      [ENRICO, 3],
    ]);
    expect(rows[1]?.sports.map((sport) => sport.sportKey)).toEqual(['running', 'cycling']);
  });

  it('AC-010: back to the first year with a training, never past the current one', () => {
    const workouts = [
      run('2025-06-01', 5, 28),
      run('2023-06-01', 5, 28, { memberId: null }),
      run('2027-01-01', 5, 28, { status: 'planned' }),
    ];
    expect(yearsWithTrainings(workouts, BOTH, TODAY)).toEqual({ first: 2025, last: 2026 });
    expect(yearsWithTrainings([], BOTH, TODAY)).toEqual({ first: 2026, last: 2026 });
  });
});

describe('Je Monat (REQ-003)', () => {
  it('AC-031: twelve months up to the running one, across the turn of the year', () => {
    const months = personMonths(
      [
        run('2026-01-31', 4, 20),
        run('2025-12-31', 5, 28),
        run('2026-02-01', 6.25, 33),
        run('2026-02-10', 6, 33),
        run('2025-02-28', 9, 33),
        run('2026-02-11', 6, 33, { status: 'planned' }),
        run('2026-02-11', 6, 33, { memberId: null }),
      ],
      ENRICO,
      '2026-02-15',
      12,
    );
    expect(months.map((month) => month.label).join(' ')).toBe(
      'Mär Apr Mai Jun Jul Aug Sep Okt Nov Dez Jan jetzt',
    );
    expect(months.slice(-3)).toEqual([
      { label: 'Dez', trainings: 1, minutes: 28, km: 5 },
      { label: 'Jan', trainings: 1, minutes: 20, km: 4 },
      { label: 'jetzt', trainings: 2, minutes: 66, km: 12.3 },
    ]);
    expect(months[0]?.trainings).toBe(0);
  });
});

describe('Werde ich schneller? (REQ-004)', () => {
  const from = '2026-10-05';
  const trend = (workouts: Workout[], values = {}) =>
    paceTrend(workouts, ENRICO, 'running', { from, today: TODAY, ...values });

  it('AC-011: Ø of the last 4 weeks against the time before in the range', () => {
    const result = trend([
      run('2026-10-10', 10, 60),
      run('2026-11-10', 10, 60),
      run('2026-12-05', 10, 55),
      run('2026-12-20', 10, 55),
    ]);
    expect(result.recentDays).toBe(28);
    expect(paceTrendText(result, 'pace')).toEqual({
      value: '5:30',
      unit: '/km',
      span: 'letzte 4 Wochen',
      change: '30 s schneller als davor',
    });
  });

  it('AC-011: slower and equal say so; a long run weighs by its distance', () => {
    const before = [run('2026-10-10', 10, 55), run('2026-11-10', 10, 55)];
    expect(
      paceTrendText(trend([...before, run('2026-12-05', 5, 30), run('2026-12-06', 15, 90)]), 'pace')
        ?.change,
    ).toBe('30 s langsamer als davor');
    expect(
      paceTrendText(
        trend([...before, run('2026-12-05', 5, 27.5), run('2026-12-06', 15, 82.9)]),
        'pace',
      )?.change,
    ).toBe('etwa so schnell wie davor');
  });

  it('AC-011: with „4 Wochen“ the last two count as recent', () => {
    const result = trend([run('2026-12-20', 5, 25)], { from: '2026-11-30' });
    expect(result.recentDays).toBe(14);
  });

  it('AC-012: one recent run is no trend', () => {
    const result = trend([
      run('2026-10-10', 10, 60),
      run('2026-11-10', 10, 60),
      run('2026-12-20', 10, 45),
    ]);
    expect(paceTrendText(result, 'pace')).toEqual({
      value: '5:30',
      unit: '/km',
      span: 'im Zeitraum',
    });
    expect(paceTrendText(trend([]), 'pace')).toBeUndefined();
  });

  it('AC-013: intervals are left out and counted', () => {
    const result = trend([
      run('2026-12-20', 10, 55),
      run('2026-12-21', 6, 60, { track: { distanceM: 6000, intensity: 'intervals' } }),
    ]);
    expect(result.points).toHaveLength(1);
    expect(result.intervals).toBe(1);
  });

  it('AC-014: more than 40 runs are drawn as the Ø per week', () => {
    const days = Array.from({ length: 42 }, (_, index) => {
      const date = new Date(Date.UTC(2026, 9, 5 + index));
      return date.toISOString().slice(0, 10);
    });
    const result = trend(days.map((date) => run(date, 5, 25)));
    expect(result.weekly).toBe(true);
    expect(result.points).toHaveLength(6);
    expect(result.points[0]).toEqual({ date: '2026-10-05', value: 300 });
  });

  it('filters by Distanzbereich and leaves out runs without time or distance', () => {
    const workouts = [
      run('2026-12-20', 5, 25),
      run('2026-12-20', 10, 55),
      training({ date: '2026-12-19', track: { distanceM: 5000 } }),
      training({ date: '2026-12-19', durationS: 1500 }),
      run('2026-12-20', 5, 25, { status: 'planned' }),
      run('2026-12-20', 5, 25, { memberId: null }),
    ];
    expect(trend(workouts, { range: '3to7' }).points).toHaveLength(1);
    expect(trend(workouts).points).toHaveLength(2);
  });

  it('Radfahren compares km/h, faster is more', () => {
    const ride = (date: string, km: number) => run(date, km, 60, { sportKey: 'cycling' });
    const result = paceTrend(
      [
        ride('2026-10-10', 24),
        ride('2026-10-12', 24),
        ride('2026-12-10', 25.5),
        ride('2026-12-12', 25.5),
      ],
      ENRICO,
      'cycling',
      { from, today: TODAY },
    );
    expect(paceTrendText(result, 'speed')).toEqual({
      value: '25,5',
      unit: 'km/h',
      span: 'letzte 4 Wochen',
      change: '1,5 km/h schneller als davor',
    });
  });
});

describe('Bestzeiten (REQ-005)', () => {
  const from = '2026-10-05';

  it('AC-015, AC-016: best over 5 km ever and in the range, 10 km only when run', () => {
    const may = run('2026-05-10', 8, 40);
    const december = run('2026-12-10', 5, 26);
    const records = trackRecords(
      [
        may,
        december,
        run('2026-12-11', 5, 20, { status: 'planned' }),
        run('2026-12-11', 5, 20, { memberId: null }),
      ],
      ENRICO,
      'running',
      from,
    );
    expect(records).toEqual([
      {
        key: 'fastest5k',
        label: '5 km',
        ever: { text: '25:00', date: '2026-05-10', workoutId: may.id },
        period: { text: '26:00', date: '2026-12-10', workoutId: december.id },
      },
      {
        key: 'longest',
        label: 'Längste',
        ever: { text: '8 km', date: '2026-05-10', workoutId: may.id },
        period: { text: '5 km', date: '2026-12-10', workoutId: december.id },
      },
    ]);
  });

  it('AC-016: no runs, no records; a ride has only the longest one', () => {
    expect(trackRecords([], ENRICO, 'running', from)).toEqual([]);
    const ride = run('2026-05-10', 42, 100, { sportKey: 'cycling' });
    expect(trackRecords([ride], ENRICO, 'cycling', from)).toEqual([
      {
        key: 'longest',
        label: 'Längste',
        ever: { text: '42 km', date: '2026-05-10', workoutId: ride.id },
      },
    ]);
  });
});

describe('Liste je Strecken-Sportart (REQ-006)', () => {
  it('AC-017: lists the trainings of the Sportart asked for, hikes with their Höhenmeter', () => {
    const workouts = [
      run('2026-12-10', 5, 26),
      training({
        sportKey: 'hiking',
        date: '2026-12-12',
        durationS: 11_400,
        track: { distanceM: 12_400, elevationM: 540 },
      }),
    ];
    expect(runComparison(workouts, BOTH, '2026-10-05')).toHaveLength(1);
    expect(runComparison(workouts, BOTH, '2026-10-05', 'hiking')).toMatchObject([
      { distance: '12,4 km', elevation: '540' },
    ]);
  });
});

describe('Welche Grade gehen? (REQ-007)', () => {
  const rows = (workouts: Workout[], sportKey = 'bouldering') =>
    gradeRows(workouts, ENRICO, sportKey, '2026-10-05');

  it('AC-018: the hardest on top, tops with their Flash, a tried grade without a top', () => {
    expect(
      rows([
        climb('2026-12-01', [
          { grade: '6A', result: 'flash' },
          { grade: '6B+', attempts: 4 },
        ]),
        climb('2026-12-08', [{ grade: '6A', result: 'top', attempts: 3 }]),
        climb('2026-12-08', [{ grade: '7A', result: 'top' }], { memberId: NADJA }),
        climb('2026-12-08', [{ grade: '7A', result: 'top' }], { status: 'planned' }),
        climb('2026-05-08', [{ grade: '7B', result: 'top' }]),
      ]),
    ).toEqual([
      { key: 'g:6B+', grade: '6B+', tops: 0, flashes: 0, routes: 1 },
      { key: 'g:6A', grade: '6A', tops: 2, flashes: 1, routes: 2 },
    ]);
  });

  it('AC-018: a route without a try is no try at the grade', () => {
    expect(rows([climb('2026-12-01', [{ grade: '6C', attempts: 0 }])])).toEqual([]);
  });

  it('REQ-007: routes without a grade stand per colour below the grades, most tops first', () => {
    expect(
      rows([
        climb('2026-12-01', [
          { color: 'blue', result: 'top' },
          { color: 'red', result: 'top' },
          { color: 'red', result: 'flash' },
          { grade: '4', color: 'red', result: 'top' },
          { result: 'top' },
        ]),
      ]).map((row) => [row.key, row.tops]),
    ).toEqual([
      ['g:4', 1],
      ['c:red', 2],
      ['c:blue', 1],
      ['none', 1],
    ]);
  });

  it('AC-019: Klettern compares UIAA and French', () => {
    const keys = rows(
      [
        climb(
          '2026-12-01',
          [
            { grade: '6a+', result: 'top' },
            { grade: '7-', result: 'top' },
          ],
          {
            sportKey: 'climbing',
          },
        ),
      ],
      'climbing',
    ).map((row) => row.grade);
    expect(keys).toEqual(['7-', '6a+']);
  });
});

describe('Offene Projekte (REQ-008, REQ-009)', () => {
  const kante = { name: 'Die Kante', grade: '6B+', color: 'black' };

  it('AC-020: all attempts over the weeks', () => {
    const last = climb('2026-12-18', [{ ...kante, name: ' die kante', attempts: 3 }]);
    const projects = openProjects(
      [last, climb('2026-12-11', [{ ...kante, attempts: 4 }])],
      ENRICO,
      'bouldering',
    );
    expect(projects).toMatchObject([
      {
        title: '6B+ · Schwarz · die kante',
        attempts: 7,
        trainings: 2,
        since: '2026-12-11',
        last: '2026-12-18',
        workoutId: last.id,
      },
    ]);
  });

  it('AC-021: a top closes the project; tried again later it counts from there', () => {
    const history = [
      climb('2026-12-11', [{ ...kante, attempts: 4 }]),
      climb('2026-12-18', [{ ...kante, attempts: 2, result: 'top' }]),
    ];
    expect(openProjects(history, ENRICO, 'bouldering')).toEqual([]);
    expect(
      openProjects(
        [...history, climb('2026-12-22', [{ ...kante, attempts: 1 }])],
        ENRICO,
        'bouldering',
      ),
    ).toMatchObject([{ attempts: 1, trainings: 1, since: '2026-12-22' }]);
  });

  it('AC-022: only a route with a name or marked „Projekt“; grade and colour fit too many', () => {
    const projects = openProjects(
      [
        climb('2026-12-18', [
          { grade: '6A', attempts: 3 },
          { color: 'red', attempts: 3 },
          { grade: '6B', color: 'blue', attempts: 5 },
          { grade: '6C', result: 'project', attempts: 2 },
          { name: 'Kamin', result: 'fail', attempts: 4 },
          { name: 'Dach', attempts: 0 },
        ]),
      ],
      ENRICO,
      'bouldering',
    );
    expect(projects.map((project) => project.title)).toEqual(['Kamin', '6C']);
  });

  it('AC-022: a marked one without a name keeps its mark, counts on and closes with a top', () => {
    const roof = { grade: '6C', color: 'white' };
    const history = [climb('2026-12-11', [{ ...roof, attempts: 2, result: 'project' }])];
    const today = climb(TODAY, []);
    const [choice] = projectChoices([...history, today], today);
    expect(choice?.values).toEqual({ ...roof, result: 'project' });
    const added = addRoute(today, { ...choice!.values, attempts: 3 }, id());
    expect(openProjects([...history, added], ENRICO, 'bouldering')).toMatchObject([
      { attempts: 5, trainings: 2 },
    ]);
    const topped = climb(TODAY, [{ ...roof, result: 'top', attempts: 1 }]);
    expect(openProjects([...history, topped], ENRICO, 'bouldering')).toEqual([]);
  });

  it('AC-022: never planned, former members’ or other people’s routes, nor another Sportart', () => {
    const workouts = [
      climb('2026-12-18', [kante], { status: 'planned' }),
      climb('2026-12-18', [kante], { memberId: null }),
      climb('2026-12-18', [kante], { memberId: NADJA }),
      climb('2026-12-18', [kante], { sportKey: 'climbing' }),
    ];
    expect(openProjects(workouts, ENRICO, 'bouldering')).toEqual([]);
  });

  it('REQ-008: with a range, projects last tried before it are left out, attempts count in full', () => {
    const workouts = [
      climb('2026-09-01', [
        { ...kante, attempts: 4 },
        { name: 'Alt', attempts: 4 },
      ]),
      climb('2026-12-18', [{ ...kante, attempts: 3 }]),
    ];
    expect(openProjects(workouts, ENRICO, 'bouldering', '2026-10-05')).toMatchObject([
      { attempts: 7, since: '2026-09-01' },
    ]);
  });

  it('AC-023: the open projects of the last four sessions, gone once in the training', () => {
    const today = climb(TODAY, []);
    const history = [
      climb('2026-11-20', [{ name: 'Zu alt', attempts: 2 }]),
      climb('2026-11-27', [{ name: 'Dach', attempts: 2 }]),
      climb('2026-12-04', [{ grade: '6A', result: 'top' }]),
      climb('2026-12-11', [{ grade: '6A', result: 'top' }]),
      climb('2026-12-18', [{ ...kante, attempts: 4, note: 'Fuß höher' }]),
    ];
    const choices = projectChoices([...history, today], today);
    expect(choices.map((choice) => choice.values)).toEqual([
      { name: 'Die Kante', grade: '6B+', color: 'black' },
      { name: 'Dach' },
    ]);
    const added = addRoute(today, choices[0]!.values, id());
    expect(added.routes).toMatchObject([{ ...kante, attempts: 0 }]);
    expect(projectChoices([...history, added], added).map((choice) => choice.title)).toEqual([
      'Dach',
    ]);
  });

  it('AC-023: at a training of last week only what was open then', () => {
    const past = climb('2026-12-10', []);
    const workouts = [past, climb('2026-12-18', [{ ...kante, attempts: 4 }])];
    expect(projectChoices(workouts, past)).toEqual([]);
  });

  it('AC-024: no project, and none for a former member', () => {
    expect(projectChoices([], climb(TODAY, []))).toEqual([]);
    const orphan = climb(TODAY, [], { memberId: null });
    expect(
      projectChoices([climb('2026-12-18', [kante], { memberId: null }), orphan], orphan),
    ).toEqual([]);
  });
});

describe('Körperteile (REQ-010)', () => {
  const entry = (name: string, bodyParts: Exercise['bodyParts']): Exercise => ({
    id: id(),
    name,
    aliases: [],
    bodyParts,
    logType: 'weight_reps',
  });
  const squat = entry('Kniebeuge', ['legs']);
  const press = entry('Beinpresse', ['legs']);
  const dips = entry('Dips', ['chest', 'arms']);
  const treadmill = entry('Laufband', ['cardio']);
  const catalog = [squat, press, dips, treadmill];
  const rows = (workouts: Workout[], members = [ENRICO]) =>
    bodyPartRows(workouts, catalog, members, TODAY);

  it('AC-025: the last day and the sets of this week, with its exercises newest first', () => {
    const legs = rows([
      strength('2026-12-21', [exercise('Kniebeuge', 3, squat.id, 2)]),
      strength('2026-12-20', [exercise('Kniebeuge', 4, squat.id)]),
      strength('2026-12-11', [exercise('Beinpresse', 5, press.id)]),
    ]).find((row) => row.key === 'legs');
    expect(legs?.label).toBe('Beine');
    expect(legs?.members[ENRICO]).toEqual({ last: '2026-12-21', weekSets: 3 });
    expect(
      legs?.exercises.map((each) => [each.name, each.exerciseId, each.members[ENRICO]]),
    ).toEqual([
      ['Kniebeuge', squat.id, { last: '2026-12-21', weekSets: 3 }],
      ['Beinpresse', press.id, { last: '2026-12-11', weekSets: 0 }],
    ]);
  });

  it('AC-026: an exercise of two Körperteile counts for both', () => {
    const found = rows([strength(TODAY, [exercise('Dips', 3, dips.id)])]);
    for (const key of ['chest', 'arms']) {
      expect(found.find((row) => row.key === key)?.members[ENRICO]?.weekSets).toBe(3);
    }
  });

  it('AC-027: a deleted exercise is found by its name, else „Ohne Körperteil“', () => {
    const found = rows([
      strength(TODAY, [exercise(' kniebeuge ', 2, uuid(999)), exercise('Selbst erfunden', 1)]),
    ]);
    expect(found.find((row) => row.key === 'legs')?.members[ENRICO]?.weekSets).toBe(2);
    expect(found.at(-1)).toMatchObject({ key: 'none', label: 'Ohne Körperteil' });
  });

  it('AC-028: the six main Körperteile are always there, Ganzkörper only when trained, no Kardio', () => {
    const found = rows([strength(TODAY, [exercise('Laufband', 1, treadmill.id)])]);
    expect(found.map((row) => row.key)).toEqual([
      'chest',
      'back',
      'shoulders',
      'arms',
      'core',
      'legs',
    ]);
    expect(found[0]?.members[ENRICO]).toEqual({ weekSets: 0 });
  });

  it('AC-006: planned sets, planned trainings and former members never count', () => {
    const found = rows([
      strength(TODAY, [exercise('Kniebeuge', 0, squat.id, 3)]),
      strength(TODAY, [exercise('Kniebeuge', 3, squat.id)], { status: 'planned' }),
      strength(TODAY, [exercise('Kniebeuge', 3, squat.id)], { memberId: null }),
    ]);
    expect(found.find((row) => row.key === 'legs')?.members[ENRICO]).toEqual({ weekSets: 0 });
  });

  it('AC-025, AC-028: says the day so one can plan with it', () => {
    expect(bodyPartDayText(TODAY, TODAY)).toBe('heute');
    expect(bodyPartDayText('2026-12-22', TODAY)).toBe('gestern');
    expect(bodyPartDayText('2026-12-21', TODAY)).toBe('vor 2 Tagen');
    expect(bodyPartDayText('2026-12-10', TODAY)).toBe('vor 13 Tagen');
    expect(bodyPartDayText('2026-12-09', TODAY)).toBe('am 9.12.');
    expect(bodyPartDayText('2025-12-09', TODAY)).toBe('am 9.12.2025');
    expect(bodyPartDayText('2026-12-24', TODAY)).toBe('heute');
    expect(bodyPartDayText(undefined, TODAY)).toBe('noch nie');
  });
});

describe('Viele Trainings (REQ-012)', () => {
  it('AC-030: each evaluation of 2 × 600 trainings stays under 100 ms', () => {
    const catalog: Exercise[] = Array.from({ length: 120 }, (_, index) => ({
      id: uuid(5000 + index),
      name: `Übung ${index}`,
      aliases: [],
      bodyParts: ['legs'],
      logType: 'weight_reps',
    }));
    const workouts = BOTH.flatMap((memberId) =>
      Array.from({ length: 600 }, (_, index) => {
        const date = new Date(Date.UTC(2026, 11, 23 - index)).toISOString().slice(0, 10);
        if (index % 3 === 0) return run(date, 8, 44, { memberId });
        if (index % 3 === 1) {
          return climb(
            date,
            Array.from({ length: 15 }, (_, at) => ({ name: `R${index}-${at}`, grade: '6A' })),
            { memberId },
          );
        }
        return strength(
          date,
          Array.from({ length: 6 }, (_, at) => exercise(`Übung ${at}`, 4, uuid(5000 + at))),
          { memberId },
        );
      }),
    );
    // CPU time of this thread, not the clock: in CI lint, types and all other tests share the
    // machine, and waiting for a core is not the evaluation's time.
    const { process } = globalThis as unknown as {
      process: { threadCpuUsage(since?: object): { user: number; system: number } };
    };
    const time = (work: () => unknown) => {
      const start = process.threadCpuUsage();
      work();
      const { user, system } = process.threadCpuUsage(start);
      return (user + system) / 1000;
    };
    // The best of up to 20 runs: the first ones are slow until the code is compiled. One that is
    // really too slow stays above the limit in all of them.
    const best = (work: () => unknown) => {
      let fastest = Infinity;
      for (let run = 0; run < 20 && fastest >= 100; run += 1) {
        fastest = Math.min(fastest, time(work));
      }
      return fastest;
    };
    const from = '2025-12-29';
    const evaluations: (() => unknown)[] = [
      () => practicedSports(workouts, BOTH, TODAY),
      () => periodTotals(workouts, BOTH, TODAY),
      () => yearOverview(workouts, BOTH, 2026),
      () => paceTrend(workouts, ENRICO, 'running', { from, today: TODAY }),
      () => trackRecords(workouts, ENRICO, 'running', from),
      () => gradeRows(workouts, ENRICO, 'bouldering', from),
      () => openProjects(workouts, ENRICO, 'bouldering', from),
      () =>
        projectChoices(
          workouts,
          workouts.find((each) => each.sportKey === 'bouldering')!,
        ),
      () => bodyPartRows(workouts, catalog, BOTH, TODAY),
    ];
    for (const evaluation of evaluations) expect(best(evaluation)).toBeLessThan(100);
  }, 30_000);
});
