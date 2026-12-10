import {
  bringBackItem,
  endShoppingRun,
  joinShoppingRun,
  postponeItem,
  useShoppingRun,
} from '@housekeeping/api';
import type { ShoppingRun } from '@housekeeping/core';
import { useCallback, useEffect, useRef } from 'react';

// Spec 0108: the Einkaufsgang belongs to the household, not to this screen. Opening "Einkaufen"
// joins the running one or starts one; leaving keeps it; only "Fertig" ends it, for everyone.

/** A start the server keeps refusing must not loop (spec 0108, Risiken). */
const MAX_STARTS = 3;

export interface ShoppingRunState {
  /** Undefined only for the moment before the start is in the cache. */
  run: ShoppingRun | undefined;
  /** "Ein andermal einkaufen" (spec 0102, AC-001), for every member; offline too. */
  postpone: (itemId: string) => void;
  /** "Rückgängig" / "Doch heute einkaufen" (spec 0102, AC-002, AC-012). */
  bringBack: (itemId: string) => void;
  /** "Fertig": ends the gang; this screen does not start a new one before it is left. */
  finish: () => void;
}

export function useJoinedShoppingRun(focused: boolean): ShoppingRunState {
  const run = useShoppingRun();
  const finished = useRef(false);
  const starts = useRef(0);

  useEffect(() => {
    if (!focused) {
      finished.current = false;
      starts.current = 0;
      return;
    }
    // Also when someone else pressed "Fertig" while this screen is open: shopping goes on.
    if (run || finished.current || starts.current >= MAX_STARTS) return;
    starts.current += 1;
    joinShoppingRun();
  }, [focused, run]);

  const finish = useCallback(() => {
    finished.current = true;
    endShoppingRun();
  }, []);
  return { run, postpone: postponeItem, bringBack: bringBackItem, finish };
}
