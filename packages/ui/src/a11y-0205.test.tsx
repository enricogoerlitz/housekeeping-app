import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { pointer } from '../test/setup';
import { Menu } from './choice';
import { Button } from './controls';
import { FoldGroup } from './fold-group';
import { Sheet, ToastHost, toast } from './overlay';
import { Text } from './primitives';
import { Screen, ScreenHeader, useLargeTitle } from './shell';
import { firstLineWords } from './title-fit';

// Spec 0205 (Review 12): roles, levels, focus and hover of the shared building blocks.

/** The window size react-native-web reads (jsdom reports 0 × 0, a phone). */
function setWindow(width: number, height: number) {
  const root = document.documentElement;
  Object.defineProperty(root, 'clientWidth', { configurable: true, value: width });
  Object.defineProperty(root, 'clientHeight', { configurable: true, value: height });
  act(() => {
    window.dispatchEvent(new Event('resize'));
  });
}

afterEach(async () => {
  setWindow(0, 0);
  cleanup();
  await Promise.resolve();
  document.body.querySelectorAll('[data-sheet-exit]').forEach((copy) => copy.remove());
  pointer.fine = false;
});

describe('headings (REQ-003, Y12-03)', () => {
  const fold = (level: 1 | 2) => (
    <FoldGroup
      title={level === 1 ? 'Ragù' : 'Soße'}
      note="3 Zutaten"
      level={level}
      expanded
      onToggle={() => undefined}
      expandedLabel="aufgeklappt"
      collapsedLabel="zugeklappt"
    >
      <Text>Mehl</Text>
    </FoldGroup>
  );

  it('AC-003: a group is level 3 under the section, its subgroup level 4', () => {
    render(
      <>
        {fold(1)}
        {fold(2)}
      </>,
    );
    const levels = screen.getAllByRole('heading').map((node) => node.getAttribute('aria-level'));
    expect(levels).toEqual(['3', '4']);
  });

  it('AC-003: a page with its big title in the content has no second heading in the bar', () => {
    setWindow(1280, 800);
    function Page() {
      // The page registers its big title like DetailTitle does.
      const largeTitle = useLargeTitle();
      return (
        <Text ref={largeTitle} variant="title" heading testID="big">
          Lasagne
        </Text>
      );
    }
    render(
      <Screen header={<ScreenHeader title="Lasagne" titleOnScroll onBack={() => undefined} />}>
        <Page />
      </Screen>,
    );
    const lasagne = screen.getAllByRole('heading', { name: 'Lasagne' });
    expect(lasagne.map((node) => node.getAttribute('aria-level'))).toEqual(['1']);
  });

  it('AC-005: without a big title in the content the bar title stays a heading', () => {
    setWindow(1280, 800);
    render(<ScreenHeader title="Rezept bearbeiten" titleOnScroll onBack={() => undefined} />);
    expect(screen.getByRole('heading', { name: 'Rezept bearbeiten' })).toBeTruthy();
  });
});

describe('toast focus (REQ-004, Y12-04)', () => {
  function Rows() {
    const [gone, setGone] = useState(false);
    return (
      <>
        {gone ? null : (
          <button
            type="button"
            data-testid="row-senf-gone"
            onClick={() => {
              setGone(true);
              toast.show({
                message: 'Senf nicht da',
                actionLabel: 'Rückgängig',
                onAction: () => setGone(false),
              });
            }}
          >
            Senf nicht da
          </button>
        )}
        <button type="button">Nächste Zeile</button>
        <input aria-label="Posten hinzufügen" />
        <ToastHost />
      </>
    );
  }

  it('AC-006: after „Rückgängig“ the focus is on the row that came back, not in the field before the toast', async () => {
    render(<Rows />);
    const row = screen.getByRole('button', { name: 'Senf nicht da' });
    row.focus();
    fireEvent.click(row);
    // The row is gone; the screen moved the focus on, then the keyboard tabbed to the toast.
    act(() => screen.getByRole('button', { name: 'Nächste Zeile' }).focus());
    act(() => screen.getByRole('textbox', { name: 'Posten hinzufügen' }).focus());
    const action = screen.getByRole('button', { name: 'Rückgängig' });
    act(() => action.focus());
    fireEvent.click(action);
    // The toast goes first; the row the undo brings back is drawn a moment later.
    await act(async () => {
      await new Promise((done) => requestAnimationFrame(done));
      await new Promise((done) => requestAnimationFrame(done));
    });
    expect(document.activeElement?.getAttribute('data-testid')).toBe('row-senf-gone');
  });

  it('AC-007: when the first place is gone for good, the first later one still there takes it', () => {
    render(
      <>
        <button type="button">Nächste Zeile</button>
        <input aria-label="Posten hinzufügen" />
        <ToastHost />
      </>,
    );
    const lost = document.createElement('button');
    document.body.appendChild(lost);
    lost.focus();
    act(() => toast.show({ message: 'Senf weg', actionLabel: 'Rückgängig', onAction: vi.fn() }));
    lost.remove();
    act(() => screen.getByRole('button', { name: 'Nächste Zeile' }).focus());
    act(() => screen.getByRole('textbox', { name: 'Posten hinzufügen' }).focus());
    const action = screen.getByRole('button', { name: 'Rückgängig' });
    act(() => action.focus());
    fireEvent.click(action);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Nächste Zeile' }));
  });
});

describe('windows and menus (REQ-006, Y12-06)', () => {
  it('AC-011: the shell around a menu carries its name', async () => {
    setWindow(1280, 800);
    render(
      <Menu
        trigger="icon"
        icon="ellipsis"
        label="Mehr"
        accessibilityLabel="Mehr zur Einkaufsliste"
        options={[{ value: 'a', label: 'Erledigte entfernen' }]}
        onChange={() => undefined}
        testID="mehr"
      />,
    );
    fireEvent.click(screen.getByTestId('mehr'));
    const menu = await screen.findByRole('menu');
    const dialog = menu.closest('[aria-modal]');
    // react-native-web gives it `role="dialog"` once it is the top layer.
    expect(dialog?.getAttribute('aria-label')).toBe('Mehr zur Einkaufsliste');
  });

  it('AC-012: a window under another one is hidden from screen readers while it is covered', () => {
    const { rerender } = render(
      <>
        <Sheet visible onClose={() => undefined} title="Aufgabe anlegen" size="m" testID="below">
          <Text>Titel</Text>
        </Sheet>
        <Sheet
          visible
          onClose={() => undefined}
          title="Änderungen verwerfen?"
          size="s"
          testID="top"
        >
          <Text>Frage</Text>
        </Sheet>
      </>,
    );
    const below = screen.getByTestId('below').closest('[aria-modal]');
    expect(below?.getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByTestId('top').closest('[aria-modal]')?.getAttribute('aria-hidden')).toBe(
      null,
    );
    rerender(
      <>
        <Sheet visible onClose={() => undefined} title="Aufgabe anlegen" size="m" testID="below">
          <Text>Titel</Text>
        </Sheet>
        <Sheet
          visible={false}
          onClose={() => undefined}
          title="Änderungen verwerfen?"
          size="s"
          testID="top"
        >
          <Text>Frage</Text>
        </Sheet>
      </>,
    );
    expect(
      screen.getByTestId('below').closest('[aria-modal]')?.getAttribute('aria-hidden'),
    ).toBeNull();
  });
});

describe('text links under the mouse (REQ-007, Y12-08)', () => {
  it('AC-013: hovered, a link keeps its full colour and is underlined', () => {
    pointer.fine = true;
    render(<Button label="Foto ändern" variant="link" size="sm" onPress={() => undefined} />);
    const button = screen.getByRole('button', { name: 'Foto ändern' });
    fireEvent.pointerEnter(button, { pointerType: 'mouse' });
    expect(button.style.opacity).toBe('1');
    expect(screen.getByText('Foto ändern').style.textDecorationLine).toBe('underline');
  });

  it('other buttons still lighten a little under the mouse', () => {
    pointer.fine = true;
    render(<Button label="Speichern" onPress={() => undefined} />);
    const button = screen.getByRole('button', { name: 'Speichern' });
    fireEvent.pointerEnter(button, { pointerType: 'mouse' });
    expect(button.style.opacity).toBe('0.9');
  });
});

describe('firstLineWords (REQ-014, A12-06)', () => {
  // A stand-in for the canvas: 10 px per character.
  const measure = (text: string) => text.length * 10;

  it('AC-023: the whole words that fit make the first line, the rest goes to the second', () => {
    expect(firstLineWords('Eislaufen (Hohenschönhausen)', 120, measure)).toEqual({
      lead: 'Eislaufen',
      rest: '(Hohenschönhausen)',
    });
    expect(firstLineWords('Reste von Mango-Curry-Spezial', 150, measure)).toEqual({
      lead: 'Reste von',
      rest: 'Mango-Curry-Spezial',
    });
  });

  it('AC-024: when the first word does not fit there is no first line', () => {
    expect(firstLineWords('Kichererbsensuppe', 80, measure)).toBeUndefined();
    expect(firstLineWords('Kichererbsensuppe mit Brot', 80, measure)).toBeUndefined();
  });

  it('a title that fits whole needs no split', () => {
    expect(firstLineWords('Bouldern', 120, measure)).toBeUndefined();
  });
});
