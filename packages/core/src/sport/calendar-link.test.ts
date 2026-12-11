import { describe, expect, it } from 'vitest';

import type { Activity, ActivitySeries, ActivitySeriesException, MealPlanEntry } from '../types';
import { WorkoutSchema, type Workout } from '../workouts';
import {
  activityChoices,
  entryLinkFields,
  entryShownFor,
  entryTrainingAction,
  filterWorkoutsByPerson,
  isSportActivity,
  isSportEntry,
  linkCandidates,
  linkedEntry,
  slotForStartTime,
  trainingAtEntryLabel,
  startTimeOfDay,
  startSportKeys,
  weekSummary,
  weekSummaryText,
  workoutsAtActivity,
  workoutsAtEntry,
} from './calendar-link';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const HOUSEHOLD = uuid(1);
const ENRICO = uuid(2);
const NADJA = uuid(3);
const MCFIT = uuid(10);
const KINO = uuid(11);
const JOHNREED = uuid(12);
const SERIES = uuid(20);
const SERIES_NEW = uuid(21);
const ENTRY = uuid(30);
const SLOT_EVENING = uuid(40);

const activity = (id: string, name: string, sportKeys?: string[]): Activity =>
  ({
    id,
    name,
    createdAt: '2026-12-01T00:00:00.000Z',
    remembered: true,
    ...(sportKeys ? { sportKeys } : {}),
  }) as Activity;

const activitiesById: Record<string, Activity> = {
  [MCFIT]: activity(MCFIT, 'McFit', ['strength']),
  [KINO]: activity(KINO, 'Kino'),
  [JOHNREED]: activity(JOHNREED, 'John Reed', ['strength', 'cardio']),
};

const entry = (values: Partial<MealPlanEntry> = {}): MealPlanEntry => ({
  id: ENTRY,
  date: '2026-12-08',
  slotId: SLOT_EVENING,
  kind: 'activity',
  activityId: MCFIT,
  eaterIds: [],
  guests: 0,
  portions: 0,
  variants: [],
  sort: 0,
  ...values,
});

const series = (values: Partial<ActivitySeries> = {}): ActivitySeries => ({
  id: SERIES,
  activityId: MCFIT,
  rule: { type: 'weekly', every: 1, weekdays: [2] },
  startsOn: '2026-12-01',
  slotId: SLOT_EVENING,
  eaterIds: [],
  guests: 0,
  ...values,
});

const occurrence = (seriesId = SERIES, on = '2026-12-08'): MealPlanEntry =>
  entry({ id: `${seriesId}:${on}`, date: on, series: { seriesId, on } });

const workout = (n: number, values: Partial<Workout> = {}): Workout => ({
  id: uuid(100 + n),
  householdId: HOUSEHOLD,
  memberId: ENRICO,
  sportKey: 'strength',
  name: null,
  date: '2026-12-08',
  status: 'done',
  startedAt: '2026-12-08T17:00:00.000Z',
  durationS: 3600,
  note: null,
  capture: null,
  exercises: [],
  editedAt: '2026-12-08T19:00:00.000Z',
  planEntryId: null,
  seriesId: null,
  occurrenceDate: null,
  ...values,
});

const atSeries = (n: number, values: Partial<Workout> = {}) =>
  workout(n, { seriesId: SERIES, occurrenceDate: '2026-12-08', ...values });

describe('the link of a training (spec 0136)', () => {
  it('AC-001: a Termin of a series links by series and its own day, a single entry by its id', () => {
    expect(entryLinkFields(occurrence())).toEqual({
      planEntryId: null,
      seriesId: SERIES,
      occurrenceDate: '2026-12-08',
    });
    expect(entryLinkFields(entry())).toEqual({
      planEntryId: ENTRY,
      seriesId: null,
      occurrenceDate: null,
    });
  });

  it('AC-001: every training at the Termin, of every person, newest first', () => {
    const enrico = atSeries(1);
    const nadja = atSeries(2, { memberId: NADJA, editedAt: '2026-12-08T19:30:00.000Z' });
    const other = atSeries(3, { occurrenceDate: '2026-12-15', date: '2026-12-15' });
    const found = workoutsAtEntry(occurrence(), [enrico, nadja, other], {
      series: [series()],
      exceptions: [],
    });
    expect(found.map((item) => item.id)).toEqual([nadja.id, enrico.id]);
  });

  it('AC-001: a single entry finds its trainings by id', () => {
    const linked = workout(1, { planEntryId: ENTRY });
    const elsewhere = workout(2, { planEntryId: uuid(31) });
    expect(
      workoutsAtEntry(entry(), [linked, elsewhere], { series: [], exceptions: [] }).map(
        (item) => item.id,
      ),
    ).toEqual([linked.id]);
  });

  it('AC-003: a Termin that became a single entry (rated) keeps its trainings', () => {
    const cancelled: ActivitySeriesException = { id: uuid(50), seriesId: SERIES, on: '2026-12-08' };
    const adopted = entry({ id: uuid(32) });
    const found = workoutsAtEntry(adopted, [atSeries(1)], {
      series: [series()],
      exceptions: [cancelled],
    });
    expect(found).toHaveLength(1);
  });

  it('AC-003: after „Serie bearbeiten“ from today the new series’ Termin shows them', () => {
    const ended = series({ endsOn: '2026-12-07' });
    const next = series({ id: SERIES_NEW, startsOn: '2026-12-08' });
    const found = workoutsAtEntry(occurrence(SERIES_NEW), [atSeries(1)], {
      series: [ended, next],
      exceptions: [],
    });
    expect(found).toHaveLength(1);
  });

  it('AC-003: an existing Termin keeps its trainings for itself, another activity gets none', () => {
    const context = { series: [series()], exceptions: [] };
    // The Termin still exists: a single entry of the same day does not take its trainings.
    expect(workoutsAtEntry(entry({ id: uuid(33) }), [atSeries(1)], context)).toHaveLength(0);
    const cancelled: ActivitySeriesException = { id: uuid(50), seriesId: SERIES, on: '2026-12-08' };
    const kino = entry({ id: uuid(34), activityId: KINO });
    expect(
      workoutsAtEntry(kino, [atSeries(1)], { series: [series()], exceptions: [cancelled] }),
    ).toHaveLength(0);
  });

  it('AC-026: a training finds its entry, its (moved) Termin, or the entry its Termin became', () => {
    const single = entry();
    const context = { entries: [single], series: [series()], exceptions: [] };
    expect(linkedEntry(workout(1, { planEntryId: ENTRY }), context)?.id).toBe(ENTRY);
    expect(linkedEntry(atSeries(2), context)?.series).toEqual({
      seriesId: SERIES,
      on: '2026-12-08',
    });
    const moved: ActivitySeriesException = {
      id: uuid(51),
      seriesId: SERIES,
      on: '2026-12-08',
      movedTo: '2026-12-09',
    };
    expect(linkedEntry(atSeries(3), { ...context, exceptions: [moved] })?.date).toBe('2026-12-09');
    const cancelled: ActivitySeriesException = { id: uuid(50), seriesId: SERIES, on: '2026-12-08' };
    const adopted = entry({ id: uuid(32) });
    expect(
      linkedEntry(atSeries(4), { entries: [adopted], series: [series()], exceptions: [cancelled] })
        ?.id,
    ).toBe(adopted.id);
    expect(linkedEntry(workout(5), context)).toBeUndefined();
    expect(linkedEntry(workout(6, { planEntryId: uuid(39) }), context)).toBeUndefined();
  });

  it('AC-008: the schema refuses entry and series together, a series without its day', () => {
    const base = workout(1);
    expect(WorkoutSchema.safeParse(base).success).toBe(true);
    expect(
      WorkoutSchema.safeParse({
        ...base,
        planEntryId: ENTRY,
        seriesId: SERIES,
        occurrenceDate: '2026-12-08',
      }).success,
    ).toBe(false);
    expect(WorkoutSchema.safeParse({ ...base, seriesId: SERIES }).success).toBe(false);
    expect(WorkoutSchema.safeParse({ ...base, occurrenceDate: '2026-12-08' }).success).toBe(false);
    expect(
      WorkoutSchema.safeParse({ ...base, seriesId: SERIES, occurrenceDate: '2026-13-08' }).success,
    ).toBe(false);
    // A document of spec 0132 (no link fields) reads without a link.
    const { planEntryId: _a, seriesId: _b, occurrenceDate: _c, ...old } = base;
    expect(WorkoutSchema.parse(old)).toMatchObject({
      planEntryId: null,
      seriesId: null,
      occurrenceDate: null,
    });
  });
});

describe('the trainings in the entry window (spec 0136, REQ-005)', () => {
  it('AC-016: „Enrico · Oberkörper · fertig“ and „Nadja · Beine · läuft“', () => {
    const names = { [ENRICO]: 'Enrico', [NADJA]: 'Nadja' };
    expect(trainingAtEntryLabel(atSeries(1, { name: 'Oberkörper' }), names)).toBe(
      'Enrico · Oberkörper · fertig',
    );
    expect(
      trainingAtEntryLabel(
        atSeries(2, { memberId: NADJA, name: 'Beine', status: 'running', durationS: null }),
        names,
      ),
    ).toBe('Nadja · Beine · läuft');
    // Without a name the Sportart stands there.
    expect(trainingAtEntryLabel(atSeries(3), names)).toBe('Enrico · Krafttraining · fertig');
  });
});

describe('trainings at an activity (spec 0136, REQ-009)', () => {
  it('AC-030: trainings at entries and Termine of the activity, newest first', () => {
    const atEntry = workout(1, { planEntryId: ENTRY, date: '2026-12-01' });
    const atTermin = atSeries(2);
    const kino = workout(3, { planEntryId: uuid(35) });
    const loose = workout(4);
    const found = workoutsAtActivity(MCFIT, [atEntry, atTermin, kino, loose], {
      entries: [entry({ date: '2026-12-01' }), entry({ id: uuid(35), activityId: KINO })],
      series: [series()],
    });
    expect(found.map((item) => item.id)).toEqual([atTermin.id, atEntry.id]);
  });
});

describe('sport in the calendar (spec 0136, REQ-004)', () => {
  it('AC-011: an activity with a Sportart is sport; recipes, free text and Kino are not', () => {
    expect(isSportActivity(activitiesById[MCFIT])).toBe(true);
    expect(isSportActivity(activitiesById[KINO])).toBe(false);
    expect(isSportActivity(undefined)).toBe(false);
    expect(isSportEntry(entry(), activitiesById)).toBe(true);
    expect(isSportEntry(entry({ activityId: KINO }), activitiesById)).toBe(false);
    expect(isSportEntry(entry({ kind: 'text', activityId: undefined }), activitiesById)).toBe(
      false,
    );
  });

  it('AC-021, AC-023, AC-024: start today, enter on a past day, nothing on a future day', () => {
    expect(entryTrainingAction('2026-12-08', '2026-12-08')).toBe('start');
    expect(entryTrainingAction('2026-12-07', '2026-12-08')).toBe('log');
    expect(entryTrainingAction('2026-12-10', '2026-12-08')).toBe('none');
    expect(entryTrainingAction(null, '2026-12-08')).toBe('none');
  });

  it('AC-025: the activity’s Sportarten first, then the recent ones, each once', () => {
    expect(startSportKeys(['strength', 'cardio'], ['running', 'strength', 'yoga'])).toEqual([
      'strength',
      'cardio',
      'running',
      'yoga',
    ]);
  });
});

describe('„Alle · Nur ich“ (spec 0136, REQ-010)', () => {
  const mine = workout(1);
  const hers = workout(2, { memberId: NADJA });

  it('AC-032: „Nur ich“ keeps only my trainings, „Alle“ all', () => {
    expect(filterWorkoutsByPerson([mine, hers], 'me', ENRICO)).toEqual([mine]);
    expect(filterWorkoutsByPerson([mine, hers], 'all', ENRICO)).toEqual([mine, hers]);
  });

  it('AC-034: „Nur ich“ shows an entry where I am there, everyone is, or my training hangs', () => {
    const onlyNadja = entry({ eaterIds: [NADJA] });
    expect(entryShownFor(onlyNadja, 'me', ENRICO, [])).toBe(false);
    expect(entryShownFor(onlyNadja, 'me', ENRICO, [mine])).toBe(true);
    expect(entryShownFor(onlyNadja, 'me', ENRICO, [hers])).toBe(false);
    expect(entryShownFor(entry({ eaterIds: [] }), 'me', ENRICO, [])).toBe(true);
    expect(entryShownFor(entry({ eaterIds: [ENRICO, NADJA] }), 'me', ENRICO, [])).toBe(true);
    expect(entryShownFor(onlyNadja, 'all', ENRICO, [])).toBe(true);
  });
});

describe('day and week (spec 0136, REQ-011)', () => {
  it('AC-036: a training over midnight counts on the day it started', () => {
    const late = workout(1, {
      date: '2026-12-06',
      startedAt: '2026-12-06T22:30:00.000Z',
      durationS: 4200,
    });
    expect(weekSummary([late], '2026-12-07')).toEqual({ count: 0, durationS: 0 });
    expect(weekSummary([late], '2026-12-06')).toEqual({ count: 1, durationS: 4200 });
  });

  it('AC-037: Monday to Sunday of today, running ones counted without minutes', () => {
    const week = [
      workout(1, { date: '2026-12-07', durationS: 3600 }),
      workout(2, { date: '2026-12-09', durationS: 2400 }),
      workout(3, { date: '2026-12-13', durationS: 3600 }),
      workout(4, { date: '2026-12-14', durationS: 3600 }),
      workout(5, { date: '2026-12-06', durationS: 3600 }),
    ];
    const summary = weekSummary(week, '2026-12-10');
    expect(summary).toEqual({ count: 3, durationS: 9600 });
    expect(weekSummaryText(summary)).toBe('Diese Woche: 3 Trainings · 2:40 h');
    const running = workout(6, { date: '2026-12-10', status: 'running', durationS: null });
    expect(weekSummary([running], '2026-12-10')).toEqual({ count: 1, durationS: 0 });
    expect(weekSummaryText({ count: 1, durationS: 2700 })).toBe('Diese Woche: 1 Training · 45 min');
  });

  it('AC-038: no training this week', () => {
    expect(weekSummaryText({ count: 0, durationS: 0 })).toBe('Diese Woche: noch kein Training');
  });
});

describe('„Im Kalender eintragen?“ (spec 0136, REQ-008)', () => {
  it('AC-026: the sport entries of the training’s day are the candidates', () => {
    const lasagne = entry({ id: uuid(36), kind: 'recipe', activityId: undefined });
    const kino = entry({ id: uuid(37), activityId: KINO });
    const mcfit = entry();
    const candidates = linkCandidates(workout(1), [lasagne, kino, mcfit], activitiesById);
    expect(candidates.map((item) => item.id)).toEqual([ENTRY]);
  });

  it('AC-027: the activities with this Sportart first, then other sport, never Kino', () => {
    const choices = activityChoices(Object.values(activitiesById), 'cardio');
    expect(choices.map((item) => item.name)).toEqual(['John Reed', 'McFit']);
  });

  it('AC-027: the Tageszeit from the start time, else the last one', () => {
    const slots = [
      { id: 'a', name: 'Vormittag', sort: 0 },
      { id: 'b', name: 'Mittag', sort: 1 },
      { id: 'c', name: 'Abend', sort: 2 },
    ];
    expect(slotForStartTime(slots, '09:30')?.id).toBe('a');
    expect(slotForStartTime(slots, '12:15')?.id).toBe('b');
    expect(slotForStartTime(slots, '18:00')?.id).toBe('c');
    expect(slotForStartTime(slots, '15:00')?.id).toBe('c');
    expect(slotForStartTime([], '15:00')).toBeUndefined();
  });

  it('AC-027: the Uhrzeit of the new entry is the start in the household’s zone, five minutes down', () => {
    expect(startTimeOfDay('2026-12-08T17:03:00.000Z', 'Europe/Berlin')).toBe('18:00');
    expect(startTimeOfDay('2026-12-08T17:59:59.000Z', 'Europe/Berlin')).toBe('18:55');
    expect(startTimeOfDay('2026-07-08T05:12:00.000Z', 'Europe/Berlin')).toBe('07:10');
    expect(startTimeOfDay(null, 'Europe/Berlin')).toBeUndefined();
  });
});
