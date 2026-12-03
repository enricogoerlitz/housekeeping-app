import { describe, expect, it, vi } from 'vitest';

import { catchUpEmbeddings, embedTexts, SEARCH_MODEL } from './embeddings.ts';
import { fakeClient, fakeDeps } from './test-fakes.ts';
import { HOUSEHOLD_ID } from './test-household.ts';

const vector = (seed: number) => Array.from({ length: 1536 }, (_, i) => (i === seed ? 1 : 0));
/** Azure's answer, in another order than asked. */
const embeddingReply = (inputs: string[]) =>
  Response.json({
    data: inputs.map((_, index) => ({ index, embedding: vector(index) })).reverse(),
  });
const inputsOf = (init?: RequestInit) =>
  (JSON.parse(String(init?.body)) as { input: string[] }).input;
const claim = (n: number) => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  hash: `h${n}`,
  claimed_at: '2026-12-03T10:00:00.123456+00:00',
  text: `Rezept: ${n}`,
});

/** The database of one household: claims once, keeps what is stored. */
function database(claims: ReturnType<typeof claim>[]) {
  const open = [...claims];
  const stored: { id: string; embedding?: string; error?: string }[] = [];
  const client = fakeClient({
    rpc: (fn, args) => {
      if (fn === 'claim_search_embeddings')
        return { data: open.splice(0, Number(args.p_limit)), error: null };
      if (fn === 'store_search_embeddings') {
        const items = args.p_items as typeof stored;
        stored.push(...items);
        return { data: items.filter((item) => item.embedding).length, error: null };
      }
      return { data: null, error: { message: 'unexpected' } };
    },
  });
  return { client, stored };
}

describe('embedTexts', () => {
  it('asks for 1536 dimensions of the household deployment and keeps the order', async () => {
    const deps = fakeDeps({ fetch: async (_url, init) => embeddingReply(inputsOf(init)) });
    const vectors = await embedTexts(deps, ['a', 'b'], 1000);
    expect(vectors.map((entry) => entry.slice(0, 6))).toEqual(['[1,0,0', '[0,1,0']);
    const [url, init] = deps.fetchMock.mock.calls[0]!;
    expect(url).toBe('https://foundry.example.test/openai/v1/embeddings');
    expect(JSON.parse(String(init?.body))).toEqual({
      model: 'text-embedding-3-large-hk',
      input: ['a', 'b'],
      dimensions: 1536,
      encoding_format: 'float',
    });
  });

  it('refuses an answer with another number or size of vectors', async () => {
    const short = fakeDeps({ fetch: async () => Response.json({ data: [] }) });
    await expect(embedTexts(short, ['a'], 1000)).rejects.toThrow('foundry_invalid');
    const small = fakeDeps({
      fetch: async () => Response.json({ data: [{ index: 0, embedding: [1, 2] }] }),
    });
    await expect(embedTexts(small, ['a'], 1000)).rejects.toThrow('foundry_invalid');
  });
});

describe('catchUpEmbeddings (REQ-003)', () => {
  it('AC-005: embeds exactly what was claimed and stores it with the claim', async () => {
    const { client, stored } = database([claim(1)]);
    const deps = fakeDeps({ client, fetch: async (_url, init) => embeddingReply(inputsOf(init)) });
    await expect(catchUpEmbeddings(deps, client, HOUSEHOLD_ID)).resolves.toBe(1);
    expect(deps.fetchMock).toHaveBeenCalledTimes(1);
    expect(inputsOf(deps.fetchMock.mock.calls[0]![1])).toEqual(['Rezept: 1']);
    expect(stored).toMatchObject([
      { id: claim(1).id, hash: 'h1', claimed_at: claim(1).claimed_at },
    ]);
    expect(client.rpcCalls[0]).toEqual({
      fn: 'claim_search_embeddings',
      args: { p_household_id: HOUSEHOLD_ID, p_model: SEARCH_MODEL, p_limit: 200, p_retry: false },
    });
  });

  it('AC-006, AC-012: with nothing stale Foundry is not asked', async () => {
    const { client } = database([]);
    const deps = fakeDeps({ client });
    await expect(catchUpEmbeddings(deps, client, HOUSEHOLD_ID)).resolves.toBe(0);
    expect(deps.fetchMock).not.toHaveBeenCalled();
  });

  it('AC-013: two calls at once embed every entry once', async () => {
    const { client, stored } = database(Array.from({ length: 12 }, (_, n) => claim(n)));
    const deps = fakeDeps({ client, fetch: async (_url, init) => embeddingReply(inputsOf(init)) });
    const done = await Promise.all([
      catchUpEmbeddings(deps, client, HOUSEHOLD_ID),
      catchUpEmbeddings(deps, client, HOUSEHOLD_ID),
    ]);
    expect(done[0] + done[1]).toBe(12);
    expect(new Set(stored.map((item) => item.id)).size).toBe(12);
    expect(deps.fetchMock).toHaveBeenCalledTimes(1);
  });

  it('AC-008: a failing Foundry gives the claims back with the error, never throws', async () => {
    const { client, stored } = database([claim(1), claim(2)]);
    const deps = fakeDeps({ client, fetch: async () => new Response('', { status: 500 }) });
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(catchUpEmbeddings(deps, client, HOUSEHOLD_ID)).resolves.toBe(0);
    expect(quiet).toHaveBeenCalledWith('search_embeddings_failed', { error: 'foundry_500' });
    quiet.mockRestore();
    expect(stored.map((item) => item.error)).toEqual(['foundry_500', 'foundry_500']);
  });

  it('one text Azure refuses does not take the others along', async () => {
    const { client, stored } = database(Array.from({ length: 5 }, (_, n) => claim(n)));
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const deps = fakeDeps({
      client,
      fetch: async (_url, init) =>
        inputsOf(init).includes('Rezept: 3')
          ? new Response('', { status: 400 })
          : embeddingReply(inputsOf(init)),
    });
    await expect(catchUpEmbeddings(deps, client, HOUSEHOLD_ID)).resolves.toBe(4);
    quiet.mockRestore();
    expect(stored.filter((item) => item.error)).toMatchObject([
      { id: claim(3).id, error: 'foundry_400' },
    ]);
  });
});
