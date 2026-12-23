// Spec 0229 „Training und Termin gehören zusammen“: who moves along, what the hint and the question
// say, where a plan hangs after its series changed, and which Termin is offered without network.
import { describe, expect, it } from 'vitest';

import type { Activity, ActivitySeries, MealPlanEntry } from '../types';
import { WorkoutSchema, type Workout } from '../workouts';
import {
  entryChoiceDefault,
  entryChoiceProblem,
  linkedEntry,
  NEW_ENTRY,
  NO_ENTRY,
  terminOnlyFor,
  trainingIndex,
  workoutsAtEntry,
} from './calendar-link';
import { mergeWorkouts } from './merge-workout';
import {
  movedAlongMessage,
  plannedTrainingsText,
  shareOfPlan,
  terminAfterChange,
} from './training-termin';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ENRICO = uuid(21);
const NADJA = uuid(22);
const SLOT = uuid(40);
const GYM = uuid(30);
const ENTRY = uuid(31);
const SERIES = uuid(20);
const MONDAY = '2026-12-28';
const WEDNESDAY = '2026-12-30';

const set = (n: number, done: boolean) => ({
  id: uuid(1000 + n),
  reps: 10,
  ...(done ? { doneAt: '2026-12-28T18:00:00.000Z' } : {}),
});
const workout = (n: number, values: Partial<Workout> = {}, ticked = 0): Workout =>
  WorkoutSchema.parse({
    id: uuid(100 + n),
    householdId: uuid(1),
    memberId: ENRICO,
    sportKey: 'strength',
    name: 'Push',
    date: MONDAY,
    status: ticked > 0 ? 'done' : 'planned',
    durationS: null,
    note: null,
    exercises: [
      {
        id: uuid(500 + n),
        name: 'Bankdrücken',
        sets: [set(1, ticked > 0), set(2, ticked > 1), set(3, ticked > 2)],
      },
    ],
    editedAt: '2026-12-23T10:00:00.000Z',
    planEntryId: ENTRY,
    ...values,
  });
const entry = (values: Partial<MealPlanEntry> = {}): MealPlanEntry =>
  ({
    id: ENTRY,
    date: MONDAY,
    slotId: SLOT,
    kind: 'activity',
    activityId: GYM,
    eaterIds: [ENRICO, NADJA],
    guests: 0,
    portions: 2,
    variants: [],
    sort: 0,
    ...values,
  }) as MealPlanEntry;
const gym = { id: GYM, name: 'S3Z Gym', sportKeys: ['strength'] } as Activity;

describe('a plan moved while the other one trained (REQ-002)', () => {
  const plan = workout(1, { memberId: NADJA });
  const moved = {
    ...plan,
    date: WEDNESDAY,
    editedAt: '2026-12-23T12:00:00.000Z',
    updatedBy: ENRICO,
  };
  const trained = { ...workout(1, { memberId: NADJA }, 2), editedAt: '2026-12-23T11:00:00.000Z' };

  it('AC-012: her ticked sets stay on their day, also when the move was later', () => {
    const merged = mergeWorkouts({ known: [plan], mine: trained, theirs: moved });
    expect(merged?.workout).toMatchObject({ date: MONDAY, status: 'done', planEntryId: ENTRY });
    expect(merged?.workout.exercises[0]?.sets.filter((one) => one.doneAt)).toHaveLength(2);
    expect(merged?.lost).toEqual([]);
  });

  it('AC-026: the device that moved the plan hears that the day stays', () => {
    const merged = mergeWorkouts({ known: [plan], mine: moved, theirs: trained });
    expect(merged?.workout).toMatchObject({ date: MONDAY, status: 'done' });
    expect(merged?.lost).toEqual(['Tag']);
  });

  it('AC-012: trained on the new day, the Termin stays', () => {
    const today = {
      ...trained,
      date: WEDNESDAY,
      planEntryId: null,
    };
    const merged = mergeWorkouts({ known: [plan], mine: today, theirs: moved });
    expect(merged?.workout).toMatchObject({ date: WEDNESDAY, planEntryId: ENTRY, status: 'done' });
    expect(merged?.lost).toEqual([]);
  });

  it('AC-013: a change of the plan goes to the new day', () => {
    const noted = { ...plan, note: 'langsam', editedAt: '2026-12-23T13:00:00.000Z' };
    const merged = mergeWorkouts({ known: [plan], mine: noted, theirs: moved });
    expect(merged?.workout).toMatchObject({ date: WEDNESDAY, note: 'langsam', status: 'planned' });
  });

  it('AC-035: with no known base a training done there beats a planned „Rückgängig“', () => {
    const restored = { ...plan, editedAt: '2026-12-23T13:00:00.000Z' };
    const merged = mergeWorkouts({ known: [null], mine: restored, theirs: trained });
    expect(merged).toEqual({ workout: trained, lost: [] });
  });

  it('AC-035: with no known base a done set beats an open one, on either side', () => {
    const mine = { ...workout(1, { memberId: NADJA }, 1), editedAt: '2026-12-23T13:00:00.000Z' };
    const count = (merged: ReturnType<typeof mergeWorkouts>) =>
      merged?.workout.exercises[0]?.sets.filter((one) => one.doneAt).length;
    const merged = mergeWorkouts({ known: [null], mine, theirs: trained });
    expect(count(merged)).toBe(2);
    expect(merged?.lost).toEqual([]);
    expect(count(mergeWorkouts({ known: [null], mine: trained, theirs: mine }))).toBe(2);
  });

  it('a done training whose day somebody corrected still takes the correction', () => {
    const corrected = { ...trained, date: '2026-12-27', editedAt: '2026-12-23T12:00:00.000Z' };
    const more = { ...trained, note: 'gut', editedAt: '2026-12-23T13:00:00.000Z' };
    const merged = mergeWorkouts({ known: [trained], mine: more, theirs: corrected });
    expect(merged?.workout).toMatchObject({ date: '2026-12-27', note: 'gut' });
  });
});

describe('a done training and the Termin that moved away (AC-011)', () => {
  const context = { series: [], exceptions: [] };
  const done = workout(1, {}, 1);
  const plan = workout(2, { memberId: NADJA });

  it('the new day shows only the plan', () => {
    const there = entry({ date: WEDNESDAY });
    expect(workoutsAtEntry(there, [done, plan], context)).toEqual([plan]);
    expect(trainingIndex([done, plan], context)(there)).toEqual([plan]);
  });

  it('on its own day the Termin has both', () => {
    expect(workoutsAtEntry(entry(), [done, plan], context)).toHaveLength(2);
    expect(trainingIndex([done, plan], context)(entry())).toHaveLength(2);
  });

  it('the training names no Termin of another day', () => {
    const entries = [entry({ date: WEDNESDAY })];
    expect(linkedEntry(done, { ...context, entries })).toBeUndefined();
    expect(linkedEntry(plan, { ...context, entries })?.id).toBe(ENTRY);
  });
});

describe('moving a shared plan (REQ-005)', () => {
  const mine = workout(1);
  const hers = workout(2, { memberId: NADJA, groupId: mine.id });

  it('AC-023: the plans of the group on that day go along', () => {
    expect(shareOfPlan(mine, [mine, hers, workout(3)])).toEqual({ along: [hers], staying: [] });
    expect(shareOfPlan(hers, [mine, hers])).toEqual({ along: [mine], staying: [] });
  });

  it('AC-025: who trained already stays', () => {
    const trained = workout(2, { memberId: NADJA, groupId: mine.id }, 1);
    expect(shareOfPlan(mine, [mine, trained])).toEqual({ along: [], staying: [trained] });
  });

  it('AC-027: my done training moves alone; another day and a former member are no share', () => {
    expect(shareOfPlan(workout(1, {}, 1), [mine, hers])).toEqual({ along: [], staying: [] });
    const others = [
      { ...hers, date: WEDNESDAY },
      { ...hers, memberId: null },
    ];
    expect(shareOfPlan(mine, [mine, ...others])).toEqual({ along: [], staying: [] });
  });

  it('AC-023, AC-025: the hint', () => {
    const days = { to: WEDNESDAY, from: MONDAY, today: '2026-12-23' };
    expect(movedAlongMessage({ along: ['Nadja'], staying: [] }, days)).toBe(
      'Auch für Nadja verschoben: Mi 30.12.',
    );
    expect(movedAlongMessage({ along: [], staying: ['Nadja'] }, days)).toBe(
      'Nadja hat schon trainiert – das Training bleibt am Mo 28.12.',
    );
    expect(movedAlongMessage({ along: ['Ben'], staying: ['Nadja'] }, days)).toBe(
      'Auch für Ben verschoben: Mi 30.12. Nadja hat schon trainiert – das Training bleibt am Mo 28.12.',
    );
    expect(movedAlongMessage({ along: ['Nadja'], staying: [] }, { ...days, to: days.today })).toBe(
      'Auch für Nadja verschoben: heute',
    );
    expect(movedAlongMessage({ along: [], staying: [] }, days)).toBeUndefined();
  });

  it('AC-024: a Termin for exactly these people and trainings goes along', () => {
    expect(terminOnlyFor(entry(), [mine, hers], [mine, hers])).toBe(true);
    expect(terminOnlyFor(entry(), [mine], [mine, hers])).toBe(false);
    expect(terminOnlyFor(entry(), [mine], [mine])).toBe(false);
  });
});

describe('the question when a Termin goes (REQ-004)', () => {
  it('AC-018, AC-020: how many plans of whom, and that done ones stay', () => {
    expect(plannedTrainingsText(['Enrico', 'Nadja'], 0)).toBe(
      'Daran hängen 2 geplante Trainings (Enrico, Nadja).',
    );
    expect(plannedTrainingsText(['Nadja'], 1)).toBe(
      'Daran hängt 1 geplantes Training (Nadja). Was schon gemacht ist, bleibt.',
    );
    expect(plannedTrainingsText(['Enrico', 'Enrico', 'Nadja'], 0)).toBe(
      'Daran hängen 3 geplante Trainings (Enrico, Nadja).',
    );
  });
});

describe('a plan after its series changed (AC-004)', () => {
  const series = (weekdays: number[]): ActivitySeries =>
    ({
      id: SERIES,
      activityId: GYM,
      rule: { type: 'weekly', every: 1, weekdays },
      startsOn: '2026-12-23',
      slotId: SLOT,
      eaterIds: [],
      guests: 0,
    }) as ActivitySeries;
  const TODAY = '2026-12-23';

  it('the same day stays the same day', () => {
    const exceptions = [
      { id: uuid(60), seriesId: SERIES, on: '2026-12-31', movedTo: '2027-01-02' },
    ];
    expect(terminAfterChange('2026-12-31', series([4]), exceptions, TODAY)).toMatchObject({
      date: '2027-01-02',
      series: { on: '2026-12-31' },
    });
  });

  it('another weekday: the nearest Termin, never one gone by or cancelled', () => {
    expect(terminAfterChange('2026-12-31', series([5]), [], TODAY)?.date).toBe('2027-01-01');
    expect(terminAfterChange('2026-12-24', series([2]), [], TODAY)?.date).toBe('2026-12-29');
    const cancelled = [{ id: uuid(60), seriesId: SERIES, on: '2027-01-01' }];
    expect(terminAfterChange('2026-12-31', series([5]), cancelled, TODAY)?.date).toBe('2026-12-25');
  });

  it('none when the series has no Termin left', () => {
    const over = { ...series([4]), endsOn: '2026-12-23' };
    expect(terminAfterChange('2026-12-31', over, [], TODAY)).toBeUndefined();
  });
});

describe('the Termin without network (REQ-006)', () => {
  const ice = { id: uuid(32), name: 'Eislaufen', sportKeys: ['skating'] } as unknown as Activity;
  const foreign = entry({ id: uuid(33), activityId: ice.id });
  const base = {
    seriesId: null,
    sportKey: 'strength',
    activitiesById: { [GYM]: gym, [ice.id]: ice },
    online: false,
  };

  it('AC-029: without a Termin or with foreign ones „Ohne Termin“, and it can start', () => {
    expect(entryChoiceDefault({ ...base, candidates: [] })).toBe(NO_ENTRY);
    expect(entryChoiceDefault({ ...base, candidates: [foreign] })).toBe(NO_ENTRY);
    expect(
      entryChoiceDefault({ ...base, candidates: [foreign, { ...foreign, id: uuid(34) }] }),
    ).toBe(NO_ENTRY);
    expect(entryChoiceProblem(NO_ENTRY, false)).toBeUndefined();
  });

  it('AC-031: the one fitting Termin is chosen; several stay a choice', () => {
    expect(entryChoiceDefault({ ...base, candidates: [foreign, entry()] })).toBe(ENTRY);
    const two = [entry(), entry({ id: uuid(35) })];
    expect(entryChoiceDefault({ ...base, candidates: two })).toBeUndefined();
    expect(entryChoiceProblem(undefined, false)).toBe('Wähl einen Termin');
  });

  it('AC-032: with network it is no choice', () => {
    expect(entryChoiceDefault({ ...base, online: true, candidates: [] })).toBe(NEW_ENTRY);
    expect(entryChoiceProblem(NO_ENTRY, true)).toBe('Wähl einen Termin');
    expect(entryChoiceProblem(NEW_ENTRY, false)).toBe('Wähl einen Termin');
  });
});
