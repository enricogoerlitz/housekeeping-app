// Spec 0225: "Rückgängig" brings back everything a deletion took along: the comments of a visit, the
// packed state, stars and comments of a trip, the comments and the series Notizen of a recipe,
// restaurant or activity. The fake server keeps and restores like the database
// (supabase/tests/undo_brings_everything_back.test.sql).
import { addDays } from '@housekeeping/core';
import { describe, expect, it, vi } from 'vitest';

import { H, TODAY, withBackend } from './backend-test-helpers';
import { deleteActivity, deleteRestaurant } from './commands-places';
import { removePlanEntry } from './commands-plan';
import { setPacked } from './commands-packing';
import { deleteRecipe } from './commands-recipes';
import { removeTrip } from './commands-trips';
import { ENRICO, NADJA, SLOT_DINNER } from './seed/demo';
import { getData, snapshot } from './store';

const fx = withBackend();
const YESTERDAY = addDays(TODAY, -1);
const HOUR = 60 * 60 * 1000;

const mallorca = () => getData().trips.find((trip) => trip.note === 'Urlaub Mallorca');
const packingList = () => {
  const bags = getData().packingListBags.filter((bag) => bag.tripId === mallorca()?.id);
  return getData().packingItems.filter((item) => bags.some((bag) => bag.id === item.listBagId));
};

describe('spec 0225 REQ-001: a visit', () => {
  const VISIT = {
    id: 'e-visit',
    date: YESTERDAY,
    slot_id: SLOT_DINNER,
    kind: 'restaurant',
    restaurant_id: 'rest-enzo',
  };
  async function visited(): Promise<void> {
    fx.server.insertRows(H, {
      meal_plan_entries: [VISIT],
      visit_ratings: [
        {
          id: `e-visit:${ENRICO}`,
          entry_id: 'e-visit',
          member_id: ENRICO,
          stars: 4,
          comment: 'Top',
        },
        {
          id: `e-visit:${NADJA}`,
          entry_id: 'e-visit',
          member_id: NADJA,
          stars: 2,
          comment: 'Laut',
        },
      ],
    });
    await fx.startEnrico();
  }
  const visit = () => getData().planEntries.find((entry) => entry.id === 'e-visit');

  it('AC-001: stars and comments of both persons come back', async () => {
    await visited();
    const restore = snapshot();
    removePlanEntry('e-visit');
    await fx.settle();
    expect(fx.server.rows(H, 'visit_ratings')).toEqual([]);
    expect(restore()).toBe(true);
    await fx.settle();
    expect(visit()?.ratings).toEqual({ [ENRICO]: 4, [NADJA]: 2 });
    expect(visit()?.comments).toEqual({ [ENRICO]: 'Top', [NADJA]: 'Laut' });
  });

  it('AC-002: after more than an hour the entry comes back without them', async () => {
    await visited();
    const restore = snapshot();
    removePlanEntry('e-visit');
    await fx.settle();
    await vi.advanceTimersByTimeAsync(HOUR + 60_000);
    restore();
    await fx.settle();
    expect(visit()).toBeDefined();
    expect(fx.server.rows(H, 'visit_ratings')).toEqual([]);
  });
});

describe('spec 0225 REQ-002: a trip', () => {
  it('AC-003: the packed state comes back with person and time, also on the other device', async () => {
    await fx.startEnrico();
    const nadja = await fx.startNadja();
    const open = packingList().find((item) => !item.packed);
    if (!open) throw new Error('fixture');
    setPacked(open.id, true);
    await fx.settle(nadja);
    const before = packingList();
    expect(before.filter((item) => item.packed).length).toBeGreaterThan(1);
    expect(before.some((item) => !item.packed)).toBe(true);
    const trip = mallorca();
    if (!trip) throw new Error('fixture');
    const restore = snapshot();
    removeTrip(trip.id);
    await fx.settle(nadja);
    expect(fx.server.rows(H, 'packing_list_bags')).toEqual([]);
    expect(restore()).toBe(true);
    await fx.settle(nadja);
    expect(mallorca()).toEqual(trip);
    expect(packingList()).toEqual(before);
    const ids = new Set(before.map((item) => item.id));
    expect(fx.nadjaData(nadja).packingItems.filter((item) => ids.has(item.id))).toEqual(before);
  });

  const PAST = {
    trips: [
      {
        id: 'trip-past',
        from_on: '2026-11-12',
        to_on: YESTERDAY,
        note: 'Rom',
        draft: false,
        kind: 'trip',
      },
    ],
    trip_members: [
      { id: 'past-enrico', trip_id: 'trip-past', member_id: ENRICO },
      { id: 'past-nadja', trip_id: 'trip-past', member_id: NADJA },
    ],
    trip_ratings: [
      {
        id: `trip-past:${ENRICO}`,
        trip_id: 'trip-past',
        member_id: ENRICO,
        stars: 5,
        comment: 'Toll',
      },
      {
        id: `trip-past:${NADJA}`,
        trip_id: 'trip-past',
        member_id: NADJA,
        stars: 3,
        comment: 'Heiß',
      },
    ],
  };
  const past = () => getData().trips.find((trip) => trip.id === 'trip-past');
  const insertTrip = [
    {
      kind: 'insert' as const,
      table: 'trips',
      row: { id: 'trip-past', from_on: '2026-11-12', to_on: YESTERDAY },
    },
    {
      kind: 'insert' as const,
      table: 'trip_members',
      row: { id: 'past-again', trip_id: 'trip-past', member_id: NADJA },
    },
  ];

  it('AC-004: stars and comments of both persons come back', async () => {
    fx.server.insertRows(H, PAST);
    await fx.startEnrico();
    const restore = snapshot();
    removeTrip('trip-past');
    await fx.settle();
    expect(fx.server.rows(H, 'trip_ratings')).toEqual([]);
    expect(restore()).toBe(true);
    await fx.settle();
    expect(past()?.ratings).toEqual({ [ENRICO]: 5, [NADJA]: 3 });
    expect(past()?.comments).toEqual({ [ENRICO]: 'Toll', [NADJA]: 'Heiß' });
  });

  it('AC-005: the other person and a late "Rückgängig" bring no rating back', async () => {
    fx.server.insertRows(H, PAST);
    await fx.startEnrico();
    const restore = snapshot();
    removeTrip('trip-past');
    await fx.settle();
    await fx.server.transport(NADJA).applyChanges(H, insertTrip);
    expect(fx.server.rows(H, 'trip_ratings')).toEqual([]);
    await fx.server
      .transport(ENRICO)
      .applyChanges(H, [{ kind: 'delete', table: 'trips', id: 'trip-past' }]);
    await vi.advanceTimersByTimeAsync(HOUR + 60_000);
    restore();
    await fx.settle();
    expect(fx.server.rows(H, 'trip_ratings')).toEqual([]);
  });

  it('AC-006: "Rückgängig" never sends a rating', async () => {
    fx.server.insertRows(H, PAST);
    await fx.startEnrico();
    const restore = snapshot();
    removeTrip('trip-past');
    await fx.settle();
    fx.clearCalls();
    restore();
    await fx.settle();
    expect(JSON.stringify(fx.calls)).not.toContain('trip_ratings');
    expect(JSON.stringify(fx.calls)).not.toContain('Toll');
  });
});

describe('spec 0225 REQ-003: a recipe, a restaurant, an activity', () => {
  it.each([
    ['recipe', 'recipe_id', 'rec-lasagne', deleteRecipe],
    ['restaurant', 'restaurant_id', 'rest-enzo', deleteRestaurant],
    ['activity', 'activity_id', 'act-bouldern', deleteActivity],
  ] as const)(
    'AC-007, AC-010: %s: comments, series and Notiz come back',
    async (_, column, id, remove) => {
      fx.server.insertRows(H, {
        item_comments: [
          {
            id: 'c-e',
            [column]: id,
            author_id: ENRICO,
            text: 'Lecker',
            created_at: '2026-11-01T10:00:00Z',
          },
          {
            id: 'c-n',
            [column]: id,
            author_id: NADJA,
            text: 'Fein',
            created_at: '2026-11-02T10:00:00Z',
          },
        ],
        activity_series: [
          {
            id: 's-1',
            [column]: id,
            rule: { type: 'yearly' },
            starts_on: '2027-01-01',
            slot_id: SLOT_DINNER,
            starts_at: '18:00:00',
            ends_at: '20:00:00',
            eater_ids: [],
            guests: 0,
          },
        ],
        activity_series_notes: [
          { id: 'n-1', series_id: 's-1', on_date: '2027-01-01', notes: 'Tisch am Fenster' },
        ],
      });
      await fx.startEnrico();
      const comments = () =>
        getData().itemComments.map((c) => [c.id, c.authorId, c.text, c.createdAt.slice(0, 10)]);
      const before = comments();
      const series = getData().activitySeries.find((one) => one.id === 's-1');
      expect(before).toHaveLength(2);
      expect(series).toBeDefined();
      const restore = snapshot();
      remove(id);
      await fx.settle();
      expect(fx.server.rows(H, 'item_comments')).toEqual([]);
      expect(restore()).toBe(true);
      await fx.settle();
      expect(comments()).toEqual(before);
      expect(getData().activitySeries.find((one) => one.id === 's-1')).toEqual(series);
      expect(getData().seriesNotes).toMatchObject([{ seriesId: 's-1', notes: 'Tisch am Fenster' }]);
    },
  );
});
