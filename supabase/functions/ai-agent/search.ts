// Spec 0078: the agent's semantic search. Reads and similarities run as the caller for the chat's
// household, like tools.ts; ranking and output are core agent-household-search.ts.
import { z } from 'zod';

import {
  AGENT_SEARCH_TOOLS,
  detailReads,
  detailSources,
  detailsOutput,
  failedSearchStep,
  parseSearchCall,
  searchKinds,
  searchOutput,
  searchReads,
  type AgentSearchTool,
  type SearchData,
} from '../_shared/agent-household-search.gen.ts';
import type { ToolData, ToolRead, ToolRow, ToolStep } from '../_shared/agent-tools.gen.ts';
import type { Deps, UserClient } from '../_shared/deps.ts';
import { catchUpEmbeddings, embedTexts, SEARCH_MODEL } from '../_shared/embeddings.ts';
import { readRows, type ToolBase } from './tools.ts';

/** REQ-004: Foundry holds the search for this long at most. */
const FOUNDRY_MS = 5000;

export const SEARCH_TOOLS: ReadonlySet<string> = new Set(AGENT_SEARCH_TOOLS);

interface Context {
  client: UserClient;
  householdId: string;
  base: ToolBase;
  stepId: string;
}

const NearSchema = z.array(z.object({ id: z.string(), similarity: z.number() }));

/** The similarity of every embedded entry to the question; undefined when that fails (REQ-004). */
async function similarities(
  deps: Deps,
  { client, householdId }: Context,
  query: string,
): Promise<Map<string, number> | undefined> {
  // What is stale goes first, so a renamed recipe is found (AC-005). It runs on when it takes
  // longer; the search then takes the vectors there are.
  const caughtUp = catchUpEmbeddings(deps, client, householdId).catch(() =>
    console.error('search_catch_up_failed'),
  );
  deps.background(caughtUp);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const waited = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, FOUNDRY_MS);
  });
  try {
    const [vectors] = await Promise.all([
      embedTexts(deps, [query], FOUNDRY_MS),
      Promise.race([caughtUp, waited]),
    ]);
    const { data, error } = await client.rpc('search_by_meaning', {
      p_household_id: householdId,
      p_model: SEARCH_MODEL,
      p_query: vectors[0],
    });
    if (error) throw new Error('search_by_meaning_failed');
    return new Map(NearSchema.parse(data).map((entry) => [entry.id, entry.similarity]));
  } catch (error) {
    console.error('search_by_words_only', {
      error: error instanceof z.ZodError ? 'invalid_similarities' : (error as Error).message,
    });
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

async function searchData(
  { client, householdId, base }: Context,
  reads: Partial<Record<keyof SearchData, ToolRead[]>>,
): Promise<SearchData> {
  const sources = await Promise.all(
    Object.entries(reads).map(async ([source, list]) => {
      const tables = await Promise.all(list.map((read) => readRows(client, householdId, read)));
      const data: ToolData = {
        rows: Object.fromEntries(list.map((read, index) => [read.table, tables[index]])),
        today: base.today,
        members: base.members,
        mealSlots: base.mealSlots,
      };
      return [source, data] as const;
    }),
  );
  return Object.fromEntries(sources);
}

/** The entries with these ids, and the dishes of their collections, of this household only. */
async function detailRows(
  { client, householdId }: Context,
  ids: string[],
): Promise<Record<string, ToolRow[]>> {
  const byIds = async (table: string, columns: string, key: string) => {
    const { data, error } = await client
      .from(table)
      .select(columns)
      .eq('household_id', householdId)
      .in(key, ids)
      .limit(1000);
    if (error) throw new Error('detail_read_failed');
    return (Array.isArray(data) ? data : []) as ToolRow[];
  };
  const rows = await Promise.all([
    ...detailReads().map(
      async (read) => [read.table, await byIds(read.table, read.columns, 'id')] as const,
    ),
    byIds('collection_recipes', 'id,collection_id,recipe_id', 'collection_id').then(
      (found) => ['collection_recipes', found] as const,
    ),
  ]);
  return Object.fromEntries(rows);
}

/** Runs `search_household` or `get_details`. Never throws, as runHouseholdTool. */
export async function runSearchTool(
  deps: Deps,
  call: { name: string; args: string },
  context: Context,
): Promise<{ output: string; step: ToolStep }> {
  const name = call.name as AgentSearchTool;
  const parsed = parseSearchCall(name, call.args);
  if (!parsed.ok)
    return {
      output: JSON.stringify({ error: parsed.error }),
      step: failedSearchStep(name, context.stepId, 'Anfrage ungültig'),
    };
  try {
    const { today } = context.base;
    if (parsed.name === 'get_details') {
      const rows = await detailRows(context, parsed.ids);
      const data = await searchData(context, searchReads(detailSources(rows), today));
      return detailsOutput(parsed.ids, data, rows, context.stepId);
    }
    const [near, data] = await Promise.all([
      similarities(deps, context, parsed.args.query),
      searchData(context, searchReads(searchKinds(parsed.args), today)),
    ]);
    return searchOutput(parsed.args, data, near, context.stepId);
  } catch {
    console.error('ai_agent_tool_failed', { tool: name });
    return {
      output: JSON.stringify({ error: 'tool_failed' }),
      step: failedSearchStep(name, context.stepId, 'konnte nicht lesen'),
    };
  }
}
