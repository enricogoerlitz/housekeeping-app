import { describe, expect, it } from 'vitest';

import type { Workout } from '../workouts';
import {
  dayChipLabel,
  isMissedPlan,
  recentWorkouts,
  todayWorkouts,
  workoutPhase,
  workoutPhaseLabel,
} from './phase';
import { togetherPeopleLabel, togetherRows } from './together';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ENRICO = uuid(2);
const NADJA = uuid(3);
const KLAUS = uuid(4);
const TODAY = '2026-12-17'; // a Thursday
const NAMES = { [ENRICO]: 'Enrico', [NADJA]: 'Nadja', [KLAUS]: 'Klaus' };

const workout = (n: number, values: Partial<Workout> = {}): Workout => ({
  id: uuid(100 + n),
  householdId: uuid(1),
  memberId: ENRICO,
  sportKey: 'strength',
  name: 'Push',
  date: TODAY,
  status: 'planned',
  durationS: null,
  note: null,
  capture: null,
  exercises: [],
  // Midday UTC: the same calendar day in every time zone the tests may run in.
  editedAt: `${values.date ?? TODAY}T12:00:00.000Z`,
  planEntryId: null,
  seriesId: null,
  occurrenceDate: null,
  ...values,
});

describe('the state of a training (0155 REQ-001)', () => {
  it('AC-001: a past training entered after its day is „eingetragen“, never „nicht gemacht“', () => {
    const entered = workout(1, { date: '2026-12-16', editedAt: '2026-12-17T12:00:00.000Z' });
    expect(workoutPhase(entered, TODAY)).toBe('entered');
    expect(isMissedPlan(entered, TODAY)).toBe(false);
    expect(workoutPhaseLabel('entered')).toBe('eingetragen');
  });

  it('AC-002: a training of today without a tick is „heute“, not „geplant“', () => {
    expect(workoutPhase(workout(1), TODAY)).toBe('today');
    expect(workoutPhaseLabel('today')).toBe('heute');
  });

  it('AC-003: a plan made before its day and left alone is „nicht gemacht“; changed later not', () => {
    const plan = workout(1, { date: '2026-12-15', editedAt: '2026-12-14T12:00:00.000Z' });
    expect(workoutPhase(plan, TODAY)).toBe('missed');
    expect(isMissedPlan(plan, TODAY)).toBe(true);
    expect(workoutPhaseLabel('missed')).toBe('nicht gemacht');
    // Changed on its own day: still a plan that was not done.
    expect(workoutPhase({ ...plan, editedAt: '2026-12-15T12:00:00.000Z' }, TODAY)).toBe('missed');
    // Renamed on Thursday: entered afterwards.
    expect(workoutPhase({ ...plan, editedAt: '2026-12-17T12:00:00.000Z' }, TODAY)).toBe('entered');
    // An unreadable time keeps it a plan.
    expect(workoutPhase({ ...plan, editedAt: 'kaputt' }, TODAY)).toBe('missed');
  });

  it('AC-004: ahead it is „geplant“; with a tick „gemacht“, whatever the day', () => {
    expect(workoutPhase(workout(1, { date: '2026-12-18' }), TODAY)).toBe('planned');
    expect(workoutPhaseLabel('planned')).toBe('geplant');
    const done = workout(2, { date: '2026-12-16', status: 'done' });
    expect(workoutPhase(done, TODAY)).toBe('done');
    expect(workoutPhaseLabel('done')).toBe('gemacht');
    expect(isMissedPlan(done, TODAY)).toBe(false);
  });

  it('AC-005: the day chip says „heute · Do 17.12.“ whatever the state; other days the date', () => {
    expect(dayChipLabel(TODAY, TODAY)).toBe('heute · Do 17.12.');
    expect(dayChipLabel('2026-12-16', TODAY)).toBe('gestern · Mi 16.12.');
    expect(dayChipLabel('2026-12-18', TODAY)).toBe('morgen · Fr 18.12.');
    expect(dayChipLabel('2026-12-14', TODAY)).toBe('Mo 14.12.');
    expect(dayChipLabel('2025-12-14', TODAY)).toBe('So 14.12.2025');
  });
});

describe('Heute (0155 REQ-002)', () => {
  it('AC-006 to AC-008: today’s trainings of the people shown, mine first, done or not', () => {
    const hers = workout(1, { memberId: NADJA });
    // The one changed last comes first.
    const mine = workout(2, { status: 'done', editedAt: '2026-12-17T13:00:00.000Z' });
    const minePlan = workout(3);
    const tomorrow = workout(4, { date: '2026-12-18' });
    const yesterday = workout(5, { date: '2026-12-16', status: 'done' });
    const all = [hers, mine, tomorrow, minePlan, yesterday];
    expect(todayWorkouts(all, [ENRICO, NADJA], ENRICO, TODAY).map((w) => w.id)).toEqual([
      mine.id,
      minePlan.id,
      hers.id,
    ]);
    expect(todayWorkouts(all, [ENRICO], ENRICO, TODAY).map((w) => w.id)).toEqual([
      mine.id,
      minePlan.id,
    ]);
  });

  it('AC-006: „Zuletzt“ is before today, newest first, without missed plans', () => {
    const done = workout(1, { date: '2026-12-16', status: 'done' });
    const entered = workout(2, { date: '2026-12-15', editedAt: '2026-12-16T12:00:00.000Z' });
    const missed = workout(3, { date: '2026-12-14', editedAt: '2026-12-13T12:00:00.000Z' });
    const today = workout(4, { status: 'done' });
    const hers = workout(5, { date: '2026-12-16', status: 'done', memberId: NADJA });
    expect(
      recentWorkouts([missed, today, entered, done, hers], [ENRICO], TODAY, 5).map((w) => w.id),
    ).toEqual([done.id, entered.id]);
    expect(recentWorkouts([done, entered], [ENRICO], TODAY, 1)).toHaveLength(1);
  });
});

describe('one row per group (0155 REQ-004)', () => {
  const mine = workout(1, { status: 'done' });
  const hers = workout(2, { memberId: NADJA, groupId: mine.id });
  const alone = workout(3, { memberId: NADJA, name: 'Laufen' });

  it('AC-010: two trainings of a group are one row, mine leading', () => {
    const rows = togetherRows([hers, alone, mine], [hers, alone, mine], ENRICO, [ENRICO, NADJA]);
    expect(rows.map((row) => row.lead.id)).toEqual([mine.id, alone.id]);
    expect(rows[0]?.members.map((w) => w.id)).toEqual([mine.id, hers.id]);
    expect(rows[0]?.hidden).toEqual([]);
    expect(togetherPeopleLabel(rows[0]!, NAMES)).toBe('Enrico + Nadja');
    expect(togetherPeopleLabel(rows[1]!, NAMES)).toBe('Nadja');
  });

  it('AC-011: with a person filtered out the row says „mit …“', () => {
    const rows = togetherRows([hers], [hers, alone, mine], NADJA, [NADJA]);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.lead.id).toBe(hers.id);
    expect(rows[0]?.hidden).toEqual([ENRICO]);
    expect(togetherPeopleLabel(rows[0]!, NAMES)).toBe('Nadja · mit Enrico');
  });

  it('AC-010: without me the first shown leads; a former member is no partner', () => {
    const third = workout(4, { memberId: KLAUS, groupId: mine.id });
    const rows = togetherRows([hers, third], [mine, hers, third], NADJA, [NADJA, KLAUS]);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.lead.id).toBe(hers.id);
    expect(togetherPeopleLabel(rows[0]!, NAMES)).toBe('Nadja + Klaus · mit Enrico');
    const former = workout(5, { memberId: null, groupId: mine.id });
    expect(togetherRows([mine, former], [mine, former], ENRICO, [ENRICO])).toHaveLength(2);
  });
});
