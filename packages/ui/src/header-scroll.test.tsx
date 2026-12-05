import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { forwardHeaderScroll } from './header-scroll';
import { registerTopScroller } from './scroll-top';

// Spec 0092, REQ-002: a drag on the tabs or the toolbar scrolls the page beneath them.

let screen: HTMLDivElement;
let page: HTMLDivElement;
let toolbar: HTMLDivElement;
let button: HTMLButtonElement;
let unregister: () => void;
let detach: () => void;
let now = 0;
let frames: FrameRequestCallback[] = [];

function touch(type: string, y: number, x = 100, options: { cancelable?: boolean } = {}) {
  const event = new Event(type, { bubbles: true, cancelable: options.cancelable ?? true });
  const point = { clientX: x, clientY: y };
  Object.defineProperty(event, 'touches', { value: type === 'touchend' ? [] : [point] });
  Object.defineProperty(event, 'changedTouches', { value: [point] });
  Object.defineProperty(event, 'timeStamp', { value: now });
  return event;
}

/** Moves the finger from `from` to `to` in steps of 16 ms and `step` px. */
function drag(target: Element, from: number, to: number, step: number) {
  target.dispatchEvent(touch('touchstart', from));
  const moves: Event[] = [];
  for (let y = from; step < 0 ? y > to : y < to;) {
    y = step < 0 ? Math.max(to, y + step) : Math.min(to, y + step);
    now += 16;
    const move = touch('touchmove', y);
    target.dispatchEvent(move);
    moves.push(move);
  }
  return moves;
}

function runFrames(count: number) {
  for (let index = 0; index < count; index += 1) {
    const due = frames;
    frames = [];
    now += 16;
    for (const frame of due) frame(now);
  }
}

beforeEach(() => {
  now = 1000;
  frames = [];
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    frames.push(callback);
    return frames.length;
  });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {
    frames = [];
  });
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  screen = document.createElement('div');
  page = document.createElement('div');
  Object.defineProperty(page, 'clientHeight', { configurable: true, value: 700 });
  Object.defineProperty(page, 'scrollHeight', { configurable: true, value: 3000 });
  page.getClientRects = () => [{}] as unknown as DOMRectList;
  toolbar = document.createElement('div');
  button = document.createElement('button');
  toolbar.append(button);
  screen.append(page, toolbar);
  document.body.append(screen);
  unregister = registerTopScroller({ node: () => page, toTop: () => undefined });
  detach = forwardHeaderScroll(toolbar);
});

afterEach(() => {
  detach();
  unregister();
  screen.remove();
  vi.restoreAllMocks();
});

describe('forwardHeaderScroll (spec 0092, REQ-002)', () => {
  it('AC-004: a drag up on the toolbar scrolls its page 1:1, and the browser does not', () => {
    const moves = drag(button, 400, 280, -10);
    expect(page.scrollTop).toBe(120);
    expect(moves.at(-1)?.defaultPrevented).toBe(true);
  });

  it('AC-005: thrown, the page glides on after the release and slows down', () => {
    drag(button, 400, 200, -25);
    button.dispatchEvent(touch('touchend', 200));
    const released = page.scrollTop;
    runFrames(5);
    const early = page.scrollTop - released;
    expect(early).toBeGreaterThan(0);
    runFrames(5);
    expect(page.scrollTop - released - early).toBeLessThan(early);
    runFrames(400);
    expect(frames).toHaveLength(0);
  });

  it('AC-005: a finger landing anywhere catches the gliding page', () => {
    drag(button, 400, 200, -25);
    button.dispatchEvent(touch('touchend', 200));
    runFrames(3);
    page.dispatchEvent(touch('touchstart', 500));
    const caught = page.scrollTop;
    runFrames(10);
    expect(page.scrollTop).toBe(caught);
  });

  it('AC-006: the tap that follows a drag is swallowed; a plain tap goes through', () => {
    const pressed = vi.fn();
    button.addEventListener('click', pressed);
    drag(button, 400, 340, -10);
    button.dispatchEvent(touch('touchend', 340));
    button.click();
    expect(pressed).not.toHaveBeenCalled();
    now += 1000;
    button.dispatchEvent(touch('touchstart', 400));
    button.dispatchEvent(touch('touchend', 400));
    button.click();
    expect(pressed).toHaveBeenCalledTimes(1);
  });

  it('sideways drags stay with the strip or the chips', () => {
    button.dispatchEvent(touch('touchstart', 400, 200));
    now += 16;
    const move = touch('touchmove', 398, 160);
    button.dispatchEvent(move);
    now += 16;
    button.dispatchEvent(touch('touchmove', 380, 100));
    expect(page.scrollTop).toBe(0);
    expect(move.defaultPrevented).toBe(false);
  });

  it('while the browser scrolls by itself (move not cancelable) nothing is handed on twice', () => {
    button.dispatchEvent(touch('touchstart', 400));
    now += 16;
    button.dispatchEvent(touch('touchmove', 380, 100, { cancelable: false }));
    now += 16;
    button.dispatchEvent(touch('touchmove', 300, 100, { cancelable: false }));
    expect(page.scrollTop).toBe(0);
  });

  it('AC-007: the mouse wheel over the toolbar scrolls the page', () => {
    const wheel = new WheelEvent('wheel', { deltaY: 90, bubbles: true, cancelable: true });
    button.dispatchEvent(wheel);
    expect(page.scrollTop).toBe(90);
    expect(wheel.defaultPrevented).toBe(true);
  });

  it('after detaching, nothing is handed on', () => {
    detach();
    drag(button, 400, 300, -20);
    expect(page.scrollTop).toBe(0);
  });
});
