import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { useShortWindow } from './use-short-window';

// Spec 0202, REQ-001 (A12-01, T12-01, L12-01): "Was fehlt?" moves into the list only for a window
// short at rest (spec 0194, REQ-015), never because a keyboard made it lower.

function Probe() {
  const short = useShortWindow(500);
  return (
    <>
      <input aria-label="Was fehlt?" />
      <span data-testid="short">{String(short)}</span>
    </>
  );
}

function setHeight(height: number, width = 360) {
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  window.dispatchEvent(new Event('resize'));
}

afterEach(() => setHeight(768, 1024));

describe('useShortWindow', () => {
  it('AC-001: the keyboard of a focused field does not make the window short', () => {
    setHeight(740);
    const view = render(<Probe />);
    act(() => view.getByLabelText('Was fehlt?').focus());
    act(() => setHeight(440));
    expect(view.getByTestId('short').textContent).toBe('false');
    view.unmount();
  });

  it('AC-003: a window short at rest is short', () => {
    setHeight(800, 1280);
    const view = render(<Probe />);
    expect(view.getByTestId('short').textContent).toBe('false');
    act(() => setHeight(400, 640));
    expect(view.getByTestId('short').textContent).toBe('true');
    view.unmount();
  });
});
