// The phone header of a page (spec 0086): a bar of fixed height, and below it a big part (big
// title, subtitle) that slides under the bar with the scroll, 1:1 like the content. The small title
// blurs into the bar once most of the big one is under it. Only transform, opacity and a blur on
// small text move; no size changes while scrolling. Worklets: they run in the scroll handler.

import type { ViewStyle } from 'react-native';

/** Blur of a value on its way in or out, in px: enough to read as "out of focus", cheap to draw. */
export const BLUR_PX = 6;
/** The small title in and out of the bar (spec 0086, REQ-003). */
const FADE_MS = 200;
/** A value changing (spec 0086, REQ-004): the old one blurs out, the new one comes in sharp. */
export const SWAP_OUT_MS = 200;
export const SWAP_IN_MS = 260;
export const SWAP_IN_DELAY_MS = 60;
/** Part of the big title under the bar from which the small one shows (iOS: about its baseline). */
const COVERED = 0.7;

/**
 * How far the big part has slid under the bar at scroll offset `y`. Above the top (the bounce,
 * negative `y`) it goes down with the content, so no gap opens between them (spec 0092, REQ-003).
 */
export function headShift(y: number, max: number): number {
  'worklet';
  if (y < 0) return y;
  return Math.min(y, Math.max(max, 0));
}

/**
 * How far the toolbar has moved up in all (spec 0071 and 0086): with the content while scrolling
 * down until it is under the bar, back 1:1 as soon as the page scrolls up, and never below its place
 * under the big part.
 */
export function toolbarOffset(
  previous: number,
  delta: number,
  y: number,
  max: number,
  toolbar: number,
): number {
  'worklet';
  if (y <= 0) return y;
  const head = headShift(y, max);
  return Math.min(head + toolbar, Math.max(head, previous + delta));
}

/**
 * Where the big part or the toolbar stands (`current`, its shift up) while a finger swipes the
 * content `offset` px of `width` towards a neighbour that starts with it at `target` (spec 0186,
 * REQ-005, N10-05): on its way there as far as the content is, so it stands there when the
 * neighbour does and does not fall in after the landing.
 */
export function swipeBlend(current: number, target: number, offset: number, width: number): number {
  'worklet';
  if (width <= 0) return current;
  const share = Math.min(1, Math.abs(offset) / width);
  return current + (target - current) * share;
}

/**
 * How the header settles once the scrolling rests and no finger is on the page (spec 0092, REQ-005,
 * REQ-008; spec 0104; spec 0118), like Safari's bars and iOS's big titles, the way the page last
 * went (`up`):
 * - a big title partly under the bar (`y` below `max`, its height): scrolling up the page goes back
 *   to its top, scrolling down on until the title is under the bar (spec 0118, REQ-001);
 * - a toolbar partly under the bar: after scrolling up it comes out whole once half of it is out
 *   (spec 0104), else it goes back; after scrolling down it goes under whole, and near the top,
 *   where gone it would leave its empty room in sight, the page scrolls on until it is gone.
 * A page that ends (`end`, its last scroll offset) before that place springs back to its top when
 * it rests in the first half of its way; further on the toolbar comes out whole, so its last rows
 * stay in sight (spec 0118, REQ-003). Undefined when everything stands whole or is gone.
 * `shift` is the toolbar's offset in all, `head` the big part's, `y` the scroll offset.
 */
export function headerSnap(state: {
  shift: number;
  head: number;
  toolbar: number;
  y: number;
  up: boolean;
  end: number;
  max: number;
}): { toolbar: number } | { scroll: number } | undefined {
  'worklet';
  const { shift, head, toolbar, y, up, end, max } = state;
  if (y <= 0) return undefined;
  // Spec 0118, REQ-003 (V-12): a page too short for that springs back from the first half of it.
  const short = y < end / 2;
  if (y < max) {
    if (up) return { scroll: 0 };
    if (end >= max) return { scroll: max };
    return { scroll: short ? 0 : end };
  }
  const hidden = shift - head;
  if (toolbar <= 0 || hidden <= 0 || hidden >= toolbar) return undefined;
  const gone = head + toolbar;
  // Spec 0104, REQ-001: only a deliberate scroll up (half the toolbar or more out) brings it back;
  // near the top, where gone it would leave its empty room in sight, any scroll up does.
  if (up && (toolbar - hidden >= toolbar / 2 || y < gone)) return { toolbar: head };
  if (up) return { toolbar: gone };
  if (y >= gone) return { toolbar: gone };
  if (end >= gone) return { scroll: gone };
  return short ? { scroll: 0 } : { toolbar: head };
}

/**
 * The scroll offset the header follows: past the page's end (`end`, its last scroll offset) the
 * bounce below it counts as the end, so springing back is no scroll up (spec 0118, REQ-002).
 */
export function pageEnd(y: number, end: number | undefined): number {
  'worklet';
  return end === undefined || y <= end ? y : Math.max(0, end);
}

/** The shift of the big part from which the small title shows, from the big title's box in it. */
export function compactTitleAt(top: number, height: number): number {
  return top + height * COVERED;
}

/** Whether the small title belongs in the bar; never before the big title was measured. */
export function compactTitleShown(shift: number, at: number | undefined): boolean {
  'worklet';
  return at !== undefined && at > 0 && shift >= at;
}

const BLUR_FADE = {
  transitionProperty: 'opacity, filter',
  transitionDuration: `${FADE_MS}ms`,
  transitionTimingFunction: 'cubic-bezier(0.23, 1, 0.32, 1)',
};
const PLAIN_FADE = {
  transitionProperty: 'opacity',
  transitionDuration: `${FADE_MS}ms`,
  transitionTimingFunction: 'ease-out',
};

/**
 * A part of the bar that blurs in and out (the small title, the household above the title): a CSS
 * transition, so the browser draws it even while React renders. Reduced motion only fades.
 */
export function blurShown(shown: boolean, reduced: boolean): ViewStyle {
  const fade = reduced ? PLAIN_FADE : BLUR_FADE;
  return {
    opacity: shown ? 1 : 0,
    ...(reduced ? null : { filter: `blur(${shown ? 0 : BLUR_PX}px)` }),
    ...(fade as ViewStyle),
  };
}

interface Frame {
  opacity: number;
  filter?: string;
}

/** The keyframes of a changing value: out for the old one, in for the new one. */
export function swapKeyframes(reduced: boolean): {
  out: { from: Frame; to: Frame };
  in: { from: Frame; to: Frame };
} {
  if (reduced) {
    return {
      out: { from: { opacity: 1 }, to: { opacity: 0 } },
      in: { from: { opacity: 0 }, to: { opacity: 1 } },
    };
  }
  const sharp = 'blur(0px)';
  const blurred = `blur(${BLUR_PX}px)`;
  return {
    out: { from: { opacity: 1, filter: sharp }, to: { opacity: 0, filter: blurred } },
    in: { from: { opacity: 0, filter: blurred }, to: { opacity: 1, filter: sharp } },
  };
}
