// Spec 0136, task 3: a training at a calendar entry. Starting, entering and linking go through the
// offline queue like every change of a training (ADR-0024); "Neu eintragen" writes the entry online
// first and links the training only once the server has it.
import { afterEach, describe, expect, it } from 'vitest';

import type { Engine } from './backend';
import { withBackend } from './backend-test-helpers';
import { linkTraining, planTrainingEntry, startTraining } from './commands-training';
import { saveWorkout } from './commands-workouts';
import { removePlanEntry } from './commands-plan';
import { getData, getState } from './store';

const fx = withBackend();

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SPORT = uuid(1);
const ENRICO = uuid(21);
const NADJA = uuid(22);
const MCFIT = uuid(30);
const SERIES = uuid(31);
const ENTRY = uuid(32);
const EVENING = uuid(40);

const passive: Engine[] = [];
afterEach(() => {
  for (const engine of passive.splice(0)) engine.stop();
});

async function start(): Promise<Engine> {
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
    activity_series: [
      {
        id: SERIES,
        activity_id: MCFIT,
        rule: { type: 'weekly', every: 1, weekdays: [2] },
        starts_on: '2026-12-01',
        slot_id: EVENING,
        eater_ids: [],
        guests: 0,
      },
    ],
  });
  return fx.startAs(ENRICO);
}

const visible = (id: string) => getData().workouts.find((workout) => workout.id === id);
const offline = () => fx.environment.setOnline(false);

describe('starting and entering at a Termin (REQ-007)', () => {
  it('AC-021: a training started at the Termin carries series and day, also on the server', async () => {
    await start();
    const started = startTraining({
      sportKey: 'strength',
      name: null,
      link: { planEntryId: null, seriesId: SERIES, occurrenceDate: '2026-12-08' },
    });
    expect(visible(started.id)).toMatchObject({ seriesId: SERIES, occurrenceDate: '2026-12-08' });
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', started.id)).toMatchObject({
      series_id: SERIES,
      occurrence_date: '2026-12-08',
      plan_entry_id: null,
    });
  });

  it('AC-023: a training entered afterwards at the Termin keeps its link on later changes', async () => {
    await start();
    const saved = saveWorkout({
      memberId: ENRICO,
      sportKey: 'strength',
      name: null,
      date: getState().today,
      durationS: 3600,
      note: null,
      link: { planEntryId: null, seriesId: SERIES, occurrenceDate: '2026-12-08' },
    });
    const changed = saveWorkout({
      id: saved.id,
      memberId: ENRICO,
      sportKey: 'strength',
      name: null,
      date: getState().today,
      durationS: 3000,
      note: null,
    });
    expect(changed).toMatchObject({ seriesId: SERIES, occurrenceDate: '2026-12-08' });
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', saved.id)).toMatchObject({
      series_id: SERIES,
      duration_s: 3000,
    });
  });
});

describe('„Im Kalender eintragen?“ (REQ-008)', () => {
  it('AC-026: linking to a Termin of the day works offline and reaches the server later', async () => {
    await start();
    const started = startTraining({ sportKey: 'strength', name: null });
    await fx.settle();
    offline();
    linkTraining(started.id, { planEntryId: null, seriesId: SERIES, occurrenceDate: '2026-12-08' });
    expect(visible(started.id)?.seriesId).toBe(SERIES);
    fx.environment.setOnline(true);
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', started.id)).toMatchObject({ series_id: SERIES });
  });

  it('AC-027: „Neu eintragen“ adds the entry at the training’s day and links it once it is saved', async () => {
    await start();
    const started = startTraining({ sportKey: 'strength', name: null });
    await fx.settle();
    const entryId = await planTrainingEntry(started.id, MCFIT);
    await fx.settle();
    const entry = getData().planEntries.find((candidate) => candidate.id === entryId);
    expect(entry).toMatchObject({
      date: started.date,
      kind: 'activity',
      activityId: MCFIT,
      slotId: EVENING,
      eaterIds: [ENRICO],
    });
    expect(fx.server.row(SPORT, 'workouts', started.id)).toMatchObject({ plan_entry_id: entryId });
    // The entry reached the server before the training that links to it.
    const order = fx.calls.map((call) => call.fn);
    expect(order.lastIndexOf('applyChanges')).toBeGreaterThanOrEqual(0);
    expect(order.lastIndexOf('saveWorkout')).toBeGreaterThan(order.lastIndexOf('applyChanges'));
  });

  it('AC-028: „Neu eintragen“ needs network; nothing changes offline', async () => {
    await start();
    const started = startTraining({ sportKey: 'strength', name: null });
    await fx.settle();
    offline();
    await expect(planTrainingEntry(started.id, MCFIT)).rejects.toThrow();
    expect(getData().planEntries).toHaveLength(0);
    expect(visible(started.id)?.planEntryId).toBeNull();
  });
});

describe('deleting leaves the training (REQ-002)', () => {
  it('AC-004: the entry is deleted, the training stays and loses its link on every device', async () => {
    await start();
    fx.server.insertRows(SPORT, {
      meal_plan_entries: [
        {
          id: ENTRY,
          date: getState().today,
          slot_id: EVENING,
          kind: 'activity',
          activity_id: MCFIT,
          eater_ids: [],
          guests: 0,
          portions: 0,
          variants: [],
          sort: 0,
        },
      ],
    });
    await fx.settle();
    const started = startTraining({
      sportKey: 'strength',
      name: null,
      link: { planEntryId: ENTRY, seriesId: null, occurrenceDate: null },
    });
    await fx.settle();
    removePlanEntry(ENTRY);
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', started.id)).toMatchObject({ plan_entry_id: null });
    expect(visible(started.id)).toMatchObject({ planEntryId: null, status: 'running' });
  });
});
