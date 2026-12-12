import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { CellField } from './controls';

describe('CellField (spec 0148, REQ-005)', () => {
  it('AC-013: commits the typed text on leaving the field, only when it changed', () => {
    const commit = vi.fn();
    render(
      <CellField value="50" onCommit={commit} accessibilityLabel="Satz 2, kg" testID="cell" />,
    );
    const field = screen.getByTestId('cell') as HTMLInputElement;
    expect(field.value).toBe('50');
    expect(field.getAttribute('aria-label')).toBe('Satz 2, kg');
    fireEvent.focus(field);
    fireEvent.blur(field);
    expect(commit).not.toHaveBeenCalled();
    fireEvent.focus(field);
    fireEvent.change(field, { target: { value: '55' } });
    fireEvent.blur(field);
    expect(commit).toHaveBeenCalledWith('55');
  });

  it('AC-013: shows the stored value again after a refused entry, a new one from outside', () => {
    const noop = () => undefined;
    const { rerender } = render(
      <CellField value="50" onCommit={noop} accessibilityLabel="kg" testID="cell" />,
    );
    const field = screen.getByTestId('cell') as HTMLInputElement;
    fireEvent.focus(field);
    fireEvent.change(field, { target: { value: 'abc' } });
    fireEvent.blur(field);
    expect(field.value).toBe('50');
    rerender(<CellField value="52,5" onCommit={noop} accessibilityLabel="kg" testID="cell" />);
    expect(field.value).toBe('52,5');
  });

  it('spec 0033, REQ-005: no autofill from contacts, as every TextField', () => {
    render(<CellField value="8" onCommit={() => undefined} accessibilityLabel="Wdh." testID="c" />);
    const field = screen.getByTestId('c');
    expect(field.getAttribute('autocomplete')).toBe('off');
    expect(field.getAttribute('name')).toMatch(/^hksearch\d+$/);
  });

  it('spec 0149, AC-012, AC-013: a marked field looks different; leaving it unchanged confirms', () => {
    const commit = vi.fn();
    const confirm = vi.fn();
    const { rerender } = render(
      <CellField
        value="25"
        marked
        onCommit={commit}
        onConfirm={confirm}
        accessibilityLabel="Satz 4, kg"
        testID="cell"
      />,
    );
    const field = screen.getByTestId('cell') as HTMLInputElement;
    const markedBackground = field.style.backgroundColor;
    fireEvent.focus(field);
    fireEvent.blur(field);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(commit).not.toHaveBeenCalled();
    fireEvent.focus(field);
    fireEvent.change(field, { target: { value: '2,5' } });
    fireEvent.blur(field);
    expect(commit).toHaveBeenCalledWith('2,5');
    expect(confirm).toHaveBeenCalledTimes(1);
    rerender(
      <CellField value="25" onCommit={commit} accessibilityLabel="Satz 4, kg" testID="cell" />,
    );
    expect(field.style.backgroundColor).not.toBe(markedBackground);
  });
});
