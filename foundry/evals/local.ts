// Spec 0112: the runner's way to the real agent, local only. It signs in as the local test person,
// sends each message through the edge function ai-agent (as the app does, so the household tools,
// the checks and the cards are the real ones) and reads the turn's tool calls from the Foundry
// conversation. Keys come from the environment (scripts/with-env.mjs) and are never printed.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import type { Attachment } from './cases';
import type { Block, Extra, ToolCall, TurnRecord } from './transcript';

/** The seeded local test person and household (scripts/gen-seed.ts, local only). */
const TEST_EMAIL = 'enrico.test@example.com';
const TEST_PASSWORD = 'local-test-password';
const TEST_HOUSEHOLD = 'c1437b0b-9d8a-50e6-b93b-6a826feaae34';

export interface Local {
  /** The local API (Kong). */
  base: string;
  /** Where ai-agent answers: the local API's functions, or a second local edge runtime. */
  functions: string;
  anon: string;
  jwt: string;
  householdId: string;
}

const LOCAL_HOST = /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?(?:\/|$)/;

/** Throws unless the address is on this machine: the runner never talks to a cloud project. */
export function assertLocal(url: string): string {
  if (!LOCAL_HOST.test(url)) throw new Error('Nur gegen den lokalen Stack (127.0.0.1/localhost).');
  return url.replace(/\/+$/, '');
}

export async function connect(root: string, functionsUrl?: string): Promise<Local> {
  const out = execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const status = JSON.parse(out.slice(out.indexOf('{'))) as { API_URL: string; ANON_KEY: string };
  const base = assertLocal(status.API_URL);
  const res = await fetch(`${base}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: status.ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD }),
  });
  if (!res.ok) throw new Error(`Anmeldung der Testperson ${res.status}`);
  const { access_token: jwt } = (await res.json()) as { access_token: string };
  return {
    base,
    functions: assertLocal(functionsUrl ?? `${base}/functions/v1`),
    anon: status.ANON_KEY,
    jwt,
    householdId: TEST_HOUSEHOLD,
  };
}

const headers = (local: Local) => ({
  apikey: local.anon,
  Authorization: `Bearer ${local.jwt}`,
  'Content-Type': 'application/json',
});

/** Server-sent events of one answer, parsed. */
async function* events(body: ReadableStream<Uint8Array>): AsyncGenerator<Record<string, unknown>> {
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true });
    let at = buffer.indexOf('\n\n');
    while (at >= 0) {
      const block = buffer.slice(0, at);
      buffer = buffer.slice(at + 2);
      const data = block
        .split('\n')
        .filter((line) => line.startsWith('data: '))
        .map((line) => line.slice(6))
        .join('');
      if (data) {
        try {
          yield JSON.parse(data) as Record<string, unknown>;
        } catch {
          // Not an event of ours.
        }
      }
      at = buffer.indexOf('\n\n');
    }
  }
}

/** One message of the person; the record's `calls` are filled from Foundry afterwards. */
export async function sendTurn(
  local: Local,
  input: { chatId?: string; message: string; attachments?: Attachment[] },
): Promise<{ chatId?: string; record: TurnRecord }> {
  const started = Date.now();
  const record: TurnRecord = {
    message: input.message,
    status: 0,
    blocks: [],
    calls: [],
    firstTextMs: null,
    totalMs: 0,
  };
  let chatId = input.chatId;
  try {
    const res = await fetch(`${local.functions}/ai-agent`, {
      method: 'POST',
      headers: headers(local),
      body: JSON.stringify({
        action: 'send',
        householdId: local.householdId,
        ...(chatId ? { chatId } : {}),
        answerId: randomUUID(),
        message: input.message,
        place: { source: 'device', label: 'Hier', radius: 'walk' },
        timeZone: 'Europe/Berlin',
        attachments: input.attachments ?? [],
        full: true,
        edits: true,
        drafts: true,
        forms: true,
        collections: true,
        // Spec 0214: like the app, which shows recipe cards in a variant.
        variants: true,
        surveys: true,
      }),
    });
    record.status = res.status;
    if (!res.ok || !res.body) {
      record.error = `HTTP ${res.status}`;
      return { chatId, record };
    }
    for await (const event of events(res.body)) {
      if (event.type === 'chat' && typeof event.chatId === 'string') chatId = event.chatId;
      else if (event.type === 'text' && typeof event.delta === 'string') {
        record.firstTextMs ??= Date.now() - started;
        const last = record.blocks.at(-1);
        if (last?.type === 'text') last.text += event.delta;
        else record.blocks.push({ type: 'text', text: event.delta });
      } else if (event.type === 'extra' && event.extra && typeof event.extra === 'object') {
        record.blocks.push({ type: 'extra', extra: event.extra as Extra } satisfies Block);
      } else if (event.type === 'cards') {
        record.blocks.push({ type: 'extra', extra: { kind: 'places', cards: event.cards } });
      } else if (event.type === 'error') {
        record.error = String(event.error);
      }
    }
  } catch (error) {
    // The connection broke (e.g. the local edge runtime reloaded): no verdict on the agent.
    record.transport = true;
    record.error =
      error instanceof Error ? `${error.name}: ${error.message}`.slice(0, 200) : 'Fehler';
  } finally {
    record.totalMs = Date.now() - started;
  }
  return { chatId, record };
}

/** The chat's Foundry conversation, read from the local database (as the repro did). */
export function conversationOf(chatId: string): string {
  if (!/^[0-9a-f-]{36}$/.test(chatId)) throw new Error('chat id');
  return execFileSync(
    'docker',
    [
      'exec',
      '-i',
      'supabase_db_housekeeping-app',
      'psql',
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-At',
      '-c',
      `select conversation_id from ai_chats where id = '${chatId}'`,
    ],
    { encoding: 'utf8' },
  ).trim();
}

interface Item {
  id?: string;
  type?: string;
  name?: string;
  call_id?: string;
  arguments?: string;
  output?: unknown;
}

/** Every item of the conversation, oldest first. */
export async function conversationItems(conversation: string): Promise<Item[]> {
  const endpoint = process.env.FOUNDRY_PROJECT_ENDPOINT?.trim().replace(/\/+$/, '');
  const key = process.env.FOUNDRY_API_KEY?.trim();
  if (!endpoint || !key) throw new Error('FOUNDRY_PROJECT_ENDPOINT und FOUNDRY_API_KEY fehlen');
  const items: Item[] = [];
  let after: string | undefined;
  for (let page = 0; page < 20; page += 1) {
    const url = `${endpoint}/openai/v1/conversations/${conversation}/items?order=asc&limit=100${after ? `&after=${after}` : ''}`;
    const res = await fetch(url, { headers: { 'api-key': key } });
    if (!res.ok) throw new Error(`Foundry-Items ${res.status}`);
    const body = (await res.json()) as { data: Item[]; has_more?: boolean; last_id?: string };
    items.push(...body.data);
    if (!body.has_more || !body.last_id) break;
    after = body.last_id;
  }
  return items;
}

const parsed = (value: unknown): unknown => {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
};

/** The calls among new items, each with its output. */
export function callsOfItems(items: readonly Item[]): ToolCall[] {
  const outputs = new Map(
    items
      .filter((item) => item.type === 'function_call_output' && item.call_id)
      .map((item) => [item.call_id, parsed(item.output)]),
  );
  return items
    .filter((item) => item.type === 'function_call' && typeof item.name === 'string')
    .map((item) => ({
      name: item.name!,
      args: parsed(item.arguments ?? ''),
      output: outputs.get(item.call_id),
    }));
}

/**
 * Deletes the chat (row and conversation) through the function, as the app does. An answer that
 * still runs in the background (its connection broke) holds the chat: try again for a while.
 */
export async function deleteChat(local: Local, chatId: string, tries = 1): Promise<boolean> {
  for (let attempt = 1; ; attempt += 1) {
    const res = await fetch(`${local.functions}/ai-agent`, {
      method: 'POST',
      headers: headers(local),
      body: JSON.stringify({ action: 'delete', householdId: local.householdId, chatId }),
    });
    if (res.ok || attempt >= tries) return res.ok;
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
}
