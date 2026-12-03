import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { pointer } from '../test/setup';
import { Chip, FOCUS_RING_ROOM } from './controls';
import { Text } from './primitives';
import { pageOffset } from './scroll-fade';
import { ScrollRow } from './scroll-row';

describe('ScrollRow (spec 0019, AC-005)', () => {
  it('shows its items in order', () => {
    render(
      <ScrollRow testID="chips" gap={4}>
        <Text>Alle</Text>
        <Text>Vegan</Text>
        <Text>Schnell</Text>
      </ScrollRow>,
    );
    const row = screen.getByTestId('chips');
    expect(row.textContent).toBe('AlleVeganSchnell');
  });

  it('AC-005: leaves room for the focus ring around the items without moving the row', () => {
    render(
      <ScrollRow testID="chips" contentStyle={{ paddingHorizontal: 16 }}>
        <Text>Alle</Text>
      </ScrollRow>,
    );
    const row = screen.getByTestId('chips');
    const content = row.firstElementChild as HTMLElement;
    expect(row.style.margin).toBe(`-${FOCUS_RING_ROOM}px`);
    expect(content.style.paddingTop).toBe(`${FOCUS_RING_ROOM}px`);
    expect(content.style.paddingLeft).toBe('16px');
  });
});

describe('ScrollRow: a chosen chip stands whole (iPhone click-through, review 0004, iN-08)', () => {
  function Row(props: { selected: boolean }) {
    return (
      <ScrollRow testID="chips">
        <Chip label="Lange nicht gekocht" onPress={() => undefined} testID="long" />
        <Chip
          label="Unfertig (4)"
          selected={props.selected}
          onPress={() => undefined}
          testID="unfinished"
        />
      </ScrollRow>
    );
  }

  function box(node: Element, left: number, width: number) {
    node.getBoundingClientRect = () => ({ left, right: left + width, width }) as DOMRect;
  }

  it('the last chip, half under the fade, scrolls in whole once it is chosen', () => {
    const { rerender } = render(<Row selected={false} />);
    const row = screen.getByTestId('chips');
    const scrollTo = vi.fn();
    Object.assign(row, { scrollTo });
    Object.defineProperty(row, 'scrollWidth', { configurable: true, value: 500 });
    Object.defineProperty(row, 'clientWidth', { configurable: true, value: 300 });
    box(row, 0, 300);
    box(screen.getByTestId('unfinished'), 380, 100);
    expect(scrollTo).not.toHaveBeenCalled();
    rerender(<Row selected />);
    // The ScrollView's own call (react-native-web puts it on the element): `x`, not the DOM's
    // `left`, which it read as 0 and rolled the row back to its start (review 03.12., iN-08).
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ x: 200 }));
    expect(scrollTo).not.toHaveBeenCalledWith(expect.objectContaining({ left: 200 }));
  });
});

describe('ScrollRow: arrows for the mouse (spec 0075, AC-061)', () => {
  type LayoutNode = Element & {
    __reactLayoutHandler?: (event: {
      nativeEvent: { layout: { x: number; y: number; width: number; height: number } };
    }) => void;
  };
  const layout = (node: Element, width: number) =>
    act(() => {
      (node as LayoutNode).__reactLayoutHandler?.({
        nativeEvent: { layout: { x: 0, y: 0, width, height: 200 } },
      });
    });
  const ARROWS = { previous: 'Vorige Vorschläge', next: 'Weitere Vorschläge' };

  function Cards() {
    return (
      <ScrollRow testID="cards" arrows={ARROWS}>
        <Text>Trattoria</Text>
        <Text>Kletterwald</Text>
        <Text>Café</Text>
      </ScrollRow>
    );
  }

  afterEach(() => {
    pointer.fine = false;
  });

  it('with a mouse a row wider than its frame shows "weiter"; it scrolls by most of a frame', () => {
    pointer.fine = true;
    render(<Cards />);
    const row = screen.getByTestId('cards');
    const scrollTo = vi.fn();
    Object.assign(row, { scrollTo });
    layout(row, 600);
    layout(row.firstElementChild as Element, 930);
    expect(screen.queryByRole('button', { name: 'Vorige Vorschläge' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Weitere Vorschläge' }));
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ x: 330 }));
    Object.defineProperty(row, 'scrollLeft', { configurable: true, value: 330 });
    act(() => {
      fireEvent.scroll(row);
    });
    expect(screen.getByRole('button', { name: 'Vorige Vorschläge' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Weitere Vorschläge' })).toBeNull();
  });

  it('by touch there are none', () => {
    render(<Cards />);
    const row = screen.getByTestId('cards');
    layout(row, 600);
    layout(row.firstElementChild as Element, 930);
    expect(screen.queryByRole('button', { name: 'Weitere Vorschläge' })).toBeNull();
  });
});

describe('pageOffset', () => {
  it('goes most of a frame on, never past either end', () => {
    expect(pageOffset({ offset: 0, content: 930, view: 600 }, 1)).toBe(330);
    expect(pageOffset({ offset: 0, content: 2000, view: 600 }, 1)).toBe(480);
    expect(pageOffset({ offset: 480, content: 2000, view: 600 }, -1)).toBe(0);
  });
});
