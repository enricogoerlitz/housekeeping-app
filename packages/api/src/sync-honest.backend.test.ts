// Spec 0192: the sync tells the truth — the last sync survives a restart, a failed save keeps its
// window, a failed first pull is tried again in seconds, a failing device store is no crash.
import { describe, expect, it, vi } from 'vitest';

import {
  createEngine,
  hasPulledThisSession,
  onWriteRejected,
  startBackend,
  stopBackend,
  syncNow,
  WRITE_REJECTED_MESSAGE,
} from './backend';
import { withBackend, H } from './backend-test-helpers';
import { setItemNote } from './commands-shopping';
import { ENRICO } from './seed/demo';
import { createMemoryStorage, type Storage } from './storage';
import { commitHeld, commitWatched, getData, NotSavedError } from './store';
import { TransportError } from './transport';

const fx = withBackend();

function firstItem() {
  const item = getData().items.find((candidate) => !candidate.checked);
  if (!item) throw new Error('fixture: no open item');
  return item;
}

const noteOf = (itemId: string) =>
  getData().items.find((item) => item.id === itemId)?.contributions[0]?.note;

describe('REQ-003: the last sync survives a restart', () => {
  it('AC-007: a start without network shows when this device last synced', async () => {
    const engine = await fx.startEnrico();
    const synced = engine.getSyncState().lastSyncedAt;
    expect(synced).toBeDefined();
    engine.stop();

    fx.environment.setOnline(false);
    const offline = createEngine({
      transport: fx.server.transport(ENRICO),
      storage: fx.storage,
      userId: ENRICO,
      environment: fx.environment,
    });
    await offline.load();
    expect(offline.getSyncState().lastSyncedAt).toBe(synced);
  });

  it('the restored last sync is no pull of this session (security check 0071 stays)', async () => {
    await fx.startEnrico();
    await stopBackend();
    fx.environment.setOnline(false);
    const engine = await startBackend({
      transport: fx.server.transport(ENRICO),
      storage: fx.storage,
      userId: ENRICO,
      environment: fx.environment,
    });
    expect(engine.getSyncState().lastSyncedAt).toBeDefined();
    expect(hasPulledThisSession()).toBe(false);
    fx.environment.setOnline(true);
    await fx.settle();
    expect(hasPulledThisSession()).toBe(true);
  });

  it('the stored last sync never runs ahead of the data on the device', async () => {
    const inner = createMemoryStorage();
    let failPull = false;
    const storage: Storage = {
      ...inner,
      setMany: (entries) =>
        failPull && entries.some(([key]) => key === 'small')
          ? Promise.reject(new Error('QuotaExceededError'))
          : inner.setMany(entries),
    };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const engine = createEngine({
      transport: fx.server.transport(ENRICO),
      storage,
      userId: ENRICO,
      environment: fx.environment,
    });
    try {
      await engine.start();
      await fx.settle(engine);
      const stored = () =>
        (inner.get('meta') as Promise<{ lastSyncedAt?: string }>).then((m) => m.lastSyncedAt);
      await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
      await engine.whenIdle();
      const first = await stored();
      expect(first).toBe(engine.getSyncState().lastSyncedAt);
      await vi.advanceTimersByTimeAsync(1000);
      failPull = true;
      await engine.pull();
      expect(engine.getSyncState().lastSyncedAt).not.toBe(first);
      const item = engine.getState()?.households[H]?.items.find((candidate) => !candidate.checked);
      if (!item) throw new Error('fixture');
      engine.enqueueStoreAction({ kind: 'notAvailable', itemId: item.id, value: true });
      await fx.settle(engine);
      expect(await stored()).toBe(first);
    } finally {
      warn.mockRestore();
      engine.stop();
    }
  });

  it('AC-008: data stored for another account shows no last sync', async () => {
    const engine = await fx.startEnrico();
    engine.stop();
    const other = createEngine({
      transport: fx.server.transport('someone-else'),
      storage: fx.storage,
      userId: 'someone-else',
      environment: fx.environment,
    });
    await other.load();
    expect(other.getSyncState().lastSyncedAt).toBeUndefined();
  });
});

describe('REQ-004: a failing device store is no crash', () => {
  it('AC-009: storing the queue fails, the next write that works carries the check', async () => {
    const inner = createMemoryStorage();
    let failing = false;
    const storage: Storage = {
      ...inner,
      setMany: (entries) =>
        failing ? Promise.reject(new Error('QuotaExceededError')) : inner.setMany(entries),
    };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const engine = createEngine({
      transport: fx.server.transport(ENRICO),
      storage,
      userId: ENRICO,
      environment: fx.environment,
    });
    await engine.start();
    await fx.settle(engine);
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);
    try {
      fx.environment.setOnline(false);
      const item = engine.getState()?.households[H]?.items.find((candidate) => !candidate.checked);
      if (!item) throw new Error('fixture');
      failing = true;
      engine.enqueueStoreAction({ kind: 'check', itemId: item.id, checked: true });
      await fx.settle(engine);
      expect(unhandled).toEqual([]);
      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/^Storing the queue failed/));

      failing = false;
      engine.enqueueStoreAction({ kind: 'notAvailable', itemId: item.id, value: false });
      await fx.settle(engine);
      const stored = (await inner.get('queue')) as { kind: string }[];
      expect(stored.map((entry) => entry.kind)).toContain('check');
    } finally {
      process.off('unhandledRejection', onUnhandled);
      warn.mockRestore();
      engine.stop();
    }
  });
});

describe('REQ-005: a held save keeps its window when the network fails', () => {
  it('AC-010: a network failure rejects at once, takes the change back and shows no toast', async () => {
    await fx.startEnrico();
    const messages: string[] = [];
    const stop = onWriteRejected((message) => messages.push(message));
    const item = firstItem();
    fx.server.failNext('apply_changes', new TransportError('transient', 'network', 0));
    const saving = commitHeld(() => setItemNote(item.id, 'F0192 Zusatz')).then(
      () => 'saved',
      (error: unknown) => error,
    );
    expect(noteOf(item.id)).toBe('F0192 Zusatz');
    const outcome = await saving;
    expect(outcome).toBeInstanceOf(NotSavedError);
    expect((outcome as Error).message).toBe('Nicht gespeichert – keine Verbindung.');
    // Taken back right away, not when a later pull shows it never arrived.
    expect(noteOf(item.id)).toBeUndefined();
    await fx.settle();
    expect(noteOf(item.id)).toBeUndefined();
    expect(messages).toEqual([]);
    stop();
  });

  it('AC-011: a save that did arrive despite the failure shows after the next pull', async () => {
    await fx.startEnrico();
    const item = firstItem();
    fx.server.failNext('apply_changes', new TransportError('transient', 'network', 0), {
      afterApply: true,
    });
    await expect(commitHeld(() => setItemNote(item.id, 'F0192 Angekommen'))).rejects.toBeInstanceOf(
      NotSavedError,
    );
    await fx.settle();
    expect(noteOf(item.id)).toBe('F0192 Angekommen');
    // "Erneut versuchen" sets the same value again: harmless.
    await commitHeld(() => setItemNote(item.id, 'F0192 Angekommen'));
    expect(noteOf(item.id)).toBe('F0192 Angekommen');
  });

  it('AC-012: a refusal of the server rejects with the command’s hint, as before', async () => {
    await fx.startEnrico();
    const item = firstItem();
    fx.server.failNext('apply_changes', new TransportError('permanent', 'row_not_found', 404));
    await expect(commitHeld(() => setItemNote(item.id, 'F0192 Abgelehnt'))).rejects.toThrow(
      WRITE_REJECTED_MESSAGE,
    );
    expect(noteOf(item.id)).toBeUndefined();
  });

  it('AC-020: a second save started while a held one waits for the server is not held', async () => {
    // Spec 0203 (C12-04): `holding` must cover only the synchronous command, not the round trip.
    await fx.startEnrico();
    const open = getData().items.filter((candidate) => !candidate.checked);
    const first = open[0];
    const second = open[1];
    if (!first || !second) throw new Error('fixture: no two open items');
    // Both calls fail: the held change first, then the other window's.
    fx.server.failNext('apply_changes', new TransportError('transient', 'network', 0));
    fx.server.failNext('apply_changes', new TransportError('transient', 'network', 0));
    const held = commitHeld(() => setItemNote(first.id, 'F0203 Gehalten')).then(
      () => 'saved',
      (error: unknown) => error,
    );
    // Another window saves while the first change is still on its way.
    const other = commitWatched(() => setItemNote(second.id, 'F0203 Zweites Fenster')).then(
      () => 'saved',
      (error: unknown) => error,
    );
    expect(await held).toBeInstanceOf(NotSavedError);
    expect(noteOf(first.id)).toBeUndefined();
    // The other window's change is kept as a change of unknown outcome, not taken back.
    expect(await other).not.toBeInstanceOf(NotSavedError);
  });

  it('resolves once the server took the change', async () => {
    await fx.startEnrico();
    const item = firstItem();
    await commitHeld(() => setItemNote(item.id, 'F0192 Gespeichert'));
    await fx.settle();
    expect(noteOf(item.id)).toBe('F0192 Gespeichert');
  });

  it('offline it throws before anything changed', async () => {
    await fx.startEnrico();
    const item = firstItem();
    fx.environment.setOnline(false);
    await expect(commitHeld(() => setItemNote(item.id, 'F0192 Offline'))).rejects.toThrow(
      'Offline – zum Bearbeiten brauchst du Netz',
    );
    expect(noteOf(item.id)).toBeUndefined();
  });
});

describe('REQ-006: a pull that failed on the network is tried again in seconds', () => {
  it('AC-015: one second after a failed pull the next one runs and the status is idle', async () => {
    const engine = await fx.startEnrico();
    fx.server.failNext('sync_pull', new TransportError('transient', 'network', 0));
    await engine.pull();
    expect(engine.getSyncState().status).toBe('offline');
    await vi.advanceTimersByTimeAsync(1100);
    await engine.whenIdle();
    expect(engine.getSyncState().status).toBe('idle');
  });

  it('AC-014: „Erneut versuchen“ pulls at once after a failure on the network', async () => {
    const engine = await fx.startEnrico();
    fx.server.failNext('sync_pull', new TransportError('transient', 'network', 0));
    await engine.pull();
    expect(engine.getSyncState().status).toBe('offline');
    await syncNow();
    expect(engine.getSyncState().status).toBe('idle');
    fx.environment.setOnline(false);
    await expect(syncNow()).rejects.toThrow('Offline – zum Bearbeiten brauchst du Netz');
  });

  it('AC-015: no retry after the engine stopped', async () => {
    const inner = fx.server.transport(ENRICO);
    let pulls = 0;
    const engine = createEngine({
      transport: {
        ...inner,
        syncPull: (request) => {
          pulls += 1;
          return inner.syncPull(request);
        },
      },
      storage: createMemoryStorage(),
      userId: ENRICO,
      environment: fx.environment,
    });
    await engine.start();
    await fx.settle(engine);
    fx.server.failNext('sync_pull', new TransportError('transient', 'network', 0));
    await engine.pull();
    engine.stop();
    const before = pulls;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(pulls).toBe(before);
  });
});

describe('REQ-010: what still waits for the network', () => {
  it('AC-020: two checks offline count as two waiting changes, none once sent', async () => {
    const engine = await fx.startEnrico();
    const open = getData().items.filter((item) => !item.checked);
    const [first, second] = open;
    if (!first || !second) throw new Error('fixture');
    fx.environment.setOnline(false);
    engine.enqueueStoreAction({ kind: 'check', itemId: first.id, checked: true });
    engine.enqueueStoreAction({ kind: 'check', itemId: second.id, checked: true });
    expect(engine.getSyncState().unsent).toBe(2);
    fx.environment.setOnline(true);
    await fx.settle(engine);
    expect(engine.getSyncState().unsent).toBe(0);
  });
});
