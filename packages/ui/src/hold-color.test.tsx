import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Chip } from './controls';
import { HOLD_COLORS, HoldDot, holdColor } from './hold-color';

// Spec 0144, Entscheidung 4: the hold colours of a route as dots.

function hexToRgb(hex: string | undefined): string {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex ?? '');
  if (!match) throw new Error(`Not a colour: ${hex}`);
  return `rgb(${[match[1], match[2], match[3]].map((part) => parseInt(part ?? '', 16)).join(', ')})`;
}

describe('Griff-Farben (spec 0144)', () => {
  it('the ten keys of ROUTE_COLORS, in order', () => {
    expect(Object.keys(HOLD_COLORS)).toEqual([
      'yellow',
      'green',
      'blue',
      'red',
      'black',
      'white',
      'purple',
      'orange',
      'pink',
      'grey',
    ]);
  });

  it('an unknown or missing key has no colour', () => {
    expect(holdColor('turquoise')).toBeUndefined();
    expect(holdColor(undefined)).toBeUndefined();
    expect(holdColor('toString')).toBeUndefined();
  });

  it('HoldDot: a ringed dot in the hold colour, hidden from the screen reader', () => {
    render(<HoldDot color="yellow" testID="dot" />);
    const dot = screen.getByTestId('dot');
    expect(getComputedStyle(dot).backgroundColor).toBe(hexToRgb(HOLD_COLORS.yellow));
    expect(dot.getAttribute('aria-hidden')).toBe('true');
  });

  it('HoldDot: nothing for an unknown colour', () => {
    render(<HoldDot color="turquoise" testID="dot" />);
    expect(screen.queryByTestId('dot')).toBeNull();
  });
});

describe('Chip with a hold colour (spec 0144)', () => {
  it('shows the ringed dot before its label', () => {
    render(<Chip label="Gelb" hold="yellow" onPress={() => undefined} testID="chip" />);
    expect(screen.getByTestId('chip-hold')).toBeTruthy();
    expect(screen.getByText('Gelb')).toBeTruthy();
  });
});
