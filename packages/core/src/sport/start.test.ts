import { describe, expect, it } from 'vitest';

import type { Activity, ActivityKind } from '../types';
import type { Workout } from '../workouts';
import { upcomingWorkouts } from './plan';
import {
  compactSportKeys,
  dayPlans,
  defaultStartChoice,
  earlierTrainings,
  isSportCalendarActivity,
  isSportCalendarEntry,
  isStartDay,
  missedLabel,
  missedPlans,
  nextTimeDay,
  nextTimeExercises,
  sportCalendarDays,
  sportKeysFromText,
  startActionLabel,
  startDay,
} from './start';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ENRICO = uuid(2);
const NADJA = uuid(3);
const TODAY = '2026-12-17'; // a Thursday

const set = (n: number, done: boolean) => ({
  id: uuid(3000 + n),
  reps: 8,
  weightKg: 60,
  ...(done ? { doneAt: '2026-12-08T18:00:00.000Z' } : {}),
});

const workout = (n: number, values: Partial<Workout> = {}): Workout => ({
  id: uuid(100 + n),
  householdId: uuid(1),
  memberId: ENRICO,
  sportKey: 'strength',
  name: 'Push',
  date: '2026-12-08',
  status: 'done',
  durationS: null,
  note: null,
  capture: null,
  exercises: [
    {
      id: uuid(1000 + n),
      exerciseId: null,
      name: 'Bankdrücken',
      logType: 'weight_reps',
      sets: [set(n, true)],
    },
  ],
  editedAt: '2026-12-08T19:00:00.000Z',
  planEntryId: null,
  seriesId: null,
  occurrenceDate: null,
  ...values,
});

const plan = (n: number, values: Partial<Workout> = {}): Workout =>
  workout(n, {
    status: 'planned',
    name: 'Oberkörper',
    exercises: [
      {
        id: uuid(1000 + n),
        exerciseId: null,
        name: 'Bankdrücken',
        logType: 'weight_reps',
        sets: [set(n, false)],
      },
    ],
    ...values,
  });

describe('the day and the button (REQ-001)', () => {
  it('AC-001: „Starten“ today, „Planen“ ahead, „Eintragen“ for a past day', () => {
    expect(startDay(TODAY, TODAY)).toBe('today');
    expect(startDay('2026-12-18', TODAY)).toBe('future');
    expect(startDay('2026-12-16', TODAY)).toBe('past');
    expect(startActionLabel(TODAY, TODAY, false)).toBe('Starten');
    expect(startActionLabel('2026-12-18', TODAY, false)).toBe('Planen');
    expect(startActionLabel('2026-12-16', TODAY, false)).toBe('Eintragen');
  });

  it('AC-007: a plan starts today and opens on another day', () => {
    expect(startActionLabel(TODAY, TODAY, true)).toBe('Starten');
    expect(startActionLabel('2026-12-18', TODAY, true)).toBe('Öffnen');
    expect(startActionLabel('2026-12-16', TODAY, true)).toBe('Öffnen');
  });

  it('AC-004: on a phone six Sportarten, the chosen one kept', () => {
    const keys = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    expect(compactSportKeys(keys, undefined)).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
    expect(compactSportKeys(keys, 'h')).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'h']);
    expect(compactSportKeys(keys, 'b')).toHaveLength(6);
    expect(compactSportKeys(keys, 'unknown')).toHaveLength(6);
  });
});

describe('the days the sheet takes (REQ-001, REQ-007)', () => {
  it('AC-017: a year back to a year ahead; the calendar offers no day outside', () => {
    expect(isStartDay(TODAY, TODAY)).toBe(true);
    expect(isStartDay('2025-12-16', TODAY)).toBe(true);
    expect(isStartDay('2025-12-15', TODAY)).toBe(false);
    expect(isStartDay('2027-12-17', TODAY)).toBe(true);
    expect(isStartDay('2027-12-18', TODAY)).toBe(false);
  });
});

describe('Womit (REQ-002)', () => {
  it('AC-007: my plans of the day, today also the overdue ones, earliest first', () => {
    const yesterday = plan(1, { date: '2026-12-16' });
    const today = plan(2, { date: TODAY });
    const tomorrow = plan(3, { date: '2026-12-18' });
    const hers = plan(4, { date: TODAY, memberId: NADJA });
    const done = workout(5, { date: TODAY });
    const all = [tomorrow, hers, today, done, yesterday];
    expect(dayPlans(all, ENRICO, TODAY, TODAY).map((w) => w.id)).toEqual([yesterday.id, today.id]);
    expect(dayPlans(all, ENRICO, '2026-12-18', TODAY).map((w) => w.id)).toEqual([tomorrow.id]);
    expect(dayPlans(all, ENRICO, '2026-12-16', TODAY).map((w) => w.id)).toEqual([yesterday.id]);
    expect(dayPlans(all, NADJA, TODAY, TODAY).map((w) => w.id)).toEqual([hers.id]);
    expect(dayPlans(all, undefined, TODAY, TODAY)).toEqual([]);
  });

  it('AC-005: the newest per name, newest first, of the person and sport', () => {
    const push = workout(1, { date: '2026-12-08' });
    const olderPush = workout(2, { date: '2026-12-01' });
    const pushLower = workout(3, { date: '2026-11-20', name: ' push ' });
    const legs = workout(4, { date: '2026-12-04', name: 'Beine' });
    const unnamed = workout(5, { date: '2026-12-02', name: null });
    const hers = workout(6, { memberId: NADJA, date: '2026-12-10' });
    const running = workout(7, { sportKey: 'running', date: '2026-12-11' });
    const planned = plan(8, { date: '2026-12-12' });
    const empty = workout(9, { date: '2026-12-13', exercises: [] });
    const list = earlierTrainings(
      [olderPush, legs, hers, push, running, planned, empty, unnamed, pushLower],
      { memberId: ENRICO, sportKey: 'strength' },
    );
    expect(list.map((w) => w.id)).toEqual([push.id, legs.id, unnamed.id]);
    expect(earlierTrainings([push], { memberId: NADJA, sportKey: 'strength' })).toEqual([]);
  });

  it('AC-005: the same day goes by the last change', () => {
    const morning = workout(1, { name: 'A', editedAt: '2026-12-08T08:00:00.000Z' });
    const evening = workout(2, { name: 'B', editedAt: '2026-12-08T20:00:00.000Z' });
    expect(
      earlierTrainings([morning, evening], { memberId: ENRICO, sportKey: 'strength' }).map(
        (w) => w.name,
      ),
    ).toEqual(['B', 'A']);
  });
});

describe('Nicht gemacht (REQ-009)', () => {
  it('AC-021: plans of the people shown whose day passed, newest first', () => {
    const tuesday = plan(1, { date: '2026-12-15' });
    const monday = plan(2, { date: '2026-12-14' });
    const today = plan(3, { date: TODAY });
    const hers = plan(4, { date: '2026-12-15', memberId: NADJA });
    const former = plan(5, { date: '2026-12-15', memberId: null });
    const list = missedPlans([monday, today, hers, tuesday, former], [ENRICO], TODAY);
    expect(list.map((w) => w.id)).toEqual([tuesday.id, monday.id]);
    expect(missedPlans([hers], [ENRICO, NADJA], TODAY)).toHaveLength(1);
  });

  it('AC-023: today’s plan and a done training of yesterday are not missed', () => {
    const today = plan(1, { date: TODAY });
    const done = workout(2, { date: '2026-12-16' });
    expect(missedPlans([today, done], [ENRICO], TODAY)).toEqual([]);
  });

  it('AC-021: „Oberkörper (Di)“, with the date when it is a week or more ago', () => {
    expect(missedLabel('Oberkörper', '2026-12-15', TODAY)).toBe('Oberkörper (Di)');
    expect(missedLabel('Oberkörper', '2026-12-10', TODAY)).toBe('Oberkörper (Do 10.12.)');
  });

  it('REQ-009, 0155 AC-007: „Als Nächstes“ is from tomorrow on; today’s stand under „Training heute“', () => {
    const missed = plan(1, { date: '2026-12-16' });
    const today = plan(2, { date: TODAY });
    const ahead = plan(3, { date: '2026-12-20' });
    expect(upcomingWorkouts([ahead, missed, today], [ENRICO], TODAY).map((w) => w.id)).toEqual([
      ahead.id,
    ]);
  });

  it('0155 AC-001: a training entered after its day is not missed', () => {
    const entered = plan(1, { date: '2026-12-16', editedAt: '2026-12-17T12:00:00.000Z' });
    expect(missedPlans([entered], [ENRICO], TODAY)).toEqual([]);
    // Nor is it offered as today's plan under „Womit“.
    expect(dayPlans([entered], ENRICO, TODAY, TODAY)).toEqual([]);
  });
});

describe('Nächstes Mal planen (REQ-008)', () => {
  it('AC-019: the series’ next Termin, else a week after today or the training’s day', () => {
    expect(nextTimeDay({ date: TODAY }, TODAY, '2026-12-19')).toBe('2026-12-19');
    expect(nextTimeDay({ date: TODAY }, TODAY, undefined)).toBe('2026-12-24');
    expect(nextTimeDay({ date: '2026-12-10' }, TODAY, undefined)).toBe('2026-12-24');
    expect(nextTimeDay({ date: '2026-12-20' }, TODAY, undefined)).toBe('2026-12-27');
    // A Termin today or before is no „next“ one.
    expect(nextTimeDay({ date: TODAY }, TODAY, TODAY)).toBe('2026-12-24');
  });
});

describe('0155: Vorauswahl, Sportart aus dem Namen, nächstes Mal', () => {
  it('AC-016, AC-017: the day’s plan, else the last earlier training, else „Leer“', () => {
    const a = plan(1);
    const b = workout(2);
    const c = workout(3);
    expect(defaultStartChoice([a], [b, c])).toEqual({ kind: 'plan', id: a.id });
    expect(defaultStartChoice([], [b, c])).toEqual({ kind: 'earlier', id: b.id });
    expect(defaultStartChoice([], [])).toEqual({ kind: 'empty' });
  });

  it('AC-018: the Sportart from a Termin’s name, by word starts and the household’s names', () => {
    expect(sportKeysFromText('Bouldern')).toEqual(['bouldering']);
    expect(sportKeysFromText('Boulderhalle Ostbloc')).toEqual(['bouldering']);
    expect(sportKeysFromText('Lauftreff & Schwimmen')).toEqual(['running', 'swimming']);
    expect(sportKeysFromText('Tischtennis')).toEqual(['table_tennis']);
    expect(sportKeysFromText('Tennis mit Ben')).toEqual(['tennis']);
    expect(sportKeysFromText('McFit 18:00')).toEqual(['strength']);
    expect(sportKeysFromText('Kino')).toEqual([]);
    expect(sportKeysFromText('')).toEqual([]);
    const own = [
      {
        id: 'x',
        key: 'class',
        name: 'Zumba-Kurs',
        icon: 'users' as const,
        logForm: 'simple' as const,
        sort: 1,
      },
    ];
    expect(sportKeysFromText('Zumba am Abend', own)).toEqual(['class']);
  });

  it('AC-021: only the ticked sets of an exercise; one without a tick with all its sets', () => {
    const source = workout(1, {
      exercises: [
        {
          id: uuid(1001),
          exerciseId: null,
          name: 'Bankdrücken',
          logType: 'weight_reps',
          sets: [set(1, true), set(2, true), set(3, false)],
        },
        {
          id: uuid(1002),
          exerciseId: null,
          name: 'Dips',
          logType: 'reps',
          sets: [set(4, false), set(5, false)],
        },
      ],
    });
    const copied = nextTimeExercises(source);
    expect(copied.map((exercise) => exercise.sets.length)).toEqual([2, 2]);
    expect(copied[0]?.sets.every((one) => one.doneAt !== undefined)).toBe(true);
  });
});

describe('Kalender (REQ-006)', () => {
  const kinds: Record<string, ActivityKind> = {
    sport: { id: 'sport', name: 'Sport', icon: 'dumbbell' },
    culture: { id: 'culture', name: 'Kultur', icon: 'drama' },
  };
  const activity = (values: Partial<Activity>): Activity => ({
    id: uuid(700),
    name: 'Bouldern',
    favoriteOf: [],
    ratings: {},
    createdAt: '2026-12-01T00:00:00.000Z',
    remembered: true,
    ...values,
  });

  it('AC-015: a Sportart or the dumbbell (own or the kind’s) counts as sport', () => {
    expect(isSportCalendarActivity(activity({ sportKeys: ['bouldering'] }), kinds)).toBe(true);
    expect(isSportCalendarActivity(activity({ icon: 'dumbbell' }), kinds)).toBe(true);
    expect(isSportCalendarActivity(activity({ kindId: 'sport' }), kinds)).toBe(true);
    expect(isSportCalendarActivity(activity({ kindId: 'sport', icon: 'cake' }), kinds)).toBe(false);
    expect(isSportCalendarActivity(activity({ kindId: 'culture' }), kinds)).toBe(false);
    expect(isSportCalendarActivity(activity({}), kinds)).toBe(false);
    expect(isSportCalendarActivity(undefined, kinds)).toBe(false);
  });

  it('AC-015: only activity entries of such an activity', () => {
    const byId = { [uuid(700)]: activity({ icon: 'dumbbell' }) };
    expect(isSportCalendarEntry({ kind: 'activity', activityId: uuid(700) }, byId, kinds)).toBe(
      true,
    );
    expect(isSportCalendarEntry({ kind: 'activity', activityId: uuid(701) }, byId, kinds)).toBe(
      false,
    );
    expect(isSportCalendarEntry({ kind: 'text', activityId: undefined }, byId, kinds)).toBe(false);
  });

  it('AC-014, AC-016: trainings and Termine on their day, done before planned, person filter', () => {
    const dates = ['2026-12-18', '2026-12-19'];
    const done = workout(1, { date: '2026-12-18' });
    const planned = plan(2, { date: '2026-12-18' });
    const hers = workout(3, { date: '2026-12-19', memberId: NADJA });
    const outside = workout(4, { date: '2026-12-25' });
    const former = workout(5, { date: '2026-12-18', memberId: null });
    const entry = { id: 'e1', date: '2026-12-19' };
    const undated = { id: 'e2', date: null };
    const days = sportCalendarDays(
      dates,
      [planned, hers, outside, done, former],
      [entry, undated],
      [ENRICO, NADJA],
    );
    expect(days.map((day) => day.trainings.map((w) => w.id))).toEqual([
      [done.id, planned.id],
      [hers.id],
    ]);
    expect(days[1]?.entries).toEqual([entry]);
    const mine = sportCalendarDays(dates, [hers, done], [], [ENRICO]);
    expect(mine[1]?.trainings).toEqual([]);
  });
});
