// Spec 0188: a pull that hangs (the server or the session never answers, IndexedDB never finishes
// a write) must not hold every later pull until the page is reloaded.
import type { PullRequest } from '@housekeeping/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createEngine, type Engine } from './backend';
import { fakeEnvironment, seededServer } from './backend-test-helpers';
import { DEMO_HOUSEHOLD_ID, ENRICO, NADJA } from './seed/demo';
import { createMemoryStorage, type Storage } from './storage';
import { TransportError, type Transport } from './transport';
import type { FakeServer } from './transport-fake';

const H = DEMO_HOUSEHOLD_ID;
/** Spec 0188, Entscheidung 2: a pull stage that has not answered after 30 s is given up. */
const STAGE_LIMIT_MS = 30_000;

let server: FakeServer;
const engines: Engine[] = [];

/** A held answer: the test decides when (and whether) it arrives. */
function held<T>() {
  let release: (value: T) => void = () => undefined;
  const promise = new Promise<T>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

/**
 * The fake server's transport, with pulls the test can hold: `hold()` makes the next pull wait
 * for the returned release (its result is read from the server at the time of the call).
 */
function holdable(inner: Transport) {
  const requests: PullRequest[] = [];
  let next: ReturnType<typeof held<void>> | undefined;
  const transport: Transport = {
    ...inner,
    syncPull: async (request) => {
      requests.push(request);
      const gate = next;
      next = undefined;
      const result = inner.syncPull(request);
      if (gate) await gate.promise;
      return result;
    },
  };
  return {
    transport,
    requests,
    hold() {
      next = held<void>();
      return next.release;
    },
  };
}

/** Memory storage whose `setMany` can be held like a stuck IndexedDB transaction. */
function holdableStorage() {
  const inner = createMemoryStorage();
  let stuck = false;
  const storage: Storage = {
    ...inner,
    setMany: (entries) => (stuck ? new Promise<void>(() => undefined) : inner.setMany(entries)),
  };
  return {
    storage,
    inner,
    setStuck(value: boolean) {
      stuck = value;
    },
  };
}

/**
 * Memory storage that runs its calls one after another, like IndexedDB runs read-write
 * transactions on one store in the order they were created; `hold()` holds the next `setMany`,
 * `holdGet` the next read of a key.
 */
function orderedStorage() {
  const inner = createMemoryStorage();
  let tail: Promise<unknown> = Promise.resolve();
  let gate: Promise<void> | undefined;
  let heldKey: { key: string; gate: Promise<void> } | undefined;
  const queued = <T>(op: () => Promise<T>): Promise<T> => {
    const run = tail.then(op);
    tail = run.catch(() => undefined);
    return run;
  };
  const storage: Storage = {
    get: (key) => {
      const waitFor = heldKey?.key === key ? heldKey.gate : undefined;
      if (waitFor) heldKey = undefined;
      return queued(async () => {
        if (waitFor) await waitFor;
        return inner.get(key);
      });
    },
    setMany: (entries) => {
      const waitFor = gate;
      gate = undefined;
      return queued(async () => {
        if (waitFor) await waitFor;
        await inner.setMany(entries);
      });
    },
    del: (keys) => queued(() => inner.del(keys)),
    clear: () => queued(() => inner.clear()),
  };
  return {
    storage,
    inner,
    hold() {
      const next = held<void>();
      gate = next.promise;
      return next.release;
    },
    /** Holds the next read of `key`, and with it every call after it. */
    holdGet(key: string) {
      const next = held<void>();
      heldKey = { key, gate: next.promise };
      return next.release;
    },
  };
}

async function started(transport: Transport, userId = ENRICO, storage?: Storage) {
  const engine = createEngine({
    transport,
    storage: storage ?? createMemoryStorage(),
    userId,
    environment: fakeEnvironment(),
  });
  engines.push(engine);
  await engine.start();
  await vi.advanceTimersByTimeAsync(1_000);
  await engine.whenIdle();
  return engine;
}

const chat = (id: string, title: string) => ({
  id,
  conversation_id: `conv-${id}`,
  title,
  created_by: ENRICO,
  response_ids: [],
});

const chatTitles = (engine: Engine) =>
  (engine.getState()?.households[H]?.aiChats ?? []).map((entry) => entry.title).sort();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-22T10:00:00Z'));
  server = seededServer();
});

afterEach(() => {
  for (const engine of engines.splice(0)) engine.stop();
  vi.useRealTimers();
});

describe('spec 0188: a hanging pull does not block the sync', () => {
  it('AC-001: a pull whose answer never comes is given up after 30 s, and the next pull brings the new chat', async () => {
    const wire = holdable(server.transport(ENRICO));
    const engine = await started(wire.transport);
    wire.hold(); // never released
    void engine.pull();
    server.insertRows(H, { ai_chats: [chat('c1', 'R9 was steht heute an')] });
    await vi.advanceTimersByTimeAsync(STAGE_LIMIT_MS);
    // Like a call that timed out: no connection until a pull succeeds again (Entscheidung 3).
    expect(engine.getSyncState().status).toBe('offline');

    void engine.pull();
    await vi.advanceTimersByTimeAsync(0);
    await engine.whenIdle();
    expect(chatTitles(engine)).toEqual(['R9 was steht heute an']);
    expect(engine.getSyncState().status).toBe('idle');
  });

  it('AC-002: an answer that arrives before the limit still counts (spec 0093, AC-012)', async () => {
    const wire = holdable(server.transport(ENRICO));
    const engine = await started(wire.transport);
    server.insertRows(H, { ai_chats: [chat('c1', 'Noch rechtzeitig')] });
    const release = wire.hold();
    void engine.pull();
    await vi.advanceTimersByTimeAsync(STAGE_LIMIT_MS - 1_000);
    release();
    await vi.advanceTimersByTimeAsync(0);
    await engine.whenIdle();
    expect(chatTitles(engine)).toEqual(['Noch rechtzeitig']);
  });

  it('AC-003: a pull whose device write never finishes shows its data and does not hold the next pull', async () => {
    const device = holdableStorage();
    const wire = holdable(server.transport(ENRICO));
    const engine = await started(wire.transport, ENRICO, device.storage);
    device.setStuck(true);
    server.insertRows(H, { ai_chats: [chat('c1', 'Erster Chat')] });
    void engine.pull();
    await vi.advanceTimersByTimeAsync(0);
    expect(chatTitles(engine)).toEqual(['Erster Chat']);

    await vi.advanceTimersByTimeAsync(STAGE_LIMIT_MS);
    // The device storage is stuck, not the connection: writes stay possible.
    expect(engine.isOffline()).toBe(false);
    server.insertRows(H, { ai_chats: [chat('c2', 'Zweiter Chat')] });
    void engine.pull();
    await vi.advanceTimersByTimeAsync(0);
    expect(chatTitles(engine)).toEqual(['Erster Chat', 'Zweiter Chat']);
  });

  it('AC-004: the late answer of a given-up pull changes nothing', async () => {
    const wire = holdable(server.transport(ENRICO));
    const engine = await started(wire.transport);
    const releaseOld = wire.hold();
    void engine.pull(); // reads the server before the chat exists
    await vi.advanceTimersByTimeAsync(STAGE_LIMIT_MS);
    server.insertRows(H, { ai_chats: [chat('c1', 'Neuer Chat')] });
    await engine.pull();
    const synced = engine.getSyncState().lastSyncedAt;
    expect(chatTitles(engine)).toEqual(['Neuer Chat']);

    releaseOld();
    await vi.advanceTimersByTimeAsync(0);
    expect(chatTitles(engine)).toEqual(['Neuer Chat']);
    expect(engine.getSyncState().lastSyncedAt).toBe(synced);
  });

  it('AC-005: a given-up pull does not move the cursor: the next pull asks from the same point', async () => {
    const wire = holdable(server.transport(ENRICO));
    const engine = await started(wire.transport);
    wire.hold();
    void engine.pull();
    await vi.advanceTimersByTimeAsync(STAGE_LIMIT_MS);
    const given = wire.requests.at(-1);
    await engine.pull();
    expect(wire.requests.at(-1)).toEqual(given);
  });

  it('AC-006: after a device write that never finished, the next pull writes every household again', async () => {
    const device = holdableStorage();
    const wire = holdable(server.transport(ENRICO));
    const engine = await started(wire.transport, ENRICO, device.storage);
    device.setStuck(true);
    server.insertRows(H, { ai_chats: [chat('c1', 'Gespeicherter Chat')] });
    void engine.pull();
    await vi.advanceTimersByTimeAsync(STAGE_LIMIT_MS);
    device.setStuck(false);
    await engine.pull(); // nothing new on the server
    const stored = (await device.inner.get(`household:${H}`)) as {
      tables: Record<string, Record<string, { title?: string }>>;
    };
    expect(Object.values(stored.tables.ai_chats ?? {}).map((row) => row.title)).toEqual([
      'Gespeicherter Chat',
    ]);
  });

  it('AC-007 (foreign household): the late answer of a given-up pull does not bring back a household the user left', async () => {
    const wire = holdable(server.transport(NADJA));
    const storage = createMemoryStorage();
    const engine = await started(wire.transport, NADJA, storage);
    expect(engine.getState()?.households[H]).toBeDefined();
    const releaseOld = wire.hold();
    void engine.pull(); // still a member when the server answers
    await vi.advanceTimersByTimeAsync(STAGE_LIMIT_MS);
    await server.transport(NADJA).removeMember(H, NADJA);
    await engine.pull();
    expect(engine.getState()?.households[H]).toBeUndefined();

    releaseOld();
    await vi.advanceTimersByTimeAsync(1_000);
    await engine.whenIdle();
    expect(engine.getState()?.households[H]).toBeUndefined();
    expect(await storage.get(`household:${H}`)).toBeUndefined();
  });

  it('AC-008 (signed out): a hanging pull writes nothing after sign-out, also when its answer comes', async () => {
    const wire = holdable(server.transport(ENRICO));
    const storage = createMemoryStorage();
    const engine = await started(wire.transport, ENRICO, storage);
    const release = wire.hold();
    void engine.pull();
    await engine.resetLocalData();
    await vi.advanceTimersByTimeAsync(STAGE_LIMIT_MS);
    release();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await storage.get('meta')).toBeUndefined();
    expect(await storage.get(`household:${H}`)).toBeUndefined();
    expect(engine.getState()?.households).toEqual({});
  });

  it('AC-008 (signed out): a device write that hangs over the sign-out leaves nothing of the account', async () => {
    const device = orderedStorage();
    const wire = holdable(server.transport(ENRICO));
    const engine = await started(wire.transport, ENRICO, device.storage);
    server.insertRows(H, { ai_chats: [chat('c1', 'Vor dem Abmelden')] });
    const release = device.hold();
    void engine.pull();
    await vi.advanceTimersByTimeAsync(0);
    const signingOut = engine.resetLocalData();
    await vi.advanceTimersByTimeAsync(STAGE_LIMIT_MS);
    release();
    await signingOut;
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await device.inner.get('meta')).toBeUndefined();
    expect(await device.inner.get(`household:${H}`)).toBeUndefined();
  });

  it("AC-012 (signed out): the rest of a hanging device write does not delete in the next account's storage", async () => {
    const device = orderedStorage();
    const wire = holdable(server.transport(NADJA));
    const engine = await started(wire.transport, NADJA, device.storage);
    await server.transport(NADJA).removeMember(H, NADJA);
    const release = device.hold();
    void engine.pull(); // drops H: its device write hangs, the delete of H would follow it
    await vi.advanceTimersByTimeAsync(0);
    const signingOut = engine.resetLocalData();
    // The next account on this device (also a member of H) stores its copy after the clear.
    const nextAccount = device.storage.setMany([[`household:${H}`, { next: true }]]);
    release();
    await signingOut;
    await nextAccount;
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await device.inner.get(`household:${H}`)).toEqual({ next: true });
  });

  it("spec 0228, AC-016 (signed out): the clean-up of a lost household's photos writes no index any more", async () => {
    const device = orderedStorage();
    const engine = await started(server.transport(NADJA), NADJA, device.storage);
    const photo = (path: string) => ({ path, size: 1, at: 1 });
    await device.storage.setMany([['media-index', [photo(`${H}/a.jpg`), photo('other/b.jpg')]]]);
    await server.transport(NADJA).removeMember(H, NADJA);
    const release = device.holdGet('media-index');
    void engine.pull(); // drops H, then its photos: reading their index hangs
    await vi.advanceTimersByTimeAsync(0);
    const signingOut = engine.resetLocalData();
    release();
    await signingOut;
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await device.inner.get('media-index')).toBeUndefined();
  });

  it("spec 0228, AC-016 (signed out): a start still loading does not empty the next account's storage", async () => {
    const device = orderedStorage();
    const engine = createEngine({
      transport: server.transport(NADJA),
      storage: device.storage,
      userId: NADJA,
      environment: fakeEnvironment(),
    });
    engines.push(engine);
    const release = device.holdGet('meta');
    const loading = engine.load();
    const signingOut = engine.resetLocalData();
    const nextAccount = device.storage.setMany([['queue', ['next']]]);
    release();
    await Promise.all([loading, signingOut, nextAccount]);
    expect(await device.inner.get('queue')).toEqual(['next']);
  });

  it('AC-009 (invalid answer): a refused pull after a given-up one applies nothing and the next pull runs', async () => {
    const wire = holdable(server.transport(ENRICO));
    const engine = await started(wire.transport);
    wire.hold();
    void engine.pull();
    await vi.advanceTimersByTimeAsync(STAGE_LIMIT_MS);
    server.insertRows(H, { ai_chats: [chat('c1', 'Nach dem Fehler')] });
    server.failNext('sync_pull', new TransportError('permanent', 'invalid_response'));
    await engine.pull();
    expect(chatTitles(engine)).toEqual([]);
    await engine.pull();
    expect(chatTitles(engine)).toEqual(['Nach dem Fehler']);
    expect(engine.getSyncState().status).toBe('idle');
  });

  it('AC-010: a store action is sent while a pull hangs and is confirmed by the pull after it', async () => {
    const wire = holdable(server.transport(ENRICO));
    const engine = await started(wire.transport);
    const milk = engine
      .getState()
      ?.households[H]?.items.find((item) => !item.checked && item.articleId !== undefined);
    if (!milk) throw new Error('fixture');
    wire.hold();
    void engine.pull();
    engine.enqueueStoreAction({ kind: 'check', itemId: milk.id, checked: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(server.row(H, 'shopping_items', milk.id)).toMatchObject({ checked: true });

    await vi.advanceTimersByTimeAsync(STAGE_LIMIT_MS);
    await engine.pull();
    expect(engine.unsentStoreChanges()).toBe(0);
    const shown = engine.getState()?.households[H]?.items.find((item) => item.id === milk.id);
    expect(shown?.checked).toBe(true);
    expect(shown?.pendingSync).toBeUndefined();
  });
});
