import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Chip } from './controls';
import { PERSON_COLORS, PersonDot, personColor } from './person-color';
import { getTheme, volt } from './themes';

// Spec 0130, REQ-007: the Personenfarben of Sport as dots, light and dark.

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) throw new Error(`Not an opaque #RRGGBB colour: ${hex}`);
  const [r, g, b] = [match[1], match[2], match[3]].map((part) => channel(parseInt(part ?? '', 16)));
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
}

describe('Personenfarben (spec 0130, REQ-007)', () => {
  it('AC-025: the six colours of the palette, Limette first and Blau second', () => {
    expect(Object.keys(PERSON_COLORS)).toEqual([
      'lime',
      'blue',
      'orange',
      'pink',
      'violet',
      'cyan',
    ]);
  });

  it('AC-025: every dot stands out 3:1 against the Volt pages and cards, light and dark', () => {
    for (const mode of ['light', 'dark'] as const) {
      const colors = volt[mode].colors;
      for (const key of Object.keys(PERSON_COLORS)) {
        const value = personColor(key, mode);
        if (!value) throw new Error(`no ${mode} value for ${key}`);
        expect(contrast(value, colors.bg), `${key} ${mode} on bg`).toBeGreaterThanOrEqual(3);
        expect(contrast(value, colors.surface), `${key} ${mode} on surface`).toBeGreaterThanOrEqual(
          3,
        );
      }
    }
  });

  it('an unknown key has no colour', () => {
    expect(personColor('red', 'light')).toBeUndefined();
  });

  it('PersonDot: a round dot in the colour of the theme, hidden from the screen reader', () => {
    render(<PersonDot color="blue" testID="dot" />);
    const dot = screen.getByTestId('dot');
    expect(getComputedStyle(dot).backgroundColor).toBe(hexToRgb(personColor('blue', 'light')));
    expect(dot.getAttribute('aria-hidden')).toBe('true');
    expect(getTheme('klar', 'light').mode).toBe('light');
  });

  it('PersonDot: nothing for an unknown colour', () => {
    render(<PersonDot color="red" testID="dot" />);
    expect(screen.queryByTestId('dot')).toBeNull();
  });

  it('AC-027: a chip can carry the dot before its label', () => {
    render(<Chip label="Enrico" dot="orange" onPress={() => undefined} testID="chip" />);
    const dot = screen.getByTestId('chip-dot');
    expect(getComputedStyle(dot).backgroundColor).toBe(hexToRgb(personColor('orange', 'light')));
    expect(screen.getByText('Enrico')).toBeTruthy();
  });
});

function hexToRgb(hex: string | undefined): string {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex ?? '');
  if (!match) throw new Error(`Not a colour: ${hex}`);
  return `rgb(${[match[1], match[2], match[3]].map((part) => parseInt(part ?? '', 16)).join(', ')})`;
}
