import { describe, expect, it } from 'vitest';

import { recapItems, tripRecapKicker } from './recap';
import { enrico, makeRecipe, nadja, trip } from './test-fixtures';
import {
  canRateTrip,
  countedTripRatings,
  tripAverage,
  tripRatingTitle,
  withTripRating,
} from './trip-ratings';
import type { Trip } from './types';

// Monday, 7 December 2026.
const today = '2026-12-07';
const mallorca: Trip = trip('mallorca', [enrico.id], '2026-11-29', '2026-12-06', 'Mallorca');

describe('spec 0099 REQ-001: who may rate a trip, and when', () => {
  it('AC-001: Enrico was on it and it ended yesterday', () => {
    expect(canRateTrip(mallorca, enrico.id, today)).toBe(true);
  });

  it('from its last day on', () => {
    expect(canRateTrip({ ...mallorca, to: today }, enrico.id, today)).toBe(true);
  });

  it('AC-002: not before its end', () => {
    expect(
      canRateTrip({ ...mallorca, from: '2026-12-08', to: '2026-12-12' }, enrico.id, today),
    ).toBe(false);
  });

  it('AC-003: not who was not on it', () => {
    expect(canRateTrip(mallorca, nadja.id, today)).toBe(false);
  });

  it('AC-004: not a draft', () => {
    expect(canRateTrip({ ...mallorca, draft: true }, enrico.id, today)).toBe(false);
  });
});

describe('spec 0099 REQ-001: the stars of a trip', () => {
  it('AC-001: "★ 5,0" from Enrico\'s 5; only people still on it count', () => {
    const rated = { ...mallorca, ratings: { [enrico.id]: 5, [nadja.id]: 1 } };
    expect(countedTripRatings(rated)).toEqual([[enrico.id, 5]]);
    expect(tripAverage(rated)).toBe(5);
    expect(tripAverage(mallorca)).toBeUndefined();
  });

  it('rating sets stars and comment, null takes both back', () => {
    const rated = withTripRating(mallorca, enrico.id, 5, 'Traumhaft');
    expect(rated.ratings).toEqual({ [enrico.id]: 5 });
    expect(rated.comments).toEqual({ [enrico.id]: 'Traumhaft' });
    const plain = withTripRating(rated, enrico.id, 4);
    expect(plain.comments).toEqual({ [enrico.id]: 'Traumhaft' });
    const cleared = withTripRating(rated, enrico.id, 4, null);
    expect(cleared.comments).toEqual({});
    const gone = withTripRating(rated, enrico.id, null);
    expect(gone.ratings).toEqual({});
    expect(gone.comments).toEqual({});
  });
});

describe('spec 0099 Entscheidung 3: the name of a trip', () => {
  it('its note, else "Reise vom 1.–8.12."', () => {
    expect(tripRatingTitle(mallorca)).toBe('Mallorca');
    expect(
      tripRatingTitle({ ...mallorca, note: undefined, from: '2026-12-01', to: '2026-12-08' }),
    ).toBe('Reise vom 1.–8.12.');
    expect(
      tripRatingTitle({ ...mallorca, note: undefined, from: '2026-11-28', to: '2026-12-03' }),
    ).toBe('Reise vom 28.11.–3.12.');
    expect(
      tripRatingTitle({
        ...mallorca,
        note: undefined,
        kind: 'holiday',
        from: '2026-12-01',
        to: '2026-12-01',
      }),
    ).toBe('Urlaub vom 1.12.');
  });

  it('AC-006: the kicker "Reise · bis vorgestern"', () => {
    expect(tripRecapKicker({ ...mallorca, to: '2026-12-05' }, today)).toBe(
      'Reise · bis vorgestern',
    );
    expect(tripRecapKicker({ ...mallorca, kind: 'holiday' }, today)).toBe('Urlaub · bis gestern');
  });
});

describe('spec 0099 REQ-002: trips in "Wie war\'s?"', () => {
  const ask = (trips: Trip[], memberId = enrico.id) =>
    recapItems({
      entries: [],
      recipesById: {},
      restaurantsById: {},
      activitiesById: {},
      memberId,
      today,
      slotOrder: [],
      trips,
    });

  it('AC-006: "Mallorca" ended the day before yesterday and I was on it', () => {
    const items = ask([{ ...mallorca, to: '2026-12-05' }]);
    expect(items).toEqual([
      {
        kind: 'trip',
        trip: { ...mallorca, to: '2026-12-05' },
        targetId: 'mallorca',
        title: 'Mallorca',
        date: '2026-12-05',
      },
    ]);
  });

  it('AC-007: rated, it is not asked any more', () => {
    expect(ask([{ ...mallorca, ratings: { [enrico.id]: 4 } }])).toEqual([]);
  });

  it('not today, not a draft, not 366 days back, not who was not on it', () => {
    expect(ask([{ ...mallorca, to: today }])).toEqual([]);
    expect(ask([{ ...mallorca, draft: true }])).toEqual([]);
    expect(ask([{ ...mallorca, from: '2025-12-01', to: '2025-12-06' }])).toEqual([]);
    expect(ask([{ ...mallorca, from: '2025-12-01', to: '2025-12-07' }])).toHaveLength(1);
    expect(ask([mallorca], nadja.id)).toEqual([]);
  });

  it('sorted into the stack by its end: youngest day first, before the visits of that day', () => {
    const items = recapItems({
      entries: [
        {
          id: 'sa',
          date: '2026-12-05',
          slotId: 'abend',
          kind: 'recipe',
          recipeId: 'lasagne',
          eaterIds: [],
          guests: 0,
          portions: 2,
          variants: [],
          sort: 0,
        },
        {
          id: 'so',
          date: '2026-12-06',
          slotId: 'abend',
          kind: 'recipe',
          recipeId: 'lasagne',
          eaterIds: [],
          guests: 0,
          portions: 2,
          variants: [],
          sort: 0,
        },
      ],
      recipesById: {
        lasagne: makeRecipe({ id: 'lasagne', title: 'Lasagne' }),
      },
      restaurantsById: {},
      activitiesById: {},
      memberId: enrico.id,
      today,
      slotOrder: ['abend'],
      trips: [{ ...mallorca, to: '2026-12-05' }],
    });
    expect(items.map((item) => (item.kind === 'trip' ? 'trip' : item.entry.id))).toEqual([
      'so',
      'trip',
      'sa',
    ]);
  });
});
