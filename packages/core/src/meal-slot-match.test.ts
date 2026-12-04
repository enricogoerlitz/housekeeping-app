import { describe, expect, it } from 'vitest';

import { matchMealSlot } from './meal-slot-match';

const slots = [
  { id: 'v', name: 'Vormittag', sort: 0 },
  { id: 'm', name: 'Mittag', sort: 1 },
  { id: 'a', name: 'Abend', sort: 2 },
];

describe('the household’s Tageszeit by a name (spec 0069, REQ-030)', () => {
  it('AC-085: the exact name, in any case or spelling of umlauts', () => {
    expect(matchMealSlot(slots, 'Mittag')?.id).toBe('m');
    expect(matchMealSlot(slots, ' abend ')?.id).toBe('a');
  });

  it('AC-085: an obvious synonym finds the one slot of its group', () => {
    expect(matchMealSlot(slots, 'Mittagessen')?.id).toBe('m');
    expect(matchMealSlot(slots, 'Abendbrot')?.id).toBe('a');
    expect(matchMealSlot(slots, 'Abendessen')?.id).toBe('a');
    expect(matchMealSlot(slots, 'Frühstück')?.id).toBe('v');
    expect(matchMealSlot(slots, 'fruehstueck')?.id).toBe('v');
    expect(matchMealSlot(slots, 'Lunch')?.id).toBe('m');
  });

  it('AC-085: the other way round too: "Mittag" finds "Mittagessen"', () => {
    const named = [
      { id: 'f', name: 'Frühstück', sort: 0 },
      { id: 'm', name: 'Mittagessen', sort: 1 },
      { id: 'a', name: 'Abendessen', sort: 2 },
    ];
    expect(matchMealSlot(named, 'Mittag')?.id).toBe('m');
    expect(matchMealSlot(named, 'Abend')?.id).toBe('a');
    expect(matchMealSlot(named, 'Vormittag')?.id).toBe('f');
  });

  it('AC-085: two slots of the same group or none: no match', () => {
    const both = [
      { id: 'f', name: 'Frühstück', sort: 0 },
      { id: 'v', name: 'Vormittag', sort: 1 },
      { id: 'a', name: 'Abend', sort: 2 },
    ];
    expect(matchMealSlot(both, 'morgens')).toBeUndefined();
    // The exact name still wins over the group.
    expect(matchMealSlot(both, 'Vormittag')?.id).toBe('v');
    expect(matchMealSlot(slots, 'Nachmittag')).toBeUndefined();
    expect(matchMealSlot(slots, 'Mitternachtssnack')).toBeUndefined();
    expect(matchMealSlot(slots, '')).toBeUndefined();
    expect(matchMealSlot([], 'Mittag')).toBeUndefined();
  });

  it('AC-085: a household’s own name outside the groups matches only itself', () => {
    const own = [
      { id: 'k', name: 'Kaffee & Kuchen', sort: 0 },
      { id: 'a', name: 'Abend', sort: 1 },
    ];
    expect(matchMealSlot(own, 'kaffee & kuchen')?.id).toBe('k');
    expect(matchMealSlot(own, 'Kaffee')).toBeUndefined();
  });
});
