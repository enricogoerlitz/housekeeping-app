import { createRef, useState, type ReactNode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { View, type HostInstance } from 'react-native';

import {
  Button,
  Checkbox,
  CheckboxMark,
  Chip,
  ChipView,
  IconButton,
  Stars,
  SwitchRow,
  TextField,
  keyboardFocus,
  keyboardFocusRing,
  keyboardFocused,
} from './controls';
import { keepScrolls } from './field-grow';
import { SheetFocusContext } from './sheet-focus';
import { ThemeProvider } from './theme-context';
import { DEFAULT_THEME_ID, getTheme } from './themes';
import { pointer } from '../test/setup';

/** The accessible description the browser reads (`aria-description`, AC-048 of 0023). */
function description(element: HTMLElement): string {
  return element.getAttribute('aria-description') ?? '';
}

/** jsdom keeps `scrollHeight` on Element: a mock on HTMLElement is taken away again, not kept. */
function restoreScrollHeight(own: PropertyDescriptor | undefined) {
  if (own) Object.defineProperty(HTMLElement.prototype, 'scrollHeight', own);
  else Reflect.deleteProperty(HTMLElement.prototype, 'scrollHeight');
}

describe('Button (AC-029)', () => {
  it('is a button named by its label and presses', () => {
    const onPress = vi.fn();
    render(<Button label="Speichern" onPress={onPress} />);
    const button = screen.getByRole('button', { name: 'Speichern' });
    fireEvent.click(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('disabled: says so and does not press', () => {
    const onPress = vi.fn();
    render(<Button label="Speichern" onPress={onPress} disabled hint="Offline" />);
    const button = screen.getByRole('button', { name: 'Speichern' });
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(description(button)).toBe('Offline');
    fireEvent.click(button);
    expect(onPress).not.toHaveBeenCalled();
  });
});

/** The invisible area a small control reaches out with: 44 pt at least (review 03.12., 43). */
function hitArea(control: HTMLElement): { width: number; height: number } {
  const area = control.querySelector('[data-hit-area]') as HTMLElement | null;
  const out = (side: string) => -parseFloat(area?.style.getPropertyValue(side) || '0');
  const own = (name: 'width' | 'height', fallback: number) =>
    parseFloat(control.style.getPropertyValue(name)) || fallback;
  return {
    width: own('width', 0) + out('left') + out('right'),
    height: own('height', 0) + out('top') + out('bottom'),
  };
}

describe('Checkbox (AC-029)', () => {
  it('review 03.12., finding 43: a 26 pt box reaches 44 pt with the finger', () => {
    render(<Checkbox label="Bad putzen erledigt" checked={false} onChange={() => undefined} />);
    const box = screen.getByRole('checkbox', { name: 'Bad putzen erledigt' });
    expect(hitArea(box)).toEqual({ width: 44, height: 44 });
  });

  it('is a checkbox with its name and state, and toggles', () => {
    const onChange = vi.fn();
    render(<Checkbox label="Milch" checked={false} onChange={onChange} />);
    const box = screen.getByRole('checkbox', { name: 'Milch' });
    expect(box.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(box);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('checked and disabled', () => {
    const onChange = vi.fn();
    render(<Checkbox label="Milch" checked onChange={onChange} disabled />);
    const box = screen.getByRole('checkbox', { name: 'Milch' });
    expect(box.getAttribute('aria-checked')).toBe('true');
    expect(box.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(box);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('SwitchRow (AC-029)', () => {
  it('is a switch named by its label with its state, and switches', () => {
    const onValueChange = vi.fn();
    render(<SwitchRow label="Tagesüberblick" value={false} onValueChange={onValueChange} />);
    const toggle = screen.getByRole('switch', { name: 'Tagesüberblick' });
    expect((toggle as HTMLInputElement).checked).toBe(false);
    fireEvent.click(toggle);
    expect(onValueChange).toHaveBeenCalledWith(true);
  });

  it('on and disabled', () => {
    render(<SwitchRow label="Tagesüberblick" value onValueChange={() => undefined} disabled />);
    const toggle = screen.getByRole('switch', { name: 'Tagesüberblick' }) as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    expect(toggle.disabled).toBe(true);
  });

  it('spec 0192, REQ-009: disabled looks greyed out like other disabled controls', () => {
    render(<SwitchRow label="Entwurf" value onValueChange={() => undefined} disabled />);
    let element: HTMLElement | null = screen.getByRole('switch', { name: 'Entwurf' });
    while (element && element.style.opacity === '') element = element.parentElement;
    expect(element?.style.opacity).toBe('0.45');
  });

  it('with details: the text is a button of its own beside the switch', () => {
    const onDetail = vi.fn();
    render(
      <SwitchRow
        label="Tagesüberblick"
        value
        onValueChange={() => undefined}
        onDetail={onDetail}
        detailLabel="Tagesüberblick einstellen"
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Tagesüberblick einstellen' }));
    expect(onDetail).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('switch')).toBeTruthy();
  });
});

describe('keyboard focus ring (spec 0019, REQ-002)', () => {
  const theme = getTheme(DEFAULT_THEME_ID, 'light');

  it('keyboardFocus: only a :focus-visible target counts; without a way to tell it does', () => {
    expect(keyboardFocus({ target: { matches: () => true } })).toBe(true);
    expect(keyboardFocus({ target: { matches: () => false } })).toBe(false);
    expect(keyboardFocus({})).toBe(true);
  });

  it('keyboardFocusRing: no ring without focus, a 2 px outline with keyboard focus', () => {
    expect(keyboardFocusRing(theme, false)).toBeNull();
    expect(keyboardFocusRing(theme, undefined)).toBeNull();
    render(<Button label="Speichern" />);
    act(() => screen.getByRole('button', { name: 'Speichern' }).focus());
    expect(keyboardFocused(true)).toBe(true);
    expect(keyboardFocusRing(theme, true)).toMatchObject({ outlineWidth: 2, outlineOffset: 2 });
  });

  it("a click focus (not :focus-visible) gets no ring, not even the browser's own", () => {
    render(<Button label="Speichern" />);
    const button = screen.getByRole('button', { name: 'Speichern' });
    act(() => button.focus());
    const matches = vi.spyOn(button, 'matches').mockReturnValue(false);
    expect(keyboardFocused(true)).toBe(false);
    expect(keyboardFocusRing(theme, true)).toEqual({ outlineStyle: 'none' });
    matches.mockRestore();
  });

  it('spec 0203, AC-013 (T12-03): a focus by script after a tap shows no ring, also where the browser counts it :focus-visible', () => {
    render(<Button label="Weiter bearbeiten" />);
    const button = screen.getByRole('button', { name: 'Weiter bearbeiten' });
    document.dispatchEvent(new Event('pointerdown'));
    act(() => button.focus());
    const matches = vi.spyOn(button, 'matches').mockReturnValue(true);
    expect(keyboardFocused(true)).toBe(false);
    expect(keyboardFocusRing(theme, true)).toEqual({ outlineStyle: 'none' });
    expect(button.style.outlineStyle).toBe('none');
    matches.mockRestore();
    // The keyboard again for the tests after this one.
    fireEvent.keyDown(document.body, { key: 'Tab' });
  });

  it('D-07 (review 0004): while a text field has the cursor no button shows a ring', () => {
    // A button's `focused` may still be true from a window that moved the focus on; the text
    // field is :focus-visible, but the ring belongs to the field, not to the button.
    render(<TextField label="Name" testID="name" />);
    act(() => (screen.getByTestId('name') as HTMLInputElement).focus());
    expect(keyboardFocused(true)).toBe(false);
    expect(keyboardFocusRing(theme, true)).toEqual({ outlineStyle: 'none' });
  });

  it('a control focused by keyboard draws the outline', () => {
    render(<Button label="Speichern" />);
    const button = screen.getByRole('button', { name: 'Speichern' });
    expect(button.style.outlineWidth).toBe('');
    act(() => button.focus());
    expect(button.style.outlineWidth).toBe('2px');
  });
});

describe('Button variants', () => {
  it('accessibilityLabel says more than the label (spec 0027, AC-039)', () => {
    render(
      <Button
        label="Löschen"
        accessibilityLabel="Rezept Paella löschen"
        variant="ghost"
        icon="trash"
        size="sm"
        full
      />,
    );
    expect(screen.getByRole('button', { name: 'Rezept Paella löschen' })).toBeTruthy();
    expect(screen.getByText('Löschen')).toBeTruthy();
  });

  it('secondary and link buttons press like the primary one', () => {
    const onPress = vi.fn();
    render(
      <>
        <Button label="Abbrechen" variant="secondary" onPress={onPress} />
        <Button label="Mehr" variant="link" onPress={onPress} />
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mehr' }));
    expect(onPress).toHaveBeenCalledTimes(2);
  });
});

describe('IconButton', () => {
  it('is a button named by its label and presses', () => {
    const onPress = vi.fn();
    render(<IconButton icon="pencil" label="Bearbeiten" onPress={onPress} testID="edit" />);
    const button = screen.getByRole('button', { name: 'Bearbeiten' });
    expect(button.querySelector('svg')).not.toBeNull();
    fireEvent.click(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('spec 0067: "live" (a running dictation) is outlined, never filled like "Senden"', () => {
    render(
      <>
        <IconButton icon="mic" label="Diktat beenden" variant="live" testID="mic" />
        <IconButton icon="send" label="Senden" variant="filled" testID="send" />
      </>,
    );
    const mic = screen.getByTestId('mic');
    const send = screen.getByTestId('send');
    expect(mic.style.borderTopWidth || mic.style.borderWidth).toBe('2px');
    expect(mic.style.backgroundColor).not.toBe(send.style.backgroundColor);
    expect(mic.getAttribute('aria-pressed')).toBe('true');
  });

  it('disabled: says so and does not press', () => {
    const onPress = vi.fn();
    render(
      <IconButton icon="pencil" label="Bearbeiten" onPress={onPress} disabled hint="Offline" />,
    );
    const button = screen.getByRole('button', { name: 'Bearbeiten' });
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(description(button)).toBe('Offline');
    fireEvent.click(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('hands its node to `ref`, so the focus can return to it', () => {
    const ref = createRef<HostInstance>();
    render(
      <>
        <IconButton ref={ref} icon="x" label="Schließen" variant="filled" size={36} />
        <IconButton icon="plus" label="Neu" variant="soft" color="accent" />
      </>,
    );
    act(() => ref.current?.focus());
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Schließen' }));
  });

  it('AC-005 (0047): touchFrame keeps a 44 × 44 tap area around a smaller button on the web', () => {
    const onPress = vi.fn();
    render(
      <IconButton
        icon="share"
        label="Teilen"
        variant="soft"
        size={32}
        touchFrame
        onPress={onPress}
      />,
    );
    const button = screen.getByRole('button', { name: 'Teilen' });
    // react-native-web ignores hitSlop: the button itself is the 44 × 44 frame …
    expect(button.style.width).toBe('44px');
    expect(button.style.height).toBe('44px');
    // … whose negative margin keeps the layout of a 32 pt button …
    expect(button.style.marginTop).toBe('-6px');
    expect(button.style.marginLeft).toBe('-6px');
    // … and the visible circle inside stays 32 pt.
    const circle = button.firstElementChild as HTMLElement;
    expect(circle.style.width).toBe('32px');
    expect(circle.style.height).toBe('32px');
    fireEvent.click(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('spec 0075, AC-053: "Antwort anhalten" is a filled square on a quiet bubble, not the accent', () => {
    render(
      <ThemeProvider themeId="markthalle" mode="light">
        <IconButton icon="square" iconFilled label="Antwort anhalten" variant="soft" />
      </ThemeProvider>,
    );
    const button = screen.getByRole('button', { name: 'Antwort anhalten' });
    const glyph = button.querySelector('svg');
    expect(glyph?.getAttribute('fill')).not.toBe('none');
    expect(glyph?.getAttribute('fill')).toBe(glyph?.getAttribute('stroke'));
    expect(button.style.backgroundColor).not.toBe('');
  });

  it('spec 0058, AC-008: in "Wolke" an icon button sits on a soft bubble', () => {
    render(
      <ThemeProvider themeId="wolke" mode="light">
        <IconButton icon="bell" label="Mitteilungen" />
      </ThemeProvider>,
    );
    const button = screen.getByRole('button', { name: 'Mitteilungen' });
    expect(button.style.borderTopLeftRadius).toBe('48% 55%');
    expect(button.style.borderBottomRightRadius).toBe('46% 55%');
    expect(button.style.backgroundColor).toBe('rgb(248, 220, 227)');
  });

  it('spec 0058, AC-010: in "Markthalle" a plain icon button stays a circle without fill', () => {
    render(
      <ThemeProvider themeId="markthalle" mode="light">
        <IconButton icon="bell" label="Mitteilungen" />
      </ThemeProvider>,
    );
    const button = screen.getByRole('button', { name: 'Mitteilungen' });
    expect(button.style.borderTopLeftRadius).toBe('20px');
    expect(button.style.backgroundColor).toBe('');
  });

  it('review 03.12., finding 33: a toggle ("Favorit") is flat like its neighbours while off, pressed and filled while on', () => {
    const { rerender } = render(
      <ThemeProvider themeId="markthalle" mode="light">
        <IconButton icon="heart" label="Favorit" toggled={false} />
      </ThemeProvider>,
    );
    const button = screen.getByRole('button', { name: 'Favorit' });
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(button.style.backgroundColor).toBe('');
    rerender(
      <ThemeProvider themeId="markthalle" mode="light">
        <IconButton icon="heart" label="Favorit" toggled />
      </ThemeProvider>,
    );
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.style.backgroundColor).not.toBe('');
  });

  it('plain: a fine pointer hovering shades it', () => {
    pointer.fine = true;
    render(<IconButton icon="x" label="Schließen" />);
    const button = screen.getByRole('button', { name: 'Schließen' });
    const before = button.style.backgroundColor;
    fireEvent.pointerEnter(button, { pointerType: 'mouse' });
    expect(button.style.backgroundColor).not.toBe(before);
  });
});

describe('Chip', () => {
  it('review 03.12., finding 43: a 36 pt chip reaches 44 pt high with the finger, looking the same', () => {
    render(<Chip label="Favoriten" onPress={() => undefined} />);
    const chip = screen.getByRole('button', { name: 'Favoriten' });
    expect(chip.style.minHeight).toBe('36px');
    expect(36 + hitArea(chip).height).toBe(44);
  });

  it('without onPress it is a static label, no button', () => {
    render(<Chip label="Vegan" tone="essen" icon="leaf" />);
    expect(screen.getByText('Vegan')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('a toggle: a pressed button with its state', () => {
    const onPress = vi.fn();
    render(<Chip label="Vegan" selected onPress={onPress} icon="leaf" />);
    const chip = screen.getByRole('button', { name: 'Vegan' });
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    // Spec 0194, AC-016 (Y11-07): aria-selected is not allowed on a button.
    expect(chip.getAttribute('aria-selected')).toBeNull();
    fireEvent.click(chip);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('removable: shows ✕, has its own name and is no toggle', () => {
    const onPress = vi.fn();
    render(
      <Chip
        label="Vegan"
        removable
        accessibilityLabel="Vegan entfernen"
        tone="essen"
        onPress={onPress}
      />,
    );
    const chip = screen.getByRole('button', { name: 'Vegan entfernen' });
    expect(chip.getAttribute('aria-pressed')).toBeNull();
    expect(chip.querySelectorAll('svg')).toHaveLength(1);
    fireEvent.click(chip);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('with a detail line: both lines name it ("Mi 25.11.")', () => {
    render(<Chip label="Mi" detail="25.11." onPress={() => undefined} />);
    expect(screen.getByRole('button', { name: 'Mi 25.11.' })).toBeTruthy();
    expect(screen.getByText('25.11.')).toBeTruthy();
  });

  it('disabled: says so and does not press', () => {
    const onPress = vi.fn();
    render(<Chip label="Vegan" disabled hint="Offline" onPress={onPress} />);
    const chip = screen.getByRole('button', { name: 'Vegan' });
    expect(chip.getAttribute('aria-disabled')).toBe('true');
    expect(chip.getAttribute('aria-pressed')).toBe('false');
    expect(description(chip)).toBe('Offline');
    fireEvent.click(chip);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('spec 0067: with onRemove the chip opens on a tap and has its own ✕ to remove it', () => {
    const onPress = vi.fn();
    const onRemove = vi.fn();
    render(
      <Chip
        label="Rezept.pdf"
        onPress={onPress}
        onRemove={onRemove}
        removeLabel="Rezept.pdf entfernen"
        accessibilityLabel="Rezept.pdf ansehen"
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Rezept.pdf ansehen' }));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onRemove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Rezept.pdf entfernen' }));
    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('spec 0067: a small chip in a slim field is lower than the default one', () => {
    render(
      <>
        <Chip label="Rezepte" size="sm" onPress={() => undefined} testID="small" />
        <Chip label="Rezepte" onPress={() => undefined} testID="normal" />
      </>,
    );
    const height = (id: string) => parseFloat(screen.getByTestId(id).style.minHeight);
    expect(height('small')).toBe(30);
    expect(height('normal')).toBe(36);
  });

  it('spec 0170 (SP-17): choosing a chip keeps its width, so a row of chips does not wrap anew', () => {
    render(
      <>
        <Chip label="Bouldern" onPress={() => undefined} testID="off" />
        <Chip label="Bouldern" selected onPress={() => undefined} testID="on" />
      </>,
    );
    const border = (id: string) => screen.getByTestId(id).style.borderTopWidth;
    expect(border('on')).toBe(border('off'));
  });

  it('a fine pointer hovering an unselected chip shades it', () => {
    pointer.fine = true;
    render(<Chip label="Vegan" onPress={() => undefined} />);
    const chip = screen.getByRole('button', { name: 'Vegan' });
    const before = chip.style.backgroundColor;
    fireEvent.pointerEnter(chip, { pointerType: 'mouse' });
    expect(chip.style.backgroundColor).not.toBe(before);
  });
});

describe('ChipView as a radio', () => {
  it('is a radio with aria-checked and no pressed or selected state', () => {
    const onPress = vi.fn();
    render(<ChipView role="radio" label="Mittag" selected fill onPress={onPress} />);
    const radio = screen.getByRole('radio', { name: 'Mittag' });
    expect(radio.getAttribute('aria-checked')).toBe('true');
    expect(radio.getAttribute('aria-pressed')).toBeNull();
    expect(radio.getAttribute('aria-selected')).toBeNull();
    fireEvent.click(radio);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('Checkbox and CheckboxMark', () => {
  it('a checkbox without onChange cannot be pressed', () => {
    render(<Checkbox label="Milch" checked={false} />);
    expect(screen.getByRole('checkbox', { name: 'Milch' }).getAttribute('aria-disabled')).toBe(
      'true',
    );
  });

  it('CheckboxMark: only the look, no focusable checkbox of its own', () => {
    const { container, rerender } = render(<CheckboxMark checked={false} />);
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(container.querySelector('svg')).toBeNull();
    rerender(<CheckboxMark checked />);
    expect(container.querySelector('svg')).not.toBeNull();
  });
});

describe('SwitchRow details', () => {
  it('the detail button carries the description and can be disabled', () => {
    const onDetail = vi.fn();
    render(
      <SwitchRow
        label="Tagesüberblick"
        description="Jeden Morgen um 7"
        value
        onValueChange={() => undefined}
        onDetail={onDetail}
        detailLabel="Tagesüberblick einstellen"
        detailDisabled
        testID="row"
      />,
    );
    const detail = screen.getByRole('button', {
      name: 'Tagesüberblick einstellen, Jeden Morgen um 7',
    });
    expect(detail.getAttribute('data-testid')).toBe('row-detail');
    expect(detail.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(detail);
    expect(onDetail).not.toHaveBeenCalled();
    expect(screen.getByRole('switch', { name: 'Tagesüberblick' })).toBeTruthy();
  });
});

/** One finger at `x` on `target`; the responder system reads both touch lists. */
function touch(
  type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel',
  target: HTMLElement,
  x: number,
) {
  const point = { identifier: 0, target, clientX: x, clientY: 0, pageX: x, pageY: 0 };
  const ended = type === 'touchEnd' || type === 'touchCancel';
  fireEvent[type](target, { touches: ended ? [] : [point], changedTouches: [point] });
}

/** Stars drawn filled (a half star counts its filled half). */
function filledStars(slider: HTMLElement): number {
  return [...slider.querySelectorAll('svg')].filter((svg) => svg.getAttribute('fill') !== 'none')
    .length;
}

describe('Stars (spec 0011, REQ-004)', () => {
  it('read only: one image named by the value', () => {
    render(<Stars value={4.5} />);
    const image = screen.getByRole('img', { name: '4,5 von 5 Sternen' });
    expect(image.getAttribute('aria-valuenow')).toBeNull();
    expect(image.getAttribute('tabindex')).not.toBe('0');
    expect(filledStars(image)).toBe(5);
  });

  it('changeable: one slider with its label, range and value text', () => {
    render(<Stars value={3} onChange={() => undefined} label="Deine Bewertung" />);
    const slider = screen.getByRole('slider', { name: 'Deine Bewertung' });
    expect(slider.getAttribute('aria-valuemin')).toBe('0');
    expect(slider.getAttribute('aria-valuemax')).toBe('5');
    expect(slider.getAttribute('aria-valuenow')).toBe('3');
    expect(slider.getAttribute('aria-valuetext')).toBe('3 von 5 Sternen');
  });

  it('without a label the value is the name', () => {
    render(<Stars value={2} onChange={() => undefined} />);
    expect(screen.getByRole('slider', { name: '2 von 5 Sternen' })).toBeTruthy();
  });

  it('keyboard: arrows step by half a star, Home and End jump, other keys do nothing', () => {
    const onChange = vi.fn();
    render(<Stars value={3} onChange={onChange} label="Bewertung" />);
    const slider = screen.getByRole('slider', { name: 'Bewertung' });
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    fireEvent.keyDown(slider, { key: 'ArrowUp' });
    fireEvent.keyDown(slider, { key: 'ArrowLeft' });
    fireEvent.keyDown(slider, { key: 'ArrowDown' });
    fireEvent.keyDown(slider, { key: 'Home' });
    fireEvent.keyDown(slider, { key: 'End' });
    fireEvent.keyDown(slider, { key: 'a' });
    expect(onChange.mock.calls).toEqual([[3.5], [3.5], [2.5], [2.5], [0.5], [5]]);
  });

  it('keyboard: a step that changes nothing or leaves it unrated is not reported', () => {
    const onChange = vi.fn();
    const { rerender } = render(<Stars value={5} onChange={onChange} label="Bewertung" />);
    fireEvent.keyDown(screen.getByRole('slider'), { key: 'End' });
    rerender(<Stars value={0} onChange={onChange} label="Bewertung" />);
    fireEvent.keyDown(screen.getByRole('slider'), { key: 'ArrowLeft' });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('a tap on the left half of a star sets half a star, on the right half the full star', () => {
    const onChange = vi.fn();
    render(<Stars value={1} onChange={onChange} testID="stars" />);
    const left = screen.getByTestId('stars-3-half');
    touch('touchStart', left, 0);
    touch('touchEnd', left, 0);
    const right = screen.getByTestId('stars-4');
    touch('touchStart', right, 0);
    touch('touchEnd', right, 0);
    expect(onChange.mock.calls).toEqual([[2.5], [4]]);
  });

  it('dragging along the stars previews, letting go sets', () => {
    const onChange = vi.fn();
    render(<Stars value={1} onChange={onChange} testID="stars" size={20} />);
    const slider = screen.getByRole('slider');
    const first = screen.getByTestId('stars-1-half');
    touch('touchStart', first, 2);
    // Pitch 21: x = 2 + 63 lies in the left half of the fourth star.
    touch('touchMove', first, 65);
    expect(filledStars(slider)).toBe(4);
    expect(onChange).not.toHaveBeenCalled();
    touch('touchEnd', first, 65);
    expect(onChange).toHaveBeenCalledWith(3.5);
  });

  it('the system taking the gesture sets nothing', () => {
    const onChange = vi.fn();
    render(<Stars value={1} onChange={onChange} testID="stars" />);
    const star = screen.getByTestId('stars-4');
    touch('touchStart', star, 0);
    touch('touchCancel', star, 0);
    expect(onChange).not.toHaveBeenCalled();
    expect(filledStars(screen.getByRole('slider'))).toBe(1);
  });

  it('mouse: hovering previews the stars, leaving shows the saved value again', () => {
    render(<Stars value={2} onChange={() => undefined} testID="stars" />);
    const slider = screen.getByRole('slider');
    expect(filledStars(slider)).toBe(2);
    const star = screen.getByTestId('stars-4');
    fireEvent.pointerEnter(slider, { clientX: 70, clientY: 10 });
    fireEvent.pointerMove(star, { clientX: 71, clientY: 10 });
    expect(filledStars(slider)).toBe(4);
    fireEvent.pointerLeave(slider);
    expect(filledStars(slider)).toBe(2);
  });

  it('spec 0079: stars that slide under a resting mouse stay as they are until it moves', () => {
    const onChange = vi.fn();
    render(<Stars value={0} onChange={onChange} testID="stars" />);
    const slider = screen.getByRole('slider');
    const star = screen.getByTestId('stars-4');
    // What the browser sends for the new place of the page, without any movement.
    fireEvent.pointerEnter(slider, { clientX: 70, clientY: 10 });
    fireEvent.pointerEnter(star, { clientX: 70, clientY: 10 });
    fireEvent.pointerMove(star, { clientX: 70, clientY: 10 });
    expect(filledStars(slider)).toBe(0);
    fireEvent.pointerMove(star, { clientX: 70, clientY: 11 });
    expect(filledStars(slider)).toBe(4);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('spec 0167, REQ-016: a click sets the stars in a window that holds the focus itself', () => {
    const onChange = vi.fn();
    render(
      <View testID="window" {...({ tabIndex: -1 } as object)}>
        <Stars value={0} onChange={onChange} testID="stars" />
      </View>,
    );
    const window = screen.getByTestId('window');
    act(() => window.focus());
    const star = screen.getByTestId('stars-3');
    // The browser's default of a mouse press: the focus goes to the stars, the window blurs, and
    // react-native-web ends the gesture of everything inside the blurred element.
    if (fireEvent.mouseDown(star, { button: 0 })) act(() => screen.getByRole('slider').focus());
    fireEvent.mouseUp(star, { button: 0 });
    expect(onChange).toHaveBeenCalledWith(3);
  });

  it('disabled: shows the value, says so, and does not react', () => {
    const onChange = vi.fn();
    render(
      <Stars value={2} onChange={onChange} disabled hint="Offline" label="Bewertung" testID="s" />,
    );
    const slider = screen.getByRole('slider', { name: 'Bewertung' });
    expect(slider.getAttribute('aria-disabled')).toBe('true');
    expect(description(slider)).toBe('Offline');
    expect(slider.getAttribute('tabindex')).not.toBe('0');
    expect(screen.queryByTestId('s-3')).toBeNull();
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('keyboard focus draws the ring around the stars', () => {
    render(<Stars value={2} onChange={() => undefined} label="Bewertung" />);
    const slider = screen.getByRole('slider');
    act(() => slider.focus());
    expect(slider.style.outlineWidth).toBe('2px');
    act(() => slider.blur());
    expect(slider.style.outlineWidth).toBe('');
  });
});

describe('TextField', () => {
  it('spec 0238: takes a button beside its label, and the label stays the name of the field alone', () => {
    const onPress = vi.fn();
    render(
      <TextField
        label="Notiz"
        value=""
        labelRight={<IconButton icon="paperclip" label="PDF hinzufügen" onPress={onPress} />}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'PDF hinzufügen' }));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('textbox', { name: 'Notiz' })).toBeTruthy();
    expect(document.activeElement?.tagName).not.toBe('INPUT');
  });

  const scrollIntoView = vi.fn();
  afterEach(() => {
    scrollIntoView.mockReset();
    delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  it('the visible label names the input; typing reports the text', () => {
    const onChangeText = vi.fn();
    render(<TextField label="Titel" value="" onChangeText={onChangeText} hint="Kurz und klar" />);
    const input = screen.getByRole('textbox', { name: 'Titel' });
    fireEvent.change(input, { target: { value: 'Paella' } });
    expect(onChangeText).toHaveBeenCalledWith('Paella');
    expect(screen.getByText('Titel')).toBeTruthy();
    expect(screen.getByText('Kurz und klar')).toBeTruthy();
  });

  it('spec 0067, REQ-004: content above the text stands inside the field, backspace reaches onKeyPress', () => {
    const onKeyPress = vi.fn();
    render(
      <TextField
        accessibilityLabel="Nachricht"
        value=""
        top={<View testID="badges" />}
        onKeyPress={onKeyPress}
        testID="message"
      />,
    );
    const input = screen.getByRole('textbox', { name: 'Nachricht' });
    // The badges and the input share the field's frame.
    expect(screen.getByTestId('badges').parentElement?.parentElement).toBe(
      input.parentElement?.parentElement,
    );
    fireEvent.keyDown(input, { key: 'Backspace' });
    expect(onKeyPress).toHaveBeenCalled();
  });

  it('spec 0067, AC-005: the first badge does not mount the input anew, so it keeps the cursor', () => {
    const field = (top: ReactNode) => (
      <TextField accessibilityLabel="Nachricht" value="" top={top} testID="message" />
    );
    const { rerender } = render(field(null));
    const before = screen.getByRole('textbox', { name: 'Nachricht' });
    rerender(field(<View testID="badges" />));
    expect(screen.getByRole('textbox', { name: 'Nachricht' })).toBe(before);
    rerender(field(null));
    expect(screen.getByRole('textbox', { name: 'Nachricht' })).toBe(before);
  });

  it('D-05 (review 0004): `invalid` marks a narrow field whose message stands below its row', () => {
    render(
      <>
        <TextField label="Menge" value="viel" invalid testID="amount" />
        <TextField label="Zusatz" value="" testID="note" />
      </>,
    );
    const frame = (id: string) => screen.getByTestId(id).parentElement as HTMLElement;
    expect(frame('amount').style.borderTopColor).not.toBe(frame('note').style.borderTopColor);
    expect(screen.getByTestId('amount').getAttribute('aria-invalid')).toBe('true');
    expect(screen.queryByTestId('amount-error')).toBeNull();
  });

  it('spec 0075, AC-070, AC-071: `listening` rings the field in its own colour, else no ring', () => {
    const { rerender } = render(
      <>
        <TextField
          accessibilityLabel="Nachricht"
          value=""
          listening
          composer
          grow
          multiline
          testID="live"
        />
        <TextField accessibilityLabel="Notiz" value="" composer grow multiline testID="calm" />
      </>,
    );
    const frame = (id: string) => screen.getByTestId(id).parentElement as HTMLElement;
    const listening = getTheme(DEFAULT_THEME_ID, 'light').colors.listening;
    const probe = document.createElement('div');
    probe.style.color = listening;
    expect(frame('live').style.borderTopColor).toBe(probe.style.color);
    expect(frame('live').style.boxShadow).toContain(probe.style.color);
    expect(frame('calm').style.borderTopColor).not.toBe(probe.style.color);
    expect(frame('calm').style.boxShadow).not.toContain(probe.style.color);
    rerender(
      <TextField accessibilityLabel="Nachricht" value="" composer grow multiline testID="live" />,
    );
    expect(frame('live').style.borderTopColor).not.toBe(probe.style.color);
  });

  it('without a label: accessibilityLabel, else the placeholder names it', () => {
    render(
      <>
        <TextField accessibilityLabel="Suche" placeholder="Rezepte suchen" round />
        <TextField placeholder="Notiz" multiline />
      </>,
    );
    expect(screen.getByRole('textbox', { name: 'Suche' })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Notiz' })).toBeTruthy();
  });

  describe('multiline: the corner pulls it taller (spec 0074, AC-009)', () => {
    const scrollHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight');
    afterEach(() => {
      restoreScrollHeight(scrollHeight);
    });

    function Notes() {
      const [value, setValue] = useState('');
      return (
        <TextField
          accessibilityLabel="KI-Prompt"
          value={value}
          onChangeText={setValue}
          multiline
          testID="prompt"
        />
      );
    }

    it('AC-009: can be pulled taller without a limit', () => {
      render(<Notes />);
      const input = screen.getByTestId('prompt');
      expect(input.style.resize).toBe('vertical');
      expect(input.style.maxHeight).toBe('');
    });

    it('AC-009: grows with its text so all of it stays in view', () => {
      render(<Notes />);
      const input = screen.getByTestId('prompt');
      Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
        configurable: true,
        get: () => 240,
      });
      fireEvent.change(input, { target: { value: 'eins\nzwei\ndrei\nvier\nfünf\nsechs' } });
      expect(input.style.minHeight).toBe('240px');
    });

    it('AC-009: the agent composer keeps its own size', () => {
      render(
        <TextField accessibilityLabel="Nachricht" multiline grow composer round testID="chat" />,
      );
      expect(screen.getByTestId('chat').style.resize).not.toBe('vertical');
    });

    it('spec 0104, AC-006: the composer text has room for the selection handles, nothing moves', () => {
      render(
        <TextField accessibilityLabel="Nachricht" multiline grow composer round testID="chat" />,
      );
      const { style } = screen.getByTestId('chat');
      // One line stays 34 high (5 + 24 + 5): the room inside is taken back outside.
      expect(style.paddingLeft).toBe('6px');
      expect(style.marginLeft).toBe('-6px');
      expect(style.paddingTop).toBe('13px');
      expect(style.marginTop).toBe('-8px');
      expect(style.height).toBe('50px');
    });
  });

  describe('fill: a long text field that takes the window down to its footer (spec 0101, AC-012)', () => {
    it('AC-012: the field and its frame take the height left, at least 200 px; the text scrolls inside', () => {
      render(
        <TextField
          label="Prompt"
          multiline
          fill
          value=""
          onChangeText={() => undefined}
          testID="p"
        />,
      );
      const input = screen.getByTestId('p');
      expect(parseFloat(input.style.minHeight)).toBeGreaterThanOrEqual(200);
      expect(input.style.resize).not.toBe('vertical');
      expect(input.style.alignSelf).toBe('stretch');
      const frame = input.parentElement as HTMLElement;
      const group = frame.parentElement as HTMLElement;
      expect(frame.style.flexGrow).toBe('1');
      expect(group.style.flexGrow).toBe('1');
    });
  });

  describe('grow: the composer field (spec 0062, decision 14)', () => {
    const scrollHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight');
    afterEach(() => {
      restoreScrollHeight(scrollHeight);
    });

    function Composer(props: { initial?: string }) {
      const [value, setValue] = useState(props.initial ?? '');
      return (
        <TextField
          accessibilityLabel="Was soll noch anders sein?"
          value={value}
          onChangeText={setValue}
          multiline
          grow
          round
          testID="wish"
        />
      );
    }

    it('AC-033: starts one line high, not as a tall box', () => {
      render(<Composer />);
      const input = screen.getByTestId('wish');
      expect(input.getAttribute('rows')).toBe('1');
      expect(input.style.height).toBe('46px');
    });

    it('AC-033: grows with its text and is one line again when emptied', () => {
      render(<Composer />);
      const input = screen.getByTestId('wish');
      Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
        configurable: true,
        get: () => 68,
      });
      fireEvent.change(input, {
        target: { value: 'nimm Räuchertofu statt Bohnen und mehr Chili' },
      });
      expect(input.style.height).toBe('68px');
      fireEvent.change(input, { target: { value: '' } });
      expect(input.style.height).toBe('46px');
    });

    it('spec 0149, REQ-001: empty, it is as high as its placeholder, so a long example is not cut off', () => {
      const example = 'z. B. Bankdrücken 8x60, 8x70';
      // Measured at no height, the placeholder takes two lines on a narrow phone.
      Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
        configurable: true,
        get(this: HTMLTextAreaElement) {
          return this.value === example ? 68 : 46;
        },
      });
      render(
        <TextField
          accessibilityLabel="Mitschrift"
          value=""
          placeholder={example}
          multiline
          grow
          round
          testID="note"
        />,
      );
      const input = screen.getByTestId('note') as HTMLTextAreaElement;
      expect(input.style.height).toBe('68px');
      // The measuring leaves the field empty.
      expect(input.value).toBe('');
    });

    it('spec 0091, AC-020: deleting down to one line makes it one line again, not only when empty (U-45)', () => {
      render(<Composer />);
      const input = screen.getByTestId('wish');
      // The browser measures a textarea at least as high as it stands; at no height, its text.
      let lines = 2;
      Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
        configurable: true,
        get(this: HTMLElement) {
          const text = 24 + 22 * lines;
          return this.style.height === '0px' ? text : Math.max(parseFloat(this.style.height), text);
        },
      });
      fireEvent.change(input, {
        target: { value: 'nimm Räuchertofu statt Bohnen\nund mehr Chili' },
      });
      expect(input.style.height).toBe('68px');
      lines = 1;
      fireEvent.change(input, { target: { value: 'nimm Räuchertofu' } });
      expect(input.style.height).toBe('46px');
    });

    it('AC-017: typing in the middle of a long note keeps the scroll position of the field', () => {
      render(<Composer />);
      const input = screen.getByTestId('wish') as HTMLTextAreaElement;
      let top = 500;
      Object.defineProperty(input, 'scrollTop', {
        configurable: true,
        get: () => top,
        set: (v: number) => {
          top = v;
        },
      });
      // Measured at no height, the browser clamps the scroll position of the field.
      Object.defineProperty(input, 'scrollHeight', {
        configurable: true,
        get() {
          if (input.style.height === '0px') top = 0;
          return 400;
        },
      });
      input.focus();
      fireEvent.change(input, { target: { value: 'a'.repeat(50) } });
      input.setSelectionRange(10, 10);
      fireEvent.change(input, { target: { value: 'a'.repeat(51) } });
      expect(top).toBe(500);
    });

    it('AC-018: typing at the end grows the field and keeps the caret in view', () => {
      const field = (value: string) => (
        <TextField accessibilityLabel="Notiz" value={value} multiline grow followEnd testID="n" />
      );
      const view = render(field(''));
      const input = screen.getByTestId('n') as HTMLTextAreaElement;
      let top = 0;
      Object.defineProperty(input, 'scrollTop', {
        configurable: true,
        get: () => top,
        set: (v: number) => {
          top = v;
        },
      });
      Object.defineProperty(input, 'scrollHeight', { configurable: true, get: () => 90 });
      input.focus();
      view.rerender(field('eine lange Notiz'));
      expect(input.style.height).toBe('90px');
      expect(top).toBe(90);
    });

    it('spec 0067 (preview 28.11.): words of a dictation grow the field and keep its end in view', () => {
      const field = (value: string) => (
        <TextField
          accessibilityLabel="Nachricht"
          value={value}
          onChangeText={() => undefined}
          multiline
          grow
          growLines={4.5}
          followEnd
          editable={false}
          testID="dictated"
        />
      );
      const { rerender } = render(field('Milch'));
      Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
        configurable: true,
        get: () => 90,
      });
      rerender(field('Milch und Eier und Brot und noch viel mehr, was gerade gesagt wird'));
      const input = screen.getByTestId('dictated') as HTMLTextAreaElement;
      expect(input.style.height).toBe('90px');
      expect(input.scrollTop).toBe(90);
    });
  });

  it('spec 0032, AC-010: no autofill from contacts, except for an e-mail address', () => {
    render(
      <>
        <TextField label="Titel" value="" onChangeText={() => undefined} testID="title" />
        <TextField
          label="Google-Adresse"
          value=""
          keyboardType="email-address"
          onChangeText={() => undefined}
          testID="mail"
        />
      </>,
    );
    expect(screen.getByTestId('title').getAttribute('autocomplete')).toBe('off');
    expect(screen.getByTestId('mail').getAttribute('autocomplete')).toBe('email');
  });

  it('spec 0033, AC-014: titles and names carry a name of their own that iOS does not read as a contact', () => {
    render(
      <>
        <TextField label="Name" value="" onChangeText={() => undefined} testID="name" />
        <TextField label="Titel" value="" onChangeText={() => undefined} testID="title" />
      </>,
    );
    const name = screen.getByTestId('name').getAttribute('name') ?? '';
    const title = screen.getByTestId('title').getAttribute('name') ?? '';
    expect(name).toMatch(/^hksearch\d+$/);
    expect(title).toMatch(/^hksearch\d+$/);
    expect(name).not.toBe(title);
    expect(screen.getByTestId('name').getAttribute('id')).toBe(name);
    expect(screen.getByTestId('name').getAttribute('autocomplete')).toBe('off');
  });

  describe('on an iPhone (review 0003, N-1)', () => {
    const userAgent = Object.getOwnPropertyDescriptor(window.navigator, 'userAgent');
    afterEach(() => {
      if (userAgent) Object.defineProperty(window.navigator, 'userAgent', userAgent);
      else Reflect.deleteProperty(window.navigator, 'userAgent');
    });
    const asIPhone = () =>
      Object.defineProperty(window.navigator, 'userAgent', {
        configurable: true,
        value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15',
      });

    it('spec 0033, AC-014: label, placeholder and accessible name hide their contact words', () => {
      asIPhone();
      render(
        <TextField
          label="Name"
          placeholder="z. B. Kuckhoffstraße 12"
          value=""
          onChangeText={() => undefined}
          testID="name"
        />,
      );
      const input = screen.getByTestId('name');
      expect(input.getAttribute('aria-label')).toBe('N\u2060ame');
      expect(input.getAttribute('placeholder')).toBe('z. B. Kuckhoffs\u2060traße 12');
      expect(screen.getByText('N\u2060ame')).toBeTruthy();
      expect(input.getAttribute('autocomplete')).toBe('off');
      expect(input.getAttribute('name')).toMatch(/^hksearch\d+$/);
    });

    it('composer polish 28.11.: a tap into the composer takes the cursor without scrolling the page', () => {
      asIPhone();
      render(
        <TextField
          accessibilityLabel="Nachricht"
          value="Milch"
          onChangeText={() => undefined}
          multiline
          grow
          composer
          testID="chat"
        />,
      );
      const input = screen.getByTestId('chat') as HTMLTextAreaElement;
      const focus = vi.spyOn(input, 'focus');
      const finger = (x: number, y: number) => ({
        identifier: 0,
        force: 1,
        clientX: x,
        clientY: y,
        pageX: x,
        pageY: y,
        target: input,
      });
      fireEvent.touchStart(input, {
        touches: [finger(100, 800)],
        changedTouches: [finger(100, 800)],
      });
      // Safari's own focus (and its scroll to the field) is prevented, the app focuses in place.
      expect(fireEvent.touchEnd(input, { changedTouches: [finger(102, 801)] })).toBe(false);
      expect(focus).toHaveBeenCalledWith({ preventScroll: true });
      expect(document.activeElement).toBe(input);
      expect(input.selectionStart).toBe(5);
      // A drag across the field is scrolling: Safari keeps it.
      input.blur();
      fireEvent.touchStart(input, {
        touches: [finger(100, 800)],
        changedTouches: [finger(100, 800)],
      });
      expect(fireEvent.touchEnd(input, { changedTouches: [finger(100, 700)] })).toBe(true);
    });

    it('spec 0075, AC-085: a long press into the composer without the cursor selects without the keyboard; a tap then types', () => {
      vi.useFakeTimers();
      asIPhone();
      render(
        <TextField
          accessibilityLabel="Nachricht"
          value={'eins\nzwei\ndrei\nvier\nfünf\nsechs\nsieben\nacht'}
          onChangeText={() => undefined}
          multiline
          grow
          composer
          testID="chat"
        />,
      );
      const input = screen.getByTestId('chat') as HTMLTextAreaElement;
      const point = { identifier: 0, force: 1, clientX: 100, clientY: 800, pageX: 100, pageY: 800 };
      const touches = [{ ...point, target: input }];
      // The finger rests: iOS selects a word. Without the cursor the field opens no keyboard, so
      // nothing moves under the finger while the selection grows (Enrico 04.12.).
      fireEvent.touchStart(input, { touches, changedTouches: touches });
      expect(input.readOnly).toBe(true);
      vi.advanceTimersByTime(700);
      expect(fireEvent.touchEnd(input, { changedTouches: touches })).toBe(true);
      expect(input.readOnly).toBe(true);
      // iOS gave the read-only field the selection and its focus; a tap brings the keyboard.
      input.focus();
      const focus = vi.spyOn(input, 'focus');
      fireEvent.touchStart(input, { touches, changedTouches: touches });
      vi.advanceTimersByTime(120);
      expect(fireEvent.touchEnd(input, { changedTouches: touches })).toBe(false);
      expect(input.readOnly).toBe(false);
      expect(focus).toHaveBeenCalledWith({ preventScroll: true });
      expect(document.activeElement).toBe(input);
      // Leaving the field leaves it writable for the app's own focus (a chip, the slash menu).
      fireEvent.touchStart(input, { touches, changedTouches: touches });
      input.blur();
      expect(input.readOnly).toBe(false);
      vi.useRealTimers();
    });

    it('spec 0075, AC-085: a field that cannot be edited stays read-only after a tap', () => {
      asIPhone();
      render(
        <TextField
          accessibilityLabel="Nachricht"
          value="Milch"
          onChangeText={() => undefined}
          editable={false}
          multiline
          grow
          composer
          testID="chat"
        />,
      );
      const input = screen.getByTestId('chat') as HTMLTextAreaElement;
      const point = { identifier: 0, force: 1, clientX: 9, clientY: 9, pageX: 9, pageY: 9 };
      const touches = [{ ...point, target: input }];
      fireEvent.touchStart(input, { touches, changedTouches: touches });
      expect(fireEvent.touchEnd(input, { changedTouches: touches })).toBe(true);
      expect(input.readOnly).toBe(true);
    });

    it('spec 0073: in the installed app a tapped field of a window takes the cursor in place, elsewhere Safari does it', () => {
      asIPhone();
      const tap = (id: string) => {
        const input = screen.getByTestId(id);
        const point = { identifier: 0, force: 1, clientX: 9, clientY: 9, pageX: 9, pageY: 9 };
        const touches = [{ ...point, target: input }];
        fireEvent.touchStart(input, { touches, changedTouches: touches });
        return fireEvent.touchEnd(input, { changedTouches: touches });
      };
      const field = (id: string) => (
        <TextField label={id} value="Mallorca" onChangeText={() => undefined} testID={id} />
      );
      const inWindow = (id: string) => (
        <SheetFocusContext.Provider value={() => () => undefined}>
          {field(id)}
        </SheetFocusContext.Provider>
      );
      const safari = render(inWindow('safari'));
      expect(tap('safari')).toBe(true);
      safari.unmount();
      Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
      render(inWindow('note'));
      expect(tap('note')).toBe(false);
      expect(document.activeElement).toBe(screen.getByTestId('note'));
      expect((screen.getByTestId('note') as HTMLInputElement).selectionStart).toBe(8);
      render(field('page'));
      expect(tap('page')).toBe(true);
      Reflect.deleteProperty(navigator, 'standalone');
    });

    // Fake clocks, no sleeps (spec 0198, C11-05): the caret's correction after the focus runs on
    // demand.
    const clockOnDemand = () =>
      vi.useFakeTimers({
        toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'],
      });

    it('spec 0171, AC-014: in Safari a tapped note of a window whose caret iOS left at the start gets it at the end', async () => {
      clockOnDemand();
      asIPhone();
      render(
        <SheetFocusContext.Provider value={() => () => undefined}>
          <TextField
            label="Notiz"
            value="R5 Notiz"
            onChangeText={() => undefined}
            multiline
            testID="notes"
          />
        </SheetFocusContext.Provider>,
      );
      const input = screen.getByTestId('notes') as HTMLTextAreaElement;
      const point = { identifier: 0, force: 1, clientX: 300, clientY: 9, pageX: 300, pageY: 9 };
      const touches = [{ ...point, target: input }];
      fireEvent.touchStart(input, { touches, changedTouches: touches });
      // Safari places the caret itself (the tap is not taken over) …
      expect(fireEvent.touchEnd(input, { changedTouches: touches })).toBe(true);
      // … but the keyboard's shield moved the field as it did: the caret lands at the start.
      act(() => {
        input.focus();
        input.setSelectionRange(0, 0);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(50);
      });
      expect(input.selectionStart).toBe(8);
      expect(input.selectionEnd).toBe(8);
    });

    it('spec 0171, AC-014: a caret Safari placed inside the text stays there', async () => {
      clockOnDemand();
      asIPhone();
      render(
        <SheetFocusContext.Provider value={() => () => undefined}>
          <TextField label="Notiz" value="R5 Notiz" onChangeText={() => undefined} testID="mid" />
        </SheetFocusContext.Provider>,
      );
      const input = screen.getByTestId('mid') as HTMLInputElement;
      const point = { identifier: 0, force: 1, clientX: 30, clientY: 9, pageX: 30, pageY: 9 };
      const touches = [{ ...point, target: input }];
      fireEvent.touchStart(input, { touches, changedTouches: touches });
      fireEvent.touchEnd(input, { changedTouches: touches });
      act(() => {
        input.focus();
        input.setSelectionRange(3, 3);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(50);
      });
      expect(input.selectionStart).toBe(3);
    });

    /** WebKit's hit test on the copy of the text that `caretAtPoint` lays over the field. */
    const caretLandsAt = (offset: number) => {
      const seen: number[][] = [];
      Object.defineProperty(document, 'caretRangeFromPoint', {
        configurable: true,
        value: (x: number, y: number) => {
          seen.push([x, y]);
          const copy = document.querySelector('[data-caret-copy]');
          return copy?.firstChild ? { startContainer: copy.firstChild, startOffset: offset } : null;
        },
      });
      return seen;
    };
    afterEach(() => {
      vi.useRealTimers();
      Reflect.deleteProperty(document, 'caretRangeFromPoint');
      Reflect.deleteProperty(navigator, 'standalone');
    });

    it('spec 0183, AC-002: in the installed app the tapped place of a long text gets the cursor', () => {
      asIPhone();
      Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
      const seen = caretLandsAt(12);
      render(
        <SheetFocusContext.Provider value={() => () => undefined}>
          <TextField
            label="Prompt"
            value={'Im Anhang sind PDFs mit Tickets.\nWeitere Angaben:'}
            onChangeText={() => undefined}
            multiline
            testID="prompt"
          />
        </SheetFocusContext.Provider>,
      );
      const input = screen.getByTestId('prompt') as HTMLTextAreaElement;
      const point = { identifier: 0, force: 1, clientX: 120, clientY: 30, pageX: 120, pageY: 30 };
      const touches = [{ ...point, target: input }];
      fireEvent.touchStart(input, { touches, changedTouches: touches });
      expect(fireEvent.touchEnd(input, { changedTouches: touches })).toBe(false);
      expect(seen).toEqual([[120, 30]]);
      expect(document.activeElement).toBe(input);
      expect(input.selectionStart).toBe(12);
      expect(input.selectionEnd).toBe(12);
      // The copy of the text is gone again.
      expect(document.querySelector('[data-caret-copy]')).toBeNull();
    });

    it('spec 0183, AC-003: in Safari a caret iOS put at the start or the end goes where the finger was', async () => {
      clockOnDemand();
      asIPhone();
      caretLandsAt(9);
      render(
        <SheetFocusContext.Provider value={() => () => undefined}>
          <TextField
            label="Prompt"
            value="Im Anhang sind PDFs"
            onChangeText={() => undefined}
            multiline
            testID="safari-prompt"
          />
        </SheetFocusContext.Provider>,
      );
      const input = screen.getByTestId('safari-prompt') as HTMLTextAreaElement;
      const point = { identifier: 0, force: 1, clientX: 80, clientY: 12, pageX: 80, pageY: 12 };
      const touches = [{ ...point, target: input }];
      fireEvent.touchStart(input, { touches, changedTouches: touches });
      expect(fireEvent.touchEnd(input, { changedTouches: touches })).toBe(true);
      // The keyboard's shield moved the field, and iOS (or the step to the end) left the caret at
      // the end of the text.
      act(() => {
        input.focus();
        input.setSelectionRange(19, 19);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(50);
      });
      expect(input.selectionStart).toBe(9);
      expect(input.selectionEnd).toBe(9);
    });

    it('spec 0183, AC-003: a selection iOS made stays', async () => {
      clockOnDemand();
      asIPhone();
      caretLandsAt(9);
      render(
        <SheetFocusContext.Provider value={() => () => undefined}>
          <TextField
            label="Notiz"
            value="Im Anhang sind PDFs"
            onChangeText={() => undefined}
            testID="selected"
          />
        </SheetFocusContext.Provider>,
      );
      const input = screen.getByTestId('selected') as HTMLInputElement;
      const point = { identifier: 0, force: 1, clientX: 80, clientY: 12, pageX: 80, pageY: 12 };
      const touches = [{ ...point, target: input }];
      fireEvent.touchStart(input, { touches, changedTouches: touches });
      fireEvent.touchEnd(input, { changedTouches: touches });
      act(() => {
        input.focus();
        input.setSelectionRange(3, 9);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(50);
      });
      expect([input.selectionStart, input.selectionEnd]).toEqual([3, 9]);
    });

    it('spec 0033, AC-016: an e-mail field keeps its words', () => {
      asIPhone();
      render(
        <TextField
          label="E-Mail"
          value=""
          keyboardType="email-address"
          onChangeText={() => undefined}
          testID="mail"
        />,
      );
      expect(screen.getByTestId('mail').getAttribute('aria-label')).toBe('E-Mail');
    });
  });

  it('spec 0033, AC-014: elsewhere the words stay as they are', () => {
    render(<TextField label="Name" value="" onChangeText={() => undefined} testID="name" />);
    expect(screen.getByTestId('name').getAttribute('aria-label')).toBe('Name');
  });

  it('spec 0033, AC-015: a web address opens the URL keyboard', () => {
    render(
      <TextField
        label="Adresse"
        value=""
        keyboardType="url"
        onChangeText={() => undefined}
        testID="url"
      />,
    );
    const input = screen.getByTestId('url');
    expect(input.getAttribute('type')).toBe('url');
    expect(input.getAttribute('inputmode')).toBe('url');
    expect(input.getAttribute('autocapitalize')).toBe('none');
    expect(input.getAttribute('autocomplete')).toBe('off');
  });

  it('spec 0033, AC-016: an e-mail field keeps the suggestions of e-mail addresses', () => {
    render(
      <TextField
        label="E-Mail"
        value=""
        keyboardType="email-address"
        onChangeText={() => undefined}
        testID="mail"
      />,
    );
    expect(screen.getByTestId('mail').getAttribute('autocomplete')).toBe('email');
    expect(screen.getByTestId('mail').getAttribute('name')).toBe('email');
  });

  it('an error replaces the hint', () => {
    render(<TextField label="Menge" error="Bitte eine Zahl" hint="z. B. 2" testID="amount" />);
    expect(screen.getByTestId('amount-error').textContent).toBe('Bitte eine Zahl');
    expect(screen.queryByText('z. B. 2')).toBeNull();
  });

  it('spec 0091, AC-019: the text may get narrower than the browser wants, so an icon beside it keeps its size (U-24)', () => {
    render(
      <TextField
        accessibilityLabel="Rezepte suchen"
        value="La"
        left={<View testID="magnifier" style={{ width: 19, height: 19 }} />}
        testID="search"
      />,
    );
    expect(screen.getByTestId('search').style.minWidth).toBe('0px');
  });

  it('spec 0091, AC-010: label and field are one group for the keyboard to reveal (U-17)', () => {
    render(<TextField label="Titel" value="" testID="title" />);
    const group = screen.getByTestId('title').closest('[data-field-group]');
    expect(group?.textContent).toContain('Titel');
  });

  it('focus and blur reach the caller', () => {
    const onFocus = vi.fn();
    const onBlur = vi.fn();
    render(<TextField label="Titel" onFocus={onFocus} onBlur={onBlur} left={null} right={null} />);
    const input = screen.getByRole('textbox', { name: 'Titel' });
    fireEvent.focus(input);
    fireEvent.blur(input);
    expect(onFocus).toHaveBeenCalledTimes(1);
    expect(onBlur).toHaveBeenCalledTimes(1);
  });

  it('an error that appears later scrolls into view; one present on mount does not (spec 0013)', () => {
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: scrollIntoView,
    });
    const { rerender } = render(<TextField label="Uhrzeit" error="Zu früh" />);
    expect(scrollIntoView).not.toHaveBeenCalled();
    rerender(<TextField label="Uhrzeit" />);
    rerender(<TextField label="Uhrzeit" error="Ungültig" />);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
  });
});

// Enrico 28.11. (preview, phone): the agent's input like the Gemini/ChatGPT apps — no AutoFill or
// contact suggestions (autocorrect stays), one rounded field ~46 pt at one line with "+" left and
// mic and send right, the same inset on both ends, 8 pt between the controls, text at 17 pt.
describe('TextField composer (spec 0067, composer polish)', () => {
  function Composer(props: { value?: string }) {
    return (
      <TextField
        accessibilityLabel="Nachricht an den Agent"
        placeholder="Nachricht"
        value={props.value ?? ''}
        onChangeText={() => undefined}
        multiline
        grow
        growLines={4.5}
        round
        composer
        returnKeyType="send"
        top={null}
        left={<IconButton icon="plus" label="Anhängen" testID="plus" />}
        right={<IconButton icon="send" label="Senden" variant="filled" testID="send" />}
        testID="agent"
      />
    );
  }

  it('spec 0149, REQ-001: a composer for shorthand turns autocorrect off („Dips“ is no „Duos“)', () => {
    render(
      <TextField
        accessibilityLabel="Mitschrift"
        value=""
        onChangeText={() => undefined}
        multiline
        grow
        round
        composer
        autoCorrect={false}
        testID="note"
      />,
    );
    const input = screen.getByTestId('note');
    expect(input.getAttribute('autocorrect')).toBe('off');
    expect(input.getAttribute('spellcheck')).toBe('false');
    expect(input.getAttribute('autocomplete')).toBe('off');
  });

  it('spec 0168, AC-010 (TS-10): a search field neither corrects nor marks what is typed („Lasa“ stays)', () => {
    render(
      <TextField
        accessibilityLabel="Rezepte suchen"
        value=""
        onChangeText={() => undefined}
        returnKeyType="search"
        testID="search"
      />,
    );
    const input = screen.getByTestId('search');
    expect(input.getAttribute('autocorrect')).toBe('off');
    expect(input.getAttribute('spellcheck')).toBe('false');
  });

  it('spec 0168, AC-010: a search field asked to correct (a question in words) does', () => {
    render(
      <TextField
        accessibilityLabel="Was möchtet ihr essen?"
        value=""
        onChangeText={() => undefined}
        returnKeyType="search"
        autoCorrect
        testID="search"
      />,
    );
    const input = screen.getByTestId('search');
    expect(input.getAttribute('autocorrect')).toBe('on');
    expect(input.getAttribute('spellcheck')).toBe('true');
  });

  it('offers no autofill at all, but keeps autocorrect and spell checking', () => {
    render(<Composer />);
    const input = screen.getByTestId('agent');
    expect(input.getAttribute('autocomplete')).toBe('off');
    expect(input.getAttribute('autocorrect')).toBe('on');
    expect(input.getAttribute('spellcheck')).toBe('true');
    // Spec 0069, AC-022 (replaces composer polish 28.11.): on a phone the key says Return.
    expect(input.getAttribute('enterkeyhint')).not.toBe('send');
    // No name a browser or a password manager could read as a form field it knows.
    expect(input.hasAttribute('name')).toBe(false);
    expect(input.getAttribute('data-form-type')).toBe('other');
    expect(input.getAttribute('data-1p-ignore')).toBe('true');
    expect(input.getAttribute('data-lpignore')).toBe('true');
  });

  it('other fields keep their name (spec 0033 stays as it is)', () => {
    render(<TextField label="Titel" value="" onChangeText={() => undefined} testID="title" />);
    expect(screen.getByTestId('title').getAttribute('name')).toMatch(/^hksearch\d+$/);
  });

  it('writes one step larger than body text: 17 pt on 24 pt lines', () => {
    render(<Composer />);
    const input = screen.getByTestId('agent');
    expect(input.style.fontSize).toBe('17px');
    expect(input.style.lineHeight).toBe('24px');
  });

  it('one line is as high as its buttons (34 pt), so their centre is the line’s centre', () => {
    render(<Composer />);
    // 34 for the line and its padding, plus the room for the selection handles (spec 0104).
    expect(screen.getByTestId('agent').style.height).toBe('50px');
    expect(screen.getByTestId('agent').style.marginTop).toBe('-8px');
    const circle = (id: string) => {
      const button = screen.getByTestId(id);
      return (button.firstElementChild as HTMLElement | null)?.style.width ?? button.style.width;
    };
    expect(circle('plus')).toBe('34px');
    expect(circle('send')).toBe('34px');
    // The tap area stays 44 × 44 (40-ui.md).
    expect(screen.getByTestId('send').style.width).toBe('44px');
  });

  it('spec 0069 (Gemini, review 0003 image 10): one line of text in a taller, floating field', () => {
    render(<Composer />);
    const input = screen.getByTestId('agent');
    expect(input.getAttribute('rows')).toBe('1');
    const frame = input.parentElement?.parentElement as HTMLElement;
    expect(frame.style.minHeight).toBe('56px');
    expect(['transparent', 'rgba(0, 0, 0, 0)']).toContain(frame.style.borderTopColor);
    expect(frame.style.boxShadow).not.toBe('');
  });

  it('has the same inset on both ends and 8 pt between the controls', () => {
    render(<Composer />);
    const row = screen.getByTestId('agent').parentElement as HTMLElement;
    expect(row.style.paddingLeft).toBe(row.style.paddingRight);
    expect(row.style.paddingLeft).toBe(row.style.paddingBottom);
    expect(row.style.gap || row.style.columnGap).toBe('8px');
  });

  it('its buttons keep the cursor in the field: tapping "Senden" leaves the keyboard open', () => {
    render(<Composer />);
    // A prevented pointerdown is what keeps the focus (and the iPhone keyboard) in the field.
    expect(fireEvent.pointerDown(screen.getByTestId('send'))).toBe(false);
    expect(fireEvent.mouseDown(screen.getByTestId('plus'))).toBe(false);
    // Elsewhere a button takes the focus as usual.
    render(<IconButton icon="x" label="Schließen" testID="close" />);
    expect(fireEvent.pointerDown(screen.getByTestId('close'))).toBe(true);
  });

  it('spec 0069, AC-022: on a phone Return is a new line; only the button sends', () => {
    pointer.fine = false;
    const onSubmit = vi.fn();
    render(
      <TextField
        accessibilityLabel="Nachricht"
        value="Milch"
        onChangeText={() => undefined}
        multiline
        grow
        composer
        returnKeyType="send"
        onSubmitEditing={onSubmit}
        testID="chat"
      />,
    );
    const input = screen.getByTestId('chat');
    expect(fireEvent.keyDown(input, { key: 'Enter' })).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(input.getAttribute('enterkeyhint')).not.toBe('send');
  });

  it('Enter sends and the cursor stays; Shift+Enter is a new line', () => {
    pointer.fine = true;
    const onSubmit = vi.fn();
    render(
      <TextField
        accessibilityLabel="Nachricht"
        value="Milch"
        onChangeText={() => undefined}
        multiline
        grow
        composer
        onSubmitEditing={onSubmit}
        testID="chat"
      />,
    );
    const input = screen.getByTestId('chat');
    input.focus();
    expect(fireEvent.keyDown(input, { key: 'Enter', shiftKey: true })).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(fireEvent.keyDown(input, { key: 'Enter' })).toBe(false);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(input);
  });

  it('stops growing at 4.5 lines', () => {
    const scrollHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight');
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
      configurable: true,
      get: () => 400,
    });
    try {
      render(<Composer value={'Zeile\n'.repeat(9)} />);
      fireEvent.change(screen.getByTestId('agent'), { target: { value: 'Zeile\n'.repeat(10) } });
      // 5 above and below the text, 4.5 lines of 24, plus 8 + 8 for the handles (spec 0104).
      expect(screen.getByTestId('agent').style.height).toBe('134px');
    } finally {
      restoreScrollHeight(scrollHeight);
    }
  });
});

describe('keepScrolls (spec 0162, REQ-006)', () => {
  it('AC-017: puts back the scroll position of the field and of its scrolling ancestor', () => {
    const outer = document.createElement('div');
    const field = document.createElement('textarea');
    outer.append(field);
    document.body.append(outer);
    const tops = new Map<Element, number>([
      [outer, 300],
      [field, 500],
    ]);
    for (const el of [outer, field]) {
      Object.defineProperty(el, 'scrollTop', {
        configurable: true,
        get: () => tops.get(el) ?? 0,
        set: (v: number) => tops.set(el, v),
      });
    }
    const restore = keepScrolls(field);
    // The collapsed field makes the browser clamp both.
    tops.set(field, 0);
    tops.set(outer, 0);
    restore();
    expect(tops.get(field)).toBe(500);
    expect(tops.get(outer)).toBe(300);
    outer.remove();
  });
});

describe('spec 0173, REQ-002: value controls leave the cursor in the field', () => {
  const keeps = (testID: string) => screen.getByTestId(testID).dataset.keepsField;

  it('AC-004: a chip with a selection is marked, an action chip is not', () => {
    render(
      <>
        <Chip label="Monatlich" selected={false} onPress={() => undefined} testID="choice" />
        <Chip label="Rezept wählen" onPress={() => undefined} testID="action" />
      </>,
    );
    expect(keeps('choice')).toBe('true');
    expect(keeps('action')).toBeUndefined();
  });

  it('AC-005: checkbox, switch, stars and a counter "+" are marked; a plain icon button is not', () => {
    render(
      <>
        <Checkbox label="Milch" checked={false} onChange={() => undefined} testID="check" />
        <SwitchRow label="Erinnern" value={false} onValueChange={() => undefined} testID="switch" />
        <Stars value={0} onChange={() => undefined} label="Bewertung" testID="stars" />
        <IconButton
          icon="plus"
          label="Ein Gast mehr"
          keepsField
          onPress={() => undefined}
          testID="plus"
        />
        <IconButton icon="x" label="Schließen" onPress={() => undefined} testID="close" />
      </>,
    );
    expect(keeps('check')).toBe('true');
    expect(keeps('switch')).toBe('true');
    expect(keeps('stars')).toBe('true');
    expect(keeps('plus')).toBe('true');
    expect(keeps('close')).toBeUndefined();
  });
});

describe('spec 0207: "Was fehlt?" keeps its keyboard and says more of a row', () => {
  it('AC-006 (A13-01): a chip that adds what is typed (a suggestion) is marked with keepsField', () => {
    render(
      <Chip label="Nudeln" icon="plus" keepsField onPress={() => undefined} testID="suggest" />,
    );
    expect(screen.getByTestId('suggest').dataset.keepsField).toBe('true');
  });

  it('AC-010 (Y13-01): a checkbox carries what the row shows under its name as its description', () => {
    render(
      <Checkbox
        label="Zucchini"
        hint="Lasagne (Di) · von Nadja"
        checked={false}
        onChange={() => undefined}
        testID="check"
      />,
    );
    expect(screen.getByTestId('check').getAttribute('aria-description')).toBe(
      'Lasagne (Di) · von Nadja',
    );
  });
});

describe('spec 0185: a button that ends the input itself keeps the field until it is done', () => {
  it('AC-008: a Button with keepsField is marked, a plain one is not', () => {
    render(
      <>
        <Button label="Ablehnen" keepsField onPress={() => undefined} testID="decline" />
        <Button label="Speichern" onPress={() => undefined} testID="save" />
      </>,
    );
    expect(screen.getByTestId('decline').dataset.keepsField).toBe('true');
    expect(screen.getByTestId('save').dataset.keepsField).toBeUndefined();
  });
});

describe('spec 0176, REQ-003: removing a value leaves the cursor in the field (F7-10)', () => {
  const keeps = (testID: string) => screen.getByTestId(testID).dataset.keepsField;

  it('AC-006: a removable chip (a synonym, an active filter) is marked', () => {
    render(<Chip label="Karotten" removable onPress={() => undefined} testID="synonym" />);
    expect(keeps('synonym')).toBe('true');
  });

  it('AC-006: the ✕ of a chip with its own ✕ is marked, the chip itself is not', () => {
    render(
      <Chip
        label="Foto.jpg"
        onPress={() => undefined}
        onRemove={() => undefined}
        testID="attachment"
      />,
    );
    expect(keeps('attachment-remove')).toBe('true');
    expect(keeps('attachment-open')).toBeUndefined();
  });
});

describe('spec 0194, REQ-006 (Y11-06): a field and its error', () => {
  it('AC-015: the error is linked to the field and announced; with a mouse the field takes the focus', () => {
    pointer.fine = true;
    const form = (error?: string) => (
      <>
        <TextField
          label="Name"
          value=""
          onChangeText={() => undefined}
          error={error}
          testID="name"
        />
        <Button label="Anlegen" onPress={() => undefined} />
      </>
    );
    const { rerender } = render(form());
    const field = screen.getByTestId('name');
    screen.getByRole('button', { name: 'Anlegen' }).focus();
    rerender(form('Name fehlt'));
    const described = field.getAttribute('aria-describedby') ?? '';
    const message = document.getElementById(described);
    expect(message?.textContent).toBe('Name fehlt');
    expect(message?.closest('[role="alert"], [aria-live]')).not.toBeNull();
    expect(document.activeElement).toBe(field);
  });

  it('AC-015: on a phone the field does not take the focus (no keyboard without a tap)', () => {
    const form = (error?: string) => (
      <>
        <TextField
          label="Name"
          value=""
          onChangeText={() => undefined}
          error={error}
          testID="name"
        />
        <Button label="Anlegen" onPress={() => undefined} />
      </>
    );
    const { rerender } = render(form());
    const button = screen.getByRole('button', { name: 'Anlegen' });
    button.focus();
    rerender(form('Name fehlt'));
    expect(document.activeElement).toBe(button);
  });

  it('a hint under the field describes it', () => {
    render(<TextField label="Zusatz" hint="Erscheint in Klammern" testID="note" />);
    const id = screen.getByTestId('note').getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(id)?.textContent).toBe('Erscheint in Klammern');
  });
});

describe('spec 0220, REQ-005 (D15-02): Home and End at the edge of a one-line field', () => {
  function press(input: HTMLInputElement, key: string, at: number, extra: object = {}) {
    input.setSelectionRange(at, at);
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra });
    input.dispatchEvent(event);
    return event.defaultPrevented;
  }

  it('AC-008: End with the cursor already at the end, Home at the start: the window does not scroll', () => {
    render(<TextField label="Name" value="F0220 Pfeffer" onChangeText={() => undefined} />);
    const input = screen.getByRole('textbox', { name: 'Name' }) as HTMLInputElement;
    expect(press(input, 'End', 13)).toBe(true);
    expect(press(input, 'Home', 0)).toBe(true);
    expect(press(input, 'End', 13, { shiftKey: true })).toBe(true);
  });

  it('AC-008: elsewhere in the text the keys move the cursor as always; with ⌘, Ctrl or a text area too', () => {
    render(
      <>
        <TextField label="Name" value="F0220 Pfeffer" onChangeText={() => undefined} />
        <TextField label="Notiz" multiline value="Zeile" onChangeText={() => undefined} />
      </>,
    );
    const input = screen.getByRole('textbox', { name: 'Name' }) as HTMLInputElement;
    expect(press(input, 'End', 3)).toBe(false);
    expect(press(input, 'Home', 3)).toBe(false);
    expect(press(input, 'End', 13, { ctrlKey: true })).toBe(false);
    expect(press(input, 'End', 13, { metaKey: true })).toBe(false);
    const notes = screen.getByRole('textbox', { name: 'Notiz' }) as HTMLTextAreaElement;
    notes.setSelectionRange(5, 5);
    const event = new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true });
    notes.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });
});
