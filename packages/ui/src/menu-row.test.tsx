import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { pointer } from '../test/setup';
import { MenuRow } from './menu-row';
import { ThemeProvider } from './theme-context';
import { getTheme } from './themes';

const rgb = (hex: string) => {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
};
const CLEAR = 'rgba(0, 0, 0, 0)';
const sunken = rgb(getTheme('markthalle', 'light').colors.surfaceSunken);

function renderRow(props: { disabled?: boolean; onPress?: () => void } = {}) {
  render(
    <ThemeProvider themeId="markthalle" mode="light">
      <MenuRow
        icon="bookmark"
        label="Prompts"
        hint={props.disabled ? 'Offline' : undefined}
        disabled={props.disabled}
        onPress={props.onPress ?? (() => undefined)}
        testID="row"
      />
    </ThemeProvider>,
  );
  return screen.getByTestId('row');
}

describe('MenuRow (spec 0101)', () => {
  it('a menu item with its name that chooses on a click', () => {
    const press = vi.fn();
    const row = renderRow({ onPress: press });
    expect(screen.getByRole('menuitem', { name: 'Prompts' })).toBe(row);
    fireEvent.click(row);
    expect(press).toHaveBeenCalledTimes(1);
  });

  it('AC-010: with a mouse the row under it turns grey', () => {
    pointer.fine = true;
    const row = renderRow();
    expect(row.style.backgroundColor).toBe(CLEAR);
    fireEvent.pointerEnter(row, { pointerType: 'mouse' });
    expect(row.style.backgroundColor).toBe(sunken);
    fireEvent.pointerLeave(row, { pointerType: 'mouse' });
    expect(row.style.backgroundColor).toBe(CLEAR);
  });

  it('AC-010: a touch screen keeps no sticky hover', () => {
    const row = renderRow();
    fireEvent.pointerEnter(row, { pointerType: 'mouse' });
    expect(row.style.backgroundColor).toBe(CLEAR);
  });

  it('AC-010: pressed, the row turns grey and dims', () => {
    vi.useFakeTimers();
    try {
      const row = renderRow();
      fireEvent.mouseDown(row, { button: 0, buttons: 1 });
      // react-native-web reports the press after a short delay.
      act(() => vi.advanceTimersByTime(150));
      expect(row.style.backgroundColor).toBe(sunken);
      expect(row.style.opacity).toBe('0.7');
    } finally {
      vi.useRealTimers();
    }
  });

  it('greyed out (offline) it neither greys under the mouse nor chooses', () => {
    pointer.fine = true;
    const press = vi.fn();
    const row = renderRow({ disabled: true, onPress: press });
    fireEvent.pointerEnter(row, { pointerType: 'mouse' });
    fireEvent.click(row);
    expect(row.style.backgroundColor).toBe(CLEAR);
    expect(press).not.toHaveBeenCalled();
    expect(row.style.opacity).toBe('0.5');
  });
});
