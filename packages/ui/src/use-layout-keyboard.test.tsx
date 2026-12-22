import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useLayoutKeyboard } from './use-layout-keyboard';

// Spec 0197, REQ-012: the page's attribute that takes the tab bar away while Android's keyboard
// is up (the rule itself is pure, layout-keyboard.test.ts).

function Watcher() {
  useLayoutKeyboard();
  return <input aria-label="Was fehlt?" />;
}

function setHeight(height: number) {
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
  window.dispatchEvent(new Event('resize'));
}

const up = () => document.documentElement.hasAttribute('data-layout-keyboard');

afterEach(() => {
  vi.unstubAllGlobals();
  setHeight(768);
});

describe('useLayoutKeyboard', () => {
  it('AC-021, AC-022: a finger typing in a page 300 px lower hides the bar; leaving gives it back', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: coarse)' }));
    setHeight(839);
    const view = render(<Watcher />);
    const field = view.getByLabelText('Was fehlt?');
    expect(document.getElementById('layout-keyboard')?.textContent).toContain('[data-tab-bar]');
    act(() => field.focus());
    expect(up()).toBe(false);
    act(() => setHeight(539));
    expect(up()).toBe(true);
    act(() => setHeight(839));
    expect(up()).toBe(false);
    view.unmount();
    expect(up()).toBe(false);
  });

  it('AC-022: a mouse never hides it', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    setHeight(839);
    const view = render(<Watcher />);
    act(() => view.getByLabelText('Was fehlt?').focus());
    act(() => setHeight(400));
    expect(up()).toBe(false);
    view.unmount();
  });
});
