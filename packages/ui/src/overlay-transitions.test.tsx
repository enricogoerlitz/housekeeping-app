// Spec 0090 "Übergänge: Blätter, Dialoge, Toasts": how windows, toasts and steps come and go.
import { act, cleanup, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { glides } from '../test/mocks/glide';
import { finishAnimations, heldAnimations, reducedMotion } from '../test/mocks/reanimated';
import { keyboard } from '../test/setup';
import { expectKeyboard } from './keyboard';
import { handOverWindow, Sheet, ToastHost, toast } from './overlay';
import { createRequestSlot } from './request-slot';
import { Text } from './primitives';

function setWindow(width: number, height: number) {
  const root = document.documentElement;
  Object.defineProperty(root, 'clientWidth', { configurable: true, value: width });
  Object.defineProperty(root, 'clientHeight', { configurable: true, value: height });
  act(() => {
    window.dispatchEvent(new Event('resize'));
  });
}

function touch(node: Element, type: string, at: { y: number } | null, time: number) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'touches', { value: at ? [{ clientX: 100, clientY: at.y }] : [] });
  Object.defineProperty(event, 'timeStamp', { value: time });
  act(() => {
    node.dispatchEvent(event);
  });
}

function stubHeight(node: Element, height: number) {
  node.getBoundingClientRect = () =>
    ({ top: 844 - height, bottom: 844, height, left: 0, right: 390, width: 390 }) as DOMRect;
}

const panelOf = () => screen.getByTestId('sheet');

beforeEach(() => {
  glides.length = 0;
});

afterEach(async () => {
  heldAnimations.on = false;
  heldAnimations.pending.length = 0;
  setWindow(0, 0);
  cleanup();
  await Promise.resolve();
  document.body.querySelectorAll('[data-sheet-exit]').forEach((copy) => copy.remove());
});

describe('Closing a window (REQ-001)', () => {
  it('AC-001: on a phone it glides out over 300 ms of frames and goes only then', () => {
    setWindow(390, 844);
    heldAnimations.on = true;
    const { rerender } = render(
      <Sheet visible onClose={() => undefined} title="Neu" size="m" testID="sheet">
        <Text>Inhalt</Text>
      </Sheet>,
    );
    act(() => finishAnimations());
    glides.length = 0;
    act(() => {
      rerender(
        <Sheet visible={false} onClose={() => undefined} title="Neu" size="m" testID="sheet">
          <Text>Inhalt</Text>
        </Sheet>,
      );
    });
    expect(glides).toEqual([{ duration: 300 }]);
    expect(screen.queryByTestId('sheet')).not.toBeNull();
    act(() => finishAnimations());
    expect(screen.queryByTestId('sheet')).toBeNull();
  });

  it('AC-003: on the desktop the dialog fades out over 250 ms', () => {
    setWindow(1440, 900);
    const { rerender } = render(
      <Sheet visible onClose={() => undefined} title="Neu" size="m" testID="sheet" />,
    );
    glides.length = 0;
    act(() => {
      rerender(<Sheet visible={false} onClose={() => undefined} title="Neu" size="m" />);
    });
    expect(glides).toEqual([{ duration: 250 }]);
  });

  it('AC-001: removed by its page, the copy glides out over 300 ms of frames too', async () => {
    setWindow(390, 844);
    heldAnimations.on = true;
    const { unmount } = render(
      <Sheet visible onClose={() => undefined} title="Neu" size="m" testID="sheet" />,
    );
    act(() => finishAnimations());
    glides.length = 0;
    unmount();
    await Promise.resolve();
    expect(glides).toEqual([{ duration: 300 }]);
    expect(document.querySelector('[data-sheet-exit]')).not.toBeNull();
    act(() => finishAnimations());
    expect(document.querySelector('[data-sheet-exit]')).toBeNull();
  });

  it('AC-024: with reduced motion the window stays in place and fades', () => {
    setWindow(390, 844);
    reducedMotion.value = true;
    const { rerender } = render(
      <Sheet visible onClose={() => undefined} title="Neu" size="m" testID="sheet" />,
    );
    heldAnimations.on = true;
    const closed = () => (
      <Sheet visible={false} onClose={() => undefined} title="Neu" size="m" testID="sheet" />
    );
    act(() => rerender(closed()));
    // The glide stand-in jumped to its end, held before unmounting; drawn once more it shows it:
    // faded, not moved.
    act(() => rerender(closed()));
    const style = panelOf().style;
    expect(style.opacity).toBe('0');
    expect(style.transform).not.toMatch(/translateY\([1-9]/);
  });
});

describe('Dragged away (REQ-003)', () => {
  function open(onCancel = vi.fn()) {
    setWindow(390, 844);
    function Page(props: { visible: boolean }) {
      return (
        <Sheet
          visible={props.visible}
          onClose={() => undefined}
          title="Neu"
          size="m"
          testID="sheet"
          actions={{ cancel: { label: 'Abbrechen', onPress: onCancel } }}
        >
          <Text>Inhalt</Text>
        </Sheet>
      );
    }
    const view = render(<Page visible />);
    stubHeight(panelOf(), 600);
    return { ...view, Page, onCancel };
  }

  it('AC-006: one glide at the finger’s speed takes it out, not a second closing curve on top', () => {
    const { rerender, Page, onCancel } = open();
    heldAnimations.on = true;
    glides.length = 0;
    const header = screen.getByTestId('sheet-header');
    touch(header, 'touchstart', { y: 100 }, 1000);
    touch(header, 'touchmove', { y: 200 }, 1050);
    touch(header, 'touchmove', { y: 300 }, 1100);
    touch(header, 'touchend', null, 1110);
    expect(onCancel).toHaveBeenCalledTimes(1);
    act(() => rerender(<Page visible={false} />));
    expect(glides).toHaveLength(1);
    const [away] = glides;
    expect(away?.duration).toBeGreaterThanOrEqual(220);
    expect(away?.duration).toBeLessThanOrEqual(350);
    expect(screen.queryByTestId('sheet')).not.toBeNull();
    act(() => finishAnimations());
    expect(screen.queryByTestId('sheet')).toBeNull();
  });

  it('spec 0116 AC-009 (R-24): dragged away with the keyboard open, it keeps its place on the keyboard and flies out past it, while the keyboard goes at once', () => {
    const viewport = window.visualViewport as unknown as EventTarget & { visible?: number };
    const { rerender, Page } = open();
    viewport.visible = 464;
    act(() => {
      viewport.dispatchEvent(new Event('resize'));
    });
    const layer = () => screen.getByTestId('sheet-layer').style.paddingBottom;
    expect(layer()).toBe('380px');
    heldAnimations.on = true;
    glides.length = 0;
    const header = screen.getByTestId('sheet-header');
    touch(header, 'touchstart', { y: 100 }, 1000);
    touch(header, 'touchmove', { y: 200 }, 1050);
    touch(header, 'touchmove', { y: 300 }, 1100);
    touch(header, 'touchend', null, 1110);
    act(() => rerender(<Page visible={false} />));
    // The keyboard is gone meanwhile: the window does not drop to the bottom of the screen and
    // show again there, it flies on from its place on the keyboard.
    viewport.visible = undefined;
    act(() => {
      viewport.dispatchEvent(new Event('resize'));
    });
    expect(layer()).toBe('380px');
    act(() => finishAnimations());
    expect(screen.queryByTestId('sheet')).toBeNull();
  });

  it('AC-007: a window that asks first comes back after the drag', () => {
    open();
    const header = screen.getByTestId('sheet-header');
    touch(header, 'touchstart', { y: 100 }, 1000);
    touch(header, 'touchmove', { y: 300 }, 1050);
    touch(header, 'touchend', null, 1060);
    // Still open after its flight (the page asks "Entwurf verwerfen?"): it stays, drawn at its
    // place again.
    expect(screen.queryByTestId('sheet')).not.toBeNull();
  });

  it('AC-023: once the drag is taken, a pressed row lets go of its press', () => {
    setWindow(390, 844);
    const onPress = vi.fn();
    let pressed = false;
    render(
      <Sheet visible onClose={() => undefined} title="Neu" size="m" testID="sheet">
        <Pressable testID="row" onPress={onPress}>
          {(state) => {
            pressed = state.pressed;
            return <Text>Restaurant</Text>;
          }}
        </Pressable>
      </Sheet>,
    );
    const scrolls: EventTarget[] = [];
    const listen = (event: Event) => scrolls.push(event.target as EventTarget);
    document.addEventListener('scroll', listen, true);
    try {
      const row = screen.getByText('Restaurant');
      touch(row, 'touchstart', { y: 300 }, 1000);
      touch(row, 'touchmove', { y: 380 }, 1050);
      // The responder system ends a press when what holds it scrolls: the window says so.
      expect(scrolls).toContain(panelOf());
      expect(pressed).toBe(false);
      touch(row, 'touchend', null, 1100);
      expect(onPress).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener('scroll', listen, true);
    }
  });
});

describe('The leaving copy (REQ-004)', () => {
  it('AC-008: shows the place its content was scrolled to', async () => {
    setWindow(390, 844);
    const scrolled = new WeakMap<Element, number>();
    Object.defineProperty(HTMLElement.prototype, 'scrollTop', {
      configurable: true,
      get(this: HTMLElement) {
        return scrolled.get(this) ?? 0;
      },
      set(this: HTMLElement, value: number) {
        scrolled.set(this, value);
      },
    });
    heldAnimations.on = true;
    try {
      const { unmount } = render(
        <Sheet visible onClose={() => undefined} title="Linsen-Dal" size="m" testID="sheet">
          <View style={{ height: 2000 }} />
        </Sheet>,
      );
      screen.getByTestId('sheet-content').scrollTop = 320;
      unmount();
      await Promise.resolve();
      const copy = document.querySelector('[data-sheet-exit]');
      const content = copy?.querySelector<HTMLElement>('[data-testid="sheet-content"]');
      expect(content?.scrollTop).toBe(320);
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollTop');
    }
  });
});

describe('Toast coming and going (REQ-005)', () => {
  afterEach(() => {
    act(() => toast.hide());
    act(() => finishAnimations());
    vi.useRealTimers();
  });

  const card = () => screen.getByTestId('toast');

  it('AC-009: fades in over 200 ms of frames', () => {
    vi.useFakeTimers();
    render(<ToastHost />);
    act(() => toast.show({ message: 'Gespeichert' }));
    // A window of an earlier test may still count as leaving.
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(glides).toEqual([{ duration: 200 }]);
    expect(card().style.opacity).toBe('1');
  });

  it('AC-010: fades out over 150 ms before it goes; the leaving toast is no alert any more', () => {
    vi.useFakeTimers();
    render(<ToastHost />);
    act(() => toast.show({ message: 'Gespeichert' }));
    act(() => {
      vi.advanceTimersByTime(400);
    });
    heldAnimations.on = true;
    glides.length = 0;
    act(() => toast.hide());
    expect(glides).toEqual([{ duration: 150 }]);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByTestId('toast-leaving')).toBeTruthy();
    act(() => finishAnimations());
    expect(screen.queryByTestId('toast-leaving')).toBeNull();
  });

  it('AC-011: shown as a window closes, it waits until the window is gone', () => {
    vi.useFakeTimers();
    setWindow(390, 844);
    const { rerender } = render(
      <>
        <Sheet visible onClose={() => undefined} title="Haushalt wechseln" size="m" />
        <ToastHost />
      </>,
    );
    act(() => {
      rerender(
        <>
          <Sheet visible={false} onClose={() => undefined} title="Haushalt wechseln" size="m" />
          <ToastHost />
        </>,
      );
    });
    glides.length = 0;
    act(() => toast.show({ message: 'Du bist jetzt in „Test“' }));
    expect(card().style.opacity).toBe('0');
    expect(glides).toEqual([]);
    act(() => {
      vi.advanceTimersByTime(320);
    });
    expect(glides).toEqual([{ duration: 200 }]);
    expect(card().style.opacity).toBe('1');
  });
});

describe('Steps in a window (REQ-007, REQ-008)', () => {
  function Step(props: { step: number }) {
    return (
      <Sheet
        visible
        onClose={() => undefined}
        title={props.step ? 'Bereich für Möhren' : 'Möhren'}
        size="m"
        step={props.step}
        testID="sheet"
        actions={
          props.step
            ? { cancel: { label: 'Zurück', icon: 'chevron-left', onPress: () => undefined } }
            : { primary: { label: 'Fertig', onPress: () => undefined } }
        }
      >
        <Text>{props.step ? 'Obst & Gemüse' : 'Menge'}</Text>
      </Sheet>
    );
  }

  it('AC-016: the next step slides in from the right; "Zurück" stands top left in the head', () => {
    setWindow(390, 844);
    const { rerender } = render(<Step step={0} />);
    heldAnimations.on = true;
    glides.length = 0;
    act(() => rerender(<Step step={1} />));
    expect(glides.some((entry) => entry.duration === 300)).toBe(true);
    const step = screen.getByTestId('sheet-step');
    // It starts 30 % of the width to the right, unseen, before the first frame is drawn.
    expect(step.style.transform).toMatch(/translateX\(117px\)/);
    expect(step.style.opacity).toBe('0');
    const header = screen.getByTestId('sheet-header');
    expect(header.textContent?.startsWith('Zurück')).toBe(true);
  });
});

describe('Coming in on the compositor (U-27)', () => {
  const calls: { keyframes: Keyframe[]; options: KeyframeAnimationOptions; cancelled: boolean }[] =
    [];
  beforeEach(() => {
    calls.length = 0;
    Object.defineProperty(HTMLElement.prototype, 'animate', {
      configurable: true,
      value(keyframes: Keyframe[], options: KeyframeAnimationOptions) {
        const call = { keyframes, options, cancelled: false };
        calls.push(call);
        return {
          playState: 'running',
          pause: () => undefined,
          play: () => undefined,
          finish: () => undefined,
          cancel: () => {
            call.cancelled = true;
          },
        } as unknown as Animation;
      },
    });
  });
  afterEach(() => {
    Reflect.deleteProperty(HTMLElement.prototype, 'animate');
  });

  it('AC-025: on a phone the window slides in by Web Animations, which iOS keeps running while it brings up the keyboard', () => {
    setWindow(390, 844);
    render(<Sheet visible onClose={() => undefined} title="Neu" size="m" testID="sheet" />);
    const slide = calls.find((call) =>
      String(call.keyframes[0]?.transform).startsWith('translateY('),
    );
    expect(slide?.keyframes.at(-1)?.transform).toBe('translateY(0px)');
    expect(slide?.options.duration).toBe(250);
    // Spec 0116, AC-008 (V-45): the curve of an iOS sheet, not one 85 % in on the first frame.
    expect(slide?.options.easing).toBe('cubic-bezier(0.32, 0.72, 0, 1)');
  });

  it('spec 0116 AC-007 (R-09), spec 0167 AC-008: with the keyboard coming the slide goes on by drawn frames, at most 80 px each, so a stall of the page does not leave it run out unseen', () => {
    setWindow(390, 844);
    act(() => expectKeyboard(1500));
    const frames: FrameRequestCallback[] = [];
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    const times: number[] = [];
    Object.defineProperty(HTMLElement.prototype, 'animate', {
      configurable: true,
      value() {
        const animation = {
          playState: 'paused',
          pause: () => undefined,
          play: () => undefined,
          finish: () => undefined,
          cancel: () => undefined,
          set currentTime(value: number) {
            times.push(value);
          },
        };
        return animation as unknown as Animation;
      },
    });
    try {
      render(<Sheet visible onClose={() => undefined} title="Neu" size="m" testID="sheet" />);
      const run = (now: number) => {
        const next = frames.splice(0);
        for (const frame of next) frame(now);
      };
      run(1000);
      run(1016);
      // Safari draws nothing for 150 ms while the keyboard comes.
      run(1166);
      run(1182);
      run(1198);
      // Spec 0167, AC-008 (TF-01): the slide is linear in its time, the curve is drawn by the
      // frames; none moves the window more than 80 of its 844 px, also right after the stall.
      expect(times[0]).toBe(0);
      for (let i = 1; i < times.length; i++) {
        const moved = (((times[i] ?? 0) - (times[i - 1] ?? 0)) / 250) * 844;
        expect(moved).toBeGreaterThan(0);
        expect(moved).toBeLessThanOrEqual(80 + 1e-6);
      }
    } finally {
      raf.mockRestore();
    }
  });

  it('spec 0116 AC-007: without a keyboard coming the slide runs on the compositor by itself', () => {
    setWindow(390, 844);
    let paused = false;
    Object.defineProperty(HTMLElement.prototype, 'animate', {
      configurable: true,
      value() {
        return {
          playState: 'running',
          pause: () => {
            paused = true;
          },
          play: () => undefined,
          finish: () => undefined,
          cancel: () => undefined,
        } as unknown as Animation;
      },
    });
    render(<Sheet visible onClose={() => undefined} title="Neu" size="m" testID="sheet" />);
    expect(paused).toBe(false);
  });

  it('spec 0173, AC-012: opened by a tap that sent the keyboard away, the slide goes by drawn frames, so Safari standing still for the keyboard does not let it run out unseen', () => {
    setWindow(390, 844);
    act(() => keyboard.open(464));
    const button = document.createElement('button');
    document.body.append(button);
    act(() => button.focus());
    let paused = false;
    Object.defineProperty(HTMLElement.prototype, 'animate', {
      configurable: true,
      value() {
        return {
          playState: 'running',
          pause: () => {
            paused = true;
          },
          play: () => undefined,
          finish: () => undefined,
          cancel: () => undefined,
        } as unknown as Animation;
      },
    });
    render(<Sheet visible onClose={() => undefined} title="Bananen" size="m" testID="sheet" />);
    expect(paused).toBe(true);
    button.remove();
  });

  it('spec 0173, AC-012: opened a moment after the keyboard was taken as going, the slide goes by drawn frames too', () => {
    vi.useFakeTimers();
    setWindow(390, 844);
    const agent = Object.getOwnPropertyDescriptor(window.navigator, 'userAgent');
    Object.defineProperty(window.navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15',
    });
    const field = document.createElement('input');
    const button = document.createElement('button');
    document.body.append(field, button);
    let paused = false;
    Object.defineProperty(HTMLElement.prototype, 'animate', {
      configurable: true,
      value() {
        return {
          playState: 'running',
          pause: () => {
            paused = true;
          },
          play: () => undefined,
          finish: () => undefined,
          cancel: () => undefined,
        } as unknown as Animation;
      },
    });
    try {
      render(
        <Sheet visible={false} onClose={() => undefined} title="Bananen" size="m" testID="other" />,
      );
      act(() => field.focus());
      act(() => keyboard.open(464));
      act(() => button.focus());
      act(() => vi.advanceTimersByTime(0));
      render(<Sheet visible onClose={() => undefined} title="Bananen" size="m" testID="sheet" />);
      expect(paused).toBe(true);
    } finally {
      field.remove();
      button.remove();
      vi.useRealTimers();
      if (agent) Object.defineProperty(window.navigator, 'userAgent', agent);
      else Reflect.deleteProperty(window.navigator, 'userAgent');
    }
  });

  it('spec 0182, AC-014 (S9-13): opened while the keyboard stays up for a field, the slide goes by drawn frames, so WebKit building the window does not let it run out unseen', () => {
    setWindow(390, 844);
    act(() => keyboard.open(464));
    const field = document.createElement('input');
    document.body.append(field);
    act(() => field.focus());
    let paused = false;
    Object.defineProperty(HTMLElement.prototype, 'animate', {
      configurable: true,
      value() {
        return {
          playState: 'running',
          pause: () => {
            paused = true;
          },
          play: () => undefined,
          finish: () => undefined,
          cancel: () => undefined,
        } as unknown as Animation;
      },
    });
    try {
      render(<Sheet visible onClose={() => undefined} title="Zutat" size="m" testID="sheet" />);
      expect(paused).toBe(true);
    } finally {
      field.remove();
    }
  });

  it('AC-025: closed while it slides in, the slide hands over to the closing glide', () => {
    setWindow(390, 844);
    const { rerender } = render(
      <Sheet visible onClose={() => undefined} title="Neu" size="m" testID="sheet" />,
    );
    act(() =>
      rerender(
        <Sheet visible={false} onClose={() => undefined} title="Neu" size="m" testID="sheet" />,
      ),
    );
    expect(calls[0]?.cancelled).toBe(true);
  });

  it('AC-025: with reduced motion and on wide screens it only fades, as before', () => {
    setWindow(1440, 900);
    render(<Sheet visible onClose={() => undefined} title="Neu" size="m" testID="sheet" />);
    expect(calls).toHaveLength(0);
  });
});

describe('A window taking over from another (spec 0114, REQ-008, V-29)', () => {
  const calls: { keyframes: Keyframe[]; options: KeyframeAnimationOptions }[] = [];
  beforeEach(() => {
    calls.length = 0;
    Object.defineProperty(HTMLElement.prototype, 'animate', {
      configurable: true,
      value(keyframes: Keyframe[], options: KeyframeAnimationOptions) {
        calls.push({ keyframes, options });
        return {
          playState: 'running',
          pause: () => undefined,
          play: () => undefined,
          cancel: () => undefined,
        } as unknown as Animation;
      },
    });
  });
  afterEach(() => {
    Reflect.deleteProperty(HTMLElement.prototype, 'animate');
  });

  // Two windows of their own, as "Wie war's?" and the entry's window are.
  function Swap(props: { big: boolean }) {
    return (
      <>
        {props.big ? null : (
          <Sheet visible onClose={() => undefined} title="Wie war’s?" size="s" testID="small">
            <Text>Sterne</Text>
          </Sheet>
        )}
        {props.big ? (
          <Sheet visible onClose={() => undefined} title="Kürbis-Risotto" size="l" testID="sheet">
            <Text>Eintrag</Text>
          </Sheet>
        ) : null}
      </>
    );
  }

  it('AC-011: handed over, the new window starts at the top edge of the one before and rises', () => {
    setWindow(390, 844);
    const { rerender } = render(<Swap big={false} />);
    screen.getByTestId('small').getBoundingClientRect = () =>
      ({ top: 600, bottom: 844, height: 244, left: 0, right: 390, width: 390 }) as DOMRect;
    calls.length = 0;
    handOverWindow();
    act(() => rerender(<Swap big />));
    const rise = calls.find((call) => call.keyframes.at(-1)?.transform === 'translateY(0px)');
    expect(rise?.keyframes[0]?.transform).toBe('translateY(600px)');
    expect(rise?.options.duration).toBe(300);
    // Its content fades in meanwhile.
    expect(calls.some((call) => call.keyframes[0]?.opacity === 0)).toBe(true);
  });

  it('without the hand-over a window comes up from below the screen, as before', () => {
    setWindow(390, 844);
    const { rerender } = render(<Swap big={false} />);
    calls.length = 0;
    act(() => rerender(<Swap big />));
    const rise = calls.find((call) => call.keyframes.at(-1)?.transform === 'translateY(0px)');
    expect(rise?.options.duration).toBe(250);
  });
});

describe('Leaving at the tap (REQ-001, AC-028)', () => {
  const calls: {
    keyframes: Keyframe[];
    options: KeyframeAnimationOptions;
    cancelled: boolean;
  }[] = [];
  const animations: Animation[] = [];
  beforeEach(() => {
    // Fake clocks, no sleeps (spec 0198, C11-04, C11-05): AC-028 failed once under load, when
    // 120 ms of real time held fewer frames than the window waits for.
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'],
    });
    calls.length = 0;
    animations.length = 0;
    Object.defineProperty(HTMLElement.prototype, 'animate', {
      configurable: true,
      value(keyframes: Keyframe[], options: KeyframeAnimationOptions) {
        const call = { keyframes, options, cancelled: false };
        calls.push(call);
        const finished: (() => void)[] = [];
        const animation = {
          finished,
          addEventListener: (type: string, listener: () => void) => {
            if (type === 'finish') finished.push(listener);
          },
          playState: 'running',
          currentTime: 0,
          effect: { getKeyframes: () => keyframes, getTiming: () => options },
          pause: () => undefined,
          play: () => undefined,
          finish: () => undefined,
          cancel: () => {
            call.cancelled = true;
          },
        } as unknown as Animation;
        animations.push(animation);
        return animation;
      },
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(HTMLElement.prototype, 'animate');
  });
  const frames = () =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(120);
    });
  const exits = () =>
    calls.filter((call) => call.options.easing === 'cubic-bezier(0.4, 0, 0.2, 1)');

  it('AC-028: ✕ sets the window moving on the compositor before the page closes it', async () => {
    setWindow(390, 844);
    const onClose = vi.fn();
    render(<Sheet visible onClose={onClose} title="Neu" size="m" testID="sheet" />);
    act(() => screen.getByTestId('sheet-close').click());
    expect(exits()).toHaveLength(1);
    expect(exits()[0]?.options.duration).toBe(300);
    // The page hears it once a frame has shown the window moving.
    expect(onClose).not.toHaveBeenCalled();
    await frames();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('AC-029 (N-07): a page that is slow to close it does not bring it back: one move out', async () => {
    setWindow(390, 844);
    render(<Sheet visible onClose={() => undefined} title="Neu" size="m" testID="sheet" />);
    act(() => screen.getByTestId('sheet-close').click());
    await frames();
    await frames();
    await frames();
    expect(exits()[0]?.cancelled).toBe(false);
  });

  it('AC-029 (N-07): a page that asks first (a question window opens) brings it back', async () => {
    setWindow(390, 844);
    function Page() {
      const [asking, setAsking] = useState(false);
      return (
        <>
          <Sheet visible onClose={() => setAsking(true)} title="Neu" size="m" testID="sheet" />
          <Sheet visible={asking} onClose={() => setAsking(false)} title="Verwerfen?" size="s" />
        </>
      );
    }
    render(<Page />);
    act(() => screen.getByTestId('sheet-close').click());
    await frames();
    expect(exits()[0]?.cancelled).toBe(true);
  });

  it('spec 0167, AC-011 (TF-04): with the keyboard open, a page that asks at once ("Änderungen verwerfen?") keeps the window where it stands: no dip', () => {
    setWindow(390, 844);
    const viewport = window.visualViewport as unknown as EventTarget & { visible?: number };
    const questions = createRequestSlot<string>();
    const onClose = vi.fn(() => questions.open('Änderungen verwerfen?'));
    render(<Sheet visible onClose={onClose} title="Neu" size="m" testID="sheet" />);
    viewport.visible = 464;
    act(() => {
      viewport.dispatchEvent(new Event('resize'));
    });
    act(() => screen.getByTestId('sheet-close').click());
    // The page heard it within the tap and asked: the flight is taken back before any frame.
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(exits()[0]?.cancelled).toBe(true);
    questions.close();
  });

  it('AC-030 (U-06): with the keyboard open ✕ starts the flight too, and the window keeps its place on the keyboard while it goes', async () => {
    setWindow(390, 844);
    const viewport = window.visualViewport as unknown as EventTarget & { visible?: number };
    render(
      <Sheet visible onClose={() => undefined} title="Neu" size="m" testID="sheet">
        <Text>Inhalt</Text>
      </Sheet>,
    );
    viewport.visible = 464;
    act(() => {
      viewport.dispatchEvent(new Event('resize'));
    });
    const layer = () => screen.getByTestId('sheet-layer').style.paddingBottom;
    expect(layer()).toBe('380px');
    act(() => screen.getByTestId('sheet-close').click());
    expect(exits()).toHaveLength(1);
    // The keyboard goes meanwhile: the window rides down from where it stood, not from lower.
    viewport.visible = undefined;
    act(() => {
      viewport.dispatchEvent(new Event('resize'));
    });
    expect(layer()).toBe('380px');
  });

  it('AC-028: removed by its page meanwhile, the copy goes on where the window was', async () => {
    setWindow(390, 844);
    function Page() {
      const [open, setOpen] = useState(true);
      return open ? (
        <Sheet visible onClose={() => setOpen(false)} title="Neu" size="m" testID="sheet" />
      ) : null;
    }
    render(<Page />);
    act(() => screen.getByTestId('sheet-close').click());
    // React draws the page's answer at once, as in the browser (act would hold it back).
    const actEnvironment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    actEnvironment.IS_REACT_ACT_ENVIRONMENT = false;
    try {
      await vi.advanceTimersByTimeAsync(120);
      // React's own scheduler (not on the fake clock) draws the page's answer meanwhile.
      await vi.waitFor(() => expect(document.querySelector('[data-sheet-exit]')).not.toBeNull());
    } finally {
      actEnvironment.IS_REACT_ACT_ENVIRONMENT = true;
    }
    // The copy carries the same flight on: a second exit animation, on the copy.
    expect(exits()).toHaveLength(2);
  });

  // Spec 0116, REQ-001 (V-01): "Haushalt wechseln" closed with ✕, opened again and closed by its
  // page (a household chosen) stayed on the screen for good and the page took no taps.
  function SwitchPage() {
    const [open, setOpen] = useState(true);
    return (
      <>
        <Pressable testID="opener" onPress={() => setOpen(true)} />
        <Pressable testID="chosen" onPress={() => setOpen(false)} />
        <Sheet
          visible={open}
          onClose={() => setOpen(false)}
          title="Haushalt"
          size="m"
          testID="sheet"
        />
      </>
    );
  }
  const finishExit = () =>
    act(() => {
      const at = calls.findLastIndex(
        (call) => call.options.easing === 'cubic-bezier(0.4, 0, 0.2, 1)',
      );
      const leaving = animations[at] as
        { finished: (() => void)[]; onfinish?: (() => void) | null } | undefined;
      // As the browser does: the listeners, then the handler.
      for (const listener of leaving?.finished ?? []) listener();
      leaving?.onfinish?.();
    });

  it('spec 0116 AC-001 (V-01): after ✕ and opening again, a window closed by its page goes', async () => {
    setWindow(390, 844);
    render(<SwitchPage />);
    act(() => screen.getByTestId('sheet-close').click());
    await frames();
    finishExit();
    expect(screen.queryByTestId('sheet')).toBeNull();
    act(() => screen.getByTestId('opener').click());
    expect(screen.queryByTestId('sheet')).not.toBeNull();
    act(() => screen.getByTestId('chosen').click());
    await frames();
    finishExit();
    expect(screen.queryByTestId('sheet')).toBeNull();
  });

  it('spec 0116 AC-001 (V-01): a page slower to close it than its flight still sees it go', async () => {
    setWindow(390, 844);
    function SlowPage() {
      const [open, setOpen] = useState(true);
      return (
        <Sheet
          visible={open}
          onClose={() => {
            const at = calls.findLastIndex(
              (call) => call.options.easing === 'cubic-bezier(0.4, 0, 0.2, 1)',
            );
            Object.assign(animations[at] as object, { playState: 'finished' });
            setOpen(false);
          }}
          title="Haushalt"
          size="m"
          testID="sheet"
        />
      );
    }
    render(<SlowPage />);
    act(() => screen.getByTestId('sheet-close').click());
    await frames();
    expect(screen.queryByTestId('sheet')).toBeNull();
  });

  it('spec 0116 AC-004 (R-21, R-19): closed by its page, the window leaves on the compositor too, and goes once out', async () => {
    setWindow(390, 844);
    render(<SwitchPage />);
    act(() => screen.getByTestId('chosen').click());
    expect(exits()).toHaveLength(1);
    expect(exits()[0]?.options.duration).toBe(300);
    expect(screen.queryByTestId('sheet')).not.toBeNull();
    finishExit();
    expect(screen.queryByTestId('sheet')).toBeNull();
  });

  it('spec 0116 AC-004 (R-14): closed by its page with the keyboard open, it rides down from its place on the keyboard', async () => {
    setWindow(390, 844);
    const viewport = window.visualViewport as unknown as EventTarget & { visible?: number };
    render(<SwitchPage />);
    viewport.visible = 464;
    act(() => {
      viewport.dispatchEvent(new Event('resize'));
    });
    const layer = () => screen.getByTestId('sheet-layer').style.paddingBottom;
    expect(layer()).toBe('380px');
    act(() => screen.getByTestId('chosen').click());
    viewport.visible = undefined;
    act(() => {
      viewport.dispatchEvent(new Event('resize'));
    });
    expect(layer()).toBe('380px');
  });

  it('spec 0116 AC-010 (R-22): a question opened over a window with the keyboard open leaves that window where it stood, also as both go', () => {
    setWindow(390, 844);
    const viewport = window.visualViewport as unknown as EventTarget & { visible?: number };
    function Draft(props: { asking: boolean; open: boolean }) {
      return (
        <>
          <Sheet
            visible={props.open}
            onClose={() => undefined}
            title="Rezept"
            size="m"
            testID="sheet"
          >
            <Text>Entwurf</Text>
          </Sheet>
          <Sheet
            visible={props.asking}
            onClose={() => undefined}
            title="Entwurf verwerfen?"
            size="s"
            testID="question"
          />
        </>
      );
    }
    const view = render(<Draft asking={false} open />);
    viewport.visible = 464;
    act(() => {
      viewport.dispatchEvent(new Event('resize'));
    });
    const layer = () => screen.getByTestId('sheet-layer').style.paddingBottom;
    expect(layer()).toBe('380px');
    act(() => view.rerender(<Draft asking open />));
    // The tap on "Abbrechen" took the cursor: the keyboard goes while the question comes.
    viewport.visible = undefined;
    act(() => {
      viewport.dispatchEvent(new Event('resize'));
    });
    expect(layer()).toBe('380px');
    // "Verwerfen": both go, the window from where it stood.
    act(() => view.rerender(<Draft asking={false} open={false} />));
    expect(layer()).toBe('380px');
  });

  it('spec 0116 AC-002 (V-01): opened again after ✕, the window slides in from below the screen again', async () => {
    setWindow(390, 844);
    render(<SwitchPage />);
    act(() => screen.getByTestId('sheet-close').click());
    await frames();
    finishExit();
    calls.length = 0;
    animations.length = 0;
    act(() => screen.getByTestId('opener').click());
    const slideIn = calls.find((call) => call.options.easing === 'cubic-bezier(0.32, 0.72, 0, 1)');
    expect(slideIn).toBeDefined();
    expect(slideIn?.keyframes[0]?.transform).not.toBe('translateY(0px)');
  });

  it('spec 0116 AC-003 (V-01): opened again while it still leaves, it comes back from where it is and stays', async () => {
    setWindow(390, 844);
    render(<SwitchPage />);
    act(() => screen.getByTestId('sheet-close').click());
    await frames();
    act(() => screen.getByTestId('opener').click());
    expect(exits()[0]?.cancelled).toBe(true);
    finishExit();
    await frames();
    expect(screen.queryByTestId('sheet')).not.toBeNull();
  });
});

describe('A window following a leaving one (U-27, Runde 2)', () => {
  afterEach(() => {
    heldAnimations.on = false;
    heldAnimations.pending.length = 0;
  });

  it('AC-031: a window opening while another leaves hurries the leaving one away', async () => {
    setWindow(390, 844);
    heldAnimations.on = true;
    function Page(props: { second: boolean }) {
      return props.second ? (
        <Sheet
          key="second"
          visible
          onClose={() => undefined}
          title="Rezept anlegen"
          size="m"
          testID="second"
        />
      ) : (
        <Sheet key="first" visible onClose={() => undefined} title="Neu" size="m" testID="first" />
      );
    }
    const { rerender } = render(<Page second={false} />);
    act(() => finishAnimations());
    act(() => rerender(<Page second />));
    await Promise.resolve();
    const copy = document.querySelector('[data-sheet-exit]');
    expect(copy?.getAttribute('data-sheet-exit')).toBe('hurried');
  });
});
