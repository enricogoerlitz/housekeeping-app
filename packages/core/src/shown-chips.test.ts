import { describe, expect, it } from 'vitest';

import { CHIP_LIMIT, shownChips } from './shown-chips';

const values = (count: number) => Array.from({ length: count }, (_, at) => `t${at + 1}`);
const none = () => false;

describe('shownChips (spec 0095, REQ-005)', () => {
  it('AC-007: of 25 values the first 20 show, 5 stay hidden behind "Mehr anzeigen"', () => {
    const chips = shownChips(values(25), none, false);
    expect(CHIP_LIMIT).toBe(20);
    expect(chips.shown).toEqual(values(20));
    expect(chips.hidden).toBe(5);
    expect(chips.collapsible).toBe(true);
  });

  it('AC-008: unfolded all 25 show and nothing is hidden; it can fold again', () => {
    const chips = shownChips(values(25), none, true);
    expect(chips.shown).toEqual(values(25));
    expect(chips.hidden).toBe(0);
    expect(chips.collapsible).toBe(true);
  });

  it('AC-009: a chosen value from place 24 stands in front, the first 20 others follow', () => {
    const chips = shownChips(values(25), (value) => value === 't24', false);
    expect(chips.shown).toEqual(['t24', ...values(20)]);
    expect(chips.hidden).toBe(4);
  });

  it('AC-009: unfolded, the chosen ones stay in front', () => {
    const chips = shownChips(values(25), (value) => value === 't24', true);
    expect(chips.shown[0]).toBe('t24');
    expect(chips.shown).toHaveLength(25);
  });

  it('AC-010: 20 or fewer values show unchanged, in their order, without the button', () => {
    for (const count of [0, 1, 20]) {
      const chips = shownChips(values(count), (value) => value === 't2', false);
      expect(chips.shown).toEqual(values(count));
      expect(chips.hidden).toBe(0);
      expect(chips.collapsible).toBe(false);
    }
  });

  it('AC-010: with the chosen ones, only the others count towards the 20', () => {
    const chosen = new Set(['t21', 't22', 't23']);
    const chips = shownChips(values(23), (value) => chosen.has(value), false);
    expect(chips.shown).toEqual(values(23));
    expect(chips.hidden).toBe(0);
    expect(chips.collapsible).toBe(false);
  });

  it('takes another limit', () => {
    const chips = shownChips(values(5), none, false, 3);
    expect(chips.shown).toEqual(values(3));
    expect(chips.hidden).toBe(2);
  });
});
