// Spec 0078 (ADR-0022): the vectors of the semantic search. The database decides what is stale and
// who embeds it (a claim, 20261203160622); here the texts go to Foundry and the vectors come back.
import { z } from 'zod';

import type { Deps, UserClient } from './deps.ts';
import { requireEnv } from './errors.ts';
import { UpstreamUnavailable, fetchTextWithRetry } from './retry.ts';

/** The deployment in msf-n8n-ai, the same in every environment (docs/architecture/betrieb.md). */
const DEPLOYMENT = 'text-embedding-3-large-hk';
const DIMENSIONS = 1536;
/** Stored with every vector: another model or size makes all of them stale. */
export const SEARCH_MODEL = `text-embedding-3-large:${DIMENSIONS}`;
/** Entries of one pass (REQ-003), in requests of this many. */
const PASS = 200;
const BATCH = 50;
/** Well below the two minutes a claim holds. */
const PASS_MS = 25_000;

const ReplySchema = z.object({
  data: z.array(
    z.object({ index: z.number().int(), embedding: z.array(z.number()).length(DIMENSIONS) }),
  ),
});
const ClaimsSchema = z
  .array(
    z.object({
      id: z.string(),
      hash: z.string(),
      claimed_at: z.string(),
      text: z.string(),
    }),
  )
  .max(PASS);
type Claim = z.infer<typeof ClaimsSchema>[number];

/** The vectors of `texts` as pgvector reads them, in their order; a failure's message is a code. */
export async function embedTexts(
  deps: Pick<Deps, 'fetch' | 'env'>,
  texts: string[],
  budgetMs: number,
): Promise<string[]> {
  const baseUrl = requireEnv(deps.env, 'FOUNDRY_OPENAI_BASE_URL').replace(/\/+$/, '');
  const apiKey = requireEnv(deps.env, 'FOUNDRY_API_KEY');
  const reply = await fetchTextWithRetry(
    deps.fetch,
    `${baseUrl}/embeddings`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'api-key': apiKey },
      body: JSON.stringify({
        model: DEPLOYMENT,
        input: texts,
        dimensions: DIMENSIONS,
        encoding_format: 'float',
      }),
    },
    { attempts: 2, budgetMs },
  ).catch((error: unknown) => {
    const status = error instanceof UpstreamUnavailable ? error.status : undefined;
    throw new Error(status === undefined ? 'timeout' : `foundry_${status}`);
  });
  if (reply.status !== 200) throw new Error(`foundry_${reply.status}`);
  let body: unknown;
  try {
    body = JSON.parse(reply.text);
  } catch {
    // Read as an invalid answer below.
  }
  const parsed = ReplySchema.safeParse(body);
  const vectors = new Map(
    (parsed.data?.data ?? []).map((entry) => [entry.index, `[${entry.embedding.join(',')}]`]),
  );
  return texts.map((_, index) => {
    const vector = vectors.get(index);
    if (vector === undefined) throw new Error('foundry_invalid');
    return vector;
  });
}

/** Embeds one request's claims and ends them; a text Azure refuses (400) is found by halving. */
async function embedClaims(
  deps: Pick<Deps, 'fetch' | 'env'>,
  client: UserClient,
  householdId: string,
  claims: Claim[],
  endsAt: number,
): Promise<number> {
  const done = ({ id, hash, claimed_at }: Claim) => ({ id, hash, claimed_at });
  let items: Record<string, string>[];
  try {
    const vectors = await embedTexts(
      deps,
      claims.map((claim) => claim.text),
      Math.max(1, endsAt - Date.now()),
    );
    items = claims.map((claim, index) => ({ ...done(claim), embedding: vectors[index]! }));
  } catch (error) {
    // Only codes of embedTexts; a missing setting names the variable, never its value.
    const code = error instanceof Error ? error.message : 'failed';
    if (code === 'foundry_400' && claims.length > 1) {
      const half = Math.ceil(claims.length / 2);
      const parts = [claims.slice(0, half), claims.slice(half)];
      const counts = await Promise.all(
        parts.map((part) => embedClaims(deps, client, householdId, part, endsAt)),
      );
      return counts.reduce((sum, count) => sum + count, 0);
    }
    console.error('search_embeddings_failed', { error: code });
    items = claims.map((claim) => ({ ...done(claim), error: code }));
  }
  const { data, error } = await client.rpc('store_search_embeddings', {
    p_household_id: householdId,
    p_model: SEARCH_MODEL,
    p_items: items,
  });
  // Not stored: the claims run out after two minutes and the next pass takes them (AC-014).
  if (error) console.error('search_embeddings_not_stored', { code: error.code });
  return typeof data === 'number' ? data : 0;
}

/**
 * Embeds up to 200 entries whose text changed or that have no vector, as the caller (REQ-003);
 * the number embedded. Foundry is not asked when nothing is stale. A failure counts with the
 * entries, it is never thrown (REQ-004).
 */
export async function catchUpEmbeddings(
  deps: Pick<Deps, 'fetch' | 'env'>,
  client: UserClient,
  householdId: string,
  retry = false,
): Promise<number> {
  const { data, error } = await client.rpc('claim_search_embeddings', {
    p_household_id: householdId,
    p_model: SEARCH_MODEL,
    p_limit: PASS,
    p_retry: retry,
  });
  const claims = error ? undefined : ClaimsSchema.safeParse(data).data;
  if (!claims) {
    console.error('search_embeddings_not_claimed', { code: error?.code });
    return 0;
  }
  const endsAt = Date.now() + PASS_MS;
  const batches: Claim[][] = [];
  for (let at = 0; at < claims.length; at += BATCH) batches.push(claims.slice(at, at + BATCH));
  const counts = await Promise.all(
    batches.map((batch) => embedClaims(deps, client, householdId, batch, endsAt)),
  );
  return counts.reduce((sum, count) => sum + count, 0);
}
