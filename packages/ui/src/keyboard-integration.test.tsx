// Spec 0187, AC-021 (C10-09): the engine's foreseen keyboard reaches its users unmocked. The window
// and the page's floating field (`useKeyboardGlide`) must move with the same keyboard: the same
// hold until it starts, the same duration and curve, rising and going.
import { act, cleanup, render, screen } from '@testing-library/react';
import { View } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TextField } from './controls';
import { keyboardMotion } from './keyboard';
import { KEYBOARD_RISE, KEYBOARD_SINK, type KeyboardMotion } from './keyboard-motion';
import { useKeyboardGlide } from './keyboard-glide';
import { Sheet } from './overlay';
import { HANDOVER_MS } from './sheet-timing';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15';
const userAgent = Object.getOwnPropertyDescriptor(window.navigator, 'userAgent');
const viewport = window.visualViewport as unknown as EventTarget & { visible?: number };

function setWindow(width: number, height: number) {
  const root = document.documentElement;
  Object.defineProperty(root, 'clientWidth', { configurable: true, value: width });
  Object.defineProperty(root, 'clientHeight', { configurable: true, value: height });
}

function report(visible: number | undefined) {
  viewport.visible = visible;
  act(() => {
    viewport.dispatchEvent(new Event('resize'));
  });
}

let clock = 0;
const made: {
  at: number;
  node: string;
  keyframes: Keyframe[];
  options: KeyframeAnimationOptions;
}[] = [];
/** Web Animations made from now on, standing in for the compositor's. */
function recordAnimations() {
  HTMLElement.prototype.animate = function (this: HTMLElement, keyframes, options) {
    made.push({
      at: performance.now(),
      node: this.getAttribute('data-testid') ?? '',
      keyframes: keyframes as Keyframe[],
      options: options as KeyframeAnimationOptions,
    });
    return {
      pause: () => undefined,
      play: () => undefined,
      cancel: () => undefined,
      finish: () => undefined,
      onfinish: null,
      currentTime: 0,
    } as unknown as Animation;
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  clock = 1000;
  // The clock runs with the fake timers, and a test can set it forward.
  const base = Date.now();
  vi.spyOn(performance, 'now').mockImplementation(() => clock + Date.now() - base);
  Object.defineProperty(window.navigator, 'userAgent', { configurable: true, value: IPHONE });
  setWindow(390, 844);
  made.length = 0;
});
afterEach(() => {
  report(undefined);
  act(() => vi.advanceTimersByTime(HANDOVER_MS + 50));
  vi.useRealTimers();
  vi.restoreAllMocks();
  Reflect.deleteProperty(HTMLElement.prototype, 'animate');
  setWindow(0, 0);
  if (userAgent) Object.defineProperty(window.navigator, 'userAgent', userAgent);
  else Reflect.deleteProperty(window.navigator, 'userAgent');
});

function Footer() {
  const glide = useKeyboardGlide();
  return (
    <View ref={glide} testID="footer">
      <TextField label="Was fehlt?" testID="composer" />
    </View>
  );
}

/** A page with the floating field and, if `window`, a window over it. */
function open(window: boolean) {
  const page = (
    <>
      <Footer />
      <Sheet visible={window} onClose={() => undefined} title="Prompt" size="m" testID="sheet">
        <TextField label="Titel" testID="title" />
      </Sheet>
    </>
  );
  const view = render(page);
  if (window) {
    const panel = screen.getByTestId('sheet');
    const layerNode = screen.getByTestId('sheet-layer');
    // Where the layout puts the 600 high window: on the keyboard's place, else at the bottom.
    Object.defineProperty(panel, 'offsetTop', {
      configurable: true,
      get: () => 844 - (parseFloat(layerNode.style.paddingBottom) || 0) - 600,
    });
  }
  const footer = screen.getByTestId('footer');
  // Where the layout puts the floating field: on the page's bottom edge (`--app-height`).
  footer.getBoundingClientRect = () => {
    const bottom =
      parseFloat(document.documentElement.style.getPropertyValue('--app-height')) || 844;
    const shift = Number(/translateY\((-?[\d.]+)px\)/.exec(footer.style.transform)?.[1] ?? 0);
    return { top: bottom - 64 + shift, bottom: bottom + shift } as DOMRect;
  };
  act(() => vi.advanceTimersByTime(400));
  view.rerender(page);
  recordAnimations();
  // Two keyboards before: the first after loading is never foreseen, the second is learnt.
  const other = document.createElement('input');
  const button = document.createElement('button');
  document.body.append(other, button);
  for (const delay of [184, 110]) {
    act(() => other.focus());
    clock += delay;
    report(464);
    act(() => button.focus());
    act(() => vi.advanceTimersByTime(0));
    report(undefined);
    act(() => vi.advanceTimersByTime(1000));
  }
  made.length = 0;
  return button;
}

/** When a recorded movement starts and ends, and on which curve (its held first frame aside). */
function timing(node: string) {
  const one = made.find((entry) => entry.node === node);
  if (!one) return undefined;
  const duration = Number(one.options.duration);
  const held = one.keyframes[1]?.offset ?? 0;
  return {
    start: Math.round(one.at + held * duration),
    end: Math.round(one.at + duration),
    easing: one.keyframes[1]?.easing,
    madeAt: one.at,
  };
}

const curve = (motion: KeyboardMotion) => `cubic-bezier(${motion.curve.join(', ')})`;

describe('the foreseen keyboard reaches window and floating field alike (spec 0187, C10-09)', () => {
  it('AC-021: rising, the window and the floating field move exactly with the keyboard foreseen, from the tap', () => {
    for (const [inWindow, node, field] of [
      [true, 'sheet', 'title'],
      [false, 'footer', 'composer'],
    ] as const) {
      const button = open(inWindow);
      const tappedAt = performance.now();
      act(() => screen.getByTestId(field).focus());
      const motion = keyboardMotion();
      expect(motion).toMatchObject({ rising: true, ...KEYBOARD_RISE });
      if (!motion) return;
      expect(timing(node)).toEqual({
        start: Math.round(motion.start),
        end: Math.round(motion.start + motion.duration),
        easing: curve(motion),
        madeAt: tappedAt,
      });
      act(() => button.focus());
      cleanup();
      button.remove();
    }
  });

  it('AC-021: going, the window and the floating field below it sink together, on the same keyboard', () => {
    const button = open(true);
    act(() => screen.getByTestId('title').focus());
    clock += 110;
    report(464);
    act(() => vi.advanceTimersByTime(1000));
    made.length = 0;
    act(() => button.focus());
    act(() => vi.advanceTimersByTime(1));
    const motion = keyboardMotion();
    expect(motion).toMatchObject({ rising: false, ...KEYBOARD_SINK });
    if (!motion) return;
    // Made a timer apart (the window as it lets the cursor go), both start and end alike.
    const { madeAt: _sheetMade, ...sheet } = timing('sheet') ?? {};
    const { madeAt: _footerMade, ...footer } = timing('footer') ?? {};
    expect(sheet).toEqual(footer);
    expect(sheet).toMatchObject({
      start: Math.round(motion.start),
      end: Math.round(motion.start + motion.duration),
      easing: curve(motion),
    });
  });
});
