import { useEffect, useState } from 'react';

import { GLIDE_STOP, dragAxis, glide, releaseVelocity, type DragSample } from './header-drag';
import { shownScrollNodes } from './scroll-top';

// Spec 0092, REQ-002: on phones the tabs and the toolbar lie over the page's scroll area, so a
// drag on them reached no scroller and that part of the screen felt frozen. They hand a vertical
// drag to the page, 1:1, and the page glides on after the release. Only while the browser does not
// scroll by itself (a cancelable move), so nothing is scrolled twice; sideways moves are left to
// the day strip and the chips.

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
 * Hands vertical drags and the wheel on `source` to its page's scroll area; returns the detach.
 *
 * @public Metro resolves the import of the native twin to this file on the web.
 */
export function forwardHeaderScroll(source: HTMLElement): () => void {
  let start: { x: number; y: number } | undefined;
  let axis: 'vertical' | 'horizontal' | 'native' | undefined;
  let lastY = 0;
  let samples: DragSample[] = [];
  let page: HTMLElement | undefined;
  let draggedAt: number | undefined;

  const onStart = (event: TouchEvent) => {
    draggedAt = undefined;
    const point = event.touches[0];
    if (!point || event.touches.length > 1) {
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
    axis ??= dragAxis(point.clientX - start.x, point.clientY - start.y);
    if (axis !== 'vertical') return;
    if (!event.cancelable) {
      axis = 'native';
      return;
    }
    event.preventDefault();
    page ??= pageScroller(source);
    if (page) scrollPage(page, lastY - point.clientY);
    lastY = point.clientY;
    samples.push({ t: event.timeStamp, y: point.clientY });
    if (samples.length > 12) samples.shift();
  };
  const onEnd = (event: TouchEvent) => {
    if (start && axis === 'vertical') {
      draggedAt = performance.now();
      const velocity = releaseVelocity(samples, event.timeStamp);
      if (page && velocity !== 0) startGlide(page, -velocity);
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
export function useHeaderScroll(enabled: boolean): (node: unknown) => void {
  const [node, setNode] = useState<HTMLElement | null>(null);
  const [ref] = useState(
    () => (next: unknown) => setNode(next instanceof HTMLElement ? next : null),
  );
  useEffect(() => (enabled && node ? forwardHeaderScroll(node) : undefined), [enabled, node]);
  return ref;
}
