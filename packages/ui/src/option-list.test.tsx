import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { OptionList } from './option-list';

const OPTIONS = ['2', '4', '6'];

function Harness(props: { multiple: boolean; onChange?: (value: readonly string[]) => void }) {
  const [value, setValue] = useState<readonly string[]>([]);
  return (
    <OptionList
      label="Wie viele?"
      options={OPTIONS}
      multiple={props.multiple}
      value={value}
      onChange={(next) => {
        setValue(next);
        props.onChange?.(next);
      }}
      testID="people"
    />
  );
}

describe('OptionList (spec 0069, REQ-027)', () => {
  it('AC-032: one answer is a radio group with the name of the question', () => {
    render(<Harness multiple={false} />);
    expect(screen.getByRole('radiogroup', { name: 'Wie viele?' })).toBeTruthy();
    const four = screen.getByRole('radio', { name: '4' });
    expect(four.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(four);
    fireEvent.click(screen.getByRole('radio', { name: '6' }));
    expect(four.getAttribute('aria-checked')).toBe('false');
    expect(screen.getByRole('radio', { name: '6' }).getAttribute('aria-checked')).toBe('true');
  });

  it('a chosen radio tapped again is open again: no question must be answered', () => {
    const onChange = vi.fn();
    render(<Harness multiple={false} onChange={onChange} />);
    fireEvent.click(screen.getByRole('radio', { name: '4' }));
    fireEvent.click(screen.getByRole('radio', { name: '4' }));
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it('AC-032: several answers are checkboxes, kept in the order of the options', () => {
    const onChange = vi.fn();
    render(<Harness multiple onChange={onChange} />);
    expect(screen.getByRole('group', { name: 'Wie viele?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: '6' }));
    fireEvent.click(screen.getByRole('checkbox', { name: '2' }));
    expect(onChange).toHaveBeenLastCalledWith(['2', '6']);
    fireEvent.click(screen.getByRole('checkbox', { name: '6' }));
    expect(onChange).toHaveBeenLastCalledWith(['2']);
  });

  it('keyboard: one tab stop per radio group, arrows move and choose, space toggles a checkbox', () => {
    const { unmount } = render(<Harness multiple={false} />);
    const radios = screen.getAllByRole('radio');
    expect(radios.map((radio) => radio.getAttribute('tabindex'))).toEqual(['0', '-1', '-1']);
    act(() => radios[0]?.focus());
    fireEvent.keyDown(radios[0]!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(radios[1]);
    expect(radios[1]?.getAttribute('aria-checked')).toBe('true');
    fireEvent.keyDown(radios[1]!, { key: 'ArrowUp' });
    fireEvent.keyDown(radios[0]!, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(radios[2]);
    expect(radios.map((radio) => radio.getAttribute('tabindex'))).toEqual(['-1', '-1', '0']);
    unmount();

    render(<Harness multiple />);
    const box = screen.getByRole('checkbox', { name: '4' });
    fireEvent.keyDown(box, { key: ' ' });
    expect(box.getAttribute('aria-checked')).toBe('true');
  });

  it('every row is at least 44 pt high', () => {
    render(<Harness multiple={false} />);
    for (const radio of screen.getAllByRole('radio'))
      expect(parseInt(getComputedStyle(radio).minHeight, 10)).toBeGreaterThanOrEqual(44);
  });
});
