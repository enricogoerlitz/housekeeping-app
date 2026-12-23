// Scrolling something into view without moving anything else (spec 0033, REQ-004). The browser's
// scrollIntoView scrolls every scrolling ancestor, the page itself included; this only scrolls
// the nearest scroll area, and only when the item is not fully visible in it.

import { barRoomIn } from './bar-room-dom';

export interface Band {
  top: number;
  bottom: number;
}

/**
 * The scroll offset that shows `item` in `view` (both in window coordinates), or null when it is
 * fully visible already. `start` brings its top to the top of the view; `nearest` scrolls only as
 * far as needed.
 */
export function revealScrollTop(input: {
  item: Band;
  view: Band;
  scrollTop: number;
  align: 'start' | 'nearest';
}): number | null {
  const { item, view, scrollTop } = input;
  if (item.top >= view.top && item.bottom <= view.bottom) return null;
  const toTop = scrollTop + item.top - view.top;
  const tall = item.bottom - item.top > view.bottom - view.top;
  if (input.align === 'start' || item.top < view.top || tall) return Math.max(0, toTop);
  return Math.max(0, scrollTop + item.bottom - view.bottom);
}

/** The nearest scrolling ancestor of `node`, not the page itself. */
export function scrollParent(node: HTMLElement): HTMLElement | null {
  for (let parent = node.parentElement; parent; parent = parent.parentElement) {
    if (parent === document.body || parent === document.documentElement) return null;
    const { overflowY } = getComputedStyle(parent);
    if (overflowY === 'auto' || overflowY === 'scroll') return parent;
  }
  return null;
}

/** Scrolls the nearest scroll area around `node` so it is visible; the page stays where it is. */
export function revealInScrollParent(
  node: unknown,
  options: { align: 'start' | 'nearest'; smooth?: boolean },
): void {
  if (typeof document === 'undefined' || !(node instanceof HTMLElement)) return;
  const parent = scrollParent(node);
  if (!parent) return;
  const view = parent.getBoundingClientRect();
  const top = revealScrollTop({
    item: node.getBoundingClientRect(),
    // What lies under the floating tab bar is not in view (spec 0227).
    view: { top: view.top, bottom: view.bottom - barRoomIn(parent) },
    scrollTop: parent.scrollTop,
    align: options.align,
  });
  if (top === null) return;
  // A React Native Web ScrollView replaces its node's scrollTo with its own ({ x, y }), which
  // reads `{ top }` as 0: the browser's own method, or plain scrollTop, moves it as asked.
  if (options.smooth)
    Reflect.apply(HTMLElement.prototype.scrollTo, parent, [{ top, behavior: 'smooth' }]);
  else parent.scrollTop = top;
}

/**
 * Spec 0180, REQ-007 (E8-08): the place of the scroll area around `node` now; the returned
 * function puts the area back there, also after its content was swapped meanwhile (a step of a
 * window and back). Undefined when nothing scrolls around it.
 */
export function scrollPlaceOf(node: unknown): (() => void) | undefined {
  if (typeof document === 'undefined' || !(node instanceof HTMLElement)) return undefined;
  const parent = scrollParent(node);
  if (!parent) return undefined;
  const top = parent.scrollTop;
  return () => {
    if (parent.isConnected) parent.scrollTop = top;
  };
}

/**
 * Spec 0207, REQ-019 (L13-08): the scroll area around `node` to its top, for the next step of a
 * window whose scroll area stays (its content is swapped, so it would open where the last stood).
 */
export function scrollToTopOf(node: unknown): void {
  if (typeof document === 'undefined' || !(node instanceof HTMLElement)) return;
  const parent = scrollParent(node);
  if (parent) parent.scrollTop = 0;
}
