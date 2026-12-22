import { describe, expect, it } from 'vitest';

import {
  applyRestaurantListFilter,
  EMPTY_RESTAURANT_LIST_FILTER,
  RESTAURANT_SORTS,
  restaurantCountLabel,
  restaurantMatches,
  restaurantEmptyLabel,
  restaurantFilterChips,
  restaurantFilterCount,
  restaurantShowLabel,
  removeRestaurantFilterChip,
  sortRestaurantList,
  toggleRestaurantFavorites,
  type RestaurantListFilter,
} from './restaurant-list';
import { cuisineFacets } from './recipe-list';
import { enrico, nadja } from './test-fixtures';
import type { MealPlanEntry, Restaurant } from './types';
import { averageRatings } from './visit-ratings';

function restaurant(partial: Partial<Restaurant> & Pick<Restaurant, 'id' | 'name'>): Restaurant {
  return {
    tags: [],
    favoriteOf: [],
    ratings: {},
    createdAt: '2026-10-01T12:00:00.000Z',
    ...partial,
  };
}

const enzo = restaurant({
  id: 'enzo',
  name: 'Trattoria Da Enzo',
  cuisine: 'Italienisch',
  priceLevel: 2,
});
const pho = restaurant({ id: 'pho', name: 'Pho Saigon', cuisine: 'Vietnamesisch', priceLevel: 1 });
const mario = restaurant({ id: 'mario', name: 'Da Mario', cuisine: 'Italienisch', priceLevel: 3 });
const all = [enzo, pho, mario];

const names = (restaurants: readonly Restaurant[]) => restaurants.map((entry) => entry.name);

function visit(id: string, restaurantId: string, date: string): MealPlanEntry {
  return {
    id,
    date,
    slotId: 'slot-abend',
    kind: 'restaurant',
    restaurantId,
    eaterIds: [],
    guests: 0,
    portions: 0,
    variants: [],
    sort: 0,
  };
}

const today = '2026-11-20';

describe('restaurant list (REQ-005)', () => {
  it('AC-016: cuisine and price level together leave "1 Restaurant zeigen"', () => {
    const filter: RestaurantListFilter = {
      ...EMPTY_RESTAURANT_LIST_FILTER,
      cuisines: ['italienisch'],
      priceLevels: [2],
    };
    const shown = applyRestaurantListFilter(all, filter, enrico.id);
    expect(names(shown)).toEqual(['Trattoria Da Enzo']);
    expect(restaurantShowLabel(shown.length)).toBe('1 Restaurant zeigen');
    expect(restaurantShowLabel(3)).toBe('3 Restaurants zeigen');
    expect(restaurantFilterCount(filter)).toBe(2);
  });

  it('AC-016: several price levels: one of them fits', () => {
    const filter: RestaurantListFilter = { ...EMPTY_RESTAURANT_LIST_FILTER, priceLevels: [1, 3] };
    expect(names(applyRestaurantListFilter(all, filter, enrico.id))).toEqual([
      'Pho Saigon',
      'Da Mario',
    ]);
  });

  it('AC-016: cuisines with counts as for recipes', () => {
    expect(cuisineFacets(all)).toEqual([
      { key: 'italienisch', label: 'Italienisch', count: 2 },
      { key: 'vietnamesisch', label: 'Vietnamesisch', count: 1 },
    ]);
  });

  it('AC-016: chips with ✕ for cuisine, price level and rating; ✕ removes the value', () => {
    const filter: RestaurantListFilter = {
      favorites: true,
      cuisines: ['italienisch'],
      priceLevels: [2],
      tags: [],
      minRating: 4,
      selection: false,
    };
    const chips = restaurantFilterChips(filter, cuisineFacets(all));
    expect(chips.map((chip) => chip.label)).toEqual(['Italienisch', '€€', 'ab 4 ★']);
    expect(restaurantFilterCount(filter)).toBe(4);
    let rest = filter;
    for (const chip of chips) rest = removeRestaurantFilterChip(rest, chip);
    expect(rest).toEqual({ ...EMPTY_RESTAURANT_LIST_FILTER, favorites: true });
  });

  it('AC-017: "Zuletzt besucht" orders by the last visit, never visited last', () => {
    const entries = [
      visit('e1', 'pho', '2026-11-08'),
      visit('e2', 'enzo', '2026-10-21'),
      visit('e3', 'enzo', '2026-12-01'),
    ];
    expect(
      names(
        sortRestaurantList(all, 'lastVisit', { averages: new Map(), entries, today, shuffle: [] }),
      ),
    ).toEqual(['Pho Saigon', 'Trattoria Da Enzo', 'Da Mario']);
  });

  it('AC-016: the sorts are "Zuletzt besucht", "Bewertung", "Neu" (spec 0070), "A–Z" and "Zufall"', () => {
    expect(RESTAURANT_SORTS.map((sort) => sort.label)).toEqual([
      'Zuletzt besucht',
      'Bewertung',
      'Neu',
      'A–Z',
      'Zufall',
    ]);
    const ctx = { averages: new Map(), entries: [], today, shuffle: ['pho', 'mario', 'enzo'] };
    expect(names(sortRestaurantList(all, 'title', ctx))).toEqual([
      'Da Mario',
      'Pho Saigon',
      'Trattoria Da Enzo',
    ]);
    expect(names(sortRestaurantList(all, 'random', ctx))).toEqual([
      'Pho Saigon',
      'Da Mario',
      'Trattoria Da Enzo',
    ]);
    const added = restaurant({ id: 'neu', name: 'Burger Bar' });
    expect(names(sortRestaurantList([...all, added], 'random', ctx)).at(-1)).toBe('Burger Bar');
  });

  it('spec 0079 REQ-003: the average counts for filter and sort, not the own stars; unrated last', () => {
    const rated = [
      { ...enzo, ratings: { [enrico.id]: 3.5, [nadja.id]: 5 } },
      { ...pho, ratings: { [enrico.id]: 4.5 } },
      { ...mario, ratings: { [nadja.id]: 5 } },
      restaurant({ id: 'neu', name: 'Burger Bar' }),
    ];
    const averages = averageRatings(rated, [], today);
    const ctx = { averages, entries: [], today, shuffle: [] };
    expect(names(sortRestaurantList(rated, 'rating', ctx))).toEqual([
      'Da Mario',
      'Pho Saigon',
      'Trattoria Da Enzo',
      'Burger Bar',
    ]);
    const filter = { ...EMPTY_RESTAURANT_LIST_FILTER, minRating: 4.5 as const };
    const shown = applyRestaurantListFilter(rated, filter, enrico.id, new Set(), averages);
    expect(names(shown)).toEqual(['Pho Saigon', 'Da Mario']);
  });

  it('quick chip "Favoriten" means the own favourites', () => {
    const favs = [{ ...enzo, favoriteOf: [nadja.id] }, { ...pho, favoriteOf: [enrico.id] }, mario];
    const filter = toggleRestaurantFavorites(EMPTY_RESTAURANT_LIST_FILTER);
    expect(names(applyRestaurantListFilter(favs, filter, enrico.id))).toEqual(['Pho Saigon']);
    expect(restaurantFilterChips(filter, [])).toEqual([]);
    expect(toggleRestaurantFavorites(filter)).toEqual(EMPTY_RESTAURANT_LIST_FILTER);
  });

  it('labels: "3 Restaurants", "1 Restaurant", empty search and empty filter', () => {
    expect(restaurantCountLabel(3)).toBe('3 Restaurants');
    expect(restaurantCountLabel(1)).toBe('1 Restaurant');
    expect(restaurantEmptyLabel('xyzzy')).toBe('Keine Restaurants für „xyzzy“');
    expect(restaurantEmptyLabel(' ')).toBe('Keine Restaurants für diese Filter');
  });
});

describe('restaurantEmptyLabel names the filter (spec 0180, REQ-013)', () => {
  it('AC-022: "Pho" with "Favoriten" on says it is about the favourites (S8-17)', () => {
    const favorites = toggleRestaurantFavorites(EMPTY_RESTAURANT_LIST_FILTER);
    expect(restaurantEmptyLabel('Pho', favorites)).toBe('Keine Favoriten für „Pho“');
    expect(
      restaurantEmptyLabel('Pho', { ...EMPTY_RESTAURANT_LIST_FILTER, cuisines: ['thai'] }),
    ).toBe('Keine Restaurants für „Pho“ mit diesen Filtern');
    expect(restaurantEmptyLabel('Pho', EMPTY_RESTAURANT_LIST_FILTER)).toBe(
      'Keine Restaurants für „Pho“',
    );
    expect(restaurantEmptyLabel(' ', favorites)).toBe('Keine Restaurants für diese Filter');
  });
});

describe('restaurantMatches (spec 0031, REQ-021)', () => {
  const brunch = restaurant({
    id: 'brunch',
    name: 'Café Morgenrot',
    cuisine: 'Frühstück',
    address: 'Wrangelstraße 12, 10997 Berlin-Kreuzberg',
    tags: ['Brunch'],
  });

  it('AC-052: finds a restaurant by its address or a tag, as on its page', () => {
    expect(restaurantMatches('Kreuzberg', brunch)).toBe(true);
    expect(restaurantMatches('brunch', brunch)).toBe(true);
    expect(restaurantMatches('Morgenrot', brunch)).toBe(true);
    expect(restaurantMatches('Frühstück', brunch)).toBe(true);
  });

  it('AC-052: an empty search matches everything, another word nothing', () => {
    expect(restaurantMatches('  ', brunch)).toBe(true);
    expect(restaurantMatches('Pizza', brunch)).toBe(false);
  });
});

describe('restaurants: "Auswahl" and "Neu" (spec 0070, AC-032, AC-033)', () => {
  it('AC-033: "Auswahl" keeps only picked restaurants and counts as a filter', () => {
    const filter = { ...EMPTY_RESTAURANT_LIST_FILTER, selection: true };
    expect(restaurantFilterCount(filter)).toBe(1);
    expect(
      applyRestaurantListFilter(all, filter, enrico.id, new Set(['pho'])).map((r) => r.id),
    ).toEqual(['pho']);
  });

  it('AC-032: "Neu" puts the last created first, ties A to Z', () => {
    const older = restaurant({ id: 'o', name: 'Alt', createdAt: '2026-01-01T00:00:00.000Z' });
    const newer = restaurant({ id: 'n', name: 'Neu', createdAt: '2026-11-01T00:00:00.000Z' });
    const sorted = sortRestaurantList([older, enzo, newer], 'new', {
      averages: new Map(),
      entries: [],
      today: '2026-12-01',
      shuffle: [],
    });
    expect(sorted.map((r) => r.id)).toEqual(['n', 'enzo', 'o']);
    expect(RESTAURANT_SORTS.map((sort) => sort.label)).toContain('Neu');
  });
});
