import { useActiveHouseholdId } from '@housekeeping/api';
import {
  bringBackItem,
  currentShoppingRun,
  postponeItem,
  readShoppingRun,
  startShoppingRun,
  type ShoppingItem,
  type ShoppingRun,
} from '@housekeeping/core';
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';

// Spec 0025, REQ-013 (Decision 9): an Einkaufsgang starts when "Einkaufen" opens, survives a
// reload of the page and ends with "Fertig" or leaving it. It lives in this tab's session storage:
// only item ids, gone with the tab, and removed when the screen goes. The items "ein andermal"
// (spec 0102) live in it, so they end with it.

const KEY = 'housekeeping.shopping-run';

function storage(): Storage | undefined {
  if (Platform.OS !== 'web') return undefined;
  try {
    return globalThis.sessionStorage;
  } catch {
    return undefined;
  }
}

function readRun(householdId: string): ShoppingRun | undefined {
  try {
    return readShoppingRun(storage()?.getItem(KEY), householdId);
  } catch {
    return undefined;
  }
}

function writeRun(run: ShoppingRun | undefined): void {
  try {
    if (run) storage()?.setItem(KEY, JSON.stringify(run));
    else storage()?.removeItem(KEY);
  } catch {
    // Without storage (private mode) the Einkaufsgang still counts until the page reloads.
  }
}

export interface ShoppingRunState {
  run: ShoppingRun;
  /** "Ein andermal einkaufen" (spec 0102, AC-001): only on this device, offline too. */
  postpone: (itemId: string) => void;
  /** "Rückgängig" / "Doch heute einkaufen" (AC-002, AC-012). */
  bringBack: (itemId: string) => void;
}

/**
 * The Einkaufsgang of "Einkaufen": started with the open items (or read back after a reload);
 * items that are open later join it (added, reopened, AC-042). Leaving the screen ends it.
 */
export function useShoppingRun(items: readonly ShoppingItem[]): ShoppingRunState {
  const householdId = useActiveHouseholdId();
  const [run, setRun] = useState<ShoppingRun>(
    () => readRun(householdId) ?? startShoppingRun(householdId, items),
  );
  const current = currentShoppingRun(run, householdId, items);
  if (current !== run) setRun(current);

  useEffect(() => {
    writeRun(run);
  }, [run]);
  useEffect(() => () => writeRun(undefined), []);
  const postpone = useCallback((itemId: string) => setRun((r) => postponeItem(r, itemId)), []);
  const bringBack = useCallback((itemId: string) => setRun((r) => bringBackItem(r, itemId)), []);
  return { run: current, postpone, bringBack };
}
