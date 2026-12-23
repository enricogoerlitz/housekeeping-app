// Spec 0235 „Vorlage auf mehrere Tage einplanen“, against the fake server: all new Termine in one
// change, one plan per day and person, one „Rückgängig“, and trying again without doubles.
import { addDays, type Workout } from '@housekeeping/core';
import { afterEach, describe, expect, it } from 'vitest';

import { createEngine, stopBackend, type Engine } from './backend';
import { fakeEnvironment, withBackend, type FakeEnvironment } from './backend-test-helpers';
import { createActivitySeries } from './commands-activity-series';
import { switchHousehold } from './commands-household';
import { movePlanEntry, removePlanEntry } from './commands-plan';
import {
  copyPlan,
  newTrainingPlan,
  nextTimePlan,
  planOnDays,
  undoPlannedDays,
  type DaysPlan,
} from './commands-plan-days';
import { addTrainingPartner } from './commands-together';
import { addTrainingEntry, changeTraining, planTraining } from './commands-training';
import { createMemoryStorage } from './storage';
import { getData, getState } from './store';
import { TransportError } from './transport';

const fx = withBackend();

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SPORT = uuid(1);
const OTHER = uuid(2);
const ENRICO = uuid(21);
const NADJA = uuid(22);
const STRANGER = uuid(23);
const GYM = uuid(30);
const EVENING = uuid(40);

interface Device {
  engine: Engine;
  environment: FakeEnvironment;
}
const devices: Device[] = [];
afterEach(() => {
  for (const device of devices.splice(0)) device.engine.stop();
});

const slots = { meal_slots: [{ id: EVENING, name: 'Abend', sort: 0 }] };
async function start(options: { nadja?: boolean; other?: boolean } = {}) {
  fx.server.addProfile({ id: ENRICO, name: 'Enrico', email: 'enrico@sport.example' });
  fx.server.addProfile({ id: NADJA, name: 'Nadja', email: 'nadja@sport.example' });
  fx.server.addProfile({ id: STRANGER, name: 'Fremd', email: 'fremd@sport.example' });
  fx.server.addHousehold({ id: SPORT, name: 'Sport', ...slots }, [ENRICO, NADJA]);
  if (options.other) {
    fx.server.addHousehold(
      { id: OTHER, name: 'Zweit', meal_slots: [{ id: uuid(41), name: 'Abend', sort: 0 }] },
      [ENRICO],
    );
  }
  fx.server.insertRows(SPORT, {
    activities: [
      { id: GYM, name: 'Gym', name_key: 'gym', sport_keys: ['strength'], remembered: true },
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
  if (options.other) switchHousehold(SPORT);
  await fx.settle();
}

const day = (offset: number) => addDays(getState().today, offset);
const EXERCISES = [
  {
    id: uuid(501),
    name: 'Bankdrücken',
    sets: [
      { id: uuid(511), reps: 8, weightKg: 60 },
      { id: uuid(512), reps: 8, weightKg: 60 },
    ],
  },
];
const push = (memberIds = [ENRICO]): DaysPlan =>
  newTrainingPlan({ sportKey: 'strength', name: 'Push A', memberIds, exercises: EXERCISES });
const AT_GYM = { activityId: GYM };
const EIGHT = [2, 6, 9, 13, 16, 20, 23, 27];
const newDays = (offsets: readonly number[] = EIGHT) =>
  offsets.map((offset) => ({ date: day(offset), startsAt: '18:00' }) as const);

/** Runs a command that waits for the server, while time goes on. */
async function during<T>(run: Promise<T>): Promise<T> {
  let done = false;
  const guarded = run.finally(() => {
    done = true;
  });
  guarded.catch(() => undefined);
  for (let round = 0; round < 20 && !done; round += 1) await fx.settle();
  return guarded;
}
const plans = () => fx.server.rows(SPORT, 'workouts');
const termine = () => fx.server.rows(SPORT, 'meal_plan_entries');
const shown = (id: string) => getData().workouts.find((workout) => workout.id === id);
const ticked = (workout: Workout): Workout => ({
  ...workout,
  exercises: workout.exercises.map((exercise) => ({
    ...exercise,
    sets: exercise.sets.map((set) => ({ ...set, doneAt: new Date().toISOString() })),
  })),
});

describe('REQ-004: everything at once', () => {
  it('AC-015: eight plans with the sets of the Vorlage, each at a Termin of its day, one call for the Termine', async () => {
    await start();
    fx.clearCalls();
    const result = await during(planOnDays(newDays(), push(), AT_GYM));
    await fx.settle();
    expect(result.missing).toEqual([]);
    expect(fx.calls.filter((call) => call.fn === 'applyChanges')).toHaveLength(1);
    expect(plans()).toHaveLength(8);
    for (const row of plans()) {
      const termin = fx.server.row(SPORT, 'meal_plan_entries', String(row.plan_entry_id));
      expect(termin).toMatchObject({ date: row.date, activity_id: GYM, starts_at: '18:00:00' });
    }
    const [first] = result.planned;
    expect(first?.created[0]).toMatchObject({ status: 'planned', name: 'Push A' });
    expect(first?.created[0]?.exercises[0]?.sets).toMatchObject([
      { reps: 8, weightKg: 60 },
      { reps: 8, weightKg: 60 },
    ]);
    const ids = result.planned.flatMap(({ created }) =>
      created.flatMap(({ exercises }) => exercises.map(({ id }) => id)),
    );
    expect(new Set(ids).size).toBe(8);
  });

  it('AC-009, AC-015: a Termin that is there is used, also one of a series', async () => {
    await start();
    const { link, entryId } = await during(
      addTrainingEntry({ date: day(2), activityId: GYM, eaterIds: [ENRICO] }),
    );
    const seriesId = createActivitySeries({
      activityId: GYM,
      rule: { type: 'weekly', every: 1, weekdays: [1, 2, 3, 4, 5, 6, 7] },
      startsOn: day(5),
      slotId: EVENING,
      eaterIds: [],
      guests: 0,
    });
    await fx.settle();
    const at = { planEntryId: null, seriesId, occurrenceDate: day(6) };
    const result = await during(
      planOnDays(
        [
          { date: day(2), link },
          { date: day(6), link: at },
        ],
        push(),
      ),
    );
    await fx.settle();
    expect(result.planned.map(({ entryId: made }) => made)).toEqual([undefined, undefined]);
    expect(termine()).toHaveLength(1);
    expect(plans()).toMatchObject([
      { plan_entry_id: entryId },
      { series_id: seriesId, occurrence_date: day(6) },
    ]);
  });

  it('AC-016: together every day has a pair and both are „dabei“', async () => {
    await start();
    const result = await during(planOnDays(newDays([2, 6]), push([ENRICO, NADJA]), AT_GYM));
    await fx.settle();
    expect(plans()).toHaveLength(4);
    for (const { created } of result.planned) {
      expect(created.map(({ memberId }) => memberId)).toEqual([ENRICO, NADJA]);
      expect(created[1]?.groupId).toBe(created[0]?.id);
      expect(created[1]?.planEntryId).toBe(created[0]?.planEntryId);
    }
    expect(termine()[0]?.eater_ids).toEqual([ENRICO, NADJA]);
  });

  it('AC-016: where mine is there already only Nadja joins, and „Rückgängig“ leaves mine', async () => {
    await start();
    const single = await during(planOnDays(newDays([2]), push(), AT_GYM));
    const mine = single.planned[0]!.created[0]!;
    await fx.settle();
    const link = {
      planEntryId: mine.planEntryId,
      seriesId: null,
      occurrenceDate: null,
    };
    const result = await during(
      planOnDays([{ date: day(2), link }, ...newDays([6])], push([ENRICO, NADJA]), AT_GYM),
    );
    await fx.settle();
    expect(result.planned.map(({ created }) => created.length)).toEqual([1, 2]);
    expect(plans()).toHaveLength(4);
    expect(await during(undoPlannedDays(result.planned))).toBe(0);
    await fx.settle();
    expect(plans().map(({ id }) => id)).toEqual([mine.id]);
    expect(termine()).toHaveLength(1);
  });

  it('AC-016: her other training of the day is linked, „Rückgängig“ only takes the link', async () => {
    await start();
    const link = (
      await during(addTrainingEntry({ date: day(2), activityId: GYM, eaterIds: [NADJA] }))
    ).link;
    const hers = planTraining({
      sportKey: 'strength',
      name: 'Beine',
      date: day(2),
      memberId: NADJA,
      link,
    });
    const mine = planTraining({
      sportKey: 'strength',
      name: 'Push A',
      date: day(2),
      memberId: ENRICO,
      link,
    });
    await fx.settle();
    const result = await during(planOnDays([{ date: day(2), link }], push([ENRICO, NADJA])));
    await fx.settle();
    expect(result.planned[0]?.created).toEqual([]);
    expect(shown(mine.id)?.groupId).toBe(hers.id);
    await during(undoPlannedDays(result.planned));
    await fx.settle();
    expect(shown(mine.id)?.groupId).toBe(mine.id);
    expect(plans()).toHaveLength(2);
  });

  it('AC-019: „Nächstes Mal planen“ and „kopieren“ on several days are the copies of a single one', async () => {
    await start();
    const source = planTraining({
      sportKey: 'strength',
      name: 'Push A',
      date: day(0),
      memberId: ENRICO,
      exercises: EXERCISES,
    });
    changeTraining(source.id, ticked);
    const hers = addTrainingPartner(source.id, NADJA);
    await fx.settle();
    const next = await during(
      planOnDays(newDays([7, 14]), nextTimePlan([source.id, hers.id]), AT_GYM),
    );
    expect(next.planned.map(({ created }) => created.length)).toEqual([2, 2]);
    expect(next.planned[1]?.created[1]?.groupId).toBe(next.planned[1]?.created[0]?.id);
    expect(next.planned[0]?.created[0]?.exercises[0]?.sets[0]?.doneAt).toBeUndefined();
    const copies = await during(
      planOnDays(newDays([8, 15]), copyPlan(shown(source.id)!, NADJA), AT_GYM),
    );
    expect(copies.planned.map(({ created }) => created[0]?.memberId)).toEqual([NADJA, NADJA]);
    expect(copies.planned[0]?.created[0]?.copiedFromId).toBe(source.id);
  });
});

describe('REQ-004: one „Rückgängig“', () => {
  it('AC-017: all plans and new Termine go, a used Termin stays', async () => {
    await start();
    const { link, entryId } = await during(
      addTrainingEntry({ date: day(2), activityId: GYM, eaterIds: [ENRICO] }),
    );
    await fx.settle();
    const result = await during(
      planOnDays([{ date: day(2), link }, ...newDays([6, 9])], push(), AT_GYM),
    );
    // Also right away, before the server has the trainings.
    expect(await during(undoPlannedDays(result.planned))).toBe(0);
    await fx.settle();
    expect(plans()).toHaveLength(0);
    expect(termine().map(({ id }) => id)).toEqual([entryId]);
  });

  it.each([20, 21, 40])(
    'AC-017: all %i new Termine go, past what one change may delete',
    async (count) => {
      await start();
      const offsets = Array.from({ length: count }, (_, index) => index + 1);
      const result = await during(planOnDays(newDays(offsets), push(), AT_GYM));
      await fx.settle();
      expect([plans().length, termine().length]).toEqual([count, count]);
      expect(await during(undoPlannedDays(result.planned))).toBe(0);
      await fx.settle();
      expect([plans().length, termine().length]).toEqual([0, 0]);
    },
  );

  it('AC-017: refused Termine reject, and a second try takes them', async () => {
    await start();
    const result = await during(planOnDays(newDays([2, 6]), push(), AT_GYM));
    await fx.settle();
    fx.server.failNext('apply_changes', new TransportError('permanent', '23503', 409));
    await expect(during(undoPlannedDays(result.planned))).rejects.toThrow();
    await fx.settle();
    expect(termine()).toHaveLength(2);
    expect(await during(undoPlannedDays(result.planned))).toBe(0);
    await fx.settle();
    expect([plans().length, termine().length]).toEqual([0, 0]);
  });

  it('AC-018: what Nadja trained, changed or moved meanwhile stays with its Termin', async () => {
    await start({ nadja: true });
    const result = await during(planOnDays(newDays([0, 6, 9, 13]), push([ENRICO, NADJA]), AT_GYM));
    await fx.settle();
    const [today, second, third] = result.planned;
    changeTraining(today!.created[1]!.id, ticked);
    changeTraining(second!.created[1]!.id, (workout) => ({ ...workout, note: 'Knie' }));
    movePlanEntry(third!.entryId!, day(10));
    await fx.settle();
    // Third day: both plans moved with the Termin.
    expect(await during(undoPlannedDays(result.planned))).toBe(4);
    await fx.settle();
    expect(plans().map(({ id }) => id)).toEqual(
      expect.arrayContaining([
        today!.created[1]!.id,
        second!.created[1]!.id,
        ...third!.created.map(({ id }) => id),
      ]),
    );
    expect(plans()).toHaveLength(4);
    expect(termine()).toHaveLength(3);
  });

  it('AC-018: what Nadja did and this device does not know yet stays too', async () => {
    await start();
    const result = await during(planOnDays(newDays([2, 6]), push([ENRICO, NADJA]), AT_GYM));
    await fx.settle();
    const hers = result.planned[0]!.created[1]!;
    const row = fx.server.row(SPORT, 'workouts', hers.id)!;
    fx.server.insertRows(SPORT, {
      workouts: [{ ...row, note: 'Knie', updated_by: NADJA, edited_at: new Date().toISOString() }],
    });
    expect(shown(hers.id)?.note).toBeNull();
    expect(await during(undoPlannedDays(result.planned))).toBe(1);
    await fx.settle();
    expect(plans().map(({ id }) => id)).toEqual([hers.id]);
    expect(termine().map(({ id }) => id)).toEqual([hers.planEntryId]);
  });

  it('AC-018: without the newest state nothing is undone', async () => {
    await start();
    const result = await during(planOnDays(newDays([2]), push(), AT_GYM));
    await fx.settle();
    fx.server.failNext('sync_pull', new TransportError('transient', 'server', 503));
    await expect(during(undoPlannedDays(result.planned))).rejects.toThrow('Kein Abgleich');
    await fx.settle();
    expect([plans().length, termine().length]).toEqual([1, 1]);
  });

  it('AC-018: something else at the Termin keeps it', async () => {
    await start();
    const result = await during(planOnDays(newDays([2, 6]), push(), AT_GYM));
    const link = {
      planEntryId: result.planned[0]!.entryId!,
      seriesId: null,
      occurrenceDate: null,
    };
    const hers = planTraining({
      sportKey: 'strength',
      name: 'Beine',
      date: day(2),
      memberId: NADJA,
      link,
    });
    await fx.settle();
    expect(await during(undoPlannedDays(result.planned))).toBe(0);
    await fx.settle();
    expect(plans().map(({ id }) => id)).toEqual([hers.id]);
    expect(termine().map(({ id }) => id)).toEqual([link.planEntryId]);
  });

  it('AC-027: offline nothing is undone', async () => {
    await start();
    const result = await during(planOnDays(newDays([2]), push(), AT_GYM));
    await fx.settle();
    fx.environment.setOnline(false);
    await expect(undoPlannedDays(result.planned)).rejects.toThrow('Offline');
    expect(getData().workouts).toHaveLength(1);
  });
});

describe('REQ-005: what does not work', () => {
  it('AC-021: refused Termine: nothing is planned, neither at a Termin that is there', async () => {
    await start();
    const { link } = await during(
      addTrainingEntry({ date: day(2), activityId: GYM, eaterIds: [ENRICO] }),
    );
    await fx.settle();
    fx.server.failNext('apply_changes', new TransportError('permanent', '23503', 409));
    await expect(
      during(planOnDays([{ date: day(2), link }, ...newDays([6])], push(), AT_GYM)),
    ).rejects.toThrow();
    await fx.settle();
    expect(getData().workouts).toHaveLength(0);
    expect(getData().planEntries).toHaveLength(1);
  });

  it('AC-022: a Termin that is gone is missing; again plans only it, „Rückgängig“ takes both rounds', async () => {
    await start();
    const { link, entryId } = await during(
      addTrainingEntry({ date: day(2), activityId: GYM, eaterIds: [ENRICO] }),
    );
    await fx.settle();
    removePlanEntry(entryId);
    const first = await during(
      planOnDays([{ date: day(2), link }, ...newDays([6, 9])], push(), AT_GYM),
    );
    expect(first.missing).toEqual([day(2)]);
    expect(first.planned).toHaveLength(2);
    const second = await during(planOnDays(newDays([2, 6, 9]), push(), AT_GYM));
    await fx.settle();
    expect(second.planned.map(({ date }) => date)).toEqual([day(2)]);
    expect(plans()).toHaveLength(3);
    await during(undoPlannedDays([...first.planned, ...second.planned]));
    await fx.settle();
    expect([plans(), termine()]).toEqual([[], []]);
  });

  it('AC-022: a source deleted elsewhere writes no Termin', async () => {
    await start();
    const source = planTraining({
      sportKey: 'strength',
      name: 'Push A',
      date: day(0),
      memberId: ENRICO,
    });
    await fx.settle();
    const [next, copy] = [nextTimePlan([source.id]), copyPlan(source, NADJA)];
    fx.server.deleteRow(SPORT, 'workouts', source.id);
    for (const plan of [next, copy]) {
      await expect(during(planOnDays(newDays([2, 6]), plan, AT_GYM))).rejects.toThrow(
        'gibt es nicht mehr',
      );
    }
    await fx.settle();
    expect([plans(), termine()]).toEqual([[], []]);
  });

  it('AC-022: a day that fails halfway leaves neither a plan nor its Termin', async () => {
    await start();
    const plan = push();
    const half: DaysPlan = {
      ...plan,
      make: (date, link) => {
        const made = plan.make(date, link);
        if (date === day(6)) throw new Error('halb');
        return made;
      },
    };
    const result = await during(planOnDays(newDays([2, 6]), half, AT_GYM));
    await fx.settle();
    expect(result.missing).toEqual([day(6)]);
    expect([plans(), termine()]).toMatchObject([[{ date: day(2) }], [{ date: day(2) }]]);
  });

  it('AC-023: the answer got lost but the Termine arrived: one plan each, no doubles', async () => {
    await start();
    fx.server.failNext('apply_changes', new TransportError('transient', 'network'), {
      afterApply: true,
    });
    const result = await during(planOnDays(newDays([2, 6]), push(), AT_GYM));
    await fx.settle();
    expect(result.planned).toHaveLength(2);
    expect(termine()).toHaveLength(2);
    expect(plans()).toHaveLength(2);
  });

  it('AC-023: the Termine never arrived: nothing is planned', async () => {
    await start();
    fx.server.failNext('apply_changes', new TransportError('transient', 'network'));
    await expect(during(planOnDays(newDays([2, 6]), push(), AT_GYM))).rejects.toThrow();
    await fx.settle();
    expect([plans(), termine(), getData().workouts]).toEqual([[], [], []]);
  });

  it('AC-024: a day given twice or planned already makes no second plan or Termin', async () => {
    await start();
    await during(planOnDays([...newDays([2]), ...newDays([2])], push(), AT_GYM));
    await fx.settle();
    const again = await during(planOnDays(newDays([2]), push(), AT_GYM));
    await fx.settle();
    expect(again).toEqual({ planned: [], missing: [] });
    expect([plans().length, termine().length]).toEqual([1, 1]);
  });

  it('spec 0230: a pair Nadja planned this very moment is not made twice', async () => {
    await start();
    const first = await during(planOnDays(newDays([2]), push([ENRICO, NADJA]), AT_GYM));
    await fx.settle();
    const [termin] = termine();
    const pair = plans();
    await during(undoPlannedDays(first.planned));
    await fx.settle();
    // The same pair from the other device: on the server, not yet on this one.
    const entryId = uuid(700);
    fx.server.insertRows(SPORT, {
      meal_plan_entries: [{ ...termin, id: entryId }],
      workouts: pair.map((row, index) => ({
        ...row,
        id: uuid(701 + index),
        plan_entry_id: entryId,
        group_id: index === 0 ? null : uuid(701),
      })),
    });
    expect(getData().workouts).toHaveLength(0);
    const again = await during(planOnDays(newDays([2]), push([ENRICO, NADJA]), AT_GYM));
    expect(again.planned).toEqual([]);
    await fx.settle();
    expect([plans().length, termine().length]).toEqual([2, 1]);
  });

  it('AC-025: a stranger, a day out of range, too many days: nothing is written', async () => {
    await start();
    const refused = async (
      days: Parameters<typeof planOnDays>[0],
      plan: DaysPlan,
      text: string,
    ) => {
      await expect(planOnDays(days, plan, AT_GYM)).rejects.toThrow(text);
    };
    await refused(newDays([2]), push([STRANGER]), 'gehört nicht zum Haushalt');
    await refused(newDays([2]), push([ENRICO, STRANGER]), 'gehört nicht zum Haushalt');
    await refused(newDays([2]), push([]), 'Für wen');
    await refused(newDays([2, -1]), push(), 'ab heute');
    await refused(newDays([2, 366]), push(), 'Höchstens ein Jahr');
    await refused(newDays(Array.from({ length: 41 }, (_, n) => n)), push(), 'Höchstens 40 Tage');
    await expect(planOnDays(newDays([2]), push())).rejects.toThrow('Wähl eine Aktivität');
    await expect(
      planOnDays(newDays([2]), push(), { newActivity: { name: 'Gym', sportKeys: [] } }),
    ).rejects.toThrow('Gibt es schon: Gym');
    await fx.settle();
    expect([plans(), termine(), getData().workouts]).toEqual([[], [], []]);
  });

  it('AC-025: another household opened meanwhile gets no training', async () => {
    await start({ other: true });
    const running = planOnDays(newDays([2, 6]), push(), AT_GYM);
    switchHousehold(OTHER);
    await expect(during(running)).rejects.toThrow('Haushalt wurde gewechselt');
    await fx.settle();
    expect(fx.server.rows(OTHER, 'workouts')).toHaveLength(0);
    expect(getData().workouts).toHaveLength(0);
  });

  it('AC-026: offline days with a Termin are planned and sent later; one without is refused', async () => {
    await start();
    const { link } = await during(
      addTrainingEntry({ date: day(2), activityId: GYM, eaterIds: [ENRICO] }),
    );
    await fx.settle();
    fx.environment.setOnline(false);
    await expect(
      planOnDays([{ date: day(2), link }, ...newDays([6])], push(), AT_GYM),
    ).rejects.toThrow('Offline');
    expect(getData().workouts).toHaveLength(0);
    const result = await during(planOnDays([{ date: day(2), link }], push([ENRICO, NADJA])));
    expect(result.planned).toHaveLength(1);
    expect(plans()).toHaveLength(0);
    fx.environment.setOnline(true);
    await fx.settle();
    expect(plans()).toHaveLength(2);
  });

  it('signed out: nothing is planned', async () => {
    await start();
    const [days, plan] = [newDays([2]), push()];
    await stopBackend();
    await expect(planOnDays(days, plan, AT_GYM)).rejects.toThrow();
    expect(plans()).toHaveLength(0);
  });
});
