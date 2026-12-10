// Spec 0108: the household's shared Einkaufsgang. Starting, "ein andermal" and "Fertig" are store
// actions (ADR-0008 addendum of 2026-12-10): they work offline and wait in the store queue.
import { currentShoppingRun, type Id } from '@housekeeping/core';

import { getData, getState, newId, nowISO, queueStoreAction } from './store';

/**
 * Opening "Einkaufen" (REQ-001): joins the running gang, else starts one with a client id. Two
 * gangs started at the same time become the first one at the server (start_shopping_run).
 */
export function joinShoppingRun(): Id {
  const running = currentShoppingRun(getData().shoppingRuns);
  if (running) return running.id;
  const runId = newId();
  queueStoreAction({
    kind: 'startRun',
    householdId: getState().activeHouseholdId,
    runId,
    startedAt: nowISO(),
  });
  return runId;
}

function markLater(itemId: Id, later: boolean): void {
  const running = currentShoppingRun(getData().shoppingRuns);
  if (!running) return;
  queueStoreAction({ kind: 'later', itemId, runId: running.id, later });
}

/** "Ein andermal" (REQ-003): the item waits until the gang ends, for every member. */
export function postponeItem(itemId: Id): void {
  markLater(itemId, true);
}

/** "Doch jetzt" / "Rückgängig" of "ein andermal": the item is back in the gang. */
export function bringBackItem(itemId: Id): void {
  markLater(itemId, false);
}

/** "Fertig" (REQ-002): the only way the gang ends; its "ein andermal" marks go with it. */
export function endShoppingRun(): void {
  const running = currentShoppingRun(getData().shoppingRuns);
  if (!running) return;
  queueStoreAction({
    kind: 'endRun',
    householdId: getState().activeHouseholdId,
    runId: running.id,
  });
}
