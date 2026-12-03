// Spec 0078 (REQ-003, REQ-005): has the household's changed entries embedded by the edge function
// `search-embeddings`, pass by pass, and keeps how far it is. Online only, nothing is stored on the
// device. The server decides what is stale and who embeds it, so asking too often costs nothing.
import type { Id, SearchIndexReply, SearchIndexRequest } from '@housekeeping/core';
import { useSyncExternalStore } from 'react';

import { onlineCall } from './backend';
import { getState } from './store';

/** Another device embeds at the moment: ask again after this long … */
const WAIT_MS = 5000;
/** … until its claims have run out for sure (two minutes). */
const MAX_WAITS = 30;

interface SearchIndexState {
  running: boolean;
  /** The last answer; undefined until the first one. */
  status?: SearchIndexReply;
  /** The last question got no answer. */
  unreachable?: true;
}

const IDLE: SearchIndexState = { running: false };
const states = new Map<Id, SearchIndexState>();
const listeners = new Set<() => void>();

function set(householdId: Id, state: SearchIndexState): void {
  states.set(householdId, state);
  for (const listener of listeners) listener();
}

export const searchIndexState = (householdId: Id): SearchIndexState =>
  states.get(householdId) ?? IDLE;

/** The state for the active household. */
export function useSearchIndex(householdId: Id): SearchIndexState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => searchIndexState(householdId),
    () => IDLE,
  );
}

/** Sign-out (and tests): nothing of the household stays in memory. */
export function resetSearchIndex(): void {
  states.clear();
  for (const listener of listeners) listener();
}

const ask = (householdId: Id, action: SearchIndexRequest['action']) =>
  onlineCall((transport) => transport.searchIndex({ householdId, action }));

/** Only counts, for "Einstellungen → KI". Never throws. */
export async function loadSearchIndex(): Promise<void> {
  const householdId = getState().activeHouseholdId;
  if (searchIndexState(householdId).running) return;
  try {
    const status = await ask(householdId, 'status');
    if (!searchIndexState(householdId).running) set(householdId, { running: false, status });
  } catch {
    const { running, status } = searchIndexState(householdId);
    if (!running) set(householdId, { running, ...(status ? { status } : {}), unreachable: true });
  }
}

/**
 * Passes until nothing is missing or a pass got nowhere. `run` is the silent trigger (start of the
 * app, opening the agent), `retry` the person's button, which also takes given-up entries. One run
 * per household at a time. Never throws: the state says what happened.
 */
export async function updateSearchIndex(action: 'run' | 'retry'): Promise<void> {
  const householdId = getState().activeHouseholdId;
  const before = searchIndexState(householdId);
  if (before.running) return;
  set(householdId, { running: true, ...(before.status ? { status: before.status } : {}) });
  let status = before.status;
  let unreachable = false;
  try {
    let next = action;
    for (let waits = 0; waits <= MAX_WAITS;) {
      status = await ask(householdId, next);
      next = 'run';
      const { embedded, open, running } = status;
      if (open + running === 0 || (embedded === 0 && open > 0)) break;
      set(householdId, { running: true, status });
      if (embedded > 0) continue;
      waits += 1;
      await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
    }
  } catch {
    unreachable = true;
  }
  set(householdId, {
    running: false,
    ...(status ? { status } : {}),
    ...(unreachable ? { unreachable: true } : {}),
  });
}
