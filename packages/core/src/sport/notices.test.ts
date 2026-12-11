import { describe, expect, it } from 'vitest';

import type { WeightEntry } from '../body';
import { dueNotices, isNoticeKey, type NoticeInput } from '../notices';
import { notificationTargetHref } from '../notifications';
import { enrico, nadja, trip } from '../test-fixtures';
import type { Chore } from '../types';
import type { Workout, WorkoutSet } from '../workouts';
import type { SportGoal } from './goals';
import { sportNotices, type SportNoticeInput } from './notices';

// Spec 0141 „Sport: eigene Glocke“: what the bell in Sport shows (weight, goals), and that Zuhause's
// bell no longer shows the weight.

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const BENCH = uuid(500);
let next = 100;
const id = () => uuid(next++);

const weight = (date: string, weightKg = 81.9): WeightEntry => ({
  id: `w-${date}`,
  memberId: enrico.id,
  date,
  weightKg,
});

const lift = (weightKg: number): WorkoutSet => ({
  id: id(),
  reps: 3,
  weightKg,
  doneAt: '2027-01-01T18:00:00.000Z',
});

function training(date: string, values: Partial<Workout> = {}): Workout {
  return {
    id: id(),
    householdId: uuid(1),
    memberId: enrico.id,
    sportKey: 'strength',
    name: null,
    date,
    status: 'done',
    startedAt: null,
    durationS: 3600,
    note: null,
    capture: null,
    exercises: [],
    editedAt: `${date}T19:00:00.000Z`,
    planEntryId: null,
    seriesId: null,
    occurrenceDate: null,
    ...values,
  };
}

const benchTraining = (date: string, kg: number, memberId: string | null = enrico.id) =>
  training(date, {
    memberId,
    exercises: [
      {
        id: id(),
        exerciseId: BENCH,
        name: 'Bankdrücken',
        logType: 'weight_reps',
        sets: [lift(kg)],
      },
    ],
  });

function goal(values: Partial<SportGoal> = {}): SportGoal {
  return {
    id: id(),
    memberId: enrico.id,
    shared: false,
    kind: 'performance',
    metric: 'weight',
    exerciseId: BENCH,
    exerciseName: 'Bankdrücken',
    target: 90,
    startsOn: '2026-12-09',
    endsOn: '2027-03-31',
    ...values,
  };
}

function input(partial: Partial<SportNoticeInput> = {}): SportNoticeInput {
  return {
    me: enrico.id,
    today: '2027-01-02',
    trips: [],
    acknowledged: [],
    weight: { entries: [weight('2026-12-05')], reminder: true },
    ...partial,
  };
}

const titles = (partial: Partial<SportNoticeInput>) =>
  sportNotices(input(partial)).map((notice) => `${notice.title} | ${notice.detail}`);

describe('Sport and Zuhause each show their own notices (REQ-002, REQ-003)', () => {
  const chore: Chore = {
    id: 'c-muell',
    title: 'Müll rausbringen',
    recurrence: { type: 'weekly', every: 1, weekdays: [6] },
    assignment: { type: 'fixed', memberId: enrico.id },
    effort: 1,
    nextDueOn: '2027-01-02',
    nextAssigneeId: enrico.id,
    dueTime: '07:00',
  };

  const home: NoticeInput = {
    me: enrico.id,
    today: '2027-01-02',
    now: '08:00',
    entries: [],
    chores: [chore],
    book: { recipesById: {}, collectionRecipes: [] },
    slots: [],
    restaurantsById: {},
    activitiesById: {},
    away: { members: [enrico, nadja], trips: [] },
    acknowledged: [],
  };

  it('AC-004, AC-006: the bell in Sport shows the weight and nothing of Zuhause', () => {
    const notices = sportNotices(input());
    expect(notices.map((notice) => notice.kind)).toEqual(['weight']);
    expect(notices[0]).toMatchObject({
      key: 'weight:2027-01:2027-01-31',
      title: 'Gewicht nachtragen?',
      detail: 'Zuletzt 81,9 kg · 5.12.',
      target: { screen: 'weight' },
    });
  });

  it('AC-004, AC-007: the bell in Zuhause shows its chore and no weight', () => {
    const shown = dueNotices({
      ...home,
      // An old caller handing the weight in is ignored: Zuhause has no weight notice any more.
      ...({ weight: { entries: [weight('2026-12-05')], reminder: true } } as object),
    });
    expect(shown.map((notice) => notice.title)).toEqual(['Müll rausbringen']);
  });

  it('AC-005: quiet on an own trip', () => {
    const away = [trip('t1', [enrico.id], '2027-01-01', '2027-01-05')];
    expect(sportNotices(input({ trips: away }))).toEqual([]);
    const others = [trip('t2', [nadja.id], '2027-01-01', '2027-01-05')];
    expect(sportNotices(input({ trips: others }))).toHaveLength(1);
  });
});

describe('„Ziel erreicht“ (REQ-004)', () => {
  const bench = goal();
  const reached = { goals: [bench], workouts: [benchTraining('2027-02-12', 90)] };

  it('AC-009: from the day it is reached, with the goal and the day', () => {
    const notices = sportNotices(input({ today: '2027-02-14', weight: undefined, goals: reached }));
    expect(notices).toEqual([
      {
        key: `goalreached:${bench.id}:2027-02-12`,
        kind: 'goalReached',
        title: 'Bankdrücken 90 kg bis 31.3.',
        detail: 'Erreicht am 12.2.',
        target: { screen: 'goals' },
        since: '2027-02-12 00:00',
      },
    ]);
    expect(isNoticeKey(notices[0]?.key ?? '')).toBe(true);
    expect(notificationTargetHref({ screen: 'goals' })).toBe('/sport/ziele');
  });

  it('AC-010: seven days long', () => {
    const on = (today: string) =>
      sportNotices(input({ today, weight: undefined, goals: reached })).length;
    expect(on('2027-02-12')).toBe(1);
    expect(on('2027-02-18')).toBe(1);
    expect(on('2027-02-19')).toBe(0);
  });

  it('AC-011: not for others, archived goals or a period of a running goal', () => {
    const nadjas = goal({ memberId: nadja.id });
    const archived = goal({ archivedOn: '2027-02-13' });
    const weekly = goal({
      kind: 'frequency',
      metric: undefined,
      exerciseId: undefined,
      exerciseName: undefined,
      period: 'week',
      target: 3,
      startsOn: '2027-02-08',
      endsOn: undefined,
    });
    const former = goal({ memberId: null });
    const workouts = [
      benchTraining('2027-02-12', 90, nadja.id),
      benchTraining('2027-02-12', 90),
      training('2027-02-09'),
      training('2027-02-10'),
    ];
    expect(
      titles({
        today: '2027-02-14',
        weight: undefined,
        goals: { goals: [nadjas, archived, weekly, former], workouts },
      }),
    ).toEqual([]);
  });

  it('AC-012: a shared goal reached tells everyone', () => {
    const shared = goal({
      memberId: null,
      shared: true,
      kind: 'frequency',
      metric: undefined,
      exerciseId: undefined,
      exerciseName: undefined,
      period: 'month',
      target: 10,
      startsOn: '2027-01-01',
      endsOn: '2027-01-31',
    });
    const workouts = Array.from({ length: 10 }, (_, n) =>
      training(`2027-01-${String(11 + n).padStart(2, '0')}`, {
        memberId: n % 2 === 0 ? enrico.id : nadja.id,
      }),
    );
    const goals = { goals: [shared], workouts };
    for (const me of [enrico.id, nadja.id]) {
      expect(titles({ me, today: '2027-01-21', weight: undefined, goals })).toEqual([
        'Gemeinsam 10 × im Januar 2027 | Erreicht am 20.1.',
      ]);
    }
  });
});

describe('„Läuft bald ab“ (REQ-005)', () => {
  const bench = goal();
  const goals = { goals: [bench], workouts: [benchTraining('2027-03-01', 80)] };

  it('AC-014: in its last seven days, with its line', () => {
    expect(titles({ today: '2027-03-24', weight: undefined, goals })).toEqual([]);
    const notices = sportNotices(input({ today: '2027-03-25', weight: undefined, goals }));
    expect(notices).toEqual([
      {
        key: `goalending:${bench.id}:2027-03-31`,
        kind: 'goalEnding',
        title: 'Bankdrücken 90 kg bis 31.3.',
        detail: 'Läuft bald ab · 80 kg · bis 31.3.',
        target: { screen: 'goals' },
        since: '2027-03-25 00:00',
      },
    ]);
    expect(isNoticeKey(notices[0]?.key ?? '')).toBe(true);
    expect(titles({ today: '2027-03-31', weight: undefined, goals })).toHaveLength(1);
  });

  it('AC-015: not after its end, not once reached', () => {
    expect(titles({ today: '2027-04-01', weight: undefined, goals })).toEqual([]);
    const done = { goals: [bench], workouts: [benchTraining('2027-03-20', 90)] };
    expect(titles({ today: '2027-03-26', weight: undefined, goals: done })).toEqual([
      'Bankdrücken 90 kg bis 31.3. | Erreicht am 20.3.',
    ]);
  });

  it('AC-015: an amount goal tells how far it is', () => {
    const km = goal({
      kind: 'amount',
      metric: 'hours',
      exerciseId: undefined,
      exerciseName: undefined,
      period: 'month',
      target: 20,
      startsOn: '2027-03-01',
      endsOn: '2027-03-31',
    });
    const workouts = [training('2027-03-02'), training('2027-03-10')];
    expect(
      titles({ today: '2027-03-26', weight: undefined, goals: { goals: [km], workouts } }),
    ).toEqual(['20 Stunden im März 2027 | Läuft bald ab · 2 von 20 Stunden · noch 5 Tage']);
  });

  it('AC-016: a goal of one week never runs out loudly', () => {
    const week = goal({
      kind: 'frequency',
      metric: undefined,
      exerciseId: undefined,
      exerciseName: undefined,
      period: 'week',
      target: 3,
      startsOn: '2027-03-22',
      endsOn: '2027-03-28',
    });
    for (const today of ['2027-03-22', '2027-03-25', '2027-03-28']) {
      expect(titles({ today, weight: undefined, goals: { goals: [week], workouts: [] } })).toEqual(
        [],
      );
    }
  });
});

describe('acknowledged is acknowledged (REQ-006)', () => {
  it('AC-018: a weight notice acknowledged in Zuhause stays away in Sport', () => {
    expect(sportNotices(input({ acknowledged: ['weight:2027-01:2027-01-31'] }))).toEqual([]);
  });

  it('AC-019: acknowledged goal notices stay away for as long as they would show', () => {
    const bench = goal();
    const ending = { goals: [bench], workouts: [benchTraining('2027-03-01', 80)] };
    const endingKey = `goalending:${bench.id}:2027-03-31`;
    for (const today of ['2027-03-25', '2027-03-31']) {
      expect(
        titles({ today, weight: undefined, goals: ending, acknowledged: [endingKey] }),
      ).toEqual([]);
    }
    const reached = { goals: [bench], workouts: [benchTraining('2027-02-12', 90)] };
    const reachedKey = `goalreached:${bench.id}:2027-02-12`;
    expect(
      titles({
        today: '2027-02-18',
        weight: undefined,
        goals: reached,
        acknowledged: [reachedKey],
      }),
    ).toEqual([]);
  });

  it('newest first, the weight beside the goals', () => {
    const bench = goal({ startsOn: '2026-12-01', endsOn: '2027-01-05' });
    const notices = sportNotices(
      input({ today: '2027-01-02', goals: { goals: [bench], workouts: [] } }),
    );
    expect(notices.map((notice) => notice.kind)).toEqual(['weight', 'goalEnding']);
  });
});

describe('„Für dich geplant“ (spec 0143, REQ-011)', () => {
  const names = { [enrico.id]: 'Enrico', [nadja.id]: 'Nadja' };
  const plan = (values: Partial<Workout> = {}) =>
    training('2027-01-08', {
      id: uuid(900),
      memberId: nadja.id,
      name: 'Oberkörper',
      status: 'planned',
      durationS: null,
      updatedBy: enrico.id,
      editedAt: '2027-01-01T10:00:00.000Z',
      ...values,
    });
  const forNadja = (workouts: Workout[], acknowledged: string[] = []) =>
    sportNotices(
      input({ me: nadja.id, weight: undefined, acknowledged, planned: { workouts, names } }),
    );

  it('AC-034: Enrico planned for Nadja: „Enrico hat für dich geplant“, a tap opens the training', () => {
    const notices = forNadja([plan()]);
    expect(notices.map((notice) => [notice.kind, notice.title, notice.detail])).toEqual([
      ['plannedForMe', 'Enrico hat für dich geplant', 'Oberkörper · Fr 8.1.'],
    ]);
    expect(notificationTargetHref(notices[0]!.target)).toBe(`/sport/trainings/${uuid(900)}`);
    expect(forNadja([plan()], [notices[0]!.key])).toEqual([]);
  });

  it('AC-035: no notice for my own plan, one of yesterday, one I changed last, or a started one', () => {
    expect(forNadja([plan({ updatedBy: nadja.id })])).toEqual([]);
    expect(forNadja([plan({ updatedBy: null })])).toEqual([]);
    expect(forNadja([plan({ date: '2027-01-01' })])).toEqual([]);
    expect(forNadja([plan({ memberId: enrico.id })])).toEqual([]);
    expect(
      forNadja([
        plan({ status: 'running', startedAt: '2027-01-02T10:00:00.000Z', date: '2027-01-02' }),
      ]),
    ).toEqual([]);
  });
});
