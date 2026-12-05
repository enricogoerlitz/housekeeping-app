import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Text } from './primitives';
import { SWAP_DIP, SwapFade } from './swap-fade';
import { useArrival, type Arrival } from './tab-arrival';

const opacityOf = (text: string) =>
  Number((screen.getByText(text).parentElement as HTMLElement).style.opacity);

/** A page with its day and its arrival; `arrival()` is the page's store once it rendered. */
function page() {
  let arrival: Arrival | undefined;
  function Day(props: { day: string; label: string }) {
    const own = useArrival(props.day);
    arrival = own;
    return (
      <SwapFade swapKey={props.day} arrival={own}>
        <Text>{props.label}</Text>
      </SwapFade>
    );
  }
  return { Day, arrival: () => arrival };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('SwapFade (spec 0089, REQ-002)', () => {
  it('AC-028 (U-04): the old day dims when the swipe names its target, the new one comes in dim and brightens', () => {
    vi.useFakeTimers();
    const { Day, arrival } = page();
    const { rerender } = render(<Day day="Sa" label="Samstag" />);
    expect(opacityOf('Samstag')).toBe(1);
    act(() => arrival()?.set('Sa', 'Sa+7'));
    expect(opacityOf('Samstag')).toBe(SWAP_DIP);
    rerender(<Day day="Sa+7" label="Samstag in einer Woche" />);
    // Never empty: it arrives as dim as the old one left.
    expect(opacityOf('Samstag in einer Woche')).toBe(SWAP_DIP);
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(opacityOf('Samstag in einer Woche')).toBe(1);
  });

  it('AC-027 (N-03): a day reached another way (a day swipe, a tap) shows at once', () => {
    vi.useFakeTimers();
    const { Day, arrival } = page();
    const { rerender } = render(<Day day="Sa" label="Samstag" />);
    act(() => arrival()?.set('Sa', 'Sa+7'));
    rerender(<Day day="Sa+7" label="Samstag in einer Woche" />);
    act(() => {
      vi.advanceTimersByTime(100);
    });
    rerender(<Day day="So+7" label="Sonntag" />);
    rerender(<Day day="Sa+7" label="Wieder Samstag" />);
    expect(opacityOf('Wieder Samstag')).toBe(1);
  });

  it('a swipe that does not go there after all brings the day back', () => {
    const { Day, arrival } = page();
    render(<Day day="Sa" label="Samstag" />);
    act(() => arrival()?.set('Sa', 'Sa+7'));
    act(() => arrival()?.set('Sa', undefined));
    expect(opacityOf('Samstag')).toBe(1);
  });
});
