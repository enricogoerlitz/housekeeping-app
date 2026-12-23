import { describe, expect, it } from 'vitest';

import { doneByLabel, duplicatePlanHints } from './plan-duplicates';
import { enrico, nadja } from './test-fixtures';
import type { MealPlanEntry } from './types';

// Spec 0191, REQ-005 (Z11-06) and REQ-007 (Z11-08).

const NOW = '2026-12-22T12:00:30.000Z';
const slots = [{ id: 'abend', name: 'Abend' }];
const members = [enrico, nadja];

function entry(partial: Partial<MealPlanEntry> & Pick<MealPlanEntry, 'id'>): MealPlanEntry {
  return {
    date: '2026-12-24',
    slotId: 'abend',
    kind: 'recipe',
    recipeId: 'suppe',
    eaterIds: [],
    guests: 0,
    portions: 2,
    variants: [],
    sort: 0,
    ...partial,
  };
}

const hints = (entries: MealPlanEntry[], me = enrico.id, seen = new Set<string>()) =>
  duplicatePlanHints({ entries, me, now: NOW, members, slots, seen, titleOf: () => 'Suppe' });

describe('duplicatePlanHints (spec 0191, REQ-005)', () => {
  const hers = entry({ id: 'n', updatedBy: nadja.id, createdAt: '2026-12-22T12:00:00.100Z' });
  const mine = entry({ id: 'e', updatedBy: enrico.id, createdAt: '2026-12-22T12:00:00.200Z' });

  it('AC-017: the second planner reads where it stands and from whom', () => {
    expect(hints([hers, mine])).toEqual([
      // Spec 0202, REQ-013 (Z12-09): the person without brackets, so "Nadja (Test)" reads well.
      { entryId: 'e', message: '„Suppe“ hat Nadja schon am Do 24.12., Abend geplant' },
    ]);
  });

  it('AC-018: the first planner reads nothing', () => {
    expect(hints([hers, mine], nadja.id)).toEqual([]);
  });

  it('AC-019: planned twice by myself → nothing', () => {
    expect(hints([{ ...hers, updatedBy: enrico.id }, mine])).toEqual([]);
  });

  it('AC-020: hers is old, mine is new → the hint; mine older than 2 minutes → nothing', () => {
    const old = { ...hers, createdAt: '2026-12-20T08:00:00.000Z' };
    expect(hints([old, mine])).toHaveLength(1);
    expect(hints([old, { ...mine, createdAt: '2026-12-22T11:58:00.000Z' }])).toEqual([]);
  });

  it('once per entry, other slot, other dish, leftovers and before the server time → nothing', () => {
    expect(hints([hers, mine], enrico.id, new Set(['e']))).toEqual([]);
    expect(hints([{ ...hers, slotId: 'mittag' }, mine])).toEqual([]);
    expect(hints([{ ...hers, recipeId: 'curry' }, mine])).toEqual([]);
    expect(
      hints([
        { ...hers, kind: 'leftovers' },
        { ...mine, kind: 'leftovers' },
      ]),
    ).toEqual([]);
    expect(hints([hers, { ...mine, createdAt: undefined }])).toEqual([]);
  });

  it('a restaurant or activity counts the same way', () => {
    const a = { kind: 'restaurant' as const, recipeId: undefined, restaurantId: 'enzo' };
    expect(
      hints([
        { ...hers, ...a },
        { ...mine, ...a },
      ]),
    ).toHaveLength(1);
  });

  it('the other one by someone no longer in the household → without a name', () => {
    expect(hints([{ ...hers, updatedBy: undefined }, mine])[0]?.message).toBe(
      '„Suppe“ steht schon am Do 24.12., Abend',
    );
  });
});

describe('doneByLabel (spec 0191, REQ-007)', () => {
  it('AC-023: "von Nadja" for someone else, nothing for myself or nobody known', () => {
    expect(doneByLabel(nadja.id, enrico.id, members)).toBe('von Nadja');
    expect(doneByLabel(enrico.id, enrico.id, members)).toBeUndefined();
    expect(doneByLabel(undefined, enrico.id, members)).toBeUndefined();
    expect(doneByLabel('weg', enrico.id, members)).toBeUndefined();
  });
});
