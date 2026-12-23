import { afterPageBack } from '@housekeeping/ui';
import { useLayoutEffect, useSyncExternalStore } from 'react';

// Spec 0227: what the pages tell the tab bar of phones. Beside React's state: only the bar renders
// for it, not the frame with every page.

interface BarState {
  /** The page shown draws one pane of glass for its field and the bar (`BarDock`). */
  docked: boolean;
  /**
   * A page without the bar still slides out over the page it goes back to, which carries the
   * picture of the bar until then.
   */
  away: boolean;
}

let state: BarState = { docked: false, away: false };
const listeners = new Set<() => void>();

function change(next: Partial<BarState>): void {
  const now = { ...state, ...next };
  if (now.docked === state.docked && now.away === state.away) return;
  state = now;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const snapshot = () => state;

export function useBarState(): BarState {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** The bar shares the glass of the page shown while `docks`; once a page coming back stands. */
export function useBarDocked(docks: boolean): void {
  useLayoutEffect(() => {
    if (!docks) return undefined;
    let gone = false;
    // Whether the page slides back is decided by the frame around it, in this commit still.
    queueMicrotask(() => {
      afterPageBack(() => {
        if (!gone) change({ docked: true });
      });
    });
    return () => {
      gone = true;
      change({ docked: false });
    };
  }, [docks]);
}

export function useBarAway(away: boolean): void {
  useLayoutEffect(() => {
    if (!away) return undefined;
    change({ away: true });
    return () => change({ away: false });
  }, [away]);
}
