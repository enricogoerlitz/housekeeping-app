import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { FoldGroup, type FoldGroupProps } from './fold-group';
import { Text } from './primitives';

function group(props: Partial<FoldGroupProps> = {}) {
  return (
    <FoldGroup
      title="Desserts"
      note="3 Zutaten"
      level={1}
      expanded
      onToggle={() => undefined}
      expandedLabel="aufgeklappt"
      collapsedLabel="zugeklappt"
      testID="desserts"
      {...props}
    >
      <Text>Mehl</Text>
    </FoldGroup>
  );
}

describe('FoldGroup (spec 0077, REQ-002)', () => {
  it('AC-004: open it shows its content, closed only its name and „3 Zutaten“', () => {
    const { rerender } = render(group());
    const header = screen.getByRole('button', { name: 'Desserts, 3 Zutaten' });
    expect(header.textContent).toBe('Desserts');
    expect(header.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByTestId('desserts-body').textContent).toBe('Mehl');
    rerender(group({ expanded: false }));
    expect(header.textContent).toBe('Desserts3 Zutaten');
    expect(header.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Mehl')).toBeNull();
  });

  it('a tap on the name asks to fold; it keeps no state of its own', () => {
    const onToggle = vi.fn();
    render(group({ onToggle }));
    fireEvent.click(screen.getByTestId('desserts-toggle'));
    expect(onToggle).toHaveBeenCalledOnce();
    expect(screen.getByText('Mehl')).toBeTruthy();
  });

  it('the name stays a heading; a button beside it is not part of the toggle', () => {
    const onToggle = vi.fn();
    const onAction = vi.fn();
    render(group({ onToggle, action: <button onClick={onAction}>Mehr</button> }));
    expect(screen.getByRole('heading').textContent).toBe('Desserts');
    fireEvent.click(screen.getByText('Mehr'));
    expect(onAction).toHaveBeenCalledOnce();
    expect(onToggle).not.toHaveBeenCalled();
  });

  it('REQ-002: every level below the first is indented', () => {
    const indent = (level: FoldGroupProps['level']) => {
      const { unmount } = render(group({ level }));
      const style = getComputedStyle(screen.getByTestId('desserts')).marginLeft;
      unmount();
      return Number.parseFloat(style) || 0;
    };
    expect(indent(1)).toBe(0);
    expect(indent(2)).toBeGreaterThan(0);
    expect(indent(3)).toBe(indent(2));
  });
});
