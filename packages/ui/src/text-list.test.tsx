import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Text } from './primitives';
import { TextList } from './text-list';

// Spec 0214, REQ-009 (Y14-07): a list in an answer of the agent is a list for screen readers too.

describe('TextList (spec 0214, REQ-009)', () => {
  it('AC-021: a bullet list is a list of items; the bullet itself is not read', () => {
    render(
      <TextList
        items={[{ content: <Text>Di, 22.12.</Text> }, { content: <Text>Mi, 23.12.</Text> }]}
        testID="days"
      />,
    );
    const list = screen.getByRole('list');
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]?.textContent).toContain('Di, 22.12.');
    expect(screen.getAllByText('•')[0]?.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it('AC-021: a nested list keeps its level inside its item; numbers stay readable', () => {
    render(
      <TextList
        items={[
          {
            marker: '1.',
            content: (
              <TextList items={[{ content: <Text>Vormittag: Eislaufen</Text> }]} testID="inner" />
            ),
          },
        ]}
        testID="outer"
      />,
    );
    const [outer, inner] = screen.getAllByRole('list');
    expect(outer?.getAttribute('data-testid')).toBe('outer');
    const item = within(outer!).getAllByRole('listitem')[0]!;
    expect(item.contains(inner!)).toBe(true);
    expect(within(inner!).getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByText('1.').closest('[aria-hidden="true"]')).toBeNull();
  });
});
