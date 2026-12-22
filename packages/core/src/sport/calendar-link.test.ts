import { describe, expect, it } from 'vitest';

import type { Activity, ActivitySeries, ActivitySeriesException, MealPlanEntry } from '../types';
import { SPORT_TYPES } from '../sport-types';
import { WorkoutSchema, type Workout } from '../workouts';
import {
  activityChoices,
  sportKeysForTraining,
  calendarTrainingLine,
  entryChoiceDefault,
  entryChoiceProblem,
  moveWorkoutTo,
  NEW_ENTRY,
  OFFLINE_NEW_ENTRY,
  trainingIndex,
  entryLinkFields,
  entryTrainingAction,
  filterWorkoutsByPerson,
  isSportActivity,
  isSportEntry,
  linkCandidates,
  linkedEntry,
  slotForStartTime,
  trainingAtEntryLabel,
  startTimeOfDay,
  orderSportKeys,
  startSportKeys,
  workoutsAtActivity,
  workoutsAtEntry,
} from './calendar-link';
import { copyWorkoutFor } from './together';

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
  // The day before the Termin of 8.12.: a plan is still ahead.
  const BEFORE = '2026-12-07';

  it('AC-016: „Enrico · Oberkörper · fertig“ and „Nadja · Beine · geplant“', () => {
    const names = { [ENRICO]: 'Enrico', [NADJA]: 'Nadja' };
    expect(trainingAtEntryLabel(atSeries(1, { name: 'Oberkörper' }), names, [], BEFORE)).toBe(
      'Enrico · Oberkörper · fertig',
    );
    expect(
      trainingAtEntryLabel(
        atSeries(2, { memberId: NADJA, name: 'Beine', status: 'planned', durationS: null }),
        names,
        [],
        BEFORE,
      ),
    ).toBe('Nadja · Beine · geplant');
    // Without a name the Sportart stands there.
    expect(trainingAtEntryLabel(atSeries(3), names, [], BEFORE)).toBe(
      'Enrico · Krafttraining · fertig',
    );
    // Spec 0140, REQ-010.
    expect(
      trainingAtEntryLabel(
        atSeries(4, { name: 'Oberkörper', status: 'planned', durationS: null }),
        names,
        [],
        BEFORE,
      ),
    ).toBe('Enrico · Oberkörper · geplant');
  });

  it('0155 AC-002: on its day a training without a tick says „heute“, not „geplant“', () => {
    const names = { [ENRICO]: 'Enrico' };
    const today = atSeries(6, { name: 'Push', status: 'planned', durationS: null });
    expect(trainingAtEntryLabel(today, names, [], '2026-12-08')).toBe('Enrico · Push · heute');
  });

  it('AC-033 (spec 0143): a training gone through together says „gemeinsam“', () => {
    const names = { [ENRICO]: 'Enrico', [NADJA]: 'Nadja' };
    expect(
      trainingAtEntryLabel(
        atSeries(5, { name: 'Oberkörper', status: 'planned', durationS: null }),
        names,
        [],
        BEFORE,
        true,
      ),
    ).toBe('Enrico · Oberkörper · geplant · gemeinsam');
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

  it('AC-021, AC-023, AC-024: start today, enter on a past day, plan a future day (spec 0140)', () => {
    expect(entryTrainingAction('2026-12-08', '2026-12-08')).toBe('start');
    expect(entryTrainingAction('2026-12-07', '2026-12-08')).toBe('log');
    // Spec 0140, Entscheidung 11: a Termin ahead offers „Training planen“.
    expect(entryTrainingAction('2026-12-10', '2026-12-08')).toBe('plan');
    expect(entryTrainingAction(null, '2026-12-08')).toBe('none');
  });

  it('AC-025 / AC-160-011: the activity’s Sportarten first, then the fixed order, each once', () => {
    expect(startSportKeys(['cardio'], ['yoga', 'running', 'cardio', 'strength'])).toEqual([
      'cardio',
      'strength',
      'running',
      'yoga',
    ]);
  });

  it('AC-160-011: Krafttraining, Laufen, Functional, Bouldern, then the rest of the catalogue', () => {
    const all = SPORT_TYPES.map((sport) => sport.key).reverse();
    const ordered = orderSportKeys(all);
    expect(ordered.slice(0, 4)).toEqual(['strength', 'running', 'functional', 'bouldering']);
    expect(ordered.slice(4)).toEqual(
      SPORT_TYPES.map((sport) => sport.key).filter(
        (key) => !ordered.slice(0, 4).includes(key as never),
      ),
    );
    expect(orderSportKeys(['yoga', 'bouldering', 'strength'])).toEqual([
      'strength',
      'bouldering',
      'yoga',
    ]);
  });
});

describe('„Alle · Nur ich · Nadja“ (spec 0136, REQ-010, with the filter of spec 0137)', () => {
  const mine = workout(1);
  const hers = workout(2, { memberId: NADJA });

  it('AC-032: one person keeps only her trainings, „Alle“ all', () => {
    expect(filterWorkoutsByPerson([mine, hers], ENRICO)).toEqual([mine]);
    expect(filterWorkoutsByPerson([mine, hers], NADJA)).toEqual([hers]);
    expect(filterWorkoutsByPerson([mine, hers], 'all')).toEqual([mine, hers]);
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

  it('AC-027 / AC-160-001: this Sportart first, then other sport, then every other activity', () => {
    const choices = activityChoices(Object.values(activitiesById), 'cardio');
    expect(choices.map((item) => item.name)).toEqual(['John Reed', 'McFit', 'Kino']);
  });

  it('AC-160-002: the name filter keeps the order and ignores case', () => {
    const choices = activityChoices(Object.values(activitiesById), 'cardio', 'KIN');
    expect(choices.map((item) => item.name)).toEqual(['Kino']);
    expect(activityChoices(Object.values(activitiesById), 'cardio', 'xyz')).toEqual([]);
  });

  it('AC-160-003: a non-sport activity takes the Sportart, a sport one stays as it is', () => {
    expect(sportKeysForTraining(activitiesById[KINO], 'cardio')).toEqual(['cardio']);
    expect(sportKeysForTraining(activitiesById[MCFIT], 'cardio')).toBeUndefined();
    expect(sportKeysForTraining(activitiesById[KINO], '')).toBeUndefined();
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

describe('one calendar (spec 0158)', () => {
  const context = { series: [series()], exceptions: [] as ActivitySeriesException[] };

  it('AC-006, AC-010: the index finds the trainings of each entry like workoutsAtEntry', () => {
    const trainings = [
      workout(1, { planEntryId: ENTRY }),
      workout(2, { memberId: NADJA, planEntryId: ENTRY, editedAt: '2026-12-08T20:00:00.000Z' }),
      atSeries(3),
      // A Termin that is gone: the same activity on its day takes it (0136, Entscheidung 9).
      workout(4, { seriesId: SERIES, occurrenceDate: '2026-12-09' }),
      workout(5),
    ];
    const at = trainingIndex(trainings, context);
    const single = entry();
    const termin = occurrence();
    const sameDay = entry({ id: uuid(31), date: '2026-12-09' });
    expect(at(single)).toEqual(workoutsAtEntry(single, trainings, context));
    expect(
      at(single)
        .map((w) => w.id)
        .sort(),
    ).toEqual([uuid(101), uuid(102)]);
    expect(at(termin).map((w) => w.id)).toEqual([uuid(103)]);
    expect(at(sameDay).map((w) => w.id)).toEqual([uuid(104)]);
    expect(at(sameDay)).toEqual(workoutsAtEntry(sameDay, trainings, context));
  });

  it('AC-009: an entry without trainings gets an empty list', () => {
    expect(trainingIndex([workout(1)], context)(entry())).toEqual([]);
  });

  it('AC-006, AC-007: one line per group: „Enrico · Push“, „Enrico + Nadja · Push“', () => {
    const names = { [ENRICO]: 'Enrico', [NADJA]: 'Nadja' };
    const push = workout(1, { name: 'Push' });
    const legs = workout(2, { memberId: NADJA, name: 'Beine' });
    expect(calendarTrainingLine({ lead: push, members: [push], hidden: [] }, names)).toBe(
      'Enrico · Push',
    );
    expect(calendarTrainingLine({ lead: legs, members: [legs], hidden: [] }, names)).toBe(
      'Nadja · Beine',
    );
    const hers = workout(3, { memberId: NADJA, name: 'Push' });
    expect(calendarTrainingLine({ lead: push, members: [push, hers], hidden: [] }, names)).toBe(
      'Enrico + Nadja · Push',
    );
  });

  describe('the Termin of a new training (REQ-005, REQ-007)', () => {
    const lauftreff = activity(uuid(13), 'Lauftreff', ['running']);
    const byId = { ...activitiesById, [lauftreff.id]: lauftreff };
    const mcfit = entry();
    const run = entry({ id: uuid(32), activityId: lauftreff.id });
    const base = { seriesId: null, activitiesById: byId, online: true };

    it('AC-014: the only Termin of the day is chosen', () => {
      expect(entryChoiceDefault({ ...base, candidates: [mcfit] })).toBe(ENTRY);
    });

    // Spec 0200, REQ-012: none of several fitting the Sportart: online „Neuer Termin“.
    it('AC-015: the only one with the Sportart, else none of several', () => {
      expect(entryChoiceDefault({ ...base, candidates: [mcfit, run], sportKey: 'strength' })).toBe(
        ENTRY,
      );
      expect(entryChoiceDefault({ ...base, candidates: [mcfit, run], sportKey: 'swimming' })).toBe(
        NEW_ENTRY,
      );
      expect(entryChoiceDefault({ ...base, candidates: [mcfit, run] })).toBeUndefined();
      expect(entryChoiceProblem(undefined, 2, true)).toBe('Wähl einen Termin');
    });

    it('the asked Termin and that of the series come first', () => {
      expect(
        entryChoiceDefault({
          ...base,
          candidates: [mcfit, run],
          preset: entryLinkFields(run),
          sportKey: 'strength',
        }),
      ).toBe(run.id);
      const termin = occurrence();
      expect(entryChoiceDefault({ ...base, seriesId: SERIES, candidates: [mcfit, termin] })).toBe(
        termin.id,
      );
    });

    it('AC-016: without Termine „Neuer Termin“', () => {
      expect(entryChoiceDefault({ ...base, candidates: [] })).toBe(NEW_ENTRY);
      expect(entryChoiceProblem(NEW_ENTRY, 0, true)).toBeUndefined();
      expect(entryChoiceProblem(ENTRY, 1, true)).toBeUndefined();
    });

    it('AC-021, AC-022: offline only an existing Termin', () => {
      expect(entryChoiceDefault({ ...base, online: false, candidates: [mcfit] })).toBe(ENTRY);
      expect(entryChoiceDefault({ ...base, online: false, candidates: [] })).toBeUndefined();
      expect(entryChoiceProblem(undefined, 0, false)).toBe(OFFLINE_NEW_ENTRY);
      expect(entryChoiceProblem(NEW_ENTRY, 1, false)).toBe(OFFLINE_NEW_ENTRY);
      expect(entryChoiceProblem(ENTRY, 1, false)).toBeUndefined();
    });
  });

  it('AC-026, AC-027: a training moves to another day and Termin', () => {
    const moved = moveWorkoutTo(workout(1, { planEntryId: ENTRY }), '2026-12-09', {
      planEntryId: null,
      seriesId: SERIES,
      occurrenceDate: '2026-12-09',
    });
    expect(moved).toMatchObject({
      date: '2026-12-09',
      planEntryId: null,
      seriesId: SERIES,
      occurrenceDate: '2026-12-09',
    });
    expect(WorkoutSchema.safeParse(moved).success).toBe(true);
  });

  it('REQ-008: a copy onto another day takes the Termin given for it', () => {
    const source = workout(1, { planEntryId: ENTRY });
    const link = { planEntryId: uuid(33), seriesId: null, occurrenceDate: null };
    const copy = copyWorkoutFor({
      source,
      memberId: ENRICO,
      workouts: [source],
      id: uuid(200),
      date: '2026-12-10',
      now: '2026-12-08T20:00:00.000Z',
      newId: () => uuid(300),
      link,
    });
    expect(copy.planEntryId).toBe(uuid(33));
  });
});
