import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { pointer } from '../test/setup';
import { Menu } from './choice';
import { IconButton } from './controls';
import { KindLine } from './display';
import { Sheet } from './overlay';
import { TOOLTIP_DELAY } from './tooltip';

const LONG = 'Bouldern (Power vs. Balance) · 18:00';

/** jsdom lays nothing out: the title reports the sizes of a cut off or a fitting text. */
function sizeTitle(cut: boolean) {
  const title = screen.getByText(LONG);
  Object.defineProperty(title, 'scrollWidth', { configurable: true, value: cut ? 220 : 100 });
  Object.defineProperty(title, 'clientWidth', { configurable: true, value: 100 });
  return title;
}

function hover(testID: string) {
  fireEvent.pointerEnter(screen.getByTestId(testID), { pointerType: 'mouse' });
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('Tooltip in a window', () => {
  it('spec 0238: the name of a symbol stands before the window, not behind it', () => {
    pointer.fine = true;
    render(
      <Sheet visible size="m" title="Eintrag" onClose={() => undefined}>
        <IconButton icon="paperclip" label="PDF hinzufügen" testID="clip" />
      </Sheet>,
    );
    hover('clip');
    act(() => vi.advanceTimersByTime(TOOLTIP_DELAY));
    // The window's layer: the outermost element beside the tooltip that holds the button.
    let layer: Element = screen.getByTestId('clip');
    const heights: number[] = [];
    while (layer.parentElement && layer !== document.body) {
      heights.push(Number(getComputedStyle(layer).zIndex) || 0);
      layer = layer.parentElement;
    }
    const tooltip = Number(getComputedStyle(screen.getByTestId('clip-tooltip')).zIndex);
    expect(Math.max(...heights)).toBeGreaterThan(1000);
    expect(tooltip).toBeGreaterThan(Math.max(...heights));
  });
});

describe('Tooltip on a calendar line (spec 0035, REQ-005)', () => {
  it('AC-011: a cut off line shows the whole text after the mouse rests 500 ms', () => {
    pointer.fine = true;
    render(<KindLine kind="activity" title={LONG} tooltip={`Aktivität: ${LONG}`} testID="line" />);
    sizeTitle(true);
    hover('line');
    act(() => vi.advanceTimersByTime(TOOLTIP_DELAY - 1));
    expect(screen.queryByTestId('line-tooltip')).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByTestId('line-tooltip').textContent).toBe(`Aktivität: ${LONG}`);
    expect(screen.getByRole('tooltip')).toBeTruthy();
    fireEvent.pointerLeave(screen.getByTestId('line'), { pointerType: 'mouse' });
    expect(screen.queryByTestId('line-tooltip')).toBeNull();
  });

  it('AC-012: a line that fits shows no tooltip', () => {
    pointer.fine = true;
    render(<KindLine kind="activity" title={LONG} tooltip={`Aktivität: ${LONG}`} testID="line" />);
    sizeTitle(false);
    hover('line');
    act(() => vi.advanceTimersByTime(TOOLTIP_DELAY * 2));
    expect(screen.queryByTestId('line-tooltip')).toBeNull();
  });

  it('spec 0071 AC-008: a line with a Notiz shows the symbol and, fitting or not, the Notiz on hover', () => {
    pointer.fine = true;
    render(
      <KindLine
        kind="activity"
        title={LONG}
        tooltip={`Aktivität: ${LONG}`}
        note="Schuhe leihen"
        testID="line"
      />,
    );
    sizeTitle(false);
    expect(screen.getByTestId('line-note')).toBeTruthy();
    hover('line');
    act(() => vi.advanceTimersByTime(TOOLTIP_DELAY));
    expect(screen.getByTestId('line-tooltip').textContent).toBe(
      `Aktivität: ${LONG}\nNotiz: Schuhe leihen`,
    );
  });

  it('spec 0096 REQ-003: a rendered Notiz stands in the tooltip under "Notiz", not as plain text', () => {
    pointer.fine = true;
    render(
      <KindLine
        kind="activity"
        title={LONG}
        tooltip={`Aktivität: ${LONG}`}
        note="**Tisch 4**"
        noteView={<strong data-testid="rendered">Tisch 4</strong>}
        testID="line"
      />,
    );
    sizeTitle(false);
    hover('line');
    act(() => vi.advanceTimersByTime(TOOLTIP_DELAY));
    const tooltip = screen.getByTestId('line-tooltip');
    expect(tooltip.textContent).toBe(`Aktivität: ${LONG}NotizTisch 4`);
    expect(screen.getByTestId('rendered')).toBeTruthy();
  });

  it('spec 0080 REQ-003: a line with more to say says it on hover, fitting or not', () => {
    pointer.fine = true;
    render(
      <KindLine kind="chore" title={LONG} hoverText="Verschoben von Fr 11.12." testID="line" />,
    );
    sizeTitle(false);
    expect(screen.queryByTestId('line-note')).toBeNull();
    hover('line');
    act(() => vi.advanceTimersByTime(TOOLTIP_DELAY));
    expect(screen.getByTestId('line-tooltip').textContent).toBe(
      `${LONG}\nVerschoben von Fr 11.12.`,
    );
  });

  it('spec 0071 AC-009: a line without a Notiz has no symbol', () => {
    render(<KindLine kind="activity" title={LONG} testID="line" />);
    expect(screen.queryByTestId('line-note')).toBeNull();
  });

  it('AC-013: with a finger there is no tooltip', () => {
    render(<KindLine kind="activity" title={LONG} tooltip={`Aktivität: ${LONG}`} testID="line" />);
    sizeTitle(true);
    hover('line');
    act(() => vi.advanceTimersByTime(TOOLTIP_DELAY * 2));
    expect(screen.queryByTestId('line-tooltip')).toBeNull();
  });

  it('a press hides it, so it never covers what opens', () => {
    pointer.fine = true;
    render(
      <KindLine
        kind="activity"
        title={LONG}
        tooltip={`Aktivität: ${LONG}`}
        onPress={() => {}}
        testID="line"
      />,
    );
    sizeTitle(true);
    hover('line');
    act(() => vi.advanceTimersByTime(TOOLTIP_DELAY));
    expect(screen.getByTestId('line-tooltip')).toBeTruthy();
    fireEvent.pointerDown(screen.getByTestId('line'), { pointerType: 'mouse' });
    expect(screen.queryByTestId('line-tooltip')).toBeNull();
  });
});

describe('icon buttons on the desktop (spec 0194, REQ-016, D11-03)', () => {
  it('AC-029: a resting mouse shows the button’s name as a tooltip', () => {
    pointer.fine = true;
    render(<IconButton icon="pencil" label="Bearbeiten" onPress={() => undefined} testID="edit" />);
    hover('edit');
    act(() => vi.advanceTimersByTime(TOOLTIP_DELAY));
    expect(screen.getByTestId('edit-tooltip').textContent).toBe('Bearbeiten');
  });

  it('AC-029: also the „…“ of a menu shows its name', () => {
    pointer.fine = true;
    render(
      <Menu
        trigger="icon"
        label="Mehr"
        accessibilityLabel="Mehr zur Einkaufsliste"
        options={[{ value: 'clear', label: 'Liste leeren' }]}
        onChange={() => undefined}
        testID="list-more"
      />,
    );
    hover('list-more');
    act(() => vi.advanceTimersByTime(TOOLTIP_DELAY));
    expect(screen.getByTestId('list-more-tooltip').textContent).toBe('Mehr zur Einkaufsliste');
  });

  it('AC-029: never with a finger', () => {
    render(<IconButton icon="pencil" label="Bearbeiten" onPress={() => undefined} testID="edit" />);
    hover('edit');
    act(() => vi.advanceTimersByTime(TOOLTIP_DELAY));
    expect(screen.queryByTestId('edit-tooltip')).toBeNull();
  });
});
