import { act, cleanup, render } from '@testing-library/react';
import { Pressable, Text } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fingersDown, forwardHeaderScroll, watchFingers } from './header-scroll';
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

  it('Enrico 08.12.: a list that scrolls by itself in the toolbar (the filter words) keeps finger and wheel', () => {
    const list = document.createElement('div');
    list.style.overflowY = 'auto';
    Object.defineProperty(list, 'clientHeight', { configurable: true, value: 200 });
    Object.defineProperty(list, 'scrollHeight', { configurable: true, value: 600 });
    const row = document.createElement('div');
    list.append(row);
    toolbar.append(list);
    const moves = drag(row, 400, 280, -10);
    expect(page.scrollTop).toBe(0);
    expect(moves.at(-1)?.defaultPrevented).toBe(false);
    const wheel = new WheelEvent('wheel', { deltaY: 90, bubbles: true, cancelable: true });
    row.dispatchEvent(wheel);
    expect(page.scrollTop).toBe(0);
    expect(wheel.defaultPrevented).toBe(false);
  });

  it('AC-020: once the drag scrolls, the touched day lets go of its press; the page goes on', () => {
    const cancelled = vi.fn();
    button.addEventListener('touchcancel', cancelled);
    drag(button, 400, 380, -4);
    expect(cancelled).toHaveBeenCalledTimes(1);
    drag(button, 380, 300, -20);
    expect(page.scrollTop).toBeGreaterThan(80);
    // One cancel per drag, and a tap without a drag cancels nothing.
    button.dispatchEvent(touch('touchend', 300));
    button.dispatchEvent(touch('touchstart', 400));
    button.dispatchEvent(touch('touchend', 400));
    expect(cancelled).toHaveBeenCalledTimes(2);
  });

  it('AC-020: a React Native press under the finger ends, without a complaint of the responders', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const pressIn = vi.fn();
    const pressOut = vi.fn();
    const press = vi.fn();
    const view = render(
      <Pressable onPressIn={pressIn} onPressOut={pressOut} onPress={press} testID="day">
        <Text>Mo 7</Text>
      </Pressable>,
    );
    const day = view.getByTestId('day');
    detach();
    toolbar.append(view.container);
    detach = forwardHeaderScroll(toolbar);
    const finger = (type: string, y: number) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      const point = { identifier: 0, clientX: 100, clientY: y, pageX: 100, pageY: y, target: day };
      Object.defineProperty(event, 'touches', { value: type === 'touchend' ? [] : [point] });
      Object.defineProperty(event, 'changedTouches', { value: [point] });
      act(() => {
        day.dispatchEvent(event);
      });
    };
    finger('touchstart', 400);
    // The finger rests a moment: the day shows it is pressed.
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(pressIn).toHaveBeenCalledTimes(1);
    for (const y of [390, 370, 340, 300]) finger('touchmove', y);
    expect(pressOut).toHaveBeenCalledTimes(1);
    finger('touchend', 300);
    expect(press).not.toHaveBeenCalled();
    expect(errors).not.toHaveBeenCalled();
    cleanup();
    vi.useRealTimers();
  });

  it('AC-021: pulled down at the top, the page gives way less and less and springs back on release', () => {
    detach();
    const pulled: number[] = [];
    const release = vi.fn();
    detach = forwardHeaderScroll(toolbar, { move: (px) => pulled.push(px), release });
    drag(button, 300, 500, 20);
    expect(page.scrollTop).toBe(0);
    expect(pulled.length).toBeGreaterThan(5);
    const last = pulled.at(-1) ?? 0;
    expect(last).toBeGreaterThan(40);
    expect(last).toBeLessThan(200);
    // Each step adds less than the one before.
    expect(pulled.at(-1)! - pulled.at(-2)!).toBeLessThan(pulled[1]! - pulled[0]!);
    button.dispatchEvent(touch('touchend', 500));
    expect(release).toHaveBeenCalledTimes(1);
    runFrames(30);
    expect(page.scrollTop).toBe(0);
  });

  it('AC-022: back up while pulled, the pull unwinds first, then the page scrolls', () => {
    detach();
    const pulled: number[] = [];
    detach = forwardHeaderScroll(toolbar, { move: (px) => pulled.push(px), release: vi.fn() });
    button.dispatchEvent(touch('touchstart', 300));
    for (const y of [310, 330, 350, 330, 310, 300, 260, 220]) {
      now += 16;
      button.dispatchEvent(touch('touchmove', y));
    }
    expect(Math.max(...pulled)).toBeGreaterThan(20);
    expect(pulled.at(-1)).toBe(0);
    expect(page.scrollTop).toBe(80);
  });

  it('after detaching, nothing is handed on', () => {
    detach();
    drag(button, 400, 300, -20);
    expect(page.scrollTop).toBe(0);
  });

  it('spec 0118, REQ-004: a touch event without a finger list (synthetic) counts as a lift, no error', () => {
    const errors = vi.fn();
    window.addEventListener('error', errors);
    const lifted = vi.fn();
    const stop = watchFingers(lifted);
    document.body.dispatchEvent(new Event('touchstart', { bubbles: true }));
    expect(fingersDown()).toBe(true);
    document.body.dispatchEvent(new Event('touchend', { bubbles: true }));
    stop();
    window.removeEventListener('error', errors);
    expect(errors).not.toHaveBeenCalled();
    expect(fingersDown()).toBe(false);
    expect(lifted).toHaveBeenCalledTimes(1);
  });
});
