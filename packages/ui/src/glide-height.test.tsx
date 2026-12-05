import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { reducedMotion } from '../test/mocks/reanimated';
import { GlideHeight } from './glide-height';
import { Text } from './primitives';

type LayoutNode = HTMLElement & {
  __reactLayoutHandler?: (event: {
    nativeEvent: { layout: { x: number; y: number; width: number; height: number } };
  }) => void;
};

/** The size the browser reports to react-native-web's onLayout for the content. */
function measure(height: number) {
  const outer = screen.getByTestId('line');
  act(() => {
    (outer.firstElementChild as LayoutNode).__reactLayoutHandler?.({
      nativeEvent: { layout: { x: 0, y: 0, width: 390, height } },
    });
  });
}

afterEach(() => {
  vi.useRealTimers();
});

describe('GlideHeight (spec 0089, REQ-005)', () => {
  it('AC-014: once the page stood a moment, a change of height glides', () => {
    vi.useFakeTimers();
    render(
      <GlideHeight testID="line">
        <Text>5 Abende frei</Text>
      </GlideHeight>,
    );
    const outer = screen.getByTestId('line');
    // Building up: the height follows at once.
    expect(outer.style.transitionProperty).toBe('');
    measure(28);
    expect(outer.style.height).toBe('28px');
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(outer.style.transitionProperty).toBe('height');
    measure(0);
    expect(outer.style.height).toBe('0px');
  });

  it('with reduced motion it changes at once', () => {
    vi.useFakeTimers();
    reducedMotion.value = true;
    render(
      <GlideHeight testID="line">
        <Text>5 Abende frei</Text>
      </GlideHeight>,
    );
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(screen.getByTestId('line').style.transitionProperty).toBe('');
  });
});
