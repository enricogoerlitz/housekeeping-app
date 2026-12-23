import { Platform } from 'react-native';

import { AUTO_SCROLL_BAND, autoScrollSpeed } from './edge-pager';
import { barRoomIn } from './bar-room-dom';
import { scrollParent } from './scroll-reveal';

export interface ReorderScroll {
  /** The pointer's height in the window; near an edge the list scrolls along until it leaves. */
  pointAt: (y: number) => void;
  /** How far the list has scrolled since the row was grabbed. */
  scrolled: () => number;
  stop: () => void;
}

/** A frame that comes late must not jump. */
const MAX_FRAME_MS = 50;

/**
 * Scrolls the area around a ReorderList along while one of its rows is dragged (spec 0076,
 * AC-022), whatever that area is: the page, a column beside it or a window. It stops once the
 * list's own start or end is in view. The web only: there the row is the DOM node.
 */
export function reorderScroll(row: unknown, onScrolled: () => void): ReorderScroll | undefined {
  if (Platform.OS !== 'web' || !(row instanceof HTMLElement)) return undefined;
  const area = scrollParent(row);
  const list = row.parentElement;
  if (!area || !list) return undefined;
  const start = area.scrollTop;
  let pointer: number | undefined;
  let last: number | undefined;
  let frame = 0;

  const step = (time: number) => {
    frame = requestAnimationFrame(step);
    const elapsed = last === undefined ? 0 : Math.min(MAX_FRAME_MS, time - last);
    last = time;
    if (pointer === undefined) return;
    const box = area.getBoundingClientRect();
    // The lower band lies above the floating tab bar (spec 0227).
    const under = barRoomIn(area);
    const view = {
      top: box.top,
      bottom: box.bottom - under,
      width: box.width,
      height: box.height - under,
    };
    const speed = autoScrollSpeed(pointer - view.top, view);
    if (speed === 0) return;
    const rows = list.getBoundingClientRect();
    const more =
      speed < 0
        ? rows.top < view.top + AUTO_SCROLL_BAND
        : rows.bottom > view.bottom - AUTO_SCROLL_BAND;
    if (more) area.scrollTop += (speed * elapsed) / 1000;
  };
  frame = requestAnimationFrame(step);
  // Also the mouse wheel: the row stays under the pointer.
  area.addEventListener('scroll', onScrolled);
  return {
    pointAt: (y) => {
      pointer = y;
    },
    scrolled: () => area.scrollTop - start,
    stop: () => {
      cancelAnimationFrame(frame);
      area.removeEventListener('scroll', onScrolled);
    },
  };
}
