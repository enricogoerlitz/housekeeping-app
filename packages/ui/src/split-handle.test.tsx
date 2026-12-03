import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { clampPanel, SplitHandle } from './split-handle';

const LIMITS = { minMain: 400, minPanel: 420 };

describe('clampPanel (spec 0075, REQ-016)', () => {
  it('AC-030: the chat keeps 400 px, the entry 420 px', () => {
    expect(clampPanel(5000, 1345, LIMITS)).toBe(945);
    expect(clampPanel(10, 1345, LIMITS)).toBe(420);
    expect(clampPanel(560, 1345, LIMITS)).toBe(560);
  });

  it('without room for both the entry keeps its least width', () => {
    expect(clampPanel(560, 700, LIMITS)).toBe(420);
  });

  it('before the width is known nothing is cut', () => {
    expect(clampPanel(560, 0, LIMITS)).toBe(560);
  });
});

describe('SplitHandle', () => {
  function setup() {
    const onChange = vi.fn();
    const onDone = vi.fn();
    render(
      <SplitHandle
        width={560}
        min={420}
        max={945}
        label="Breite"
        onChange={onChange}
        onDone={onDone}
        onReset={() => onDone('reset')}
        testID="handle"
      />,
    );
    return { handle: screen.getByTestId('handle'), onChange, onDone };
  }
  const pointer = (type: string, clientX: number) =>
    Object.assign(new Event(type, { bubbles: true, cancelable: true }), { clientX, pointerId: 1 });

  it('dragging to the left makes the entry wider; letting go keeps it', () => {
    const { handle, onChange, onDone } = setup();
    act(() => {
      handle.dispatchEvent(pointer('pointerdown', 800));
      handle.dispatchEvent(pointer('pointermove', 700));
    });
    expect(onChange).toHaveBeenLastCalledWith(660);
    act(() => {
      handle.dispatchEvent(pointer('pointerup', 700));
    });
    expect(onDone).toHaveBeenCalledWith(660);
    act(() => {
      handle.dispatchEvent(pointer('pointermove', 100));
    });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('a double click resets, the arrow keys move it, and it says what it is', () => {
    const { handle, onDone } = setup();
    fireEvent.doubleClick(handle);
    expect(onDone).toHaveBeenLastCalledWith('reset');
    fireEvent.keyDown(handle, { key: 'ArrowLeft' });
    expect(onDone).toHaveBeenLastCalledWith(580);
    expect(handle.getAttribute('role')).toBe('separator');
    expect(handle.getAttribute('aria-valuenow')).toBe('560');
  });
});
