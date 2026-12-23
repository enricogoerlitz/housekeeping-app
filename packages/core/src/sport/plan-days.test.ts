// Spec 0235: the days tapped in the month and what each of them gets.
import { describe, expect, it } from 'vitest';

import type { Activity, MealPlanEntry } from '../types';
import type { Workout } from '../workouts';
import { NEW_ENTRY } from './calendar-link';
import {
  dayIsPlanned,
  daysKeptText,
  daysMissingText,
  daysPlannedText,
  dayTermin,
  leaveOutDays,
  NO_DAYS,
  pickedDays,
  planDaysSummary,
  planThere,
  togglePickedDay,
  usualStartTime,
  withPlanWeeks,
  type DayPick,
} from './plan-days';
import { newWorkout } from './training';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ENRICO = uuid(2);
const NADJA = uuid(3);
const GYM = uuid(30);

const tap = (pick: DayPick, ...days: string[]) => days.reduce(togglePickedDay, pick);
const MO_FR = tap(NO_DAYS, '2027-01-04', '2027-01-08');

const entry = (n: number, date: string, values: Partial<MealPlanEntry> = {}): MealPlanEntry => ({
  id: uuid(n),
  date,
  slotId: uuid(40),
  kind: 'activity',
  activityId: GYM,
  eaterIds: [],
  guests: 0,
  portions: 0,
  variants: [],
  sort: 0,
  ...values,
});
const gym: Activity = { id: GYM, name: 'Gym', sportKeys: ['strength'] } as Activity;
const ask = {
  seriesId: null,
  sportKey: 'strength',
  activitiesById: { [GYM]: gym },
  online: true,
};
const plan = (n: number, memberId: string, values: Partial<Workout> = {}): Workout => ({
  ...newWorkout({
    id: uuid(n),
    householdId: uuid(1),
    memberId,
    sportKey: 'strength',
    name: 'Push A',
    date: '2027-01-04',
    now: '2026-12-23T10:00:00.000Z',
  }),
  ...values,
});

describe('the chosen days (REQ-001, REQ-002)', () => {
  it('AC-002: a tap chooses a day of any month, a second one takes it away', () => {
    const three = tap(MO_FR, '2027-02-01');
    expect(pickedDays(three)).toEqual(['2027-01-04', '2027-01-08', '2027-02-01']);
    expect(pickedDays(tap(three, '2027-01-08'))).toEqual(['2027-01-04', '2027-02-01']);
  });

  it('AC-006: Monday and Friday for four weeks are eight days', () => {
    expect(pickedDays(withPlanWeeks(MO_FR, 4))).toEqual([
      '2027-01-04',
      '2027-01-08',
      '2027-01-11',
      '2027-01-15',
      '2027-01-18',
      '2027-01-22',
      '2027-01-25',
      '2027-01-29',
    ]);
  });

  it('AC-007: a later day goes or comes alone, one of the first week changes the pattern', () => {
    const four = withPlanWeeks(MO_FR, 4);
    expect(pickedDays(tap(four, '2027-01-18'))).toHaveLength(7);
    const wednesday = tap(four, '2027-01-06');
    expect(pickedDays(wednesday)).toHaveLength(12);
    expect(pickedDays(tap(wednesday, '2027-01-06'))).toEqual(pickedDays(four));
    expect(pickedDays(tap(four, '2027-01-23'))).toHaveLength(9);
  });

  it('AC-007: a day left out comes back with a tap', () => {
    const four = withPlanWeeks(MO_FR, 4);
    expect(pickedDays(tap(four, '2027-01-18', '2027-01-18'))).toEqual(pickedDays(four));
  });

  it('AC-007: a day that repeats another tapped day goes alone', () => {
    const both = withPlanWeeks(tap(NO_DAYS, '2027-01-04', '2027-01-11'), 2);
    expect(pickedDays(tap(both, '2027-01-11'))).toEqual(['2027-01-04']);
  });

  it('AC-008: only these days and back keeps what was changed by hand', () => {
    const changed = tap(withPlanWeeks(MO_FR, 4), '2027-01-18', '2027-01-23');
    expect(pickedDays(withPlanWeeks(withPlanWeeks(changed, 1), 4))).toEqual(pickedDays(changed));
  });

  it('AC-004: nothing after the last day that can be planned', () => {
    expect(pickedDays(withPlanWeeks(MO_FR, 8), '2027-01-11')).toEqual([
      '2027-01-04',
      '2027-01-08',
      '2027-01-11',
    ]);
  });

  it('AC-022: leaving out a day of the first week keeps the rest of the pattern', () => {
    const four = withPlanWeeks(MO_FR, 4);
    expect(pickedDays(leaveOutDays(four, ['2027-01-04', '2027-01-15']))).toHaveLength(6);
    expect(pickedDays(leaveOutDays(MO_FR, ['2027-01-04']))).toEqual(['2027-01-08']);
    expect(pickedDays(leaveOutDays(MO_FR, ['2027-01-05']))).toHaveLength(2);
  });
});

describe('what a day gets (REQ-003)', () => {
  it('AC-009: the fitting Termin is used, without one there is a new one', () => {
    const there = entry(100, '2027-01-04', { startsAt: '18:00' });
    expect(dayTermin({ ...ask, candidates: [there] })).toEqual({ kind: 'use', entry: there });
    expect(dayTermin({ ...ask, candidates: [] })).toEqual({ kind: 'new' });
  });

  it('AC-011: two fitting Termine wait for a choice, which counts while it is there', () => {
    const candidates = [entry(100, '2027-01-04'), entry(101, '2027-01-04')];
    expect(dayTermin({ ...ask, candidates })).toEqual({ kind: 'choose' });
    expect(dayTermin({ ...ask, candidates, picked: uuid(101) })).toMatchObject({ kind: 'use' });
    expect(dayTermin({ ...ask, candidates, picked: NEW_ENTRY })).toEqual({ kind: 'new' });
  });

  it('AC-014: a chosen Termin that is gone gives a new one', () => {
    expect(dayTermin({ ...ask, candidates: [], picked: uuid(100) })).toEqual({ kind: 'new' });
  });

  it('AC-026: without network an existing Termin works, a new one does not', () => {
    const there = entry(100, '2027-01-04');
    const offline = { ...ask, online: false };
    expect(dayTermin({ ...offline, candidates: [there] })).toMatchObject({ kind: 'use' });
    expect(dayTermin({ ...offline, candidates: [] })).toEqual({ kind: 'offline' });
    expect(dayTermin({ ...offline, candidates: [there], picked: NEW_ENTRY })).toEqual({
      kind: 'offline',
    });
  });

  it('AC-010: the usual time is that of the same weekday, else of the newest', () => {
    const entries = [
      entry(1, '2026-12-14', { startsAt: '19:00' }),
      entry(2, '2026-12-21', { startsAt: '18:00' }),
      entry(3, '2026-12-18', { startsAt: '17:00' }),
      entry(4, '2026-12-22'),
      entry(5, '2026-12-23', { startsAt: '09:00', activityId: uuid(31) }),
    ];
    expect(usualStartTime(entries, GYM, '2027-01-04')).toBe('18:00');
    expect(usualStartTime(entries, GYM, '2027-01-08')).toBe('17:00');
    expect(usualStartTime(entries, GYM, '2027-01-06')).toBe('18:00');
    expect(usualStartTime(entries, uuid(99), '2027-01-06')).toBeUndefined();
    expect(usualStartTime(entries, undefined, '2027-01-06')).toBeUndefined();
  });

  it('AC-012: the same Sportart and name on the day is there already, per person', () => {
    const like = { date: '2027-01-04', sportKey: 'strength', name: 'push a ' };
    const workouts = [plan(200, ENRICO)];
    expect(planThere(workouts, { ...like, memberIds: [ENRICO, NADJA] })).toEqual([ENRICO]);
    expect(dayIsPlanned(workouts, { ...like, memberIds: [ENRICO] })).toBe(true);
    expect(dayIsPlanned(workouts, { ...like, memberIds: [ENRICO, NADJA] })).toBe(false);
    expect(dayIsPlanned(workouts, { ...like, name: 'Push B', memberIds: [ENRICO] })).toBe(false);
    const joined = plan(201, NADJA, { name: 'Beine', groupId: uuid(200) });
    expect(planThere([...workouts, joined], { ...like, memberIds: [ENRICO, NADJA] })).toEqual([
      ENRICO,
      NADJA,
    ]);
    expect(dayIsPlanned(workouts, { ...like, date: '2027-01-05', memberIds: [ENRICO] })).toBe(
      false,
    );
  });

  it('AC-012 (spec 0230): a shared training at the used Termin is no reason for a second pair', () => {
    const link = { planEntryId: uuid(100), seriesId: null, occurrenceDate: null };
    const workouts = [
      plan(200, ENRICO, { name: 'Beine', ...link }),
      plan(201, NADJA, { name: 'Beine', groupId: uuid(200), ...link }),
    ];
    const both = {
      date: '2027-01-04',
      sportKey: 'strength',
      name: 'Push A',
      memberIds: [ENRICO, NADJA],
    };
    expect(dayIsPlanned(workouts, { ...both, link })).toBe(true);
    expect(dayIsPlanned(workouts, both)).toBe(false);
    expect(dayIsPlanned(workouts, { ...both, memberIds: [ENRICO], link })).toBe(false);
  });
});

describe('the words', () => {
  it('REQ-003: the line under the month', () => {
    expect(planDaysSummary({ days: 0, fresh: 0, planned: 0 })).toBe(
      'Tipp die Tage an, an denen du trainieren willst.',
    );
    expect(planDaysSummary({ days: 1, fresh: 1, planned: 0 })).toBe('1 Tag · 1 neuer Termin');
    expect(planDaysSummary({ days: 8, fresh: 5, planned: 2, last: 'Fr 29.1.' })).toBe(
      '8 Tage bis Fr 29.1. · 5 neue Termine · 2 stehen schon im Plan',
    );
  });

  it('AC-015, AC-016, AC-018, AC-022: what was planned, what is missing, what stays', () => {
    expect(daysPlannedText('Push A', 8, [])).toBe('Push A: 8 Tage geplant');
    expect(daysPlannedText('Push A', 1, ['Nadja'])).toBe('Push A: 1 Tag geplant, auch für Nadja');
    expect(daysMissingText(6, ['2027-01-18', '2027-01-22'], '2027-01-02')).toBe(
      '6 Tage geplant. Es fehlen: Mo 18.1., Fr 22.1.',
    );
    expect(daysMissingText(0, ['2027-01-18'], '2027-01-02')).toBe(
      'Nichts geplant. Es fehlt: Mo 18.1.',
    );
    expect(daysKeptText(1)).toContain('1 Training bleibt');
    expect(daysKeptText(2)).toContain('2 Trainings bleiben');
  });
});
