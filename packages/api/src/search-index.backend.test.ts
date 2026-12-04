// Spec 0078, REQ-005: the app has its changed entries embedded by `search-embeddings`, pass by pass,
// and knows how far it is. Reads the server only, stores nothing.
import type { SearchIndexReply, SearchIndexRequest } from '@housekeeping/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { H, withBackend } from './backend-test-helpers';
import {
  loadSearchIndex,
  resetSearchIndex,
  searchIndexState,
  updateSearchIndex,
} from './search-index';
import { TransportError } from './transport';

const fx = withBackend();

const reply = (current: number, more: Partial<SearchIndexReply> = {}): SearchIndexReply => ({
  total: 808,
  current,
  open: 808 - current,
  running: 0,
  failed: 0,
  lastError: null,
  embedded: 0,
  ...more,
});

/** Answers one after the other; the last one again and again. */
function answers(...replies: (SearchIndexReply | Error)[]): SearchIndexRequest['action'][] {
  const asked: SearchIndexRequest['action'][] = [];
  fx.server.setAi({
    searchIndex: (request) => {
      expect(request.householdId).toBe(H);
      asked.push(request.action);
      const next = replies.length > 1 ? replies.shift() : replies[0];
      if (next instanceof Error) throw next;
      return next!;
    },
  });
  return asked;
}

beforeEach(() => resetSearchIndex());
afterEach(() => vi.useRealTimers());

describe('updateSearchIndex', () => {
  it('AC-010: "Jetzt aktualisieren" goes on until nothing is missing', async () => {
    await fx.startEnrico();
    const asked = answers(reply(800, { embedded: 200 }), reply(808, { embedded: 8 }));
    const running = updateSearchIndex('retry');
    expect(searchIndexState(H).running).toBe(true);
    await running;
    // Only the first pass takes given-up entries again.
    expect(asked).toEqual(['retry', 'run']);
    expect(searchIndexState(H)).toEqual({ running: false, status: reply(808, { embedded: 8 }) });
  });

  it('AC-012: everything current: one question, no pass after it', async () => {
    await fx.startEnrico();
    const asked = answers(reply(808));
    await updateSearchIndex('run');
    expect(asked).toEqual(['run']);
  });

  it('AC-008: stops when a pass embedded nothing although entries are open', async () => {
    await fx.startEnrico();
    const asked = answers(reply(796, { lastError: 'foundry_500' }));
    await updateSearchIndex('run');
    expect(asked).toEqual(['run']);
    expect(searchIndexState(H)).toMatchObject({ running: false, status: { open: 12 } });
  });

  it('AC-013: what another device is embedding is waited for, then everything is current', async () => {
    await fx.startEnrico();
    vi.useFakeTimers();
    const asked = answers(reply(796, { open: 0, running: 12 }), reply(808));
    const done = updateSearchIndex('run');
    await vi.advanceTimersByTimeAsync(4000);
    expect(asked).toHaveLength(1);
    expect(searchIndexState(H)).toMatchObject({ running: true, status: { running: 12 } });
    await vi.advanceTimersByTimeAsync(2000);
    await done;
    expect(asked).toEqual(['run', 'run']);
    expect(searchIndexState(H)).toMatchObject({ running: false, status: { current: 808 } });
  });

  it('two triggers at once are one run', async () => {
    await fx.startEnrico();
    const asked = answers(reply(800, { embedded: 1 }), reply(808, { embedded: 8 }));
    await Promise.all([updateSearchIndex('run'), updateSearchIndex('run')]);
    expect(asked).toEqual(['run', 'run']);
  });

  it('a failing or unreachable server only ends the run; offline nothing is sent', async () => {
    const engine = await fx.startEnrico();
    answers(new TransportError('transient', 'internal', 500));
    await updateSearchIndex('run');
    expect(searchIndexState(H)).toEqual({ running: false, unreachable: true });
    engine.setSimulatedOffline(true);
    const asked = answers(reply(808));
    await updateSearchIndex('run');
    expect(asked).toEqual([]);
  });

  it('loadSearchIndex only counts', async () => {
    await fx.startEnrico();
    const asked = answers(reply(796));
    await loadSearchIndex();
    expect(asked).toEqual(['status']);
    expect(searchIndexState(H)).toEqual({ running: false, status: reply(796) });
  });
});
