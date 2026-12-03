// Spec 0078, AC-013 against the running local stack: Enrico and Nadja catch up at the same time, on
// three connections each, and no entry is embedded twice. Foundry is not asked; the vectors are
// made up. The test works in a household of its own and deletes it. Skipped unless SUPABASE_LOCAL=1.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, it } from 'vitest';

import { TEST_ACCOUNTS, TEST_PASSWORD } from './dev-accounts';
import { starterPayload } from './starter/payload';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env;
const enabled = env?.SUPABASE_LOCAL === '1';
const url = env?.EXPO_PUBLIC_SUPABASE_URL ?? '';
const key = env?.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';

const MODEL = 'integration-test';
const ENTRIES = 60;
const vector = JSON.stringify(Array.from({ length: 1536 }, (_, index) => (index === 0 ? 1 : 0)));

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

async function rpc<T>(client: SupabaseClient, fn: string, args: object): Promise<T> {
  const { data, error } = await client.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data as T;
}

interface Claim {
  id: string;
  hash: string;
  claimed_at: string;
}

it.skipIf(!enabled)(
  'AC-013: two people catching up at once embed every entry exactly once',
  async () => {
    const enrico = await signedIn(0);
    const nadja = await signedIn(1);
    const householdId = await rpc<string>(enrico.client, 'create_household', {
      name: 'Suche 0078',
      starter: starterPayload(),
    });
    try {
      const invitation = await rpc<string>(enrico.client, 'invite_member', {
        household_id: householdId,
        email: TEST_ACCOUNTS[1]!.email,
      });
      await rpc(nadja.client, 'accept_invitation', { invitation_id: invitation });
      const { error } = await enrico.client.from('recipes').insert(
        Array.from({ length: ENTRIES }, (_, index) => ({
          household_id: householdId,
          title: `Gericht ${index}`,
        })),
      );
      expect(error).toBeNull();
      const household = { p_household_id: householdId, p_model: MODEL };

      const embedded: string[] = [];
      const catchUp = async (client: SupabaseClient) => {
        for (;;) {
          const claims = await rpc<Claim[]>(client, 'claim_search_embeddings', {
            ...household,
            p_limit: 7,
            p_retry: false,
          });
          if (claims.length === 0) return;
          embedded.push(...claims.map((claim) => claim.id));
          const items = claims.map(({ id, hash, claimed_at }) => ({
            id,
            hash,
            claimed_at,
            embedding: vector,
          }));
          // The time goes through JSON to the microsecond, else the claim would not be found again.
          expect(
            await rpc(client, 'store_search_embeddings', { ...household, p_items: items }),
          ).toBe(claims.length);
        }
      };
      const people = [enrico.client, nadja.client, enrico.client];
      await Promise.all([...people, ...people].map(catchUp));

      expect(embedded).toHaveLength(new Set(embedded).size);
      const status = await rpc<{ total: number; current: number }>(
        nadja.client,
        'search_embeddings_status',
        household,
      );
      expect(status.current).toBe(status.total);
      expect(embedded).toHaveLength(status.total);
      expect(status.total).toBeGreaterThanOrEqual(ENTRIES);
    } finally {
      await nadja.client.rpc('remove_member', {
        household_id: householdId,
        profile_id: nadja.userId,
      });
      await rpc(enrico.client, 'begin_household_deletion', { household_id: householdId });
      await rpc(enrico.client, 'delete_household', { household_id: householdId });
    }
  },
  30_000,
);
