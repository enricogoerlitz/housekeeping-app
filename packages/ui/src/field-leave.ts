import { useEffect, useEffectEvent, type RefObject } from 'react';
import { Platform } from 'react-native';

// Spec 0232, REQ-002 and REQ-009: when a field that saves on leaving gives its value away.

/** How a field hands over its text while it is still open; `unloading`: the page is going. */
export interface FieldClosing {
  closing: true;
  unloading?: true;
}

/** A press that ends without a click (a drag, a scroll) is over this long after the finger lifts. */
const CLICK_WAIT_MS = 400;

let listening = false;
let pressing = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const waiting = new Set<() => void>();

function pressOver(): void {
  clearTimeout(timer);
  pressing = false;
  const runs = [...waiting];
  waiting.clear();
  for (const run of runs) run();
}

/** Once per app: knows whether a press is going on. In the capture phase, before any button. */
function listenToPresses(): void {
  if (listening || Platform.OS !== 'web' || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener(
    'pointerdown',
    () => {
      clearTimeout(timer);
      pressing = true;
    },
    true,
  );
  window.addEventListener('click', pressOver, true);
  window.addEventListener('pointercancel', pressOver, true);
  window.addEventListener(
    'pointerup',
    () => {
      clearTimeout(timer);
      timer = setTimeout(pressOver, CLICK_WAIT_MS);
    },
    true,
  );
}

/**
 * Runs `run` once the press that took the focus away has found its target: a saved value may move
 * the page, and the click would miss the button that was pressed. It runs before the button's own
 * handler, which so works with the saved value; at once without a press (Tab, Enter). Returns how
 * to call it off.
 */
export function afterPress(run: () => void): () => void {
  if (!pressing) {
    run();
    return () => {};
  }
  waiting.add(run);
  return () => waiting.delete(run);
}

/**
 * Calls `onClosing` when what is typed may be needed or lost although the field keeps its focus: a
 * reload, the app in the background (iOS may end it there), the browser's back, the field leaving
 * the screen, or a tap on a button that leaves the keyboard open. `unloading`: the page is going,
 * and only what is written at once is kept.
 */
export function useFieldClosing(
  field: RefObject<unknown>,
  onClosing: (unloading: boolean) => void,
): void {
  const close = useEffectEvent(onClosing);
  const pressedElsewhere = useEffectEvent((event: MouseEvent) => {
    const own = field.current;
    if (own instanceof Node && event.target instanceof Node && !own.contains(event.target))
      close(false);
  });
  useEffect(() => {
    listenToPresses();
    if (Platform.OS !== 'web' || typeof window === 'undefined') return () => close(false);
    const hidden = () => {
      if (document.visibilityState === 'hidden') close(false);
    };
    const leaving = () => close(false);
    const unloading = () => close(true);
    // After `pressOver`: a field left by this press has saved already.
    const clicked = (event: MouseEvent) => pressedElsewhere(event);
    window.addEventListener('click', clicked, true);
    window.addEventListener('pagehide', unloading);
    window.addEventListener('popstate', leaving);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('click', clicked, true);
      window.removeEventListener('pagehide', unloading);
      window.removeEventListener('popstate', leaving);
      document.removeEventListener('visibilitychange', hidden);
      close(false);
    };
  }, []);
}
