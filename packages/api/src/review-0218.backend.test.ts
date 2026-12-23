// Spec 0218 (Review 15): "Auf die Liste" in an entry's window belongs to the entry (REQ-001), and
// "Rückgängig" after deleting a trip brings its packing list back (REQ-002).
import { addDays, weekdayShort } from '@housekeeping/core';
import { describe, expect, it } from 'vitest';

import { TODAY, withBackend } from './backend-test-helpers';
import { addPlanEntry } from './commands-plan';
import { addPlannedToList, pantryCheckRows } from './commands-shopping';
import { removeTrip } from './commands-trips';
import { ENRICO, NADJA, SLOT_DINNER } from './seed/demo';
import { getData, snapshot } from './store';

const fx = withBackend();

const contributionsOf = (entryId: string) =>
  getData().items.flatMap((item) =>
    item.contributions
      .filter((c) => c.source.kind === 'recipe' && c.source.entryId === entryId)
      .map((c) => ({ articleId: item.articleId, contribution: c })),
  );

describe('spec 0218, REQ-001 (L15-01): "Auf die Liste" in the window of an entry', () => {
  const plan = () =>
    addPlanEntry({
      date: addDays(TODAY, 1),
      slotId: SLOT_DINNER,
      kind: 'recipe',
      recipeId: 'rec-mango-curry',
      eaterIds: [ENRICO, NADJA],
    });

  it('AC-001: the contributions carry the entry and its day in the Herkunft', async () => {
    await fx.startEnrico();
    const id = plan();
    await fx.settle();
    const rows = pantryCheckRows([], [{ recipeId: 'rec-mango-curry', portions: 2, entryId: id }]);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.contributions.every((c) => c.entryId === id))).toBe(true);
    addPlannedToList(rows.filter((row) => !row.isPantry));
    await fx.settle();
    const added = contributionsOf(id);
    expect(added.length).toBe(rows.filter((row) => !row.isPantry).length);
    const day = weekdayShort(addDays(TODAY, 1));
    for (const { contribution } of added) {
      expect(contribution.source.kind === 'recipe' && contribution.source.label).toMatch(
        new RegExp(`\\(${day}\\)$`),
      );
    }
  });

  it('AC-001: the portions shown in the window count, not the stored ones', async () => {
    await fx.startEnrico();
    const id = plan();
    await fx.settle();
    const amounts = (portions: number) =>
      pantryCheckRows([], [{ recipeId: 'rec-mango-curry', portions, entryId: id }]).map(
        (row) => row.amount,
      );
    expect(amounts(4)).toEqual(
      pantryCheckRows([], [{ recipeId: 'rec-mango-curry', portions: 4 }]).map((row) => row.amount),
    );
  });

  it('AC-002: twice on the list, each ingredient stands once with the amount of the entry', async () => {
    await fx.startEnrico();
    const id = plan();
    await fx.settle();
    const check = () =>
      pantryCheckRows([], [{ recipeId: 'rec-mango-curry', portions: 2, entryId: id }]).filter(
        (row) => !row.isPantry,
      );
    const hints = () => check().map((row) => [row.name, row.onList]);
    const fromCalendar = () =>
      pantryCheckRows([id])
        .filter((row) => !row.isPantry)
        .map((row) => [row.name, row.onList]);
    // What stands on the list besides this entry (other dishes, by hand).
    const besides = hints();
    const besidesInCalendar = fromCalendar();
    addPlannedToList(check());
    await fx.settle();
    const once = contributionsOf(id).length;
    // The second check replaces them: it does not say "schon auf der Liste …, kommt dazu" for them.
    expect(hints()).toEqual(besides);
    expect(fromCalendar()).toEqual(besidesInCalendar);
    addPlannedToList(check());
    await fx.settle();
    expect(contributionsOf(id).length).toBe(once);
  });

  it('AC-003: without an entry (recipe page) the Herkunft stays without a day', async () => {
    await fx.startEnrico();
    const rows = pantryCheckRows([], [{ recipeId: 'rec-mango-curry', portions: 2 }]);
    expect(rows.every((row) => row.contributions.every((c) => c.entryId === ''))).toBe(true);
    expect(rows.flatMap((row) => row.sources).some((label) => /\(/.test(label))).toBe(false);
  });

  it('AC-001: an entry that is not in the cache (gone, or another household) counts as no entry', async () => {
    await fx.startEnrico();
    const rows = pantryCheckRows([], [{ recipeId: 'rec-mango-curry', portions: 2, entryId: 'x' }]);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.contributions.every((c) => c.entryId === ''))).toBe(true);
  });
});

describe('spec 0218, REQ-002 (L15-02): "Rückgängig" after deleting a trip', () => {
  it('AC-006: trip, people and packing list come back', async () => {
    await fx.startEnrico();
    const trip = getData().trips.find((candidate) => candidate.note === 'Urlaub Mallorca');
    if (!trip) throw new Error('fixture: Urlaub Mallorca');
    const bags = getData().packingListBags.filter((bag) => bag.tripId === trip.id);
    const items = getData().packingItems.length;
    expect(bags.length).toBeGreaterThan(0);
    const restore = snapshot();
    removeTrip(trip.id);
    await fx.settle();
    expect(getData().trips.some((candidate) => candidate.id === trip.id)).toBe(false);
    expect(restore()).toBe(true);
    await fx.settle();
    expect(getData().trips.find((candidate) => candidate.id === trip.id)?.members).toEqual(
      trip.members,
    );
    expect(getData().packingListBags.filter((bag) => bag.tripId === trip.id).length).toBe(
      bags.length,
    );
    expect(getData().packingItems.length).toBe(items);
  });
});
