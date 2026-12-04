import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fakeClient, fakeDeps, type FakeClient, type Row } from '../_shared/test-fakes.ts';
import { HOUSEHOLD_ID, householdTables } from '../_shared/test-household.ts';
import { runSearchTool } from './search.ts';
import { loadToolBase } from './tools.ts';

// Spec 0078: the agent's search in the edge function, with fakes for the database and Foundry.

const id = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const recipe = (n: number, title: string): Row => ({
  id: id(n),
  household_id: HOUSEHOLD_ID,
  kind: 'recipe',
  title,
  tags: [],
  ingredients: [],
  steps: [{ id: 's', text: `So geht ${title}` }],
  variants: [],
});
const foreign = { ...recipe(9, 'Fremd'), household_id: 'bbbbbbbb-0000-4000-8000-000000000002' };
const tables = () => ({
  ...householdTables(),
  recipes: [recipe(1, 'Lasagne'), recipe(2, 'Gurkensalat'), foreign],
});
const vector = Array.from({ length: 1536 }, () => 0.1);
const embedded = async (_url: unknown, init?: RequestInit) =>
  Response.json({
    data: (JSON.parse(String(init?.body)) as { input: string[] }).input.map((_, index) => ({
      index,
      embedding: vector,
    })),
  });
/** One stale entry; the database ranks Lasagne first. */
const database = (claims = [{ id: id(1), hash: 'h', claimed_at: 't', text: 'Rezept: Lasagne' }]) =>
  fakeClient({
    tables: tables(),
    rpc: (fn) => ({
      data:
        fn === 'claim_search_embeddings'
          ? claims.splice(0)
          : fn === 'search_by_meaning'
            ? [
                { kind: 'recipe', id: id(1), similarity: 0.6 },
                { kind: 'recipe', id: id(2), similarity: 0.2 },
              ]
            : 1,
      error: null,
    }),
  });

async function call(
  name: string,
  args: unknown,
  client: FakeClient,
  fetchFn: (url: unknown, init?: RequestInit) => Promise<Response> = embedded,
) {
  const deps = fakeDeps({ client, fetch: fetchFn as typeof fetch });
  const base = await loadToolBase(client, HOUSEHOLD_ID, deps.now());
  const running = runSearchTool(
    deps,
    { name, args: JSON.stringify(args) },
    { client, householdId: HOUSEHOLD_ID, base, stepId: 't1' },
  );
  return { deps, running, json: async () => JSON.parse((await running).output) as unknown };
}

beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => undefined));
afterEach(() => void vi.restoreAllMocks());

describe('search_household', () => {
  it('AC-001, AC-005: catches up before it asks the database, then ranks', async () => {
    const client = database();
    const { json, deps } = await call('search_household', { query: 'Gemüselasagne' }, client);
    expect(await json()).toMatchObject({
      total: 1,
      semantic: true,
      items: [{ id: id(1), title: 'Lasagne' }],
    });
    expect(client.rpcCalls.map((entry) => entry.fn)).toEqual([
      'claim_search_embeddings',
      'store_search_embeddings',
      'search_by_meaning',
    ]);
    expect(client.rpcCalls.every((entry) => entry.args.p_household_id === HOUSEHOLD_ID)).toBe(true);
    // The question and the one stale entry.
    expect(deps.fetchMock).toHaveBeenCalledTimes(2);
  });

  it('AC-008: Foundry answers 500: hits by words, the entry counts a failed try', async () => {
    const client = database();
    const failing = async () => new Response('', { status: 500 });
    const { json } = await call('search_household', { query: 'Gurkensalat' }, client, failing);
    expect(await json()).toMatchObject({ semantic: false, items: [{ title: 'Gurkensalat' }] });
    // The catch-up ends in the background.
    await vi.waitFor(() => {
      const stored = client.rpcCalls.find((entry) => entry.fn === 'store_search_embeddings');
      expect(stored?.args.p_items).toMatchObject([{ id: id(1), error: 'foundry_500' }]);
    });
  });

  it('REQ-004: Foundry that does not answer holds the search for 5 s at most', async () => {
    vi.useFakeTimers();
    try {
      const client = database();
      const hanging = (_url: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        });
      const { running, json } = await call(
        'search_household',
        { query: 'Lasagne' },
        client,
        hanging,
      );
      let finished = false;
      void running.then(() => (finished = true));
      await vi.advanceTimersByTimeAsync(4900);
      expect(finished).toBe(false);
      await vi.advanceTimersByTimeAsync(200);
      expect(finished).toBe(true);
      expect(await json()).toMatchObject({ semantic: false, items: [{ title: 'Lasagne' }] });
      await vi.runAllTimersAsync();
    } finally {
      vi.useRealTimers();
    }
  });

  it('AC-016: the next page of the same question, of this household only', async () => {
    const client = database();
    const query = 'Lasagne oder Gurkensalat';
    const first = await call('search_household', { query, limit: 1 }, client);
    expect(await first.json()).toMatchObject({
      total: 2,
      offset: 0,
      next_offset: 1,
      items: [{ title: 'Lasagne' }],
    });
    const next = await call('search_household', { query, limit: 1, offset: 1 }, client);
    expect(await next.json()).toMatchObject({
      total: 2,
      offset: 1,
      next_offset: null,
      items: [{ title: 'Gurkensalat' }],
    });
    expect((await next.running).step).toMatchObject({ count: 1, countLabel: 'weitere von 2' });
    expect(client.rpcCalls.every((entry) => entry.args.p_household_id === HOUSEHOLD_ID)).toBe(true);
  });

  it('never shows another household, refuses invented arguments', async () => {
    const { json } = await call('search_household', { query: 'Fremd' }, database());
    expect(JSON.stringify(await json())).not.toContain('Fremd');
    const refused = await call('search_household', { query: 'x', household_id: 'y' }, database());
    expect(await refused.json()).toEqual({ error: 'invalid_arguments' });
    expect(refused.deps.fetchMock).not.toHaveBeenCalled();
  });
});

describe('get_details', () => {
  it('AC-004: the steps of the recipe; a foreign id is not found', async () => {
    const { json, deps } = await call('get_details', { ids: [id(1), id(9)] }, database());
    expect(await json()).toMatchObject({
      not_found: [id(9)],
      items: [{ title: 'Lasagne', steps: ['So geht Lasagne'] }],
    });
    expect(deps.fetchMock).not.toHaveBeenCalled();
  });
});
