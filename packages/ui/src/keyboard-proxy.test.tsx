import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TextField } from './controls';
import {
  focusAfterChange,
  focusOnArrival,
  handOverKeyboard,
  openKeyboardNow,
} from './keyboard-proxy';
import { Sheet } from './overlay';
import { HANDOVER_MS } from './sheet-timing';
import { pointer } from '../test/setup';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15';
const userAgent = Object.getOwnPropertyDescriptor(window.navigator, 'userAgent');
const asIPhone = () =>
  Object.defineProperty(window.navigator, 'userAgent', { configurable: true, value: IPHONE });

let button: HTMLButtonElement;
let field: HTMLInputElement;

beforeEach(() => {
  vi.useFakeTimers();
  button = document.createElement('button');
  field = document.createElement('input');
  document.body.append(button, field);
});
afterEach(() => {
  act(() => vi.runAllTimers());
  vi.useRealTimers();
  button.remove();
  field.remove();
  if (userAgent) Object.defineProperty(window.navigator, 'userAgent', userAgent);
  else Reflect.deleteProperty(window.navigator, 'userAgent');
});

const focused = () => document.activeElement;

describe('openKeyboardNow (spec 0033, REQ-006, decision 10)', () => {
  it('AC-018: on an iPhone a tap focuses a hidden text field at once, so iOS opens the keyboard', () => {
    asIPhone();
    openKeyboardNow();
    const proxy = focused();
    expect(proxy).toBeInstanceOf(HTMLInputElement);
    const style = (proxy as HTMLInputElement).style;
    // 16 px or more, or iOS zooms in; in the page, but out of sight and out of the way.
    expect(parseFloat(style.fontSize)).toBeGreaterThanOrEqual(16);
    expect(style.display).not.toBe('none');
    expect(style.opacity).toBe('0');
    expect(proxy?.getAttribute('aria-hidden')).toBe('true');
    expect(proxy?.getAttribute('autocomplete')).toBe('off');
  });

  it('spec 0170, AC-001: a window with a number field first gets the number pad at once (SP-01)', () => {
    asIPhone();
    openKeyboardNow({ inputMode: 'numeric' });
    expect(focused()?.getAttribute('inputmode')).toBe('numeric');
    act(() => vi.runAllTimers());
    openKeyboardNow({ inputMode: 'decimal' });
    expect(focused()?.getAttribute('inputmode')).toBe('decimal');
    act(() => vi.runAllTimers());
    // A text window after it gets the letters again.
    openKeyboardNow();
    expect(focused()?.hasAttribute('inputmode')).toBe(false);
  });

  it('spec 0091, AC-017: the keyboard of the tap starts with a capital, as a title or a name needs it (U-23)', () => {
    asIPhone();
    openKeyboardNow();
    expect(focused()?.getAttribute('autocapitalize')).toBe('sentences');
  });

  it('spec 0168, AC-012 (TS-12): the keyboard of the tap has the traits of the field it goes to, as iOS keeps them on the hand-over', () => {
    asIPhone();
    openKeyboardNow({ autoCorrect: true, enterKeyHint: 'done' });
    expect(focused()?.getAttribute('autocorrect')).toBe('on');
    expect(focused()?.getAttribute('enterkeyhint')).toBe('done');
    // Without traits the next tap's keyboard has nothing to correct, as before (I-03).
    openKeyboardNow();
    expect(focused()?.getAttribute('autocorrect')).toBe('off');
    expect(focused()?.hasAttribute('enterkeyhint')).toBe(false);
  });

  it('AC-018: until the window takes it, nothing but a text field gets the focus', () => {
    asIPhone();
    openKeyboardNow();
    const proxy = focused();
    // A menu handing the focus back to its button would close the keyboard.
    button.focus();
    expect(focused()).toBe(proxy);
    expect(handOverKeyboard(field)).toBe(true);
    expect(focused()).toBe(field);
  });

  it('handed over, the hidden field leaves the page: a window closing gives the focus back to it, which kept the keyboard open (I-05)', () => {
    asIPhone();
    openKeyboardNow();
    const proxy = focused() as HTMLInputElement;
    expect(handOverKeyboard(field)).toBe(true);
    expect(proxy.isConnected).toBe(false);
    // react-native-web's modal hands the focus back to what had it before it opened.
    proxy.focus();
    expect(focused()).not.toBe(proxy);
  });

  it('gives up after a while when no window took the keyboard', () => {
    asIPhone();
    openKeyboardNow();
    act(() => vi.advanceTimersByTime(HANDOVER_MS));
    expect(focused()).toBe(document.body);
    button.focus();
    expect(focused()).toBe(button);
    expect(handOverKeyboard(field)).toBe(false);
    expect(focused()).not.toBe(field);
  });

  it('AC-017: does nothing with a mouse (not an iPhone or iPad)', () => {
    openKeyboardNow();
    expect(focused()).toBe(document.body);
    expect(handOverKeyboard(field)).toBe(false);
  });

  it('AC-018: a window opened by such a tap puts the cursor into its field once it stands (I-04)', () => {
    asIPhone();
    openKeyboardNow();
    const proxy = focused();
    render(
      <Sheet visible onClose={() => undefined} title="Neues Rezept" size="m">
        <TextField label="Titel" value="" onChangeText={() => undefined} autoFocus testID="title" />
      </Sheet>,
    );
    // While it slides in, the hidden field keeps the keyboard.
    expect(focused()).toBe(proxy);
    act(() => vi.advanceTimersByTime(300));
    expect(focused()).toBe(screen.getByTestId('title'));
  });

  it('a field of a window that focuses itself (no claim) takes the keyboard once the window stands', () => {
    asIPhone();
    openKeyboardNow();
    function Search() {
      return <input data-testid="search" ref={(node) => node?.focus()} />;
    }
    render(
      <Sheet visible onClose={() => undefined} title="Suchen" size="m">
        <Search />
      </Sheet>,
    );
    act(() => vi.advanceTimersByTime(300));
    expect(focused()).toBe(screen.getByTestId('search'));
  });

  it('AC-020: a window that only shows takes nothing; the keyboard is let go', () => {
    asIPhone();
    render(
      <Sheet visible onClose={() => undefined} title="Bad putzen" size="m">
        <TextField label="Notiz" value="" onChangeText={() => undefined} testID="note" />
      </Sheet>,
    );
    expect(focused()).not.toBe(screen.getByTestId('note'));
    expect(focused()).not.toBeInstanceOf(HTMLInputElement);
  });

  it('a text to go on writing: the cursor stands at its end ("Notiz" of the Übersicht, spec 0076)', () => {
    const note = document.createElement('textarea');
    note.value = 'Auflauf im Kühlschrank';
    document.body.append(note);
    for (const iPhone of [false, true]) {
      if (iPhone) asIPhone();
      note.blur();
      // Where a browser leaves the cursor of a text the page opens with.
      note.setSelectionRange(0, 0);
      focusAfterChange(
        () => undefined,
        () => note,
      );
      expect(focused()).toBe(note);
      expect(note.selectionStart).toBe(note.value.length);
    }
    // A place chosen in the text stays.
    note.blur();
    note.setSelectionRange(3, 3);
    focusAfterChange(
      () => undefined,
      () => note,
    );
    expect(note.selectionStart).toBe(3);
    note.remove();
  });

  it('tapped in a window with fields, the window does not pull the cursor into its own first field', () => {
    asIPhone();
    const trip = (adding: boolean) => (
      <>
        <Sheet visible onClose={() => undefined} title="Mallorca" size="l">
          <TextField label="Notiz" value="" onChangeText={() => undefined} testID="trip-note" />
        </Sheet>
        <Sheet visible={adding} onClose={() => undefined} title="Packstück" size="s">
          <TextField
            label="Packstück"
            value=""
            onChangeText={() => undefined}
            autoFocus
            testID="trip-item"
          />
        </Sheet>
      </>
    );
    const { rerender } = render(trip(false));
    act(() => vi.advanceTimersByTime(2000));
    act(() => openKeyboardNow());
    expect(focused()).not.toBe(screen.getByTestId('trip-note'));
    rerender(trip(true));
    act(() => vi.advanceTimersByTime(300));
    expect(focused()).toBe(screen.getByTestId('trip-item'));
    act(() => vi.advanceTimersByTime(2000));
    rerender(trip(false));
    act(() => vi.advanceTimersByTime(1000));
    // Closed, nothing opens the keyboard again for a field nobody tapped.
    expect(focused()).not.toBe(screen.getByTestId('trip-note'));
  });
});

describe('focusOnArrival (spec 0121; spec 0117, REQ-012)', () => {
  afterEach(() => {
    pointer.fine = false;
  });

  it('AC-001: on an iPhone the field of a page just opened stays without the cursor', () => {
    asIPhone();
    focusOnArrival(field);
    expect(focused()).toBe(document.body);
  });

  it('AC-001: on an iPhone it takes no keyboard a tap held for it either', () => {
    // No tap leading to the agent asks for one any more; one still held is not taken over mid-slide.
    asIPhone();
    openKeyboardNow();
    focusOnArrival(field);
    expect(focused()).not.toBe(field);
  });

  it('AC-005: on an Android phone (touch) the field stays without the cursor', () => {
    focusOnArrival(field);
    expect(focused()).toBe(document.body);
  });

  it('AC-007: with a mouse or a trackpad the field takes the cursor', () => {
    pointer.fine = true;
    focusOnArrival(field);
    expect(focused()).toBe(field);
  });
});

describe('spec 0181: the cursor goes only where the app or the finger sends it (REQ-001)', () => {
  /** Every element `focus()` ran on, in order; installed before the fields mount. */
  const watchFocus = () => vi.spyOn(HTMLElement.prototype, 'focus');
  const others = (focus: ReturnType<typeof watchFocus>, ...fields: HTMLElement[]) =>
    focus.mock.contexts.filter((element) => !fields.includes(element as HTMLElement));

  it('AC-001: on an iPhone the cursor goes from field to field and stays there: nothing hops in between (F9-01)', () => {
    asIPhone();
    const focus = watchFocus();
    render(
      <>
        <TextField label="Titel" value="R9a" onChangeText={() => undefined} testID="title" />
        <TextField label="Raum" value="" onChangeText={() => undefined} testID="room" />
      </>,
    );
    const title = screen.getByTestId('title');
    const room = screen.getByTestId('room');
    act(() => title.focus());
    act(() => vi.advanceTimersByTime(3000));
    act(() => room.focus());
    act(() => vi.advanceTimersByTime(3000));
    expect(focused()).toBe(room);
    expect(others(focus, title, room)).toEqual([]);
    focus.mockRestore();
  });

  it('AC-002: „Weiter bearbeiten“ hands the field the keyboard of the tap, and later nothing takes it away (F9-02, E9-01)', () => {
    asIPhone();
    render(<TextField label="Titel" value="R9a" onChangeText={() => undefined} testID="title" />);
    const title = screen.getByTestId('title');
    act(() => vi.advanceTimersByTime(1000));
    const focus = watchFocus();
    act(() =>
      focusAfterChange(
        () => undefined,
        () => title,
      ),
    );
    expect(focused()).toBe(title);
    const handedOver = focus.mock.contexts.length;
    act(() => vi.advanceTimersByTime(3000));
    expect(focused()).toBe(title);
    expect(focus.mock.contexts.slice(handedOver)).toEqual([]);
    focus.mockRestore();
  });

  it('AC-003: a field emptied with the cursor in it („+“, Enter) keeps the cursor without a hop', () => {
    asIPhone();
    const line = (value: string) => (
      <TextField label="Was fehlt?" value={value} onChangeText={() => undefined} testID="line" />
    );
    const { rerender } = render(line('R9a hose'));
    const input = screen.getByTestId('line');
    act(() => input.focus());
    act(() => vi.advanceTimersByTime(3000));
    const focus = watchFocus();
    rerender(line(''));
    act(() => vi.advanceTimersByTime(3000));
    expect(focused()).toBe(input);
    expect(focus).not.toHaveBeenCalled();
    focus.mockRestore();
  });
});
