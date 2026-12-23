// State of the toast with "Rückgängig" (spec 0005; `onExpire` spec 0008, E5). Free of React
// Native, so its timing is tested in Node with fake timers.

export interface ToastOptions {
  message: string;
  /** e.g. "Rückgängig". */
  actionLabel?: string;
  onAction?: () => void;
  /**
   * Called once when the toast ends without its action: the time is up, a new toast replaced it,
   * or it was hidden. From then on the action is out of reach, e.g. a deleted photo can go.
   */
  onExpire?: () => void;
  /** Milliseconds; default 5000 (the undo window). */
  duration?: number;
  /**
   * Spec 0154 (R-10): a second button before the action, e.g. „1 Wert prüfen“; pressed, the toast
   * ends (expired) and it runs.
   */
  secondary?: { label: string; onPress: () => void };
  /** Spec 0154 (R-10): `bottom` stays at the bottom, also where that covers something to press. */
  place?: 'bottom';
}

export interface ToastState extends ToastOptions {
  id: number;
}

const TOAST_DURATION_MS = 5000;
/** Spec 0194, decision 1: let go, a held toast stays at least this long. */
const TOAST_AFTER_HOLD_MS = 2000;

/** What holds a toast: the keyboard focus on its button, the mouse over it. */
export type ToastHold = 'focus' | 'hover';

export interface ToastStore {
  /** Shows a toast; one that is still on screen ends as expired. */
  show: (options: ToastOptions) => void;
  /** Ends the current toast without its action (counts as expired). */
  hide: () => void;
  /** Runs the action of toast `id` if it is still the one on screen; it does not expire. */
  act: (id: number) => void;
  /** Runs the second button of toast `id` if it is still the one on screen; it expires first. */
  second: (id: number) => void;
  /**
   * Spec 0194, REQ-001 (Y11-01, WCAG 2.2.1): toast `id` stops its time while focused or under the
   * mouse; let go by both, it ends after the time left, at least 2 s.
   */
  hold: (id: number, reason: ToastHold, on: boolean) => void;
  get: () => ToastState | null;
  subscribe: (listener: () => void) => () => void;
}

export function createToastStore(): ToastStore {
  let current: ToastState | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let counter = 0;
  let endsAt = 0;
  let left = 0;
  const holds = new Set<ToastHold>();
  const listeners = new Set<() => void>();
  const emit = () => {
    for (const listener of listeners) listener();
  };

  /** Takes the current toast off without telling anyone; returns it. */
  const take = (): ToastState | null => {
    const ended = current;
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    current = null;
    holds.clear();
    return ended;
  };

  const expire = () => {
    const ended = take();
    if (!ended) return;
    emit();
    ended.onExpire?.();
  };

  const run = (id: number, ms: number) => {
    endsAt = Date.now() + ms;
    timer = setTimeout(() => {
      if (current?.id === id) expire();
    }, ms);
  };

  return {
    show(options) {
      // The old toast ends first, so a toast its onExpire shows is replaced by this one.
      take()?.onExpire?.();
      counter += 1;
      const id = counter;
      current = { ...options, id };
      run(id, options.duration ?? TOAST_DURATION_MS);
      emit();
    },
    hide: expire,
    act(id) {
      if (current?.id !== id) return;
      const ended = take();
      emit();
      // Hidden first: the action may show a toast of its own (e.g. "offline").
      ended?.onAction?.();
    },
    second(id) {
      if (current?.id !== id) return;
      const ended = take();
      emit();
      ended?.onExpire?.();
      ended?.secondary?.onPress();
    },
    hold(id, reason, on) {
      if (current?.id !== id) return;
      const held = holds.size > 0;
      if (on) holds.add(reason);
      else holds.delete(reason);
      if (!held && holds.size > 0) {
        if (timer !== undefined) clearTimeout(timer);
        timer = undefined;
        left = Math.max(0, endsAt - Date.now());
      } else if (held && holds.size === 0) {
        run(id, Math.max(left, TOAST_AFTER_HOLD_MS));
      }
    },
    get: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
