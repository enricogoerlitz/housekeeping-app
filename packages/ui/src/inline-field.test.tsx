import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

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

describe('InlineField keeps what was typed (spec 0232, REQ-002, REQ-009)', () => {
  afterEach(() => vi.useRealTimers());

  function open(value = '', typed = '5,2') {
    const onCommit = vi.fn();
    const view = render(
      <InlineField value={value} onCommit={onCommit} accessibilityLabel="Strecke" />,
    );
    const field = screen.getByLabelText('Strecke') as HTMLInputElement;
    fireEvent.focus(field);
    fireEvent.change(field, { target: { value: typed } });
    return { onCommit, field, ...view };
  }

  it('AC-003: left by a press, it saves with the click, before the button that is hit', () => {
    const { onCommit, field } = open();
    const order: string[] = [];
    onCommit.mockImplementation(() => order.push('saved'));
    const button = document.body.appendChild(document.createElement('button'));
    button.addEventListener('click', () => order.push('clicked'));
    fireEvent.pointerDown(button);
    fireEvent.blur(field);
    expect(onCommit).not.toHaveBeenCalled();
    expect(field.value).toBe('5,2');
    fireEvent.pointerUp(button);
    fireEvent.click(button);
    expect(order).toEqual(['saved', 'clicked']);
    expect(onCommit).toHaveBeenCalledTimes(1);
    button.remove();
  });

  it('AC-003: a press that becomes no click (scrolling) saves as well', () => {
    vi.useFakeTimers();
    const cancelled = open();
    fireEvent.pointerDown(document.body);
    fireEvent.blur(cancelled.field);
    fireEvent.pointerCancel(document.body);
    expect(cancelled.onCommit).toHaveBeenCalledTimes(1);
    cancelled.unmount();
    const released = open();
    fireEvent.pointerDown(document.body);
    fireEvent.blur(released.field);
    fireEvent.pointerUp(document.body);
    expect(released.onCommit).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(released.onCommit).toHaveBeenCalledTimes(1);
  });

  it('AC-004: left with the keyboard, it saves at once', () => {
    const { onCommit, field } = open();
    fireEvent.click(document.body);
    fireEvent.blur(field);
    expect(onCommit).toHaveBeenCalledWith('5,2');
  });

  it('AC-028: reloading, the background, the browser’s back and an unmount save it once', () => {
    for (const [leave, how] of [
      [() => fireEvent(window, new Event('pagehide')), { closing: true, unloading: true }],
      [() => fireEvent(window, new PopStateEvent('popstate')), { closing: true }],
    ] as const) {
      const { onCommit, unmount } = open();
      leave();
      leave();
      expect(onCommit.mock.calls).toEqual([['5,2', how]]);
      unmount();
      expect(onCommit).toHaveBeenCalledTimes(1);
    }
    const { onCommit, unmount } = open();
    unmount();
    expect(onCommit.mock.calls).toEqual([['5,2', { closing: true }]]);
  });

  it('AC-003: a tap on a button that leaves the keyboard open saves before the button acts', () => {
    const { onCommit, field } = open();
    fireEvent.click(field);
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.click(document.body);
    fireEvent.click(document.body);
    expect(onCommit.mock.calls).toEqual([['5,2', { closing: true }]]);
    expect(field.value).toBe('5,2');
    fireEvent.change(field, { target: { value: '5,23' } });
    fireEvent.blur(field);
    expect(onCommit.mock.calls.slice(1)).toEqual([['5,23']]);
  });

  it('AC-029: an emptied or untouched field saves nothing when the app closes', () => {
    const emptied = open('5,2', '');
    fireEvent(window, new Event('pagehide'));
    emptied.unmount();
    expect(emptied.onCommit).not.toHaveBeenCalled();
    const same = open('5,2', '5,2');
    same.unmount();
    expect(same.onCommit).not.toHaveBeenCalled();
  });

  it('AC-030: back from another app the field is still open; the later value or Escape counts', () => {
    const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const { onCommit, field, rerender } = open('4', '5');
    fireEvent(document, new Event('visibilitychange', { bubbles: true }));
    expect(onCommit.mock.calls).toEqual([['5', { closing: true }]]);
    hidden.mockRestore();
    rerender(<InlineField value="5" onCommit={onCommit} accessibilityLabel="Strecke" />);
    expect(field.value).toBe('5');
    fireEvent.change(field, { target: { value: '5,23' } });
    fireEvent.keyDown(field, { key: 'Escape' });
    fireEvent.blur(field);
    expect(onCommit.mock.calls.slice(1)).toEqual([['4', { closing: true }]]);
  });
});
