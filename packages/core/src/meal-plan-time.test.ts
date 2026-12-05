import { describe, expect, it } from 'vitest';

import { entriesForDay, orderSlotEntries } from './meal-plan';
import type { MealPlanEntry } from './types';

// Spec 0085: within a Tageszeit, entries with a time stand by that time.

function entry(partial: Partial<MealPlanEntry> & Pick<MealPlanEntry, 'id'>): MealPlanEntry {
  return {
    date: '2026-11-20',
    slotId: 'slot-abend',
    kind: 'recipe',
    eaterIds: [],
    guests: 0,
    portions: 2,
    variants: [],
    sort: 0,
    ...partial,
  };
}

const act = (id: string, startsAt?: string, sort = 0) =>
  entry({
    id,
    kind: 'activity',
    activityId: `act-${id}`,
    sort,
    ...(startsAt ? { startsAt: startsAt as MealPlanEntry['startsAt'] } : {}),
  });
const restaurant = (id: string, startsAt: string) =>
  entry({
    id,
    kind: 'restaurant',
    restaurantId: 'r',
    startsAt: startsAt as MealPlanEntry['startsAt'],
  });
const ids = (list: MealPlanEntry[]) => orderSlotEntries(list).map((e) => e.id);

describe('ordering by time within a Tageszeit', () => {
  it('AC-001: 19:30 added first, 18:00 later → 18:00 first', () => {
    expect(ids([act('spaet', '19:30', 0), act('frueh', '18:00', 1)])).toEqual(['frueh', 'spaet']);
  });

  it('AC-002: a restaurant at 17:00 stands before an activity at 19:00', () => {
    expect(ids([act('sport', '19:00'), restaurant('enzo', '17:00')])).toEqual(['enzo', 'sport']);
  });

  it('AC-003: an occurrence of a series is ordered by its time like a single entry', () => {
    const occurrence = entry({
      id: 'serie',
      kind: 'activity',
      activityId: 'a',
      startsAt: '18:30',
      series: { seriesId: 's', on: '2026-11-20' },
    });
    expect(ids([occurrence, act('einzel', '18:00')])).toEqual(['einzel', 'serie']);
  });

  it('AC-004: a time outside its Tageszeit keeps the entry in its group, ordered by time', () => {
    const early = entry({ ...act('frueh', '08:00'), slotId: 'slot-mittag' });
    const noon = entry({ ...act('mittag', '12:00'), slotId: 'slot-mittag' });
    const evening = entry({ id: 'abend' });
    expect(
      entriesForDay([evening, noon, early], '2026-11-20', ['slot-mittag', 'slot-abend']).map(
        (e) => e.id,
      ),
    ).toEqual(['frueh', 'mittag', 'abend']);
  });

  it('AC-005: entries without a time come after those with one, in the old order', () => {
    expect(ids([entry({ id: 'rezept' }), act('ohne'), restaurant('enzo', '20:00')])).toEqual([
      'enzo',
      'ohne',
      'rezept',
    ]);
  });

  it('AC-006: without any time the order is as before', () => {
    expect(ids([act('b', undefined, 1), act('a', undefined, 0)])).toEqual(['a', 'b']);
  });

  it('AC-007: equal times fall back to kind, sort, id', () => {
    expect(ids([restaurant('enzo', '19:00'), act('z', '19:00', 1), act('y', '19:00', 1)])).toEqual([
      'y',
      'z',
      'enzo',
    ]);
  });
});
