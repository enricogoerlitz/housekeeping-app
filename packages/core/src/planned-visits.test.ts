import { describe, expect, it } from 'vitest';

import { plannedVisits } from './planned-visits';
import type {
  ActivitySeries,
  ActivitySeriesException,
  CollectionRecipe,
  MealPlanEntry,
} from './types';

// Spec 0122: "Geplant" on the page of a recipe, restaurant or activity. Today is Thursday.
const today = '2026-12-10';

function entry(
  partial: Partial<MealPlanEntry> & Pick<MealPlanEntry, 'id' | 'date'>,
): MealPlanEntry {
  return {
    slotId: 'abend',
    kind: 'restaurant',
    restaurantId: 'mondo',
    eaterIds: [],
    guests: 0,
    portions: 0,
    variants: [],
    sort: 0,
    ...partial,
  };
}

const bouldern = (date: string, id = `b-${date}`) =>
  entry({ id, date, kind: 'activity', activityId: 'bouldern', restaurantId: undefined });

const tuesdays: ActivitySeries = {
  id: 'bouldern-series',
  activityId: 'bouldern',
  rule: { type: 'weekly', every: 1, weekdays: [2] },
  startsOn: '2026-12-01',
  slotId: 'abend',
  startsAt: '18:00',
  eaterIds: [],
  guests: 0,
};

const shown = (
  kind: 'recipe' | 'restaurant' | 'activity',
  id: string,
  entries: MealPlanEntry[],
  options: {
    series?: ActivitySeries[];
    exceptions?: ActivitySeriesException[];
    collectionRecipes?: CollectionRecipe[];
  } = {},
) =>
  plannedVisits(
    kind,
    id,
    entries,
    options.collectionRecipes ?? [],
    options.series ?? [],
    options.exceptions ?? [],
    today,
  ).map((visit) => `${visit.entry.date}${visit.series ? ' Serie' : ''}`);

describe('plannedVisits', () => {
  it('AC-001: lists every single entry from tomorrow on, by day, and no past ones', () => {
    const entries = [
      entry({ id: 'later', date: '2026-12-24' }),
      entry({ id: 'soon', date: '2026-12-12', startsAt: '19:30' }),
      entry({ id: 'past', date: '2026-12-03' }),
      entry({ id: 'other', date: '2026-12-11', restaurantId: 'mario' }),
    ];
    expect(shown('restaurant', 'mondo', entries)).toEqual(['2026-12-12', '2026-12-24']);
  });

  it('AC-001: sorts one day by time, without a time first', () => {
    const entries = [
      entry({ id: 'b', date: '2026-12-12', startsAt: '19:30' }),
      entry({ id: 'c', date: '2026-12-12', startsAt: '12:00' }),
      entry({ id: 'a', date: '2026-12-12' }),
    ];
    const ids = plannedVisits('restaurant', 'mondo', entries, [], [], [], today).map(
      (visit) => visit.entry.id,
    );
    expect(ids).toEqual(['a', 'c', 'b']);
  });

  it('AC-002: a single entry of today stays a visit, not planned', () => {
    expect(shown('restaurant', 'mondo', [entry({ id: 'now', date: today })])).toEqual([]);
  });

  it('AC-003: a recipe also lists the days a collection with it is planned', () => {
    const entries = [
      entry({ id: 'own', date: '2026-12-14', kind: 'recipe', recipeId: 'lasagne' }),
      entry({ id: 'set', date: '2026-12-15', kind: 'recipe', recipeId: 'pastaabend' }),
      entry({ id: 'else', date: '2026-12-16', kind: 'recipe', recipeId: 'tiramisu' }),
    ];
    const collectionRecipes: CollectionRecipe[] = [
      { id: 'cr', collectionId: 'pastaabend', recipeId: 'lasagne', sort: 0 },
    ];
    expect(shown('recipe', 'lasagne', entries, { collectionRecipes })).toEqual([
      '2026-12-14',
      '2026-12-15',
    ]);
  });

  it('AC-004: an entry without a day ("vorgemerkt") is not planned', () => {
    const entries = [entry({ id: 'parked', date: null, kind: 'recipe', recipeId: 'lasagne' })];
    expect(shown('recipe', 'lasagne', entries)).toEqual([]);
  });

  it('AC-006: a series shows only its next Termin, marked as series', () => {
    const visits = plannedVisits('activity', 'bouldern', [], [], [tuesdays], [], today);
    expect(visits).toHaveLength(1);
    expect(visits[0]?.entry.date).toBe('2026-12-15');
    expect(visits[0]?.entry.series).toEqual({ seriesId: 'bouldern-series', on: '2026-12-15' });
    expect(visits[0]?.series).toBe(tuesdays);
  });

  it('AC-006: a series of another activity or of a restaurant is not listed', () => {
    const other: ActivitySeries = { ...tuesdays, id: 'x', activityId: 'yoga' };
    const mondo: ActivitySeries = {
      ...tuesdays,
      id: 'y',
      activityId: undefined,
      restaurantId: 'bouldern',
    };
    expect(shown('activity', 'bouldern', [], { series: [other, mondo] })).toEqual([]);
    expect(shown('restaurant', 'bouldern', [], { series: [mondo] })).toEqual(['2026-12-15 Serie']);
  });

  it('AC-007: the Termin of today counts as planned', () => {
    const thursdays: ActivitySeries = {
      ...tuesdays,
      rule: { type: 'weekly', every: 1, weekdays: [4] },
    };
    expect(shown('activity', 'bouldern', [], { series: [thursdays] })).toEqual([
      '2026-12-10 Serie',
    ]);
  });

  it('AC-008: a moved Termin stands on its new day, a cancelled one is skipped', () => {
    const moved: ActivitySeriesException = {
      id: 'm',
      seriesId: 'bouldern-series',
      on: '2026-12-15',
      movedTo: '2026-12-16',
    };
    const visits = plannedVisits('activity', 'bouldern', [], [], [tuesdays], [moved], today);
    expect(visits.map((visit) => visit.entry.date)).toEqual(['2026-12-16']);
    expect(visits[0]?.entry.series).toEqual({ seriesId: 'bouldern-series', on: '2026-12-15' });
    const cancelled: ActivitySeriesException = {
      id: 'c',
      seriesId: 'bouldern-series',
      on: '2026-12-15',
    };
    expect(
      shown('activity', 'bouldern', [], { series: [tuesdays], exceptions: [cancelled] }),
    ).toEqual(['2026-12-22 Serie']);
  });

  it('AC-008: a Termin moved from the past into the future is the next one', () => {
    const late: ActivitySeriesException = {
      id: 'l',
      seriesId: 'bouldern-series',
      on: '2026-12-08',
      movedTo: '2026-12-11',
    };
    expect(shown('activity', 'bouldern', [], { series: [tuesdays], exceptions: [late] })).toEqual([
      '2026-12-11 Serie',
    ]);
  });

  it('AC-009: an ended series and one too far ahead are not planned', () => {
    const ended: ActivitySeries = { ...tuesdays, endsOn: '2026-12-08' };
    const far: ActivitySeries = { ...tuesdays, startsOn: '2030-01-01' };
    expect(shown('activity', 'bouldern', [], { series: [ended, far] })).toEqual([]);
  });

  it('AC-010: single entries and the next Termin of a series are sorted together', () => {
    const entries = [bouldern('2026-12-19'), bouldern('2026-12-12')];
    expect(shown('activity', 'bouldern', entries, { series: [tuesdays] })).toEqual([
      '2026-12-12',
      '2026-12-15 Serie',
      '2026-12-19',
    ]);
  });
});
