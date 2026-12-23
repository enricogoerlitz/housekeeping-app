// Spec 0111, tasks 4 and 5 (ADR-0024): trainings go through the offline queue, online and offline
// alike, one RPC per entry; the fake server answers save_workout and delete_workout with the rule
// table of the migration (saved, stale, deleted, tombstone, restore, former member).
import {
  addRoute,
  compareTimestamps,
  toggleRouteTop,
  signOutWarning,
  type Workout,
} from '@housekeeping/core';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { readAppVersionState, startAppVersionCheck, stopAppVersionCheck } from './app-version';
import { createEngine, onWriteRejected, unsentStoreChangeCount, type Engine } from './backend';
import { fakeEnvironment, withBackend } from './backend-test-helpers';
import {
  deleteWorkout,
  discardWorkout,
  recentSportKeys,
  restoreWorkout,
  saveWorkout,
  SPORT_TYPES,
  sportType,
  type WorkoutInput,
} from './commands-workouts';
import { changeTraining } from './commands-training';
import { createMemoryStorage } from './storage';
import { getData, queueStoreAction } from './store';
import { TransportError } from './transport';

const fx = withBackend();

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SPORT = uuid(1);
const ENRICO = uuid(21);
const NADJA = uuid(22);
const ELSEWHERE = uuid(9);

const passive: Engine[] = [];
afterEach(() => {
  for (const engine of passive.splice(0)) engine.stop();
  stopAppVersionCheck();
});

/** The sport household with Enrico and Nadja (UUIDs, as in production) and Enrico's device. */
async function start(rows: Record<string, unknown>[] = []): Promise<Engine> {
  fx.server.addProfile({ id: ENRICO, name: 'Enrico', email: 'enrico@sport.example' });
  fx.server.addProfile({ id: NADJA, name: 'Nadja', email: 'nadja@sport.example' });
  fx.server.addHousehold({ id: SPORT, name: 'Sport' }, [ENRICO, NADJA]);
  if (rows.length > 0) fx.server.insertRows(SPORT, { workouts: rows.map(serverRow) });
  return fx.startAs(ENRICO);
}

function serverRow(change: Record<string, unknown>) {
  return {
    id: uuid(100),
    member_id: ENRICO,
    sport_key: 'strength',
    name: 'Oberkörper',
    date: '2026-11-19',
    duration_s: 3480,
    note: null,
    exercises: [],
    edited_at: '2026-11-19T18:00:00.000Z',
    ...change,
  } as { id: string } & Record<string, unknown>;
}

async function nadjasDevice(): Promise<Engine> {
  const engine = createEngine({
    transport: fx.server.transport(NADJA),
    storage: createMemoryStorage(),
    userId: NADJA,
    environment: fakeEnvironment(),
  });
  passive.push(engine);
  await engine.start();
  await fx.settle(engine);
  return engine;
}

const input = (change: Partial<WorkoutInput> = {}): WorkoutInput => ({
  memberId: ENRICO,
  sportKey: 'strength',
  name: 'Oberkörper',
  date: '2026-11-20',
  durationS: 3480,
  note: 'Schulter ok',
  ...change,
});

const visible = (id: string) => getData().workouts.find((workout) => workout.id === id);
const mark = (id: string) => getData().workoutSync[id];
const sent = () =>
  fx.calls.filter((call) => call.fn === 'saveWorkout' || call.fn === 'deleteWorkout');
const offline = () => fx.environment.setOnline(false);
async function online() {
  fx.environment.setOnline(true);
  await fx.settle();
}

describe('saving a training (REQ-001, REQ-005)', () => {
  it('AC-001: saved online, one save_workout call, and Nadja sees it after her sync', async () => {
    await start();
    const now = new Date().toISOString();
    const saved = saveWorkout(input());
    expect(saved).toMatchObject({ householdId: SPORT, memberId: ENRICO, exercises: [] });
    expect(saved.editedAt).toBe(now);
    expect(saved.id).toMatch(/^[0-9a-f-]{36}$/);
    await fx.settle();
    expect(sent().map((call) => call.fn)).toEqual(['saveWorkout']);
    expect(fx.server.row(SPORT, 'workouts', saved.id)).toMatchObject({
      member_id: ENRICO,
      duration_s: 3480,
      note: 'Schulter ok',
    });
    expect(mark(saved.id)).toBeUndefined();
    const nadja = await nadjasDevice();
    const seen = nadja.getState()?.households[SPORT]?.workouts ?? [];
    expect(seen).toEqual([{ ...saved, editedAt: expect.any(String), updatedBy: ENRICO }]);
    // The server keeps the device's time (capped to its now(), AC-035).
    expect(compareTimestamps(String(seen[0]?.editedAt), saved.editedAt)).toBe(0);
  });

  it('AC-002, AC-024: two trainings saved offline show at once as pending and both go out', async () => {
    await start();
    offline();
    const first = saveWorkout(input({ sportKey: 'running', name: null, durationS: 2700 }));
    const second = saveWorkout(input({ sportKey: 'yoga', name: null }));
    expect(visible(first.id)).toEqual(first);
    expect(mark(first.id)).toBe('pending');
    expect(mark(second.id)).toBe('pending');
    await fx.settle();
    expect(sent()).toEqual([]);
    await online();
    expect(sent().map((call) => call.fn)).toEqual(['saveWorkout', 'saveWorkout']);
    expect(getData().workoutSync).toEqual({});
    expect(fx.server.rows(SPORT, 'workouts')).toHaveLength(2);
  });

  it('AC-017: a change offline shows at once, keeps the exercises and arrives whole', async () => {
    const exercises = [{ id: uuid(300), name: 'Bankdrücken', sets: [{ id: uuid(301), reps: 8 }] }];
    await start([{ exercises }]);
    offline();
    saveWorkout(input({ id: uuid(100), durationS: 3720 }));
    expect(visible(uuid(100))).toMatchObject({ durationS: 3720, exercises });
    expect(mark(uuid(100))).toBe('pending');
    await online();
    expect(mark(uuid(100))).toBeUndefined();
    expect(fx.server.row(SPORT, 'workouts', uuid(100))).toMatchObject({
      duration_s: 3720,
      exercises,
    });
  });

  it('AC-018, replaced by spec 0223 AC-003: an older offline Notiz and Nadja’s newer Dauer both stay', async () => {
    await start();
    vi.setSystemTime(new Date('2026-11-20T17:00:00Z'));
    const saved = saveWorkout(input());
    await fx.settle();
    offline();
    vi.setSystemTime(new Date('2026-11-20T18:30:00Z'));
    saveWorkout(input({ id: saved.id, note: 'Notiz von Enrico' }));
    vi.setSystemTime(new Date('2026-11-20T19:00:00Z'));
    const nadjas: Workout = { ...saved, durationS: 3900, editedAt: new Date().toISOString() };
    expect(await fx.server.transport(NADJA).saveWorkout(SPORT, nadjas, false)).toBe('saved');
    vi.setSystemTime(new Date('2026-11-20T20:00:00Z'));
    await online();
    expect(fx.server.row(SPORT, 'workouts', saved.id)).toMatchObject({
      duration_s: 3900,
      note: 'Notiz von Enrico',
    });
    expect(visible(saved.id)).toMatchObject({ durationS: 3900, note: 'Notiz von Enrico' });
    expect(mark(saved.id)).toBeUndefined();
  });

  it('AC-019, replaced by spec 0223 AC-003: a newer offline Notiz leaves Nadja’s older Dauer', async () => {
    await start();
    vi.setSystemTime(new Date('2026-11-20T17:00:00Z'));
    const saved = saveWorkout(input());
    await fx.settle();
    vi.setSystemTime(new Date('2026-11-20T18:30:00Z'));
    const nadjas: Workout = { ...saved, durationS: 3900, editedAt: new Date().toISOString() };
    await fx.server.transport(NADJA).saveWorkout(SPORT, nadjas, false);
    offline();
    vi.setSystemTime(new Date('2026-11-20T19:00:00Z'));
    saveWorkout(input({ id: saved.id, note: 'Notiz von Enrico' }));
    vi.setSystemTime(new Date('2026-11-20T20:00:00Z'));
    await online();
    expect(fx.server.row(SPORT, 'workouts', saved.id)).toMatchObject({
      duration_s: 3900,
      note: 'Notiz von Enrico',
      // Merged: 1 ms after the later of the two.
      edited_at: '2026-11-20T19:00:00.001Z',
    });
  });

  it('AC-011: a sport key of a newer version is sent back unchanged', async () => {
    await start([{ sport_key: 'padel' }]);
    saveWorkout(input({ id: uuid(100), sportKey: 'padel', durationS: 3600 }));
    await fx.settle();
    const call = sent()[0];
    expect((call?.args[1] as Workout).sportKey).toBe('padel');
    expect(sportType('padel')).toMatchObject({ name: 'Sonstiges', known: false });
  });

  it('AC-003, AC-034: invalid input is refused before anything is queued', async () => {
    await start([{ member_id: null }]);
    expect(() => saveWorkout(input({ durationS: 0 }))).toThrow();
    expect(() => saveWorkout(input({ name: 'x'.repeat(81) }))).toThrow();
    expect(() => saveWorkout(input({ date: '20.11.2026' }))).toThrow();
    // AC-012: a new training needs a sport this version knows.
    expect(() => saveWorkout(input({ sportKey: 'padel' }))).toThrow('Sportart');
    // REQ-001: the person is a member of the household.
    expect(() => saveWorkout(input({ memberId: ELSEWHERE }))).toThrow('Person');
    // AC-038: a former member's training is read only.
    expect(() => saveWorkout(input({ id: uuid(100) }))).toThrow('Ehemaliges Mitglied');
    await fx.settle();
    expect(sent()).toEqual([]);
    expect(unsentStoreChangeCount()).toBe(0);
  });
});

describe('deleting a training (REQ-006)', () => {
  it('AC-020: deleted offline, gone at once, and after sending on every device', async () => {
    await start([{}]);
    const nadja = await nadjasDevice();
    offline();
    const deleted = deleteWorkout(uuid(100));
    expect(deleted).toMatchObject({ id: uuid(100), durationS: 3480 });
    expect(visible(uuid(100))).toBeUndefined();
    expect(unsentStoreChangeCount()).toBe(1);
    await online();
    expect(sent().map((call) => call.fn)).toEqual(['deleteWorkout']);
    expect(fx.server.row(SPORT, 'workouts', uuid(100))).toBeUndefined();
    await nadja.pull();
    expect(nadja.getState()?.households[SPORT]?.workouts).toEqual([]);
  });

  it('AC-021: "Rückgängig" brings it back with the same id, also on the server', async () => {
    await start([{}]);
    const deleted = deleteWorkout(uuid(100));
    if (!deleted) throw new Error('fixture');
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', uuid(100))).toBeUndefined();
    vi.setSystemTime(new Date('2026-11-20T10:00:05Z'));
    restoreWorkout(deleted);
    expect(visible(uuid(100))).toMatchObject({ durationS: 3480 });
    await fx.settle();
    const restored = fx.server.row(SPORT, 'workouts', uuid(100));
    expect(restored).toMatchObject({ duration_s: 3480 });
    expect(compareTimestamps(String(restored?.edited_at), '2026-11-20T10:00:05Z')).toBe(0);
    expect(mark(uuid(100))).toBeUndefined();
  });

  it('AC-021: "Rückgängig" before the deletion was sent sends only the restored state', async () => {
    await start([{}]);
    offline();
    const deleted = deleteWorkout(uuid(100));
    if (!deleted) throw new Error('fixture');
    restoreWorkout(deleted);
    await online();
    expect(sent().map((call) => call.fn)).toEqual(['saveWorkout']);
    // Nothing was deleted on the server, so it is a plain save (security check 0111).
    expect(sent()[0]?.args[2]).toBeFalsy();
    expect(fx.server.row(SPORT, 'workouts', uuid(100))).toBeDefined();
  });

  it('security check 0111: an unsent "Rückgängig" does not bring back what Nadja deleted meanwhile', async () => {
    await start([{}]);
    offline();
    const deleted = deleteWorkout(uuid(100));
    if (!deleted) throw new Error('fixture');
    restoreWorkout(deleted);
    await fx.server.transport(NADJA).deleteWorkout(SPORT, uuid(100), new Date().toISOString());
    await online();
    expect(fx.server.row(SPORT, 'workouts', uuid(100))).toBeUndefined();
  });

  it('AC-022: an offline change of a training Nadja deleted meanwhile stays deleted, no error', async () => {
    await start([{}]);
    const rejected: string[] = [];
    const stop = onWriteRejected((message) => rejected.push(message));
    offline();
    saveWorkout(input({ id: uuid(100), note: 'Spät' }));
    await fx.server.transport(NADJA).deleteWorkout(SPORT, uuid(100), new Date().toISOString());
    await online();
    stop();
    expect(fx.server.row(SPORT, 'workouts', uuid(100))).toBeUndefined();
    expect(visible(uuid(100))).toBeUndefined();
    expect(getData().workoutSync).toEqual({});
    // Spec 0201, REQ-001: no error state, but the device says the change was not taken.
    expect(rejected).toEqual([
      '„Oberkörper“ wurde inzwischen gelöscht – deine Änderung ist nicht gespeichert.',
    ]);
  });

  it('AC-023: saved offline and deleted before sending: nothing goes to the server', async () => {
    await start();
    offline();
    const saved = saveWorkout(input());
    expect(deleteWorkout(saved.id)?.id).toBe(saved.id);
    expect(visible(saved.id)).toBeUndefined();
    expect(unsentStoreChangeCount()).toBe(0);
    await online();
    expect(sent()).toEqual([]);
  });

  it("AC-039: a former member's training can be deleted", async () => {
    await start([{ member_id: null }]);
    deleteWorkout(uuid(100));
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', uuid(100))).toBeUndefined();
  });

  it('an unknown training: nothing to delete, nothing queued', async () => {
    await start();
    expect(deleteWorkout(uuid(404))).toBeUndefined();
    expect(unsentStoreChangeCount()).toBe(0);
  });
});

describe('sending and its failure paths (REQ-007)', () => {
  it('AC-025: a waiting training survives a reload and is sent later', async () => {
    await start();
    offline();
    const saved = saveWorkout(input());
    await fx.settle();
    await fx.startAs(ENRICO);
    expect(visible(saved.id)).toEqual(saved);
    expect(mark(saved.id)).toBe('pending');
    await online();
    expect(sent().map((call) => call.fn)).toEqual(['saveWorkout']);
    expect(fx.server.row(SPORT, 'workouts', saved.id)).toBeDefined();
  });

  it('a transient failure keeps "Wird gesendet" and retries', async () => {
    await start();
    fx.server.failNext('save_workout', new TransportError('transient', 'http_503', 503));
    const saved = saveWorkout(input());
    await vi.advanceTimersByTimeAsync(0);
    expect(mark(saved.id)).toBe('pending');
    await fx.settle();
    expect(sent().map((call) => call.fn)).toEqual(['saveWorkout', 'saveWorkout']);
    expect(mark(saved.id)).toBeUndefined();
    expect(fx.server.row(SPORT, 'workouts', saved.id)).toBeDefined();
  });

  it('AC-026: refused for good: "Nicht gespeichert", not sent again until changed', async () => {
    await start();
    fx.server.failNext('save_workout', new TransportError('permanent', 'invalid_workout', 400));
    const saved = saveWorkout(input());
    await fx.settle();
    expect(mark(saved.id)).toBe('rejected');
    expect(visible(saved.id)).toEqual(saved);
    expect(unsentStoreChangeCount()).toBe(1);
    // Online again, a pull, a reload: it is not sent again.
    await fx.settle();
    await fx.startAs(ENRICO);
    expect(mark(saved.id)).toBe('rejected');
    await fx.settle();
    expect(sent()).toEqual([]);
    // Changed again: sent, and saved.
    saveWorkout(input({ id: saved.id, durationS: 3600 }));
    expect(mark(saved.id)).toBe('pending');
    await fx.settle();
    expect(sent().map((call) => call.fn)).toEqual(['saveWorkout']);
    expect(mark(saved.id)).toBeUndefined();
    expect(fx.server.row(SPORT, 'workouts', saved.id)).toMatchObject({ duration_s: 3600 });
  });

  it('AC-026: "Verwerfen" removes a refused training that never reached the server', async () => {
    await start();
    fx.server.failNext('save_workout', new TransportError('permanent', 'invalid_member', 409));
    const saved = saveWorkout(input());
    await fx.settle();
    expect(mark(saved.id)).toBe('rejected');
    discardWorkout(saved.id);
    expect(visible(saved.id)).toBeUndefined();
    expect(unsentStoreChangeCount()).toBe(0);
    expect(await fx.storage.get('queue')).toEqual([]);
    discardWorkout(saved.id);
    expect(unsentStoreChangeCount()).toBe(0);
  });

  it('AC-040: Nadja left meanwhile: the offline change is refused, "Verwerfen" shows the server state', async () => {
    await start([{ member_id: NADJA }]);
    offline();
    saveWorkout(input({ id: uuid(100), memberId: NADJA, durationS: 3600 }));
    await fx.server.transport(NADJA).removeMember(SPORT, NADJA);
    await online();
    expect(mark(uuid(100))).toBe('rejected');
    expect(visible(uuid(100))).toMatchObject({ durationS: 3600 });
    discardWorkout(uuid(100));
    expect(visible(uuid(100))).toMatchObject({ memberId: null, durationS: 3480 });
    expect(mark(uuid(100))).toBeUndefined();
  });

  it('AC-030: an entry for a household the user does not belong to is refused and not kept', async () => {
    await start([{}]);
    const foreign: Workout = {
      ...(visible(uuid(100)) as Workout),
      id: uuid(500),
      householdId: ELSEWHERE,
    };
    restoreWorkout(foreign);
    expect(unsentStoreChangeCount()).toBe(1);
    await fx.settle();
    expect(sent().map((call) => call.fn)).toEqual(['saveWorkout']);
    expect(unsentStoreChangeCount()).toBe(0);
    expect(await fx.storage.get('queue')).toEqual([]);
  });

  it('ADR-0024, 5: refused trainings go with the household when the membership ends', async () => {
    const engine = await start();
    fx.server.failNext('save_workout', new TransportError('permanent', 'invalid_workout', 400));
    saveWorkout(input());
    await fx.settle();
    expect(unsentStoreChangeCount()).toBe(1);
    await fx.server.transport(ENRICO).removeMember(SPORT, ENRICO);
    await engine.pull();
    expect(engine.getState()?.households[SPORT]).toBeUndefined();
    expect(unsentStoreChangeCount()).toBe(0);
    expect(await fx.storage.get('queue')).toEqual([]);
  });

  it('AC-027: unsent trainings count for the sign-out warning', async () => {
    await start([{}]);
    offline();
    saveWorkout(input());
    expect(signOutWarning(unsentStoreChangeCount())).toBe(
      '1 Änderung ist noch nicht gesendet. Beim Abmelden geht sie verloren.',
    );
    deleteWorkout(uuid(100));
    expect(unsentStoreChangeCount()).toBe(2);
  });

  it('AC-028: below the minimum version a training is shown as pending and sent after the update', async () => {
    startAppVersionCheck({
      own: '2026.12.4',
      environment: fx.environment,
      readLatest: () => Promise.resolve('2026.12.5'),
      readMin: () => Promise.resolve('2026.12.5'),
    });
    await start();
    expect(readAppVersionState()).toBe('nicht-unterstuetzt');
    const saved = saveWorkout(input());
    await fx.settle();
    expect(mark(saved.id)).toBe('pending');
    expect(sent()).toEqual([]);
    stopAppVersionCheck();
    await fx.settle();
    expect(sent().map((call) => call.fn)).toEqual(['saveWorkout']);
    expect(mark(saved.id)).toBeUndefined();
  });

  it('AC-029: a store action and a training wait together; both arrive in order', async () => {
    await start();
    const sport = getData();
    expect(sport.household.id).toBe(SPORT);
    fx.server.insertRows(SPORT, {
      articles: [{ id: uuid(600), name: 'Milch', name_key: 'milch', synonym_keys: [] }],
      shopping_items: [{ id: uuid(601), article_id: uuid(600), checked: false, check_seq: 0 }],
    });
    await fx.settle();
    offline();
    queueStoreAction({ kind: 'check', itemId: uuid(601), checked: true });
    const saved = saveWorkout(input());
    expect(unsentStoreChangeCount()).toBe(2);
    await online();
    expect(fx.calls.map((call) => call.fn)).toEqual(['setItemChecked', 'saveWorkout']);
    expect(fx.server.row(SPORT, 'shopping_items', uuid(601))).toMatchObject({ checked: true });
    expect(fx.server.row(SPORT, 'workouts', saved.id)).toBeDefined();
  });

  it('a refused store action is still dropped, as before (AC-029)', async () => {
    await start();
    fx.server.insertRows(SPORT, {
      articles: [{ id: uuid(600), name: 'Milch', name_key: 'milch', synonym_keys: [] }],
      shopping_items: [{ id: uuid(601), article_id: uuid(600), checked: false, check_seq: 0 }],
    });
    await fx.settle();
    fx.server.failNext(
      'set_shopping_item_checked',
      new TransportError('permanent', 'invalid_change', 400),
    );
    queueStoreAction({ kind: 'check', itemId: uuid(601), checked: true });
    await fx.settle();
    expect(unsentStoreChangeCount()).toBe(0);
  });
});

describe('the list helpers of @housekeeping/api (REQ-002)', () => {
  it('AC-007, AC-009: recentSportKeys and the sport list come from core', () => {
    expect(recentSportKeys([])).toEqual(SPORT_TYPES.slice(0, 3).map((sport) => sport.key));
  });

  it('signed out, nothing can be saved', () => {
    expect(() => saveWorkout(input())).toThrow();
  });
});

describe('Strecke (spec 0139)', () => {
  const track = {
    distanceM: 8200,
    intensity: 'g1',
    avgHr: 148,
    splits: [{ distanceM: 1000, durationS: 352 }],
  };

  it('AC-001: a run with its Strecke reaches the server and Nadja', async () => {
    await start();
    const saved = saveWorkout(input({ sportKey: 'running', durationS: 2790, track }));
    expect(saved.track).toEqual(track);
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', saved.id)).toMatchObject({ track });
    const nadja = await nadjasDevice();
    const seen = nadja.getState()?.households[SPORT]?.workouts ?? [];
    expect(seen[0]?.track).toEqual(track);
  });

  it('AC-021: offline it waits as pending and goes out with the network', async () => {
    await start();
    offline();
    const saved = saveWorkout(
      input({ sportKey: 'running', durationS: 1710, track: { distanceM: 5200 } }),
    );
    expect(visible(saved.id)?.track).toEqual({ distanceM: 5200 });
    expect(mark(saved.id)).toBe('pending');
    await online();
    expect(mark(saved.id)).toBeUndefined();
    expect(fx.server.row(SPORT, 'workouts', saved.id)).toMatchObject({
      track: { distanceM: 5200 },
    });
  });

  it('AC-004: a document without the key keeps the stored Strecke, the sheet without track input too', async () => {
    await start([serverRow({ sport_key: 'running', track })]);
    const stored = visible(uuid(100));
    expect(stored?.track).toEqual(track);
    if (!stored) throw new Error('missing');
    const { track: _ignored, ...older } = stored;
    queueStoreAction({
      kind: 'saveWorkout',
      householdId: SPORT,
      workout: { ...older, note: 'ältere App', editedAt: new Date().toISOString() },
    });
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', uuid(100))).toMatchObject({
      note: 'ältere App',
      track,
    });
    saveWorkout(input({ id: uuid(100), sportKey: 'running', note: 'Blatt' }));
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', uuid(100))).toMatchObject({ note: 'Blatt', track });
  });

  it('AC-019: track null clears the Strecke', async () => {
    await start([serverRow({ sport_key: 'running', track })]);
    saveWorkout(input({ id: uuid(100), sportKey: 'strength', track: null }));
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', uuid(100))).toMatchObject({ track: null });
    expect(visible(uuid(100))?.track).toBeNull();
  });

  it('AC-004: a Strecke this version cannot read survives the sheet, which shows it empty', async () => {
    const unreadable = { distanceM: 8200, avgHr: 999 };
    await start([serverRow({ sport_key: 'running', track: unreadable })]);
    expect(visible(uuid(100))).not.toHaveProperty('track');
    saveWorkout(input({ id: uuid(100), sportKey: 'running', note: 'Blatt', track: null }));
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', uuid(100))).toMatchObject({
      note: 'Blatt',
      track: unreadable,
    });
  });

  it('AC-002: an invalid Strecke is refused on the device', async () => {
    await start();
    expect(() => saveWorkout(input({ sportKey: 'running', track: { avgHr: 300 } }))).toThrow();
    expect(sent()).toEqual([]);
  });
});

describe('Routen (spec 0144)', () => {
  const routes = [
    { id: uuid(301), grade: '6A', color: 'yellow', attempts: 1, result: 'flash' },
    { id: uuid(302), grade: '6B+', attempts: 4, result: 'project', wall: 'Überhang' },
  ];

  it('AC-001: Routen of a training reach the server and Nadja', async () => {
    await start([serverRow({ sport_key: 'bouldering', routes: [] })]);
    changeTraining(uuid(100), (workout) => ({ ...workout, routes }));
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', uuid(100))).toMatchObject({ routes });
    const nadja = await nadjasDevice();
    const seen = nadja.getState()?.households[SPORT]?.workouts ?? [];
    expect(seen[0]?.routes).toEqual(routes);
  });

  it('AC-024: offline a new route and its top wait as pending and go out with the network', async () => {
    await start([serverRow({ sport_key: 'bouldering', routes: [] })]);
    offline();
    changeTraining(uuid(100), (workout) =>
      toggleRouteTop(addRoute(workout, { grade: '6A' }, uuid(303)), uuid(303)),
    );
    expect(visible(uuid(100))?.routes).toEqual([
      { id: uuid(303), grade: '6A', attempts: 1, result: 'flash' },
    ]);
    expect(mark(uuid(100))).toBe('pending');
    await online();
    expect(mark(uuid(100))).toBeUndefined();
    expect(fx.server.row(SPORT, 'workouts', uuid(100))).toMatchObject({
      routes: [{ id: uuid(303), grade: '6A', attempts: 1, result: 'flash' }],
    });
  });

  it('AC-004: the sheet keeps the Routen; a new training starts with none', async () => {
    await start([serverRow({ sport_key: 'bouldering', routes })]);
    saveWorkout(input({ id: uuid(100), sportKey: 'bouldering', note: 'Blatt' }));
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', uuid(100))).toMatchObject({ note: 'Blatt', routes });
    expect(saveWorkout(input()).routes).toEqual([]);
  });

  it('AC-025: Routen this version cannot read are not sent and survive a change', async () => {
    const unreadable = [{ id: uuid(304), attempts: 0, grade: '6Z' }];
    await start([serverRow({ sport_key: 'bouldering', routes: unreadable })]);
    expect(visible(uuid(100))).not.toHaveProperty('routes');
    changeTraining(uuid(100), (workout) => ({ ...workout, note: 'neu' }));
    await fx.settle();
    const call = sent().at(-1);
    expect(JSON.stringify(call)).not.toContain('"routes"');
    expect(fx.server.row(SPORT, 'workouts', uuid(100))).toMatchObject({
      note: 'neu',
      routes: unreadable,
    });
  });

  it('AC-002: invalid Routen are refused on the device', async () => {
    await start([serverRow({ sport_key: 'bouldering', routes: [] })]);
    expect(() =>
      changeTraining(uuid(100), (workout) => ({
        ...workout,
        routes: [{ id: uuid(305), attempts: 1000 }],
      })),
    ).toThrow();
    expect(sent()).toEqual([]);
  });
});
