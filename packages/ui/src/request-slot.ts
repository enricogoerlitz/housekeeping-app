/**
 * One open request for a window that one host shows for the whole app, e.g. "„Bless“ löschen?"
 * (spec 0036, REQ-012): any code can open it, also outside a component (a swipe, a menu), and a
 * newer request replaces an older one. Read it with useSyncExternalStore(subscribe, current).
 */
export interface RequestSlot<T> {
  open: (request: T) => void;
  /** Closes the open request, or only `request` when given and still open. */
  close: (request?: T) => void;
  current: () => T | undefined;
  subscribe: (listener: () => void) => () => void;
}

// How many requests any slot has opened: a window closed with ✕ learns within the tap whether its
// page asked first ("Änderungen verwerfen?", spec 0167, REQ-006).
let opened = 0;

/** A counter of the requests opened so far, by any slot. */
export function requestsOpened(): number {
  return opened;
}

export function createRequestSlot<T>(): RequestSlot<T> {
  let open: T | undefined;
  const listeners = new Set<() => void>();
  const set = (next: T | undefined) => {
    open = next;
    for (const listener of listeners) listener();
  };
  return {
    open: (request) => {
      opened += 1;
      set(request);
    },
    close: (request) => {
      if (request === undefined || request === open) set(undefined);
    },
    current: () => open,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
