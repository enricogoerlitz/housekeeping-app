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

  /** A window's scroll area 114–428 with a field at `fieldTop` (unscrolled), its label 24 above. */
  function windowField(fieldTop: number) {
    const area = document.createElement('div');
    area.style.overflowY = 'auto';
    area.getBoundingClientRect = () => ({ top: 114, bottom: 428 }) as DOMRect;
    const group = document.createElement('div');
    group.dataset.fieldGroup = 'true';
    group.getBoundingClientRect = () => {
      const at = fieldTop - 24 - area.scrollTop;
      return { top: at, bottom: at + 70 } as DOMRect;
    };
    const field = document.createElement('input');
    field.setAttribute('aria-label', 'Zusatz');
    group.append(field);
    area.append(group);
    document.body.append(area);
    return { area, field };
  }

  it('spec 0217, AC-009 (A15-01): a field of a window below the keyboard comes into view', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: coarse)' }));
    setHeight(740);
    const view = render(<Watcher />);
    const { area, field } = windowField(500);
    act(() => field.focus());
    act(() => setHeight(440));
    act(() => vi.advanceTimersByTime(50));
    // Label and field (476–546 unscrolled) end at the window's bottom edge, 428.
    expect(area.scrollTop).toBe(546 - 428);
    view.unmount();
    area.remove();
    vi.useRealTimers();
  });

  it('spec 0217, AC-010: a field already in view stays', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: coarse)' }));
    setHeight(740);
    const view = render(<Watcher />);
    const { area, field } = windowField(200);
    act(() => field.focus());
    act(() => setHeight(440));
    act(() => vi.advanceTimersByTime(50));
    expect(area.scrollTop).toBe(0);
    view.unmount();
    area.remove();
    vi.useRealTimers();
  });
});
