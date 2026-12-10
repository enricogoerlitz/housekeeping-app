import { describe, expect, it } from 'vitest';

import {
  notDoneMessage,
  recapDayLabel,
  recapEarlierLabel,
  recapEntryWindow,
  recapItems,
  recapStackIndex,
} from './recap';
import { enrico, grillabend, kartoffelsalat, makeRecipe, nadja } from './test-fixtures';
import type { Activity, Id, MealPlanEntry, Recipe, Restaurant } from './types';

// Monday, 23 November 2026: "Wie war's?" looks at every day up to 365 days back (spec 0094).
const today = '2026-11-23';
const slotOrder = ['slot-vormittag', 'slot-mittag', 'slot-abend'];

function entry(partial: Partial<MealPlanEntry> & Pick<MealPlanEntry, 'id'>): MealPlanEntry {
  return {
    date: '2026-11-22',
    slotId: 'slot-abend',
    kind: 'recipe',
    eaterIds: [enrico.id, nadja.id],
    guests: 0,
    portions: 2,
    variants: [],
    sort: 0,
    ...partial,
  };
}

const lasagne = makeRecipe({ id: 'lasagne', title: 'Lasagne' });
const mango = makeRecipe({ id: 'mango', title: 'Mango-Curry' });
const pizza = makeRecipe({ id: 'pizza', title: 'Pizza' });
const shakshuka = makeRecipe({ id: 'shakshuka', title: 'Shakshuka' });
const soup = makeRecipe({ id: 'soup', title: 'Kürbissuppe' });
const enzo: Restaurant = {
  id: 'enzo',
  name: 'Trattoria Da Enzo',
  tags: [],
  favoriteOf: [],
  ratings: {},
  createdAt: '2026-10-01T12:00:00.000Z',
};
const bouldern: Activity = {
  id: 'bouldern',
  name: 'Bouldern',
  favoriteOf: [],
  ratings: {},
  createdAt: '2026-10-01T12:00:00.000Z',
  remembered: true,
};

function byId<T extends { id: Id }>(items: T[]): Record<Id, T> {
  return Object.fromEntries(items.map((item) => [item.id, item]));
}

function recap(
  entries: MealPlanEntry[],
  options: { memberId?: Id; recipes?: Recipe[]; on?: string } = {},
) {
  return recapItems({
    entries,
    recipesById: byId(options.recipes ?? [lasagne, mango, pizza, shakshuka, soup]),
    restaurantsById: byId([enzo]),
    activitiesById: byId([bouldern]),
    memberId: options.memberId ?? enrico.id,
    today: options.on ?? today,
    slotOrder,
  });
}

const titles = (items: ReturnType<typeof recap>) => items.map((item) => item.title);

describe('REQ-003: "Wie war\'s?"', () => {
  const weekend = [
    entry({ id: 'fr', date: '2026-11-20', recipeId: 'lasagne' }),
    entry({ id: 'sa', date: '2026-11-21', kind: 'restaurant', restaurantId: 'enzo' }),
    entry({ id: 'so-abend', recipeId: 'soup' }),
    entry({ id: 'so-vm', kind: 'activity', activityId: 'bouldern', slotId: 'slot-vormittag' }),
    entry({ id: 'do', date: '2026-11-19', recipeId: 'mango' }),
  ];

  it('AC-015: the youngest day first, within it by Tageszeit', () => {
    const items = recap(weekend);
    expect(titles(items)).toEqual([
      'Bouldern',
      'Kürbissuppe',
      'Trattoria Da Enzo',
      'Lasagne',
      'Mango-Curry',
    ]);
    expect(items[0]).toMatchObject({
      kind: 'activity',
      targetId: 'bouldern',
      stars: undefined,
    });
    expect(items[0]?.entry.id).toBe('so-vm');
    expect(items[2]?.kind).toBe('restaurant');
  });

  it('AC-015: today and later are not asked yet', () => {
    const now = [
      entry({ id: 'heute', date: today, recipeId: 'lasagne' }),
      entry({ id: 'morgen', date: '2026-11-24', recipeId: 'mango' }),
      entry({ id: 'vorgemerkt', date: null, recipeId: 'pizza' }),
    ];
    expect(recap(now)).toEqual([]);
  });

  it('AC-016: no free text, no leftovers, nothing "nicht gekocht"', () => {
    const yesterday = [
      entry({ id: 'oma', kind: 'text', text: 'Essen bei Oma' }),
      entry({ id: 'reste', kind: 'leftovers', leftoversOfEntryId: 'fr' }),
      entry({ id: 'pizza', recipeId: 'pizza', notDone: true }),
    ];
    expect(recap(yesterday)).toEqual([]);
  });

  it('AC-016: only who was at the table; Nadja is asked about "Shakshuka", Enrico not', () => {
    const saturday = [
      entry({ id: 'sh', date: '2026-11-21', recipeId: 'shakshuka', eaterIds: [nadja.id] }),
    ];
    expect(recap(saturday)).toEqual([]);
    expect(titles(recap(saturday, { memberId: nadja.id }))).toEqual(['Shakshuka']);
  });

  it('Offene Frage 8: an empty "Wer isst mit?" asks everyone', () => {
    const nobody = [entry({ id: 'sh', recipeId: 'shakshuka', eaterIds: [] })];
    expect(titles(recap(nobody))).toEqual(['Shakshuka']);
    expect(titles(recap(nobody, { memberId: nadja.id }))).toEqual(['Shakshuka']);
  });

  it('AC-020: rated before the day it was on the plan → asked again, prefilled with 5', () => {
    const rated = {
      ...lasagne,
      ratings: { [enrico.id]: 5 },
      ratedAt: { [enrico.id]: '2026-10-01T19:00:00' },
    };
    const saturday = [entry({ id: 'sa', date: '2026-11-21', recipeId: 'lasagne' })];
    const items = recap(saturday, { recipes: [rated] });
    expect(titles(items)).toEqual(['Lasagne']);
    expect(items[0]?.stars).toBe(5);
  });

  it('spec 0094 AC-003: rated by hand on the day or later → still asked, the rating beside it', () => {
    const saturday = [entry({ id: 'sa', date: '2026-11-21', recipeId: 'lasagne' })];
    const ratedMonday = {
      ...lasagne,
      ratings: { [enrico.id]: 4 },
      ratedAt: { [enrico.id]: '2026-11-23T08:00:00' },
    };
    const items = recap(saturday, { recipes: [ratedMonday], on: '2026-11-24' });
    expect(titles(items)).toEqual(['Lasagne']);
    expect(items[0]?.stars).toBe(4);
  });

  it('spec 0094 AC-004: a visit already rated is not asked any more', () => {
    const rated = [
      entry({ id: 'sa', date: '2026-11-21', recipeId: 'lasagne', ratings: { [enrico.id]: 4 } }),
    ];
    expect(recap(rated)).toEqual([]);
    expect(titles(recap(rated, { memberId: nadja.id }))).toEqual(['Lasagne']);
  });

  it('spec 0094 AC-001 / AC-002: asked up to 365 days back, not 366', () => {
    const old = [
      entry({ id: 'vor-30', date: '2026-10-24', recipeId: 'lasagne' }),
      entry({ id: 'vor-365', date: '2025-11-23', kind: 'activity', activityId: 'bouldern' }),
      entry({ id: 'vor-366', date: '2025-11-22', kind: 'restaurant', restaurantId: 'enzo' }),
    ];
    expect(recap(old).map((item) => item.entry.id)).toEqual(['vor-30', 'vor-365']);
  });

  it('spec 0079 AC-002: the same recipe twice is asked twice, the youngest day first', () => {
    const twice = [
      entry({ id: 'fr', date: '2026-11-20', recipeId: 'lasagne' }),
      entry({ id: 'sa', date: '2026-11-21', recipeId: 'lasagne' }),
    ];
    const items = recap(twice);
    expect(items.map((item) => item.entry.id)).toEqual(['sa', 'fr']);
  });

  it('AC-021: "Nicht gemacht" removes the entry from "Wie war\'s?"', () => {
    const sunday = [
      entry({
        id: 'so',
        kind: 'activity',
        activityId: 'bouldern',
        slotId: 'slot-vormittag',
        notDone: true,
      }),
    ];
    expect(recap(sunday)).toEqual([]);
  });

  it('skips entries whose recipe, restaurant or activity no longer exists', () => {
    const gone = [
      entry({ id: 'x', recipeId: 'weg' }),
      entry({ id: 'y', kind: 'restaurant', restaurantId: 'weg' }),
      entry({ id: 'z', kind: 'activity' }),
    ];
    expect(recap(gone)).toEqual([]);
  });
});

describe('AC-015: the day of a "Wie war’s?" row', () => {
  it('AC-015: "gestern", "vorgestern", then the weekday', () => {
    expect(recapDayLabel('2026-11-22', today)).toBe('gestern');
    expect(recapDayLabel('2026-11-21', today)).toBe('vorgestern');
    expect(recapDayLabel('2026-11-20', today)).toBe('Freitag');
  });

  it('spec 0094 AC-005: up to six days back the weekday, then weekday and date', () => {
    expect(recapDayLabel('2026-11-17', today)).toBe('Dienstag');
    expect(recapDayLabel('2026-11-16', today)).toBe('Mo 16.11.');
  });
});

describe('Sammlungen in "Wie war\'s?" (spec 0009, REQ-009)', () => {
  const recipes = [lasagne, mango, pizza, shakshuka, soup, grillabend, kartoffelsalat];
  const weekend = [
    entry({ id: 'fr', date: '2026-11-20', recipeId: 'lasagne' }),
    entry({ id: 'sa', date: '2026-11-21', kind: 'restaurant', restaurantId: 'enzo' }),
    entry({ id: 'so-grill', recipeId: grillabend.id }),
    entry({ id: 'so-vm', kind: 'activity', activityId: 'bouldern', slotId: 'slot-vormittag' }),
    entry({ id: 'do', date: '2026-11-19', recipeId: 'mango' }),
  ];

  it('spec 0011 AC-015: "Bouldern", "Grillabend", "Trattoria Da Enzo", "Lasagne", "Mango-Curry"', () => {
    const items = recap(weekend, { recipes });
    expect(titles(items)).toEqual([
      'Bouldern',
      'Grillabend',
      'Trattoria Da Enzo',
      'Lasagne',
      'Mango-Curry',
    ]);
    expect(items[1]).toMatchObject({ kind: 'collection', targetId: grillabend.id });
  });

  it('AC-030, spec 0011 AC-024: the collection as a whole, its recipes not because of it', () => {
    const items = recap([entry({ id: 'sa-grill', date: '2026-11-21', recipeId: grillabend.id })], {
      recipes,
    });
    expect(titles(items)).toEqual(['Grillabend']);
    expect(titles(items)).not.toContain(kartoffelsalat.title);
  });
});

describe('spec 0020 REQ-008/REQ-009: the recap row', () => {
  it('AC-040: an earlier own rating reads "Letztes Mal ★ 4"', () => {
    expect(recapEarlierLabel(4)).toBe('Letztes Mal ★ 4');
  });

  it('AC-042: none without an own rating; 3.5 reads "Letztes Mal ★ 3,5"', () => {
    expect(recapEarlierLabel(undefined)).toBeUndefined();
    expect(recapEarlierLabel(3.5)).toBe('Letztes Mal ★ 3,5');
  });

  it('AC-036: the hint after "Nicht gemacht"', () => {
    expect(notDoneMessage('Eislaufen')).toBe('„Eislaufen“ als nicht gemacht markiert');
  });
});

describe('recapStackIndex (spec 0057, REQ-001)', () => {
  it('AC-004: shows the remembered entry where it stands', () => {
    expect(recapStackIndex(['a', 'b', 'c'], ['b'], 1)).toBe(1);
    expect(recapStackIndex(['a', 'b', 'c'], [], 0)).toBe(0);
  });

  it('AC-005: an entry before the shown one leaves, the shown one stays', () => {
    expect(recapStackIndex(['b', 'c'], ['b'], 1)).toBe(0);
  });

  it('AC-003: the shown entry leaves, the next one moves to its place; at the end the last', () => {
    expect(recapStackIndex(['a', 'c'], ['b'], 1)).toBe(1);
    expect(recapStackIndex(['a', 'b'], ['c'], 2)).toBe(1);
  });

  it('AC-005: once the next one moved in, it stays when an entry before leaves', () => {
    // "b" was rated and left, "c" moved in; then "a" leaves too.
    expect(recapStackIndex(['c', 'd'], ['b', 'c'], 1)).toBe(0);
  });

  it('AC-006: an entry that comes back after "Rückgängig" is shown again', () => {
    expect(recapStackIndex(['a', 'b', 'c'], ['b', 'c'], 1)).toBe(1);
  });

  it('AC-007: nothing open gives no position', () => {
    expect(recapStackIndex([], ['b'], 1)).toBe(-1);
  });
});

describe('spec 0106, REQ-001: the window "Eintrag öffnen" opens from "Wie war\'s?"', () => {
  it('AC-001: a plan entry opens its own window', () => {
    const [row] = recap([entry({ id: 'e1', recipeId: 'lasagne' })], { recipes: [lasagne] });
    if (!row) throw new Error('row');
    expect(recapEntryWindow(row)).toEqual({ kind: 'entry', entryId: 'e1' });
  });

  it('AC-004: a Termin of a series opens the window of the Termin, on the day its rule gives', () => {
    const termin = entry({
      id: 'series:yoga:2026-11-20',
      date: '2026-11-21',
      recipeId: 'lasagne',
      series: { seriesId: 'yoga', on: '2026-11-20' },
    });
    const [row] = recap([termin], { recipes: [lasagne] });
    if (!row) throw new Error('row');
    expect(recapEntryWindow(row)).toEqual({ kind: 'series', seriesId: 'yoga', on: '2026-11-20' });
  });

  it('AC-003: a trip opens its trip window', () => {
    const trip = {
      kind: 'trip' as const,
      trip: { id: 'mallorca', from: '2026-11-14', to: '2026-11-20', members: [] },
      targetId: 'mallorca',
      title: 'Mallorca',
      date: '2026-11-20',
    };
    expect(recapEntryWindow(trip)).toEqual({ kind: 'trip', tripId: 'mallorca' });
  });
});
