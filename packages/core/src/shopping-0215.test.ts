// Spec 0215 (Review 14): what the list and "Einkaufen" say when someone else was faster.
import { describe, expect, it } from 'vitest';

import { rejoinedOnRestore, rejoinedNotice } from './shopping-list';
import { notHereOvertaken } from './shopping-mode';
import type { ShoppingItem } from './types';

const ENRICO = 'e';
const NADJA = 'n';
const members = [
  { id: ENRICO, name: 'Enrico' },
  { id: NADJA, name: 'Nadja' },
];
const item = (patch: Partial<ShoppingItem> = {}): ShoppingItem => ({
  id: 'i1',
  articleId: 'eier',
  contributions: [],
  checked: false,
  createdAt: '2026-12-23T10:00:00Z',
  ...patch,
});

describe('⊘ and a tick at the same time (spec 0215, REQ-021, Z14-02)', () => {
  it('spec 0215, AC-042 (Z14-02): the item Nadja sent to „Woanders kaufen“ lies in the cart, ticked by Enrico: the toast says so', () => {
    expect(
      notHereOvertaken(
        item({ checked: true, checkedBy: ENRICO, notAvailable: true }),
        'Eier',
        NADJA,
        members,
      ),
    ).toBe('„Eier“ hat Enrico schon abgehakt – liegt im Wagen');
  });

  it('spec 0215, AC-042: ticked by a member not known on this device, or by herself on another device', () => {
    expect(notHereOvertaken(item({ checked: true, checkedBy: 'x' }), 'Eier', NADJA, members)).toBe(
      '„Eier“ liegt schon im Wagen',
    );
    expect(
      notHereOvertaken(item({ checked: true, checkedBy: NADJA }), 'Eier', NADJA, members),
    ).toBe('„Eier“ liegt schon im Wagen');
  });

  it('spec 0215, AC-042: still open, or gone from the list: nothing to say, the toast stays', () => {
    expect(notHereOvertaken(item({ notAvailable: true }), 'Eier', NADJA, members)).toBeUndefined();
    expect(notHereOvertaken(undefined, 'Eier', NADJA, members)).toBeUndefined();
  });
});

describe('„Liste leeren“, then „Rückgängig“ after a partner added again (spec 0215, REQ-022, Z14-04)', () => {
  const cleared = [
    item({ id: 'tee', articleId: 'tee' }),
    item({ id: 'gurke', articleId: 'gurke' }),
    item({ id: 'zwiebel', articleId: 'zwiebel' }),
  ];

  it('spec 0215, AC-044 (Z14-04): Gurke added again by Enrico meanwhile joins the one brought back: named', () => {
    const now = [item({ id: 'neu', articleId: 'gurke' })];
    expect(rejoinedOnRestore(cleared, now)).toEqual(['gurke']);
    expect(rejoinedNotice(['R14Z Gurke'])).toBe(
      '„R14Z Gurke“ stand schon wieder auf der Liste – die Mengen sind zusammengezählt',
    );
  });

  it('spec 0215, AC-044: two and more get their count', () => {
    expect(rejoinedNotice(['Gurke', 'Tee'])).toBe(
      '„Gurke“ und „Tee“ standen schon wieder auf der Liste – die Mengen sind zusammengezählt',
    );
    expect(rejoinedNotice(['Gurke', 'Tee', 'Zwiebel'])).toBe(
      '3 Posten standen schon wieder auf der Liste – die Mengen sind zusammengezählt',
    );
  });

  it('spec 0215, AC-044: nothing added meanwhile, or only other articles: no notice', () => {
    expect(rejoinedOnRestore(cleared, [])).toEqual([]);
    expect(rejoinedOnRestore(cleared, [item({ id: 'brot', articleId: 'brot' })])).toEqual([]);
    expect(rejoinedNotice([])).toBeUndefined();
  });

  it('spec 0215, AC-044: an item still on this device under its own id (clearing not applied yet) is no newcomer', () => {
    expect(rejoinedOnRestore(cleared, [cleared[1]!])).toEqual([]);
  });
});
