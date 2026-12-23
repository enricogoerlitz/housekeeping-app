// Spec 0066 "KI-Agent" (ADR-0018), since spec 0067 the one household agent (ADR-0020): `send`
// streams server-sent events of our own contract (core ai-agent.ts), `load` reads a conversation's
// messages, `delete` and `purge` remove conversations, answers and our reference rows. The chat
// belongs to a household: our row (RLS) and the conversation's metadata must both say so, because
// the Foundry key can read every conversation of the project. The household tools (tools.ts) read
// as the caller, for the chat's household only. Step B: the agent proposes (proposals.ts) and
// never writes; a card's website is Google's once household tools ran (no model-made links).
// Step C: one answer per chat at a time (a lease, AC-024), the environment in the conversation's metadata and the private log of chats deleted directly.
import {
  continuedItem,
  handoverItem,
  newestHandover,
  nextChatTitle,
} from '../_shared/agent-handover.gen.ts';
import { searchToolLabel, storedSearchStep } from '../_shared/agent-household-search.gen.ts';
import {
  createEchoedContextFilter,
  createRefusalFilter,
  dataOnlyOutput,
  isPersonMessage,
  pageHost,
} from '../_shared/agent-shield.gen.ts';
import { SURVEY_TOOL } from '../_shared/agent-survey.gen.ts';
import {
  agentCallKey,
  agentStepKey,
  storedToolStep,
  toolLabel,
  type ToolEntity,
} from '../_shared/agent-tools.gen.ts';
import {
  AGENT_LIMITS,
  AGENT_PAGE_MESSAGES,
  AGENT_PING_MS,
  AgentLoadReplySchema,
  AgentRequestSchema,
  chatPageStart,
  chatTitle,
  contextBlock,
  createCitationFilter,
  createSseParser,
  enrichmentFromHits,
  functionOutput,
  extrasForApp,
  longChat,
  mergeCards,
  messagesFromItems,
  parseSuggestionsArgs,
  sourcesOf,
  sseData,
  type AgentCard,
  type AgentLoadReply,
  type AgentRequest,
  type AgentSendRequest,
  type AgentStep,
  type AgentStreamEvent,
  type PlaceEnrichment,
} from '../_shared/ai-agent.gen.ts';
import type { RecipeDraftReply } from '../_shared/contract.gen.ts';
import type { Deps, UserClient } from '../_shared/deps.ts';
import { HttpError } from '../_shared/errors.ts';
import { handleRequest } from '../_shared/http.ts';
import { requireMember } from '../_shared/membership.ts';
import { configuredProviders } from '../_shared/web-search.ts';
import { cardNote, forgetNudge, missesCard } from './card-nudge.ts';
import { failedOutput } from './tool-error.ts';
import { agentConfig, foundryClient, type Foundry } from './foundry-agent.ts';
import {
  CARD_TOOLS,
  draftTitled,
  formRows,
  collectionBook,
  knownIds,
  lastDraft,
  ownMessage,
  personMessages,
  runCardTool,
  runChangeTool,
  runDraftTool,
  runEntitiesTool,
  runImagesTool,
  runPhotosTool,
  targetRows,
  type CardContext,
} from './proposals.ts';
import { changeHandover, dropOlderHandovers, writeHandover } from './handover.ts';
import { runSearchTool, SEARCH_TOOLS } from './search.ts';
import { runReadPageTool, searchedUrls } from './read-page.ts';
import { inputWithoutPage, SHIELD_RETRIES } from './shield.ts';
import { runSurveyTool } from './survey.ts';
import { loadToolBase, runHouseholdTool, type ToolBase } from './tools.ts';

/** The whole answer, all rounds included (decision 13). */
/** Pages of 100 items read for `load` (spec 0069, REQ-012). */
const LOAD_PAGES = 20;
const TURN_MS = 120_000;
/** Model runs of one answer: the first and up to four rounds of household tools (spec 0067). */
const MAX_TOOL_ROUNDS = 5;
/** Household calls run per model run and per answer; more are closed unrun (cost, spec 0067). */
const MAX_CALLS_PER_ROUND = 10;
const MAX_CALLS_PER_ANSWER = 20;
/** The body of a send with its photos and files (spec 0067, REQ-005). */
const MAX_SEND_BODY_BYTES = AGENT_LIMITS.attachmentChars + 256 * 1024;
const SERPER_ZOOM = 14;
/** The step row of a proposal tool while it runs (REQ-008). */
const STARTED_LABEL: Record<string, string> = {
  draft_recipe: 'Schreibt einen Rezeptentwurf',
  show_images: 'Sucht Bilder',
  look_at_photos: 'Sieht sich Fotos an',
  read_page: 'Liest eine Seite',
};
/** The tools that show as their card, not as a step row (REQ-008). */
const CARD_ONLY = new Set([
  'show_suggestions',
  'propose_actions',
  'propose_changes',
  'propose_drafts',
  'make_image',
  'show_entities',
  'change_recipe',
  'fill_week',
  SURVEY_TOOL,
]);
/** Reads whose entries show as cards (card-nudge.ts). */
const ENTRY_READS = new Set([
  'list_recipes',
  'list_restaurants',
  'list_activities',
  'search_household',
]);
/** Cards the model tries again when nothing was shown. */
const RETRIED = new Set(['show_entities']);
/**
 * Spec 0113, REQ-002: the model always hears how its card went (linked, new, problems) and may
 * say in a sentence what it assumed or left open; replaces "no further model run" of spec 0067,
 * AC-017.
 */
const FEEDBACK = new Set(['propose_actions', 'propose_changes', 'propose_drafts']);
/** Reads that are never answered from an earlier call of the answer (they cost or change). */
const UNCACHED = new Set(['draft_recipe', 'show_images', 'look_at_photos', 'read_page']);

interface ChatRow {
  id: string;
  household_id: string;
  conversation_id: string;
  response_ids: string[];
  title: string;
}

async function loadChat(client: UserClient, householdId: string, chatId: string): Promise<ChatRow> {
  const { data, error } = await client
    .from('ai_chats')
    .select('id, household_id, conversation_id, response_ids, title')
    .eq('id', chatId)
    .eq('household_id', householdId)
    .limit(1);
  if (error) throw new Error('chat_lookup_failed');
  const row = Array.isArray(data) ? (data[0] as ChatRow | undefined) : undefined;
  if (!row || row.household_id !== householdId) throw new HttpError('forbidden');
  return { ...row, response_ids: Array.isArray(row.response_ids) ? row.response_ids : [] };
}

/**
 * AC-034: the conversation must name the household and, since spec 0067 (decision 13), no other
 * environment (older conversations carry none); undefined when it is gone.
 */
async function verifyConversation(foundry: Foundry, chat: ChatRow): Promise<'ok' | 'gone'> {
  const metadata = await foundry.conversationMetadata(chat.conversation_id);
  if (metadata === undefined) return 'gone';
  if (!sameOwner(metadata, chat.household_id, foundry.env)) {
    console.error('ai_agent_foreign_conversation');
    throw new HttpError('forbidden');
  }
  return 'ok';
}

function sameOwner(metadata: Record<string, unknown>, householdId: string, env?: string): boolean {
  return (
    metadata.household_id === householdId &&
    (env === undefined || metadata.env === undefined || metadata.env === env)
  );
}

// ---------- One answer per chat (AC-024) ----------

/** Takes the chat's lease (150 s); false: another answer runs, the send waits (chat_busy). */
async function beginAnswer(client: UserClient, chatId: string, token: string): Promise<void> {
  if ((await rpc(client, 'begin_ai_chat_answer', { chat_id: chatId, token })) !== true)
    throw new HttpError('chat_busy');
}

/** Gives the lease back; a failure only shortens nothing (it runs out by itself). */
function endAnswer(client: UserClient, chatId: string, token: string): Promise<void> {
  return rpc(client, 'end_ai_chat_answer', { chat_id: chatId, token }).then(
    () => undefined,
    () => console.error('ai_agent_lease_kept'),
  );
}

// ---------- "Antwort anhalten" (spec 0069, REQ-019) ----------

// An answer goes on when the app has gone, so closing the request no longer stops it. "stop" may
// reach another isolate than the one answering; both see only the chat's lease. "stop" takes the
// lease over with the stop mark of the answer's id; the answer gives that mark back each second and
// finds the chat free: only then it was stopped. It watches from its start, because the function may
// notice late or never that the app has gone. The chat stays taken in between, so the next message
// never runs beside the stopped answer.

const STOP_WATCH_MS = 1000;
const STOP_POLL_MS = 250;
/** How long "stop" waits for the answer to end; a crashed one never gives the mark back. */
const STOP_WAIT_MS = 5000;

/** Another uuid, the same for everyone who knows the answer's id. */
const stopMark = (answerId: string) =>
  `${answerId.slice(0, -1)}${(parseInt(answerId.slice(-1), 16) ^ 1).toString(16)}`;

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const answering = async (client: UserClient, chatId: string) =>
  (await rpc(client, 'ai_chat_answering', { chat_id: chatId })) === true;

/** Runs until the answer is over. */
async function watchForStop(
  client: UserClient,
  chatId: string,
  token: string,
  answer: AbortController,
): Promise<void> {
  while (!answer.signal.aborted) {
    await endAnswer(client, chatId, stopMark(token));
    // A failing check is no stop: the answer goes on.
    if (!(await answering(client, chatId).catch(() => true))) answer.abort();
    else await pause(STOP_WATCH_MS);
  }
}

async function stopAnswer(client: UserClient, chatId: string, answerId: string): Promise<boolean> {
  if (!(await answering(client, chatId))) return false;
  await endAnswer(client, chatId, answerId);
  const mark = stopMark(answerId);
  // Still taken: another person's answer, which nobody stops this way.
  if ((await rpc(client, 'begin_ai_chat_answer', { chat_id: chatId, token: mark })) !== true)
    return false;
  for (let waited = 0; waited < STOP_WAIT_MS; waited += STOP_POLL_MS) {
    if (!(await answering(client, chatId))) return true;
    await pause(STOP_POLL_MS);
  }
  await endAnswer(client, chatId, mark);
  return true;
}

async function rpc(
  client: UserClient,
  fn: string,
  args: { [name: string]: unknown },
): Promise<unknown> {
  const { data, error } = await client.rpc(fn, args);
  if (error) {
    console.error('ai_agent_rpc_failed', { fn, code: error.code });
    throw new HttpError(error.message.includes('chat_not_found') ? 'forbidden' : 'internal');
  }
  return data;
}

// ---------- Deleting ----------

/** What a delete cleaned in Foundry: the answers of each conversation. */
type Cleaned = Map<string, ReadonlySet<string>>;

/**
 * AC-028–030: every answer of this conversation, the conversation, then our row. The chat's lease is
 * held meanwhile: while an answer runs this is chat_busy, and none begins before the row is gone, so
 * the answers read under it are all there are. Returned for `drainDeletions`.
 */
async function deleteChat(
  foundry: Foundry,
  client: UserClient,
  householdId: string,
  chatId: string,
): Promise<[string, ReadonlySet<string>]> {
  // The chat must be the household's before its lease is touched.
  await loadChat(client, householdId, chatId);
  const token = crypto.randomUUID();
  await beginAnswer(client, chatId, token);
  try {
    const chat = await loadChat(client, householdId, chatId);
    const state = await verifyConversation(foundry, chat);
    for (const responseId of chat.response_ids) {
      const conversation = await foundry.responseConversation(responseId);
      // Gone, or of another conversation (a forged id): left alone.
      if (conversation !== chat.conversation_id) continue;
      await foundry.deleteResponse(responseId);
    }
    if (state === 'ok') await foundry.deleteConversation(chat.conversation_id);
    // The lease goes with the row.
    await rpc(client, 'delete_ai_chat', { chat_id: chat.id });
    return [chat.conversation_id, new Set(chat.response_ids)];
  } catch (error) {
    await endAnswer(client, chatId, token);
    throw error;
  }
}

interface LogEntry {
  id: string;
  conversation_id: string;
  response_ids: string[];
}

/**
 * Decision 13: the private log of deleted chats. Entries of chats deleted another way (the RPC
 * called directly) are cleaned in Foundry — answers of that conversation only, the conversation
 * only when it names this household — then forgotten; of those `cleaned` just now only answers that
 * delete did not know. An entry Foundry fails on stays for the next time, and only it.
 */
async function drainDeletions(
  foundry: () => Foundry,
  client: UserClient,
  householdId: string,
  cleaned: Cleaned,
): Promise<void> {
  const data = await rpc(client, 'pending_ai_chat_deletions', { household_id: householdId });
  const entries = (Array.isArray(data) ? data : []).filter(
    (raw): raw is LogEntry =>
      typeof raw === 'object' &&
      raw !== null &&
      typeof (raw as LogEntry).id === 'string' &&
      typeof (raw as LogEntry).conversation_id === 'string' &&
      /^conv_[A-Za-z0-9_-]{1,200}$/.test((raw as LogEntry).conversation_id) &&
      Array.isArray((raw as LogEntry).response_ids),
  );
  if (entries.length === 0) return;
  // Spec 0214, REQ-008 (C14-02): each entry on its own. One Foundry cannot clean now stays for the
  // next time; the others are forgotten all the same, and the household waits only for that one.
  const done: string[] = [];
  let kept = 0;
  for (const entry of entries) {
    try {
      await cleanLogEntry(foundry(), householdId, entry, cleaned);
      done.push(entry.id);
    } catch {
      // Neither ids nor contents: the household only waits, and the log says how often.
      console.error('ai_agent_log_entry_kept');
      kept += 1;
    }
  }
  if (done.length > 0)
    await rpc(client, 'forget_ai_chat_deletions', { household_id: householdId, ids: done });
  if (kept > 0) throw new HttpError('ai_unavailable');
}

/** One entry of the log: its answers, then the conversation when it names this household. */
async function cleanLogEntry(
  api: Foundry,
  householdId: string,
  entry: LogEntry,
  cleaned: Cleaned,
): Promise<void> {
  const known = cleaned.get(entry.conversation_id);
  const responseIds = entry.response_ids.filter((id) => !known?.has(id));
  if (known && responseIds.length === 0) return;
  const metadata = await api.conversationMetadata(entry.conversation_id);
  if (metadata !== undefined && !sameOwner(metadata, householdId, api.env)) {
    console.error('ai_agent_foreign_log_entry');
    return;
  }
  for (const responseId of responseIds) {
    if (typeof responseId !== 'string' || !/^resp_[A-Za-z0-9_-]{1,200}$/.test(responseId)) continue;
    if ((await api.responseConversation(responseId)) !== entry.conversation_id) continue;
    await api.deleteResponse(responseId);
  }
  if (metadata !== undefined) await api.deleteConversation(entry.conversation_id);
}

async function purge(
  foundry: () => Foundry,
  client: UserClient,
  householdId: string,
): Promise<number> {
  const { data, error } = await client
    .from('ai_chats')
    .select('id')
    .eq('household_id', householdId)
    .limit(1000);
  if (error) throw new Error('chat_lookup_failed');
  const chats = (Array.isArray(data) ? data : []) as Pick<ChatRow, 'id'>[];
  const cleaned: Cleaned = new Map();
  for (const chat of chats)
    cleaned.set(...(await deleteChat(foundry(), client, householdId, chat.id)));
  await drainDeletions(foundry, client, householdId, cleaned);
  return chats.length;
}

// ---------- Sending ----------

/** AC-038: a function call without output (an interrupted answer) blocks the next message. */
async function closeOpenCalls(foundry: Foundry, conversation: string): Promise<void> {
  const items = await foundry.items(conversation, 'desc', 1);
  const answered = new Set<string>();
  const open: { name: string; callId: string }[] = [];
  for (const raw of items) {
    const item = raw as { type?: unknown; call_id?: unknown; name?: unknown };
    if (typeof item.call_id !== 'string') continue;
    if (item.type === 'function_call_output') answered.add(item.call_id);
    else if (item.type === 'function_call' && !answered.has(item.call_id))
      open.push({ name: String(item.name), callId: item.call_id });
  }
  if (open.length === 0) return;
  await foundry.appendItems(
    conversation,
    open.map((call) => ({
      type: 'function_call_output',
      call_id: call.callId,
      output: call.name === 'show_suggestions' ? functionOutput([]) : '{"error":"interrupted"}',
    })),
  );
}

/**
 * Preview feedback 28.11. (like ChatGPT): the person's `editFrom`-th message and everything after
 * it leave the conversation, newest first, before the edited one is sent; counted from her message
 * `base` when the app names one (spec 0069, REQ-028). The message right after the stored ones is
 * one whose answer was stopped before Foundry kept it (spec 0069, AC-018): nothing to delete. One
 * further on, or a base that is gone, is a bad request: nothing is deleted. `keep` (spec 0075,
 * REQ-013): the message itself stays with its files, which Foundry never gives back; it must be there.
 */
async function truncateFrom(
  foundry: Foundry,
  conversation: string,
  editFrom: number,
  base?: string,
  keep = false,
) {
  const all = (await foundry.items(conversation, 'asc', LOAD_PAGES)) as {
    id?: unknown;
    type?: unknown;
    role?: unknown;
  }[];
  const asked = all.flatMap((item, index) => (isPersonMessage(item) ? [index] : []));
  const first = base === undefined ? 0 : asked.findIndex((index) => all[index]?.id === base);
  if (first < 0) throw new HttpError('invalid_request');
  if (!keep && first + editFrom === asked.length) return;
  const from = asked[first + editFrom];
  if (from === undefined) throw new HttpError('invalid_request');
  for (const item of all.slice(keep ? from + 1 : from).reverse())
    if (typeof item.id === 'string') await foundry.deleteItem(conversation, item.id);
}

// ---------- Loading ----------

type Shows = Pick<
  Extract<AgentRequest, { action: 'load' }>,
  | 'blocks'
  | 'surveys'
  | 'full'
  | 'edits'
  | 'drafts'
  | 'forms'
  | 'collections'
  | 'variants'
  | 'handover'
>;

/** What the app that asks can show. */
const messageOptions = (shows: Shows) => ({
  toolStep: (...call: Parameters<typeof storedToolStep>) =>
    storedSearchStep(...call) ?? storedToolStep(...call),
  stepKey: agentStepKey,
  ...(shows.full ? { full: true } : {}),
  ...(shows.edits ? { edits: true } : {}),
  ...(shows.drafts ? { drafts: true } : {}),
  ...(shows.forms ? { forms: true } : {}),
  ...(shows.collections ? { collections: true } : {}),
  ...(shows.variants ? { variants: true } : {}),
  ...(shows.blocks ? { blocks: true } : {}),
  ...(shows.surveys ? { surveys: true } : {}),
  ...(shows.handover ? { handover: true } : {}),
});

/**
 * Spec 0069, REQ-028: the newest messages, or those before the cursor, read backwards only as far
 * as the page needs. Whole exchanges, so a page begins at a question.
 */
async function loadPage(
  foundry: Foundry,
  conversation: string,
  before: string | undefined,
  shows: Shows,
): Promise<AgentLoadReply> {
  if (before !== undefined && !(await foundry.hasItem(conversation, before)))
    throw new HttpError('invalid_request');
  let items: unknown[] = [];
  let start: number | undefined;
  let next = before;
  for (let page = 0; page < LOAD_PAGES; page += 1) {
    const read = await foundry.itemsPage(conversation, 'desc', next);
    items = [...read.items.reverse(), ...items];
    next = read.next;
    start = chatPageStart(items, AGENT_PAGE_MESSAGES);
    if (start !== undefined || next === undefined) break;
  }
  const shown = start === undefined ? items : items.slice(start);
  const cursor = record(shown[0]).id;
  const more = next !== undefined || (start ?? 0) > 0;
  const read = before === undefined ? messagesFromItems(items, { ids: true }) : [];
  const photos = read.reduce((sum, message) => sum + (message.attachments ?? 0), 0);
  const chars = read.reduce((sum, message) => sum + message.text.length, 0);
  const long = before === undefined && (next !== undefined || longChat(read.length, chars, photos));
  const handover = shows.handover ? newestHandover(shown) : undefined;
  return {
    messages: messagesFromItems(shown, { ...messageOptions(shows), ids: true }),
    ...(more && typeof cursor === 'string' ? { before: cursor } : {}),
    ...(long ? { long: true } : {}),
    ...(handover ? { handover } : {}),
  };
}

async function enrich(
  deps: Deps,
  cards: readonly AgentCard[],
  around: AgentSendRequest['place']['location'],
): Promise<PlaceEnrichment[]> {
  const serper = configuredProviders(deps).find((provider) => provider.name === 'serper');
  if (!serper || cards.length === 0) return [];
  const results = await Promise.allSettled(
    cards.map(async (card) => {
      const query = [card.name, card.address ?? card.district].filter(Boolean).join(' ');
      const hits = await serper.places(
        query,
        around ? { lat: around.lat, lng: around.lng, zoom: SERPER_ZOOM } : undefined,
      );
      return enrichmentFromHits(card, hits);
    }),
  );
  const found = results.flatMap((result) =>
    result.status === 'fulfilled' && result.value ? [result.value] : [],
  );
  if (found.length < results.length)
    console.error('ai_agent_enrichment_partial', { found: found.length });
  return found;
}

interface FunctionCall {
  name: string;
  callId: string;
  args: string;
}

interface Round {
  responseId?: string;
  calls: FunctionCall[];
  failed: boolean;
  /** Review D: Azure's content filter refused the message (prompt shield). */
  blocked?: boolean;
  /** Spec 0069, REQ-017: content from the web reached the run, and the pages it opened. */
  web: boolean;
  pages: string[];
  /** REQ-016: what its web search returned. */
  searched: string[];
  /** Spec 0075, AC-043: Azure had too many requests. */
  overloaded?: boolean;
}

/** How Azure names too many requests within a stream. */
const OVERLOADED = new Set(['429', 'too_many_requests', 'rate_limit_exceeded']);

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};

/** One streamed model run: our events out, the function calls and the response id back. */
async function streamRound(input: {
  foundry: Foundry;
  conversation: string;
  items: unknown[];
  signal: AbortSignal;
  emit: (event: AgentStreamEvent) => void;
  web: AgentStep;
  sources: Map<string, ReturnType<typeof sourcesOf>[number]>;
  onResponse: (id: string) => Promise<void>;
  /**
   * The step row of a tool call once its arguments are there (REQ-008): a call the answer already
   * made gets no row of its own (preview 28.11.).
   */
  onToolStarted: (callId: string, name: string, args: string) => void;
}): Promise<Round> {
  const round: Round = { calls: [], failed: false, web: false, pages: [], searched: [] };
  const response = await input.foundry.respond(input.conversation, input.items, input.signal);
  const parser = createSseParser();
  const filter = createCitationFilter();
  const refusal = createRefusalFilter();
  const decoder = new TextDecoder();
  const reader = response.body!.getReader();
  const write = (delta: string) => {
    if (delta) input.emit({ type: 'text', delta });
  };
  // Spec 0162, REQ-011: a context block the model copied to the start of a message never shows.
  const echo = createEchoedContextFilter();
  const text = (delta: string) => write(refusal.push(echo.push(delta)));
  const endMessage = () => {
    text(filter.flush());
    write(refusal.push(echo.flush()));
  };
  const handle = async (raw: unknown) => {
    const event = record(raw);
    const item = record(event.item);
    switch (event.type) {
      case 'response.created': {
        const id = record(event.response).id;
        if (typeof id === 'string' && /^resp_[A-Za-z0-9_-]{1,200}$/.test(id)) {
          round.responseId = id;
          await input.onResponse(id);
        }
        break;
      }
      case 'response.output_item.added':
        if (item.type === 'web_search_call') {
          input.web.status = 'running';
          input.emit({ type: 'step', step: { ...input.web } });
        } else if (item.type === 'function_call' && item.name === 'show_suggestions') {
          input.emit({ type: 'cards_pending' });
        }
        break;
      case 'response.output_item.done':
        if (item.type === 'web_search_call') {
          const action = record(item.action);
          round.web = true;
          round.searched.push(...searchedUrls(item));
          if (typeof action.url === 'string') round.pages.push(action.url);
          const queries = [...(typeof action.query === 'string' ? [action.query] : [])].map(
            (query) => query.slice(0, 200),
          );
          input.web.details = [...input.web.details, ...queries].slice(0, 20);
          const found = Array.isArray(action.sources) ? action.sources.length : 0;
          input.web.count = (input.web.count ?? 0) + found;
          input.emit({ type: 'step', step: { ...input.web } });
        } else if (item.type === 'message') {
          endMessage();
          round.searched.push(...searchedUrls(item));
        } else if (item.type === 'function_call') {
          if (typeof item.call_id === 'string' && typeof item.name === 'string') {
            const args = typeof item.arguments === 'string' ? item.arguments : '';
            round.calls.push({ name: item.name, callId: item.call_id, args });
            // propose_actions and the other card tools show as their card, not as a step row.
            if (!CARD_ONLY.has(item.name)) input.onToolStarted(item.call_id, item.name, args);
          }
        }
        break;
      case 'response.output_text.delta':
        if (typeof event.delta === 'string') text(filter.push(event.delta));
        break;
      case 'response.output_text.annotation.added':
        for (const source of sourcesOf([event.annotation]))
          if (!input.sources.has(source.host) && input.sources.size < 12)
            input.sources.set(source.host, source);
        break;
      case 'response.incomplete':
        if (record(record(event.response).incomplete_details).reason === 'content_filter') {
          round.blocked = true;
          console.error('foundry_agent_blocked');
          break;
        }
        round.failed = true;
        console.error('foundry_agent_failed', { step: 'stream', event: event.type });
        break;
      case 'response.failed':
      case 'error':
        round.failed = true;
        // `error` carries its code itself or in `error`, `response.failed` in the response.
        round.overloaded = [event, record(event.error), record(record(event.response).error)].some(
          ({ code }) => OVERLOADED.has(String(code)),
        );
        console.error('foundry_agent_failed', { step: 'stream', event: event.type });
        break;
    }
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    for (const event of parser.push(decoder.decode(value, { stream: true }))) await handle(event);
  }
  endMessage();
  write(refusal.flush(round.blocked === true));
  return round;
}

/** A new conversation and its row, or neither. */
async function createChat(
  foundry: Foundry,
  client: UserClient,
  input: { householdId: string; title: string; placeLabel: string; first?: unknown },
): Promise<{ id: string; conversation: string }> {
  const conversation = await foundry.createConversation({
    household_id: input.householdId,
    app: 'housekeeping',
    ...(foundry.env ? { env: foundry.env } : {}),
  });
  try {
    if (input.first) await foundry.appendItems(conversation, [input.first]);
    const id = await rpc(client, 'create_ai_chat', {
      household_id: input.householdId,
      conversation_id: conversation,
      title: input.title,
      place_label: input.placeLabel,
    });
    if (typeof id !== 'string') throw new HttpError('internal');
    return { id, conversation };
  } catch (error) {
    // Without its row nobody could ever delete the conversation: it goes again (best effort).
    await foundry.deleteConversation(conversation).catch(() => undefined);
    throw error;
  }
}

/** Work on a chat of the household that no answer may run beside (spec 0075, REQ-018). */
async function withChat<T>(
  foundry: Foundry,
  client: UserClient,
  input: { householdId: string; chatId: string },
  work: (chat: ChatRow) => Promise<T>,
): Promise<T> {
  const chat = await loadChat(client, input.householdId, input.chatId);
  const token = crypto.randomUUID();
  await beginAnswer(client, chat.id, token);
  try {
    if ((await verifyConversation(foundry, chat)) === 'gone') throw new HttpError('forbidden');
    return await work(chat);
  } finally {
    await endAnswer(client, chat.id, token);
  }
}

interface PreparedTurn {
  chat: ChatRow;
  /** Set for a new chat: its first event. */
  created?: { title: string };
  /** The lease of this answer (AC-024), given back when it ends. */
  token: string;
  /** Spec 0214, REQ-006: who writes, named in the context. */
  userId?: string;
}

/**
 * Everything that may still answer with a status (403, 409) before the stream starts: the
 * chat of the household, its length, a new conversation and its row.
 */
async function prepareTurn(
  foundry: Foundry,
  client: UserClient,
  input: AgentSendRequest,
): Promise<PreparedTurn> {
  const token = input.answerId ?? crypto.randomUUID();
  if (input.chatId) {
    const chat = await loadChat(client, input.householdId, input.chatId);
    if (chat.response_ids.length >= AGENT_LIMITS.turns) throw new HttpError('chat_too_long');
    // AC-024: before the conversation is touched (closeOpenCalls would close the calls of the
    // answer running for the other person).
    await beginAnswer(client, chat.id, token);
    try {
      if ((await verifyConversation(foundry, chat)) === 'gone') throw new HttpError('forbidden');
      if (input.editFrom !== undefined)
        await truncateFrom(
          foundry,
          chat.conversation_id,
          input.editFrom,
          input.editBase,
          input.regenerate,
        );
      await closeOpenCalls(foundry, chat.conversation_id);
      // Spec 0075, REQ-018: only a chat without an answer may hold a handover being edited.
      if (chat.response_ids.length === 0) await dropOlderHandovers(foundry, chat.conversation_id);
    } catch (error) {
      await endAnswer(client, chat.id, token);
      throw error;
    }
    return { chat, token };
  }
  const title = chatTitle(input.message);
  const { id, conversation } = await createChat(foundry, client, {
    householdId: input.householdId,
    title,
    placeLabel: input.place.label,
  });
  // Another member may open the new chat from "Verlauf" while its first answer runs.
  await beginAnswer(client, id, token);
  return {
    chat: {
      id,
      household_id: input.householdId,
      conversation_id: conversation,
      response_ids: [],
      title,
    },
    created: { title },
    token,
  };
}

async function streamTurn(
  deps: Deps,
  foundry: Foundry,
  client: UserClient,
  input: AgentSendRequest,
  prepared: PreparedTurn,
  signal: AbortSignal,
  send: (event: AgentStreamEvent) => void,
): Promise<AgentStreamEvent> {
  const { chat } = prepared;
  // What the answer shows so far; while nudged (card-nudge.ts) the model's text is not for her.
  const shown = {
    text: '',
    cards: false,
    places: false,
    entries: false,
    proposal: false,
    nudged: false,
    /** A tool failed and the model said so (answer quality 03.12.): its offer is no lost card. */
    failed: false,
  };
  // The text of a further run begins a new paragraph, as it does when the chat is loaded.
  let newRun = false;
  const emit = (event: AgentStreamEvent) => {
    if (event.type === 'text') {
      if (shown.nudged) return;
      if (newRun && shown.text) event = { ...event, delta: `\n\n${event.delta}` };
      newRun = false;
      shown.text += event.delta;
    }
    if (event.type === 'extra') {
      shown.cards = true;
      shown.proposal ||= event.extra.kind !== 'entities' && event.extra.kind !== 'images';
    }
    if (event.type === 'cards') shown.places = true;
    send(event);
  };
  if (prepared.created) emit({ type: 'chat', chatId: chat.id, title: prepared.created.title });
  const web: AgentStep = {
    id: 'web',
    kind: 'web_search',
    label: 'Sucht im Web',
    details: [],
    countLabel: 'Quellen',
    status: 'running',
  };
  const sources = new Map<string, ReturnType<typeof sourcesOf>[number]>();
  // The household's zone, members and slots, once per answer (AC-025).
  const base: ToolBase = await loadToolBase(client, chat.household_id, deps.now());
  // Security check G3: options of the agent's survey she ticked are not her words.
  const own = await ownMessage(input.message, () => foundry.items(chat.conversation_id, 'desc', 1));
  const personal = own === input.message ? input : { ...input, message: own };
  // The kept message is asked again without new input (measured: Foundry answers it, files too).
  let items: unknown[] = input.regenerate
    ? []
    : [
        {
          type: 'message',
          role: 'user',
          content: [
            {
              type: 'input_text',
              text: contextBlock({
                place: input.place,
                now: deps.now(),
                timeZone: input.timeZone,
                badges: input.badges,
                searches: input.searches,
                householdTimeZone: base.timeZone,
                householdName: base.name,
                writerName: base.members.find((member) => member.id === prepared.userId)?.name,
                mealSlots: [...base.mealSlots]
                  .sort((a, b) => a.sort - b.sort)
                  .map((slot) => slot.name),
              }),
            },
            ...(input.message ? [{ type: 'input_text', text: input.message }] : []),
            // Spec 0067, REQ-005: photos as JPEG, PDF as a file (decision 9).
            ...input.attachments.map((attachment) =>
              attachment.kind === 'image'
                ? { type: 'input_image', image_url: attachment.dataUrl, detail: 'auto' }
                : { type: 'input_file', filename: attachment.name, file_data: attachment.dataUrl },
            ),
          ],
        },
      ];
  let cardsTitle: string | undefined;
  let lastResponse: string | undefined;
  // One step row per tool call (REQ-008), numbered in the order the model starts them.
  const stepOf = new Map<string, string>();
  let steps = 0;
  const stepFor = (callId: string) => {
    let id = stepOf.get(callId);
    if (!id) {
      steps += 1;
      id = `t${steps}`;
      stepOf.set(callId, id);
    }
    return id;
  };
  // Spec 0069, AC-012: another page of the same query goes on in the same row.
  const rowOf = new Map<string, string>();
  let callsRun = 0;
  // Preview 28.11.: a household read of this answer, by tool and arguments, is made once.
  const reads = new Map<string, { stepId: string; output: Promise<string> }>();
  const readKey = (name: string, args: string) =>
    UNCACHED.has(name) ? undefined : agentCallKey(name, args);
  const cardContext: CardContext = {
    message: own,
    emit: (extra) => {
      // Spec 0127, REQ-006: an app without `forms` gets the forms as lines of a second card.
      const shown = extrasForApp(extra, input);
      for (const one of shown) emit({ type: 'extra', extra: one });
      return shown.length > 0;
    },
    made: { image: false, images: false, draftImage: false },
    slots: base.mealSlots,
    members: base.members,
    edits: input.edits === true,
    targets: (kinds) => targetRows(client, chat.household_id, kinds),
    forms: (kinds) => formRows(client, chat.household_id, kinds),
    collections: () => collectionBook(client, chat.household_id),
    knownIds: (entity, ids) => knownIds(client, chat.household_id, entity, ids),
    accepted: new Set(),
  };
  // Spec 0069, AC-012: what a list tool found last, whole, for `show_entities` with `all_from`.
  const lastMatches = new Map<string, readonly ToolEntity[]>();
  /** Newest first. */
  const draftsOfAnswer: RecipeDraftReply[] = [];
  const previousDraft = async (title?: string) => {
    const made = draftTitled(draftsOfAnswer, title) ?? (title ? undefined : draftsOfAnswer[0]);
    return made ?? lastDraft(await foundry.items(chat.conversation_id, 'desc', 1), title);
  };
  let shieldRetries = 0;
  // Spec 0069, REQ-016: what read_page may read, and the pages whose text went into the last run.
  const searched = new Set<string>();
  let pagesAsked = 0;
  const readPages = new Map<string, string>();
  for (let roundNo = 0; roundNo < MAX_TOOL_ROUNDS; roundNo += 1) {
    newRun = true;
    const round = await streamRound({
      foundry,
      conversation: chat.conversation_id,
      items,
      signal,
      emit,
      web,
      sources,
      onToolStarted: (callId, name, args) => {
        const key = readKey(name, args);
        const earlier = key === undefined ? undefined : reads.get(key);
        if (earlier) {
          stepOf.set(callId, earlier.stepId);
          return;
        }
        const query = UNCACHED.has(name) ? undefined : agentStepKey(name, args);
        const row = query === undefined ? undefined : rowOf.get(query);
        if (row) stepOf.set(callId, row);
        else if (query !== undefined) rowOf.set(query, stepFor(callId));
        emit({
          type: 'step',
          step: {
            id: stepFor(callId),
            kind: 'tool',
            label: STARTED_LABEL[name] ?? searchToolLabel(name) ?? toolLabel(name),
            details: [],
            status: 'running',
          },
        });
      },
      onResponse: async (id) => {
        lastResponse = id;
        // An answer the row does not name could never be deleted (chat deleted meanwhile).
        await rpc(client, 'record_ai_chat_turn', {
          chat_id: chat.id,
          response_id: id,
          title: null,
        }).catch(async (error: unknown) => {
          await foundry.deleteResponse(id).catch(() => undefined);
          throw error;
        });
      },
    });
    if (round.failed) throw new HttpError(round.overloaded ? 'ai_overloaded' : 'ai_unavailable');
    for (const url of round.searched) searched.add(url);
    if (round.blocked && (round.web || readPages.size > 0) && shieldRetries < SHIELD_RETRIES) {
      // Spec 0069, AC-020: without the page, not counted as a round of tools.
      shieldRetries += 1;
      roundNo -= 1;
      const { responseId } = round;
      const pages = [...round.pages, ...readPages.values()];
      items = await inputWithoutPage(
        foundry,
        chat.conversation_id,
        { input: items, responseId, pages, read: readPages },
        shieldRetries,
      );
      readPages.clear();
      const hosts = [...new Set(pages.map(pageHost).filter(Boolean))];
      if (hosts.length > 0) web.detail = `${hosts.slice(0, 2).join(', ')} nicht lesbar`;
      continue;
    }
    if (round.blocked) {
      // The person reads one German hint instead of Azure's canned refusal (AGENT_BLOCKED_TEXT).
      return { type: 'error', error: 'blocked' };
    }

    // UI tools close at once without a model run; household tools answer and the model runs on.
    const outputs: unknown[] = [];
    const dataCalls: FunctionCall[] = [];
    const entityCalls: FunctionCall[] = [];
    const again: unknown[] = [];
    // Spec 0069, REQ-006: a card that came to nothing goes back to the model, or the person would
    // read "Hier zum Übernehmen" without a card.
    // Answer quality 03.12. (G04): so does a card tool that failed; she reads why in a sentence.
    const answered = (call: FunctionCall, output: string, ok = !failedOutput(output)) => {
      if (!ok) shown.failed = true;
      return (
        FEEDBACK.has(call.name) ||
        (RETRIED.has(call.name) && !output.includes('"shown":true')) ||
        !ok
          ? again
          : outputs
      ).push({
        type: 'function_call_output',
        call_id: call.callId,
        output,
      });
    };
    for (const call of round.calls) {
      if (call.name === 'show_suggestions') {
        const parsed = parseSuggestionsArgs(call.args);
        const enrichments = parsed ? await enrich(deps, parsed.cards, input.place.location) : [];
        if (parsed && parsed.cards.length > 0) {
          cardsTitle ??= parsed.title;
          emit({
            type: 'cards',
            ...(parsed.title ? { title: parsed.title } : {}),
            cards: mergeCards(parsed.cards, enrichments),
            followUps: parsed.followUps,
          });
        }
        // Answer quality 03.12. (W03, AC-031): the model writes on after the cards – the next group
        // of another kind, or the question she wanted at the end – and that text stands after them.
        again.push({
          type: 'function_call_output',
          call_id: call.callId,
          output: functionOutput(enrichments),
        });
      } else if (call.name === 'show_images') {
        const found = await runImagesTool(deps, call, cardContext, stepFor(call.callId));
        emit({ type: 'step', step: found.step });
        answered(call, found.output, found.shown);
      } else if (call.name === 'change_recipe') {
        answered(call, await runChangeTool(client, chat.household_id, call, cardContext.emit));
      } else if (call.name === 'show_entities') {
        // After the lists of the same round: `all_from` may name one of them.
        entityCalls.push(call);
      } else if (call.name === SURVEY_TOOL) {
        answered(call, runSurveyTool(call, emit, input.surveys === true));
      } else if (CARD_TOOLS.has(call.name)) {
        answered(call, await runCardTool(call, cardContext));
      } else {
        dataCalls.push(call);
      }
    }
    // The household id is the chat's, checked by requireMember; never an argument (AC-014).
    const allowed = Math.max(0, Math.min(MAX_CALLS_PER_ROUND, MAX_CALLS_PER_ANSWER - callsRun));
    // A call the answer made before (this round or an earlier one) is answered from it.
    const seen = new Set(reads.keys());
    let fresh = 0;
    const plan = dataCalls.map((call) => {
      const key = readKey(call.name, call.args);
      if (key !== undefined && seen.has(key)) return { key, repeat: true, index: -1 };
      if (key !== undefined) seen.add(key);
      fresh += 1;
      return { key, repeat: false, index: fresh - 1 };
    });
    callsRun += Math.min(allowed, fresh);
    shown.entries ||= dataCalls.some(({ name }) => ENTRY_READS.has(name));
    readPages.clear();
    const found: ({ name: string; matches: readonly ToolEntity[] } | undefined)[] = [];
    const dataOutputs = await Promise.all(
      dataCalls.map(async (call, at) => {
        const { key, repeat, index } = plan[at]!;
        if (repeat && key !== undefined) {
          const earlier = reads.get(key);
          if (earlier)
            return {
              type: 'function_call_output',
              call_id: call.callId,
              output: await earlier.output,
            };
        }
        if (index >= allowed) {
          emit({
            type: 'step',
            step: {
              id: stepFor(call.callId),
              kind: 'tool',
              label: searchToolLabel(call.name) ?? toolLabel(call.name),
              detail: 'übersprungen (zu viele Abfragen)',
              details: [],
              status: 'done',
            },
          });
          return {
            type: 'function_call_output',
            call_id: call.callId,
            output: '{"error":"too_many_calls"}',
          };
        }
        if (call.name === 'read_page') {
          const before = pagesAsked;
          pagesAsked += 1;
          const read = await runReadPageTool(
            deps,
            personal,
            call,
            { before, searched, items: () => foundry.items(chat.conversation_id, 'desc', 1) },
            stepFor(call.callId),
          );
          if (read.url) readPages.set(call.callId, read.url);
          emit({ type: 'step', step: read.step });
          return { type: 'function_call_output', call_id: call.callId, output: read.output };
        }
        if (call.name === 'look_at_photos') {
          const looked = await runPhotosTool(client, chat.household_id, call, stepFor(call.callId));
          emit({ type: 'step', step: looked.step });
          return { type: 'function_call_output', call_id: call.callId, output: looked.output };
        }
        if (call.name === 'draft_recipe') {
          const drafted = await runDraftTool(
            deps,
            client,
            personal,
            call,
            {
              emit: cardContext.emit,
              previous: previousDraft,
              earlierMessages: async () =>
                personMessages(await foundry.items(chat.conversation_id, 'desc', 1)),
              made: cardContext.made,
              // Spec 0124, REQ-002: the recipes of the order, read exactly as get_details reads.
              details: async (ids) =>
                (
                  await runSearchTool(
                    deps,
                    { name: 'get_details', args: JSON.stringify({ ids }) },
                    {
                      client,
                      householdId: chat.household_id,
                      base,
                      stepId: stepFor(call.callId),
                    },
                  )
                ).output,
            },
            stepFor(call.callId),
          );
          if (drafted.reply) draftsOfAnswer.unshift(drafted.reply);
          emit({ type: 'step', step: drafted.step });
          return {
            type: 'function_call_output',
            call_id: call.callId,
            output: drafted.output,
          };
        }
        const context = {
          client,
          householdId: chat.household_id,
          base,
          stepId: stepFor(call.callId),
        };
        const running: ReturnType<typeof runHouseholdTool> = SEARCH_TOOLS.has(call.name)
          ? runSearchTool(deps, call, context)
          : runHouseholdTool(call, context);
        if (key !== undefined)
          reads.set(key, {
            stepId: stepFor(call.callId),
            output: running.then((result) => result.output),
          });
        const result = await running;
        if (result.matches) found[at] = { name: call.name, matches: result.matches };
        emit({ type: 'step', step: result.step });
        return { type: 'function_call_output', call_id: call.callId, output: result.output };
      }),
    );
    // In the order of the calls, not of their reads: `all_from` means the last one.
    for (const entry of found) if (entry) lastMatches.set(entry.name, entry.matches);
    for (const call of entityCalls)
      answered(
        call,
        await runEntitiesTool(client, chat.household_id, call, cardContext.emit, (source) =>
          lastMatches.get(source),
        ),
      );
    // Security check G3 (finding 5): no data the model reads carries a marker of the app.
    const nextItems = [...dataOutputs, ...again].map(dataOnlyOutput);
    // Stopped while the tools ran: the chat is free, the next message may be in it already (and
    // closes the open calls).
    signal.throwIfAborted();
    if (outputs.length > 0)
      await foundry.appendItems(chat.conversation_id, outputs.map(dataOnlyOutput));
    if (nextItems.length === 0) {
      if (shown.nudged && round.calls.length === 0)
        await forgetNudge(foundry, chat.conversation_id);
      const web = round.web || searched.size > 0;
      if (
        shown.nudged ||
        shown.failed ||
        roundNo === MAX_TOOL_ROUNDS - 1 ||
        !missesCard({
          text: shown.text,
          web,
          entries: shown.entries,
          shownPlaces: shown.places,
          shownCards: shown.cards,
          shownProposal: shown.proposal,
        })
      )
        break;
      shown.nudged = true;
      items = [cardNote()];
      continue;
    }
    if (roundNo === MAX_TOOL_ROUNDS - 1) {
      // No run left: the outputs still go into the conversation, so the next message is taken.
      await foundry.appendItems(chat.conversation_id, nextItems);
      break;
    }
    items = nextItems;
  }
  web.status = 'done';
  if (web.details.length > 0 || web.count || web.detail) emit({ type: 'step', step: { ...web } });
  if (sources.size > 0) emit({ type: 'sources', sources: [...sources.values()] });
  if (lastResponse) {
    await rpc(client, 'record_ai_chat_turn', {
      chat_id: chat.id,
      response_id: lastResponse,
      title: prepared.created && cardsTitle ? cardsTitle : null,
    });
  }
  return { type: 'done' };
}

/**
 * The checks run before the stream, so they answer with a status; once it runs, a failure is an
 * `error` event (decision 12). A turn over 120 s is aborted. Spec 0069, REQ-019: when the app has
 * gone, an answer with an `answerId` is written to its end all the same (`background` keeps the
 * function alive) and the app loads it later; without one (2026.11.7) the closed request is
 * "Antwort anhalten" and aborts the upstream run.
 */
async function streamed(
  deps: Deps,
  foundry: Foundry,
  client: UserClient,
  input: AgentSendRequest,
  request: Request,
  userId: string,
): Promise<Response> {
  const prepared = { ...(await prepareTurn(foundry, client, input)), userId };
  const { chat, token } = prepared;
  const encoder = new TextEncoder();
  const controller = new AbortController();
  const stoppable = input.answerId !== undefined;
  const left = () => {
    if (!stoppable) controller.abort();
  };
  if (stoppable) deps.background(watchForStop(client, chat.id, token, controller));
  request.signal?.addEventListener('abort', left);
  // Closed while the answer was prepared: the event is over.
  if (request.signal?.aborted) left();
  const body = new ReadableStream<Uint8Array>({
    start(stream) {
      const timer = setTimeout(() => controller.abort(), TURN_MS);
      const write = (text: string) => {
        try {
          stream.enqueue(encoder.encode(text));
        } catch {
          // The app has gone: nothing more to send.
        }
      };
      // Spec 0075, AC-005: a sign of life, so the app knows a slow answer from a lost connection.
      const ping = setInterval(() => write(': ping\n\n'), AGENT_PING_MS);
      const emit = (event: AgentStreamEvent) => write(sseData(event));
      const answer = streamTurn(deps, foundry, client, input, prepared, controller.signal, emit)
        .catch((error: unknown): AgentStreamEvent => {
          // AC-043 of spec 0075; 2026.11.7 (no answerId) skips an event with a code it does not know.
          const overloaded =
            error instanceof HttpError &&
            error.code === 'ai_overloaded' &&
            input.answerId !== undefined;
          if (!(error instanceof HttpError) && !controller.signal.aborted)
            console.error('ai_agent_failed', error instanceof Error ? error.name : 'unknown');
          return { type: 'error', error: overloaded ? 'ai_overloaded' : 'ai_unavailable' };
        })
        .then(async (last) => {
          clearTimeout(timer);
          clearInterval(ping);
          // A failure mid-stream must not leave the upstream run going (tokens, web searches).
          controller.abort();
          // AC-024, spec 0075 AC-004: the chat is free for the next answer before the app sees
          // the end of this one.
          await endAnswer(client, chat.id, token);
          // Stopped in the moment it ended: the mark goes too.
          if (stoppable) await endAnswer(client, chat.id, stopMark(token));
          emit(last);
          try {
            stream.close();
          } catch {
            // Already closed by the app.
          }
        });
      deps.background(answer);
    },
    cancel: left,
  });
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Accel-Buffering': 'no',
    },
  });
}

async function run(
  deps: Deps,
  client: UserClient,
  input: AgentRequest,
  request: Request,
  userId: string,
) {
  await requireMember(client, input.householdId);
  // Deleting a household without chats must not depend on the agent settings (REQ-010): only
  // the purge reaches here without needing Foundry when there is nothing to delete.
  if (input.action === 'purge') {
    let lazy: Foundry | undefined;
    const foundry = () => (lazy ??= foundryClient(deps, agentConfig(deps.env)));
    return { deleted: await purge(foundry, client, input.householdId) };
  }
  if (input.action === 'status') {
    // AC-024: the other person's send waits while this is true; no Foundry call.
    const chat = await loadChat(client, input.householdId, input.chatId);
    return { answering: await answering(client, chat.id) };
  }
  if (input.action === 'stop') {
    const chat = await loadChat(client, input.householdId, input.chatId);
    return { stopped: await stopAnswer(client, chat.id, input.answerId) };
  }
  const foundry = foundryClient(deps, agentConfig(deps.env));
  switch (input.action) {
    case 'send':
      return streamed(deps, foundry, client, input, request, userId);
    case 'load': {
      const chat = await loadChat(client, input.householdId, input.chatId);
      if ((await verifyConversation(foundry, chat)) === 'gone') return { messages: [] };
      if (input.page)
        return AgentLoadReplySchema.parse(
          await loadPage(foundry, chat.conversation_id, input.page.before, input),
        );
      // Spec 0069, REQ-012: the newest items (up to 2,000), so a long chat shows its end and
      // every tool call of it; the reply keeps the newest 200 messages (2026.11.7).
      const items = (await foundry.items(chat.conversation_id, 'desc', LOAD_PAGES)).reverse();
      return AgentLoadReplySchema.parse({
        messages: messagesFromItems(items, messageOptions(input)).slice(-200),
      });
    }
    case 'handover':
      return withChat(foundry, client, input, async (chat) => {
        const handover = await writeHandover(deps, foundry, client, chat);
        // The app has gone: she is still in the old chat and starts again (AC-039).
        if (request.signal?.aborted) throw new HttpError('ai_unavailable');
        const { id } = await createChat(foundry, client, {
          householdId: chat.household_id,
          title: nextChatTitle(chat.title),
          placeLabel: 'Ohne Ort',
          first: handoverItem(handover),
        });
        // Only the link back would be missing.
        await foundry
          .appendItems(chat.conversation_id, [continuedItem(id)])
          .catch(() => console.error('ai_agent_handover_unlinked'));
        return { chatId: id };
      });
    case 'edit_handover': {
      const { task, instructions, open } = input;
      return withChat(foundry, client, input, async (chat) => ({
        handover: await changeHandover(foundry, chat.conversation_id, { task, instructions, open }),
      }));
    }
    case 'delete': {
      const cleaned = await deleteChat(foundry, client, input.householdId, input.chatId);
      // Chats deleted another way meanwhile; this one is gone either way.
      await drainDeletions(() => foundry, client, input.householdId, new Map([cleaned])).catch(() =>
        console.error('ai_agent_log_kept'),
      );
      return { deleted: 1 };
    }
  }
}

export function handler(request: Request, deps: Deps): Promise<Response> {
  return handleRequest(request, deps, {
    schema: AgentRequestSchema,
    maxBodyBytes: MAX_SEND_BODY_BYTES,
    run: ({ input, client, userId }) => run(deps, client, input, request, userId),
  });
}
