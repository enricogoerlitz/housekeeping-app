// Spec 0223 (ADR-0024, Nachtrag 2026-12-23): two devices change the same training. Both are real
// engines against the fake server, each with its own network; nothing that only one of them changed
// is lost, and a set both changed is said on the device whose version does not count.
import {
  laterEditedAt,
  removeSet,
  WORKOUT_SETS_MAX,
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
import { saveWorkout } from './commands-workouts';
import { createMemoryStorage, type Storage } from './storage';
import { getData } from './store';
import { TransportError, type Transport } from './transport';

const fx = withBackend();

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SPORT = uuid(1);
const ENRICO = uuid(21);
const NADJA = uuid(22);
const W = uuid(100);
/** Of the random test; run 47 lost sets before the audit fix. More by hand (time limit). */
const RUNS = 50;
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
  name: 'F0223 Kraft',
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
  for (const device of devices.splice(0)) device.engine.stop();
});

function seed(rows: Record<string, unknown>[] = [ROW]) {
  fx.server.addProfile({ id: ENRICO, name: 'Enrico', email: 'enrico@sport.example' });
  fx.server.addProfile({ id: NADJA, name: 'Nadja', email: 'nadja@sport.example' });
  fx.server.addHousehold({ id: SPORT, name: 'Sport' }, [ENRICO, NADJA]);
  fx.server.insertRows(SPORT, { workouts: rows as ({ id: string } & Record<string, unknown>)[] });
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

const shown = (on: Device) =>
  on.engine.getState()?.households[SPORT]?.workouts.find((workout) => workout.id === W);
const mark = (on: Device) => on.engine.getState()?.households[SPORT]?.workoutSync[W];
const now = () => new Date().toISOString();
const clock = (time: string) => vi.setSystemTime(new Date(`2026-11-20T${time}:00Z`));

/** As `changeTraining`: the change builds on what this device shows. */
function change(on: Device, edit: (workout: Workout) => Workout, editedAt = now()): Workout {
  const current = shown(on);
  if (!current) throw new Error('fixture');
  const workout = { ...edit(current), editedAt: laterEditedAt(editedAt, current.editedAt) };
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
const added =
  (setId: number, value = 7) =>
  (workout: Workout) => ({
    ...workout,
    exercises: workout.exercises.map((exercise, index) =>
      index === 0 ? { ...exercise, sets: [...exercise.sets, set(setId, value)] } : exercise,
    ),
  });
const all = () => fx.settle(...devices.map(({ engine }) => engine));
async function online(on: Device) {
  on.environment.setOnline(true);
  await all();
}
/** „reps“ per set id, on the server and on every device alike. */
function sets(): Record<number, number | undefined> {
  const stored = fx.server.row(SPORT, 'workouts', W);
  const of = (exercises: Workout['exercises']) =>
    Object.fromEntries(
      exercises.flatMap((item) => item.sets.map((one) => [Number(one.id.slice(-4)), one.reps])),
    );
  const onServer = of((stored?.exercises ?? []) as Workout['exercises']);
  for (const on of devices) expect(of(shown(on)?.exercises ?? [])).toEqual(onServer);
  return onServer;
}
const saves = (on: Device) => on.calls.filter((call) => call.fn === 'saveWorkout');
/** On Nadja's own device, and on Enrico's (`of`), where her training is named with her. */
const LOST = (place: string, of = '') =>
  `„F0223 Kraft“${of}: ${place} wurde inzwischen anders geändert – deine Änderung dort gilt nicht, alles andere ist gespeichert.`;

describe('REQ-001: independent changes all stay (SA11-01)', () => {
  it('AC-001: Nadja offline at one set, Enrico later online at another: both are there', async () => {
    seed();
    const [nadja, enrico] = [await device(NADJA), await device(ENRICO)];
    nadja.environment.setOnline(false);
    change(nadja, reps(11, 11));
    clock('10:05');
    change(enrico, reps(21, 12));
    await all();
    clock('10:10');
    await online(nadja);
    expect(sets()).toEqual({ 11: 11, 12: 10, 21: 12 });
    expect(nadja.said).toEqual([]);
    expect(enrico.said).toEqual([]);
    expect(mark(nadja)).toBeUndefined();
  });

  it('AC-001: also when the offline change is the later one', async () => {
    seed();
    const [nadja, enrico] = [await device(NADJA), await device(ENRICO)];
    nadja.environment.setOnline(false);
    change(enrico, reps(21, 12));
    await all();
    clock('10:05');
    change(nadja, reps(11, 11));
    await online(nadja);
    expect(sets()).toEqual({ 11: 11, 12: 10, 21: 12 });
    expect([...nadja.said, ...enrico.said]).toEqual([]);
  });

  it('AC-002, AC-005: three devices add offline and come back one after the other', async () => {
    seed();
    const all3 = [await device(NADJA), await device(ENRICO), await device(NADJA)];
    all3.forEach((one, index) => {
      one.environment.setOnline(false);
      clock(`10:0${index + 1}`);
      change(one, added(31 + index));
      change(one, (workout) => (index === 1 ? { ...workout, note: 'gut' } : workout));
    });
    for (const one of [all3[2]!, all3[0]!, all3[1]!]) await online(one);
    expect(sets()).toEqual({ 11: 10, 12: 10, 21: 10, 31: 7, 32: 7, 33: 7 });
    for (const one of all3) {
      expect(shown(one)?.note).toBe('gut');
      expect(one.said).toEqual([]);
    }
  });

  it('a change made while the merge is on its way is kept too', async () => {
    seed();
    let meanwhile: (() => void) | undefined;
    const enrico = await device(ENRICO);
    const nadja = await device(NADJA, {
      wrap: (inner) => ({
        ...inner,
        saveWorkout: async (...args) => {
          const answer = await inner.saveWorkout(...args);
          meanwhile?.();
          meanwhile = undefined;
          return answer;
        },
      }),
    });
    nadja.environment.setOnline(false);
    change(nadja, reps(11, 11));
    change(enrico, reps(21, 12));
    await all();
    meanwhile = () => change(nadja, reps(12, 9));
    await online(nadja);
    expect(sets()).toEqual({ 11: 11, 12: 9, 21: 12 });
    expect(nadja.said).toEqual([]);
  });
});

// Audit of PR 558: a change made while the first one is being merged is built on a state the server
// never had, so that state must not be named as the base.
describe('REQ-001, AC-021: entering more while coming back online', () => {
  /** Nadja's device; `run` happens once, after the n-th save was answered, before she hears it. */
  async function busy() {
    const plan: { at?: number; run?: () => void; hang?: boolean } = {};
    let count = 0;
    const nadja = await device(NADJA, {
      wrap: (inner) => ({
        ...inner,
        saveWorkout: async (...args) => {
          const answer = await inner.saveWorkout(...args);
          count += 1;
          if (count !== plan.at) return answer;
          plan.run?.();
          return plan.hang ? new Promise<never>(() => undefined) : answer;
        },
      }),
    });
    return { nadja, plan };
  }

  for (const at of [1, 2]) {
    it(`Enrico first, Nadja later, her next set after answer ${at}: all of it stays`, async () => {
      seed();
      const enrico = await device(ENRICO);
      const { nadja, plan } = await busy();
      nadja.environment.setOnline(false);
      change(enrico, reps(21, 12));
      change(enrico, added(77));
      await all();
      clock('10:05');
      change(nadja, reps(11, 11));
      Object.assign(plan, { at, run: () => change(nadja, reps(12, 9)) });
      clock('10:06');
      await online(nadja);
      expect(sets()).toEqual({ 11: 11, 12: 9, 21: 12, 77: 7 });
      expect([...nadja.said, ...enrico.said]).toEqual([]);
    });
  }

  it('also from a clock running behind, where the next change is 1 ms after the last', async () => {
    seed();
    const enrico = await device(ENRICO);
    const { nadja, plan } = await busy();
    nadja.environment.setOnline(false);
    change(enrico, reps(21, 12));
    change(enrico, added(77));
    await all();
    const behind = '2026-11-20T08:00:00.000Z';
    clock('10:05');
    change(nadja, reps(11, 11), '2026-11-20T10:05:00.000Z');
    const more = () => {
      change(nadja, reps(12, 9), behind);
      change(nadja, (workout) => ({ ...workout, note: 'x' }), behind);
    };
    Object.assign(plan, { at: 1, run: more });
    await online(nadja);
    change(nadja, reps(12, 8), behind);
    await all();
    expect(sets()).toEqual({ 11: 11, 12: 8, 21: 12, 77: 7 });
  });

  it('reloaded while the first is under way and the second waits', async () => {
    seed();
    const enrico = await device(ENRICO);
    const { nadja, plan } = await busy();
    nadja.environment.setOnline(false);
    change(enrico, added(77));
    await all();
    clock('10:05');
    change(nadja, reps(11, 11));
    Object.assign(plan, { at: 2, hang: true, run: () => change(nadja, reps(12, 9)) });
    nadja.environment.setOnline(true);
    await vi.advanceTimersByTimeAsync(3000);
    nadja.engine.stop();
    devices.splice(devices.indexOf(nadja), 1);
    const again = await device(NADJA, { storage: nadja.storage, online: false });
    // One more change before anything is sent: it takes the place of the newer entry.
    clock('10:07');
    change(again, reps(12, 8));
    await online(again);
    expect(sets()).toEqual({ 11: 11, 12: 8, 21: 10, 77: 7 });
    expect(again.said).toEqual([]);
  });

  it('AC-005: random changes on three devices while sending, lost answers, clocks off', async () => {
    const random = (seedOf: number) => {
      let state = seedOf;
      return (below: number) => {
        state = (state * 48271) % 2147483647;
        return state % below;
      };
    };
    seed();
    for (let run = 1; run <= RUNS; run += 1) {
      for (const one of devices.splice(0)) one.engine.stop();
      const at = new Date(Date.now()).toISOString();
      const fresh = { ...ROW, edited_at: at, note: `run ${run}` };
      fx.server.insertRows(SPORT, { workouts: [fresh] as never });
      const below = random(run * 7919);
      const skew = [0, (below(3) - 1) * 3_600_000, 0];
      const three = [await device(NADJA), await device(ENRICO), await device(NADJA)];
      const here = new Set<number>();
      const gone = new Set<number>();
      const log: string[] = [];
      for (let step = 0; step < 25; step += 1) {
        const which = below(3);
        const one = three[which]!;
        const stamp = new Date(Date.now() + skew[which]! + step).toISOString();
        const op = below(10);
        log.push(`${step}:${which}:${op}`);
        if (op < 4) {
          here.add(3000 + step);
          change(one, added(3000 + step), stamp);
        } else if (op === 4) {
          const last = shown(one)!.exercises[0]!.sets.at(-1);
          if (last) {
            gone.add(Number(last.id.slice(-4)));
            change(one, (workout) => removeSet(workout, uuid(1001), last.id), stamp);
          }
        } else if (op === 5) one.environment.setOnline(false);
        else if (op < 8) one.environment.setOnline(true);
        else if (op === 8) {
          fx.server.failNext('save_workout', new TransportError('transient', 'network', 0), {
            afterApply: below(2) === 0,
          });
        } else await vi.advanceTimersByTimeAsync([0, 1, 50, 1500][below(4)]!);
        // Stop somewhere in the middle of a save, a pull or a merge.
        for (let turns = below(12); turns > 0; turns -= 1) await Promise.resolve();
      }
      for (const one of three) one.environment.setOnline(true);
      await vi.advanceTimersByTimeAsync(120_000);
      await all();
      const end = sets();
      const missing = [...here].filter((id) => !gone.has(id) && !(id in end));
      expect(missing, `run ${run}: ${log.join(' ')}`).toEqual([]);
    }
  }, 30_000);
});

describe('REQ-002: the same set', () => {
  it('AC-006: the later one counts, the other device says which place, the rest stays', async () => {
    seed();
    const [nadja, enrico] = [await device(NADJA), await device(ENRICO)];
    nadja.environment.setOnline(false);
    change(nadja, reps(21, 8));
    change(nadja, (workout) => ({ ...workout, note: 'Knie' }));
    clock('10:05');
    change(enrico, reps(21, 12));
    await all();
    clock('10:10');
    await online(nadja);
    expect(sets()).toEqual({ 11: 10, 12: 10, 21: 12 });
    expect(shown(enrico)?.note).toBe('Knie');
    expect(nadja.said).toEqual([LOST('Kniebeuge, Satz 1')]);
    expect(enrico.said).toEqual([]);
  });

  it('AC-007: the offline one is later: it counts, and the other device says so once', async () => {
    seed();
    const [nadja, enrico] = [await device(NADJA), await device(ENRICO)];
    nadja.environment.setOnline(false);
    change(enrico, reps(21, 12));
    await all();
    clock('10:05');
    change(nadja, reps(21, 8));
    await online(nadja);
    expect(sets()).toEqual({ 11: 10, 12: 10, 21: 8 });
    expect(nadja.said).toEqual([]);
    expect(enrico.said).toEqual([LOST('Kniebeuge, Satz 1', ' von Nadja')]);
    // Later changes and pulls do not repeat it; a new device does not hear of old ones.
    change(nadja, reps(11, 5));
    await all();
    await enrico.engine.pull();
    const second = await device(ENRICO);
    expect(enrico.said).toHaveLength(1);
    expect(second.said).toEqual([]);
  });

  it('a partner who corrects a set after seeing it causes no notice (Entscheidung 7)', async () => {
    seed();
    const [nadja, enrico] = [await device(NADJA), await device(ENRICO)];
    change(enrico, reps(21, 12));
    await all();
    clock('10:05');
    change(nadja, reps(21, 8));
    await all();
    expect(sets()).toEqual({ 11: 10, 12: 10, 21: 8 });
    expect([...nadja.said, ...enrico.said]).toEqual([]);
  });

  it('no notice when the own waiting value is the same as the one that counts', async () => {
    seed();
    const [nadja, enrico] = [await device(NADJA), await device(ENRICO)];
    nadja.environment.setOnline(false);
    change(enrico, reps(21, 12));
    await all();
    clock('10:05');
    change(nadja, reps(21, 8));
    enrico.environment.setOnline(false);
    clock('10:06');
    change(enrico, reps(21, 8));
    await online(nadja);
    await online(enrico);
    expect(sets()).toEqual({ 11: 10, 12: 10, 21: 8 });
    expect([...nadja.said, ...enrico.said]).toEqual([]);
  });

  it('AC-009: a set deleted here and changed there stays, and the deleting device says so', async () => {
    seed();
    const [nadja, enrico] = [await device(NADJA), await device(ENRICO)];
    nadja.environment.setOnline(false);
    change(enrico, reps(12, 12));
    await all();
    clock('10:05');
    change(nadja, (workout) => removeSet(workout, uuid(1001), uuid(12)));
    await online(nadja);
    expect(sets()).toEqual({ 11: 10, 12: 12, 21: 10 });
    expect(nadja.said).toEqual([LOST('Bankdrücken, Satz 2')]);
  });

  it('AC-010: the time per set counts, not the last change of the training', async () => {
    seed();
    const [nadja, enrico] = [await device(NADJA), await device(ENRICO)];
    nadja.environment.setOnline(false);
    change(nadja, reps(11, 5));
    clock('10:05');
    change(enrico, reps(11, 9));
    await all();
    clock('10:10');
    change(nadja, reps(12, 6));
    await online(nadja);
    expect(sets()).toEqual({ 11: 9, 12: 6, 21: 10 });
    expect(nadja.said).toEqual([LOST('Bankdrücken, Satz 1')]);
  });
});

describe('REQ-003: deleting, „Rückgängig“, one device', () => {
  it('AC-011: a training deleted meanwhile stays deleted', async () => {
    seed();
    const [nadja, enrico] = [await device(NADJA), await device(ENRICO)];
    nadja.environment.setOnline(false);
    change(nadja, reps(11, 11));
    enrico.engine.enqueueStoreAction({
      kind: 'deleteWorkout',
      householdId: SPORT,
      id: W,
      editedAt: now(),
    });
    await all();
    await online(nadja);
    expect(fx.server.row(SPORT, 'workouts', W)).toBeUndefined();
    expect(shown(nadja)).toBeUndefined();
    expect(nadja.said).toEqual([
      '„F0223 Kraft“ wurde inzwischen gelöscht – deine Änderung ist nicht gespeichert.',
    ]);
  });

  it('AC-012: changed, deleted and taken back offline: Enrico’s set and mine are there', async () => {
    seed();
    const [nadja, enrico] = [await device(NADJA), await device(ENRICO)];
    nadja.environment.setOnline(false);
    const changed = change(nadja, reps(11, 11));
    nadja.engine.enqueueStoreAction({
      kind: 'deleteWorkout',
      householdId: SPORT,
      id: W,
      editedAt: laterEditedAt(now(), changed.editedAt),
    });
    clock('10:02');
    nadja.engine.enqueueStoreAction({
      kind: 'saveWorkout',
      householdId: SPORT,
      workout: { ...changed, editedAt: now() },
      restore: true,
    });
    clock('10:05');
    change(enrico, reps(21, 12));
    await all();
    await online(nadja);
    expect(sets()).toEqual({ 11: 11, 12: 10, 21: 12 });
    expect(nadja.said).toEqual([]);
  });

  it('AC-013: the answer got lost and the added set is removed again: it stays away', async () => {
    seed();
    const nadja = await device(NADJA);
    fx.server.failNext('save_workout', new TransportError('transient', 'network', 0), {
      afterApply: true,
    });
    change(nadja, added(31));
    await vi.advanceTimersByTimeAsync(0);
    expect(fx.server.row(SPORT, 'workouts', W)?.exercises).toMatchObject([
      { sets: [{}, {}, {}] },
      {},
    ]);
    change(nadja, (workout) => removeSet(workout, uuid(1001), uuid(31)));
    await all();
    expect(sets()).toEqual({ 11: 10, 12: 10, 21: 10 });
    expect(nadja.said).toEqual([]);
  });

  it('AC-013: a plain change whose answer got lost is not reported as replaced', async () => {
    seed();
    const nadja = await device(NADJA);
    fx.server.failNext('save_workout', new TransportError('transient', 'network', 0), {
      afterApply: true,
    });
    change(nadja, reps(11, 11));
    await all();
    expect(sets()).toEqual({ 11: 11, 12: 10, 21: 10 });
    expect(nadja.said).toEqual([]);
  });

  it('AC-014: reloaded offline, then online: merged as without the reload', async () => {
    seed();
    const [nadja, enrico] = [await device(NADJA), await device(ENRICO)];
    nadja.environment.setOnline(false);
    change(nadja, reps(11, 11));
    await all();
    nadja.engine.stop();
    devices.splice(devices.indexOf(nadja), 1);
    clock('10:05');
    change(enrico, reps(21, 12));
    await all();
    const again = await device(NADJA, { storage: nadja.storage, online: false });
    expect(mark(again)).toBe('pending');
    await online(again);
    expect(sets()).toEqual({ 11: 11, 12: 10, 21: 12 });
    expect(again.said).toEqual([]);
  });

  it('Entscheidung 11: two tabs send the same waiting entry: saved once, nothing said', async () => {
    seed();
    const first = await device(NADJA);
    first.environment.setOnline(false);
    change(first, reps(11, 11));
    await all();
    const second = await device(NADJA, { storage: first.storage, online: false });
    await online(first);
    await online(second);
    expect(sets()).toEqual({ 11: 11, 12: 10, 21: 10 });
    expect([...first.said, ...second.said]).toEqual([]);
  });

  it('AC-015: clocks an hour off, either way: both sets stay', async () => {
    seed();
    const [nadja, enrico] = [await device(NADJA), await device(ENRICO)];
    nadja.environment.setOnline(false);
    change(nadja, reps(11, 11), '2026-11-20T09:00:00.000Z');
    change(enrico, reps(21, 12), '2026-11-20T11:00:00.000Z');
    await all();
    await online(nadja);
    expect(sets()).toEqual({ 11: 11, 12: 10, 21: 12 });
    // And on: the next changes of both still go through.
    change(nadja, reps(11, 1), '2026-11-20T09:01:00.000Z');
    change(enrico, reps(12, 2), '2026-11-20T11:01:00.000Z');
    await all();
    expect(sets()).toEqual({ 11: 1, 12: 2, 21: 12 });
    expect([...nadja.said, ...enrico.said]).toEqual([]);
  });

  it('one device alone: one call per change, on the state it built on', async () => {
    seed();
    const nadja = await device(NADJA);
    change(nadja, reps(11, 11));
    await all();
    const first = fx.server.row(SPORT, 'workouts', W)?.edited_at;
    change(nadja, reps(12, 12));
    await all();
    expect(saves(nadja).map((call) => call.args[3])).toEqual([ROW.edited_at, first]);
    expect(sets()).toEqual({ 11: 11, 12: 12, 21: 10 });
  });
});

describe('Risiken: who hears what', () => {
  it('a foreign household and a signed-out session change nothing and name nothing', async () => {
    seed();
    const nadja = await device(NADJA);
    const foreign = { ...shown(nadja)!, id: uuid(500), householdId: uuid(9), name: 'Fremd' };
    nadja.engine.enqueueStoreAction({
      kind: 'saveWorkout',
      householdId: uuid(9),
      workout: foreign,
    });
    await all();
    expect(nadja.said.join(' ')).not.toContain('Fremd');
    expect(nadja.engine.unsentStoreChanges()).toBe(0);
    // Signed out while the change waits: refused with 401, kept and sent once the token is new.
    fx.server.failNext('save_workout', new TransportError('permanent', 'not_authenticated', 401));
    change(nadja, reps(11, 11));
    await vi.advanceTimersByTimeAsync(0);
    expect(mark(nadja)).toBe('pending');
    await all();
    expect(sets()).toEqual({ 11: 11, 12: 10, 21: 10 });
  });
});

describe('REQ-004: „Training bearbeiten“', () => {
  it('AC-016: only what was typed is written over what came meanwhile', async () => {
    seed();
    await fx.startAs(ENRICO);
    const nadja = await device(NADJA);
    const opened = getData().workouts.find((workout) => workout.id === W)!;
    change(nadja, (workout) => ({ ...workout, note: 'Knie', durationS: 3500 }));
    await all();
    saveWorkout({
      id: W,
      memberId: NADJA,
      sportKey: opened.sportKey,
      name: 'Beine',
      date: opened.date,
      durationS: opened.durationS,
      note: opened.note,
      opened,
    });
    await all();
    expect(fx.server.row(SPORT, 'workouts', W)).toMatchObject({
      name: 'Beine',
      note: 'Knie',
      duration_s: 3500,
    });
  });
});

describe('REQ-004: a Strecke the partner entered meanwhile', () => {
  it('AC-016: stays, unless the Sportart was changed in the form', async () => {
    seed();
    await fx.startAs(ENRICO);
    const nadja = await device(NADJA);
    const opened = getData().workouts.find((workout) => workout.id === W)!;
    change(nadja, (workout) => ({
      ...workout,
      sportKey: 'running',
      track: { distanceM: 5000 },
    }));
    await all();
    const { sportKey, date, durationS, note } = opened;
    // The form shows no Strecke at „Krafttraining“, so it sends none.
    const form = { id: W, memberId: NADJA, sportKey, date, durationS, note, track: null, opened };
    saveWorkout({ ...form, name: 'Beine' });
    await all();
    expect(fx.server.row(SPORT, 'workouts', W)).toMatchObject({
      name: 'Beine',
      sport_key: 'running',
      track: { distanceM: 5000 },
    });
    saveWorkout({ ...form, name: 'Beine', sportKey: 'yoga' });
    await all();
    expect(fx.server.row(SPORT, 'workouts', W)).toMatchObject({ sport_key: 'yoga', track: null });
  });
});

describe('REQ-005: older versions and failures', () => {
  it('AC-017: a waiting entry of an older version sends without a base and follows the old rule', async () => {
    seed();
    const [nadja, enrico] = [await device(NADJA), await device(ENRICO)];
    nadja.environment.setOnline(false);
    change(nadja, reps(11, 11));
    await all();
    nadja.engine.stop();
    devices.splice(devices.indexOf(nadja), 1);
    const [{ base: _base, ...old }] = (await nadja.storage.get('queue')) as [{ base: unknown }];
    await nadja.storage.setMany([['queue', [old]]]);
    clock('10:05');
    change(enrico, reps(21, 12));
    await all();
    const again = await device(NADJA, { storage: nadja.storage });
    await all();
    expect(saves(again).map((call) => call.args[3])).toEqual([undefined]);
    expect(sets()).toEqual({ 11: 10, 12: 10, 21: 12 });
    expect(again.said).toEqual([
      '„F0223 Kraft“ wurde inzwischen anders geändert – deine Änderung ist nicht gespeichert.',
    ]);
  });

  it('AC-018: a merge that is no valid training: mine stays „Nicht gespeichert“, theirs is kept', async () => {
    const many = Array.from({ length: WORKOUT_SETS_MAX - 1 }, (_, index) => set(100 + index));
    seed([{ ...ROW, exercises: [{ id: uuid(1001), name: 'Bank', sets: many }] }]);
    const [nadja, enrico] = [await device(NADJA), await device(ENRICO)];
    nadja.environment.setOnline(false);
    change(nadja, added(31));
    change(enrico, added(32));
    await all();
    await online(nadja);
    expect(mark(nadja)).toBe('rejected');
    expect(nadja.said).toEqual(['„F0223 Kraft“ wurde nicht gespeichert.']);
    const ids = (workout: Workout | undefined) => workout?.exercises[0]?.sets.at(-1)?.id;
    expect(ids(shown(nadja))).toBe(uuid(31));
    expect(ids(shown(enrico))).toBe(uuid(32));
    // Making room and changing again sends it, merged with what is there.
    change(nadja, (workout) => removeSet(workout, uuid(1001), uuid(100)));
    await all();
    expect(mark(nadja)).toBeUndefined();
    expect(
      shown(enrico)
        ?.exercises[0]?.sets.slice(-2)
        .map((one) => one.id),
    ).toEqual([uuid(32), uuid(31)]);
  });

  it('AC-018: a merged document the server refuses is kept as mine, not as the merge', async () => {
    seed();
    const enrico = await device(ENRICO);
    let refuse = false;
    const nadja = await device(NADJA, {
      wrap: (inner) => ({
        ...inner,
        saveWorkout: async (...args) => {
          if (refuse) throw new TransportError('permanent', 'invalid_workout', 400);
          refuse = true;
          return inner.saveWorkout(...args);
        },
      }),
    });
    nadja.environment.setOnline(false);
    change(nadja, reps(11, 11));
    change(enrico, reps(21, 12));
    await all();
    await online(nadja);
    expect(saves(nadja)).toHaveLength(2);
    expect(mark(nadja)).toBe('rejected');
    expect(fx.server.row(SPORT, 'workouts', W)?.exercises).toMatchObject([
      { sets: [{ reps: 10 }, { reps: 10 }] },
      { sets: [{ reps: 12 }] },
    ]);
    expect(shown(nadja)?.exercises[0]?.sets[0]?.reps).toBe(11);
  });

  it('AC-019: someone saves before every try: five tries, then kept, and the queue goes on', async () => {
    seed();
    const enrico = await device(ENRICO);
    let busy = false;
    let count = 0;
    const nadja = await device(NADJA, {
      wrap: (inner) => ({
        ...inner,
        saveWorkout: async (...args) => {
          if (busy && args[1].id === W) {
            count += 1;
            const stored = fx.server.row(SPORT, 'workouts', W)!;
            fx.server.insertRows(SPORT, {
              workouts: [
                { ...stored, note: `x${count}`, edited_at: `2026-11-20T09:59:0${count}Z` },
              ],
            });
          }
          return inner.saveWorkout(...args);
        },
      }),
    });
    nadja.environment.setOnline(false);
    change(nadja, reps(11, 11));
    const other = { ...shown(nadja)!, id: uuid(101), name: 'F0223 Danach' };
    nadja.engine.enqueueStoreAction({ kind: 'saveWorkout', householdId: SPORT, workout: other });
    busy = true;
    await online(nadja);
    expect(count).toBe(5);
    expect(mark(nadja)).toBe('rejected');
    expect(shown(nadja)?.exercises[0]?.sets[0]?.reps).toBe(11);
    expect(nadja.said).toEqual(['„F0223 Kraft“ wurde nicht gespeichert.']);
    expect(fx.server.row(SPORT, 'workouts', uuid(101))).toBeDefined();
    // The next change sends it again.
    busy = false;
    change(nadja, reps(12, 12));
    await all();
    expect(shown(enrico)?.exercises[0]?.sets.map((one) => one.reps)).toEqual([11, 12]);
  });

  it('the pull for the merge fails: it waits and is merged later, nothing is lost or said', async () => {
    seed();
    const [nadja, enrico] = [await device(NADJA), await device(ENRICO)];
    nadja.environment.setOnline(false);
    change(nadja, reps(11, 11));
    change(enrico, reps(21, 12));
    await all();
    for (let time = 0; time < 3; time += 1) {
      fx.server.failNext('sync_pull', new TransportError('transient', 'network', 0));
    }
    await online(nadja);
    await vi.advanceTimersByTimeAsync(60_000);
    await all();
    expect(sets()).toEqual({ 11: 11, 12: 10, 21: 12 });
    expect(nadja.said).toEqual([]);
  });

  it('AC-020: a training whose person left meanwhile is refused and kept', async () => {
    seed();
    const nadja = await device(NADJA);
    nadja.environment.setOnline(false);
    change(nadja, reps(11, 11));
    const stored = fx.server.row(SPORT, 'workouts', W)!;
    fx.server.insertRows(SPORT, { workouts: [{ ...stored, member_id: null }] });
    await online(nadja);
    expect(mark(nadja)).toBe('rejected');
    expect(fx.server.row(SPORT, 'workouts', W)).toMatchObject({ member_id: null });
  });

  it('exercises this version cannot read are not merged away', async () => {
    seed();
    const nadja = await device(NADJA);
    nadja.environment.setOnline(false);
    change(nadja, reps(11, 11));
    const stored = fx.server.row(SPORT, 'workouts', W)!;
    const newer = [{ id: 'neu', what: 'später' }];
    fx.server.insertRows(SPORT, {
      workouts: [{ ...stored, exercises: newer, edited_at: '2026-11-20T09:59:00.000Z' }],
    });
    await online(nadja);
    expect(mark(nadja)).toBe('rejected');
    expect(fx.server.row(SPORT, 'workouts', W)?.exercises).toEqual(newer);
  });
});
