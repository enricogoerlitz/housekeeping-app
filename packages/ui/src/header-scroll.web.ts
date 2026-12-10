import { useEffect, useState } from 'react';

import {
  GLIDE_STOP,
  dragAxis,
  glide,
  releaseVelocity,
  rubberBand,
  type DragSample,
} from './header-drag';
import { shownScrollNodes } from './scroll-top';

// Spec 0092, REQ-002: on phones the tabs and the toolbar lie over the page's scroll area, so a
// drag on them reached no scroller and that part of the screen felt frozen. They hand a vertical
// drag to the page, 1:1, and the page glides on after the release. Only while the browser does not
// scroll by itself (a cancelable move), so nothing is scrolled twice; sideways moves are left to
// the day strip and the chips. Round 2: a press under the finger lets go once the drag scrolls
// (REQ-010), and pulled down at the top the page gives way like a rubber band (REQ-011).

/** After a drag, the click its release may still send is not a tap (ms). */
const SWALLOW_MS = 500;

let gliding: { frame: number; stop: () => void } | undefined;

function stopGlide() {
  gliding?.stop();
}

/** The page's scroll area: the shown one nearest to `source` among the registered ones. */
function pageScroller(source: Element): HTMLElement | undefined {
  const shown = shownScrollNodes().filter(
    (node): node is HTMLElement => node instanceof HTMLElement,
  );
  for (let scope = source.parentElement; scope; scope = scope.parentElement) {
    const found = shown.find((node) => scope.contains(node));
    if (found) return found;
  }
  return undefined;
}

/** The page gives way when pulled past its top, and springs back (spec 0092, REQ-011). */
export interface HeaderPull {
  /** How far the page stands below its top now, px. */
  move: (px: number) => void;
  release: () => void;
}

/**
 * The scroll area of the page `source` lies on: its last scroll offset, and a smooth scroll to `y`
 * (spec 0092, REQ-008).
 *
 * @public Metro resolves the import of the native twin to this file on the web.
 */
export function pageScrollOf(
  source: unknown,
): { end: number; scrollTo: (y: number, reduced: boolean) => void } | undefined {
  if (!(source instanceof Element)) return undefined;
  const page = pageScroller(source);
  if (!page) return undefined;
  return {
    end: Math.max(0, page.scrollHeight - page.clientHeight),
    scrollTo: (y, reduced) => settlePage(page, y, reduced),
  };
}

/** How long the page glides to where the header settles (spec 0118, REQ-004), ms. */
const SETTLE_MS = 300;

let settling: { frame: number } | undefined;

function stopSettling() {
  if (settling) cancelAnimationFrame(settling.frame);
  settling = undefined;
}

/**
 * The page glides to `y` (ease-out); a finger that lands stops it where it is, and with reduced
 * motion it stands there at once (spec 0118, REQ-004). Not `scroll({ behavior: 'smooth' })`: WebKit
 * goes on under a finger and then jumps back once it moves (R-11).
 */
function settlePage(page: HTMLElement, y: number, reduced: boolean) {
  stopSettling();
  if (reduced) {
    page.scrollTop = y;
    return;
  }
  const from = page.scrollTop;
  let start: number | undefined;
  const state = { frame: 0 };
  const frame = (time: number) => {
    start ??= time;
    const progress = Math.min(1, (time - start) / SETTLE_MS);
    page.scrollTop = from + (y - from) * (1 - (1 - progress) ** 3);
    if (progress < 1 && settling === state) state.frame = requestAnimationFrame(frame);
    else if (settling === state) settling = undefined;
  };
  settling = state;
  state.frame = requestAnimationFrame(frame);
}

// Spec 0118, REQ-004 (R-11): the header settles only once no finger is on the page. The fingers
// are counted on the whole page; the cancel that ends a press under a dragging finger
// (`cancelPress`) is no lift.
let fingers = 0;
const lifts = new Set<() => void>();

/** Fingers still down; a synthetic event (e.g. `new Event('touchend')`) carries no list. */
const touching = (event: TouchEvent): number =>
  (event.touches as TouchList | undefined)?.length ?? 0;

function onFingerDown(event: TouchEvent) {
  fingers = Math.max(1, touching(event));
  stopSettling();
}

function onFingerUp(event: TouchEvent) {
  if ((event as TouchEvent & { pressCancel?: boolean }).pressCancel) return;
  fingers = touching(event);
  if (fingers === 0) for (const lifted of [...lifts]) lifted();
}

if (typeof window !== 'undefined') {
  window.addEventListener('touchstart', onFingerDown, { capture: true, passive: true });
  window.addEventListener('touchend', onFingerUp, { capture: true, passive: true });
  window.addEventListener('touchcancel', onFingerUp, { capture: true, passive: true });
}

/**
 * Whether a finger is on the page now.
 *
 * @public Metro resolves the import of the native twin to this file on the web.
 */
export function fingersDown(): boolean {
  return fingers > 0;
}

/**
 * Calls `lifted` whenever the last finger leaves the page; returns the stop.
 *
 * @public Metro resolves the import of the native twin to this file on the web.
 */
export function watchFingers(lifted: () => void): () => void {
  lifts.add(lifted);
  return () => {
    lifts.delete(lifted);
  };
}

/**
 * Lets go of the press under the finger: a cancel of the touch for React Native's responders,
 * which end the press as iOS does once a scroll begins (spec 0092, REQ-010).
 */
function cancelPress(event: TouchEvent) {
  const cancel = new Event('touchcancel', { bubbles: true });
  // The cancelled finger is no longer among the touches, as in a real cancel; else the responders'
  // touch history finds no active touch for the one it counts.
  Object.defineProperty(cancel, 'touches', { value: [] });
  Object.defineProperty(cancel, 'changedTouches', { value: event.changedTouches });
  Object.defineProperty(cancel, 'pressCancel', { value: true });
  event.target?.dispatchEvent(cancel);
}

/** Scrolls by `dy` within the page's ends; false at an end. */
function scrollPage(page: HTMLElement, dy: number): boolean {
  const max = Math.max(0, page.scrollHeight - page.clientHeight);
  const next = Math.min(max, Math.max(0, page.scrollTop + dy));
  page.scrollTop = next;
  return next > 0 && next < max;
}

function startGlide(page: HTMLElement, velocity: number) {
  stopGlide();
  let speed = velocity;
  let last = performance.now();
  const onTouch = () => stopGlide();
  const state = {
    frame: 0,
    stop: () => {
      cancelAnimationFrame(state.frame);
      window.removeEventListener('touchstart', onTouch, true);
      if (gliding === state) gliding = undefined;
    },
  };
  const frame = (time: number) => {
    const moved = glide(speed, Math.max(0, time - last));
    last = time;
    speed = moved.velocity;
    if (!scrollPage(page, moved.distance) || Math.abs(speed) < GLIDE_STOP) {
      state.stop();
      return;
    }
    state.frame = requestAnimationFrame(frame);
  };
  window.addEventListener('touchstart', onTouch, true);
  gliding = state;
  state.frame = requestAnimationFrame(frame);
}

/**
 * Whether `target` lies in something inside `source` that scrolls up and down by itself, like the
 * filter words under the search (Enrico, 08.12.): there finger and wheel stay with it.
 */
function inOwnScroller(target: EventTarget | null, source: HTMLElement): boolean {
  for (let node = target instanceof Element ? target : null; node && node !== source;) {
    if (node instanceof HTMLElement && node.scrollHeight > node.clientHeight) {
      const { overflowY } = getComputedStyle(node);
      if (overflowY === 'auto' || overflowY === 'scroll') return true;
    }
    node = node.parentElement;
  }
  return false;
}

/**
 * Hands vertical drags and the wheel on `source` to its page's scroll area; returns the detach.
 *
 * @public Metro resolves the import of the native twin to this file on the web.
 */
export function forwardHeaderScroll(source: HTMLElement, pull?: HeaderPull): () => void {
  let start: { x: number; y: number } | undefined;
  // How far the finger has pulled past the top (spec 0092, REQ-011).
  let over = 0;
  let cancelling = false;
  let axis: 'vertical' | 'horizontal' | 'native' | undefined;
  let lastY = 0;
  let samples: DragSample[] = [];
  let page: HTMLElement | undefined;
  let draggedAt: number | undefined;

  const onStart = (event: TouchEvent) => {
    draggedAt = undefined;
    const point = event.touches[0];
    if (!point || event.touches.length > 1 || inOwnScroller(event.target, source)) {
      start = undefined;
      return;
    }
    start = { x: point.clientX, y: point.clientY };
    axis = undefined;
    lastY = point.clientY;
    samples = [{ t: event.timeStamp, y: point.clientY }];
  };
  const onMove = (event: TouchEvent) => {
    const point = event.touches[0];
    if (!start || !point || axis === 'horizontal' || axis === 'native') return;
    const decided = axis === undefined;
    axis ??= dragAxis(point.clientX - start.x, point.clientY - start.y);
    if (axis !== 'vertical') return;
    if (!event.cancelable) {
      axis = 'native';
      return;
    }
    event.preventDefault();
    if (decided) {
      cancelling = true;
      cancelPress(event);
      cancelling = false;
    }
    page ??= pageScroller(source);
    let rest = lastY - point.clientY;
    if (pull && page && (over > 0 || (page.scrollTop <= 0 && rest < 0))) {
      // Pulled past the top: the page gives way; back up, the pull unwinds before it scrolls.
      const next = Math.max(0, over - rest);
      rest -= over - next;
      over = next;
      pull.move(rubberBand(over, window.innerHeight));
    }
    if (page && rest !== 0) scrollPage(page, rest);
    lastY = point.clientY;
    samples.push({ t: event.timeStamp, y: point.clientY });
    if (samples.length > 12) samples.shift();
  };
  const onEnd = (event: TouchEvent) => {
    if (cancelling) return;
    if (start && axis === 'vertical') {
      draggedAt = performance.now();
      const velocity = releaseVelocity(samples, event.timeStamp);
      if (over > 0) {
        over = 0;
        pull?.release();
      } else if (page && velocity !== 0) startGlide(page, -velocity);
    }
    start = undefined;
    page = undefined;
  };
  const onClick = (event: MouseEvent) => {
    if (draggedAt === undefined || performance.now() - draggedAt > SWALLOW_MS) return;
    draggedAt = undefined;
    event.preventDefault();
    event.stopPropagation();
  };
  const onWheel = (event: WheelEvent) => {
    if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    if (inOwnScroller(event.target, source)) return;
    const target = pageScroller(source);
    if (!target) return;
    event.preventDefault();
    stopGlide();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? target.clientHeight : 1;
    scrollPage(target, event.deltaY * unit);
  };

  source.addEventListener('touchstart', onStart, { passive: true });
  source.addEventListener('touchmove', onMove, { passive: false });
  source.addEventListener('touchend', onEnd);
  source.addEventListener('touchcancel', onEnd);
  source.addEventListener('click', onClick, true);
  source.addEventListener('wheel', onWheel, { passive: false });
  return () => {
    source.removeEventListener('touchstart', onStart);
    source.removeEventListener('touchmove', onMove);
    source.removeEventListener('touchend', onEnd);
    source.removeEventListener('touchcancel', onEnd);
    source.removeEventListener('click', onClick, true);
    source.removeEventListener('wheel', onWheel);
  };
}

/**
 * A ref for a part of a phone header over the page (tabs, toolbar) that scrolls the page.
 *
 * @public Metro resolves the import of the native twin to this file on the web.
 */
export function useHeaderScroll(enabled: boolean, pull?: HeaderPull): (node: unknown) => void {
  const [node, setNode] = useState<HTMLElement | null>(null);
  const [ref] = useState(
    () => (next: unknown) => setNode(next instanceof HTMLElement ? next : null),
  );
  useEffect(
    () => (enabled && node ? forwardHeaderScroll(node, pull) : undefined),
    [enabled, node, pull],
  );
  return ref;
}
