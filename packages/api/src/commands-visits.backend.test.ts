// Spec 0079 "Besuchsbewertung": the stars of one plan entry over their own RPC, the taken-over first
// rating, a Termin of a series in one call, deletion and "Rückgängig", through the fake server and
// the other device's delta sync.
import { averageRatings, seriesPlanEntries, type MealPlanEntry } from '@housekeeping/core';
import { describe, expect, it } from 'vitest';

import { onWriteRejected } from './backend';
import { H, TODAY, withBackend } from './backend-test-helpers';
import { createActivitySeries } from './commands-activity-series';
import { addPlanEntry, removePlanEntry } from './commands-plan';
import { rateRestaurant } from './commands-restaurants';
import { markVisitNotDone, rateVisit, rateVisitWithComment } from './commands-visits';
import { ENRICO, NADJA, SLOT_DINNER } from './seed/demo';
import { getData, OfflineError, snapshot } from './store';

const fx = withBackend();
const YESTERDAY = '2026-11-19';

const enzo = () => {
  const place = getData().restaurants.find((candidate) => candidate.id === 'rest-enzo');
  if (!place) throw new Error('fixture');
  return place;
};
const entryOf = (id: string): MealPlanEntry => {
  const entry = getData().planEntries.find((candidate) => candidate.id === id);
  if (!entry) throw new Error('fixture');
  return entry;
};
const averageOfEnzo = () =>
  averageRatings([enzo()], getData().planEntries, TODAY).get('rest-enzo') ?? 0;

/** A restaurant of the household nobody has rated or visited, with a visit yesterday. */
async function visited(): Promise<string> {
  await fx.startEnrico();
  for (const member of Object.keys(enzo().ratings)) {
    fx.server.deleteRow(H, 'restaurant_ratings', `rest-enzo:${member}`);
  }
  for (const entry of getData().planEntries) {
    if (entry.restaurantId === 'rest-enzo') fx.server.deleteRow(H, 'meal_plan_entries', entry.id);
  }
  await fx.settle();
  const id = addPlanEntry({
    kind: 'restaurant',
    restaurantId: 'rest-enzo',
    date: YESTERDAY,
    eaterIds: [],
    slotId: SLOT_DINNER,
  });
  await fx.settle();
  fx.clearCalls();
  return id;
}

describe('spec 0079: rating one visit', () => {
  it('AC-001, AC-003: 4 stars stand at the visit and as "Du 4" at the restaurant, also for Nadja', async () => {
    const id = await visited();
    const nadja = await fx.startNadja();
    rateVisit(entryOf(id), 4);
    expect(entryOf(id).ratings).toEqual({ [ENRICO]: 4 });
    expect(enzo().ratings).toEqual({ [ENRICO]: 4 });
    await fx.settle(nadja);
    expect(fx.calls).toEqual([
      { fn: 'setVisitRating', args: [id, 4, { kind: 'restaurant', id: 'rest-enzo' }] },
    ]);
    const seen = fx.nadjaData(nadja);
    expect(seen.planEntries.find((entry) => entry.id === id)?.ratings).toEqual({ [ENRICO]: 4 });
    expect(seen.restaurants.find((place) => place.id === 'rest-enzo')).toMatchObject({
      ratings: { [ENRICO]: 4 },
      ratedFrom: { [ENRICO]: id },
    });
    expect(averageOfEnzo()).toBe(4);
  });

  it('review 03.12., finding 17: "Rückgängig" in the hint removes the stars of that visit again', async () => {
    const id = await visited();
    const undo = rateVisit(entryOf(id), 4);
    await fx.settle();
    undo();
    await fx.settle();
    expect(entryOf(id).ratings?.[ENRICO]).toBeUndefined();
    expect(enzo().ratings[ENRICO]).toBeUndefined();
  });

  it('AC-004, AC-006: with "Du 5" the visit only adds its 3 stars: 4,0', async () => {
    const id = await visited();
    rateRestaurant('rest-enzo', 5);
    rateVisit(entryOf(id), 3);
    await fx.settle();
    expect(enzo().ratings[ENRICO]).toBe(5);
    expect(averageOfEnzo()).toBe(4);
  });

  it('REQ-004: changing the rating at the restaurant lets go of the visit', async () => {
    const id = await visited();
    rateVisit(entryOf(id), 4);
    rateRestaurant('rest-enzo', 2);
    expect(enzo().ratedFrom?.[ENRICO]).toBeUndefined();
    expect(averageOfEnzo()).toBe(3);
    await fx.settle();
    expect(enzo().ratedFrom?.[ENRICO]).toBeUndefined();
    expect(averageOfEnzo()).toBe(3);
  });

  it('REQ-005: taking the stars back removes them, and the rating taken over from them', async () => {
    const id = await visited();
    rateVisit(entryOf(id), 4);
    await fx.settle();
    rateVisit(entryOf(id), null);
    await fx.settle();
    expect(entryOf(id).ratings?.[ENRICO]).toBeUndefined();
    expect(enzo().ratings[ENRICO]).toBeUndefined();
    expect(fx.server.rows(H, 'visit_ratings')).toEqual([]);
  });

  it('spec 0119 AC-014: × takes stars and comment; "Rückgängig" brings both back in one call', async () => {
    const id = await visited();
    rateVisitWithComment(entryOf(id), 4, 'Sehr lecker');
    await fx.settle();
    const undo = rateVisit(entryOf(id), null);
    await fx.settle();
    expect(entryOf(id).ratings?.[ENRICO]).toBeUndefined();
    expect(entryOf(id).comments?.[ENRICO]).toBeUndefined();
    fx.clearCalls();
    undo();
    expect(entryOf(id).ratings?.[ENRICO]).toBe(4);
    expect(entryOf(id).comments?.[ENRICO]).toBe('Sehr lecker');
    await fx.settle();
    expect(fx.calls).toEqual([
      {
        fn: 'setVisitRating',
        args: [id, 4, { kind: 'restaurant', id: 'rest-enzo' }, 'Sehr lecker'],
      },
    ]);
    expect(entryOf(id).comments?.[ENRICO]).toBe('Sehr lecker');
    expect(enzo().ratings[ENRICO]).toBe(4);
  });

  it('spec 0119 AC-016: "Rückgängig" after the entry was removed meanwhile does nothing', async () => {
    const id = await visited();
    rateVisitWithComment(entryOf(id), 4, 'Sehr lecker');
    await fx.settle();
    const undo = rateVisit(entryOf(id), null);
    await fx.settle();
    removePlanEntry(id);
    await fx.settle();
    fx.clearCalls();
    expect(() => undo()).not.toThrow();
    await fx.settle();
    expect(fx.calls).toEqual([]);
  });

  it('AC-009, REQ-001: not there, invalid stars or offline: refused before anything is sent', async () => {
    const id = await visited();
    expect(() => rateVisit({ ...entryOf(id), eaterIds: [NADJA] }, 4)).toThrow();
    expect(() => rateVisit(entryOf(id), 4.25)).toThrow();
    fx.environment.setOnline(false);
    expect(() => rateVisit(entryOf(id), 4)).toThrow(OfflineError);
    fx.environment.setOnline(true);
    await fx.settle();
    expect(fx.calls).toEqual([]);
    expect(entryOf(id).ratings).toBeUndefined();
  });

  it('audit 4: the entry stands for another restaurant by now: refused with a clear hint', async () => {
    const id = await visited();
    const shown = entryOf(id);
    const rejected: string[] = [];
    const stop = onWriteRejected((message) => rejected.push(message));
    fx.server.insertRows(H, {
      meal_plan_entries: [
        { ...fx.server.row(H, 'meal_plan_entries', id), id, restaurant_id: 'rest-pho' },
      ],
    });
    rateVisit(shown, 4);
    await fx.settle();
    stop();
    expect(rejected).toEqual([
      'Der Eintrag wurde zwischendurch geändert – bitte schau noch einmal und bewerte dann',
    ]);
    expect(fx.server.rows(H, 'visit_ratings')).toEqual([]);
    expect(enzo().ratings).toEqual({});
  });

  it('AC-010, AC-011: deleting the entry keeps "Du 4"; "Rückgängig" brings the stars back', async () => {
    const id = await visited();
    rateVisit(entryOf(id), 4);
    await fx.settle();
    const undo = snapshot();
    removePlanEntry(id);
    expect(averageOfEnzo()).toBe(4);
    await fx.settle();
    expect(fx.server.rows(H, 'visit_ratings')).toEqual([]);
    expect(enzo().ratings[ENRICO]).toBe(4);
    expect(enzo().ratedFrom?.[ENRICO]).toBeUndefined();

    undo();
    expect(entryOf(id).ratings).toEqual({ [ENRICO]: 4 });
    await fx.settle();
    expect(entryOf(id).ratings).toEqual({ [ENRICO]: 4 });
    expect(enzo().ratedFrom?.[ENRICO]).toBe(id);
    expect(averageOfEnzo()).toBe(4);
  });
});

describe('spec 0079, Entscheidung 5: a Termin of a series', () => {
  const termin = (seriesId: string) => {
    const data = getData();
    const found = seriesPlanEntries(
      data.activitySeries,
      data.activitySeriesExceptions,
      YESTERDAY,
      YESTERDAY,
    ).find((entry) => entry.series?.seriesId === seriesId);
    if (!found) throw new Error('fixture');
    return found;
  };
  // 19 November 2026 is a Thursday.
  const weekly = {
    activityId: 'act-bouldern',
    rule: { type: 'weekly' as const, every: 1, weekdays: [4] },
    startsOn: YESTERDAY,
    slotId: SLOT_DINNER,
    eaterIds: [],
    guests: 0,
  };

  it('rating it makes it a plan entry with its stars, in one call', async () => {
    await fx.startEnrico();
    const seriesId = createActivitySeries(weekly);
    await fx.settle();
    fx.clearCalls();
    rateVisit(termin(seriesId), 4.5);
    await fx.settle();
    expect(fx.calls.map((call) => call.fn)).toEqual(['rateOccurrence']);
    const entry = getData().planEntries.find(
      (candidate) => candidate.activityId === 'act-bouldern' && candidate.date === YESTERDAY,
    );
    expect(entry?.ratings).toEqual({ [ENRICO]: 4.5 });
    expect(() => termin(seriesId)).toThrow('fixture');
  });

  it('"Nicht gemacht" makes it a plan entry that did not happen; "Rückgängig" gives the Termin back', async () => {
    await fx.startEnrico();
    const seriesId = createActivitySeries(weekly);
    await fx.settle();
    const before = getData().planEntries.length;
    const undo = markVisitNotDone(termin(seriesId));
    await fx.settle();
    expect(() => termin(seriesId)).toThrow('fixture');
    expect(getData().planEntries.filter((entry) => entry.notDone)).not.toEqual([]);
    undo();
    await fx.settle();
    expect(termin(seriesId).date).toBe(YESTERDAY);
    expect(getData().planEntries).toHaveLength(before);
  });

  it('"Nicht gemacht" of a plan entry marks it, "Rückgängig" takes it back', async () => {
    const id = await visited();
    const undo = markVisitNotDone(entryOf(id));
    await fx.settle();
    expect(entryOf(id).notDone).toBe(true);
    undo();
    await fx.settle();
    expect(entryOf(id).notDone).toBeUndefined();
  });
});
