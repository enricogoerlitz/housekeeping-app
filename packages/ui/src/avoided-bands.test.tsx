// Spec 0116, REQ-011 (V-28): the floating button leaves the page's main actions free.
import { act, cleanup, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { View } from 'react-native';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useToastAvoid } from './avoided-bands';
import { Fab } from './shell';

function place(node: Element, top: number, bottom: number) {
  node.getBoundingClientRect = () =>
    ({ top, bottom, height: bottom - top, left: 0, right: 390, width: 390 }) as DOMRect;
}

function Page() {
  const buttons = useRef(null);
  useToastAvoid(buttons);
  return (
    <>
      <View ref={buttons} testID="actions" />
      <Fab icon="clipboard-list" label="Auswahl, 2 Einträge" onPress={vi.fn()} testID="fab" />
    </>
  );
}

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 40));
  });

afterEach(cleanup);

describe('Fab clear of the page’s actions (spec 0116, REQ-011)', () => {
  it('spec 0116 AC-016 (V-28): standing on "Einplanen · Auf die Liste", it steps aside and takes no taps', async () => {
    render(<Page />);
    place(screen.getByTestId('actions'), 680, 730);
    place(screen.getByTestId('fab'), 690, 748);
    act(() => {
      document.dispatchEvent(new Event('scroll'));
    });
    await settle();
    const fab = screen.getByTestId('fab');
    expect(fab.style.opacity).toBe('0');
    expect(fab.style.pointerEvents).toBe('none');
  });

  it('spec 0116 AC-017 (V-28): scrolled clear of them, it is back', async () => {
    render(<Page />);
    place(screen.getByTestId('actions'), 400, 450);
    place(screen.getByTestId('fab'), 690, 748);
    act(() => {
      document.dispatchEvent(new Event('scroll'));
    });
    await settle();
    expect(screen.getByTestId('fab').style.opacity).toBe('1');
  });

  it('spec 0116 AC-016: a button standing inside the registered bar ("Einkaufen" over "Was fehlt?") stays', async () => {
    function List() {
      const composer = useRef(null);
      useToastAvoid(composer);
      return (
        <View ref={composer} testID="composer">
          <Fab icon="shopping-basket" label="Einkaufen" onPress={vi.fn()} testID="fab" />
        </View>
      );
    }
    render(<List />);
    place(screen.getByTestId('composer'), 620, 780);
    place(screen.getByTestId('fab'), 630, 688);
    act(() => {
      document.dispatchEvent(new Event('scroll'));
    });
    await settle();
    const fab = screen.getByTestId('fab');
    expect(fab.style.opacity).toBe('1');
    expect(fab.style.pointerEvents).toBe('auto');
  });
});
