// Spec 0170: Sport findings of UX review 5 that are domain logic.
import { describe, expect, it } from 'vitest';

import type { Exercise } from '../sport-catalog';
import type { Activity, MealPlanEntry } from '../types';
import { WorkoutSchema, type Workout } from '../workouts';
import {
  defaultEntryActivity,
  entryChoiceDefault,
  NEW_ENTRY,
  NO_ENTRY,
  trainingAtEntryLabel,
} from './calendar-link';
import { captureLines, readCaptureLocally } from './capture';
import { earlierTrainings } from './start';
import { parseTrackTime } from './track';
import { parseDuration } from './units';
import { workoutDeleteMessage } from './training';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const HOUSEHOLD = uuid(1);
const ENRICO = uuid(2);
const NADJA = uuid(3);
const TODAY = '2026-12-21';

const activity = (id: string, name: string, sportKeys?: string[]): Activity =>
  ({
    id,
    name,
    createdAt: '2026-12-01T00:00:00.000Z',
    remembered: true,
    ...(sportKeys ? { sportKeys } : {}),
  }) as Activity;

const ICE = activity(uuid(10), 'Eislaufen (Hohenschönhausen)', ['ice_skating']);
const BOULDER = activity(uuid(11), 'Bouldern', ['bouldering']);
const MCFIT = activity(uuid(12), 'McFit', ['strength']);
const PARTY = activity(uuid(13), 'Feier');

const entry = (id: number, activityId: string): MealPlanEntry => ({
  id: uuid(id),
  date: TODAY,
  slotId: uuid(40),
  kind: 'activity',
  activityId,
  eaterIds: [],
  guests: 0,
  portions: 0,
  variants: [],
  sort: 0,
});

const byId = (...list: Activity[]) => Object.fromEntries(list.map((item) => [item.id, item]));

describe('REQ-004: a new training only at a fitting Termin (SP-05, SP-16)', () => {
  const base = { seriesId: null, sportKey: 'strength' };

  it('AC-010: the only Termin of the day with another Sportart is not chosen; online „Neuer Termin“', () => {
    expect(
      entryChoiceDefault({
        ...base,
        candidates: [entry(30, ICE.id)],
        activitiesById: byId(ICE),
        online: true,
      }),
    ).toBe(NEW_ENTRY);
  });

  it('AC-011: a Termin without a Sportart is chosen when its name says it, „Eislaufen“ is not', () => {
    const park = activity(uuid(15), 'Krafttraining im Park');
    expect(
      entryChoiceDefault({
        ...base,
        candidates: [entry(31, park.id)],
        activitiesById: byId(park),
        online: true,
      }),
    ).toBe(uuid(31));
    const skating = activity(uuid(16), 'Eislaufen');
    expect(
      entryChoiceDefault({
        ...base,
        candidates: [entry(32, skating.id)],
        activitiesById: byId(skating),
        online: true,
      }),
    ).toBe(NEW_ENTRY);
    // Spec 0200, REQ-012 (replaces Entscheidung 15): with two Termine of other sports a new one.
    expect(
      entryChoiceDefault({
        ...base,
        candidates: [entry(32, skating.id), entry(33, BOULDER.id)],
        activitiesById: byId(skating, BOULDER),
        online: true,
      }),
    ).toBe(NEW_ENTRY);
  });

  it('AC-012: offline a foreign Termin is not chosen (spec 0229: „Ohne Termin“)', () => {
    expect(
      entryChoiceDefault({
        ...base,
        candidates: [entry(30, ICE.id)],
        activitiesById: byId(ICE),
        online: false,
      }),
    ).toBe(NO_ENTRY);
  });

  it('AC-013: „Neue Aktivität“ unless an activity has the Sportart', () => {
    expect(defaultEntryActivity([BOULDER, ICE, PARTY], 'strength')).toBeUndefined();
    expect(defaultEntryActivity([BOULDER, MCFIT, ICE], 'strength')).toBe(MCFIT.id);
    expect(defaultEntryActivity([BOULDER, ICE], 'bouldering')).toBe(BOULDER.id);
    // An activity named as the Sportart already exists: that one, not a second of the same name.
    const named = activity(uuid(14), 'krafttraining');
    expect(defaultEntryActivity([BOULDER, named], 'strength', 'Krafttraining')).toBe(named.id);
  });

  const workout = (n: number, values: Partial<Workout> = {}): Workout =>
    WorkoutSchema.parse({
      id: uuid(100 + n),
      householdId: HOUSEHOLD,
      memberId: ENRICO,
      sportKey: 'strength',
      name: `Push ${n}`,
      date: TODAY,
      status: 'done',
      durationS: null,
      note: null,
      capture: null,
      exercises: [
        {
          id: uuid(200 + n),
          exerciseId: null,
          name: 'Bankdrücken',
          logType: 'weight_reps',
          sets: [{ id: uuid(300 + n), reps: 8, weightKg: 60, doneAt: '2026-12-01T10:00:00.000Z' }],
        },
      ],
      editedAt: '2026-12-21T10:00:00.000Z',
      planEntryId: null,
      seriesId: null,
      occurrenceDate: null,
      ...values,
    });

  it('AC-014: „Früheres Training“ for yesterday offers nothing from today', () => {
    const today = workout(1);
    const before = workout(2, { date: '2026-12-19', editedAt: '2026-12-19T10:00:00.000Z' });
    const found = earlierTrainings([today, before], {
      memberId: ENRICO,
      sportKey: 'strength',
      until: '2026-12-20',
    });
    expect(found.map((item) => item.id)).toEqual([before.id]);
    // Without a day as before: every one.
    expect(
      earlierTrainings([today, before], { memberId: ENRICO, sportKey: 'strength' }),
    ).toHaveLength(2);
  });
});

describe('REQ-003: „NxM“ by the exercise (SP-04)', () => {
  const catalog: Exercise[] = [
    {
      id: uuid(500),
      name: 'Bankdrücken',
      aliases: [],
      bodyParts: ['chest'],
      logType: 'weight_reps',
    },
    { id: uuid(501), name: 'Liegestütze', aliases: [], bodyParts: ['chest'], logType: 'reps' },
  ];
  const sets = (text: string) =>
    readCaptureLocally(captureLines(text), catalog, [], {
      form: 'exercises',
      sportKey: 'strength',
    }).reading.exercises[0]?.sets.map((set) => set.values);

  it('AC-008: „Bankdruecken 8x40“ is one set of 8 × 40 kg', () => {
    expect(sets('Bankdruecken 8x40')).toEqual([{ reps: 8, weightKg: 40 }]);
    expect(sets('Bankdrücken 12x20')).toEqual([{ reps: 12, weightKg: 20 }]);
  });

  it('AC-009: „3x10“ stays three sets; a body weight exercise keeps sets × reps', () => {
    expect(sets('Bankdrücken 3x10')).toEqual([{ reps: 10 }, { reps: 10 }, { reps: 10 }]);
    expect(sets('Liegestütze 8x40')).toHaveLength(8);
  });
});

describe('REQ-001: a time with a comma (SP-11)', () => {
  it('AC-004: „1,30“ and „1.30“ are 1:30, „1,5“ is refused', () => {
    expect(parseDuration('1,30')).toBe(90);
    expect(parseDuration('1.30')).toBe(90);
    expect(parseDuration('1,28,30')).toBe(5310);
    expect(parseDuration('1,5')).toBeUndefined();
    expect(parseTrackTime('28,30')).toBe(1710);
  });
});

describe('REQ-013: the line of a training at a Termin (SP-22)', () => {
  const names = { [ENRICO]: 'Enrico', [NADJA]: 'Nadja' };
  const done = WorkoutSchema.parse({
    id: uuid(150),
    householdId: HOUSEHOLD,
    memberId: ENRICO,
    sportKey: 'strength',
    name: 'Push',
    date: TODAY,
    status: 'done',
    durationS: null,
    note: null,
    capture: null,
    exercises: [],
    editedAt: '2026-12-21T10:00:00.000Z',
    planEntryId: null,
    seriesId: null,
    occurrenceDate: null,
  });

  it('AC-027: today a ticked training is „heute“, before today „fertig“', () => {
    expect(trainingAtEntryLabel(done, names, [], TODAY)).toBe('Enrico · Push · heute');
    expect(trainingAtEntryLabel(done, names, [], '2026-12-22')).toBe('Enrico · Push · fertig');
  });
});

describe('REQ-010, REQ-011: what „Training löschen“ asks (SP-15, SP-27)', () => {
  it('AC-022: a Termin that stays is named', () => {
    expect(workoutDeleteMessage({ content: 'exercises', others: [], termin: 'Bouldern' })).toBe(
      'Mit allen Übungen, Sätzen und Notizen. Der Termin „Bouldern“ bleibt im Kalender.',
    );
  });

  it('AC-024: a run or a boulder session without „Übungen, Sätzen“', () => {
    expect(workoutDeleteMessage({ content: 'track', others: [] })).toBe(
      'Mit allen Werten und Notizen.',
    );
    expect(workoutDeleteMessage({ content: 'routes', others: ['Nadja'] })).toBe(
      'Mit allen Routen und Notizen. Das Training von Nadja bleibt.',
    );
    expect(workoutDeleteMessage({ content: 'exercises', others: ['Nadja', 'Klaus'] })).toBe(
      'Mit allen Übungen, Sätzen und Notizen. Die Trainings der anderen bleiben.',
    );
  });
});
