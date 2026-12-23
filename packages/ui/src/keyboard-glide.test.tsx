import { render } from '@testing-library/react';
import { View } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { reducedMotion } from '../test/mocks/reanimated';
import { useKeyboardGlide } from './keyboard-glide';
import { openKeyboardNow } from './keyboard-proxy';
import type { KeyboardMotion } from './keyboard-motion';
import type { KeyboardState } from './keyboard-state';

// Spec 0075, Nachtrag 04.12.2026 (REQ-022): the agent's floating field rises and sinks with the
// iPhone keyboard instead of jumping to its place. Spec 0091, round 2 (N-11, U-28): it starts to
// move in the same task as the page takes the keyboard, not when the app has rendered. Spec 0175:
// no longer with the tap (WebKit draws nothing until the report), on the keyboard's own curve.

const CLOSED: KeyboardState = { open: false, inset: 0, visibleHeight: 844 };
const EXPECTED: KeyboardState = { open: true, inset: 330, visibleHeight: 514, expected: true };
const OPEN: KeyboardState = { open: true, inset: 330, visibleHeight: 514 };

let keyboard: KeyboardState = CLOSED;
let layoutListener: ((next: KeyboardState) => void) | undefined;
/** Spec 0207: told when the engine moved a predicted rise to the keyboard's report. */
let retimedListener: (() => void) | undefined;
/** The engine's keyboard motion (spec 0179). */
let motion: KeyboardMotion | undefined;
/** True while the layout the keyboard will give is measured. */
let measuring = false;
/** How often the layout with the keyboard was measured. */
let measured = 0;
vi.mock('./keyboard', () => ({
  useKeyboard: () => keyboard,
  keyboardMotion: () => motion,
  measureWithKeyboard: <T,>(_next: KeyboardState, measure: () => T): T => {
    measuring = true;
    measured += 1;
    try {
      return measure();
    } finally {
      measuring = false;
    }
  },
  onKeyboardRetimed: (listener: () => void) => {
    retimedListener = listener;
    return () => {
      retimedListener = undefined;
    };
  },
  onKeyboardLayout: (listener: (next: KeyboardState) => void) => {
    layoutListener = listener;
    return () => {
      layoutListener = undefined;
    };
  },
}));

/** The footer is 64 high (more with the FAB above the field); the window 844. */
let HEIGHT = 64;

describe('useKeyboardGlide', () => {
  /** Where the layout puts the field: above the tab bar without keyboard, on it with one. */
  let layoutTop = 700;
  const animate = vi.fn();
  /** The shift the footer is drawn with (its inline transform). */
  const drawn = (node: HTMLElement) => {
    const match = /translateY\((-?[\d.]+)px\)/.exec(node.style.transform);
    return match ? Number(match[1]) : 0;
  };
  /** Where the layout puts the field with the keyboard up. */
  let openTop = 450;
  beforeEach(() => {
    keyboard = CLOSED;
    motion = undefined;
    openTop = 450;
    layoutTop = 700;
    HEIGHT = 64;
    animate.mockReset().mockImplementation(() => ({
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
      const top = (measuring ? openTop : layoutTop) + drawn(this);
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

  it('spec 0175, AC-001 (S6-02): with the tap it stays where it is until the keyboard is reported', () => {
    // WebKit draws nothing from the tap until it reports the keyboard: a lift with the tap showed
    // as a jump of up to 245 pt ahead of the keyboard (simulator, 21.12.).
    const view = render(<Footer />);
    keyboard = EXPECTED;
    view.rerender(<Footer />);
    expect(animate).not.toHaveBeenCalled();
    expect(drawn(view.getByTestId('footer'))).toBe(0);
  });

  it("spec 0175, AC-002: reported (the first keyboard), it glides on the keyboard's curve from the report", () => {
    vi.spyOn(performance, 'now').mockReturnValue(1000);
    const view = render(<Footer />);
    keyboard = EXPECTED;
    view.rerender(<Footer />);
    keyboard = OPEN;
    layoutTop = 450;
    motion = { rising: true, start: 1000, duration: 350, curve: [0.25, 0.9, 0.3, 1] };
    layoutListener?.(OPEN);
    expect(lastGlide().frames).toEqual([
      { transform: 'translateY(250px)', offset: 0 },
      { transform: 'translateY(0px)', offset: 1 },
    ]);
    expect(lastGlide().timing).toMatchObject({
      duration: 350,
      easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)',
    });
    // Spec 0179: no start time in the future (WebKit drew the node without its shift until then).
    const glide = animate.mock.results.at(-1)?.value as { startTime?: number; pause: () => void };
    expect(glide.startTime).toBeUndefined();
    expect(glide.pause).not.toHaveBeenCalled();
    view.unmount();
  });

  it('spec 0175, AC-003, spec 0179: going, it holds by a keyframe until the keyboard starts to sink', () => {
    vi.spyOn(performance, 'now').mockReturnValue(5000);
    keyboard = OPEN;
    layoutTop = 450;
    render(<Footer />);
    layoutTop = 700;
    motion = { rising: false, start: 5044, duration: 120, curve: [0.1, 0.1, 0.65, 1] };
    layoutListener?.(CLOSED);
    expect(lastGlide().frames[1]).toMatchObject({
      transform: 'translateY(-250px)',
      offset: 44 / 164,
    });
    expect(lastGlide().timing).toEqual({ duration: 164, fill: 'forwards' });
  });

  describe('spec 0179: rising with the tap, ahead of WebKit', () => {
    const PREDICTED: KeyboardMotion = {
      rising: true,
      start: 1110,
      duration: 350,
      curve: [0.25, 0.9, 0.3, 1],
    };
    function WithField() {
      const glide = useKeyboardGlide();
      return (
        <View ref={glide} testID="footer">
          <input data-testid="field" />
        </View>
      );
    }

    it('AC-008: a tap into its field starts the glide at once, held until the keyboard rises, to where the keyboard puts it', () => {
      vi.spyOn(performance, 'now').mockReturnValue(1000);
      const view = render(<WithField />);
      (view.getByTestId('field') as HTMLInputElement).focus();
      motion = PREDICTED;
      keyboard = EXPECTED;
      layoutListener?.(EXPECTED);
      expect(lastGlide().frames).toEqual([
        { transform: 'translateY(0px)', offset: 0 },
        {
          transform: 'translateY(0px)',
          offset: 110 / 460,
          easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)',
        },
        { transform: 'translateY(-250px)', offset: 1 },
      ]);
      // The page keeps its height meanwhile: nothing clips it, nothing is cut.
      expect(layoutTop).toBe(700);
      view.unmount();
    });

    it('spec 0184, AC-011 (C10-04): unmounted while it is drawn away from its place, it stops and gives its ancestors their clip back', () => {
      vi.spyOn(performance, 'now').mockReturnValue(1000);
      function Clipped() {
        const glide = useKeyboardGlide();
        return (
          <View testID="clip" style={{ overflow: 'hidden' }}>
            <View ref={glide} testID="footer">
              <input data-testid="field" />
            </View>
          </View>
        );
      }
      const view = render(<Clipped />);
      const clip = view.getByTestId('clip');
      (view.getByTestId('field') as HTMLInputElement).focus();
      motion = PREDICTED;
      keyboard = EXPECTED;
      layoutListener?.(EXPECTED);
      expect(clip.style.overflow).toBe('visible');
      const glide = animate.mock.results.at(-1)?.value as { cancel: ReturnType<typeof vi.fn> };
      // Back from the agent's chat with the keyboard up.
      view.unmount();
      expect(glide.cancel).toHaveBeenCalled();
      expect(clip.style.overflow).not.toBe('visible');
    });

    it('AC-008: once the keyboard has arrived the page takes it in the same task, the field stays where it glided', () => {
      vi.spyOn(performance, 'now').mockReturnValue(1000);
      const view = render(<WithField />);
      const footer = view.getByTestId('footer');
      (view.getByTestId('field') as HTMLInputElement).focus();
      motion = PREDICTED;
      keyboard = EXPECTED;
      layoutListener?.(EXPECTED);
      view.rerender(<WithField />);
      expect(animate).toHaveBeenCalledTimes(1);
      (animate.mock.results.at(-1)?.value as { onfinish: (() => void) | null }).onfinish?.();
      expect(drawn(footer)).toBe(-250);
      vi.spyOn(performance, 'now').mockReturnValue(1460);
      keyboard = OPEN;
      layoutTop = 450;
      layoutListener?.(OPEN);
      view.rerender(<WithField />);
      expect(animate).toHaveBeenCalledTimes(1);
      expect(footer.style.transform).toBe('');
    });

    it('AC-008: a render while it rises ahead (the window size reported) does not send it back down', () => {
      vi.spyOn(performance, 'now').mockReturnValue(1000);
      const view = render(<WithField />);
      (view.getByTestId('field') as HTMLInputElement).focus();
      motion = PREDICTED;
      keyboard = EXPECTED;
      layoutListener?.(EXPECTED);
      vi.spyOn(performance, 'now').mockReturnValue(1200);
      layoutTop = 702;
      view.rerender(<WithField />);
      layoutListener?.({ ...EXPECTED });
      expect(animate).toHaveBeenCalledTimes(1);
      view.unmount();
    });

    it('spec 0207, AC-003 (T13-01): reported before its prediction, the held glide is made anew and starts with the report', () => {
      vi.spyOn(performance, 'now').mockReturnValue(1000);
      const view = render(<WithField />);
      (view.getByTestId('field') as HTMLInputElement).focus();
      // A delay learnt on a loaded phone: predicted 320 ms after the tap.
      motion = { ...PREDICTED, start: 1320 };
      keyboard = EXPECTED;
      layoutListener?.(EXPECTED);
      const held = animate.mock.results.at(-1)?.value as { cancel: ReturnType<typeof vi.fn> };
      const measuredAtTap = measured;
      vi.spyOn(performance, 'now').mockReturnValue(1110);
      motion = { ...PREDICTED, start: 1130 };
      retimedListener?.();
      // Laid out with the keyboard again while it is reported, Safari scrolls the page for a frame.
      expect(measured).toBe(measuredAtTap);
      expect(held.cancel).toHaveBeenCalled();
      expect(animate).toHaveBeenCalledTimes(2);
      expect(lastGlide().frames).toEqual([
        { transform: 'translateY(0px)', offset: 0 },
        {
          transform: 'translateY(0px)',
          offset: 20 / 370,
          easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)',
        },
        { transform: 'translateY(-250px)', offset: 1 },
      ]);
      view.unmount();
    });

    it('spec 0207, AC-003: told without a held glide of its own (the field is elsewhere), it stays', () => {
      vi.spyOn(performance, 'now').mockReturnValue(1000);
      const view = render(<WithField />);
      motion = PREDICTED;
      keyboard = EXPECTED;
      layoutListener?.(EXPECTED);
      retimedListener?.();
      expect(animate).not.toHaveBeenCalled();
      view.unmount();
    });

    it('AC-008: a keyboard for a field elsewhere (a window) leaves it where it is until the report', () => {
      const view = render(<WithField />);
      motion = PREDICTED;
      keyboard = EXPECTED;
      layoutListener?.(EXPECTED);
      expect(animate).not.toHaveBeenCalled();
      view.unmount();
    });
  });

  it('spec 0167, AC-018 (TF-18): a window opening with the keyboard of the tap leaves it where it is', () => {
    const view = render(<Footer />);
    // The tap asked for the keyboard and focused the hidden field of `openKeyboardNow`, not this
    // footer's. Asked at the clock's start, so it is long past for the tests after this one.
    vi.useFakeTimers({ now: 0, toFake: ['Date'] });
    openKeyboardNow();
    const proxy = document.createElement('input');
    document.body.append(proxy);
    proxy.focus();
    keyboard = EXPECTED;
    view.rerender(<Footer />);
    expect(drawn(view.getByTestId('footer'))).toBe(0);
    expect(animate).not.toHaveBeenCalled();
    proxy.remove();
    vi.useRealTimers();
  });

  it('AC-025 (N-11): as the keyboard goes it starts to glide down in the same task as the page changes, before the app renders', () => {
    keyboard = OPEN;
    layoutTop = 450;
    const view = render(<Footer />);
    layoutTop = 700;
    // The page dropped --app-height; the app has not rendered yet.
    layoutListener?.(CLOSED);
    expect(lastGlide().frames.at(-1)).toMatchObject({ transform: 'translateY(0px)' });
    expect(lastGlide().frames[0]).toMatchObject({ transform: 'translateY(-250px)' });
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
    expect(lastGlide().frames[0]).toMatchObject({ transform: 'translateY(250px)' });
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

    it("spec 0175, AC-003 (S6-03, S6-05): it sinks from the moment the field lost the cursor, on the keyboard's curve, not held for frames", () => {
      vi.spyOn(performance, 'now').mockReturnValue(5000);
      const { footer } = onList();
      layoutTop = 700;
      layoutListener?.(CLOSED);
      const glide = animate.mock.results.at(-1)?.value as { pause: ReturnType<typeof vi.fn> };
      // WebKit may draw the next frame 70 ms later: the glide is that far along then, as the
      // keyboard is. The keyboard starts to sink about 36 ms after the field lost the cursor
      // (simulator, 21.12.); without the engine's motion the glide holds that long itself.
      expect(glide.pause).not.toHaveBeenCalled();
      expect(drawn(footer)).toBe(-250);
      expect(lastGlide().frames[1]).toMatchObject({
        offset: 36 / 156,
        easing: 'cubic-bezier(0.1, 0.1, 0.65, 1)',
      });
      expect(lastGlide().timing).toEqual({ duration: 156, fill: 'forwards' });
    });

    it('AC-013: it sinks straight to where it stands once the tab bar is back, no second movement', () => {
      const { view, footer } = onList();
      // The page dropped --app-height; the tab bar and its room come with the next render.
      layoutTop = 700;
      layoutListener?.(CLOSED);
      expect(lastGlide().frames[0]).toMatchObject({ transform: 'translateY(-250px)' });
      expect(lastGlide().frames.at(-1)).toMatchObject({ transform: 'translateY(-64px)' });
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

    it('spec 0168, AC-001: the footer growing upwards as the app renders (the FAB back) does not move the field', () => {
      // The page has its room back at once; only the edge below the field (14) comes with the
      // render, and with it the FAB above the field (70): the footer's top moves, its bottom stays.
      keyboard = OPEN;
      layoutTop = 450;
      const view = render(<Footer />);
      const footer = view.getByTestId('footer');
      const field = document.createElement('div');
      field.setAttribute('data-keyboard-room', '14');
      footer.appendChild(field);
      layoutTop = 700;
      layoutListener?.(CLOSED);
      finish();
      expect(drawn(footer)).toBe(-14);
      animate.mockClear();
      field.removeAttribute('data-keyboard-room');
      keyboard = CLOSED;
      // FAB (70) and edge (14) inside the footer: its bottom stays at 764.
      HEIGHT = 148;
      layoutTop = 616;
      view.rerender(<Footer />);
      expect(animate).not.toHaveBeenCalled();
      expect(footer.style.transform).toBe('');
    });

    it('AC-013: room a field inside it gets back (the edge below the agent input) counts too, no settling after the render', () => {
      const { view, footer } = onList();
      const field = document.createElement('div');
      field.setAttribute('data-keyboard-room', '14');
      footer.appendChild(field);
      // The input marks its edge in the render that takes the open keyboard; its field, now
      // without the edge, glides on to its place.
      view.rerender(<Footer />);
      finish();
      expect(drawn(footer)).toBe(0);
      layoutTop = 700;
      layoutListener?.(CLOSED);
      // Held by a keyframe until the keyboard starts to sink (spec 0179).
      expect(lastGlide().frames.map((frame) => frame.transform)).toEqual([
        'translateY(-250px)',
        'translateY(-250px)',
        'translateY(-78px)',
      ]);
    });

    it('spec 0168, AC-008 (TS-08): the edge below the field coming back inside it ends the shift at once, the field stays where it is', () => {
      keyboard = OPEN;
      layoutTop = 450;
      const view = render(<Footer />);
      const footer = view.getByTestId('footer');
      const field = document.createElement('div');
      field.setAttribute('data-keyboard-room', '14');
      footer.appendChild(field);
      layoutTop = 700;
      layoutListener?.(CLOSED);
      finish();
      expect(drawn(footer)).toBe(-14);
      animate.mockClear();
      // The render gives the field its edge below (inside the footer, whose bottom stays).
      field.removeAttribute('data-keyboard-room');
      HEIGHT = 78;
      layoutTop = 686;
      view.rerender(<Footer />);
      expect(animate).not.toHaveBeenCalled();
      expect(footer.style.transform).toBe('');
    });

    it('spec 0168, AC-015 (TS-15): the edge below giving way inside it with the page height, the field glides from where it stood', () => {
      layoutTop = 700;
      HEIGHT = 102;
      const view = render(<Footer />);
      const footer = view.getByTestId('footer');
      const edge = document.createElement('div');
      edge.setAttribute('data-keyboard-hides', '');
      let edgeHeight = 38;
      Object.defineProperty(edge, 'offsetHeight', { get: () => edgeHeight });
      footer.appendChild(edge);
      // The test adds the edge after the first render: the footer settles with it.
      layoutListener?.({ ...CLOSED });
      (animate.mock.results.at(-1)?.value as { onfinish: (() => void) | null }).onfinish?.();
      expect(drawn(footer)).toBe(0);
      animate.mockClear();
      // The page takes the keyboard: the edge is hidden in the same task, the footer 38 lower.
      keyboard = OPEN;
      edgeHeight = 0;
      HEIGHT = 64;
      layoutTop = 450;
      layoutListener?.(OPEN);
      // The field stood at 700, now laid out at 450: 250, not the 288 its bottom moved.
      expect(lastGlide().frames.map((frame) => frame.transform)).toEqual([
        'translateY(250px)',
        'translateY(250px)',
        'translateY(0px)',
      ]);
    });

    it('spec 0175, AC-005 (E6-10): a part beside the field giving way gives width, not height: the field glides as far as the page moved', () => {
      layoutTop = 700;
      const view = render(<Footer />);
      const footer = view.getByTestId('footer');
      const row = document.createElement('div');
      row.style.display = 'flex';
      row.style.flexDirection = 'row';
      const basket = document.createElement('div');
      basket.setAttribute('data-keyboard-hides', '');
      let basketHeight = 58;
      Object.defineProperty(basket, 'offsetHeight', { get: () => basketHeight });
      row.appendChild(basket);
      footer.appendChild(row);
      layoutListener?.({ ...CLOSED });
      (
        animate.mock.results.at(-1)?.value as { onfinish: (() => void) | null } | undefined
      )?.onfinish?.();
      animate.mockClear();
      // The basket goes with the page height; the row keeps the field's height.
      keyboard = OPEN;
      basketHeight = 0;
      layoutTop = 450;
      layoutListener?.(OPEN);
      expect(lastGlide().frames.map((frame) => frame.transform)).toEqual([
        'translateY(250px)',
        'translateY(250px)',
        'translateY(0px)',
      ]);
    });

    it('spec 0175, AC-004: the room below back while it still sinks, it goes on from where the clock has it, in the time left', () => {
      const now = vi.spyOn(performance, 'now').mockReturnValue(5000);
      const { view, footer } = onList();
      layoutTop = 700;
      layoutListener?.(CLOSED);
      // WebKit drew no frame meanwhile: the running glide's own time says nothing (spec 0175).
      const running = animate.mock.results.at(-1)?.value as { currentTime: number };
      running.currentTime = 0;
      now.mockReturnValue(5100);
      footer.parentElement?.removeAttribute('data-keyboard-room');
      keyboard = CLOSED;
      layoutTop = 636;
      view.rerender(<Footer />);
      // At 64 of 120 ms the curve stands at 0.69: drawn at 700 − 250 + 0.69 × 186 ≈ 577, now 59
      // above its new place, for the 56 ms left.
      const [first, last] = lastGlide().frames;
      expect(last).toMatchObject({ transform: 'translateY(0px)' });
      const from = Number(/-?[\d.]+/.exec(String(first?.transform))?.[0]);
      expect(from).toBeGreaterThan(-66);
      expect(from).toBeLessThan(-52);
      expect(lastGlide().timing).toMatchObject({
        duration: 56,
        easing: 'cubic-bezier(0, 0, 0.58, 1)',
      });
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
