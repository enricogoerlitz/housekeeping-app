// Spec 0033 "Handy: Fenster, Tastatur und Fotos": the window on a phone (drag, no scrim, focus,
// the page behind) and the toast that stays off the page's buttons.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useRef, useState, type ReactNode } from 'react';
import { TextInput, View, type HostInstance } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Menu } from './choice';
import { TextField } from './controls';
import { expectKeyboard, useKeyboard } from './keyboard';
import { openKeyboardNow } from './keyboard-proxy';
import { HANDOVER_MS } from './sheet-timing';
import { useToastAvoid } from './avoided-bands';
import { Sheet, ToastHost, toast } from './overlay';
import { Text } from './primitives';

function setWindow(width: number, height: number) {
  const root = document.documentElement;
  Object.defineProperty(root, 'clientWidth', { configurable: true, value: width });
  Object.defineProperty(root, 'clientHeight', { configurable: true, value: height });
  act(() => {
    window.dispatchEvent(new Event('resize'));
  });
}

function stubRect(node: Element, rect: { top: number; height: number }) {
  node.getBoundingClientRect = () =>
    ({
      top: rect.top,
      bottom: rect.top + rect.height,
      height: rect.height,
      left: 0,
      right: 390,
      width: 390,
      x: 0,
      y: rect.top,
    }) as DOMRect;
}

/** A touch event as Safari sends it; returns whether the app stopped the browser's own scrolling. */
function touch(node: Element, type: string, at: { x?: number; y: number } | null, time: number) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  const touches = at ? [{ clientX: at.x ?? 100, clientY: at.y }] : [];
  Object.defineProperty(event, 'touches', { value: touches });
  Object.defineProperty(event, 'timeStamp', { value: time });
  act(() => {
    node.dispatchEvent(event);
  });
  return event.defaultPrevented;
}

/** Drags from `from` through the given y positions, one every `step` ms, then lets go. */
function drag(node: Element, ys: number[], step: number, restMs = 0) {
  const [first, ...rest] = ys;
  let time = 1000;
  touch(node, 'touchstart', { y: first ?? 0 }, time);
  let prevented = false;
  for (const y of rest) {
    time += step;
    prevented = touch(node, 'touchmove', { y }, time) || prevented;
  }
  touch(node, 'touchend', null, time + 10 + restMs);
  return prevented;
}

const HEIGHT = 600;

afterEach(async () => {
  setWindow(0, 0);
  cleanup();
  await Promise.resolve();
  document.body.querySelectorAll('[data-sheet-exit]').forEach((copy) => copy.remove());
});

describe('Sheet dragged down on a phone (spec 0033, REQ-001)', () => {
  const cancel = vi.fn();
  const onClose = vi.fn();
  beforeEach(() => {
    cancel.mockReset();
    onClose.mockReset();
  });
  function open() {
    setWindow(390, 844);
    render(
      <Sheet
        visible
        onClose={onClose}
        title="Bad putzen"
        size="m"
        testID="sheet"
        actions={{
          primary: { label: 'Fertig', onPress: () => undefined },
          cancel: { label: 'Abbrechen', onPress: cancel },
        }}
      >
        <Text>Inhalt</Text>
      </Sheet>,
    );
    stubRect(screen.getByTestId('sheet'), { top: 244, height: HEIGHT });
  }

  it('AC-001: pulled down at its header by 40 % and let go, it closes', () => {
    open();
    const prevented = drag(screen.getByTestId('sheet-header'), [100, 160, 220, 280, 340], 200, 0);
    expect(prevented).toBe(true);
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('AC-004: closing by the drag does what "Abbrechen" does', () => {
    open();
    drag(screen.getByTestId('sheet-header'), [100, 200, 340], 50);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('spec 0114, AC-005 (V-06): hidden under a page and shown again, it follows the finger and closes', () => {
    setWindow(390, 844);
    const sheet = (suspended: boolean) => (
      <Sheet
        visible
        suspended={suspended}
        onClose={onClose}
        title="Kürbis-Risotto"
        size="m"
        testID="sheet"
        actions={{ cancel: { label: 'Abbrechen', onPress: cancel } }}
      >
        <Text>Inhalt</Text>
      </Sheet>
    );
    const { rerender } = render(sheet(false));
    rerender(sheet(true));
    rerender(sheet(false));
    stubRect(screen.getByTestId('sheet'), { top: 244, height: HEIGHT });
    drag(screen.getByTestId('sheet-header'), [100, 200, 340], 50);
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('AC-002: pulled down 40 % and back up before letting go, it stays', () => {
    open();
    drag(screen.getByTestId('sheet-header'), [100, 220, 340, 220, 100], 200, 0);
    expect(cancel).not.toHaveBeenCalled();
  });

  it('AC-005: only 10 % slowly, it stays', () => {
    open();
    drag(screen.getByTestId('sheet-header'), [100, 130, 160], 400, 200);
    expect(cancel).not.toHaveBeenCalled();
  });

  it('AC-003: content scrolled down: a swipe down scrolls it, the window stays', () => {
    open();
    const content = screen.getByTestId('sheet-content');
    content.scrollTop = 140;
    const prevented = drag(screen.getByText('Inhalt'), [300, 360, 420, 480, 560], 100);
    expect(prevented).toBe(false);
    expect(cancel).not.toHaveBeenCalled();
  });

  it('AC-003: content at its top: a swipe down takes the window along', () => {
    open();
    const prevented = drag(screen.getByText('Inhalt'), [300, 360, 420, 480, 560], 100);
    expect(prevented).toBe(true);
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('a sideways swipe in the header leaves the window alone', () => {
    open();
    const header = screen.getByTestId('sheet-header');
    touch(header, 'touchstart', { x: 100, y: 100 }, 0);
    touch(header, 'touchmove', { x: 200, y: 110 }, 50);
    touch(header, 'touchmove', { x: 300, y: 400 }, 100);
    touch(header, 'touchend', null, 110);
    expect(cancel).not.toHaveBeenCalled();
  });

  it('has a grab handle on top; wider screens neither drag nor show one', () => {
    open();
    expect(screen.getByTestId('sheet-grabber')).toBeTruthy();
    cleanup();
    setWindow(1280, 800);
    render(
      <Sheet visible onClose={onClose} title="Bad putzen" size="m" testID="sheet">
        <Text>Inhalt</Text>
      </Sheet>,
    );
    expect(screen.queryByTestId('sheet-grabber')).toBeNull();
    stubRect(screen.getByTestId('sheet'), { top: 100, height: HEIGHT });
    drag(screen.getByTestId('sheet-title'), [100, 400, 700], 50);
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('Sheet without scrim on a phone (spec 0033, REQ-002)', () => {
  const sheet = (onClose = () => undefined) => (
    <Sheet visible onClose={onClose} title="Link" size="s" testID="sheet">
      <Text>Inhalt</Text>
    </Sheet>
  );
  const scrimColor = () =>
    (screen.getByTestId('sheet-scrim').style.backgroundColor || 'transparent').replace(/\s/g, '');

  it('AC-006: the page behind is not darkened; a tap above the window closes it', () => {
    setWindow(390, 844);
    const onClose = vi.fn();
    render(sheet(onClose));
    expect(['transparent', 'rgba(0,0,0,0)']).toContain(scrimColor());
    fireEvent.click(screen.getByTestId('sheet-scrim'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('AC-013: a swipe on the page area above the window moves nothing behind it', () => {
    setWindow(390, 844);
    render(sheet());
    expect(screen.getByTestId('sheet-scrim').style.touchAction).toBe('none');
  });

  it('AC-007: from 1100 px the scrim stays', () => {
    setWindow(1280, 800);
    render(sheet());
    expect(['transparent', 'rgba(0,0,0,0)']).not.toContain(scrimColor());
  });
});

describe('Sheet focus on opening (spec 0033, REQ-006)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('AC-017, AC-019: the first text field takes the cursor once the window has opened', () => {
    setWindow(1280, 800);
    render(
      <Sheet visible onClose={() => undefined} title="Neu" size="m" testID="sheet">
        <TextField label="Titel" autoFocus testID="title" />
        <TextField label="Notiz" testID="note" />
      </Sheet>,
    );
    act(() => vi.advanceTimersByTime(400));
    expect(document.activeElement).toBe(screen.getByTestId('title'));
  });

  it('AC-017: a layer closing behind the window (the "Neu" menu) does not take the cursor away', async () => {
    setWindow(1280, 800);
    const trigger = document.createElement('button');
    document.body.append(trigger);
    render(
      <Sheet visible onClose={() => undefined} title="Neu" size="m" testID="sheet">
        <TextField label="Titel" autoFocus testID="title" />
      </Sheet>,
    );
    act(() => vi.advanceTimersByTime(300));
    await act(async () => trigger.focus());
    expect(document.activeElement).toBe(screen.getByTestId('title'));
    trigger.remove();
  });

  it('AC-019: a search field of its own with autoFocus keeps the cursor as well', async () => {
    setWindow(1280, 800);
    const trigger = document.createElement('button');
    document.body.append(trigger);
    render(
      <Sheet visible onClose={() => undefined} title="Neue Zutat" size="m" testID="sheet">
        <TextInput autoFocus testID="search" />
      </Sheet>,
    );
    act(() => trigger.focus());
    act(() => vi.advanceTimersByTime(300));
    await act(async () => trigger.focus());
    expect(document.activeElement).toBe(screen.getByTestId('search'));
    trigger.remove();
  });

  // Chromium on Android and the desktop: the menu's layer goes after its fade-out, about when the
  // window focuses its field, and hands the focus back to its button.
  function MenuWithWindow(props: { children: ReactNode }) {
    const [open, setOpen] = useState(false);
    return (
      <>
        <Menu
          trigger="icon"
          label="Mehr"
          accessibilityLabel="Mehr"
          options={[{ value: 'rename', label: 'Umbenennen' }]}
          onChange={() => setOpen(true)}
          testID="more"
        />
        {open ? (
          <Sheet
            visible
            onClose={() => setOpen(false)}
            title="Umbenennen"
            size="s"
            testID="sheet"
            actions={{ primary: { label: 'Übernehmen', onPress: () => undefined } }}
          >
            {props.children}
          </Sheet>
        ) : null}
      </>
    );
  }
  // Chromium reports no `focusin` for an element that lost the focus again in its `focus` event;
  // jsdom does.
  const asInChromium = (event: Event) => {
    if (event.target !== document.activeElement) event.stopImmediatePropagation();
  };
  beforeEach(() => window.addEventListener('focusin', asInChromium, true));
  afterEach(() => window.removeEventListener('focusin', asInChromium, true));

  /** Opens the window from the menu, whose fade-out ends `fadeOutMs` after the tap. */
  async function openFromMenu(fadeOutMs: number) {
    const trigger = screen.getByTestId('more');
    act(() => trigger.focus());
    fireEvent.click(trigger);
    act(() => vi.advanceTimersByTime(20));
    const layer = screen.getByRole('menu').closest('[aria-modal="true"]')?.parentElement
      ?.parentElement as HTMLElement;
    // jsdom knows no AnimationEvent: React listens for the prefixed name there.
    const faded = () => layer.dispatchEvent(new Event('webkitAnimationEnd', { bubbles: true }));
    act(() => void faded());
    fireEvent.click(screen.getByTestId('more-rename'));
    act(() => vi.advanceTimersByTime(fadeOutMs));
    await act(async () => void faded());
    expect(screen.queryByRole('menu')).toBeNull();
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
  }

  it.each([
    ['phone', 390, 200],
    ['phone', 390, 270],
    ['desktop', 1280, 200],
    ['desktop', 1280, 270],
  ])(
    'opened from a menu (%s, %i px), the field keeps the cursor when the menu goes after %i ms',
    async (_name, width, fadeOutMs) => {
      setWindow(width, 844);
      render(
        <MenuWithWindow>
          <TextField label="Name" autoFocus testID="name" />
          <TextField label="Notiz" testID="note" />
        </MenuWithWindow>,
      );
      await openFromMenu(fadeOutMs);
      expect(document.activeElement).toBe(screen.getByTestId('name'));
    },
  );

  it('opened from a menu without a field to fill in, the window still takes the focus from the menu', async () => {
    setWindow(390, 844);
    render(
      <MenuWithWindow>
        <Text>Alle zwei Wochen</Text>
      </MenuWithWindow>,
    );
    await openFromMenu(270);
    expect(screen.getByTestId('sheet-layer').contains(document.activeElement)).toBe(true);
  });

  it('AC-020: a window that only shows something focuses no field', () => {
    setWindow(390, 844);
    render(
      <Sheet visible onClose={() => undefined} title="Bad putzen" size="m" testID="sheet">
        <Text>Alle zwei Wochen</Text>
        <TextField label="Notiz" testID="note" />
      </Sheet>,
    );
    act(() => vi.advanceTimersByTime(1000));
    expect(document.activeElement).not.toBe(screen.getByTestId('note'));
  });
});

describe('Sheet with the keyboard moving (spec 0033, REQ-003)', () => {
  const viewport = window.visualViewport as unknown as EventTarget & { visible?: number };
  function report(visible: number | undefined) {
    viewport.visible = visible;
    act(() => {
      viewport.dispatchEvent(new Event('resize'));
    });
  }
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('AC-008 (changed by spec 0044, AC-007): after the first step, further heights wait until they settle', () => {
    setWindow(390, 844);
    render(
      <Sheet visible onClose={() => undefined} title="Link" size="m" testID="sheet">
        <Text>Inhalt</Text>
      </Sheet>,
    );
    report(700);
    report(520);
    report(400);
    // The keyboard coming is taken at once (520 px visible), the rest once it has settled.
    expect(screen.getByTestId('sheet').style.maxHeight).toBe('508px');
    act(() => vi.advanceTimersByTime(200));
    expect(screen.getByTestId('sheet').style.maxHeight).toBe('388px');
    expect(screen.getByTestId('sheet-layer').style.paddingBottom).toBe('444px');
  });

  it('AC-009: once the keyboard has gone the window stands at the bottom edge again', () => {
    setWindow(390, 844);
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    render(
      <Sheet visible onClose={() => undefined} title="Link" size="m" testID="sheet">
        <Text>Inhalt</Text>
      </Sheet>,
    );
    report(400);
    act(() => vi.advanceTimersByTime(200));
    // iOS left the page scrolled while the keyboard closed.
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 180 });
    scrollTo.mockClear();
    report(undefined);
    act(() => vi.advanceTimersByTime(200));
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    expect(screen.getByTestId('sheet-layer').style.paddingBottom).toBe('0px');
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    scrollTo.mockRestore();
  });
});

describe('Sheet with the keyboard on iPhone (spec 0044, REQ-002, REQ-003)', () => {
  const viewport = window.visualViewport as unknown as EventTarget & {
    visible?: number;
    offsetTop: number;
  };
  const userAgent = Object.getOwnPropertyDescriptor(window.navigator, 'userAgent');
  function report(visible: number | undefined) {
    viewport.visible = visible;
    act(() => {
      viewport.dispatchEvent(new Event('resize'));
    });
  }
  const layer = () => screen.getByTestId('sheet-layer').style.paddingBottom;
  function openSheet() {
    return render(
      <Sheet visible onClose={() => undefined} title="Neu" size="m" testID="sheet">
        <TextField label="Titel" autoFocus testID="title" />
      </Sheet>,
    );
  }
  beforeEach(() => {
    vi.useFakeTimers();
    window.localStorage.clear();
    Object.defineProperty(window.navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15',
    });
  });
  afterEach(() => {
    report(undefined);
    act(() => vi.runOnlyPendingTimers());
    // A late autofocus from those timers expects a keyboard once more (a tapped field on iPhone):
    // let that expectation run out too.
    act(() => vi.advanceTimersByTime(HANDOVER_MS + 50));
    viewport.offsetTop = 0;
    vi.useRealTimers();
    if (userAgent) Object.defineProperty(window.navigator, 'userAgent', userAgent);
    else Reflect.deleteProperty(window.navigator, 'userAgent');
  });

  it('AC-003: the keyboard coming puts the window on it at once', () => {
    setWindow(390, 844);
    openSheet();
    report(464);
    expect(layer()).toBe('380px');
  });

  it('AC-004: after a tap that asked for it, the window waits where the keyboard will be', () => {
    setWindow(390, 844);
    // Measured once before.
    report(464);
    report(undefined);
    act(() => openKeyboardNow());
    openSheet();
    expect(layer()).toBe('380px');
    report(464);
    expect(layer()).toBe('380px');
    act(() => vi.advanceTimersByTime(2000));
    expect(layer()).toBe('380px');
  });

  it('AC-004: it waits for the tallest keyboard measured, as a smaller guess lets Safari push the page (iPhone click-through)', () => {
    setWindow(390, 844);
    // Something on the page listens to the keyboard.
    function Listener() {
      useKeyboard();
      return null;
    }
    const page = render(<Listener />);
    // A keyboard with suggestions (380), then one without (350, e.g. a URL field).
    report(464);
    act(() => vi.advanceTimersByTime(200));
    report(undefined);
    report(494);
    act(() => vi.advanceTimersByTime(200));
    report(undefined);
    act(() => openKeyboardNow());
    page.unmount();
    openSheet();
    expect(layer()).toBe('380px');
  });

  it('AC-005: never measured, it waits 45 % of the window high', () => {
    setWindow(390, 700);
    act(() => openKeyboardNow());
    openSheet();
    expect(layer()).toBe('315px');
  });

  it('AC-006: no keyboard after 1.5 s, the window goes back to the bottom edge', () => {
    setWindow(390, 844);
    act(() => openKeyboardNow());
    openSheet();
    expect(layer()).not.toBe('0px');
    act(() => vi.advanceTimersByTime(HANDOVER_MS + 50));
    expect(layer()).toBe('0px');
  });

  it('spec 0091, AC-027 (N-16): a tall window stays whole while a tapped field only expects the keyboard, and rides up as it comes', () => {
    setWindow(390, 844);
    openSheet();
    const panel = screen.getByTestId('sheet') as HTMLElement & {
      __reactLayoutHandler?: (event: {
        nativeEvent: { layout: { x: number; y: number; width: number; height: number } };
      }) => void;
    };
    // 700 high: on a keyboard leaving 464 it would have to shorten to 452.
    act(() => {
      panel.__reactLayoutHandler?.({
        nativeEvent: { layout: { x: 0, y: 144, width: 390, height: 700 } },
      });
    });
    // The field of the window takes the cursor as it stands (a tap there, on iPhone).
    act(() => vi.advanceTimersByTime(300));
    act(() => expectKeyboard(1500));
    expect(layer()).toBe('0px');
    report(464);
    expect(layer()).toBe('380px');
  });

  it('spec 0184, AC-001 (F10-03, E10-01): with the keyboard foreseen from the tap, a tall window rides up with it at once instead of waiting', () => {
    setWindow(390, 844);
    openSheet();
    const panel = screen.getByTestId('sheet') as HTMLElement & {
      __reactLayoutHandler?: (event: {
        nativeEvent: { layout: { x: number; y: number; width: number; height: number } };
      }) => void;
    };
    // One keyboard since the page loaded, its height and delays known (spec 0179).
    act(() => expectKeyboard(1500));
    report(464);
    report(undefined);
    act(() => vi.advanceTimersByTime(1500));
    window.localStorage.setItem(
      'housekeeping.keyboard-timing.v1',
      JSON.stringify({ 'safari-tall': [110, 110, 110] }),
    );
    act(() => {
      panel.__reactLayoutHandler?.({
        nativeEvent: { layout: { x: 0, y: 144, width: 390, height: 700 } },
      });
    });
    act(() => vi.advanceTimersByTime(300));
    act(() => expectKeyboard(1500));
    // Its top where it stands on the keyboard (12): spec 0212, AC-004 (T14-03) lets it reach down
    // into the keyboard's room by what it showed at rest (688 − 452) until the keyboard arrives.
    expect(layer()).toBe('144px');
  });

  it('spec 0117, AC-007 (V-15), replaced by spec 0167 AC-012: a tall window rides onto the reported keyboard by frames, with no CSS glide that a stalled frame lets jump', () => {
    setWindow(390, 844);
    openSheet();
    const panel = screen.getByTestId('sheet') as HTMLElement & {
      __reactLayoutHandler?: (event: {
        nativeEvent: { layout: { x: number; y: number; width: number; height: number } };
      }) => void;
    };
    act(() => {
      panel.__reactLayoutHandler?.({
        nativeEvent: { layout: { x: 0, y: 144, width: 390, height: 700 } },
      });
    });
    act(() => vi.advanceTimersByTime(300));
    act(() => expectKeyboard(1500));
    report(464);
    expect(screen.getByTestId('sheet-layer').style.transitionProperty).toBe('');
    expect(panel.style.transitionProperty).toBe('');
  });

  it('spec 0091, AC-028 (N-16): a small window rides up with the tap already', () => {
    setWindow(390, 844);
    openSheet();
    const panel = screen.getByTestId('sheet') as HTMLElement & {
      __reactLayoutHandler?: (event: {
        nativeEvent: { layout: { x: number; y: number; width: number; height: number } };
      }) => void;
    };
    act(() => {
      panel.__reactLayoutHandler?.({
        nativeEvent: { layout: { x: 0, y: 644, width: 390, height: 200 } },
      });
    });
    // The field of the window takes the cursor as it stands (a tap there, on iPhone).
    act(() => vi.advanceTimersByTime(300));
    act(() => expectKeyboard(1500));
    expect(layer()).toBe('380px');
  });

  it('AC-018: the keyboard of the tap goes to the field once the window has slid in, so iOS sees its neighbours for ˄ ˅ (iPhone click-through, I-04)', () => {
    setWindow(390, 844);
    act(() => openKeyboardNow());
    openSheet();
    report(464);
    const title = screen.getByTestId('title');
    // Still sliding in: the hidden field keeps the keyboard.
    expect(document.activeElement).not.toBe(title);
    act(() => vi.advanceTimersByTime(300));
    expect(document.activeElement).toBe(title);
  });

  it('spec 0116 AC-006 (R-09): opened in the tap that asked for the keyboard, the window slides in at once and does not wait for the keyboard', () => {
    setWindow(390, 844);
    act(() => openKeyboardNow());
    const view = openSheet();
    view.rerender(
      <Sheet visible onClose={() => undefined} title="Neu" size="m" testID="sheet">
        <TextField label="Titel" autoFocus testID="title" />
      </Sheet>,
    );
    // The keyboard is not reported yet: the window is on its way all the same, to its place on it.
    expect(screen.getByTestId('sheet').style.transform).toBe('translateY(0px)');
    expect(screen.getByTestId('sheet').style.opacity).toBe('1');
    expect(document.activeElement).not.toBe(screen.getByTestId('title'));
  });

  it('AC-008: the visible area moved down by 120 px, the window ends at its bottom edge', () => {
    setWindow(390, 844);
    openSheet();
    viewport.offsetTop = 120;
    report(464);
    expect(layer()).toBe('260px');
  });

  it('AC-009: closed with the cursor in a field, the field lets go of it at once', () => {
    setWindow(390, 844);
    // Opened by a tap that asked for the keyboard, as the app does (spec 0167, REQ-002).
    act(() => openKeyboardNow());
    const view = openSheet();
    act(() => vi.advanceTimersByTime(400));
    const title = screen.getByTestId('title');
    expect(document.activeElement).toBe(title);
    // The stand-in animation unmounts at once; the window lets go of the cursor itself first.
    const blur = vi.spyOn(title, 'blur');
    view.rerender(
      <Sheet visible={false} onClose={() => undefined} title="Neu" size="m" testID="sheet">
        <TextField label="Titel" autoFocus testID="title" />
      </Sheet>,
    );
    expect(blur).toHaveBeenCalled();
    expect(document.activeElement).not.toBe(title);
  });

  it('AC-002 (B-02), by frames since spec 0167: as the keyboard comes, window height and place change together, without a CSS glide', () => {
    setWindow(390, 844);
    openSheet();
    report(464);
    expect(layer()).toBe('380px');
    expect(screen.getByTestId('sheet-layer').style.transitionProperty).toBe('');
    expect(screen.getByTestId('sheet').style.transitionProperty).toBe('');
  });

  it('AC-005 (spec 0090, U-30): as the keyboard goes, no CSS glide that a busy page skips: the window glides by frames', () => {
    setWindow(390, 844);
    openSheet();
    report(464);
    report(undefined);
    expect(screen.getByTestId('sheet-layer').style.transitionProperty).toBe('');
    expect(screen.getByTestId('sheet').style.transitionProperty).toBe('');
  });

  it('AC-002: its colour goes on below it, so a gap to the moving keyboard never shows the page (Durchklick 27.11.)', () => {
    setWindow(390, 844);
    openSheet();
    const skirt = screen.getByTestId('sheet-skirt').style;
    expect(skirt.top).toBe('100%');
    expect(skirt.backgroundColor).toBe(screen.getByTestId('sheet').style.backgroundColor);
  });

  it('spec 0173, AC-001: on the keyboard a tap below the window lands on its colour, not on the scrim that closes it', () => {
    setWindow(390, 844);
    openSheet();
    const skirt = () => screen.getByTestId('sheet-skirt');
    expect(getComputedStyle(skirt()).pointerEvents).toBe('none');
    report(464);
    expect(getComputedStyle(skirt()).pointerEvents).toBe('auto');
  });

  it('AC-009: closed with the keyboard open, page and window stand without it at once, before WebKit reports it gone (Durchklick 27.11., B-03)', () => {
    setWindow(390, 844);
    const view = openSheet();
    report(464);
    act(() => vi.advanceTimersByTime(400));
    const appHeight = () => document.documentElement.style.getPropertyValue('--app-height');
    expect(appHeight()).toBe('464px');
    view.rerender(
      <Sheet visible={false} onClose={() => undefined} title="Neu" size="m" testID="sheet">
        <TextField label="Titel" autoFocus testID="title" />
      </Sheet>,
    );
    act(() => vi.advanceTimersByTime(0));
    expect(appHeight()).toBe('');
  });

  it('AC-009: removed by its page with the cursor in a field, the keyboard goes along at once (B-03)', () => {
    setWindow(390, 844);
    // The page (its tab bar) listens to the keyboard as well.
    function Page(props: { sheet: boolean }) {
      useKeyboard();
      return props.sheet ? (
        <Sheet visible onClose={() => undefined} title="Neu" size="m" testID="sheet">
          <TextField label="Titel" autoFocus testID="title" />
        </Sheet>
      ) : null;
    }
    act(() => openKeyboardNow());
    const view = render(<Page sheet />);
    report(464);
    act(() => vi.advanceTimersByTime(400));
    const appHeight = () => document.documentElement.style.getPropertyValue('--app-height');
    expect(appHeight()).toBe('464px');
    view.rerender(<Page sheet={false} />);
    act(() => vi.advanceTimersByTime(0));
    expect(appHeight()).toBe('');
  });

  it('AC-009: dragged away, its field lost the cursor without a blur event: the keyboard goes along all the same (B-03)', () => {
    setWindow(390, 844);
    const view = openSheet();
    report(464);
    act(() => vi.advanceTimersByTime(400));
    const appHeight = () => document.documentElement.style.getPropertyValue('--app-height');
    expect(appHeight()).toBe('464px');
    // WebKit dropped the focus of the field as the window slid away, without telling anyone.
    const active = vi.spyOn(document, 'activeElement', 'get').mockReturnValue(document.body);
    view.rerender(
      <Sheet visible={false} onClose={() => undefined} title="Neu" size="m" testID="sheet">
        <TextField label="Titel" autoFocus testID="title" />
      </Sheet>,
    );
    expect(appHeight()).toBe('');
    active.mockRestore();
  });

  it('AC-010: the keyboard gone, the window is at the bottom edge at once and the page at the top', () => {
    setWindow(390, 844);
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    openSheet();
    report(464);
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 180 });
    report(undefined);
    expect(layer()).toBe('0px');
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    scrollTo.mockRestore();
  });
});

describe('Sheet keeps the page behind still (spec 0033, REQ-004)', () => {
  it('AC-011: what scrolls the page while the window is open is undone; closed, the page is free', async () => {
    setWindow(390, 844);
    const root = document.createElement('div');
    root.id = 'root';
    const page = document.createElement('div');
    page.style.overflowY = 'auto';
    Object.defineProperty(page, 'clientHeight', { configurable: true, value: 700 });
    Object.defineProperty(page, 'scrollHeight', { configurable: true, value: 2000 });
    root.append(page);
    document.body.append(root);
    page.scrollTop = 480;
    const sheet = (visible: boolean) => (
      <Sheet visible={visible} onClose={() => undefined} title="Neue Zutat" size="m">
        <Text>Inhalt</Text>
      </Sheet>
    );
    const { rerender } = render(sheet(true));
    page.scrollTop = 0;
    page.dispatchEvent(new Event('scroll'));
    expect(page.scrollTop).toBe(480);
    vi.useFakeTimers();
    try {
      act(() => rerender(sheet(false)));
      act(() => vi.runAllTimers());
    } finally {
      vi.useRealTimers();
    }
    // The lock lets go right after the commit that closed the window.
    await Promise.resolve();
    page.scrollTop = 100;
    page.dispatchEvent(new Event('scroll'));
    expect(page.scrollTop).toBe(100);
    root.remove();
  });
});

describe('Toast clear of the page buttons (spec 0033, REQ-009)', () => {
  function RecipeButtons() {
    const ref = useRef<HostInstance>(null);
    useToastAvoid(ref);
    return <View ref={ref} testID="buttons" />;
  }
  const bottomOf = () => (screen.getByTestId('toast').parentElement as HTMLElement).style.bottom;

  it('AC-025: "Foto gespeichert" stands above "Einplanen" and "Auf die Liste"', () => {
    setWindow(390, 844);
    render(
      <>
        <RecipeButtons />
        <ToastHost />
      </>,
    );
    stubRect(screen.getByTestId('buttons'), { top: 717, height: 46 });
    act(() => toast.show({ message: 'Foto gespeichert' }));
    expect(bottomOf()).toBe(`${844 - 717 + 12}px`);
  });

  it('shown while leaving a page, it moves off the bar of the page it lands on once that is in (iPhone click-through)', () => {
    vi.useFakeTimers();
    try {
      setWindow(390, 844);
      render(
        <>
          <RecipeButtons />
          <ToastHost />
        </>,
      );
      // Still hidden behind the page that closes.
      stubRect(screen.getByTestId('buttons'), { top: 717, height: 0 });
      act(() => toast.show({ message: '1 gekauft · 13 bleiben' }));
      act(() => vi.advanceTimersByTime(20));
      expect(bottomOf()).toBe('84px');
      stubRect(screen.getByTestId('buttons'), { top: 717, height: 46 });
      act(() => vi.advanceTimersByTime(400));
      expect(bottomOf()).toBe(`${844 - 717 + 12}px`);
    } finally {
      act(() => vi.runOnlyPendingTimers());
      vi.useRealTimers();
    }
  });

  it('the bar of a page behind (inert) does not push it up: it stands just above the tab bar', () => {
    setWindow(390, 844);
    render(
      <>
        <View ref={(node) => (node as unknown as HTMLElement | null)?.setAttribute('inert', '')}>
          <RecipeButtons />
        </View>
        <ToastHost />
      </>,
    );
    stubRect(screen.getByTestId('buttons'), { top: 717, height: 46 });
    act(() => toast.show({ message: 'Haushalt angelegt' }));
    expect(bottomOf()).toBe('84px');
  });

  it('buttons elsewhere: the toast keeps its place above the tab bar', () => {
    setWindow(390, 844);
    render(
      <>
        <RecipeButtons />
        <ToastHost />
      </>,
    );
    stubRect(screen.getByTestId('buttons'), { top: 300, height: 46 });
    act(() => toast.show({ message: 'Foto gespeichert' }));
    expect(bottomOf()).toBe('84px');
  });

  it('AC-025: above the buttons it would cover the rating stars: it stands at the top (decision 12)', () => {
    setWindow(390, 844);
    render(
      <>
        <RecipeButtons />
        <View accessibilityRole="button" accessibilityLabel="4 Sterne" testID="stars" />
        <ToastHost />
      </>,
    );
    stubRect(screen.getByTestId('buttons'), { top: 717, height: 46 });
    stubRect(screen.getByTestId('stars'), { top: 660, height: 30 });
    act(() => toast.show({ message: 'Foto gespeichert' }));
    const layer = screen.getByTestId('toast').parentElement as HTMLElement;
    expect(layer.style.bottom).toBe('');
    expect(layer.style.top).toBe('8px');
  });
});
