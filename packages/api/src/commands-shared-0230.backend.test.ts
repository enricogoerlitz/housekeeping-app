// Spec 0230: a start opens the shared training that is there; two pairs that came into being without
// network stay as they are; who deleted a training on another device; a partner taken in afterwards.
// Two real engines against the fake server, each with its own network.
import {
  laterEditedAt,
  otherSharedTrainings,
  readCaptureLocally,
  type Workout,
  type WorkoutSet,
} from '@housekeeping/core';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createEngine, type Engine } from './backend';
import {
  fakeEnvironment,
  recordCalls,
  withBackend,
  type Call,
  type FakeEnvironment,
} from './backend-test-helpers';
import { enterCaptureParts } from './capture';
import {
  addEveryoneToTraining,
  addTrainingPartner,
  copyTraining,
  sharedTrainingToOpen,
} from './commands-together';
import { changeTraining, planTraining } from './commands-training';
import { createMemoryStorage, type Storage } from './storage';
import { getData, getState } from './store';
import { TransportError, type Transport } from './transport';

const fx = withBackend();

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SPORT = uuid(1);
const TERMIN = uuid(2);
const ENRICO = uuid(21);
const NADJA = uuid(22);
/** Enrico's pair (his id leads, the smaller one) and Nadja's. */
const [E1, N1, N2, E2] = [uuid(101), uuid(102), uuid(201), uuid(202)];
const TODAY = '2026-11-20';

const open = (n: number, reps = 10): WorkoutSet => ({ id: uuid(n), reps, weightKg: 30 });
const done = (n: number, reps = 10): WorkoutSet => ({
  ...open(n, reps),
  doneAt: '2026-11-20T10:00:00.000Z',
});
const training = (id: string, memberId: string, more: Partial<Workout> = {}): Workout => ({
  id,
  householdId: SPORT,
  memberId,
  sportKey: 'strength',
  name: 'F0230 Push',
  date: TODAY,
  status: 'planned',
  durationS: null,
  note: null,
  capture: null,
  exercises: [
    { id: uuid(Number(id.slice(-4)) * 10), name: 'Bank', logType: 'weight_reps', sets: [] },
  ],
  editedAt: new Date().toISOString(),
  updatedBy: null,
  planEntryId: TERMIN,
  seriesId: null,
  occurrenceDate: null,
  track: null,
  routes: [],
  ...more,
});

interface Device {
  engine: Engine;
  environment: FakeEnvironment;
  storage: Storage;
  said: string[];
  calls: Call[];
}
const devices: Device[] = [];
afterEach(() => {
  for (const device of devices.splice(0)) device.engine.stop();
});

function seed() {
  fx.server.addProfile({ id: ENRICO, name: 'Enrico', email: 'enrico@sport.example' });
  fx.server.addProfile({ id: NADJA, name: 'Nadja', email: 'nadja@sport.example' });
  fx.server.addHousehold({ id: SPORT, name: 'Sport' }, [ENRICO, NADJA]);
  fx.server.insertRows(SPORT, {
    meal_plan_entries: [{ id: TERMIN, date: TODAY, kind: 'text', title: 'Gym', slot_id: null }],
  });
}

async function device(
  userId: string,
  options: { storage?: Storage; wrap?: (inner: Transport) => Transport } = {},
): Promise<Device> {
  const environment = fakeEnvironment();
  const storage = options.storage ?? createMemoryStorage();
  const said: string[] = [];
  const inner = fx.server.transport(userId);
  const { transport, calls } = recordCalls(options.wrap ? options.wrap(inner) : inner);
  const engine = createEngine({
    transport,
    storage,
    userId,
    environment,
    onWriteRejected: (message) => said.push(message),
  });
  const made = { engine, environment, storage, said, calls };
  devices.push(made);
  await engine.start();
  await fx.settle(engine);
  return made;
}

const shown = (on: Device) => on.engine.getState()?.households[SPORT]?.workouts ?? [];
const save = (on: Device, workout: Workout) =>
  on.engine.enqueueStoreAction({ kind: 'saveWorkout', householdId: SPORT, workout });
/** As `changeTraining`: builds on what this device shows. */
function change(on: Device, id: string, edit: (workout: Workout) => Workout) {
  const current = shown(on).find((workout) => workout.id === id);
  if (!current) throw new Error(`fixture: ${id}`);
  const editedAt = laterEditedAt(new Date().toISOString(), current.editedAt);
  save(on, { ...edit(current), editedAt });
}
const tick =
  (...sets: WorkoutSet[]) =>
  (workout: Workout): Workout => ({
    ...workout,
    status: 'done',
    exercises: workout.exercises.map((exercise, index) =>
      index === 0 ? { ...exercise, sets: [...exercise.sets, ...sets] } : exercise,
    ),
  });
const all = async () => {
  await fx.settle(...devices.map(({ engine }) => engine));
  await fx.settle(...devices.map(({ engine }) => engine));
};
const offline = (on: Device) => on.environment.setOnline(false);
async function online(on: Device) {
  on.environment.setOnline(true);
  await all();
}
/** „Gemeinsam“ on each device. */
const startEnrico = (on: Device, [mine, hers] = [E1, N1]) => {
  save(on, training(mine, ENRICO));
  save(on, training(hers, NADJA, { groupId: mine }));
};
const startNadja = (on: Device, [mine, his] = [N2, E2]) => {
  save(on, training(mine, NADJA));
  save(on, training(his, ENRICO, { groupId: mine }));
};
/** The ticked set numbers per person, on the server and on every device alike. */
function ticked(): Record<string, number[]> {
  const of = (
    workouts: readonly { memberId: string | null; exercises: Workout['exercises'] }[],
  ) => {
    const found: Record<string, number[]> = {};
    for (const { memberId, exercises } of workouts) {
      const name = memberId === ENRICO ? 'enrico' : 'nadja';
      const sets = exercises.flatMap((item) => item.sets.filter((set) => set.doneAt));
      found[name] = [...(found[name] ?? []), ...sets.map((set) => Number(set.id.slice(-4)))].sort();
    }
    return found;
  };
  const rows = fx.server.rows(SPORT, 'workouts') as unknown as {
    member_id: string;
    exercises: Workout['exercises'];
  }[];
  const onServer = of(rows.map((row) => ({ memberId: row.member_id, exercises: row.exercises })));
  for (const on of devices) expect(of(shown(on))).toEqual(onServer);
  return onServer;
}
const ids = () =>
  fx.server
    .rows(SPORT, 'workouts')
    .map((row) => row.id)
    .sort();

describe('REQ-002: two pairs stay two, and nothing is lost', () => {
  it('AC-005: both offline: each pair with its sets on both devices, changed by nobody', async () => {
    seed();
    const [enrico, nadja] = [await device(ENRICO), await device(NADJA)];
    offline(enrico);
    offline(nadja);
    startEnrico(enrico);
    startNadja(nadja);
    change(enrico, E1, tick(done(1), done(2)));
    change(nadja, N2, tick(done(3)));
    change(nadja, E2, tick(done(4)));
    await online(enrico);
    await online(nadja);
    expect(ids()).toEqual([E1, N1, N2, E2].sort());
    expect(ticked()).toEqual({ enrico: [1, 2, 4], nadja: [3] });
    expect([...enrico.said, ...nadja.said]).toEqual([]);
    for (const on of [enrico, nadja]) {
      const mine = shown(on).find((workout) => workout.id === E1)!;
      expect(otherSharedTrainings(mine, shown(on)).map((workout) => workout.id)).toEqual([E2]);
    }
  });
});

describe('REQ-005: who deleted it', () => {
  it('AC-017, AC-020: known on the other device, not for a deletion of the own one', async () => {
    seed();
    const [enrico, nadja] = [await device(ENRICO), await device(NADJA)];
    startEnrico(enrico);
    await all();
    expect(nadja.engine.goneWorkout(N1)).toBeUndefined();
    const editedAt = new Date().toISOString();
    enrico.engine.enqueueStoreAction({
      kind: 'deleteWorkout',
      householdId: SPORT,
      id: N1,
      editedAt,
    });
    // At the moment it leaves the own device nothing was heard from elsewhere.
    expect(shown(enrico).map((workout) => workout.id)).toEqual([E1]);
    expect(enrico.engine.goneWorkout(N1)).toBeUndefined();
    await all();
    expect(nadja.engine.goneWorkout(N1)).toEqual({ by: ENRICO });
  });
});

describe('REQ-001: „Gemeinsam“ opens what is there', () => {
  const link = { planEntryId: TERMIN, seriesId: null, occurrenceDate: null };
  const at = { date: TODAY, sportKey: 'strength' };

  it('AC-001: at the same Termin, offline too', async () => {
    seed();
    await fx.startAs(ENRICO);
    expect(await sharedTrainingToOpen({ ...at, link })).toBeUndefined();
    const nadja = await device(NADJA);
    startNadja(nadja);
    await all();
    fx.environment.setOnline(false);
    expect(await sharedTrainingToOpen({ ...at, link })).toEqual({ id: E2, startedBy: NADJA });
  });

  it('AC-002: for a new Termin one that came since, also one this device has not heard of', async () => {
    seed();
    await fx.startAs(ENRICO);
    const mine = planTraining({ ...at, name: null, memberId: ENRICO, link });
    addEveryoneToTraining(mine.id);
    await fx.settle();
    const known = new Set(getData().workouts.map((workout) => workout.id));
    expect(await sharedTrainingToOpen({ ...at, known })).toBeUndefined();
    const transport = fx.server.transport(NADJA);
    await transport.saveWorkout(SPORT, training(N2, NADJA), false, null);
    await transport.saveWorkout(SPORT, training(E2, ENRICO, { groupId: N2 }), false, null);
    const found = sharedTrainingToOpen({ ...at, known });
    await vi.advanceTimersByTimeAsync(2000);
    expect((await found)?.id).toBe(E2);
    expect(getState().currentMemberId).toBe(ENRICO);
  });
});

describe('REQ-007: the pair stands on two days', () => {
  it('AC-025: the Mitschrift never enters for Nadja as a plan on her other day', async () => {
    seed();
    await fx.startAs(ENRICO);
    const link = { planEntryId: TERMIN, seriesId: null, occurrenceDate: null };
    const mine = planTraining({
      date: TODAY,
      sportKey: 'strength',
      name: 'Push',
      memberId: ENRICO,
      link,
    });
    const hers = addTrainingPartner(mine.id, NADJA);
    changeTraining(hers.id, (workout) => ({ ...workout, date: '2026-11-24' }));
    const line = 'Bank 8x30';
    const reading = readCaptureLocally([line], [], hers.exercises, {
      form: 'exercises',
      sportKey: 'strength',
    }).reading;
    const enter = (memberId: string) => enterCaptureParts(mine.id, [{ memberId, reading }], null);
    expect(() => enter(NADJA)).toThrow('Nadjas Training ist am Di 24.11. – trag es dort ein');
    expect(getData().workouts.find((workout) => workout.id === hers.id)?.exercises).toEqual([]);
    expect(enter(ENRICO)?.entered).toHaveLength(1);
  });
});

describe('REQ-006: Nadja afterwards', () => {
  it('AC-021: on a day gone by, with her values from before it, open', async () => {
    seed();
    const bank = (n: number, weightKg: number) => [
      {
        id: uuid(n),
        name: 'Bank',
        logType: 'weight_reps' as const,
        sets: [{ ...done(n + 1, 8), weightKg }],
      },
    ];
    const row = (id: string, member: string, date: string, exercises: Workout['exercises']) => ({
      id,
      member_id: member,
      sport_key: 'strength',
      name: 'Push',
      date,
      status: 'done',
      exercises,
      edited_at: `${date}T19:00:00.000Z`,
    });
    fx.server.insertRows(SPORT, {
      workouts: [
        row(uuid(301), NADJA, '2026-11-12', bank(3010, 25)),
        row(uuid(302), NADJA, '2026-11-19', bank(3020, 40)),
        row(uuid(303), ENRICO, '2026-11-18', bank(3030, 80)),
      ],
    });
    await fx.startAs(ENRICO);
    const hers = addTrainingPartner(uuid(303), NADJA);
    expect(hers).toMatchObject({ date: '2026-11-18', status: 'planned', groupId: uuid(303) });
    expect(hers.exercises[0]?.sets).toEqual([expect.objectContaining({ reps: 8, weightKg: 25 })]);
    expect(hers.exercises[0]?.sets[0]?.doneAt).toBeUndefined();
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', hers.id)).toMatchObject({ date: '2026-11-18' });
  });

  it('AC-022, AC-023: a copy on a day gone by; never for someone outside the household', async () => {
    seed();
    await fx.startAs(ENRICO);
    const plan = { sportKey: 'strength', name: 'Push' };
    const theirs = planTraining({ ...plan, date: '2026-11-18', memberId: NADJA });
    const copy = copyTraining(theirs.id, { date: '2026-11-17', start: false });
    expect(copy).toMatchObject({ memberId: ENRICO, date: '2026-11-17' });
    expect(() => addTrainingPartner(theirs.id, uuid(99))).toThrow(/nicht zum Haushalt/);
    const outside = { date: '2026-11-17', start: false, memberId: uuid(99) };
    expect(() => copyTraining(theirs.id, outside)).toThrow(/nicht zum Haushalt/);
  });
});
