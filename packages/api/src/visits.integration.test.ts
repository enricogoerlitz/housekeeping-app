// "Besuchsbewertung" against the running local stack (spec 0079): two devices rate the same visit at
// once, deleting the entry and "Rückgängig" bring everyone's stars back (AC-010), and a Termin of a
// series is rated in one call. The test works on a restaurant of its own and removes it. Skipped
// unless SUPABASE_LOCAL=1, e.g.
//
//   SUPABASE_LOCAL=1 node scripts/with-env.mjs \
//     pnpm --filter @housekeeping/api exec vitest run src/visits.integration.test.ts
import { addDays, averageRatings, seriesPlanEntries } from '@housekeeping/core';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it } from 'vitest';

import { startBackend, stopBackend, type Environment } from './backend';
import { createActivitySeries, deleteActivitySeries } from './commands-activity-series';
import { deleteRestaurant } from './commands-places';
import { addPlanEntry, removePlanEntry } from './commands-plan';
import { createRestaurant } from './commands-restaurants';
import { rateVisit } from './commands-visits';
import { TEST_ACCOUNTS, TEST_PASSWORD } from './dev-accounts';
import { createMemoryStorage } from './storage';
import { getData, getState, snapshot } from './store';
import { createSupabaseTransport, fromSupabaseClient } from './transport-supabase';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env;
const enabled = env?.SUPABASE_LOCAL === '1';
const url = env?.EXPO_PUBLIC_SUPABASE_URL ?? '';
const key = env?.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';

const online: Environment = {
  isOnline: () => true,
  isVisible: () => true,
  subscribe: () => () => {},
};

async function signedIn(index: number): Promise<{ client: SupabaseClient; userId: string }> {
  const account = TEST_ACCOUNTS[index];
  if (!url || !key || !account) throw new Error('local stack configuration missing');
  const client = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await client.auth.signInWithPassword({
    email: account.email,
    password: TEST_PASSWORD,
  });
  if (error || !data.user) throw new Error('sign-in failed');
  return { client, userId: data.user.id };
}

afterEach(async () => {
  await stopBackend();
});

describe.skipIf(!enabled)('spec 0079: rating visits in the local stack', () => {
  it('AC-010, AC-011 and two devices at once: one value per person and visit, undo brings all back', async () => {
    const enrico = await signedIn(0);
    const second = await signedIn(0);
    const nadja = await signedIn(1);
    const engine = await startBackend({
      transport: {
        ...createSupabaseTransport(fromSupabaseClient(enrico.client)),
        subscribe: () => () => {},
      },
      storage: createMemoryStorage(),
      userId: enrico.userId,
      environment: online,
    });
    const settle = async () => {
      await engine.whenIdle();
      await engine.pull();
      await engine.whenIdle();
    };
    await settle();
    const slot = getData().household.mealSlots.at(-1);
    if (!slot) throw new Error('seed: a meal slot is missing');
    const yesterday = addDays(getState().today, -1);
    const placeId = createRestaurant({ name: `Besuchsprobe ${Date.now()}` });
    const place = () => getData().restaurants.find((candidate) => candidate.id === placeId);
    const visit = (id: string) => getData().planEntries.find((entry) => entry.id === id);
    const average = () => {
      const item = place();
      return item && averageRatings([item], getData().planEntries, getState().today).get(placeId);
    };
    try {
      const entryId = addPlanEntry({
        date: yesterday,
        slotId: slot.id,
        kind: 'restaurant',
        restaurantId: placeId,
        eaterIds: [],
      });
      await settle();

      const visitOf = { entry_id: entryId, kind: 'restaurant', target_id: placeId };
      const answers = await Promise.all([
        enrico.client.rpc('set_visit_rating', { ...visitOf, stars: 2 }),
        second.client.rpc('set_visit_rating', { ...visitOf, stars: 4 }),
        nadja.client.rpc('set_visit_rating', { ...visitOf, stars: 5 }),
      ]);
      expect(answers.map((answer) => answer.error)).toEqual([null, null, null]);
      await settle();
      const own = visit(entryId)?.ratings?.[enrico.userId];
      expect([2, 4]).toContain(own);
      expect(place()?.ratings).toEqual({ [enrico.userId]: own, [nadja.userId]: 5 });
      expect(average()).toBe(((own ?? 0) + 5) / 2);

      const undo = snapshot();
      removePlanEntry(entryId);
      await settle();
      expect(place()?.ratings).toEqual({ [enrico.userId]: own, [nadja.userId]: 5 });
      expect(place()?.ratedFrom).toBeUndefined();
      undo();
      await settle();
      expect(visit(entryId)?.ratings).toEqual({ [enrico.userId]: own, [nadja.userId]: 5 });
      expect(place()?.ratedFrom).toEqual({ [enrico.userId]: entryId, [nadja.userId]: entryId });

      const seriesId = createActivitySeries({
        restaurantId: placeId,
        rule: { type: 'yearly' },
        startsOn: yesterday,
        slotId: slot.id,
        eaterIds: [],
        guests: 0,
      });
      await settle();
      const termin = seriesPlanEntries(
        getData().activitySeries.filter((series) => series.id === seriesId),
        [],
        yesterday,
        yesterday,
      )[0];
      if (!termin) throw new Error('no Termin');
      rateVisit(termin, 1);
      await settle();
      expect(
        getData()
          .planEntries.filter((entry) => entry.restaurantId === placeId)
          .map((entry) => entry.ratings?.[enrico.userId])
          .sort(),
      ).toEqual([1, own]);
      deleteActivitySeries(seriesId, getState().today);
      await settle();
    } finally {
      for (const entry of getData().planEntries) {
        if (entry.restaurantId === placeId) removePlanEntry(entry.id);
      }
      await settle();
      deleteRestaurant(placeId);
      await settle();
      expect(place()).toBeUndefined();
    }
  });
});
