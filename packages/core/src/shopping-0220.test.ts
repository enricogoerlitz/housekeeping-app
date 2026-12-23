// Spec 0220 (Review 15: Einkauf): the store "Einkaufen" starts with, the course of the ⊘ toast and
// „Rückgängig“ after „Liste leeren“ as pure steps, so their order is tested (C15-06).
import { describe, expect, it } from 'vitest';

import { resolveShoppingStore, undoClearedList } from './shopping-list';
import { notHereToastStep, type NotHereToast } from './shopping-mode';
import type { ShoppingItem, Store } from './types';

const ENRICO = 'e';
const NADJA = 'n';
const members = [
  { id: ENRICO, name: 'Enrico' },
  { id: NADJA, name: 'Nadja' },
];
const item = (patch: Partial<ShoppingItem> = {}): ShoppingItem => ({
  id: 'birne',
  articleId: 'a-birne',
  contributions: [],
  checked: false,
  createdAt: '2026-12-23T10:00:00Z',
  ...patch,
});

describe('the store "Einkaufen" starts with (spec 0220, REQ-001, L15-10)', () => {
  const store = (id: string, name: string): Store => ({
    id,
    name,
    areaOrder: [],
    hiddenAreaIds: [],
  });
  const markt = store('s-markt', 'F0220 Markt');
  const aldi = store('s-aldi', 'Aldi');

  it('AC-001: the household has exactly one store and none was chosen: it is chosen', () => {
    expect(resolveShoppingStore([markt], undefined, undefined)).toBe(markt);
  });

  it('AC-001: the one store also stands in for a chosen or default store that was deleted', () => {
    expect(resolveShoppingStore([markt], 'gone', undefined)).toBe(markt);
    expect(resolveShoppingStore([markt], undefined, 'gone')).toBe(markt);
  });

  it('AC-001: "Ohne Markt – nach Bereichen" chosen on this device stays, also with one store', () => {
    expect(resolveShoppingStore([markt], null, undefined)).toBeUndefined();
  });

  it('AC-001: two stores without a choice or default: without store, as before', () => {
    expect(resolveShoppingStore([markt, aldi], undefined, undefined)).toBeUndefined();
  });
});

describe('the ⊘ toast while others act on the item (spec 0220, REQ-002, Z15-01, C15-06)', () => {
  const shown = (): NotHereToast =>
    notHereToastStep(undefined, { kind: 'notHere', id: 1, itemId: 'birne', name: 'F0220 Birne' })
      .toast!;
  const seen = (toast: NotHereToast) =>
    notHereToastStep(toast, {
      kind: 'items',
      items: [item({ notAvailable: true })],
      me: NADJA,
      members,
    }).toast!;

  it('AC-002 (Z15-01): Enrico taps „doch da“ while Nadja’s toast stands: it says so, without „Rückgängig“', () => {
    const step = notHereToastStep(seen(shown()), {
      kind: 'items',
      items: [item({ notAvailable: false })],
      me: NADJA,
      members,
    });
    expect(step).toEqual({
      toast: undefined,
      replace: '„F0220 Birne“ wurde zurückgeholt – wieder offen',
    });
  });

  it('AC-002: right after ⊘ the list may not show it under „Woanders kaufen“ yet: no replacement', () => {
    const toast = shown();
    const step = notHereToastStep(toast, {
      kind: 'items',
      items: [item({ notAvailable: false })],
      me: NADJA,
      members,
    });
    expect(step).toEqual({ toast });
  });

  it('AC-002: ticked by Enrico meanwhile: it lies in the cart (spec 0215, AC-042 kept)', () => {
    const step = notHereToastStep(shown(), {
      kind: 'items',
      items: [item({ checked: true, checkedBy: ENRICO, notAvailable: true })],
      me: NADJA,
      members,
    });
    expect(step).toEqual({
      toast: undefined,
      replace: '„F0220 Birne“ hat Enrico schon abgehakt – liegt im Wagen',
    });
  });

  it('AC-002: still under „Woanders kaufen“, or gone from the list: the toast stays', () => {
    const toast = seen(shown());
    expect(
      notHereToastStep(toast, {
        kind: 'items',
        items: [item({ notAvailable: true })],
        me: NADJA,
        members,
      }),
    ).toEqual({ toast });
    expect(notHereToastStep(toast, { kind: 'items', items: [], me: NADJA, members })).toEqual({
      toast,
    });
  });

  it('AC-003: after its „Rückgängig“ or when its time is up, a later change replaces nothing', () => {
    const toast = seen(shown());
    const after = notHereToastStep(toast, { kind: 'ended', id: 1 });
    expect(after).toEqual({ toast: undefined });
    expect(
      notHereToastStep(after.toast, {
        kind: 'items',
        items: [item({ notAvailable: false })],
        me: NADJA,
        members,
      }),
    ).toEqual({ toast: undefined });
  });

  it('AC-003: a new ⊘ takes over; the end of the old toast does not end the new one', () => {
    const first = seen(shown());
    const second = notHereToastStep(first, {
      kind: 'notHere',
      id: 2,
      itemId: 'senf',
      name: 'Senf',
    }).toast!;
    expect(second.itemId).toBe('senf');
    expect(notHereToastStep(second, { kind: 'ended', id: 1 })).toEqual({ toast: second });
    // The first item coming back is not the second toast's business.
    expect(
      notHereToastStep(second, {
        kind: 'items',
        items: [item({ notAvailable: false }), item({ id: 'senf', notAvailable: true })],
        me: NADJA,
        members,
      }).replace,
    ).toBeUndefined();
  });

  it('AC-003: her own „doch da“ on that item hides the toast; on another item it stays', () => {
    const toast = seen(shown());
    expect(notHereToastStep(toast, { kind: 'backHere', itemId: 'birne' })).toEqual({
      toast: undefined,
      hide: true,
    });
    expect(notHereToastStep(toast, { kind: 'backHere', itemId: 'senf' })).toEqual({ toast });
    expect(notHereToastStep(undefined, { kind: 'backHere', itemId: 'birne' })).toEqual({
      toast: undefined,
    });
  });
});

describe('„Rückgängig“ after „Liste leeren“ (spec 0220, REQ-011, C15-06; spec 0215, AC-044)', () => {
  const cleared = [
    item({ id: 'tee', articleId: 'tee' }),
    item({ id: 'gurke', articleId: 'gurke' }),
  ];
  const nameOf = (articleId: string) => ({ tee: 'Tee', gurke: 'Gurke' })[articleId] ?? 'Posten';

  it('AC-015: the newcomers are taken before the restore joins them, and named once it worked', () => {
    let now: ShoppingItem[] = [item({ id: 'neu', articleId: 'gurke' })];
    const restore = () => {
      // Restoring joins the new Gurke into the one brought back: afterwards it is no newcomer.
      now = cleared;
      return true;
    };
    expect(undoClearedList(cleared, () => now, restore, nameOf)).toBe(
      '„Gurke“ stand schon wieder auf der Liste – die Mengen sind zusammengezählt',
    );
  });

  it('AC-015: refused (changed meanwhile): no notice, the engine says why', () => {
    const now = [item({ id: 'neu', articleId: 'gurke' })];
    expect(
      undoClearedList(
        cleared,
        () => now,
        () => false,
        nameOf,
      ),
    ).toBeUndefined();
  });

  it('AC-015: nothing added meanwhile: restored without a notice', () => {
    expect(
      undoClearedList(
        cleared,
        () => [],
        () => true,
        nameOf,
      ),
    ).toBeUndefined();
  });
});
