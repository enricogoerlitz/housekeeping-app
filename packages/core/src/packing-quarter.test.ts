import { describe, expect, it } from 'vitest';

import {
  bagItemLabel,
  formatPackingCount,
  isPerDayCount,
  packQuantity,
  parsePackingLine,
  perDayDescription,
  perDaySwitchCount,
  planEditPackingItem,
  planPackingList,
  recalcPerDay,
} from './packing';
import type { PackingBag, PackingBagItem, PackingItem } from './types';

// Spec 0153: "je Tag" in quarter steps, the quantity of the packing list rounded up.

const pullover: PackingItem = {
  id: 'p-pullover',
  listBagId: 'lb-rom',
  name: 'Pullover',
  quantity: 3,
  perDay: 0.5,
  packed: false,
  packSeq: 0,
  sort: 0,
  fromBag: true,
};

describe('rounded up (REQ-002)', () => {
  it('AC-006: 0,5 je Tag for 5 days is 3, 1,75 for 5 days is 9', () => {
    expect(packQuantity(0.5, 5)).toBe(3);
    expect(packQuantity(1.75, 5)).toBe(9);
  });

  it('AC-007: 0,25 je Tag for 5 days is 2 (1,25 rounded up)', () => {
    expect(packQuantity(0.25, 5)).toBe(2);
  });

  it('AC-008: 0,5 je Tag for 4 days is exactly 2; the cap stays 9999', () => {
    expect(packQuantity(0.5, 4)).toBe(2);
    expect(packQuantity(1, 7)).toBe(7);
    expect(packQuantity(99, 365)).toBe(9999);
  });

  it('AC-009: 7 days of 0,5 je Tag are 4 after the trip got longer', () => {
    expect(recalcPerDay([pullover], 7)).toEqual([{ ...pullover, quantity: 4 }]);
  });

  it('AC-006: a new packing list from "Pullover 0,5 je Tag" counts 3 for 5 days', () => {
    const strand: PackingBag = { id: 'bag-strand', name: 'Strand', sort: 0 };
    const bagItem: PackingBagItem = {
      id: 'bi-pullover',
      bagId: strand.id,
      name: 'Pullover',
      quantity: 0.5,
      perDay: true,
      sort: 0,
    };
    let next = 0;
    const plan = planPackingList({
      trip: { id: 't-rom', from: '2026-12-04', to: '2026-12-08' },
      bagIds: [strand.id],
      bags: [strand],
      bagItems: [bagItem],
      newId: () => `id-${++next}`,
    });
    expect(plan.items[0]).toMatchObject({ name: 'Pullover', quantity: 3, perDay: 0.5 });
  });

  it('AC-011: the description under "je Tag" names the rounded total', () => {
    expect(perDayDescription(5, 0.5)).toBe(
      'Die Anzahl gilt für jeden der 5 Tage der Reise, zusammen 3.',
    );
    expect(perDayDescription(1, 0.25)).toBe(
      'Die Anzahl gilt für den einen Tag der Reise, zusammen 1.',
    );
  });
});

describe('quarter steps (REQ-001)', () => {
  it('AC-001: counts are shown with a German comma and no trailing zeros', () => {
    expect(formatPackingCount(0.25)).toBe('0,25');
    expect(formatPackingCount(0.5)).toBe('0,5');
    expect(formatPackingCount(1.75)).toBe('1,75');
    expect(formatPackingCount(2)).toBe('2');
  });

  it('AC-005: the Reisetasche shows "Pullover · 0,25 je Tag"', () => {
    expect(bagItemLabel({ name: 'Pullover', quantity: 0.25, perDay: true })).toBe(
      'Pullover · 0,25 je Tag',
    );
  });

  it('AC-002: "je Tag" takes multiples of 0,25 from 0,25 to 99', () => {
    expect([0.25, 0.5, 0.75, 1, 1.25, 99].every(isPerDayCount)).toBe(true);
    expect([0, 0.1, 0.3, 99.25, 100, -0.25, Number.NaN].some(isPerDayCount)).toBe(false);
  });

  it('AC-003: switching "je Tag" off rounds a fraction up; switching it on from none is 1', () => {
    expect(perDaySwitchCount(0.5, false)).toBe(1);
    expect(perDaySwitchCount(1.25, false)).toBe(2);
    expect(perDaySwitchCount(3, false)).toBe(3);
    expect(perDaySwitchCount(0, true)).toBe(1);
    expect(perDaySwitchCount(2, true)).toBe(2);
  });

  it('AC-001: saving 0,5 je Tag on a 5-day trip keeps 0,5 and counts 3', () => {
    expect(
      planEditPackingItem({ item: pullover, name: 'Pullover', count: 0.5, perDay: true, days: 5 }),
    ).toMatchObject({ quantity: 3, perDay: 0.5 });
  });

  it('AC-015: 0,3 je Tag and a fixed 1,5× are refused', () => {
    expect(() =>
      planEditPackingItem({ item: pullover, name: 'Pullover', count: 0.3, perDay: true, days: 5 }),
    ).toThrow('Je Tag 0,25 bis 99 in Schritten von 0,25');
    expect(() =>
      planEditPackingItem({ item: pullover, name: 'Pullover', count: 1.5, perDay: false, days: 5 }),
    ).toThrow('Anzahl 1 bis 99');
  });
});

describe('typed line (REQ-003)', () => {
  it.each([
    ['Pullover 0,5 je Tag', { name: 'Pullover', quantity: 0.5, perDay: true }],
    ['0,5 Pullover pro Tag', { name: 'Pullover', quantity: 0.5, perDay: true }],
    ['Pullover 0.25/Tag', { name: 'Pullover', quantity: 0.25, perDay: true }],
    ['Socken 1,5x je Tag', { name: 'Socken', quantity: 1.5, perDay: true }],
  ])('AC-012: „%s“ is recognised', (line, expected) => {
    expect(parsePackingLine(line)).toEqual(expected);
  });

  it.each(['Pullover 0,3 je Tag', 'Pullover 0,0 je Tag', '0,5 Badehose', 'Pullover 99,5 je Tag'])(
    'AC-013, AC-014: „%s“ stays a name',
    (line) => {
      expect(parsePackingLine(line)).toEqual({ name: line });
    },
  );
});
