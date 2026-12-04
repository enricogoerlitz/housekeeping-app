import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CodeBlock, TextTable } from './text-table';

describe('TextTable (spec 0075, AC-047)', () => {
  it('AC-047: reads as a table with a head, rows and cells', () => {
    render(
      <TextTable
        columns={[
          { head: 'Tag', align: 'left', short: true },
          { head: 'Gericht', align: 'left', short: false },
          { head: 'Menge', align: 'right', short: true },
        ]}
        rows={[
          ['Mo', 'Linsen-Dal', '300 g'],
          ['Di', 'Reste', '–'],
        ]}
        testID="plan"
      />,
    );
    const table = within(screen.getByRole('table'));
    expect(table.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'Tag',
      'Gericht',
      'Menge',
    ]);
    expect(table.getAllByRole('row')).toHaveLength(3);
    expect(table.getAllByRole('cell')).toHaveLength(6);
    const amount = getComputedStyle(screen.getByText('300 g'));
    expect(amount.textAlign).toBe('right');
    // A short column stays on one line; the long one may break.
    expect(amount.whiteSpace).toBe('nowrap');
    expect(getComputedStyle(screen.getByText('Linsen-Dal')).whiteSpace).not.toBe('nowrap');
  });

  it('AC-047: scrolls sideways inside itself', () => {
    render(
      <TextTable
        columns={[{ head: 'A', align: 'left', short: true }]}
        rows={[['1']]}
        testID="plan"
      />,
    );
    const scroller = screen.getByTestId('plan-scroll');
    expect(scroller.contains(screen.getByRole('table'))).toBe(true);
    expect(getComputedStyle(scroller).overflowX).toBe('auto');
  });
});

describe('CodeBlock (spec 0075, AC-046)', () => {
  it('AC-046: keeps the lines and spaces of its text', () => {
    render(<CodeBlock text={'Möhren 3\nFeta   200 g'} testID="code" />);
    expect(screen.getByTestId('code').textContent).toBe('Möhren 3\nFeta   200 g');
  });
});
