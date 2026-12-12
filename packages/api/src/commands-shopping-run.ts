// Spec 0108: the household's shared Einkaufsgang. Starting, "ein andermal" and "Fertig" are store
// actions (ADR-0008 addendum of 2026-12-10): they work offline and wait in the offline queue.
import { currentShoppingRun, endRunPrompt, type EndRunPrompt, type Id } from '@housekeeping/core';

import { clearCheckedItems } from './commands-shopping';
import { getData, getState, isOffline, newId, nowISO, queueStoreAction } from './store';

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

/**
 * Ends the gang for everyone (REQ-002; spec 0119: "Einkauf beenden", or "Fertig" with nothing left
 * open); its "ein andermal" marks go with it.
 */
export function endShoppingRun(): void {
  const running = currentShoppingRun(getData().shoppingRuns);
  if (!running) return;
  queueStoreAction({
    kind: 'endRun',
    householdId: getState().activeHouseholdId,
    runId: running.id,
  });
}

/** The question of "Einkauf beenden" for the list as it is now (spec 0119, REQ-001). */
export function endRunQuestion(): EndRunPrompt {
  const data = getData();
  return endRunPrompt(currentShoppingRun(data.shoppingRuns), data.items, isOffline());
}

/**
 * "Beenden" in the question of "Einkauf beenden" (spec 0119, REQ-001): ends the gang for everyone
 * and, online, clears the checked items, but only while the question still says what would happen.
 * Did someone check meanwhile or the network go, nothing happens and the new question comes back,
 * so nothing goes that the question did not name.
 */
export function endShoppingRunAsAsked(
  asked: string,
  end: () => void = endShoppingRun,
): EndRunPrompt | undefined {
  const now = endRunQuestion();
  if (now.message !== asked) return now;
  end();
  if (now.clears) clearCheckedItems();
  return undefined;
}
