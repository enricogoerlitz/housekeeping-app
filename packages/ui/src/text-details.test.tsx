import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Text } from './primitives';
import { TextDetails } from './text-details';

function part() {
  return (
    <TextDetails
      summary={<Text>Das Geheimrezept</Text>}
      label="Das Geheimrezept"
      expandedLabel="aufgeklappt"
      collapsedLabel="zugeklappt"
      testID="part"
    >
      <Text>Viel Butter.</Text>
    </TextDetails>
  );
}

describe('TextDetails (spec 0075, REQ-025)', () => {
  it('AC-082: folded at first; its head is a button that says it is folded', () => {
    render(part());
    const head = screen.getByRole('button', { name: 'Das Geheimrezept' });
    expect(head.textContent).toBe('Das Geheimrezept');
    expect(head.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Viel Butter.')).toBeNull();
  });

  it('AC-082: a tap unfolds the content, another folds it again', () => {
    render(part());
    const head = screen.getByTestId('part-toggle');
    fireEvent.click(head);
    expect(head.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByTestId('part-body').textContent).toBe('Viel Butter.');
    fireEvent.click(head);
    expect(head.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('part-body')).toBeNull();
  });
});
