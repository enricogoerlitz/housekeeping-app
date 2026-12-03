// Spec 0078 (REQ-003, REQ-005): embeds the household's changed entries, one pass per request, and
// says how far it is. The app asks at its start, when the agent opens and for the button; saving an
// entry never does. Everything runs as the caller, the database checks the household again.
import type { Deps } from '../_shared/deps.ts';
import { catchUpEmbeddings, SEARCH_MODEL } from '../_shared/embeddings.ts';
import { handleRequest } from '../_shared/http.ts';
import { requireMember } from '../_shared/membership.ts';
import {
  SearchIndexReplySchema,
  SearchIndexRequestSchema,
  SearchIndexStatusSchema,
} from '../_shared/search-index.gen.ts';

export function handler(request: Request, deps: Deps): Promise<Response> {
  return handleRequest(request, deps, {
    schema: SearchIndexRequestSchema,
    run: async ({ input, client }) => {
      await requireMember(client, input.householdId);
      const embedded =
        input.action === 'status'
          ? 0
          : await catchUpEmbeddings(deps, client, input.householdId, input.action === 'retry');
      const { data, error } = await client.rpc('search_embeddings_status', {
        p_household_id: input.householdId,
        p_model: SEARCH_MODEL,
      });
      if (error) throw new Error('search_embeddings_status_failed');
      return SearchIndexReplySchema.parse({ ...SearchIndexStatusSchema.parse(data), embedded });
    },
  });
}
