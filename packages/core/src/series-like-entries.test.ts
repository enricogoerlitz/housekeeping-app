// Spec 0237: a Termin of a series counts like any plan entry in the rules that read the calendar.
import { describe, expect, it } from 'vitest';

import {
  historyStart,
  isSeriesDay,
  parseSeriesEntryId,
  seriesEntryId,
  seriesOccurrences,
  seriesPlanEntries,
} from './activity-series';
import { cookedToday, cookingHistory } from './cooking-history';
import { addDays } from './dates';
import { leftoverCandidates, visitsOf } from './meal-plan';
import { listPickerElsewhere, listPickerPage, listPickerPreselection } from './shopping-picker';
import type {
  ActivitySeries,
  ActivitySeriesException,
  MealPlanEntry,
  Recipe,
  ShoppingItem,
} from './types';
import { visitHistory } from './visit-ratings';

const TODAY = '2026-12-31'; // a Thursday
const SLOT = 'slot-dinner';

const series = (part: Partial<ActivitySeries>): ActivitySeries => ({
  id: 'series-1',
  rule: { type: 'weekly', every: 1, weekdays: [3] },
  startsOn: '2026-12-09',
  slotId: SLOT,
  eaterIds: [],
  guests: 0,
  ...part,
});
const until = (
  list: ActivitySeries[],
  exceptions: ActivitySeriesException[] = [],
  to = TODAY,
): MealPlanEntry[] => seriesPlanEntries(list, exceptions, '2026-12-01', to);

const lasagne = {
  id: 'rec-lasagne',
  kind: 'recipe',
  title: 'Lasagne',
  servings: 2,
  ingredients: [{ id: 'i1', articleId: 'a1', qty: 500, unit: 'g', shopping: { mode: 'take' } }],
  variants: [],
  steps: [],
  tags: [],
} as unknown as Recipe;

describe('history (REQ-004)', () => {
  it('AC-012, AC-014: past Termine are visits; cancelled, moved and later ones as in the calendar', () => {
    const wednesdays = series({ restaurantId: 'r-enzo' });
    const exceptions: ActivitySeriesException[] = [
      { id: 'e1', seriesId: 'series-1', on: '2026-12-16' },
      { id: 'e2', seriesId: 'series-1', on: '2026-12-23', movedTo: '2026-12-22' },
    ];
    const entries = until([wednesdays], exceptions, addDays(TODAY, 14));
    expect(visitsOf('restaurant', 'r-enzo', entries, TODAY).dates).toEqual([
      '2026-12-30',
      '2026-12-22',
      '2026-12-09',
    ]);
    const history = visitHistory('restaurant', 'r-enzo', entries, [], TODAY);
    expect(history.map((entry) => entry.date)).toEqual(['2026-12-30', '2026-12-22', '2026-12-09']);
    expect(history[1]?.series).toEqual({ seriesId: 'series-1', on: '2026-12-23' });
  });

  it('AC-014: the history begins with a first Termin moved to before the start of its series', () => {
    const fridays = series({ restaurantId: 'r-enzo' });
    const moved = { id: 'e1', seriesId: 'series-1', on: '2026-12-09', movedTo: '2026-12-08' };
    expect(historyStart([fridays], [], TODAY)).toBe('2026-12-09');
    expect(historyStart([fridays], [moved], TODAY)).toBe('2026-12-08');
    expect(historyStart([], [moved], TODAY)).toBe(TODAY);
  });

  it('AC-015: "zuletzt gekocht" and "Heute gekocht eintragen?" know the Termine', () => {
    const entries = until([
      series({ recipeId: 'rec-lasagne', rule: { type: 'weekly', every: 1, weekdays: [1, 4] } }),
    ]);
    expect(cookingHistory(entries, [], TODAY)['rec-lasagne']).toEqual({
      lastCookedOn: TODAY,
      count: 7,
    });
    expect(cookedToday(entries, [], 'rec-lasagne', TODAY)).toBe(true);
  });

  it('AC-016: "Reste" offers the dish of a Termin', () => {
    const entries = until([series({ recipeId: 'rec-lasagne' })]);
    const found = leftoverCandidates(entries, TODAY, [SLOT], { 'rec-lasagne': lasagne });
    expect(found.map((entry) => entry.date)).toEqual(['2026-12-30']);
  });
});

describe('"Was soll auf die Liste?" (REQ-003)', () => {
  const input = (start: string, items: ShoppingItem[] = []) => ({
    entries: seriesPlanEntries(
      [series({ recipeId: 'rec-lasagne', rule: { type: 'weekly', every: 1, weekdays: [5] } })],
      [],
      TODAY,
      addDays(start, 6),
    ),
    recipesById: { 'rec-lasagne': lasagne },
    collectionRecipes: [],
    items,
    today: TODAY,
    start,
    slotOrder: [SLOT],
  });

  it('AC-010: a Termin stands there and is preselected', () => {
    expect(listPickerPreselection(input(TODAY))).toEqual([seriesEntryId('series-1', '2027-01-01')]);
  });

  it('AC-011: chosen on the next page it still counts on the first one', () => {
    const next = listPickerPreselection(input(addDays(TODAY, 7)));
    expect(next).toEqual([seriesEntryId('series-1', '2027-01-08')]);
    expect(listPickerElsewhere(listPickerPage(input(TODAY)), next)).toContain('Davon 1 Gericht');
  });
});

describe('ids and speed', () => {
  it('reads series and day out of the id of a Termin, nothing out of a stored one', () => {
    const id = '0b7c1c1e-7d0f-4a39-9f5a-0b8f7c0b1c11';
    expect(parseSeriesEntryId(seriesEntryId(id, TODAY))).toEqual({ seriesId: id, on: TODAY });
    expect(parseSeriesEntryId(id)).toBeUndefined();
    expect(parseSeriesEntryId('')).toBeUndefined();
  });

  it('years of Termine are the same days as day by day', () => {
    const from = '2020-01-01';
    const to = '2027-12-31';
    for (const part of [
      { rule: { type: 'yearly' }, startsOn: '2020-02-29' },
      { rule: { type: 'yearly' }, startsOn: '2021-12-31' },
      { rule: { type: 'monthly', day: 31 }, startsOn: '2021-01-15' },
      { rule: { type: 'monthlyWeekday', ordinal: -1, weekday: 5 }, startsOn: '2021-01-15' },
      { rule: { type: 'weekly', every: 2, weekdays: [1, 4] }, startsOn: '2021-01-15' },
    ] as Pick<ActivitySeries, 'rule' | 'startsOn'>[]) {
      const one = series(part);
      const days: string[] = [];
      for (let date = from; date <= to; date = addDays(date, 1))
        if (isSeriesDay(one, date)) days.push(date);
      expect(seriesOccurrences(one, [], from, to).map((entry) => entry.date)).toEqual(days);
    }
  });
});
