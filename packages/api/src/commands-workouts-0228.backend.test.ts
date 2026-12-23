// Spec 0228: „Rückgängig“ after a deletion whose answer got lost, a training that cannot be merged
// for now does not hold up the rest of the offline queue, and nothing is written into the device
// storage after the sign-out.
import { laterEditedAt, type Workout, type WorkoutSet } from '@housekeeping/core';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createEngine, type Engine } from './backend';
import {
  fakeEnvironment,
  recordCalls,
  withBackend,
  type Call,
  type FakeEnvironment,
} from './backend-test-helpers';
import { createMemoryStorage, type Storage } from './storage';
import { TransportError, type Transport } from './transport';

const fx = withBackend();

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SPORT = uuid(1);
/** Only Nadja's. */
const HERS = uuid(2);
const ENRICO = uuid(21);
const NADJA = uuid(22);
const W = uuid(100);
const NEXT = uuid(101);
const set = (n: number, reps = 10): WorkoutSet => ({
  id: uuid(n),
  reps,
  weightKg: 30,
  doneAt: '2026-11-19T18:00:00.000Z',
});
const ROW = {
  id: W,
  member_id: NADJA,
  sport_key: 'strength',
  name: 'F0228 Kraft',
  date: '2026-11-19',
  status: 'done',
  duration_s: 3480,
  note: null,
  exercises: [
    { id: uuid(1001), name: 'Bankdrücken', sets: [set(11), set(12)] },
    { id: uuid(1002), name: 'Kniebeuge', sets: [set(21)] },
  ],
  edited_at: '2026-11-19T18:00:00.000Z',
  updated_by: NADJA,
};

interface Device {
  engine: Engine;
  environment: FakeEnvironment;
  storage: Storage;
  said: string[];
  calls: Call[];
}
const devices: Device[] = [];
afterEach(() => {
  for (const one of devices.splice(0)) one.engine.stop();
});

function seed() {
  fx.server.addProfile({ id: ENRICO, name: 'Enrico', email: 'enrico@sport.example' });
  fx.server.addProfile({ id: NADJA, name: 'Nadja', email: 'nadja@sport.example' });
  fx.server.addHousehold({ id: SPORT, name: 'Sport' }, [ENRICO, NADJA]);
  fx.server.addHousehold({ id: HERS, name: 'Nadjas' }, [NADJA]);
  fx.server.insertRows(SPORT, {
    workouts: [ROW],
    packing_items: [
      { id: 'zelt', list_bag_id: 'tasche', name: 'Zelt', sort: 0, packed: false, pack_seq: 0 },
    ],
  });
}

async function device(
  userId: string,
  options: { storage?: Storage; online?: boolean; wrap?: (inner: Transport) => Transport } = {},
): Promise<Device> {
  const environment = fakeEnvironment();
  if (options.online === false) environment.setOnline(false);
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
/** The app is closed: what hangs stays unanswered. */
function close(on: Device): void {
  on.engine.stop();
  devices.splice(devices.indexOf(on), 1);
}

const shown = (on: Device, id = W) =>
  on.engine.getState()?.households[SPORT]?.workouts.find((workout) => workout.id === id);
const mark = (on: Device, id = W) => on.engine.getState()?.households[SPORT]?.workoutSync[id];
const stored = (id = W) => fx.server.row(SPORT, 'workouts', id);
const now = () => new Date().toISOString();
const all = () => fx.settle(...devices.map(({ engine }) => engine));
const lostAnswer = () => new TransportError('transient', 'network', 0);

/** As `changeTraining`: the change builds on what this device shows. */
function change(on: Device, edit: (workout: Workout) => Workout): Workout {
  const current = shown(on);
  if (!current) throw new Error('fixture');
  const workout = { ...edit(current), editedAt: laterEditedAt(now(), current.editedAt) };
  on.engine.enqueueStoreAction({ kind: 'saveWorkout', householdId: SPORT, workout });
  return workout;
}
const reps = (setId: number, value: number) => (workout: Workout) => ({
  ...workout,
  exercises: workout.exercises.map((exercise) => ({
    ...exercise,
    sets: exercise.sets.map((one) => (one.id === uuid(setId) ? { ...one, reps: value } : one)),
  })),
});
/** As `deleteWorkout`: returns the training for „Rückgängig“. */
function remove(on: Device): Workout {
  const workout = shown(on);
  if (!workout) throw new Error('fixture');
  on.engine.enqueueStoreAction({
    kind: 'deleteWorkout',
    householdId: SPORT,
    id: W,
    editedAt: laterEditedAt(now(), workout.editedAt),
  });
  return workout;
}
/** As `restoreWorkout`. */
function undo(on: Device, workout: Workout): void {
  on.engine.enqueueStoreAction({
    kind: 'saveWorkout',
    householdId: SPORT,
    restore: true,
    workout: { ...workout, editedAt: laterEditedAt(now(), workout.editedAt) },
  });
}
/** „reps“ per set id, on the server and on every device alike. */
function sets(): Record<number, number | undefined> {
  const of = (exercises: Workout['exercises']) =>
    Object.fromEntries(
      exercises.flatMap((item) => item.sets.map((one) => [Number(one.id.slice(-4)), one.reps])),
    );
  const onServer = of((stored()?.exercises ?? []) as Workout['exercises']);
  for (const on of devices) expect(of(shown(on)?.exercises ?? [])).toEqual(onServer);
  return onServer;
}

describe('REQ-001: „Rückgängig“ after a deletion whose answer got lost', () => {
  it('AC-001: the deletion arrived, only its answer did not: the training is back everywhere', async () => {
    seed();
    const [nadja, enrico] = [await device(NADJA), await device(ENRICO)];
    fx.server.failNext('delete_workout', lostAnswer(), { afterApply: true });
    const deleted = remove(nadja);
    await vi.advanceTimersByTimeAsync(0);
    expect(stored()).toBeUndefined();
    undo(nadja, deleted);
    await vi.advanceTimersByTimeAsync(10_000);
    await all();
    expect(sets()).toEqual({ 11: 10, 12: 10, 21: 10 });
    expect(shown(enrico)?.name).toBe('F0228 Kraft');
    expect(mark(nadja)).toBeUndefined();
    expect(nadja.said).toEqual([]);
  });

  it('AC-002: the app closed before the answer came: back after the next start', async () => {
    seed();
    let hang = true;
    const nadja = await device(NADJA, {
      wrap: (inner) => ({
        ...inner,
        deleteWorkout: async (...args) => {
          const answer = await inner.deleteWorkout(...args);
          return hang ? new Promise<never>(() => undefined) : answer;
        },
      }),
    });
    const deleted = remove(nadja);
    await vi.advanceTimersByTimeAsync(0);
    undo(nadja, deleted);
    await vi.advanceTimersByTimeAsync(0);
    close(nadja);
    hang = false;
    const again = await device(NADJA, { storage: nadja.storage });
    await vi.advanceTimersByTimeAsync(10_000);
    await all();
    expect(sets()).toEqual({ 11: 10, 12: 10, 21: 10 });
    expect(again.said).toEqual([]);
  });

  it('AC-003: the deletion never arrived and Enrico changed a set meanwhile: his set stays', async () => {
    seed();
    const [nadja, enrico] = [await device(NADJA), await device(ENRICO)];
    fx.server.failNext('delete_workout', lostAnswer());
    const deleted = remove(nadja);
    await vi.advanceTimersByTimeAsync(0);
    change(enrico, reps(21, 12));
    undo(nadja, deleted);
    await vi.advanceTimersByTimeAsync(10_000);
    await all();
    expect(sets()).toEqual({ 11: 10, 12: 10, 21: 12 });
    expect([...nadja.said, ...enrico.said]).toEqual([]);
  });

  it('AC-004: deleted, taken back, deleted and taken back again, no answer in between', async () => {
    seed();
    const nadja = await device(NADJA);
    fx.server.failNext('delete_workout', lostAnswer(), { afterApply: true });
    const deleted = remove(nadja);
    await vi.advanceTimersByTimeAsync(0);
    nadja.environment.setOnline(false);
    undo(nadja, deleted);
    undo(nadja, remove(nadja));
    nadja.environment.setOnline(true);
    await vi.advanceTimersByTimeAsync(10_000);
    await all();
    expect(sets()).toEqual({ 11: 10, 12: 10, 21: 10 });
    expect(nadja.said).toEqual([]);
  });

  it('AC-005: a deletion that never left the device brings nothing back that Enrico deleted', async () => {
    seed();
    const [nadja, enrico] = [await device(NADJA), await device(ENRICO)];
    nadja.environment.setOnline(false);
    undo(nadja, remove(nadja));
    remove(enrico);
    await all();
    nadja.environment.setOnline(true);
    await all();
    expect(stored()).toBeUndefined();
    expect(shown(nadja)).toBeUndefined();
    expect(nadja.said).toHaveLength(1);
  });
});

describe('REQ-002: a training that cannot be merged now holds up nothing', () => {
  let broken = false;
  let saves: string[] = [];
  const wrap = (inner: Transport): Transport => ({
    ...inner,
    syncPull: async (...args) => {
      if (broken) throw new TransportError('transient', 'http_500', 500);
      return inner.syncPull(...args);
    },
    saveWorkout: async (...args) => {
      saves.push(args[1].id);
      return inner.saveWorkout(...args);
    },
  });
  afterEach(() => {
    broken = false;
    saves = [];
  });

  /** Nadja changed W offline, Enrico another set of it; behind it wait shopping, packing, NEXT. */
  async function behindATraining(): Promise<{ nadja: Device; enrico: Device }> {
    seed();
    const [nadja, enrico] = [await device(NADJA, { wrap }), await device(ENRICO)];
    nadja.environment.setOnline(false);
    change(nadja, reps(11, 11));
    nadja.engine.enqueueStoreAction({
      kind: 'add',
      householdId: SPORT,
      clientItemId: 'milch',
      clientArticleId: 'artikel-milch',
      contributions: [{ clientContributionId: 'c1', articleName: 'Milch', nameKey: 'milch' }],
    });
    nadja.engine.enqueueStoreAction({ kind: 'check', itemId: 'milch', checked: true });
    nadja.engine.enqueueStoreAction({
      kind: 'pack',
      householdId: SPORT,
      itemId: 'zelt',
      packed: true,
    });
    nadja.engine.enqueueStoreAction({
      kind: 'saveWorkout',
      householdId: SPORT,
      workout: { ...shown(nadja)!, id: NEXT, name: 'F0228 Danach' },
    });
    change(enrico, reps(21, 12));
    await fx.settle(enrico.engine);
    saves = [];
    return { nadja, enrico };
  }
  const restArrived = () => ({
    milk: fx.server.rows(SPORT, 'shopping_items').map((row) => row.checked),
    packed: fx.server.row(SPORT, 'packing_items', 'zelt')?.packed,
    next: stored(NEXT)?.name,
  });
  const ARRIVED = { milk: [true], packed: true, next: 'F0228 Danach' };

  it('AC-006: only the pull keeps failing: shopping, packing and the next training arrive', async () => {
    const { nadja } = await behindATraining();
    broken = true;
    nadja.environment.setOnline(true);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(restArrived()).toEqual(ARRIVED);
    // The training waits, as changed here; nothing is claimed about it.
    expect(mark(nadja)).toBe('pending');
    expect(shown(nadja)?.exercises[0]?.sets[0]?.reps).toBe(11);
    expect(nadja.engine.unsentStoreChanges()).toBe(1);
    expect(nadja.said).toEqual([]);
    // What comes later passes it too, at once.
    nadja.engine.enqueueStoreAction({
      kind: 'pack',
      householdId: SPORT,
      itemId: 'zelt',
      packed: false,
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(restArrived().packed).toBe(false);
  });

  it('AC-007: the pull works again: merged by itself, both changes on both devices', async () => {
    const { nadja, enrico } = await behindATraining();
    broken = true;
    nadja.environment.setOnline(true);
    await vi.advanceTimersByTimeAsync(600_000);
    const tried = saves.filter((id) => id === W).length;
    expect(tried).toBeLessThanOrEqual(3);
    broken = false;
    await vi.advanceTimersByTimeAsync(60_000);
    await all();
    expect(sets()).toEqual({ 11: 11, 12: 10, 21: 12 });
    expect(mark(nadja)).toBeUndefined();
    expect(nadja.engine.unsentStoreChanges()).toBe(0);
    expect([...nadja.said, ...enrico.said]).toEqual([]);
  });

  it('AC-008: reloaded meanwhile, the pull still failing: nothing is lost, new actions pass', async () => {
    const { nadja } = await behindATraining();
    broken = true;
    nadja.environment.setOnline(true);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(restArrived()).toEqual(ARRIVED);
    change(nadja, reps(12, 9));
    await vi.advanceTimersByTimeAsync(0);
    close(nadja);
    const again = await device(NADJA, { storage: nadja.storage, wrap });
    expect(shown(again)?.exercises[0]?.sets.map((one) => one.reps)).toEqual([11, 9]);
    again.engine.enqueueStoreAction({
      kind: 'add',
      householdId: SPORT,
      clientItemId: 'brot',
      clientArticleId: 'artikel-brot',
      contributions: [{ clientContributionId: 'c2', articleName: 'Brot', nameKey: 'brot' }],
    });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fx.server.rows(SPORT, 'shopping_items')).toHaveLength(2);
    expect(mark(again)).toBe('pending');
    broken = false;
    await vi.advanceTimersByTimeAsync(60_000);
    await all();
    expect(sets()).toEqual({ 11: 11, 12: 9, 21: 12 });
    expect(again.said).toEqual([]);
  });

  it('AC-009: changed, deleted and taken back while it waits: in this order, one entry', async () => {
    const { nadja } = await behindATraining();
    broken = true;
    nadja.environment.setOnline(true);
    await vi.advanceTimersByTimeAsync(10_000);
    change(nadja, reps(12, 9));
    expect(nadja.engine.unsentStoreChanges()).toBe(1);
    const deleted = remove(nadja);
    // Deleting needs no merge: it goes out at once.
    await vi.advanceTimersByTimeAsync(0);
    expect(stored()).toBeUndefined();
    undo(nadja, deleted);
    await vi.advanceTimersByTimeAsync(10_000);
    broken = false;
    await vi.advanceTimersByTimeAsync(60_000);
    await all();
    expect(sets()).toMatchObject({ 11: 11, 12: 9 });
    expect(nadja.said).toEqual([]);
  });

  it('AC-010: a pull that fails twice changes nothing in the order', async () => {
    const { nadja } = await behindATraining();
    for (let time = 0; time < 2; time += 1) {
      fx.server.failNext('sync_pull', new TransportError('transient', 'http_500', 500));
    }
    nadja.calls.length = 0;
    nadja.environment.setOnline(true);
    await vi.advanceTimersByTimeAsync(10_000);
    await all();
    const order = nadja.calls.map((call) => call.fn);
    expect(order.lastIndexOf('saveWorkout')).toBe(order.length - 1);
    expect(order.indexOf('addShoppingContributions')).toBeGreaterThan(order.indexOf('saveWorkout'));
    expect(saves.filter((id) => id === W).length).toBeGreaterThan(1);
    expect(saves.at(-1)).toBe(NEXT);
    expect(restArrived()).toEqual(ARRIVED);
    expect(sets()).toEqual({ 11: 11, 12: 10, 21: 12 });
  });

  it('AC-011: two trainings to merge and the pull keeps failing: no loop, both merged later', async () => {
    const { nadja, enrico } = await behindATraining();
    broken = true;
    nadja.environment.setOnline(true);
    await vi.advanceTimersByTimeAsync(10_000);
    // Enrico changes the second one too, before Nadja's next change of it.
    await fx.settle(enrico.engine);
    const other = shown(enrico, NEXT)!;
    enrico.engine.enqueueStoreAction({
      kind: 'saveWorkout',
      householdId: SPORT,
      workout: { ...reps(21, 15)(other), editedAt: laterEditedAt(now(), other.editedAt) },
    });
    await fx.settle(enrico.engine);
    const mine = shown(nadja, NEXT)!;
    nadja.engine.enqueueStoreAction({
      kind: 'saveWorkout',
      householdId: SPORT,
      workout: { ...reps(12, 8)(mine), editedAt: laterEditedAt(now(), mine.editedAt) },
    });
    saves = [];
    await vi.advanceTimersByTimeAsync(600_000);
    expect(saves.length).toBeLessThanOrEqual(2);
    expect(nadja.engine.unsentStoreChanges()).toBe(2);
    broken = false;
    await vi.advanceTimersByTimeAsync(60_000);
    await all();
    expect(sets()).toEqual({ 11: 11, 12: 10, 21: 12 });
    const second = stored(NEXT)?.exercises as Workout['exercises'];
    expect(second.flatMap((one) => one.sets.map((item) => item.reps))).toEqual([11, 8, 15]);
    expect(nadja.engine.unsentStoreChanges()).toBe(0);
  });

  it('AC-012: signed out while a training waits like this: the other person sends none of it', async () => {
    const { nadja } = await behindATraining();
    broken = true;
    nadja.environment.setOnline(true);
    await vi.advanceTimersByTimeAsync(10_000);
    await nadja.engine.resetLocalData();
    close(nadja);
    broken = false;
    const enrico = await device(ENRICO, { storage: nadja.storage });
    await vi.advanceTimersByTimeAsync(120_000);
    await all();
    expect(enrico.engine.unsentStoreChanges()).toBe(0);
    expect(enrico.calls).toEqual([]);
    expect(sets()).toEqual({ 11: 10, 12: 10, 21: 12 });
  });
});

describe('REQ-003: nothing is written after the sign-out', () => {
  /** The session of the app: after the sign-out the calls of the old engine go out as the next one. */
  function shared(first: string) {
    let user = first;
    let gate: Promise<void> | undefined;
    const as = () => fx.server.transport(user);
    const wrap = (inner: Transport): Transport => ({
      ...inner,
      syncPull: (...args) => as().syncPull(...args),
      saveWorkout: async (...args) => {
        const answer = await as().saveWorkout(...args);
        await gate;
        return answer;
      },
    });
    return {
      wrap,
      signIn: (next: string) => (user = next),
      hold() {
        let release: () => void = () => undefined;
        gate = new Promise((resolve) => (release = resolve));
        return () => {
          gate = undefined;
          release();
        };
      },
    };
  }

  it('AC-013: the answer to a training comes after the sign-out: the storage stays empty', async () => {
    seed();
    const session = shared(NADJA);
    const nadja = await device(NADJA, { wrap: session.wrap });
    const release = session.hold();
    change(nadja, reps(11, 11));
    await vi.advanceTimersByTimeAsync(0);
    await nadja.engine.resetLocalData();
    release();
    await vi.advanceTimersByTimeAsync(60_000);
    for (const key of ['meta', 'small', 'queue', `household:${SPORT}`, `household:${HERS}`]) {
      expect(await nadja.storage.get(key), key).toBeUndefined();
    }
  });

  it('AC-014: another person signs in right after: only hers is there, also what waits offline', async () => {
    seed();
    const session = shared(NADJA);
    const nadja = await device(NADJA, { wrap: session.wrap });
    const release = session.hold();
    change(nadja, reps(11, 11));
    await vi.advanceTimersByTimeAsync(0);
    await nadja.engine.resetLocalData();
    session.signIn(ENRICO);
    const enrico = await device(ENRICO, { storage: nadja.storage });
    enrico.environment.setOnline(false);
    change(enrico, reps(21, 12));
    await vi.advanceTimersByTimeAsync(0);
    release();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await nadja.storage.get('meta')).toMatchObject({
      userId: ENRICO,
      householdIds: [SPORT],
    });
    expect(await nadja.storage.get(`household:${HERS}`)).toBeUndefined();
    expect(await nadja.storage.get('queue')).toMatchObject([{ kind: 'saveWorkout' }]);
    // The next start still has Enrico's change and sends it.
    close(nadja);
    close(enrico);
    const again = await device(ENRICO, { storage: enrico.storage });
    await all();
    expect(sets()).toEqual({ 11: 11, 12: 10, 21: 12 });
    expect(again.said).toEqual([]);
  });

  it('AC-014: a training to be merged at the sign-out is not sent as the next person', async () => {
    seed();
    const session = shared(NADJA);
    const [nadja, partner] = [await device(NADJA, { wrap: session.wrap }), await device(ENRICO)];
    nadja.environment.setOnline(false);
    change(nadja, reps(11, 11));
    change(partner, reps(21, 12));
    await fx.settle(partner.engine);
    const release = session.hold();
    nadja.environment.setOnline(true);
    await vi.advanceTimersByTimeAsync(0);
    await nadja.engine.resetLocalData();
    session.signIn(ENRICO);
    close(nadja);
    release();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sets()).toEqual({ 11: 10, 12: 10, 21: 12 });
    expect(await nadja.storage.get('meta')).toBeUndefined();
  });

  it('AC-014: a plan trained here that someone deleted is not made again after the sign-out', async () => {
    seed();
    fx.server.insertRows(SPORT, {
      workouts: [{ ...ROW, id: NEXT, status: 'planned', name: 'F0228 Plan' }],
    });
    const session = shared(NADJA);
    const nadja = await device(NADJA, { wrap: session.wrap });
    const plan = shown(nadja, NEXT);
    if (!plan) throw new Error('fixture');
    await fx.server.transport(ENRICO).deleteWorkout(SPORT, NEXT, now());
    const release = session.hold();
    nadja.engine.enqueueStoreAction({
      kind: 'saveWorkout',
      householdId: SPORT,
      workout: { ...plan, status: 'done', editedAt: laterEditedAt(now(), plan.editedAt) },
    });
    await vi.advanceTimersByTimeAsync(0);
    await nadja.engine.resetLocalData();
    session.signIn(ENRICO);
    close(nadja);
    release();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(nadja.calls.filter((call) => call.fn === 'saveWorkout')).toHaveLength(1);
    expect(stored(NEXT)).toBeUndefined();
  });

  it('AC-015: a sign-out out of what a pull just showed: this pull writes nothing any more', async () => {
    seed();
    const storage = createMemoryStorage();
    let leaving: Promise<void> | undefined;
    const engine: Engine = createEngine({
      transport: fx.server.transport(NADJA),
      storage,
      userId: NADJA,
      environment: fakeEnvironment(),
      onSmallChange: () => {
        leaving ??= engine.resetLocalData();
      },
    });
    await engine.start();
    await leaving;
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await storage.get('meta')).toBeUndefined();
    expect(await storage.get(`household:${SPORT}`)).toBeUndefined();
  });
});
