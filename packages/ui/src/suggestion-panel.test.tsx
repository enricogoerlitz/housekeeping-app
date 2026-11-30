import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { SuggestionPanel } from './suggestion-panel';

const items = [
  { key: 'a', label: 'küche:', hint: 'Küche' },
  { key: 'b', label: 'Küche: Deutsch' },
];

describe('SuggestionPanel (spec 0070, AC-039)', () => {
  it('AC-039: lists the suggestions under the field; a click picks one', () => {
    const onPick = vi.fn();
    render(<SuggestionPanel items={items} active={1} onPick={onPick} testID="words" />);
    expect(screen.getByRole('listbox', { name: 'Vorschläge' })).toBeTruthy();
    expect(screen.getByText('Küche')).toBeTruthy();
    const second = screen.getByRole('option', { name: 'Küche: Deutsch' });
    expect(second.getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('option', { name: 'küche: Küche' }));
    expect(onPick).toHaveBeenCalledWith(0);
  });

  it('AC-039: without suggestions nothing shows', () => {
    render(<SuggestionPanel items={[]} active={0} onPick={vi.fn()} testID="words" />);
    expect(screen.queryByTestId('words')).toBeNull();
  });

  it('AC-039 (Preview 30.11.): many suggestions scroll inside a panel of limited height', () => {
    const many = Array.from({ length: 40 }, (_, index) => ({
      key: `k${index}`,
      label: `Küche: ${index}`,
    }));
    render(
      <SuggestionPanel items={many} active={0} onPick={vi.fn()} maxHeight={220} testID="words" />,
    );
    const scroller = screen.getByTestId('words-scroll');
    expect(scroller.style.maxHeight).toBe('220px');
    expect(screen.getAllByRole('option')).toHaveLength(40);
  });
});
