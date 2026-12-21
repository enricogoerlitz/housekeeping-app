import { useEffect, useSyncExternalStore } from 'react';

// Spec 0171, REQ-011 (BL-10): while a page is in its edit mode, the floating "Auswahl" would lie
// over its fields (the title, a card on wide screens); it goes until the edit mode ends.

let hiding = 0;
const listeners = new Set<() => void>();

function changed(by: number): void {
  hiding += by;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Hides the floating "Auswahl" while `hide` holds and the caller is mounted. */
export function useHideSelectionFab(hide: boolean): void {
  useEffect(() => {
    if (!hide) return undefined;
    changed(1);
    return () => changed(-1);
  }, [hide]);
}

/** Whether a page in its edit mode hides the floating "Auswahl". */
export function useSelectionFabHidden(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => hiding > 0,
    () => false,
  );
}
