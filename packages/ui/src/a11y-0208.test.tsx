import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { pointer } from '../test/setup';
import { Chip, IconButton } from './controls';
import { revealOffset } from './scroll-fade';
import { ScrollRow } from './scroll-row';
import { TOOLTIP_DELAY } from './tooltip';

afterEach(() => {
  cleanup();
  pointer.fine = false;
});

describe('spec 0208 REQ-010 (Y13-04): Escape hides a tooltip', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('AC-019: Escape takes the tooltip away without the mouse moving, and nothing else', () => {
    pointer.fine = true;
    render(<IconButton icon="heart" label="Als Favorit markieren" testID="fav" />);
    fireEvent.pointerEnter(screen.getByTestId('fav'), { pointerType: 'mouse' });
    act(() => vi.advanceTimersByTime(TOOLTIP_DELAY));
    expect(screen.getByRole('tooltip').textContent).toBe('Als Favorit markieren');
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    act(() => {
      window.dispatchEvent(escape);
    });
    expect(screen.queryByRole('tooltip')).toBeNull();
    // A view or window behind it stays: this Escape was the tooltip's.
    expect(escape.defaultPrevented).toBe(true);
    // Resting on in place does not bring it back.
    act(() => vi.advanceTimersByTime(TOOLTIP_DELAY * 2));
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('AC-019: without a tooltip Escape is left to the others', () => {
    pointer.fine = true;
    render(<IconButton icon="heart" label="Als Favorit markieren" testID="fav" />);
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    window.dispatchEvent(escape);
    expect(escape.defaultPrevented).toBe(false);
  });
});

describe('spec 0208 REQ-009 (Y13-02): a chip with the focus stands whole, clear of the arrow', () => {
  type LayoutNode = Element & {
    __reactLayoutHandler?: (event: {
      nativeEvent: { layout: { x: number; y: number; width: number; height: number } };
    }) => void;
  };
  const layout = (node: Element, width: number) =>
    act(() => {
      (node as LayoutNode).__reactLayoutHandler?.({
        nativeEvent: { layout: { x: 0, y: 0, width, height: 40 } },
      });
    });
  const box = (node: Element, left: number, width: number) => {
    node.getBoundingClientRect = () => ({ left, right: left + width, width }) as DOMRect;
  };

  function Filters() {
    return (
      <ScrollRow testID="filters" arrows={{ previous: 'Vorige Filter', next: 'Weitere Filter' }}>
        <Chip label="A–Z" onPress={() => undefined} testID="az" />
        <Chip label="Ähnliche Namen (0)" onPress={() => undefined} testID="similar" />
      </ScrollRow>
    );
  }

  it("AC-017: a chip that takes the focus under the arrow scrolls in, the arrow's width clear", async () => {
    pointer.fine = true;
    render(<Filters />);
    const row = screen.getByTestId('filters');
    const scrollTo = vi.fn();
    Object.assign(row, { scrollTo });
    Object.defineProperty(row, 'scrollWidth', { configurable: true, value: 500 });
    Object.defineProperty(row, 'clientWidth', { configurable: true, value: 300 });
    layout(row, 300);
    layout(row.firstElementChild as Element, 500);
    box(row, 0, 300);
    const similar = screen.getByTestId('similar');
    box(similar, 220, 70);
    fireEvent.focusIn(similar);
    // A frame later, after the browser's own scroll to the focus.
    await act(() => new Promise<void>((done) => requestAnimationFrame(() => done())));
    // 290 + 48 (arrow and its edges) − 300; the fade alone would give 18.
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ x: 38 }));
  });

  it('AC-018: the arrows are no tab stop', () => {
    pointer.fine = true;
    render(<Filters />);
    const row = screen.getByTestId('filters');
    layout(row, 300);
    layout(row.firstElementChild as Element, 500);
    const next = screen.getByRole('button', { name: 'Weitere Filter' });
    expect(next.getAttribute('tabindex')).toBe('-1');
  });

  it('revealOffset keeps a wider margin when asked', () => {
    const at = { offset: 0, content: 500, view: 300 };
    expect(revealOffset(at, { start: 220, end: 290 })).toBe(18);
    expect(revealOffset(at, { start: 220, end: 290 }, 48)).toBe(38);
  });
});
