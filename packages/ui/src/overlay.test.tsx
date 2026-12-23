import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useContext } from 'react';
import { View } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { finishAnimations, heldAnimations, reducedMotion } from '../test/mocks/reanimated';
import { safeArea } from '../test/mocks/safe-area';
import { keyboard } from '../test/setup';
import { Button, TextField } from './controls';
import { Text } from './primitives';
import { Sheet, ToastHost, toast, useToastClearance } from './overlay';
import { PageScrollContext, PageScrollControlContext, Screen } from './shell';
import { ThemeProvider, useBreakpoint } from './theme-context';
import { themeFamilies } from './themes';

/** The window size react-native-web reads (jsdom reports 0 × 0, a phone). */
function setWindow(width: number, height: number) {
  const root = document.documentElement;
  Object.defineProperty(root, 'clientWidth', { configurable: true, value: width });
  Object.defineProperty(root, 'clientHeight', { configurable: true, value: height });
  act(() => {
    window.dispatchEvent(new Event('resize'));
  });
}

/** The class react-native-web gives `pointerEvents="box-none"`. */
function boxNoneClass() {
  const { container, unmount } = render(<View pointerEvents="box-none" />);
  const name = [...(container.firstElementChild as HTMLElement).classList].find((one) =>
    one.startsWith('r-pointerEvents'),
  );
  unmount();
  return name ?? 'missing';
}

afterEach(async () => {
  setWindow(0, 0);
  // A window still open when a test ends leaves its fading copy (sheet-exit.web.ts).
  cleanup();
  await Promise.resolve();
  document.body.querySelectorAll('[data-sheet-exit]').forEach((copy) => copy.remove());
});

describe('Sheet (AC-029)', () => {
  it('spec 0175, AC-008 (S6-06): the window taking the focus itself draws no ring, also in Safari', () => {
    render(
      <Sheet visible onClose={() => undefined} title="Prompts" size="m" testID="sheet">
        <Text>Inhalt</Text>
      </Sheet>,
    );
    // WebKit draws its own ring for `outline-style: auto` whatever the width.
    expect(screen.getByTestId('sheet').style.outlineStyle).toBe('none');
  });

  it('a modal window named by its title, with "Schließen"', () => {
    const onClose = vi.fn();
    render(
      <Sheet visible onClose={onClose} title="Einplanen" size="m" testID="sheet">
        <Text>Inhalt</Text>
      </Sheet>,
    );
    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(within(dialog).getByRole('heading', { name: 'Einplanen' })).toBeTruthy();
    fireEvent.click(screen.getByTestId('sheet-close'));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('sheet-scrim'));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('spec 0194, AC-006 (Y11-03): the dialog is named by its title', () => {
    render(
      <Sheet visible onClose={() => undefined} title="Bad putzen" size="m" testID="sheet">
        <Text>Inhalt</Text>
      </Sheet>,
    );
    expect(screen.getByRole('dialog', { name: 'Bad putzen' })).toBeTruthy();
  });

  it('spec 0194, AC-008 (D11-10): the scrim closes on a click but is no tab stop and no button', () => {
    const onClose = vi.fn();
    render(
      <Sheet visible onClose={onClose} title="Reisetasche anlegen" size="m" testID="sheet">
        <Text>Inhalt</Text>
      </Sheet>,
    );
    const scrim = screen.getByTestId('sheet-scrim');
    expect(scrim.hasAttribute('tabindex')).toBe(false);
    expect(scrim.getAttribute('role')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Schließen', hidden: false })).toBe(
      screen.getByTestId('sheet-close'),
    );
    fireEvent.click(scrim);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('spec 0194, AC-007 (Y11-03): a confirm that deletes starts on „Abbrechen“', () => {
    render(
      <Sheet
        visible
        onClose={() => undefined}
        title="„F0194 Senf“ entfernen?"
        size="s"
        testID="confirm"
        actions={{
          cancel: { label: 'Abbrechen', onPress: () => undefined, testID: 'confirm-cancel' },
          primary: {
            label: 'Entfernen',
            destructive: true,
            onPress: () => undefined,
            testID: 'confirm-confirm',
          },
        }}
      >
        <Text>Inhalt</Text>
      </Sheet>,
    );
    expect(document.activeElement).toBe(screen.getAllByTestId('confirm-cancel').at(-1));
  });

  it('spec 0215, AC-009 (Y14-04): a question that deletes nothing („Einkauf beenden?“) starts on „Abbrechen“ too', () => {
    render(
      <Sheet
        visible
        question
        onClose={() => undefined}
        title="Einkauf beenden?"
        size="s"
        testID="confirm"
        actions={{
          cancel: { label: 'Abbrechen', onPress: () => undefined, testID: 'confirm-cancel' },
          primary: { label: 'Beenden', onPress: () => undefined, testID: 'confirm-confirm' },
        }}
      >
        <Text>Der Einkauf endet für alle.</Text>
      </Sheet>,
    );
    expect(document.activeElement).toBe(screen.getAllByTestId('confirm-cancel').at(-1));
  });

  it('spec 0215, AC-009 (Y14-04): Tab past the last button goes round to the first, not onto the frame', async () => {
    render(
      <Sheet
        visible
        question
        onClose={() => undefined}
        title="Änderungen verwerfen?"
        size="s"
        testID="confirm"
        actions={{
          cancel: {
            label: 'Weiter bearbeiten',
            onPress: () => undefined,
            testID: 'confirm-cancel',
          },
          primary: {
            label: 'Verwerfen',
            destructive: true,
            onPress: () => undefined,
            testID: 'confirm-confirm',
          },
        }}
      />,
    );
    const panel = screen.getAllByTestId('confirm').at(-1) as HTMLElement;
    const buttons = [...panel.querySelectorAll<HTMLElement>('[role="button"]')].filter(
      (button) => button.tabIndex >= 0,
    );
    const last = buttons.at(-1) as HTMLElement;
    act(() => last.focus());
    fireEvent.keyDown(last, { key: 'Tab' });
    // Tab from the last button lands on react-native-web's bracket after the window; its trap
    // then focuses the first focusable element in it.
    const after = [
      ...document.querySelectorAll<HTMLElement>('div[role="presentation"][tabindex="0"]'),
    ].at(-1) as HTMLElement;
    await act(async () => after.focus());
    expect(document.activeElement).not.toBe(panel);
    expect(document.activeElement).toBe(buttons[0]);
  });

  it('spec 0194, AC-007 (Y11-03): also over another window, whose focus trap pulls back', async () => {
    const confirm = (visible: boolean) => (
      <>
        <Sheet visible onClose={() => undefined} title="F0194 Senf" size="m" testID="item">
          <Button label="Entfernen" onPress={() => undefined} testID="item-remove" />
        </Sheet>
        <Sheet
          visible={visible}
          onClose={() => undefined}
          title="„F0194 Senf“ entfernen?"
          size="s"
          testID="confirm"
          actions={{
            cancel: { label: 'Abbrechen', onPress: () => undefined, testID: 'confirm-cancel' },
            primary: {
              label: 'Entfernen',
              destructive: true,
              onPress: () => undefined,
              testID: 'confirm-confirm',
            },
          }}
        />
      </>
    );
    const { rerender } = render(confirm(false));
    act(() => screen.getByTestId('item-remove').focus());
    // Spec 0203: the safe answer takes the focus once the trap is done (a microtask later).
    await act(async () => rerender(confirm(true)));
    expect(document.activeElement).toBe(screen.getAllByTestId('confirm-cancel').at(-1));
  });

  it('spec 0203, AC-014 (Y12-07): asked while a field below has the cursor, the question starts on the safe answer once the focus comes into it', async () => {
    const confirm = (visible: boolean) => (
      <>
        <Sheet visible onClose={() => undefined} title="Aufgabe anlegen" size="m" testID="chore">
          <TextField
            label="Name"
            value="F0203"
            onChangeText={() => undefined}
            testID="chore-name"
          />
        </Sheet>
        <Sheet
          visible={visible}
          onClose={() => undefined}
          title="Änderungen verwerfen?"
          size="s"
          testID="confirm"
          actions={{
            cancel: {
              label: 'Weiter bearbeiten',
              onPress: () => undefined,
              testID: 'confirm-cancel',
            },
            primary: {
              label: 'Verwerfen',
              destructive: true,
              onPress: () => undefined,
              testID: 'confirm-confirm',
            },
          }}
        />
      </>
    );
    const { rerender } = render(confirm(false));
    const field = screen.getByTestId('chore-name');
    act(() => field.focus());
    rerender(confirm(true));
    // The focus trap hands the focus from the field to the question's frame: the safe answer
    // takes it from there.
    const panel = screen.getAllByTestId('confirm').at(-1) as HTMLElement;
    await act(async () => panel.focus());
    expect(document.activeElement).toBe(screen.getAllByTestId('confirm-cancel').at(-1));
  });

  it('closed: not shown; after closing it is gone once faded out', () => {
    const { rerender } = render(
      <Sheet visible={false} onClose={() => undefined} title="Einplanen" size="s" />,
    );
    expect(screen.queryByRole('heading', { name: 'Einplanen' })).toBeNull();
    rerender(<Sheet visible onClose={() => undefined} title="Einplanen" size="s" />);
    expect(screen.getByRole('heading', { name: 'Einplanen' })).toBeTruthy();
    act(() => {
      rerender(<Sheet visible={false} onClose={() => undefined} title="Einplanen" size="s" />);
    });
    expect(screen.queryByRole('heading', { name: 'Einplanen' })).toBeNull();
  });

  it('spec 0104, AC-005: suspended it is hidden at once and back at once, without sliding in', () => {
    const sheet = (suspended: boolean) => (
      <Sheet visible suspended={suspended} onClose={() => undefined} title="Auswahl" size="m">
        <Text>Inhalt</Text>
      </Sheet>
    );
    // Without motion; a sliding page takes it along first (spec 0114, below).
    reducedMotion.value = true;
    const { rerender } = render(sheet(false));
    heldAnimations.on = true;
    try {
      rerender(sheet(true));
      expect(screen.queryByRole('heading', { name: 'Auswahl' })).toBeNull();
      expect(document.body.querySelector('[data-sheet-exit]')).toBeNull();
      rerender(sheet(false));
      expect(screen.getByRole('heading', { name: 'Auswahl' })).toBeTruthy();
      // Still open in its place: no animation started again.
      expect(heldAnimations.pending).toHaveLength(0);
    } finally {
      heldAnimations.on = false;
      reducedMotion.value = false;
      finishAnimations();
    }
  });

  it('spec 0114, AC-006 (V-07): suspended on a phone, it goes with its page and only once the page above covers it', async () => {
    const sheet = (suspended: boolean) => (
      <Sheet visible suspended={suspended} onClose={() => undefined} title="Eintrag" size="m">
        <Text>Inhalt</Text>
      </Sheet>
    );
    const { rerender } = render(sheet(false));
    const anchor = document.querySelector('[data-sheet-anchor]');
    if (!anchor) throw new Error('anchor missing');
    let left = 0;
    anchor.getBoundingClientRect = () => ({ left }) as DOMRect;
    rerender(sheet(true));
    // The page above has not moved yet: the window stands.
    expect(screen.getByRole('heading', { name: 'Eintrag' })).toBeTruthy();
    const frame = () =>
      act(async () => {
        await new Promise((resolve) => requestAnimationFrame(resolve));
      });
    // Its page moved a sixth of the width: the page above stands half way, the window under it.
    left = -Math.round(document.documentElement.clientWidth * 0.15) || -1;
    await frame();
    expect(screen.getByRole('heading', { name: 'Eintrag' })).toBeTruthy();
    // Its page a third to the left: the page above covers the screen, the window goes.
    left = -10000;
    await frame();
    await frame();
    expect(screen.queryByRole('heading', { name: 'Eintrag' })).toBeNull();
  });
});

describe('Sheet and the cursor (spec 0033, REQ-006)', () => {
  function Windows(props: { second: boolean }) {
    const field = (testID: string) => (
      <TextField label="Name" value="" onChangeText={() => undefined} autoFocus testID={testID} />
    );
    return (
      <>
        <Sheet visible onClose={() => undefined} title="Aktivität anlegen" size="m">
          {field('name')}
        </Sheet>
        <Sheet visible={props.second} onClose={() => undefined} title="Im Web suchen" size="l">
          {field('query')}
        </Sheet>
      </>
    );
  }

  it('a window opened right after another keeps the cursor in its own field (AC-035 of spec 0055)', () => {
    vi.useFakeTimers();
    try {
      const { rerender } = render(<Windows second={false} />);
      // The first window has given its field the cursor and still takes it back for a moment.
      act(() => vi.advanceTimersByTime(300));
      expect(document.activeElement).toBe(screen.getByTestId('name'));
      rerender(<Windows second />);
      act(() => vi.advanceTimersByTime(2_000));
      expect(document.activeElement).toBe(screen.getByTestId('query'));
    } finally {
      act(() => vi.runAllTimers());
      vi.useRealTimers();
    }
  });
});

describe('Sheet asking before it deletes (review 03.12., finding 41)', () => {
  it('on wider screens: "Endgültig löschen" not in the accent, "Abbrechen" beside it and no ✕', () => {
    setWindow(1440, 900);
    render(
      <ThemeProvider themeId="markthalle" mode="light">
        <Sheet
          visible
          onClose={() => undefined}
          title="„Review“ endgültig löschen?"
          size="m"
          testID="sheet"
          actions={{
            cancel: { label: 'Abbrechen', onPress: () => undefined },
            primary: { label: 'Endgültig löschen', destructive: true, onPress: () => undefined },
          }}
        >
          <Text>Alles wird gelöscht.</Text>
        </Sheet>
      </ThemeProvider>,
    );
    expect(screen.queryByTestId('sheet-close')).toBeNull();
    const confirm = screen.getByRole('button', { name: 'Endgültig löschen' });
    expect(confirm.style.backgroundColor).not.toBe('rgb(180, 65, 31)');
    expect(screen.getByRole('button', { name: 'Abbrechen' })).toBeTruthy();
  });
});

describe('Sheet deleting without red (spec 0171, REQ-007)', () => {
  const asking = (
    <ThemeProvider themeId="markthalle" mode="light">
      <Sheet
        visible
        onClose={() => undefined}
        title="„R5 Testposten“ löschen?"
        size="s"
        testID="sheet"
        actions={{
          cancel: { label: 'Abbrechen', onPress: () => undefined },
          primary: { label: 'Löschen', destructive: true, onPress: () => undefined },
        }}
      >
        <Text>Weg ist weg.</Text>
      </Sheet>
    </ThemeProvider>
  );
  const colorOf = (name: string) =>
    within(screen.getByRole('button', { name })).getByText(name).style.color;

  it('AC-015: on phones "Löschen" is in ink and "Abbrechen" grey, neither red nor accent', () => {
    setWindow(390, 844);
    render(asking);
    // markthalle light: text #2B2119, textMuted #6F6152.
    expect(colorOf('Löschen')).toBe('rgb(43, 33, 25)');
    expect(colorOf('Abbrechen')).toBe('rgb(111, 97, 82)');
  });

  it('AC-015: on wider screens "Löschen" is the filled button in ink, "Abbrechen" grey', () => {
    setWindow(1440, 900);
    render(asking);
    expect(colorOf('Löschen')).toBe('rgb(43, 33, 25)');
    expect(colorOf('Abbrechen')).toBe('rgb(111, 97, 82)');
  });

  it('AC-015: a window that does not delete keeps "Abbrechen" in the accent', () => {
    setWindow(390, 844);
    render(
      <ThemeProvider themeId="markthalle" mode="light">
        <Sheet
          visible
          onClose={() => undefined}
          title="Änderungen verwerfen?"
          size="s"
          testID="sheet"
          actions={{
            cancel: { label: 'Weiter bearbeiten', onPress: () => undefined },
            primary: { label: 'Verwerfen', onPress: () => undefined },
          }}
        >
          <Text>…</Text>
        </Sheet>
      </ThemeProvider>,
    );
    expect(colorOf('Verwerfen')).toBe('rgb(180, 65, 31)');
  });
});

describe('Sheet heads on wider screens (review 03.12., finding 42)', () => {
  it('a window with only its main action has "Abbrechen" beside it, which closes like ✕', () => {
    setWindow(1440, 900);
    const onClose = vi.fn();
    render(
      <Sheet
        visible
        onClose={onClose}
        title="Restaurant anlegen"
        size="m"
        testID="sheet"
        actions={{ primary: { label: 'Anlegen', onPress: () => undefined } }}
      >
        <Text>Name</Text>
      </Sheet>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('Sheet hands the focus back (review 03.12., findings 2/3)', () => {
  // Fake clocks, no sleeps (spec 0198, C11-05): the focus goes back on the next turn of the clock.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function Page(props: { open: boolean; mounted?: boolean; opener?: boolean }) {
    return (
      <>
        {props.opener === false ? null : (
          <Button label="Neu" onPress={() => undefined} testID="opener" />
        )}
        <Text variant="title" heading testID="page-title">
          Übersicht
        </Text>
        {props.mounted === false ? null : (
          <Sheet visible={props.open} onClose={() => undefined} title="Aktivität anlegen" size="m">
            <Button label="Anlegen" onPress={() => undefined} />
          </Sheet>
        )}
      </>
    );
  }

  it('closed with Escape or ✕: the button that opened it has the focus again', async () => {
    const { rerender } = render(<Page open={false} />);
    act(() => screen.getByTestId('opener').focus());
    rerender(<Page open />);
    expect(document.activeElement).not.toBe(screen.getByTestId('opener'));
    act(() => rerender(<Page open={false} />));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(document.activeElement).toBe(screen.getByTestId('opener'));
  });

  it('removed with its page state while open (the address closed it): the opener again', async () => {
    const { rerender } = render(<Page open={false} mounted={false} />);
    act(() => screen.getByTestId('opener').focus());
    rerender(<Page open />);
    act(() => rerender(<Page open mounted={false} />));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(document.activeElement).toBe(screen.getByTestId('opener'));
  });

  it('its opener went with what it created (a template): the page title takes the focus', async () => {
    const { rerender } = render(<Page open={false} />);
    act(() => screen.getByTestId('opener').focus());
    rerender(<Page open />);
    act(() => rerender(<Page open={false} opener={false} />));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(document.activeElement).toBe(screen.getByTestId('page-title'));
  });
});

describe('Sheet leaving with its page (spec 0029, REQ-001)', () => {
  const exitCopy = () => document.body.querySelector('[data-sheet-exit]');

  it('removed while open: an inert copy fades out over it and then goes', async () => {
    heldAnimations.on = true;
    try {
      const { unmount } = render(
        <Sheet visible onClose={() => undefined} title="Einplanen" size="m" testID="sheet">
          <Text>Inhalt</Text>
        </Sheet>,
      );
      unmount();
      await Promise.resolve();
      const copy = exitCopy();
      expect(copy).not.toBeNull();
      expect(copy?.hasAttribute('inert')).toBe(true);
      expect(copy?.querySelector('[data-testid="sheet"]')).not.toBeNull();
      expect(copy?.querySelector('[id]')).toBeNull();
      // Not a window any more: Escape and focus traps look for [aria-modal].
      expect(copy?.querySelector('[aria-modal]')).toBeNull();
      expect(copy?.querySelector('[role="dialog"]')).toBeNull();
      // Spec 0090: it goes once its glide has played (glide.ts).
      act(() => finishAnimations());
      expect(exitCopy()).toBeNull();
    } finally {
      heldAnimations.on = false;
    }
  });

  it('removed while it stood on the keyboard: the copy slides down past the screen edge, not only to the keyboard (Durchklick 27.11., B-03)', async () => {
    const { unmount } = render(
      <Sheet visible onClose={() => undefined} title="Zutat" size="m" testID="sheet">
        <Text>Inhalt</Text>
      </Sheet>,
    );
    heldAnimations.on = true;
    // The window 372 high, on a keyboard: from 12 to 384 of a screen 714 high.
    const panel = screen.getByTestId('sheet');
    Object.defineProperty(document.documentElement, 'clientHeight', {
      configurable: true,
      value: 714,
    });
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get() {
        return (this as HTMLElement).dataset.sheetPart === 'panel' ? 372 : 714;
      },
    });
    const rect = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function measure(this: HTMLElement) {
        // The modal's own root has no height of its own.
        const panelPart = this.dataset.sheetPart === 'panel';
        return { top: panelPart ? 12 : 0, bottom: panelPart ? 384 : 0 } as DOMRect;
      });
    expect(panel).toBeTruthy();
    try {
      unmount();
      await Promise.resolve();
      // The glide stand-in jumped to its end: where the copy's flight ends.
      const copyPanel = exitCopy()?.querySelector<HTMLElement>('[data-sheet-part="panel"]');
      expect(copyPanel?.style.transform).toMatch(/translateY\(702px\)$/);
    } finally {
      heldAnimations.on = false;
      heldAnimations.pending.length = 0;
      rect.mockRestore();
      Reflect.deleteProperty(HTMLElement.prototype, 'offsetHeight');
      Reflect.deleteProperty(document.documentElement, 'clientHeight');
    }
  });

  it('closed before it is removed: no copy, it has faded out already', async () => {
    const { rerender, unmount } = render(
      <Sheet visible onClose={() => undefined} title="Einplanen" size="m" />,
    );
    act(() => {
      rerender(<Sheet visible={false} onClose={() => undefined} title="Einplanen" size="m" />);
    });
    unmount();
    await Promise.resolve();
    expect(exitCopy()).toBeNull();
  });
});

describe('Sheet and the keyboard (spec 0032, REQ-002)', () => {
  const sheet = (
    <Sheet visible onClose={() => undefined} title="Reise eintragen" size="m" testID="sheet">
      <Text>Inhalt</Text>
    </Sheet>
  );

  it('AC-004: on a phone it sits on the keyboard and fills the visible area below the top gap', () => {
    setWindow(390, 844);
    render(sheet);
    act(() => keyboard.open(400));
    // A form grows with its content (spec 0033, decision 11), at most up to the top gap.
    expect(screen.getByTestId('sheet').style.maxHeight).toBe('388px');
    expect(screen.getByTestId('sheet-layer').style.paddingBottom).toBe('444px');
  });

  it('AC-005: once the keyboard closes it has its fixed size again', () => {
    setWindow(390, 844);
    render(sheet);
    act(() => keyboard.open(400));
    act(() => keyboard.close());
    expect(screen.getByTestId('sheet').style.maxHeight).toBe('760px');
  });
});

describe('Sheet actions (spec 0032, REQ-003)', () => {
  const save = vi.fn();
  const cancel = vi.fn();
  const close = vi.fn();
  const sheet = (withCancel: boolean, disabled = false) => (
    <Sheet
      visible
      onClose={close}
      title="Aufgabe bearbeiten"
      size="m"
      testID="sheet"
      actions={{
        primary: {
          label: 'Speichern',
          onPress: save,
          disabled,
          hint: disabled ? 'Offline – zum Bearbeiten brauchst du Netz' : undefined,
          testID: 'sheet-save',
        },
        ...(withCancel
          ? { cancel: { label: 'Abbrechen', onPress: cancel, testID: 'sheet-cancel' } }
          : {}),
      }}
    >
      <Text>Inhalt</Text>
    </Sheet>
  );

  it('AC-006: on a phone "Abbrechen", the title and "Speichern" stand in the header', () => {
    setWindow(390, 844);
    render(sheet(true));
    const header = screen.getByTestId('sheet-header');
    expect(within(header).getByRole('button', { name: 'Abbrechen' })).toBeTruthy();
    expect(within(header).getByText('Aufgabe bearbeiten')).toBeTruthy();
    expect(within(header).getByRole('button', { name: 'Speichern' })).toBeTruthy();
    expect(screen.queryByTestId('sheet-footer')).toBeNull();
    expect(screen.queryByTestId('sheet-close')).toBeNull();
  });

  it('AC-007: "Abbrechen" does what the sheet says; without one it closes like ✕', () => {
    setWindow(390, 844);
    const { unmount } = render(sheet(true));
    fireEvent.click(screen.getByTestId('sheet-cancel'));
    expect(cancel).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('sheet-save'));
    expect(save).toHaveBeenCalledTimes(1);
    unmount();
    render(sheet(false));
    fireEvent.click(screen.getByTestId('sheet-close'));
    expect(close).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('sheet-close').textContent).toBe('Abbrechen');
  });

  it('a window that keeps its changes on closing has no "Abbrechen" (cancel: null)', () => {
    setWindow(390, 844);
    render(
      <Sheet
        visible
        onClose={close}
        title="Lasagne"
        size="m"
        testID="sheet"
        actions={{
          primary: { label: 'Fertig', onPress: save, testID: 'sheet-done' },
          cancel: null,
        }}
      >
        <Text>Inhalt</Text>
      </Sheet>,
    );
    const header = screen.getByTestId('sheet-header');
    expect(within(header).queryByRole('button', { name: 'Abbrechen' })).toBeNull();
    expect(within(header).getByRole('button', { name: 'Fertig' })).toBeTruthy();
    // The empty left side balances the right button, so the title stays centred.
    expect(screen.getByTestId('sheet-balance')).toBeTruthy();
  });

  it('a step that only picks has "Zurück" in the header and nothing to confirm ("Rezept wählen")', () => {
    for (const phone of [true, false]) {
      setWindow(phone ? 390 : 1440, 900);
      const { unmount } = render(
        <Sheet
          visible
          onClose={close}
          title="Rezept wählen"
          size="l"
          testID="sheet"
          actions={{ cancel: { label: 'Zurück', onPress: cancel, testID: 'sheet-back' } }}
        >
          <Text>Inhalt</Text>
        </Sheet>,
      );
      const bar = screen.getByTestId(phone ? 'sheet-header' : 'sheet-footer');
      expect(
        within(bar)
          .getAllByRole('button')
          .map((button) => button.textContent),
      ).toEqual(['Zurück']);
      fireEvent.click(screen.getByTestId('sheet-back'));
      unmount();
    }
    expect(cancel).toHaveBeenCalledTimes(2);
  });

  it('AC-008: offline "Speichern" is greyed out and says why', () => {
    setWindow(390, 844);
    render(sheet(false, true));
    const button = screen.getByTestId('sheet-save');
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.getAttribute('aria-description')).toBe(
      'Offline – zum Bearbeiten brauchst du Netz',
    );
  });

  it('AC-009: on the desktop the buttons stay at the bottom and ✕ at the top', () => {
    setWindow(1280, 800);
    render(sheet(true));
    const footer = screen.getByTestId('sheet-footer');
    expect(within(footer).getByRole('button', { name: 'Speichern' })).toBeTruthy();
    expect(within(footer).getByRole('button', { name: 'Abbrechen' })).toBeTruthy();
    expect(screen.getByTestId('sheet-close')).toBeTruthy();
  });
});

describe('Sheet sizes and layout (spec 0005, REQ-003)', () => {
  const sheet = (size: 's' | 'm' | 'l') => (
    <Sheet visible onClose={() => undefined} title="Einplanen" size={size} testID="sheet">
      <Text>Inhalt</Text>
    </Sheet>
  );

  it('wider screens: a centred window of fixed size; s follows its content', () => {
    setWindow(1280, 800);
    const { rerender } = render(sheet('m'));
    const window = screen.getByTestId('sheet');
    expect(window.style.width).toBe('560px');
    expect(window.style.height).toBe('640px');
    rerender(sheet('l'));
    expect(screen.getByTestId('sheet').style.width).toBe('760px');
    expect(screen.getByTestId('sheet').style.height).toBe('680px');
    rerender(sheet('s'));
    expect(screen.getByTestId('sheet').style.width).toBe('440px');
    expect(screen.getByTestId('sheet').style.height).toBe('');
  });

  it('phones: a sheet from below over the full width; l keeps its height, m follows its content', () => {
    setWindow(390, 844);
    const { rerender } = render(sheet('l'));
    expect(screen.getByTestId('sheet').style.width).toBe('');
    expect(screen.getByTestId('sheet').style.height).toBe('760px');
    rerender(sheet('m'));
    expect(screen.getByTestId('sheet').style.height).toBe('');
    expect(screen.getByTestId('sheet').style.maxHeight).toBe('760px');
    rerender(sheet('s'));
    expect(screen.getByTestId('sheet').style.height).toBe('');
    expect(screen.getByTestId('sheet').style.maxHeight).toBe('422px');
  });

  it('spec 0029, AC-007: on phones the sheet ends above the home bar with its gap', () => {
    setWindow(390, 844);
    const { rerender } = render(sheet('m'));
    expect(screen.getByTestId('sheet').style.paddingBottom).toBe('12px');
    safeArea.insets = { top: 47, right: 0, bottom: 34, left: 0 };
    rerender(sheet('l'));
    expect(screen.getByTestId('sheet').style.paddingBottom).toBe('42px');
  });

  it('with reduced motion the sheet opens and closes all the same', () => {
    reducedMotion.value = true;
    setWindow(390, 844);
    const { rerender } = render(sheet('s'));
    expect(screen.getByRole('heading', { name: 'Einplanen' })).toBeTruthy();
    act(() => {
      rerender(
        <Sheet visible={false} onClose={() => undefined} title="Einplanen" size="s">
          <Text>Inhalt</Text>
        </Sheet>,
      );
    });
    expect(screen.queryByRole('heading', { name: 'Einplanen' })).toBeNull();
  });

  it('header above and footer below the scrolling middle', () => {
    const onSave = vi.fn();
    render(
      <Sheet
        visible
        onClose={() => undefined}
        title="Rezept wählen"
        size="l"
        header={<Text>Suche</Text>}
        footer={<Button label="Übernehmen" onPress={onSave} />}
      >
        <Text>Lasagne</Text>
      </Sheet>,
    );
    const dialog = screen.getByRole('dialog');
    const order = ['Rezept wählen', 'Suche', 'Lasagne', 'Übernehmen'].map((text) =>
      within(dialog).getByText(text),
    );
    for (let i = 1; i < order.length; i += 1) {
      expect(order[i - 1]!.compareDocumentPosition(order[i]!)).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
    }
    fireEvent.click(within(dialog).getByRole('button', { name: 'Übernehmen' }));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('Escape closes it on the web', () => {
    const onClose = vi.fn();
    render(
      <Sheet visible onClose={onClose} title="Einplanen" size="s">
        <Text>Inhalt</Text>
      </Sheet>,
    );
    act(() => {
      fireEvent.keyUp(document, { key: 'Escape' });
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('a drag inside the sheet does not reach the page behind it', () => {
    let seen: { page: unknown; control: unknown } | undefined;
    function Probe() {
      seen = {
        page: useContext(PageScrollContext),
        control: useContext(PageScrollControlContext),
      };
      return null;
    }
    render(
      <Screen scroll={false}>
        <Sheet visible onClose={() => undefined} title="Einplanen" size="m">
          <Probe />
        </Sheet>
      </Screen>,
    );
    expect(seen).toEqual({ page: undefined, control: undefined });
  });
});

describe('Toast with "Rückgängig" (spec 0005; spec 0019, AC-024)', () => {
  afterEach(() => {
    act(() => toast.hide());
    vi.useRealTimers();
  });

  const bottomOf = () => screen.getByTestId('toast').parentElement!.style.bottom;

  it('nothing to show: no toast', () => {
    render(<ToastHost />);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('stands in its own layer on the page, so an open window (Modal) never covers it', () => {
    const { container } = render(<ToastHost />);
    act(() => toast.show({ message: 'Gespeichert', actionLabel: 'Rückgängig', onAction: vi.fn() }));
    const alert = screen.getByRole('alert');
    expect(container.contains(alert)).toBe(false);
    expect(alert.closest('body')).toBe(document.body);
    act(() => toast.hide());
  });

  // The toast is an inverted surface: the accent on it is unreadable, in "Frisch" it is the ground
  // itself. The action has the page's ground as its colour, like the message.
  it.each(
    themeFamilies.flatMap((family) =>
      (['light', 'dark'] as const).map((mode) => [family.id, mode] as const),
    ),
  )('the action is as readable as the message (%s, %s)', (themeId, mode) => {
    render(
      <ThemeProvider themeId={themeId} mode={mode}>
        <ToastHost />
      </ThemeProvider>,
    );
    act(() => toast.show({ message: 'Gelöscht', actionLabel: 'Rückgängig', onAction: vi.fn() }));
    expect(getComputedStyle(screen.getByText('Rückgängig')).color).toBe(
      getComputedStyle(screen.getByText('Gelöscht')).color,
    );
    act(() => toast.hide());
  });

  it('shows the message as an alert, without action when none is given', () => {
    render(<ToastHost />);
    act(() => toast.show({ message: 'Gespeichert' }));
    const alert = screen.getByRole('alert');
    expect(within(alert).getByText('Gespeichert')).toBeTruthy();
    expect(within(alert).queryByRole('button')).toBeNull();
  });

  it('"Rückgängig" runs the action once and hides the toast; it does not expire', () => {
    const onAction = vi.fn();
    const onExpire = vi.fn();
    render(<ToastHost />);
    act(() =>
      toast.show({ message: 'Rezept gelöscht', actionLabel: 'Rückgängig', onAction, onExpire }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Rückgängig' }));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
    act(() => toast.hide());
    expect(onExpire).not.toHaveBeenCalled();
  });

  it('ends after five seconds; then the action is out of reach', () => {
    vi.useFakeTimers();
    const onExpire = vi.fn();
    render(<ToastHost />);
    act(() => toast.show({ message: 'Rezept gelöscht', actionLabel: 'Rückgängig', onExpire }));
    act(() => {
      vi.advanceTimersByTime(4999);
    });
    expect(screen.getByRole('alert')).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it('a new toast replaces the previous one, which expires', () => {
    const onExpire = vi.fn();
    render(<ToastHost />);
    act(() => toast.show({ message: 'Erster', onExpire }));
    act(() => toast.show({ message: 'Zweiter' }));
    expect(screen.queryByText('Erster')).toBeNull();
    expect(screen.getByText('Zweiter')).toBeTruthy();
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it('hide ends it without its action', () => {
    const onAction = vi.fn();
    const onExpire = vi.fn();
    render(<ToastHost />);
    act(() => toast.show({ message: 'Gelöscht', actionLabel: 'Rückgängig', onAction, onExpire }));
    act(() => toast.hide());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(onAction).not.toHaveBeenCalled();
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it('spec 0194, AC-001 (Y11-01): focus on the toast holds it past five seconds', () => {
    vi.useFakeTimers();
    render(<ToastHost />);
    act(() => toast.show({ message: 'Senf weg', actionLabel: 'Rückgängig', onAction: vi.fn() }));
    const action = screen.getByRole('button', { name: 'Rückgängig' });
    act(() => {
      vi.advanceTimersByTime(4000);
      action.focus();
      vi.advanceTimersByTime(10_000);
    });
    expect(screen.getByRole('alert')).toBeTruthy();
    act(() => {
      action.blur();
      vi.advanceTimersByTime(1999);
    });
    // One second was left; let go, it stays two.
    expect(screen.getByRole('alert')).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('spec 0194, AC-001 (Y11-01): the mouse alone on the message holds the toast', () => {
    vi.useFakeTimers();
    render(<ToastHost />);
    act(() => toast.show({ message: 'Senf weg', actionLabel: 'Rückgängig', onAction: vi.fn() }));
    const card = screen.getByRole('alert');
    // The card lets touches through, so the pointer is watched on the page.
    vi.spyOn(card, 'getBoundingClientRect').mockReturnValue(
      DOMRect.fromRect({ x: 100, y: 500, width: 300, height: 56 }),
    );
    const move = (x: number, y: number, pointerType = 'mouse') =>
      document.dispatchEvent(
        Object.assign(new MouseEvent('pointermove', { clientX: x, clientY: y }), { pointerType }),
      );
    act(() => {
      vi.advanceTimersByTime(4000);
      move(200, 520, 'touch');
      move(200, 520);
      vi.advanceTimersByTime(10_000);
    });
    expect(screen.getByRole('alert')).toBeTruthy();
    act(() => {
      move(20, 20);
      vi.advanceTimersByTime(2000);
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([
    ['the pointer leaves the window', () => document.dispatchEvent(new MouseEvent('pointerout'))],
    ['the window loses focus', () => window.dispatchEvent(new Event('blur'))],
  ])('AC-021: a toast held by the mouse expires after %s', (_name, leave) => {
    // Spec 0203 (C12-07): leaving over the toast sends no pointermove, so the hold must not stay.
    vi.useFakeTimers();
    render(<ToastHost />);
    act(() => toast.show({ message: 'Senf weg', actionLabel: 'Rückgängig', onAction: vi.fn() }));
    const card = screen.getByRole('alert');
    vi.spyOn(card, 'getBoundingClientRect').mockReturnValue(
      DOMRect.fromRect({ x: 100, y: 500, width: 300, height: 56 }),
    );
    act(() => {
      vi.advanceTimersByTime(4000);
      document.dispatchEvent(
        Object.assign(new MouseEvent('pointermove', { clientX: 200, clientY: 520 }), {
          pointerType: 'mouse',
        }),
      );
      vi.advanceTimersByTime(10_000);
    });
    expect(screen.getByRole('alert')).toBeTruthy();
    act(() => {
      leave();
      vi.advanceTimersByTime(2000);
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('AC-021: moving from the toast to another element does not release by itself', () => {
    vi.useFakeTimers();
    render(<ToastHost />);
    act(() => toast.show({ message: 'Senf weg', actionLabel: 'Rückgängig', onAction: vi.fn() }));
    const card = screen.getByRole('alert');
    vi.spyOn(card, 'getBoundingClientRect').mockReturnValue(
      DOMRect.fromRect({ x: 100, y: 500, width: 300, height: 56 }),
    );
    act(() => {
      vi.advanceTimersByTime(4000);
      document.dispatchEvent(
        Object.assign(new MouseEvent('pointermove', { clientX: 200, clientY: 520 }), {
          pointerType: 'mouse',
        }),
      );
      // Still inside the page: only a pointermove outside the card releases.
      document.dispatchEvent(new MouseEvent('pointerout', { relatedTarget: document.body }));
      vi.advanceTimersByTime(10_000);
    });
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it('spec 0194, AC-003 (Y11-01): after „Rückgängig“ the focus goes back where it was, not to the page', () => {
    render(
      <>
        <button type="button">Nächste Zeile</button>
        <ToastHost />
      </>,
    );
    const before = screen.getByRole('button', { name: 'Nächste Zeile' });
    before.focus();
    act(() => toast.show({ message: 'Senf weg', actionLabel: 'Rückgängig', onAction: vi.fn() }));
    const action = screen.getByRole('button', { name: 'Rückgängig' });
    act(() => action.focus());
    fireEvent.click(action);
    expect(document.activeElement).toBe(before);
  });

  it('AC-024: on phones it stands above the tab bar and the home bar', () => {
    setWindow(390, 844);
    const { rerender } = render(<ToastHost />);
    act(() => toast.show({ message: 'Gespeichert' }));
    // Tab bar 62 + gap 12.
    expect(bottomOf()).toBe('84px');
    safeArea.insets = { top: 47, right: 0, bottom: 34, left: 0 };
    rerender(<ToastHost />);
    // Safe area 34 + home bar gap 8 + tab bar 62 + gap 12.
    // Without a home bar of iOS (installed) the bar keeps the whole safe area (spec 0227).
    expect(bottomOf()).toBe('106px');
  });

  it('wider screens: near the bottom edge, there is no tab bar', () => {
    setWindow(1280, 800);
    render(<ToastHost />);
    act(() => toast.show({ message: 'Gespeichert' }));
    expect(bottomOf()).toBe('24px');
  });

  it('spec 0154, AC-019: a second button runs its own action once and hides the toast', () => {
    const onAction = vi.fn();
    const onSecondary = vi.fn();
    const onExpire = vi.fn();
    render(<ToastHost />);
    act(() =>
      toast.show({
        message: '2 Sätze eingetragen',
        actionLabel: 'Rückgängig',
        onAction,
        onExpire,
        secondary: { label: '1 Wert prüfen', onPress: onSecondary },
      }),
    );
    const alert = screen.getByRole('alert');
    fireEvent.click(within(alert).getByRole('button', { name: '1 Wert prüfen' }));
    expect(onSecondary).toHaveBeenCalledTimes(1);
    expect(onAction).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it('spec 0154, AC-019: `place: bottom` stays at the bottom over buttons there', () => {
    setWindow(1280, 800);
    const button = document.createElement('button');
    button.textContent = 'Tabelle';
    button.getBoundingClientRect = () =>
      ({ top: 730, bottom: 790, left: 0, right: 1280, width: 1280, height: 60 }) as DOMRect;
    document.body.append(button);
    try {
      render(<ToastHost />);
      act(() => toast.show({ message: 'Oben' }));
      expect(screen.getByTestId('toast').parentElement!.style.top).not.toBe('');
      act(() => toast.show({ message: 'Unten', place: 'bottom', duration: 10_000 }));
      expect(bottomOf()).toBe('24px');
    } finally {
      button.remove();
    }
  });

  it('spec 0178, AC-011: in a window its scrim and the page behind it are nothing to press', () => {
    setWindow(390, 844);
    const box = (node: HTMLElement, top: number, bottom: number) => {
      node.getBoundingClientRect = () =>
        ({ top, bottom, left: 0, right: 390, width: 390, height: bottom - top }) as DOMRect;
    };
    const behind = document.createElement('button');
    behind.textContent = 'Nachricht';
    box(behind, 0, 844);
    const window = document.createElement('div');
    window.setAttribute('aria-modal', 'true');
    const scrim = document.createElement('div');
    scrim.dataset.sheetPart = 'scrim';
    const close = document.createElement('div');
    close.setAttribute('role', 'button');
    box(close, 0, 844);
    scrim.append(close);
    const row = document.createElement('button');
    row.textContent = 'Tickets importieren';
    box(row, 700, 760);
    window.append(scrim, row);
    document.body.append(behind, window);
    try {
      render(<ToastHost />);
      act(() => toast.show({ message: '„R7c Prompt“ gelöscht' }));
      expect(screen.getByTestId('toast').parentElement!.style.top).not.toBe('');
    } finally {
      behind.remove();
      window.remove();
    }
  });

  it("spec 0215, AC-001 (A14-01): over the head's buttons the toast takes the tap itself, the button below gets none", () => {
    setWindow(390, 844);
    const box = (node: HTMLElement, top: number, bottom: number, left = 0, right = 390) => {
      node.getBoundingClientRect = () =>
        ({ top, bottom, left, right, width: right - left, height: bottom - top }) as DOMRect;
    };
    // "Einkaufen" mode: "Beenden" and "Zur Liste" in the head, a row of rows to the bottom.
    const end = document.createElement('button');
    end.textContent = 'Beenden';
    box(end, 4, 52, 150, 240);
    const back = document.createElement('button');
    back.textContent = 'Zur Liste';
    box(back, 4, 52, 280, 386);
    const rows = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((index) => {
      const row = document.createElement('button');
      row.textContent = `Posten ${index}`;
      box(row, 60 + index * 66, 120 + index * 66);
      return row;
    });
    document.body.append(end, back, ...rows);
    try {
      render(<ToastHost />);
      act(() =>
        toast.show({
          message: '„R Bravo“ unter „Woanders kaufen“',
          actionLabel: 'Rückgängig',
          onAction: () => undefined,
        }),
      );
      const card = screen.getByTestId('toast');
      expect(card.parentElement!.style.top).not.toBe('');
      expect(card.className).not.toContain(boxNoneClass());
    } finally {
      end.remove();
      back.remove();
      rows.forEach((row) => row.remove());
    }
  });

  it('spec 0215, AC-002 (A14-01): at the bottom over nothing the message still lets a finger scroll the page (spec 0075, AC-004)', () => {
    setWindow(390, 844);
    render(<ToastHost />);
    act(() =>
      toast.show({ message: 'Gespeichert', actionLabel: 'Rückgängig', onAction: () => undefined }),
    );
    const card = screen.getByTestId('toast');
    expect(card.className).toContain(boxNoneClass());
  });

  it('spec 0178, AC-019: a control scrolled out of the window counts for nothing, the toast goes to the free top', () => {
    setWindow(390, 844);
    const box = (node: HTMLElement, top: number, bottom: number) => {
      node.getBoundingClientRect = () =>
        ({ top, bottom, left: 0, right: 390, width: 390, height: bottom - top }) as DOMRect;
    };
    const window = document.createElement('div');
    window.setAttribute('aria-modal', 'true');
    const scroller = document.createElement('div');
    scroller.style.overflowY = 'auto';
    box(scroller, 180, 844);
    const hour = document.createElement('select');
    box(hour, 20, 60);
    const later = document.createElement('button');
    later.textContent = 'Vormerken';
    box(later, 740, 776);
    scroller.append(hour, later);
    window.append(scroller);
    document.body.append(window);
    try {
      render(<ToastHost />);
      act(() => toast.show({ message: 'R7c Lauf → Mi 23.12., Vormittag' }));
      expect(screen.getByTestId('toast').parentElement!.style.top).not.toBe('');
    } finally {
      window.remove();
    }
  });

  it('AC-024: a page with its own bottom bar keeps the toast above it while shown', () => {
    setWindow(390, 844);
    function StoreMode(props: { bar?: number }) {
      useToastClearance(props.bar);
      return null;
    }
    const { rerender } = render(
      <>
        <StoreMode bar={80} />
        <ToastHost />
      </>,
    );
    act(() => toast.show({ message: 'Abgehakt' }));
    expect(bottomOf()).toBe('92px');
    rerender(
      <>
        <StoreMode />
        <ToastHost />
      </>,
    );
    expect(bottomOf()).toBe('84px');
  });
});

describe('Sheet keeps the layout while open (spec 0215, REQ-002)', () => {
  function Probe(props: { open: boolean }) {
    const { isPhone, split, width } = useBreakpoint();
    return (
      <>
        <Text testID="probe">{`${isPhone ? 'phone' : 'wide'} ${split ? 'split' : 'single'} ${width}`}</Text>
        <Sheet visible={props.open} onClose={() => undefined} title="Aufgabe anlegen" size="m">
          <Text>Inhalt</Text>
        </Sheet>
      </>
    );
  }

  it('AC-003 (D14-02): resized narrower than a phone with a window open, the page keeps its layout until the window has gone', () => {
    setWindow(1440, 900);
    const { rerender } = render(<Probe open />);
    expect(screen.getByTestId('probe').textContent).toBe('wide split 1440');
    setWindow(600, 800);
    // The width is true, the layout stays: else the page is drawn anew and the typed text is gone.
    expect(screen.getByTestId('probe').textContent).toBe('wide split 600');
    rerender(<Probe open={false} />);
    act(() => finishAnimations());
    expect(screen.getByTestId('probe').textContent).toBe('phone single 600');
  });

  it('AC-003: without a window the layout follows the width at once', () => {
    setWindow(1440, 900);
    render(<Probe open={false} />);
    setWindow(600, 800);
    expect(screen.getByTestId('probe').textContent).toBe('phone single 600');
  });
});

describe('Sheet contentKey (spec 0107, REQ-005)', () => {
  const show = (contentKey: string, text: string) => (
    <Sheet
      visible
      onClose={() => undefined}
      title="Artikel"
      size="m"
      contentKey={contentKey}
      testID="sheet"
    >
      <Text>{text}</Text>
    </Sheet>
  );

  it('AC-021: the next entry in the same window starts at the top; the same one keeps its place', () => {
    const view = render(show('zwiebeln', 'Zwiebeln'));
    screen.getByTestId('sheet-content').scrollTop = 300;
    view.rerender(show('zwiebeln', 'Zwiebeln (geändert)'));
    expect(screen.getByTestId('sheet-content').scrollTop).toBe(300);
    view.rerender(show('knoblauch', 'Knoblauch'));
    expect(screen.getByTestId('sheet-content').scrollTop).toBe(0);
  });
});
