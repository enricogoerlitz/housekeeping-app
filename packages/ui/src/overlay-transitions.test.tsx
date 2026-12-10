// Spec 0090 "Übergänge: Blätter, Dialoge, Toasts": how windows, toasts and steps come and go.
import { act, cleanup, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { glides } from '../test/mocks/glide';
import { finishAnimations, heldAnimations, reducedMotion } from '../test/mocks/reanimated';
import { handOverWindow, Sheet, ToastHost, toast } from './overlay';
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
    expect(slide?.options.easing).toBe('cubic-bezier(0.23, 1, 0.32, 1)');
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
  beforeEach(() => {
    calls.length = 0;
    Object.defineProperty(HTMLElement.prototype, 'animate', {
      configurable: true,
      value(keyframes: Keyframe[], options: KeyframeAnimationOptions) {
        const call = { keyframes, options, cancelled: false };
        calls.push(call);
        return {
          playState: 'running',
          currentTime: 0,
          effect: { getKeyframes: () => keyframes, getTiming: () => options },
          pause: () => undefined,
          play: () => undefined,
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
  const frames = () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 120));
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
      await new Promise((resolve) => setTimeout(resolve, 120));
    } finally {
      actEnvironment.IS_REACT_ACT_ENVIRONMENT = true;
    }
    const copy = document.querySelector('[data-sheet-exit]');
    expect(copy).not.toBeNull();
    // The copy carries the same flight on: a second exit animation, on the copy.
    expect(exits()).toHaveLength(2);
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
