import { render } from '@testing-library/react';
import { View } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { reducedMotion } from '../test/mocks/reanimated';
import { keyboardGlideStep, useKeyboardGlide } from './keyboard-glide';
import type { KeyboardState } from './keyboard-state';

// Spec 0075, Nachtrag 04.12.2026 (REQ-022): the agent's floating field rises and sinks with the
// iPhone keyboard instead of jumping to its place before the keyboard comes.

const CLOSED: KeyboardState = { open: false, inset: 0, visibleHeight: 714 };
const EXPECTED: KeyboardState = { open: true, inset: 330, visibleHeight: 384, expected: true };
const OPEN: KeyboardState = { open: true, inset: 330, visibleHeight: 384 };

let keyboard: KeyboardState = CLOSED;
vi.mock('./keyboard', () => ({ useKeyboard: () => keyboard }));

describe('keyboardGlideStep', () => {
  it('AC-069: holds while the keyboard is only expected, glides as it comes and as it goes', () => {
    expect(keyboardGlideStep(CLOSED, EXPECTED, false)).toBe('hold');
    expect(keyboardGlideStep(EXPECTED, OPEN, false)).toBe('glide');
    expect(keyboardGlideStep(OPEN, CLOSED, false)).toBe('glide');
    // Shown without being expected (a focus of the app): it glides at once.
    expect(keyboardGlideStep(CLOSED, OPEN, false)).toBe('glide');
  });

  it('AC-069: a keyboard that never came, a taller one, and reduced motion just follow', () => {
    expect(keyboardGlideStep(EXPECTED, CLOSED, false)).toBe('glide');
    expect(keyboardGlideStep(OPEN, { ...OPEN, inset: 370, visibleHeight: 344 }, false)).toBe(
      'follow',
    );
    expect(keyboardGlideStep(CLOSED, EXPECTED, true)).toBe('follow');
    expect(keyboardGlideStep(EXPECTED, OPEN, true)).toBe('follow');
  });
});

describe('useKeyboardGlide', () => {
  /** Where the layout puts the field: at the bottom without keyboard, above it with one. */
  let layoutTop = 636;
  const animate = vi.fn();
  beforeEach(() => {
    keyboard = CLOSED;
    layoutTop = 636;
    animate.mockReset().mockReturnValue({ cancel: vi.fn(), onfinish: null });
    HTMLElement.prototype.animate = animate as unknown as HTMLElement['animate'];
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      () => ({ top: layoutTop }) as DOMRect,
    );
  });
  afterEach(() => {
    reducedMotion.value = false;
    vi.restoreAllMocks();
  });

  function Footer() {
    const glide = useKeyboardGlide();
    return <View ref={glide} testID="footer" />;
  }

  it('AC-069: stays where it was until the keyboard moves, then glides up with it', () => {
    const view = render(<Footer />);
    const footer = view.getByTestId('footer');
    keyboard = EXPECTED;
    layoutTop = 320;
    view.rerender(<Footer />);
    expect(footer.style.transform).toBe('translateY(316px)');
    expect(animate).not.toHaveBeenCalled();
    // Another render while it waits keeps it there.
    view.rerender(<Footer />);
    expect(footer.style.transform).toBe('translateY(316px)');
    keyboard = OPEN;
    view.rerender(<Footer />);
    expect(animate).toHaveBeenCalledTimes(1);
    const [frames, timing] = animate.mock.calls[0] as [Keyframe[], KeyframeAnimationOptions];
    expect(frames).toEqual([{ transform: 'translateY(316px)' }, { transform: 'translateY(0)' }]);
    expect(timing.duration).toBe(250);
  });

  it('spec 0091, AC-008: the cursor is see-through while the field holds and glides, and shows once it is home (U-28)', () => {
    const view = render(<Footer />);
    const footer = view.getByTestId('footer');
    keyboard = EXPECTED;
    layoutTop = 320;
    view.rerender(<Footer />);
    expect(footer.style.caretColor).toBe('transparent');
    keyboard = OPEN;
    view.rerender(<Footer />);
    expect(footer.style.caretColor).toBe('transparent');
    const glide = animate.mock.results[0]?.value as { onfinish: (() => void) | null };
    glide.onfinish?.();
    expect(footer.style.caretColor).toBe('');
  });

  it('AC-069: glides down with the keyboard going', () => {
    keyboard = OPEN;
    layoutTop = 320;
    const view = render(<Footer />);
    keyboard = CLOSED;
    layoutTop = 636;
    view.rerender(<Footer />);
    const [frames] = animate.mock.calls[0] as [Keyframe[]];
    expect(frames[0]).toEqual({ transform: 'translateY(-316px)' });
  });

  it('AC-069: with reduced motion it stands where the layout puts it at once', () => {
    reducedMotion.value = true;
    const view = render(<Footer />);
    keyboard = EXPECTED;
    layoutTop = 320;
    view.rerender(<Footer />);
    keyboard = OPEN;
    view.rerender(<Footer />);
    expect(view.getByTestId('footer').style.transform).toBe('');
    expect(animate).not.toHaveBeenCalled();
  });
});
