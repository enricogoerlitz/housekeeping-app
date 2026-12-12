import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { InlineField } from './controls';

describe('InlineField (spec 0161, REQ-004, REQ-005)', () => {
  it('saves the typed text on leaving the field, never while typing', () => {
    const onCommit = vi.fn();
    render(<InlineField value="" onCommit={onCommit} accessibilityLabel="Notiz zu Gelb" />);
    const field = screen.getByLabelText('Notiz zu Gelb');
    fireEvent.change(field, { target: { value: 'Überhang' } });
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.blur(field);
    expect(onCommit).toHaveBeenCalledWith('Überhang');
  });

  it('an unchanged field saves nothing; a refused value shows the stored one again', () => {
    const onCommit = vi.fn();
    const { rerender } = render(
      <InlineField value="240" onCommit={onCommit} accessibilityLabel="Watt" keyboard="number" />,
    );
    const field = screen.getByLabelText('Watt') as HTMLInputElement;
    fireEvent.focus(field);
    fireEvent.blur(field);
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: 'abc' } });
    fireEvent.blur(field);
    expect(onCommit).toHaveBeenCalledWith('abc');
    rerender(
      <InlineField value="240" onCommit={onCommit} accessibilityLabel="Watt" keyboard="number" />,
    );
    expect(field.value).toBe('240');
  });

  it('read-only fields cannot be typed in', () => {
    render(<InlineField value="x" onCommit={vi.fn()} accessibilityLabel="Ziel" editable={false} />);
    expect((screen.getByLabelText('Ziel') as HTMLInputElement).readOnly).toBe(true);
  });
});

describe('InlineField Escape (spec 0161, Enrico 12.12.)', () => {
  it('Escape drops the typed text and saves nothing', () => {
    const onCommit = vi.fn();
    const onCancel = vi.fn();
    render(
      <InlineField
        value="alt"
        onCommit={onCommit}
        onCancel={onCancel}
        accessibilityLabel="Notiz"
      />,
    );
    const field = screen.getByLabelText('Notiz') as HTMLInputElement;
    fireEvent.change(field, { target: { value: 'neu' } });
    fireEvent.keyDown(field, { key: 'Escape' });
    fireEvent.blur(field);
    expect(onCancel).toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
    expect(field.value).toBe('alt');
  });
});
