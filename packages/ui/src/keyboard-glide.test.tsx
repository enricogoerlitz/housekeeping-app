import { render } from '@testing-library/react';
import { View } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { reducedMotion } from '../test/mocks/reanimated';
import { useKeyboardGlide } from './keyboard-glide';
import type { KeyboardState } from './keyboard-state';

// Spec 0075, Nachtrag 04.12.2026 (REQ-022): the agent's floating field rises and sinks with the
// iPhone keyboard instead of jumping to its place. Spec 0091, round 2 (N-11, N-12, U-28): it rises
// with the tap (the keyboard starts then, WebKit reports it half way up) and starts to move in the
// same task as the page takes the keyboard, not when the app has rendered.

const CLOSED: KeyboardState = { open: false, inset: 0, visibleHeight: 844 };
const EXPECTED: KeyboardState = { open: true, inset: 330, visibleHeight: 514, expected: true };
const OPEN: KeyboardState = { open: true, inset: 330, visibleHeight: 514 };

let keyboard: KeyboardState = CLOSED;
let layoutListener: ((next: KeyboardState) => void) | undefined;
vi.mock('./keyboard', () => ({
  useKeyboard: () => keyboard,
  onKeyboardLayout: (listener: (next: KeyboardState) => void) => {
    layoutListener = listener;
    return () => {
      layoutListener = undefined;
    };
  },
}));

/** The footer is 64 high; the window 844. */
const HEIGHT = 64;

describe('useKeyboardGlide', () => {
  /** Where the layout puts the field: above the tab bar without keyboard, on it with one. */
  let layoutTop = 700;
  const animate = vi.fn();
  /** The shift the footer is drawn with (its inline transform). */
  const drawn = (node: HTMLElement) => {
    const match = /translateY\((-?[\d.]+)px\)/.exec(node.style.transform);
    return match ? Number(match[1]) : 0;
  };
  beforeEach(() => {
    keyboard = CLOSED;
    layoutTop = 700;
    animate
      .mockReset()
      .mockImplementation(() => ({
        cancel: vi.fn(),
        pause: vi.fn(),
        play: vi.fn(),
        onfinish: null,
      }));
    HTMLElement.prototype.animate = animate as unknown as HTMLElement['animate'];
    Object.defineProperty(document.documentElement, 'clientHeight', {
      configurable: true,
      value: 844,
    });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      const top = layoutTop + drawn(this);
      return { top, bottom: top + HEIGHT } as DOMRect;
    });
  });
  afterEach(() => {
    reducedMotion.value = false;
    vi.restoreAllMocks();
  });

  function Footer() {
    const glide = useKeyboardGlide();
    return <View ref={glide} testID="footer" />;
  }

  const lastGlide = () => {
    const call = animate.mock.calls.at(-1) as [Keyframe[], KeyframeAnimationOptions];
    return { frames: call[0], timing: call[1] };
  };

  it('AC-022 (N-12): with the tap it rises onto the keyboard still to come, before the page changes', () => {
    const view = render(<Footer />);
    keyboard = EXPECTED;
    // The page keeps its height: the layout does not move the footer.
    view.rerender(<Footer />);
    // Its bottom (764) goes to the expected keyboard's top edge (514): 250 px up.
    expect(lastGlide().frames).toEqual([
      { transform: 'translateY(0px)' },
      { transform: 'translateY(-250px)' },
    ]);
    expect(lastGlide().timing.duration).toBe(300);
  });

  it('AC-022 (N-12): the reported keyboard moves it where it already stands: no second jump', () => {
    const view = render(<Footer />);
    keyboard = EXPECTED;
    view.rerender(<Footer />);
    (animate.mock.results.at(-1)?.value as { onfinish: (() => void) | null }).onfinish?.();
    const footer = view.getByTestId('footer');
    expect(drawn(footer)).toBe(-250);
    animate.mockClear();
    // The page takes the keyboard (--app-height): the footer stands 250 px higher in the layout.
    keyboard = OPEN;
    layoutTop = 450;
    layoutListener?.(OPEN);
    expect(animate).not.toHaveBeenCalled();
    expect(drawn(footer)).toBe(0);
  });

  it('AC-025 (N-11): as the keyboard goes it starts to glide down in the same task as the page changes, before the app renders', () => {
    keyboard = OPEN;
    layoutTop = 450;
    const view = render(<Footer />);
    layoutTop = 700;
    // The page dropped --app-height; the app has not rendered yet.
    layoutListener?.(CLOSED);
    expect(lastGlide().frames).toEqual([
      { transform: 'translateY(-250px)' },
      { transform: 'translateY(0px)' },
    ]);
    // The render that follows does not start it again.
    animate.mockClear();
    keyboard = CLOSED;
    view.rerender(<Footer />);
    expect(animate).not.toHaveBeenCalled();
  });

  it('AC-025 (U-28): rising, it starts with the report too, not only with the render', () => {
    const view = render(<Footer />);
    layoutTop = 450;
    layoutListener?.(OPEN);
    expect(lastGlide().frames[0]).toEqual({ transform: 'translateY(250px)' });
    view.unmount();
  });

  it('spec 0091, AC-008: the cursor is see-through while it moves, and shows once it is home (U-28)', () => {
    const view = render(<Footer />);
    const footer = view.getByTestId('footer');
    layoutTop = 450;
    layoutListener?.(OPEN);
    expect(footer.style.caretColor).toBe('transparent');
    (animate.mock.results.at(-1)?.value as { onfinish: (() => void) | null }).onfinish?.();
    expect(footer.style.caretColor).toBe('');
  });

  it('AC-026: a field growing by a line while the keyboard stays follows at once, without a glide', () => {
    keyboard = OPEN;
    layoutTop = 450;
    const view = render(<Footer />);
    layoutTop = 426;
    view.rerender(<Footer />);
    expect(animate).not.toHaveBeenCalled();
    expect(view.getByTestId('footer').style.transform).toBe('');
  });

  // Spec 0117, REQ-011 (Enrico 10.12.: "die input box flimmert unten"): the keyboard of "Was
  // fehlt?" going, the field sinks with it in one movement.
  describe('spec 0117: the keyboard going', () => {
    const finish = () =>
      (animate.mock.results.at(-1)?.value as { onfinish: (() => void) | null }).onfinish?.();
    const glideObject = () =>
      animate.mock.results.at(-1)?.value as { pause: ReturnType<typeof vi.fn> };

    /** The footer on the list: its page gets the tab bar's room (64) back once the app renders. */
    function onList() {
      keyboard = OPEN;
      layoutTop = 450;
      const view = render(<Footer />);
      const footer = view.getByTestId('footer');
      footer.parentElement?.setAttribute('data-keyboard-room', '64');
      return { view, footer };
    }

    it('AC-013: held at its start until Safari shows the new page (the second frame), then quick enough to catch the keyboard', () => {
      vi.useFakeTimers();
      vi.stubGlobal('requestAnimationFrame', (callback: () => void) => setTimeout(callback, 16));
      try {
        const { footer } = onList();
        layoutTop = 700;
        layoutListener?.(CLOSED);
        const glide = animate.mock.results.at(-1)?.value as {
          pause: ReturnType<typeof vi.fn>;
          play: ReturnType<typeof vi.fn>;
          playState: string;
        };
        glide.playState = 'paused';
        expect(glide.pause).toHaveBeenCalled();
        expect(drawn(footer)).toBe(-250);
        vi.advanceTimersByTime(20);
        expect(glide.play).not.toHaveBeenCalled();
        vi.advanceTimersByTime(16);
        expect(glide.play).toHaveBeenCalledTimes(1);
        expect(lastGlide().timing).toMatchObject({ duration: 100, easing: 'ease-out' });
      } finally {
        vi.useRealTimers();
        vi.unstubAllGlobals();
      }
    });

    it('AC-013: it sinks straight to where it stands once the tab bar is back, no second movement', () => {
      const { view, footer } = onList();
      // The page dropped --app-height; the tab bar and its room come with the next render.
      layoutTop = 700;
      layoutListener?.(CLOSED);
      expect(lastGlide().frames).toEqual([
        { transform: 'translateY(-250px)' },
        { transform: 'translateY(-64px)' },
      ]);
      finish();
      expect(drawn(footer)).toBe(-64);
      animate.mockClear();
      footer.parentElement?.removeAttribute('data-keyboard-room');
      keyboard = CLOSED;
      layoutTop = 636;
      view.rerender(<Footer />);
      expect(animate).not.toHaveBeenCalled();
      expect(footer.style.transform).toBe('');
    });

    it('AC-013: room a field inside it gets back (the edge below the agent input) counts too, no settling after the render', () => {
      const { footer } = onList();
      const field = document.createElement('div');
      field.setAttribute('data-keyboard-room', '14');
      footer.appendChild(field);
      layoutTop = 700;
      layoutListener?.(CLOSED);
      expect(lastGlide().frames).toEqual([
        { transform: 'translateY(-250px)' },
        { transform: 'translateY(-78px)' },
      ]);
    });

    it('AC-013: the tab bar back while it still sinks, it goes on in the time left, not slowly from the start', () => {
      const { view, footer } = onList();
      layoutTop = 700;
      layoutListener?.(CLOSED);
      const running = animate.mock.results.at(-1)?.value as { currentTime: number };
      running.currentTime = 50;
      footer.parentElement?.removeAttribute('data-keyboard-room');
      keyboard = CLOSED;
      layoutTop = 636;
      view.rerender(<Footer />);
      // Drawn at 700 − 250 = 450, now 186 above its new place.
      expect(lastGlide().frames).toEqual([
        { transform: 'translateY(-186px)' },
        { transform: 'translateY(0px)' },
      ]);
      expect(lastGlide().timing).toMatchObject({ duration: 50, easing: 'ease-out' });
      expect(glideObject().pause).not.toHaveBeenCalled();
    });

    it('AC-013: with reduced motion it stands at once where the tab bar leaves it room', () => {
      reducedMotion.value = true;
      const { view, footer } = onList();
      layoutTop = 700;
      layoutListener?.(CLOSED);
      expect(animate).not.toHaveBeenCalled();
      expect(drawn(footer)).toBe(-64);
      footer.parentElement?.removeAttribute('data-keyboard-room');
      keyboard = CLOSED;
      layoutTop = 636;
      view.rerender(<Footer />);
      expect(footer.style.transform).toBe('');
    });
  });

  it('AC-069: with reduced motion it stands where the layout puts it at once', () => {
    reducedMotion.value = true;
    const view = render(<Footer />);
    keyboard = EXPECTED;
    view.rerender(<Footer />);
    layoutTop = 450;
    layoutListener?.(OPEN);
    expect(view.getByTestId('footer').style.transform).toBe('');
    expect(animate).not.toHaveBeenCalled();
  });
});
