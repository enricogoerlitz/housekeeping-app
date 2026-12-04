// Generated from packages/core/src/search-index.ts by `pnpm gen:edge` — do not edit.
import { z } from 'zod';

// Spec 0078 (REQ-003, REQ-005): the contract of the edge function `search-embeddings`, which embeds
// the household's changed entries. Copied into the edge functions by `pnpm gen:edge`.

export const SearchIndexRequestSchema = z.strictObject({
  householdId: z.uuid(),
  /** `status` only counts; `run` embeds one pass; `retry` (the person's button) also given-up entries. */
  action: z.enum(['status', 'run', 'retry']),
});
export type SearchIndexRequest = z.infer<typeof SearchIndexRequestSchema>;

const count = z.number().int().min(0);

/** The state in the database; `current + open + running + failed = total`. */
export const SearchIndexStatusSchema = z.object({
  total: count,
  current: count,
  /** Missing or stale, the next pass takes them. */
  open: count,
  /** Being embedded by some call at the moment. */
  running: count,
  /** Given up after three tries with the same text. */
  failed: count,
  lastError: z.string().nullable(),
});

export const SearchIndexReplySchema = SearchIndexStatusSchema.extend({
  /** Entries this call embedded. */
  embedded: count,
});
export type SearchIndexReply = z.infer<typeof SearchIndexReplySchema>;
