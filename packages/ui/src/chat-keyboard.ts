import { useEffect, useEffectEvent, type RefObject } from 'react';
import { Keyboard, Platform, type HostInstance } from 'react-native';

import { scrollParent } from './scroll-reveal';

/** A finger that moved further, or stayed longer, did not tap. */
const TAP_SLOP = 10;
const TAP_MS = 500;

/**
 * While a chat is shown the page itself never bounces (composer polish 28.11.): on iPhone a drag
 * on a chat shorter than the screen pulled the whole page — header and input included — down with
 * the finger and let it spring back, the input out of sight for half a second. Only the chat's
 * own scrolling moves; the page's setting comes back when the chat goes.
 */
function useNoPageBounce() {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const nodes = [document.documentElement, document.body];
    const before = nodes.map((node) => node.style.overscrollBehavior);
    for (const node of nodes) node.style.overscrollBehavior = 'none';
    return () => {
      nodes.forEach((node, index) => {
        node.style.overscrollBehavior = before[index] ?? '';
      });
    };
  }, []);
}

/**
 * Put on a suggestion in the chat whose tap writes into the field and puts the cursor there
 * (spec 0075, AC-090): the tap keeps the keyboard. Sent away first, iOS let it go down and come
 * up again for the field (Enrico 04.12.).
 */
export const KEEPS_KEYBOARD = { dataSet: { keepsKeyboard: 'true' } } as object;

const keepsKeyboard = (target: EventTarget | null) =>
  target instanceof Element && target.closest('[data-keeps-keyboard]') !== null;

/**
 * Spec 0173, REQ-003 (S6-01): a control in the chat ("Prüfen und einplanen" on a draft card) takes
 * the cursor itself as its click comes. Sent away on `touchend` first, the keyboard went before the
 * click, the card moved down by ~70 pt and the click missed.
 */
const CONTROL =
  'button, a[href], [role="button"], [role="link"], [role="checkbox"], [role="radio"], ' +
  '[role="switch"], [role="tab"], [role="menuitem"]';

const onControl = (target: EventTarget | null) =>
  target instanceof Element && target.closest(CONTROL) !== null;

const pointOf = (event: TouchEvent) => {
  const touch = event.changedTouches[0] ?? event.touches[0];
  return touch ? { x: touch.clientX, y: touch.clientY } : undefined;
};

/**
 * The keyboard over a chat (spec 0075, REQ-006): scrolling keeps it, so one can read and go on
 * typing. A tap into the chat, or a finger that starts above the field and goes down across it
 * (iOS's own gesture to push a keyboard away), sends it off. `anchor` is any node inside the
 * chat's scroll area, `field` the input below it.
 */
export function useChatKeyboard(input: {
  anchor: RefObject<HostInstance | null>;
  field: RefObject<HostInstance | null>;
  open: boolean;
}): void {
  useNoPageBounce();
  const { anchor, field } = input;
  const dismissing = useEffectEvent(() => {
    if (input.open) Keyboard.dismiss();
  });
  useEffect(() => {
    const node = anchor.current as unknown;
    const area =
      typeof document !== 'undefined' && node instanceof HTMLElement ? scrollParent(node) : null;
    if (!area) return;
    let start: { x: number; y: number; at: number } | undefined;
    const onStart = (event: TouchEvent) => {
      const point = event.touches.length === 1 ? pointOf(event) : undefined;
      start = point && { ...point, at: Date.now() };
    };
    const onMove = (event: TouchEvent) => {
      const now = pointOf(event);
      const box = field.current as unknown;
      if (!start || !now || !(box instanceof HTMLElement)) return;
      const { top, bottom } = box.getBoundingClientRect();
      if (start.y > top || now.y < bottom) return;
      start = undefined;
      dismissing();
    };
    const onEnd = (event: TouchEvent) => {
      const now = pointOf(event);
      const tapped =
        start !== undefined &&
        now !== undefined &&
        Date.now() - start.at < TAP_MS &&
        Math.hypot(now.x - start.x, now.y - start.y) <= TAP_SLOP;
      start = undefined;
      // A field in the chat (a survey's own answer) takes the keyboard over: no down and up again.
      const toField =
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement ||
        keepsKeyboard(event.target);
      if (tapped && !toField && !onControl(event.target)) dismissing();
    };
    const onCancel = () => {
      start = undefined;
    };
    area.addEventListener('touchstart', onStart, { passive: true });
    area.addEventListener('touchmove', onMove, { passive: true });
    area.addEventListener('touchend', onEnd, { passive: true });
    area.addEventListener('touchcancel', onCancel, { passive: true });
    return () => {
      area.removeEventListener('touchstart', onStart);
      area.removeEventListener('touchmove', onMove);
      area.removeEventListener('touchend', onEnd);
      area.removeEventListener('touchcancel', onCancel);
    };
  }, [anchor, field]);
}
