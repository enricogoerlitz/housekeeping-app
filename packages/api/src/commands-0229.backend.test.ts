// Spec 0229 „Training und Termin gehören zusammen“, against the fake server with the triggers of
// 20261223070000: whoever moves a Termin takes its plans along, a shared plan moves for both, what is
// done stays, „Rückgängig“ brings everything back, and a waiting offline change survives the move.
import { addDays, type Workout } from '@housekeeping/core';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { runAgentCommand } from './agent-actions';
import { createEngine, type Engine } from './backend';
import { fakeEnvironment, withBackend, type FakeEnvironment } from './backend-test-helpers';
import {
  cancelOccurrence,
  createActivitySeries,
  deleteActivitySeries,
  editActivitySeries,
  moveOccurrence,
  repeatPlanEntry,
  restoreOccurrence,
  singleFromSeries,
} from './commands-activity-series';
import { movePlanEntry, removePlanEntry } from './commands-plan';
import { addTrainingPartner } from './commands-together';
import { addTrainingEntry, changeTraining, planTraining } from './commands-training';
import {
  moveTrainingWithTermin,
  removeWithTrainings,
  startPlanWithPartners,
} from './commands-training-termin';
import { deleteWorkout, restoreWorkout } from './commands-workouts';
import { createMemoryStorage } from './storage';
import { getData, getState, snapshot } from './store';
import { TransportError } from './transport';

const fx = withBackend();

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SPORT = uuid(1);
const ENRICO = uuid(21);
const NADJA = uuid(22);
const GYM = uuid(30);
const EVENING = uuid(40);

/** The other person's device: its own engine and network, driven by queue entries. */
interface Device {
  engine: Engine;
  environment: FakeEnvironment;
}
const devices: Device[] = [];
afterEach(() => {
  for (const device of devices.splice(0)) device.engine.stop();
});

async function start(options: { nadja?: boolean } = {}) {
  fx.server.addProfile({ id: ENRICO, name: 'Enrico', email: 'enrico@sport.example' });
  fx.server.addProfile({ id: NADJA, name: 'Nadja', email: 'nadja@sport.example' });
  fx.server.addHousehold(
    { id: SPORT, name: 'Sport', meal_slots: [{ id: EVENING, name: 'Abend', sort: 0 }] },
    [ENRICO, NADJA],
  );
  fx.server.insertRows(SPORT, {
    activities: [
      { id: GYM, name: 'S3Z Gym', name_key: 's3z gym', sport_keys: ['strength'], remembered: true },
    ],
  });
  if (options.nadja) {
    const environment = fakeEnvironment();
    const engine = createEngine({
      transport: fx.server.transport(NADJA),
      storage: createMemoryStorage(),
      userId: NADJA,
      environment,
    });
    devices.push({ engine, environment });
    await engine.start();
    await fx.settle(engine);
  }
  await fx.startAs(ENRICO);
}
const settle = async () => {
  await fx.settle();
  await fx.settle(...devices.map(({ engine }) => engine));
  await fx.settle();
};

const day = (offset: number) => addDays(getState().today, offset);
const at = (entryId: string) => ({ planEntryId: entryId, seriesId: null, occurrenceDate: null });
const stored = (id: string) => fx.server.row(SPORT, 'workouts', id);
const shown = (id: string) => getData().workouts.find((workout) => workout.id === id);
const storedEntry = (id: string) => fx.server.row(SPORT, 'meal_plan_entries', id);
/** Ticks the first `count` of the plan's sets. */
const ticked = (workout: Workout, count: number): Workout => ({
  ...workout,
  exercises: workout.exercises.map((exercise) => ({
    ...exercise,
    sets: exercise.sets.map((set, index) =>
      index < count ? { ...set, doneAt: new Date().toISOString() } : set,
    ),
  })),
});
const tick = (id: string, count: number) => changeTraining(id, (workout) => ticked(workout, count));

const EXERCISES = [
  {
    id: uuid(501),
    name: 'Bankdrücken',
    sets: [
      { id: uuid(511), reps: 10 },
      { id: uuid(512), reps: 10 },
      { id: uuid(513), reps: 8 },
    ],
  },
];
/** The shared plan of Enrico and Nadja at one Termin, `offset` days from today. */
async function sharedPlan(offset: number) {
  const { entryId } = await addTrainingEntry({
    date: day(offset),
    activityId: GYM,
    eaterIds: [ENRICO, NADJA],
  });
  const mine = planTraining({
    sportKey: 'strength',
    name: 'Push',
    date: day(offset),
    memberId: ENRICO,
    link: at(entryId),
    exercises: EXERCISES,
  });
  const hers = addTrainingPartner(mine.id, NADJA);
  await settle();
  return { entryId, mine, hers };
}
async function emptyTermin(offset: number, eaterIds: string[] = [ENRICO, NADJA]) {
  const { entryId } = await addTrainingEntry({ date: day(offset), activityId: GYM, eaterIds });
  await settle();
  return entryId;
}
async function dailySeries(weekdays = [1, 2, 3, 4, 5, 6, 7], startsOn = day(0)) {
  const id = createActivitySeries({
    activityId: GYM,
    rule: { type: 'weekly', every: 1, weekdays },
    startsOn,
    slotId: EVENING,
    eaterIds: [],
    guests: 0,
  });
  await settle();
  return id;
}
async function planAtTermin(seriesId: string, on: string) {
  const plan = planTraining({
    sportKey: 'strength',
    name: 'Push',
    date: on,
    memberId: ENRICO,
    link: { planEntryId: null, seriesId, occurrenceDate: on },
    exercises: EXERCISES,
  });
  await settle();
  return plan;
}

describe('REQ-001: a moved Termin takes its plans along', () => {
  it('AC-001, AC-002: both plans on both devices, and back with „Rückgängig“', async () => {
    await start({ nadja: true });
    const { entryId, mine, hers } = await sharedPlan(5);
    const undo = snapshot();
    movePlanEntry(entryId, day(7));
    await settle();
    for (const id of [mine.id, hers.id]) {
      expect(shown(id)?.date).toBe(day(7));
      const on = devices[0]!.engine.getState()?.households[SPORT]?.workouts;
      expect(on?.find((workout) => workout.id === id)?.date).toBe(day(7));
    }
    expect(undo()).toBe(true);
    await settle();
    expect([shown(mine.id)?.date, shown(hers.id)?.date]).toEqual([day(5), day(5)]);
  });

  it('AC-001: the KI-Agent moves them as well', async () => {
    await start();
    const { entryId, hers } = await sharedPlan(5);
    await runAgentCommand({
      type: 'change',
      entity: 'calendar',
      id: entryId,
      patch: { date: day(0) },
    });
    await settle();
    expect(shown(hers.id)?.date).toBe(day(0));
    // AC-014: the set entered through the Termin is done today.
    tick(hers.id, 1);
    await settle();
    expect(stored(hers.id)).toMatchObject({ status: 'done', date: day(0) });
  });

  it('AC-003: a single Termin of a series, and back', async () => {
    await start();
    const series = await dailySeries();
    const plan = await planAtTermin(series, day(3));
    moveOccurrence(series, day(3), { date: day(4) });
    await settle();
    expect(shown(plan.id)?.date).toBe(day(4));
    restoreOccurrence(series, day(3));
    await settle();
    expect(shown(plan.id)?.date).toBe(day(3));
  });

  it('AC-004: „Serie bearbeiten“ with another weekday', async () => {
    await start();
    const weekday = (iso: string) => ((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
    // Begun already, so the edit splits it: a new series from today on.
    const series = await dailySeries([weekday(day(3))], day(-14));
    const first = await planAtTermin(series, day(3));
    const second = await planAtTermin(series, day(10));
    editActivitySeries(
      series,
      { rule: { type: 'weekly', every: 1, weekdays: [weekday(day(4))] } },
      getState().today,
    );
    await settle();
    expect(stored(first.id)).toMatchObject({ date: day(4), occurrence_date: day(4) });
    expect(stored(second.id)).toMatchObject({ date: day(11), occurrence_date: day(11) });
    const next = String(stored(first.id)?.series_id);
    expect(getData().activitySeries.some((item) => item.id === next)).toBe(true);
    moveOccurrence(next, day(4), { date: day(6) });
    await settle();
    expect(shown(first.id)?.date).toBe(day(6));
  });

  it('AC-009: „Wiederholen“ and „Einmalig“ keep the trainings at their Termin', async () => {
    await start();
    const { entryId, mine, hers } = await sharedPlan(2);
    const series = repeatPlanEntry(entryId, {
      type: 'weekly',
      every: 1,
      weekdays: [1, 2, 3, 4, 5, 6, 7],
    });
    await settle();
    for (const id of [mine.id, hers.id]) {
      expect(stored(id)).toMatchObject({
        series_id: series,
        occurrence_date: day(2),
        date: day(2),
      });
    }
    const single = singleFromSeries(series, day(2), {});
    await settle();
    for (const id of [mine.id, hers.id]) {
      expect(stored(id)).toMatchObject({ plan_entry_id: single, series_id: null, date: day(2) });
    }
  });
});

describe('REQ-002: what is done keeps its day', () => {
  it('AC-010: my done training stays with its open sets, hers goes', async () => {
    await start();
    const { entryId, mine, hers } = await sharedPlan(0);
    tick(mine.id, 1);
    await settle();
    movePlanEntry(entryId, day(2));
    await settle();
    expect(stored(mine.id)).toMatchObject({ date: day(0), status: 'done', plan_entry_id: entryId });
    expect(shown(mine.id)?.exercises[0]?.sets).toHaveLength(3);
    expect(shown(hers.id)?.date).toBe(day(2));
  });

  it('AC-012: sets Nadja ticked offline stay on their day, done, on both devices', async () => {
    await start({ nadja: true });
    const { entryId, hers } = await sharedPlan(0);
    const nadja = devices[0]!;
    nadja.environment.setOnline(false);
    const hersThere = () =>
      nadja.engine
        .getState()
        ?.households[SPORT]?.workouts.find((workout) => workout.id === hers.id);
    nadja.engine.enqueueStoreAction({
      kind: 'saveWorkout',
      householdId: SPORT,
      workout: {
        ...ticked(hersThere()!, 2),
        status: 'done',
        editedAt: new Date(Date.now() + 60_000).toISOString(),
      },
    });
    movePlanEntry(entryId, day(2));
    await settle();
    expect(stored(hers.id)).toMatchObject({ date: day(2), status: 'planned' });
    nadja.environment.setOnline(true);
    await settle();
    expect(stored(hers.id)).toMatchObject({ date: day(0), status: 'done' });
    for (const workout of [shown(hers.id), hersThere()]) {
      expect(workout?.date).toBe(day(0));
      expect(workout?.exercises[0]?.sets.filter((set) => set.doneAt)).toHaveLength(2);
    }
  });

  it('AC-013: a change of her plan made offline stands on the new day', async () => {
    await start({ nadja: true });
    const { entryId, hers } = await sharedPlan(1);
    const nadja = devices[0]!;
    nadja.environment.setOnline(false);
    const there = nadja.engine
      .getState()
      ?.households[SPORT]?.workouts.find((workout) => workout.id === hers.id);
    nadja.engine.enqueueStoreAction({
      kind: 'saveWorkout',
      householdId: SPORT,
      workout: {
        ...there!,
        note: 'langsam',
        editedAt: new Date(Date.now() + 60_000).toISOString(),
      },
    });
    movePlanEntry(entryId, day(3));
    await settle();
    nadja.environment.setOnline(true);
    await settle();
    expect(stored(hers.id)).toMatchObject({ date: day(3), note: 'langsam', status: 'planned' });
  });
});

describe('REQ-003: „Rückgängig“ links the trainings again', () => {
  it('AC-015: the plan and the done one', async () => {
    await start();
    const { entryId, mine, hers } = await sharedPlan(0);
    tick(mine.id, 3);
    await settle();
    const undo = snapshot();
    removePlanEntry(entryId);
    await settle();
    expect(stored(mine.id)?.plan_entry_id).toBeNull();
    undo();
    await settle();
    expect(shown(mine.id)?.planEntryId).toBe(entryId);
    expect(shown(hers.id)?.planEntryId).toBe(entryId);
  });
});

describe('REQ-004: removing a Termin with its plans', () => {
  it('AC-019: Termin and trainings go together and come back linked with their sets', async () => {
    await start();
    const { entryId, mine, hers } = await sharedPlan(3);
    const removed = removeWithTrainings(() => removePlanEntry(entryId), [mine, hers]);
    await settle();
    expect([stored(mine.id), stored(hers.id), storedEntry(entryId)]).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
    removed.undo();
    await settle();
    expect(storedEntry(entryId)).toMatchObject({ date: day(3) });
    for (const id of [mine.id, hers.id]) {
      expect(stored(id)).toMatchObject({ plan_entry_id: entryId, date: day(3) });
    }
    expect(shown(mine.id)?.exercises[0]?.sets).toHaveLength(3);
  });

  it('AC-019: right after the tap, before anything was sent', async () => {
    await start();
    const { entryId, mine, hers } = await sharedPlan(3);
    removeWithTrainings(() => removePlanEntry(entryId), [mine, hers]).undo();
    await settle();
    expect(stored(mine.id)).toMatchObject({ plan_entry_id: entryId });
    expect(stored(hers.id)).toMatchObject({ plan_entry_id: entryId });
  });

  it('AC-019: a cancelled Termin of a series', async () => {
    await start();
    const series = await dailySeries();
    const plan = await planAtTermin(series, day(3));
    const removed = removeWithTrainings(() => cancelOccurrence(series, day(3)), [plan]);
    await settle();
    expect(stored(plan.id)).toBeUndefined();
    removed.undo();
    await settle();
    expect(stored(plan.id)).toMatchObject({ series_id: series, occurrence_date: day(3) });
    expect(getData().activitySeriesExceptions).toHaveLength(0);
  });

  it('REQ-004: „Serie löschen“ with its plans', async () => {
    await start();
    const series = await dailySeries();
    const plan = await planAtTermin(series, day(3));
    removeWithTrainings(() => deleteActivitySeries(series, day(0)), [plan]);
    await settle();
    expect(stored(plan.id)).toBeUndefined();
  });

  it('0239 AC-005: „Serie löschen“ with a past: only the plan whose Termin goes', async () => {
    await start();
    const series = await dailySeries(undefined, day(-7));
    const plan = await planAtTermin(series, day(3));
    removeWithTrainings(() => deleteActivitySeries(series, day(0)), [plan]);
    await settle();
    expect(stored(plan.id)).toBeUndefined();
    expect(getData().activitySeries.find(({ id }) => id === series)?.endsOn).toBe(day(-1));
  });

  it('AC-020: what Nadja did while the question was open stays', async () => {
    await start({ nadja: true });
    const { entryId, mine, hers } = await sharedPlan(0);
    const nadja = devices[0]!;
    // Her tick reached the server; this device has not pulled it yet.
    const there = nadja.engine
      .getState()
      ?.households[SPORT]?.workouts.find((workout) => workout.id === hers.id);
    nadja.engine.enqueueStoreAction({
      kind: 'saveWorkout',
      householdId: SPORT,
      workout: { ...ticked(there!, 1), status: 'done', editedAt: new Date().toISOString() },
    });
    removeWithTrainings(() => removePlanEntry(entryId), [mine, hers]);
    await settle();
    expect(stored(mine.id)).toBeUndefined();
    expect(stored(hers.id)).toMatchObject({ status: 'done', date: day(0) });
  });

  it('AC-033: what Nadja did offline stays although her plan was removed', async () => {
    await start({ nadja: true });
    const { entryId, mine, hers } = await sharedPlan(0);
    const nadja = devices[0]!;
    nadja.environment.setOnline(false);
    const hersThere = () =>
      nadja.engine
        .getState()
        ?.households[SPORT]?.workouts.find((workout) => workout.id === hers.id);
    nadja.engine.enqueueStoreAction({
      kind: 'saveWorkout',
      householdId: SPORT,
      workout: { ...ticked(hersThere()!, 2), status: 'done', editedAt: new Date().toISOString() },
    });
    const removed = removeWithTrainings(() => removePlanEntry(entryId), [mine, hers]);
    await settle();
    expect(stored(hers.id)).toBeUndefined();
    nadja.environment.setOnline(true);
    await settle();
    expect(stored(hers.id)).toMatchObject({ status: 'done', date: day(0) });
    for (const workout of [shown(hers.id), hersThere()]) {
      expect(workout?.exercises[0]?.sets.filter((set) => set.doneAt)).toHaveLength(2);
    }
    // „Rückgängig“ after that keeps them, too.
    removed.undo();
    await settle();
    expect(shown(hers.id)?.exercises[0]?.sets.filter((set) => set.doneAt)).toHaveLength(2);
    expect(stored(mine.id)).toMatchObject({ plan_entry_id: entryId });
  });

  it('AC-021: the app closed before the server answered deletes no training', async () => {
    await start();
    const { entryId, mine, hers } = await sharedPlan(3);
    fx.server.failNext('apply_changes', new TransportError('transient', 'network'));
    removeWithTrainings(() => removePlanEntry(entryId), [mine, hers]);
    // Nothing waits in the queue that outlives the app before the Termin is gone.
    expect(getData().workoutSync).toEqual({});
    await settle();
    expect(storedEntry(entryId)).toBeDefined();
    expect(stored(hers.id)).toMatchObject({ plan_entry_id: entryId });
  });

  it('AC-021: refused by the server, everything is there again', async () => {
    await start();
    const { entryId, mine, hers } = await sharedPlan(3);
    fx.server.failNext('apply_changes', new TransportError('permanent', 'boom', 400));
    removeWithTrainings(() => removePlanEntry(entryId), [mine, hers]);
    await settle();
    expect(storedEntry(entryId)).toBeDefined();
    expect(stored(mine.id)).toMatchObject({ plan_entry_id: entryId });
    expect(stored(hers.id)).toMatchObject({ plan_entry_id: entryId });
  });

  it('REQ-004: offline nothing goes', async () => {
    await start();
    const { entryId, mine, hers } = await sharedPlan(3);
    fx.environment.setOnline(false);
    expect(() => removeWithTrainings(() => removePlanEntry(entryId), [mine, hers])).toThrow();
    expect(shown(mine.id)).toBeDefined();
    expect(shown(hers.id)).toBeDefined();
  });
});

describe('REQ-005: a shared plan moves for both', () => {
  it('AC-023, AC-024: both go with the Termin made for them, and come back', async () => {
    await start();
    const { entryId, mine, hers } = await sharedPlan(5);
    const target = await emptyTermin(7);
    const moved = moveTrainingWithTermin(mine.id, day(7), at(target), { created: true });
    expect(moved?.along.map((workout) => workout.id)).toEqual([hers.id]);
    await settle();
    for (const id of [mine.id, hers.id]) {
      expect(stored(id)).toMatchObject({ date: day(7), plan_entry_id: target });
    }
    expect(storedEntry(entryId)).toBeUndefined();
    await moved?.undo();
    await settle();
    for (const id of [mine.id, hers.id]) {
      expect(stored(id)).toMatchObject({ date: day(5), plan_entry_id: entryId });
    }
    expect(storedEntry(entryId)).toMatchObject({ date: day(5), eater_ids: [ENRICO, NADJA] });
    expect(storedEntry(target)).toBeUndefined();
  });

  it('AC-024: a Termin that was there before stays with „Rückgängig“', async () => {
    await start();
    const { mine } = await sharedPlan(5);
    const target = await emptyTermin(7);
    const moved = moveTrainingWithTermin(mine.id, day(7), at(target));
    await settle();
    await moved?.undo();
    await settle();
    expect(storedEntry(target)).toBeDefined();
  });

  it('AC-023: offline both plans go to an existing Termin; the old one stays', async () => {
    await start();
    const { entryId, mine, hers } = await sharedPlan(5);
    const target = await emptyTermin(7);
    fx.environment.setOnline(false);
    const moved = moveTrainingWithTermin(mine.id, day(7), at(target));
    expect(shown(hers.id)?.date).toBe(day(7));
    await moved?.undo();
    expect(shown(hers.id)).toMatchObject({ date: day(5), planEntryId: entryId });
    moveTrainingWithTermin(mine.id, day(7), at(target));
    fx.environment.setOnline(true);
    await settle();
    expect(stored(hers.id)).toMatchObject({ date: day(7), plan_entry_id: target });
    expect(storedEntry(entryId)).toBeDefined();
  });

  it('AC-023: „Übernehmen“ without a change moves nobody', async () => {
    await start();
    const { entryId, mine, hers } = await sharedPlan(5);
    const other = await emptyTermin(5);
    changeTraining(hers.id, (workout) => ({ ...workout, ...at(other) }));
    await settle();
    expect(moveTrainingWithTermin(mine.id, day(5), at(entryId))).toBeUndefined();
    expect(shown(hers.id)?.planEntryId).toBe(other);
  });

  it('AC-025: Nadja’s done sets are never moved; the Termin stays with her', async () => {
    await start();
    const { entryId, mine, hers } = await sharedPlan(0);
    tick(hers.id, 1);
    await settle();
    const target = await emptyTermin(2);
    const moved = moveTrainingWithTermin(mine.id, day(2), at(target));
    expect(moved?.along).toEqual([]);
    expect(moved?.staying.map((workout) => workout.id)).toEqual([hers.id]);
    await settle();
    expect(stored(hers.id)).toMatchObject({ date: day(0), plan_entry_id: entryId, status: 'done' });
    expect(storedEntry(entryId)).toBeDefined();
  });

  it('AC-026: nor those she ticked offline meanwhile', async () => {
    await start({ nadja: true });
    const { mine, hers } = await sharedPlan(0);
    const target = await emptyTermin(2);
    const nadja = devices[0]!;
    nadja.environment.setOnline(false);
    const there = nadja.engine
      .getState()
      ?.households[SPORT]?.workouts.find((workout) => workout.id === hers.id);
    nadja.engine.enqueueStoreAction({
      kind: 'saveWorkout',
      householdId: SPORT,
      workout: { ...ticked(there!, 1), status: 'done', editedAt: new Date().toISOString() },
    });
    moveTrainingWithTermin(mine.id, day(2), at(target));
    await settle();
    expect(stored(hers.id)).toMatchObject({ date: day(2) });
    nadja.environment.setOnline(true);
    await settle();
    expect(stored(hers.id)).toMatchObject({ date: day(0), status: 'done' });
    expect(shown(mine.id)?.date).toBe(day(2));
  });

  it('AC-027: the day of my done training is mine alone', async () => {
    await start();
    const { mine, hers } = await sharedPlan(0);
    tick(mine.id, 1);
    const target = await emptyTermin(-1);
    const moved = moveTrainingWithTermin(mine.id, day(-1), at(target));
    expect(moved?.along).toEqual([]);
    await settle();
    expect(stored(mine.id)).toMatchObject({ date: day(-1) });
    expect(stored(hers.id)).toMatchObject({ date: day(0) });
  });

  it('AC-028: „Rückgängig“ leaves a plan she started meanwhile', async () => {
    await start();
    const { mine, hers } = await sharedPlan(5);
    const target = await emptyTermin(0);
    const moved = moveTrainingWithTermin(mine.id, day(0), at(target), { created: true });
    await settle();
    tick(hers.id, 1);
    await settle();
    await moved?.undo();
    await settle();
    expect(stored(mine.id)).toMatchObject({ date: day(5) });
    expect(stored(hers.id)).toMatchObject({ date: day(0), plan_entry_id: target });
    expect(storedEntry(target)).toBeDefined();
  });

  it('REQ-005: starting a missed shared plan takes hers to today', async () => {
    await start();
    const { mine, hers } = await sharedPlan(-1);
    const started = startPlanWithPartners(mine.id);
    expect(started?.along.map((workout) => workout.id)).toEqual([hers.id]);
    await settle();
    expect(stored(mine.id)).toMatchObject({ date: day(0) });
    expect(stored(hers.id)).toMatchObject({ date: day(0) });
    await started?.undo();
    await settle();
    expect(stored(hers.id)).toMatchObject({ date: day(-1) });
  });

  it('REQ-005: a former member’s plan is left alone', async () => {
    await start();
    const { mine, hers } = await sharedPlan(5);
    fx.server.insertRows(SPORT, { workouts: [{ ...stored(hers.id)!, member_id: null }] });
    await settle();
    const target = await emptyTermin(7);
    expect(moveTrainingWithTermin(mine.id, day(7), at(target))?.along ?? []).toEqual(
      expect.not.arrayContaining([expect.objectContaining({ memberId: null })]),
    );
  });
});

describe('audit of PR 565: nothing takes what the partner did', () => {
  const nadja = () => devices[0]!;
  const doneSets = (id: string) =>
    ((stored(id)?.exercises ?? []) as Workout['exercises']).flatMap((exercise) =>
      exercise.sets.filter((set) => set.doneAt),
    ).length;
  /** Nadja ticks two sets on her device. */
  const trains = (id: string) => {
    const hers = nadja()
      .engine.getState()
      ?.households[SPORT]?.workouts.find((workout) => workout.id === id);
    nadja().engine.enqueueStoreAction({
      kind: 'saveWorkout',
      householdId: SPORT,
      workout: { ...ticked(hers!, 2), status: 'done', editedAt: new Date().toISOString() },
    });
  };
  const offline = () => new TransportError('transient', 'network');
  const kept = (id: string) => {
    expect(stored(id)).toMatchObject({ status: 'done' });
    expect(doneSets(id)).toBe(2);
  };

  it('AC-034: without a pull after the Termin went, no training goes, and it is said', async () => {
    await start({ nadja: true });
    const { entryId, mine, hers } = await sharedPlan(0);
    trains(hers.id);
    for (let tries = 0; tries < 3; tries += 1) fx.server.failNext('sync_pull', offline());
    const onKept = vi.fn();
    removeWithTrainings(() => removePlanEntry(entryId), [mine, hers], onKept);
    await settle();
    kept(hers.id);
    expect(stored(mine.id)).toMatchObject({ status: 'planned' });
    expect(onKept).toHaveBeenCalledOnce();
  });

  it('AC-034: a deletion that waited meets a training done meanwhile: it stays', async () => {
    await start({ nadja: true });
    const { entryId, mine, hers } = await sharedPlan(0);
    fx.server.failNext('delete_planned_workout', offline());
    fx.server.failNext('delete_planned_workout', offline());
    removeWithTrainings(() => removePlanEntry(entryId), [mine, hers]);
    for (let ms = 0; ms < 400 && shown(hers.id); ms += 1) await vi.advanceTimersByTimeAsync(1);
    expect(shown(hers.id)).toBeUndefined();
    fx.environment.setOnline(false);
    trains(hers.id);
    await fx.settle(nadja().engine);
    kept(hers.id);
    fx.environment.setOnline(true);
    await settle();
    kept(hers.id);
    expect(shown(hers.id)?.status).toBe('done');
    expect(stored(mine.id)).toBeUndefined();
  });

  it('AC-035: „Rückgängig“ before hearing of her sets does not open them again', async () => {
    await start({ nadja: true });
    const { entryId, mine, hers } = await sharedPlan(0);
    nadja().environment.setOnline(false);
    trains(hers.id);
    const removed = removeWithTrainings(() => removePlanEntry(entryId), [mine, hers]);
    await settle();
    vi.setSystemTime(Date.now() + 5000);
    fx.environment.setOnline(false);
    nadja().environment.setOnline(true);
    await fx.settle(nadja().engine);
    kept(hers.id);
    fx.environment.setOnline(true);
    removed.undo();
    await settle();
    kept(hers.id);
    expect(stored(mine.id)).toMatchObject({ plan_entry_id: entryId });
  });

  it('AC-035: neither does „Rückgängig“ of „Training löschen“', async () => {
    await start({ nadja: true });
    const { hers } = await sharedPlan(0);
    nadja().environment.setOnline(false);
    trains(hers.id);
    const gone = deleteWorkout(hers.id)!;
    await settle();
    fx.environment.setOnline(false);
    nadja().environment.setOnline(true);
    await fx.settle(nadja().engine);
    kept(hers.id);
    vi.setSystemTime(Date.now() + 5000);
    restoreWorkout(gone);
    fx.environment.setOnline(true);
    await settle();
    kept(hers.id);
  });

  it('AC-036: „Einmalig“ leaves the plan of a later moved Termin on its day', async () => {
    await start();
    const series = await dailySeries();
    const plan = await planAtTermin(series, day(5));
    moveOccurrence(series, day(5), { date: day(8) });
    await settle();
    singleFromSeries(series, day(3), {});
    await settle();
    expect(stored(plan.id)).toMatchObject({ date: day(8) });
  });

  it('AC-037: „Rückgängig“ leaves a plan put on another day meanwhile', async () => {
    await start();
    const { entryId, mine, hers } = await sharedPlan(5);
    const undo = snapshot();
    removePlanEntry(entryId);
    await settle();
    changeTraining(hers.id, (workout) => ({ ...workout, date: day(6) }));
    await settle();
    undo();
    await settle();
    expect(stored(hers.id)).toMatchObject({ date: day(6), plan_entry_id: null });
    expect(stored(mine.id)).toMatchObject({ date: day(5), plan_entry_id: entryId });
  });
});
