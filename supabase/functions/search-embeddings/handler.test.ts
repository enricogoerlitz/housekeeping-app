import { describe, expect, it, vi } from 'vitest';

import { fakeClient, fakeDeps, post } from '../_shared/test-fakes.ts';
import { HOUSEHOLD_ID, householdTables } from '../_shared/test-household.ts';
import { handler } from './handler.ts';

const status = { total: 3, current: 3, open: 0, running: 0, failed: 0, lastError: null };
const client = () =>
  fakeClient({
    tables: householdTables(),
    rpc: (fn) => ({ data: fn === 'search_embeddings_status' ? status : [], error: null }),
  });

describe('search-embeddings (REQ-005)', () => {
  it('AC-012: everything current: the counts, no request to Foundry', async () => {
    const deps = fakeDeps({ client: client() });
    const response = await handler(post({ householdId: HOUSEHOLD_ID, action: 'run' }), deps);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ...status, embedded: 0 });
    expect(deps.fetchMock).not.toHaveBeenCalled();
  });

  it('"status" claims nothing, "retry" claims given-up entries too', async () => {
    const counting = client();
    await handler(
      post({ householdId: HOUSEHOLD_ID, action: 'status' }),
      fakeDeps({ client: counting }),
    );
    expect(counting.rpcCalls.map((call) => call.fn)).toEqual(['search_embeddings_status']);
    const retrying = client();
    await handler(
      post({ householdId: HOUSEHOLD_ID, action: 'retry' }),
      fakeDeps({ client: retrying }),
    );
    expect(retrying.rpcCalls[0]).toMatchObject({
      fn: 'claim_search_embeddings',
      args: { p_retry: true },
    });
  });

  it('refuses a foreign household, a signed-out caller and unknown input', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const ask = async (body: unknown, options?: Parameters<typeof post>[1]) => {
      const own = client();
      const response = await handler(post(body, options), fakeDeps({ client: own }));
      expect(own.rpcCalls).toEqual([]);
      return response.status;
    };
    const foreign = 'bbbbbbbb-0000-4000-8000-000000000002';
    expect(await ask({ householdId: foreign, action: 'run' })).toBe(403);
    expect(await ask({ householdId: HOUSEHOLD_ID, action: 'run' }, { jwt: null })).toBe(401);
    expect(await ask({ householdId: HOUSEHOLD_ID, action: 'drop' })).toBe(400);
    expect(await ask({ householdId: 'x', action: 'run' })).toBe(400);
    expect(await ask({ householdId: HOUSEHOLD_ID, action: 'run', limit: 9999 })).toBe(400);
    quiet.mockRestore();
  });
});
