import { act, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Text } from './primitives';
import { Arriving, useArrival, type Arrival } from './tab-arrival';

describe('Arriving (spec 0089, REQ-001)', () => {
  it('AC-001: what names the shown tab shows the target once a swipe names it, and only it draws again', () => {
    let arrival: Arrival | undefined;
    let pages = 0;
    let parts = 0;
    function Page(props: { shown: string }) {
      pages += 1;
      const own = useArrival(props.shown);
      arrival = own;
      return (
        <Arriving arrival={own} shown={props.shown}>
          {(day) => {
            parts += 1;
            return <Text testID="title">{day}</Text>;
          }}
        </Arriving>
      );
    }
    const { rerender } = render(<Page shown="Sa" />);
    expect(screen.getByTestId('title').textContent).toBe('Sa');
    act(() => arrival?.set('Sa', 'So'));
    expect(screen.getByTestId('title').textContent).toBe('So');
    expect(pages).toBe(1);
    expect(parts).toBe(2);
    // The new day shows: it stays.
    rerender(<Page shown="So" />);
    expect(screen.getByTestId('title').textContent).toBe('So');
  });

  it('a target named for another shown tab counts no more (a tap moved on meanwhile)', () => {
    let arrival: Arrival | undefined;
    function Page(props: { shown: string }) {
      const own = useArrival(props.shown);
      arrival = own;
      return (
        <Arriving arrival={own} shown={props.shown}>
          {(day) => <Text testID="title">{day}</Text>}
        </Arriving>
      );
    }
    const { rerender } = render(<Page shown="Sa" />);
    act(() => arrival?.set('Sa', 'So'));
    rerender(<Page shown="Mo" />);
    expect(screen.getByTestId('title').textContent).toBe('Mo');
  });

  it('AC-003: a target taken back shows the shown tab again', () => {
    let arrival: Arrival | undefined;
    function Page() {
      const own = useArrival('Sa');
      arrival = own;
      return (
        <Arriving arrival={own} shown="Sa">
          {(day) => <Text testID="title">{day}</Text>}
        </Arriving>
      );
    }
    render(<Page />);
    act(() => arrival?.set('Sa', 'So'));
    act(() => arrival?.set('Sa', undefined));
    expect(screen.getByTestId('title').textContent).toBe('Sa');
  });

  it('AC-026 (N-02): swiped on and tapped back to where the swipe began, the shown tab is named', () => {
    let arrival: Arrival | undefined;
    function Page(props: { shown: string }) {
      const own = useArrival(props.shown);
      arrival = own;
      return (
        <Arriving arrival={own} shown={props.shown}>
          {(day) => <Text testID="title">{day}</Text>}
        </Arriving>
      );
    }
    const { rerender } = render(<Page shown="Sa" />);
    act(() => arrival?.set('Sa', 'So'));
    rerender(<Page shown="So" />);
    rerender(<Page shown="Sa" />);
    expect(screen.getByTestId('title').textContent).toBe('Sa');
  });
});
