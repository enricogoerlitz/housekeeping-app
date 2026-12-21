import { act, render, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import { Pressable } from 'react-native';
import { afterEach, describe, expect, it } from 'vitest';

import { glides } from '../test/mocks/glide';
import { finishAnimations, heldAnimations } from '../test/mocks/reanimated';
import { crossfadeScreen } from './crossfade';
import { Text } from './primitives';
import { Screen } from './shell';

afterEach(() => {
  heldAnimations.on = false;
  heldAnimations.pending.length = 0;
  glides.length = 0;
  document.querySelectorAll('[data-crossfade]').forEach((copy) => copy.remove());
});

function Overview() {
  const [household, setHousehold] = useState('Enrico & Nadja');
  const anchor = useRef(null);
  return (
    <Screen testID="today-screen">
      <Pressable
        ref={anchor}
        testID="switch"
        onPress={() => crossfadeScreen(anchor.current, () => setHousehold('Test'))}
      >
        <Text>{household}</Text>
      </Pressable>
    </Screen>
  );
}

describe('crossfadeScreen (spec 0090, REQ-010, U-37)', () => {
  it('AC-021: the page as it was fades out over the new one, then goes', async () => {
    render(<Overview />);
    heldAnimations.on = true;
    act(() => screen.getByTestId('switch').click());
    // The new household stands underneath at once …
    expect(screen.getByText('Test')).toBeTruthy();
    // … under an inert copy of the old page that fades over 260 ms of frames.
    const copy = document.querySelector<HTMLElement>('[data-crossfade]');
    expect(copy).not.toBeNull();
    expect(copy?.hasAttribute('inert')).toBe(true);
    expect(copy?.textContent).toContain('Enrico & Nadja');
    expect(copy?.querySelector('[data-testid]')).toBeNull();
    // It fades once the new page has drawn (a few frames).
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(glides).toContainEqual({ duration: 260 });
    act(() => finishAnimations());
    expect(document.querySelector('[data-crossfade]')).toBeNull();
  });

  it('AC-033 (N-18): what is told about the change comes as the fade starts', async () => {
    let told = 0;
    function Page() {
      const anchor = useRef(null);
      return (
        <Screen testID="page">
          <Pressable
            ref={anchor}
            testID="go"
            onPress={() =>
              crossfadeScreen(
                anchor.current,
                () => undefined,
                () => {
                  told += 1;
                },
              )
            }
          >
            <Text>Seite</Text>
          </Pressable>
        </Screen>
      );
    }
    render(<Page />);
    heldAnimations.on = true;
    act(() => screen.getByTestId('go').click());
    expect(told).toBe(0);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(told).toBe(1);
  });

  it('spec 0116 AC-005 (R-21): behind a leaving window the change runs under the copy at once, and the fade waits for the window', async () => {
    let gate: (() => void) | undefined;
    let household = 'Enrico & Nadja';
    function Page() {
      const anchor = useRef(null);
      const [, redraw] = useState(0);
      return (
        <Screen testID="page">
          <Pressable
            ref={anchor}
            testID="go"
            onPress={() =>
              crossfadeScreen(
                anchor.current,
                () => {
                  household = 'Test';
                  redraw((n) => n + 1);
                },
                undefined,
                (then) => {
                  gate = then;
                },
              )
            }
          >
            <Text>{household}</Text>
          </Pressable>
        </Screen>
      );
    }
    render(<Page />);
    heldAnimations.on = true;
    act(() => screen.getByTestId('go').click());
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    // Changed underneath while the window still leaves; the copy shows the old page meanwhile.
    expect(screen.getByText('Test')).toBeTruthy();
    expect(document.querySelector('[data-crossfade]')?.textContent).toContain('Enrico & Nadja');
    expect(glides).not.toContainEqual({ duration: 260 });
    // Once the window is out, the copy fades without waiting any more.
    act(() => gate?.());
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40));
    });
    expect(glides).toContainEqual({ duration: 260 });
  });

  it('outside a page it just changes', () => {
    let changed = false;
    crossfadeScreen(null, () => {
      changed = true;
    });
    expect(changed).toBe(true);
    expect(document.querySelector('[data-crossfade]')).toBeNull();
  });
});

describe('crossfadeScreen onFaded (spec 0171, REQ-010)', () => {
  it('AC-023: what is told after the change waits until the copy is gone', async () => {
    let told = 0;
    function Page() {
      const anchor = useRef(null);
      return (
        <Screen testID="page">
          <Pressable
            ref={anchor}
            testID="go"
            onPress={() =>
              crossfadeScreen(
                anchor.current,
                () => undefined,
                undefined,
                undefined,
                () => {
                  told += 1;
                },
              )
            }
          >
            <Text>Seite</Text>
          </Pressable>
        </Screen>
      );
    }
    render(<Page />);
    heldAnimations.on = true;
    act(() => screen.getByTestId('go').click());
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(glides).toContainEqual({ duration: 260 });
    expect(told).toBe(0);
    act(() => finishAnimations());
    expect(told).toBe(1);
  });

  it('AC-023: without a page to copy it is told right after the change', () => {
    let told = 0;
    crossfadeScreen(
      null,
      () => undefined,
      undefined,
      undefined,
      () => {
        told += 1;
      },
    );
    expect(told).toBe(1);
  });
});
