// The field with the cursor in view while the keyboard is open (spec 0044, REQ-004). Pure
// geometry, so it is tested in Node; `keyboard.web.ts` measures and scrolls.

import type { Band } from './scroll-reveal';

/** Room kept around the field inside the visible part. */
const REVEAL_MARGIN = 16;
/** How much of the next field has to show for iOS to let ˅ reach it. */
const NEXT_PEEK = 44;

/**
 * The scroll offset of the scroll area around a focused field, or null when it stays: the field
 * fully inside the part of the area the keyboard leaves visible (with a margin) stays where it
 * is; any other comes into the upper third of that part, where suggestions below it still fit.
 * iOS lets ˅ reach only a next field that is in view when a field takes the focus (iPhone
 * click-through, review 0003): given `next`, the field goes up further until the next one shows its
 * first 44 px, if that is possible without the field passing the top margin. All bands in window coordinates.
 */
export function keyboardRevealScrollTop(input: {
  field: Band;
  /** The scroll area's own box. */
  area: Band;
  /** The visible area of the window (above the keyboard). */
  visible: Band;
  scrollTop: number;
  maxScrollTop: number;
  /** The next text field in the same area, if any. */
  next?: Band;
  /** The text field before it in the same area, if any (spec 0091, REQ-006). */
  previous?: Band;
  /**
   * Spec 0182, REQ-004 (F9-06): a field of a page that shows whole above the keyboard stays, also
   * in the margin: once the keyboard was up, the page lifted it by 80–160 pt into the upper third.
   */
  page?: boolean;
  /**
   * Spec 0184, REQ-003 (F10-01): the cursor came from another field with the keyboard up. A field
   * that shows whole then stays, whatever its neighbours: moved up for the next one to peek in, it
   * jumped by up to 165 pt and came back for the previous one.
   */
  stays?: boolean;
}): number | null {
  const { field, area, visible, scrollTop, next: following, previous, page, stays } = input;
  const top = Math.max(area.top, visible.top) + REVEAL_MARGIN;
  const bottom = Math.min(area.bottom, visible.bottom) - REVEAL_MARGIN;
  if (bottom <= top) return null;
  const inView = field.top >= top && field.bottom <= (page ? bottom + REVEAL_MARGIN : bottom);
  if (inView && stays) return null;
  // How far the area has to move up for the next field to peek in (≤ 0: it already does). A next
  // field too far below to show along with this one is left out.
  const need = following
    ? following.top + Math.min(NEXT_PEEK, following.bottom - following.top) - bottom
    : 0;
  const nextNeed = need > 0 && need <= field.top - top ? need : 0;
  // Spec 0091, U-42: iOS lets ˄ reach the previous field only if its last 44 px are in view; the
  // furthest the area may move up for that (< 0: it has to come down).
  const previousMost = previous
    ? previous.bottom - Math.min(NEXT_PEEK, previous.bottom - previous.top) - top
    : Number.POSITIVE_INFINITY;
  if (inView && nextNeed === 0 && previousMost >= 0) return null;
  const height = field.bottom - field.top;
  const room = bottom - top;
  const target = height >= room ? top : top + (room - height) / 3;
  let delta = inView ? 0 : field.top - target;
  if (nextNeed > 0 && nextNeed > delta) delta = nextNeed;
  // Only as far as the field itself, and the next one, stay in view (AC-013); a previous field too
  // far above to show along with them is left out, as a next one too far below.
  if (delta > previousMost) {
    const fieldLeast = height >= room ? field.top - top : field.bottom - bottom;
    const least = nextNeed > 0 ? Math.max(fieldLeast, nextNeed) : fieldLeast;
    if (previousMost >= least) delta = previousMost;
  }
  const next = Math.round(
    Math.min(Math.max(0, input.maxScrollTop), Math.max(0, scrollTop + delta)),
  );
  return next === Math.round(scrollTop) ? null : next;
}

/**
 * Where a phone window will stand once the coming keyboard is up (spec 0073, AC-032): it rides on
 * the keyboard (its bottom moves to the visible area's end) and keeps its height up to the top
 * gap. `lift` moves its top and the content in it, `bottomShift` its bottom edge. A field tapped
 * in it is revealed for that place, so it does not scroll first and then move with the window.
 */
export function sheetOnKeyboard(
  window: Band,
  visibleBottom: number,
  topGap: number,
): { lift: number; bottomShift: number } {
  const height = Math.min(window.bottom - window.top, Math.max(0, visibleBottom - topGap));
  return { lift: visibleBottom - height - window.top, bottomShift: visibleBottom - window.bottom };
}
