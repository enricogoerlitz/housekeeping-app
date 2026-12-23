// Spec 0234 „Sport: Laufziele und Zirkel überall“: goals of one Sportart, „Strecke in Zeit“, the
// household's Timer-Vorlagen with the one takeover from the device, and a finished Zirkel in its training.
import { describe, expect, it } from 'vitest';

import { addDays } from '../dates';
import { WORKOUT_NOTE_MAX, type Workout } from '../workouts';
import { circuitLine, enterCircuit, takeBackCircuit } from './circuit-training';
import {
  bestDistanceTime,
  checkGoalDraft,
  goalCourseText,
  goalProgress,
  goalProgressText,
  goalScopeText,
  goalSections,
  goalState,
  goalTitle,
  type GoalDraft,
  type SportGoal,
} from './goals';
import {
  circuitTotal,
  endTimer,
  parseTimerRun,
  skipPhase,
  startCircuit,
  type CircuitConfig,
} from './interval-timer';
import { sportNotices } from './notices';
import { trackRecords } from './pace';
import {
  circuitChoices,
  parseTimerTemplates,
  templatesToTake,
  type CircuitTemplate,
  type TimerTemplate,
} from './timer-templates';
import { timeFor } from './track';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ENRICO = uuid(2);
const NADJA = uuid(3);
/** Wednesday of KW 52 (21.–27.12.2026). */
const TODAY = '2026-12-23';
let next = 100;

function training(date: string, values: Partial<Workout> = {}): Workout {
  return {
    id: uuid(next++),
    householdId: uuid(1),
    memberId: ENRICO,
    sportKey: 'running',
    name: null,
    date,
    status: 'done',
    durationS: 1800,
    note: null,
    capture: null,
    exercises: [],
    editedAt: `${date}T18:00:00Z`,
    planEntryId: null,
    seriesId: null,
    occurrenceDate: null,
    track: null,
    routes: [],
    ...values,
  } as Workout;
}
const run = (date: string, distanceM: number, durationS: number, values: Partial<Workout> = {}) =>
  training(date, { durationS, track: { distanceM }, ...values });
const kilometres = (...times: number[]) =>
  times.map((durationS) => ({ distanceM: 1000, durationS }));

const kmGoal = (values: Partial<SportGoal> = {}): SportGoal => ({
  id: uuid(50),
  memberId: ENRICO,
  shared: false,
  kind: 'amount',
  metric: 'km',
  period: 'week',
  target: 10,
  startsOn: '2026-12-21',
  ...values,
});
const fiveK = (values: Partial<SportGoal> = {}): SportGoal => ({
  id: uuid(51),
  memberId: ENRICO,
  shared: false,
  kind: 'distance',
  sportKey: 'running',
  distanceM: 5000,
  target: 1500,
  startsOn: '2026-12-01',
  endsOn: '2027-03-31',
  ...values,
});
const periodValue = (goal: SportGoal, workouts: Workout[]) => {
  const progress = goalProgress(goal, workouts, TODAY);
  return progress.kind === 'period' ? progress.value : undefined;
};

describe('a goal of one Sportart (REQ-001)', () => {
  const week = [
    run('2026-12-21', 5200, 1700),
    run('2026-12-22', 22_000, 3600, { sportKey: 'cycling' }),
    training('2026-12-22', { sportKey: 'yoga', durationS: 3600 }),
  ];

  it('AC-001: „10 km Laufen pro Woche“ counts the run, not the bike', () => {
    const goal = kmGoal({ sportKey: 'running' });
    expect(goalTitle(goal)).toBe('10 km Laufen pro Woche');
    expect(periodValue(goal, week)).toBeCloseTo(5.2);
    expect(goalScopeText(goal)).toBeUndefined();
  });

  it('AC-002: count and time too, also shared', () => {
    const often = kmGoal({ kind: 'frequency', metric: undefined, target: 2, sportKey: 'yoga' });
    expect(goalTitle(often)).toBe('2 × Yoga pro Woche');
    expect(periodValue(often, week)).toBe(1);
    const hours = kmGoal({
      metric: 'hours',
      sportKey: 'yoga',
      target: 2,
      shared: true,
      memberId: null,
    });
    expect(goalTitle(hours)).toBe('Gemeinsam 2 Stunden Yoga pro Woche');
    expect(
      periodValue(hours, [
        ...week,
        training('2026-12-23', { memberId: NADJA, sportKey: 'yoga', durationS: 1800 }),
      ]),
    ).toBeCloseTo(1.5);
  });

  it('AC-003: a goal without a Sportart counts as before and says „alle Sportarten“', () => {
    expect(goalTitle(kmGoal())).toBe('10 km pro Woche');
    expect(periodValue(kmGoal(), week)).toBeCloseTo(27.2);
    expect(goalScopeText(kmGoal())).toBe('alle Sportarten');
    expect(goalScopeText(kmGoal({ kind: 'performance', metric: 'weight' }))).toBeUndefined();
    expect(goalScopeText(fiveK())).toBeUndefined();
  });

  it('AC-004: the Serie counts only the Sportart', () => {
    const goal = kmGoal({
      kind: 'frequency',
      metric: undefined,
      target: 1,
      sportKey: 'yoga',
      startsOn: '2026-12-07',
    });
    const progress = goalProgress(
      goal,
      [
        training('2026-12-08', { sportKey: 'yoga' }),
        training('2026-12-15'),
        training('2026-12-22', { sportKey: 'yoga' }),
      ],
      TODAY,
    );
    expect(progress).toMatchObject({ kind: 'period', streak: 1 });
  });
});

describe('the time over a distance (REQ-002)', () => {
  it('AC-006: a whole run at its Ø, never shorter than the distance', () => {
    expect(timeFor(run(TODAY, 5000, 1500), 5000)).toBe(1500);
    expect(timeFor(run(TODAY, 8000, 2400), 5000)).toBe(1500);
    expect(timeFor(run(TODAY, 4990, 1400), 5000)).toBeUndefined();
  });

  it('AC-006: the fastest full kilometres in a row, when they were quicker', () => {
    const workout = run(TODAY, 7000, 2280, {
      track: { distanceM: 7000, splits: kilometres(400, 300, 300, 295, 300, 300, 385) },
    });
    expect(timeFor(workout, 5000)).toBe(1495);
    expect(trackRecords([workout], ENRICO, 'running', TODAY)[0]!.ever.text).toBe('24:55');
  });

  it('AC-006: pieces that are no full kilometre prove nothing', () => {
    const splits = Array.from({ length: 13 }, () => ({ distanceM: 400, durationS: 90 }));
    expect(timeFor(run(TODAY, 6000, 2400, { track: { distanceM: 6000, splits } }), 5000)).toBe(
      2000,
    );
  });

  it('AC-007: intervals do not count, with Abschnitte or by the Belastung', () => {
    expect(
      timeFor(
        run(TODAY, 6000, 1500, { track: { distanceM: 6000, laps: 'l400/90 r200/60' } }),
        5000,
      ),
    ).toBeUndefined();
    expect(
      timeFor(
        run(TODAY, 6000, 1500, {
          track: {
            distanceM: 6000,
            intensity: 'intervals',
            splits: kilometres(250, 250, 250, 250, 250, 250),
          },
        }),
        5000,
      ),
    ).toBeUndefined();
  });
});

describe('„5 km unter 25:00“ (REQ-002)', () => {
  const before = run('2026-11-10', 5000, 1660);
  const first = run('2026-12-05', 5000, 1620);
  const second = run('2026-12-20', 5000, 1570);

  it('AC-005: title, best so far, what is missing and the course', () => {
    const goal = fiveK();
    const progress = goalProgress(goal, [second, before, first], TODAY);
    expect(goalTitle(goal)).toBe('5 km unter 25:00 bis 31.3.');
    expect(goalProgressText(goal, progress, TODAY)).toBe('bisher 26:10 · noch 1:10');
    expect(goalCourseText(progress)).toBe('Zuletzt 27:40 · 27:00 · 26:10');
    expect(progress).toMatchObject({
      kind: 'distance',
      best: 1570,
      times: [{ durationS: 1660 }, { durationS: 1620 }, { durationS: 1570 }],
    });
    // From the best before the goal (27:40) to 25:00: 90 of 160 s.
    expect((progress as { fraction: number }).fraction).toBeCloseTo(90 / 160);
    expect(goalState(goal, progress, TODAY)).toBe('active');
  });

  it('AC-008: reached by a run under the time on or after the first day; the time itself is not under it', () => {
    const goal = fiveK();
    const equal = goalProgress(goal, [run('2026-12-20', 5000, 1500)], TODAY);
    expect(goalState(goal, equal, TODAY)).toBe('active');
    expect(goalProgressText(goal, equal, TODAY)).toBe('bisher 25:00 · noch 0:01');
    const reached = goalProgress(goal, [run('2026-12-20', 10_000, 2980)], TODAY);
    expect(reached.reachedOn).toBe('2026-12-20');
    expect(goalProgressText(goal, reached, TODAY)).toBe('24:50 · erreicht');
    expect(goalState(goal, reached, TODAY)).toBe('reached');
  });

  it('AC-008: a faster time from before the goal does not reach it', () => {
    const goal = fiveK();
    const old = run('2026-06-01', 5000, 1450);
    const none = goalProgress(goal, [old], TODAY);
    expect(goalState(goal, none, TODAY)).toBe('active');
    expect(goalProgressText(goal, none, TODAY)).toBe('seit dem 1.12. noch keine Zeit');
    expect(goalProgressText(goal, goalProgress(goal, [old, second], TODAY), TODAY)).toBe(
      'bisher 26:10 · noch 1:10',
    );
  });

  it('AC-009: someone else, another Sportart, a plan, a future day and too short count nothing', () => {
    const goal = fiveK();
    const progress = goalProgress(
      goal,
      [
        run('2026-12-20', 5000, 1300, { memberId: NADJA }),
        run('2026-12-20', 5000, 600, { sportKey: 'cycling' }),
        run('2026-12-20', 5000, 1300, { status: 'planned' }),
        run(addDays(TODAY, 1), 5000, 1300),
        run('2026-12-20', 3000, 700),
        training('2026-12-20'),
      ],
      TODAY,
    );
    expect(goalProgressText(goal, progress, TODAY)).toBe('noch keine Zeit');
    expect(goalCourseText(progress)).toBeUndefined();
  });

  it('AC-005: an own distance and another Sportart', () => {
    expect(goalTitle(fiveK({ distanceM: 21_100, target: 6900 }))).toBe(
      '21,1 km unter 1:55:00 bis 31.3.',
    );
    expect(goalTitle(fiveK({ sportKey: 'cycling', distanceM: 40_000, target: 5400 }))).toBe(
      'Radfahren: 40 km unter 1:30:00 bis 31.3.',
    );
  });

  it('AC-005: „Ziel setzen“ knows the best time so far, none before the first one', () => {
    const all = [before, run(TODAY, 5000, 1000, { memberId: NADJA }), run('2027-01-01', 5000, 900)];
    expect(bestDistanceTime(all, ENRICO, 'running', 5000, TODAY)).toBe(1660);
    expect(bestDistanceTime(all, ENRICO, 'running', 10_000, TODAY)).toBeUndefined();
  });

  it('AC-010: what cannot be is refused before it is sent', () => {
    const { id: _id, memberId: _member, ...values } = fiveK({ startsOn: TODAY });
    const draft: GoalDraft = values;
    expect(checkGoalDraft(draft, TODAY)).toBeUndefined();
    expect(checkGoalDraft({ ...draft, shared: true }, TODAY)).toBe(
      'Dieses Ziel gehört einer Person',
    );
    expect(checkGoalDraft({ ...draft, sportKey: undefined }, TODAY)).toBe('Wähle eine Sportart');
    expect(checkGoalDraft({ ...draft, distanceM: undefined }, TODAY)).toBe('Trag eine Strecke ein');
    expect(checkGoalDraft({ ...draft, distanceM: 50 }, TODAY)).toBe('Mindestens 0,1 km');
    expect(checkGoalDraft({ ...draft, target: 30 }, TODAY)).toBe('Mindestens 1:00');
    expect(checkGoalDraft({ ...draft, endsOn: TODAY }, TODAY)).toBe('„Bis“ liegt nach heute');
  });

  it('AC-008: over its last day it is „abgelaufen“, no reminder before', () => {
    const goal = fiveK({ endsOn: '2026-12-28' });
    expect(goalSections([goal], [first], [ENRICO], false, '2026-12-29').closed[0]?.state).toBe(
      'expired',
    );
    const notices = sportNotices({
      me: ENRICO,
      today: TODAY,
      trips: [],
      acknowledged: [],
      goals: { goals: [{ ...goal, startsOn: '2026-11-01' }], workouts: [first] },
    });
    expect(notices).toEqual([]);
  });
});

const circuit = (patch: Partial<CircuitConfig> = {}): CircuitConfig => ({
  rounds: 3,
  stations: 6,
  workS: 45,
  restS: 15,
  roundRestS: 60,
  countdownS: 10,
  stationNames: [],
  ...patch,
});
const device = (id: string, name: string, config = circuit(), usedAt = 1000): TimerTemplate => ({
  id,
  name,
  config,
  usedAt,
});
const shared = (id: string, name: string, config = circuit()): CircuitTemplate => ({
  id,
  name,
  config,
  createdBy: NADJA,
});

describe('taking over the templates of a device (REQ-005)', () => {
  const examples = parseTimerTemplates(undefined);

  it('AC-014: own ones are taken, the untouched examples stay', () => {
    const plan = templatesToTake([device('a', 'Beine'), ...examples], []);
    expect(plan.create).toEqual([{ deviceId: 'a', name: 'Beine', config: circuit() }]);
    expect(plan.known).toEqual([]);
  });

  it('AC-014: a changed example is an own one; one without a name is named by its settings', () => {
    const tabata = { ...examples[0]!, config: { ...examples[0]!.config, rounds: 4 } };
    expect(templatesToTake([tabata, device('b', '')], []).create.map((each) => each.name)).toEqual([
      'Tabata',
      '3 Runden · 6 × 45/15',
    ]);
  });

  it('AC-017: the same one is no double; the same name with other settings keeps both', () => {
    const household = [shared('h1', 'beine'), shared('h2', 'Rücken', circuit({ rounds: 2 }))];
    const plan = templatesToTake([device('a', 'Beine '), device('b', 'Rücken')], household);
    expect(plan.known).toEqual([{ deviceId: 'a', id: 'h1' }]);
    expect(plan.create).toEqual([{ deviceId: 'b', name: 'Rücken 2', config: circuit() }]);
    // The next device with the same one, or a second try after a lost answer.
    const after = [...household, shared('h3', 'Rücken 2')];
    expect(templatesToTake([device('c', 'Rücken')], after)).toEqual({
      create: [],
      known: [{ deviceId: 'c', id: 'h3' }],
    });
  });

  it('AC-017: a name at the limit stays within it; control characters are dropped', () => {
    const long = 'x'.repeat(40);
    const plan = templatesToTake(
      [device('a', long), device('b', 'Be\u0007ine')],
      [shared('h', long, circuit({ rounds: 1 }))],
    );
    expect(plan.create.map((each) => each.name)).toEqual([`${'x'.repeat(38)} 2`, 'Beine']);
  });
});

describe('the list of templates (REQ-004)', () => {
  it('AC-013: the household’s and the device’s, the last started first, no name twice', () => {
    const examples = parseTimerTemplates(undefined);
    const list = circuitChoices(
      [shared('h1', 'Beine'), shared('h2', 'Bauch')],
      [device('d', '', circuit(), 500), ...examples],
      { h1: 900 },
    );
    expect(list.map((each) => [each.id, each.source])).toEqual([
      ['h1', 'household'],
      ['d', 'device'],
      ['h2', 'household'],
      ['tabata', 'example'],
    ]);
  });
});

describe('a finished Zirkel in its training (REQ-006)', () => {
  const start = Date.parse('2026-12-23T17:00:00Z');
  const started = startCircuit(circuit(), start, 'run-1', 'Bauch', uuid(9));
  const total = 3 * (6 * 45 + 5 * 15) + 2 * 60;
  const done = start + (total + 10) * 1000;
  const LINE = 'Zirkel „Bauch“ · 3 Runden · 18 Intervalle 45/15 · 19:15';

  it('AC-021: the total time becomes the Dauer, a line the Notiz', () => {
    expect(total).toBe(1155);
    expect(circuitLine(started, done)).toBe(LINE);
    const without = startCircuit(
      circuit({ rounds: 2, stations: 1, restS: 0, roundRestS: 0 }),
      start,
      'r',
    );
    expect(circuitLine(without, start + 100_000)).toBe(
      'Zirkel · 2 Runden · 2 Intervalle 45 s · 1:30',
    );
    const workout = training(TODAY, { durationS: null, sportKey: 'strength' });
    const entered = enterCircuit(workout, started, done);
    expect(entered.workout).toMatchObject({ durationS: 1155, note: LINE });
    expect(entered.entry).toEqual({ workoutId: workout.id, line: LINE, durationS: 1155 });
  });

  it('AC-022: an own Dauer and an own Notiz stay', () => {
    const workout = training(TODAY, { durationS: 3600, note: 'Schulter ok' });
    const entered = enterCircuit(workout, started, done);
    expect(entered.workout).toMatchObject({ durationS: 3600, note: `Schulter ok\n${LINE}` });
    expect(entered.entry.durationS).toBeUndefined();
  });

  it('AC-023: „Rückgängig“ takes back only what is still as it was entered', () => {
    const workout = training(TODAY, { durationS: null, note: 'Schulter ok' });
    const { workout: after, entry } = enterCircuit(workout, started, done);
    expect(takeBackCircuit(after, entry)).toEqual(workout);
    const edited = { ...after, durationS: 2400, note: `${after.note}\nGut` };
    expect(takeBackCircuit(edited, entry)).toMatchObject({
      durationS: 2400,
      note: 'Schulter ok\nGut',
    });
    expect(takeBackCircuit(workout, entry)).toBe(workout);
  });

  it('AC-022: a full Notiz stays whole; under a minute there is no Dauer', () => {
    const full = training(TODAY, { durationS: null, note: 'x'.repeat(WORKOUT_NOTE_MAX) });
    const entered = enterCircuit(full, started, done);
    expect(entered.workout).toMatchObject({ durationS: 1155, note: full.note });
    expect(entered.entry.line).toBeUndefined();
    const short = startCircuit(circuit({ rounds: 1, stations: 1 }), start, 'run-2');
    const once = enterCircuit(training(TODAY, { durationS: null }), short, start + 55_000);
    expect(once.workout).toMatchObject({
      durationS: null,
      note: 'Zirkel · 1 Runde · 1 Intervall 45/15 · 0:45',
    });
  });

  it('AC-024: only one that ran to its end is entered by itself; „Beenden“ says how far it got', () => {
    expect(circuitTotal(started, done - 1000)).toBeUndefined();
    expect(circuitTotal(started, done)).toBe(1155);
    const ended = endTimer(started, start + (10 + 45 + 15 + 45 + 5) * 1000);
    expect(circuitTotal(ended, done)).toBeUndefined();
    expect(circuitLine(ended, done)).toBe(
      'Zirkel „Bauch“ · nach 2 von 18 Intervallen 45/15 beendet · 1:50',
    );
    // Skipped to the end within a minute: nothing was trained.
    let skipped = startCircuit(circuit({ rounds: 1, stations: 2 }), start, 'run-3', '', uuid(9));
    for (let step = 0; step < 4; step += 1) skipped = skipPhase(skipped, start + 1000);
    expect(circuitTotal(skipped, start + 1000)).toBeUndefined();
  });

  it('AC-024: the run keeps its training and its entry over a reload; an old one reads as before', () => {
    const entry = { workoutId: uuid(9), line: LINE, durationS: 1155 };
    const stored: unknown = JSON.parse(JSON.stringify({ ...started, entry }));
    expect(parseTimerRun(stored)).toMatchObject({ workoutId: uuid(9), entry });
    expect(parseTimerRun({ ...started, workoutId: undefined })).toBeDefined();
    expect(parseTimerRun({ ...started, entry: { workoutId: 'x' } })).toBeUndefined();
  });
});
