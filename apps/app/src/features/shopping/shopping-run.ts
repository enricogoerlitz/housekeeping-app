import {
  bringBackItem,
  endRunQuestion,
  endShoppingRun,
  endShoppingRunAsAsked,
  joinShoppingRun,
  postponeItem,
  useActiveHouseholdId,
  useShoppingRun,
} from '@housekeeping/api';
import { restartRun, runJoinStep, type RunJoinState, type ShoppingRun } from '@housekeeping/core';
import { useCallback, useEffect, useRef, useState } from 'react';

import { confirmFirst } from '@/features/shell/confirm-dialog';

// Spec 0108: the Einkaufsgang belongs to the household, not to this screen. Opening "Einkaufen"
// joins the running one or starts one; leaving keeps it. "Einkauf beenden" ends it for everyone,
// "Fertig" only when nothing is left to do (spec 0119, REQ-009, REQ-010). Ended elsewhere while
// this screen is open, it stays ended until someone starts one (spec 0191, REQ-001).

export interface ShoppingRunState {
  /** Undefined only for the moment before the start is in the cache. */
  run: ShoppingRun | undefined;
  /** "Ein andermal einkaufen" (spec 0102, AC-001), for every member; offline too. */
  postpone: (itemId: string) => void;
  /** "Rückgängig" / "Doch heute einkaufen" (spec 0102, AC-002, AC-012). */
  bringBack: (itemId: string) => void;
  /** Ends the gang; this screen does not start a new one before it is left. */
  finish: () => void;
  /** Someone else ended the gang while this screen was open (spec 0191, REQ-001). */
  endedElsewhere: boolean;
  /** "Neu starten" after it ended elsewhere (spec 0191, AC-002). */
  restart: () => void;
}

export function useJoinedShoppingRun(focused: boolean): ShoppingRunState {
  const run = useShoppingRun();
  const householdId = useActiveHouseholdId();
  const joined = useRef<RunJoinState>({ finished: false, starts: 0 });
  const [endedElsewhere, setEndedElsewhere] = useState(false);

  useEffect(() => {
    // Spec 0191, REQ-001: a gang this screen saw that someone else ended is not started again by
    // itself; opening the screen (or "Neu starten") is the action that starts one.
    const step = runJoinStep(joined.current, { focused, householdId, run });
    joined.current = step.state;
    setEndedElsewhere(step.endedElsewhere);
    if (step.action === 'start') joinShoppingRun();
  }, [focused, householdId, run]);

  const finish = useCallback(() => {
    joined.current = { ...joined.current, finished: true };
    endShoppingRun();
  }, []);
  const restart = useCallback(() => {
    joined.current = { ...restartRun(), starts: 1 };
    setEndedElsewhere(false);
    joinShoppingRun();
  }, []);
  return { run, postpone: postponeItem, bringBack: bringBackItem, finish, endedElsewhere, restart };
}

/**
 * "Einkauf beenden" (spec 0119, REQ-001, REQ-010): asks first, naming what leaves the list, then
 * ends the Einkaufsgang for everyone (offline too, offline queue) and, online, clears every checked
 * item. No "Rückgängig": the question is the one message (Entscheidung 8). Changed meanwhile
 * (someone checked, the network went), it asks again with the new count instead.
 */
export function askToEndRun(
  args: {
    /** Ends the gang: `endShoppingRun`, or the screen's own `finish` that keeps it from restarting. */
    end?: () => void;
    onEnded?: () => void;
  } = {},
): void {
  const asked = endRunQuestion();
  confirmFirst({
    title: 'Einkauf beenden?',
    message: asked.message,
    confirmLabel: 'Beenden',
    needsNetwork: false,
    testID: 'confirm-end-run',
    onConfirm: () => {
      if (endShoppingRunAsAsked(asked.message, args.end)) askToEndRun(args);
      else args.onEnded?.();
    },
  });
}
