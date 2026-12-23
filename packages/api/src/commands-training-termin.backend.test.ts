// Spec 0201, REQ-006 (SA11-04, SH11-13): a Termin made for one training moves or goes with it;
// „Rückgängig“ brings both back. Termine are online writes; offline the Termin stays.
import { addDays } from '@housekeeping/core';
import { describe, expect, it } from 'vitest';

import { withBackend } from './backend-test-helpers';
import { TransportError } from './transport';
import { addTrainingEntry, planTraining } from './commands-training';
import {
  deleteTrainingWithTermin,
  moveTrainingWithTermin,
  restoreTrainingWithTermin,
  terminGoingWith,
} from './commands-training-termin';
import { getData, getState } from './store';

const fx = withBackend();

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SPORT = uuid(1);
const ENRICO = uuid(21);
const NADJA = uuid(22);
const MCFIT = uuid(30);
const EVENING = uuid(40);

async function start() {
  fx.server.addProfile({ id: ENRICO, name: 'Enrico', email: 'enrico@sport.example' });
  fx.server.addProfile({ id: NADJA, name: 'Nadja', email: 'nadja@sport.example' });
  fx.server.addHousehold(
    { id: SPORT, name: 'Sport', meal_slots: [{ id: EVENING, name: 'Abend', sort: 0 }] },
    [ENRICO, NADJA],
  );
  fx.server.insertRows(SPORT, {
    activities: [
      { id: MCFIT, name: 'McFit', name_key: 'mcfit', sport_keys: ['strength'], remembered: true },
    ],
  });
  return fx.startAs(ENRICO);
}

const today = () => getState().today;
const tomorrow = () => addDays(today(), 1);

/** „Nächstes Mal planen“: a plan for tomorrow at a Termin made for it. */
async function planWithOwnTermin(memberId = ENRICO, eaterIds = [memberId]) {
  const { link, entryId } = await addTrainingEntry({
    date: tomorrow(),
    activityId: MCFIT,
    eaterIds,
  });
  const plan = planTraining({
    sportKey: 'strength',
    name: 'Push',
    date: tomorrow(),
    memberId,
    link,
  });
  await fx.settle();
  return { plan, entryId };
}

describe('moving a plan (spec 0201, REQ-006)', () => {
  it('AC-015: onto today’s Termin, the Termin made for it leaves the calendar', async () => {
    await start();
    const { plan, entryId } = await planWithOwnTermin();
    const { link: todays, entryId: todayId } = await addTrainingEntry({
      date: today(),
      activityId: MCFIT,
      eaterIds: [ENRICO],
    });
    expect(terminGoingWith(plan.id)?.id).toBe(entryId);
    await moveTrainingWithTermin(plan.id, today(), todays);
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', plan.id)).toMatchObject({ plan_entry_id: todayId });
    expect(fx.server.row(SPORT, 'meal_plan_entries', entryId)).toBeUndefined();
    expect(fx.server.row(SPORT, 'meal_plan_entries', todayId)).toBeDefined();
  });

  it('AC-016: Nadja’s training at the same Termin keeps it', async () => {
    await start();
    const { plan, entryId } = await planWithOwnTermin(ENRICO, [ENRICO, NADJA]);
    planTraining({
      sportKey: 'strength',
      name: 'Push',
      date: tomorrow(),
      memberId: NADJA,
      link: { planEntryId: entryId, seriesId: null, occurrenceDate: null },
    });
    await fx.settle();
    expect(terminGoingWith(plan.id)).toBeUndefined();
    const { link: todays } = await addTrainingEntry({
      date: today(),
      activityId: MCFIT,
      eaterIds: [ENRICO],
    });
    await moveTrainingWithTermin(plan.id, today(), todays);
    await fx.settle();
    expect(fx.server.row(SPORT, 'meal_plan_entries', entryId)).toBeDefined();
  });

  it('AC-016: the same Termin again changes nothing and keeps it', async () => {
    await start();
    const { plan, entryId } = await planWithOwnTermin();
    await moveTrainingWithTermin(plan.id, tomorrow(), {
      planEntryId: entryId,
      seriesId: null,
      occurrenceDate: null,
    });
    await fx.settle();
    expect(fx.server.row(SPORT, 'meal_plan_entries', entryId)).toBeDefined();
  });

  it('AC-019: offline the plan moves to an existing Termin and the old one stays', async () => {
    await start();
    const { plan, entryId } = await planWithOwnTermin();
    const { link: todays, entryId: todayId } = await addTrainingEntry({
      date: today(),
      activityId: MCFIT,
      eaterIds: [ENRICO],
    });
    await fx.settle();
    fx.environment.setOnline(false);
    await moveTrainingWithTermin(plan.id, today(), todays);
    fx.environment.setOnline(true);
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', plan.id)).toMatchObject({ plan_entry_id: todayId });
    expect(fx.server.row(SPORT, 'meal_plan_entries', entryId)).toBeDefined();
  });
});

describe('deleting a plan (spec 0201, REQ-006)', () => {
  it('AC-018: plan and its Termin go; „Rückgängig“ brings both back, the training at the Termin', async () => {
    await start();
    const { plan, entryId } = await planWithOwnTermin();
    const removed = deleteTrainingWithTermin(plan.id);
    expect(removed.termin?.id).toBe(entryId);
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', plan.id)).toBeUndefined();
    expect(fx.server.row(SPORT, 'meal_plan_entries', entryId)).toBeUndefined();

    await restoreTrainingWithTermin(removed.workout!, removed.termin);
    await fx.settle();
    const back = fx.server.row(SPORT, 'workouts', plan.id);
    const entries = fx.server.rows(SPORT, 'meal_plan_entries');
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ activity_id: MCFIT, date: tomorrow() });
    expect(back).toMatchObject({ plan_entry_id: entries[0]?.id });
    expect(getData().workouts.find((w) => w.id === plan.id)?.planEntryId).toBe(entries[0]?.id);
  });

  it('AC-018: a Termin with a second person stays when the plan goes', async () => {
    await start();
    const { plan, entryId } = await planWithOwnTermin(ENRICO, [ENRICO, NADJA]);
    const removed = deleteTrainingWithTermin(plan.id);
    expect(removed.termin).toBeUndefined();
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', plan.id)).toBeUndefined();
    expect(fx.server.row(SPORT, 'meal_plan_entries', entryId)).toBeDefined();
  });

  it('AC-018: a refused Termin removal brings no second Termin with „Rückgängig“', async () => {
    await start();
    const { plan, entryId } = await planWithOwnTermin();
    fx.server.failNext('apply_changes', new TransportError('permanent', 'boom', 400));
    const removed = deleteTrainingWithTermin(plan.id);
    await fx.settle();
    expect(fx.server.row(SPORT, 'meal_plan_entries', entryId)).toBeDefined();
    await restoreTrainingWithTermin(removed.workout!, removed.termin);
    await fx.settle();
    expect(fx.server.rows(SPORT, 'meal_plan_entries')).toHaveLength(1);
    expect(fx.server.row(SPORT, 'workouts', plan.id)).toMatchObject({ plan_entry_id: entryId });
  });

  it('AC-019: offline the plan goes and the Termin stays', async () => {
    await start();
    const { plan, entryId } = await planWithOwnTermin();
    fx.environment.setOnline(false);
    const removed = deleteTrainingWithTermin(plan.id);
    expect(removed.workout?.id).toBe(plan.id);
    expect(removed.termin).toBeUndefined();
    fx.environment.setOnline(true);
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', plan.id)).toBeUndefined();
    expect(fx.server.row(SPORT, 'meal_plan_entries', entryId)).toBeDefined();
  });

  it('AC-018: when the Termin cannot come back, the training comes back without one', async () => {
    await start();
    const { plan } = await planWithOwnTermin();
    const removed = deleteTrainingWithTermin(plan.id);
    await fx.settle();
    fx.environment.setOnline(false);
    await restoreTrainingWithTermin(removed.workout!, removed.termin);
    fx.environment.setOnline(true);
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', plan.id)).toMatchObject({ plan_entry_id: null });
    expect(fx.server.rows(SPORT, 'meal_plan_entries')).toHaveLength(0);
  });
});
