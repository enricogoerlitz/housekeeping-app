// Spec 0099 "Reisen bewerten": stars and an optional comment per person of a trip over their own RPC
// (set_trip_rating), through the fake server and the other device's delta sync.
import { tripAverage, type Trip } from '@housekeeping/core';
import { describe, expect, it } from 'vitest';

import { H, withBackend } from './backend-test-helpers';
import { rateTrip, removeTrip } from './commands-trips';
import { ENRICO, NADJA } from './seed/demo';
import { getData, OfflineError } from './store';

const fx = withBackend();

const tripOf = (id: string): Trip => {
  const trip = getData().trips.find((candidate) => candidate.id === id);
  if (!trip) throw new Error('fixture');
  return trip;
};

/** "Mallorca" with Enrico only, ended yesterday (today is 20 November 2026). */
async function travelled(to = '2026-11-19', extra: Record<string, unknown> = {}): Promise<void> {
  fx.server.insertRows(H, {
    trips: [
      {
        id: 'trip-past',
        from_on: '2026-11-12',
        to_on: to,
        note: 'Mallorca',
        draft: false,
        kind: 'trip',
        ...extra,
      },
    ],
    trip_members: [{ id: 'trip-past-enrico', trip_id: 'trip-past', member_id: ENRICO }],
  });
  await fx.startEnrico();
}

describe('spec 0099 REQ-001: stars and comment of a trip', () => {
  it('AC-001: ★ 5 and "Traumhaft": the trip shows ★ 5,0, also on Nadja\'s device', async () => {
    await travelled();
    const nadja = await fx.startNadja();
    rateTrip('trip-past', 5, ' Traumhaft ');
    expect(tripOf('trip-past')).toMatchObject({
      ratings: { [ENRICO]: 5 },
      comments: { [ENRICO]: 'Traumhaft' },
    });
    await fx.settle(nadja);
    expect(fx.calls).toEqual([{ fn: 'setTripRating', args: ['trip-past', 5, 'Traumhaft'] }]);
    expect(tripAverage(tripOf('trip-past'))).toBe(5);
    const seen = fx.nadjaData(nadja).trips.find((trip) => trip.id === 'trip-past');
    expect(seen).toMatchObject({ ratings: { [ENRICO]: 5 }, comments: { [ENRICO]: 'Traumhaft' } });
  });

  it('on its last day already; changing the stars keeps the comment', async () => {
    await travelled('2026-11-20');
    rateTrip('trip-past', 4, 'Schön');
    await fx.settle();
    rateTrip('trip-past', 5);
    await fx.settle();
    expect(tripOf('trip-past')).toMatchObject({
      ratings: { [ENRICO]: 5 },
      comments: { [ENRICO]: 'Schön' },
    });
  });

  it('taking the stars back takes the comment along; "Rückgängig" brings both back', async () => {
    await travelled();
    rateTrip('trip-past', 4, 'Schön');
    await fx.settle();
    const undo = rateTrip('trip-past', null);
    expect(tripOf('trip-past').ratings).toBeUndefined();
    await fx.settle();
    expect(fx.server.rows(H, 'trip_ratings')).toEqual([]);
    expect(tripOf('trip-past').comments).toBeUndefined();
    undo();
    await fx.settle();
    expect(tripOf('trip-past')).toMatchObject({
      ratings: { [ENRICO]: 4 },
      comments: { [ENRICO]: 'Schön' },
    });
  });

  it('AC-002: before its end: refused in the app and at the server', async () => {
    await travelled('2026-11-21');
    expect(() => rateTrip('trip-past', 5)).toThrow('Das kannst du nicht bewerten.');
    await expect(
      fx.server.transport(ENRICO).setTripRating('trip-past', 5, null),
    ).rejects.toMatchObject({ code: 'trip_not_ratable' });
    expect(fx.calls).toEqual([]);
  });

  it('AC-003: Nadja was not on it: refused at the server', async () => {
    await travelled();
    await expect(
      fx.server.transport(NADJA).setTripRating('trip-past', 5, null),
    ).rejects.toMatchObject({ code: 'not_there' });
    expect(fx.server.rows(H, 'trip_ratings')).toEqual([]);
  });

  it('AC-004: a draft is not rated', async () => {
    await travelled('2026-11-19', { draft: true });
    expect(() => rateTrip('trip-past', 5)).toThrow('Das kannst du nicht bewerten.');
    await expect(
      fx.server.transport(ENRICO).setTripRating('trip-past', 5, null),
    ).rejects.toMatchObject({ code: 'trip_not_ratable' });
  });

  it('AC-005: a member of another household or nobody signed in: refused', async () => {
    await travelled();
    fx.server.addProfile({ id: 'm-vera', name: 'Vera', email: 'vera@example.com' });
    await expect(
      fx.server.transport('m-vera').setTripRating('trip-past', 5, null),
    ).rejects.toMatchObject({ code: 'trip_not_found' });
    await expect(fx.server.transport('').setTripRating('trip-past', 5, null)).rejects.toMatchObject(
      { code: 'not_authenticated' },
    );
  });

  it('invalid stars, a comment too long or offline: refused before anything is sent', async () => {
    await travelled();
    expect(() => rateTrip('trip-past', 4.25)).toThrow();
    expect(() => rateTrip('trip-past', 4, 'a'.repeat(1001))).toThrow('Höchstens 1000 Zeichen');
    fx.environment.setOnline(false);
    expect(() => rateTrip('trip-past', 4)).toThrow(OfflineError);
    fx.environment.setOnline(true);
    await fx.settle();
    expect(fx.calls).toEqual([]);
  });

  it('deleting the trip takes its ratings along', async () => {
    await travelled();
    rateTrip('trip-past', 4);
    await fx.settle();
    removeTrip('trip-past');
    await fx.settle();
    expect(fx.server.rows(H, 'trip_ratings')).toEqual([]);
  });
});
