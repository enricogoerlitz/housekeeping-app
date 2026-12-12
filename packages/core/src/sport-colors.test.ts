import { describe, expect, it } from 'vitest';

import { isSportColor, SPORT_COLORS, sportColorLabel, sportColorsOf } from './sport-colors';

describe('Personenfarbe (spec 0130, REQ-007)', () => {
  it('the palette starts with Limette and Blau', () => {
    expect(SPORT_COLORS.slice(0, 2)).toEqual(['lime', 'blue']);
    expect(SPORT_COLORS.map(sportColorLabel)).toEqual([
      'Limette',
      'Blau',
      'Orange',
      'Pink',
      'Violett',
      'Türkis',
    ]);
    expect(isSportColor('lime')).toBe(true);
    expect(isSportColor('red')).toBe(false);
  });

  it('AC-025: without a choice the first member is Limette, the second Blau', () => {
    expect(sportColorsOf([{ id: 'enrico' }, { id: 'nadja' }])).toEqual({
      enrico: 'lime',
      nadja: 'blue',
    });
  });

  it('AC-026: a chosen colour is skipped by the order', () => {
    expect(sportColorsOf([{ id: 'enrico' }, { id: 'nadja', sportColor: 'lime' }])).toEqual({
      enrico: 'blue',
      nadja: 'lime',
    });
  });

  it('AC-027: an own choice wins; the others keep their place in the order', () => {
    expect(sportColorsOf([{ id: 'enrico', sportColor: 'orange' }, { id: 'nadja' }])).toEqual({
      enrico: 'orange',
      nadja: 'blue',
    });
    expect(
      sportColorsOf([{ id: 'enrico' }, { id: 'nadja', sportColor: 'blue' }, { id: 'ben' }]),
    ).toEqual({ enrico: 'lime', nadja: 'blue', ben: 'orange' });
  });

  it('more members than colours start over with the palette', () => {
    const members = Array.from({ length: 8 }, (_, i) => ({ id: `m${i}` }));
    const colors = sportColorsOf(members);
    expect(colors.m5).toBe('cyan');
    expect(colors.m6).toBe('lime');
    expect(colors.m7).toBe('blue');
  });
});
