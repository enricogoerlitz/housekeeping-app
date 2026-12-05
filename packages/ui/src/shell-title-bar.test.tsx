import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Button } from './controls';
import { ScreenHeader } from './shell';

// Spec 0088, REQ-006 (U-34): a page's bar with many buttons (the recipe editor's "Abbrechen" and
// "Speichern") put its title on a line of its own below them; the bar grew and the page moved
// when the editor opened. The title keeps the row: shrunk to fit, else cut with "…".
vi.mock('./title-fit', async (original) => ({
  ...(await original<typeof import('./title-fit')>()),
  // As if the buttons left the title too little room.
  titleOnOwnLine: () => true,
}));

function setWindow(width: number, height: number) {
  const root = document.documentElement;
  Object.defineProperty(root, 'clientWidth', { configurable: true, value: width });
  Object.defineProperty(root, 'clientHeight', { configurable: true, value: height });
  act(() => {
    window.dispatchEvent(new Event('resize'));
  });
}

describe('the bar of a page with its title on scroll (spec 0088, REQ-006)', () => {
  afterEach(cleanup);

  it('AC-013: keeps a title the buttons leave little room in their row, on one line', () => {
    setWindow(1280, 800);
    render(
      <ScreenHeader
        title="Nudelsalat mit Pesto und Rucola"
        titleOnScroll
        onBack={() => undefined}
        backLabel="Grillabend"
        right={
          <>
            <Button label="Abbrechen" onPress={() => undefined} />
            <Button label="Speichern" onPress={() => undefined} />
          </>
        }
      />,
    );
    const title = screen.getByRole('heading', { name: 'Nudelsalat mit Pesto und Rucola' });
    let row: HTMLElement | null = title.parentElement;
    while (row && !row.contains(screen.getByRole('button', { name: 'Zurück: Grillabend' })))
      row = row.parentElement;
    // The first ancestor holding "‹ Grillabend" also holds the buttons: one row, no second line.
    expect(row?.contains(screen.getByRole('button', { name: 'Speichern' }))).toBe(true);
    expect(row?.children).toHaveLength(3);
  });
});
