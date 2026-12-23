import { act, render, screen } from '@testing-library/react';
import { View } from 'react-native';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useGlass } from './use-glass';

function Pane() {
  return <View testID="pane" style={useGlass(30)} />;
}
/** The pane's colour: an rgba() lets the page through, an rgb() does not. */
const ground = () => screen.getByTestId('pane').style.backgroundColor;

function browser(blurs: boolean, less: boolean) {
  vi.stubGlobal('CSS', { supports: () => blurs });
  const listeners = new Set<() => void>();
  const list = {
    matches: less,
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  };
  const real = window.matchMedia;
  vi.stubGlobal('matchMedia', (query: string) =>
    query.includes('reduced-transparency') ? list : real?.(query),
  );
  return (next: boolean) => {
    list.matches = next;
    for (const listener of listeners) listener();
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('useGlass (spec 0227)', () => {
  it('lets the page through where the browser blurs what is behind', () => {
    browser(true, false);
    render(<Pane />);
    expect(ground()).toMatch(/^rgba\(/);
  });

  it('is opaque where the browser cannot blur', () => {
    browser(false, false);
    render(<Pane />);
    expect(ground()).toMatch(/^rgb\(/);
  });

  it('is opaque for people who asked for less transparency, also when they change it now', () => {
    const set = browser(true, true);
    render(<Pane />);
    expect(ground()).toMatch(/^rgb\(/);
    act(() => set(false));
    expect(ground()).toMatch(/^rgba\(/);
  });
});
