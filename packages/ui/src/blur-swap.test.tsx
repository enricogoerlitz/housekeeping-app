import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BlurSwap } from './blur-swap';
import { Text } from './primitives';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const show = (value: string) => (
  <BlurSwap value={value}>
    {(text, current) => <Text testID={current ? 'day' : undefined}>{text}</Text>}
  </BlurSwap>
);

/** The animation class react-native-web gives a node with keyframes, if any. */
const animated = (node: Element) =>
  Array.from(node.closest('[data-swap]')?.classList ?? []).some((name) =>
    name.startsWith('r-animationKeyframes'),
  );

describe('BlurSwap (spec 0086, REQ-004)', () => {
  it('the first value stands at once, no animation on load', () => {
    render(show('Sa., 5. Dez.'));
    const day = screen.getByTestId('day');
    expect(day.textContent).toBe('Sa., 5. Dez.');
    expect(animated(day)).toBe(false);
  });

  it('AC-010: a new value comes in while the old one blurs out, then the old one is gone', () => {
    const { rerender } = render(show('Sa., 5. Dez.'));
    rerender(show('So., 6. Dez.'));
    const day = screen.getByTestId('day');
    expect(day.textContent).toBe('So., 6. Dez.');
    expect(animated(day)).toBe(true);
    // The old value is still there for its blur, hidden from screen readers and taps.
    const old = screen.getByText('Sa., 5. Dez.').closest('[data-swap]') as HTMLElement;
    expect(old.getAttribute('aria-hidden')).toBe('true');
    expect(animated(old)).toBe(true);
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(screen.queryByText('Sa., 5. Dez.')).toBeNull();
    expect(screen.getByTestId('day').textContent).toBe('So., 6. Dez.');
  });

  it('AC-011: a quick second change keeps only the newest value and the one before', () => {
    const { rerender } = render(show('Sa., 5. Dez.'));
    rerender(show('So., 6. Dez.'));
    rerender(show('Mo., 7. Dez.'));
    expect(screen.getByTestId('day').textContent).toBe('Mo., 7. Dez.');
    expect(screen.queryByText('Sa., 5. Dez.')).toBeNull();
    expect(screen.getByText('So., 6. Dez.')).toBeTruthy();
  });

  it('the same value again changes nothing', () => {
    const { rerender } = render(show('Sa., 5. Dez.'));
    rerender(show('Sa., 5. Dez.'));
    expect(screen.getAllByText('Sa., 5. Dez.')).toHaveLength(1);
    expect(animated(screen.getByTestId('day'))).toBe(false);
  });
});
