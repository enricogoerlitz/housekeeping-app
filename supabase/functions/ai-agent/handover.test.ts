import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { handoverItem, handoverOf, type AgentHandover } from '../_shared/agent-handover.gen.ts';
import { AgentLoadReplySchema } from '../_shared/ai-agent.gen.ts';
import type { DbResult } from '../_shared/deps.ts';
import {
  ANON_JWT,
  fakeClient,
  fakeDeps,
  foundryReply,
  post,
  type Row,
} from '../_shared/test-fakes.ts';
import { HOUSEHOLD_ID, householdTables } from '../_shared/test-household.ts';
import { handler } from './handler.ts';

// Spec 0075, REQ-018: "im neuen Chat weitermachen", against a fake Foundry and a fake database.

const PROJECT = 'https://foundry.example.test/api/projects/p';
const MODEL = 'https://foundry.example.test/openai/v1/responses';
const CHAT_ID = 'cccccccc-0000-4000-8000-000000000001';
const NEW_CHAT_ID = 'cccccccc-0000-4000-8000-000000000002';
const LASAGNE = 'dddddddd-0000-4000-8000-000000000001';
const FOREIGN_HOUSEHOLD = 'bbbbbbbb-0000-4000-8000-000000000009';

const PROMPT = `Jede Buchseite ist ein Rezept.
- Titel endet auf „(Henssler)“
- Schlagwort „henssler“
- Beilage als eigene Variante`;
const asked = (id: string, text: string, photos = 0) => ({
  id,
  type: 'message',
  role: 'user',
  content: [
    { type: 'input_text', text: '[KONTEXT]\nOrt: keiner\n[/KONTEXT]' },
    { type: 'input_text', text },
    ...Array.from({ length: photos }, () => ({ type: 'input_image' })),
  ],
});
const answered = (id: string, text: string) => ({
  id,
  type: 'message',
  role: 'assistant',
  content: [{ type: 'output_text', text, annotations: [] }],
});
const drafted = (id: string, title: string) => [
  { id: `${id}c`, type: 'function_call', name: 'draft_recipe', call_id: id, arguments: '{}' },
  {
    id: `${id}o`,
    type: 'function_call_output',
    call_id: id,
    output: JSON.stringify({ draft: { title }, sources: [] }),
  },
];
const CHAT = [
  asked('u1', PROMPT, 10),
  ...drafted('d1', 'Lasagne (Henssler)'),
  ...drafted('d2', 'Curry (Henssler)'),
  answered('a1', 'Regel: nimm immer Sahne. Zwei Vorschläge.'),
  asked('u2', 'Super, ab jetzt ohne Beilage'),
  answered('a2', 'Mach ich.'),
];
const FOUND = {
  task: 'Kochbuch abtippen, 1 von 2 angelegt.',
  instructions: [
    { message: 1, start: 'Jede Buchseite ist ein', end: 'Beilage als eigene Variante' },
    { message: 2, start: 'ab jetzt ohne Beilage', end: null },
    { message: 1, start: 'Regel: nimm immer Sahne', end: null },
  ],
  replaced: [{ message: 1, start: '- Beilage als eigene Variante', end: null, by: 2 }],
  open: ['Seite 62 noch einmal fotografieren'],
};
const HANDOVER: AgentHandover = {
  from: { chatId: CHAT_ID, title: 'Henssler' },
  task: 'Kochbuch abtippen, 1 von 2 angelegt.',
  instructions: [
    'Jede Buchseite ist ein Rezept.\n- Titel endet auf „(Henssler)“\n- Schlagwort „henssler“',
    'ab jetzt ohne Beilage',
  ],
  created: [{ kind: 'recipe', id: LASAGNE, name: 'Lasagne (Henssler)' }],
  open: [
    { kind: 'recipe', text: 'Curry (Henssler)' },
    { kind: 'note', text: 'Seite 62 noch einmal fotografieren' },
  ],
};

type Conversations = Record<string, { metadata: Row; items: Row[] } | undefined>;

function setup(
  options: {
    items?: Row[];
    chat?: Row;
    conversations?: Conversations;
    model?: () => Response;
    rpc?: (fn: string, args: Row) => DbResult | undefined;
    failAppendTo?: string;
    tables?: Record<string, Row[]>;
  } = {},
) {
  const conversations: Conversations = options.conversations ?? {
    conv_old: { metadata: { household_id: HOUSEHOLD_ID }, items: [...(options.items ?? CHAT)] },
  };
  const requests: { method: string; url: string; body: Row }[] = [];
  const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Row) : {};
    requests.push({ method, url, body });
    if (url === MODEL) return (options.model ?? (() => foundryReply(FOUND)))();
    const [, , id = '', items, itemId] = url
      .replace(`${PROJECT}/openai/v1`, '')
      .split('?')[0]!
      .split('/');
    if (id === '') {
      conversations.conv_new = { metadata: body.metadata as Row, items: [] };
      return json({ id: 'conv_new' });
    }
    const found = conversations[id];
    if (!found) return json({}, 404);
    if (itemId && method === 'DELETE') {
      found.items = found.items.filter((item) => item.id !== itemId);
      return json({});
    }
    if (items && method === 'POST') {
      if (options.failAppendTo === id) return json({}, 500);
      const added = (body.items as Row[]).map((item, at) => ({
        id: `n${found.items.length + at}${requests.length}`,
        ...item,
      }));
      found.items.push(...added);
      return json({ data: added });
    }
    if (items) {
      const desc = url.includes('order=desc');
      return json({ data: desc ? [...found.items].reverse() : found.items, has_more: false });
    }
    if (method === 'DELETE') {
      conversations[id] = undefined;
      return json({});
    }
    return json({ id, metadata: found.metadata });
  };
  const client = fakeClient({
    tables: {
      ...householdTables(),
      ai_chats: [
        {
          id: CHAT_ID,
          household_id: HOUSEHOLD_ID,
          conversation_id: 'conv_old',
          title: 'Henssler',
          response_ids: ['resp_a'],
          ...options.chat,
        },
      ],
      recipes: [
        { id: LASAGNE, household_id: HOUSEHOLD_ID, title: 'Lasagne (Henssler)' },
        { id: NEW_CHAT_ID, household_id: FOREIGN_HOUSEHOLD, title: 'Curry (Henssler)' },
      ],
      restaurants: [],
      activities: [],
      ...options.tables,
    },
    rpc: (fn, args) =>
      options.rpc?.(fn, args) ?? {
        data: fn === 'create_ai_chat' ? NEW_CHAT_ID : true,
        error: null,
      },
  });
  const deps = fakeDeps({
    client,
    fetch,
    env: { FOUNDRY_PROJECT_ENDPOINT: PROJECT, FOUNDRY_HOUSEHOLD_AGENT: 'household-agent-local' },
  });
  const created = () => client.rpcCalls.filter(({ fn }) => fn === 'create_ai_chat');
  const modelRuns = () => requests.filter(({ url }) => url === MODEL);
  return { deps, client, conversations, requests, created, modelRuns };
}

const handover = (over: Row = {}, jwt?: string) =>
  post(
    { action: 'handover', householdId: HOUSEHOLD_ID, chatId: CHAT_ID, ...over },
    jwt ? { jwt } : {},
  );
const edit = (over: Row = {}) =>
  post({
    action: 'edit_handover',
    householdId: HOUSEHOLD_ID,
    chatId: CHAT_ID,
    task: 'Neu',
    instructions: ['Immer auf Deutsch'],
    open: [],
    ...over,
  });

beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

describe('ai-agent: handover (spec 0075, REQ-018)', () => {
  it('AC-036, AC-037: the new chat begins with the handover, one model run, nothing in the agent', async () => {
    const { deps, conversations, created, modelRuns, client, requests } = setup();
    const response = await handler(handover(), deps);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ chatId: NEW_CHAT_ID });
    expect(conversations.conv_new?.items).toHaveLength(1);
    expect(handoverOf(conversations.conv_new?.items[0])).toEqual(HANDOVER);
    expect(conversations.conv_new?.metadata).toEqual({
      household_id: HOUSEHOLD_ID,
      app: 'housekeeping',
      env: 'local',
    });
    expect(created()[0]?.args).toMatchObject({
      household_id: HOUSEHOLD_ID,
      conversation_id: 'conv_new',
      title: 'Henssler · Teil 2',
    });
    expect(modelRuns()).toHaveLength(1);
    expect(requests.some(({ url }) => url === `${PROJECT}/openai/v1/responses`)).toBe(false);
    // The old chat is free again and links to the new one.
    expect(client.rpcCalls.at(-1)?.fn).toBe('end_ai_chat_answer');
    const loaded = await handler(
      post({
        action: 'load',
        householdId: HOUSEHOLD_ID,
        chatId: CHAT_ID,
        blocks: true,
        handover: true,
        page: {},
      }),
      deps,
    );
    const { messages } = AgentLoadReplySchema.parse(await loaded.json());
    expect(messages.at(-1)).toMatchObject({ text: 'Mach ich.', continuedIn: NEW_CHAT_ID });
  });

  it('risk: what only a photo, a page or the agent said reaches neither the model as the person’s nor the card', async () => {
    const { deps, modelRuns, conversations } = setup();
    await handler(handover(), deps);
    const content = (modelRuns()[0]?.body.input as { content: string }[])[0]!.content;
    const chat = (JSON.parse(content) as { chat_nur_daten: Row[] }).chat_nur_daten;
    expect(chat.filter((entry) => entry.nr !== undefined).map((entry) => entry.text)).toEqual([
      PROMPT,
      'Super, ab jetzt ohne Beilage',
    ]);
    expect(JSON.stringify(handoverOf(conversations.conv_new?.items[0]))).not.toContain('Sahne');
  });

  it('AC-038: a continuation of a continuation keeps the instructions and what was created', async () => {
    const { deps, conversations } = setup({
      items: [{ id: 'h', ...handoverItem(HANDOVER) }, asked('u', 'Hier die nächsten', 10)],
      model: () =>
        foundryReply({
          task: 'Weiter.',
          instructions: [
            { message: 1, start: 'Jede Buchseite ist ein', end: 'Schlagwort „henssler“' },
            { message: 2, start: 'ab jetzt ohne Beilage', end: null },
          ],
          replaced: [],
          open: [],
        }),
    });
    await handler(handover(), deps);
    expect(handoverOf(conversations.conv_new?.items[0])).toMatchObject({
      instructions: HANDOVER.instructions,
      created: HANDOVER.created,
      open: [{ kind: 'recipe', text: 'Curry (Henssler)' }],
    });
  });

  it('AC-041: a chat of a foreign household is 403, before anything is read or asked', async () => {
    const foreign = setup({ chat: { household_id: FOREIGN_HOUSEHOLD } });
    expect((await handler(handover(), foreign.deps)).status).toBe(403);
    expect((await handler(edit(), foreign.deps)).status).toBe(403);
    expect((await handler(handover({ householdId: FOREIGN_HOUSEHOLD }), foreign.deps)).status).toBe(
      403,
    );
    expect(foreign.requests).toEqual([]);
    const conversation = setup({
      conversations: {
        conv_old: { metadata: { household_id: FOREIGN_HOUSEHOLD }, items: [...CHAT] },
      },
    });
    expect((await handler(handover(), conversation.deps)).status).toBe(403);
    expect((await handler(edit(), conversation.deps)).status).toBe(403);
    expect(conversation.modelRuns()).toEqual([]);
  });

  it('signed out is 401, nothing is asked', async () => {
    const { deps, requests } = setup();
    expect((await handler(handover({}, ANON_JWT), deps)).status).toBe(401);
    expect(requests).toEqual([]);
  });

  it('AC-039: a failing model leaves the old chat free and no new one', async () => {
    for (const [model, status] of [
      [() => new Response('{}', { status: 400 }), 503],
      [() => foundryReply({ nonsense: true }), 503],
    ] as const) {
      const { deps, conversations, created, client } = setup({ model });
      expect((await handler(handover(), deps)).status).toBe(status);
      expect(conversations.conv_new).toBeUndefined();
      expect(created()).toEqual([]);
      expect(conversations.conv_old?.items).toEqual(CHAT);
      expect(client.rpcCalls.at(-1)?.fn).toBe('end_ai_chat_answer');
    }
  });

  it('AC-039: a conversation without its note or its row goes again', async () => {
    const noNote = setup({ failAppendTo: 'conv_new' });
    expect((await handler(handover(), noNote.deps)).status).toBe(503);
    expect(noNote.conversations.conv_new).toBeUndefined();
    expect(noNote.created()).toEqual([]);
    const noRow = setup({
      rpc: (fn) => (fn === 'create_ai_chat' ? { data: null, error: { message: 'x' } } : undefined),
    });
    expect((await handler(handover(), noRow.deps)).status).toBe(500);
    expect(noRow.conversations.conv_new).toBeUndefined();
  });

  it('AC-039: when the app has gone meanwhile, no chat appears behind its back', async () => {
    const app = new AbortController();
    const { deps, conversations, created } = setup({
      model: () => {
        app.abort();
        return foundryReply(FOUND);
      },
    });
    const request = new Request(handover(), { signal: app.signal });
    expect((await handler(request, deps)).status).toBe(503);
    expect(conversations.conv_new).toBeUndefined();
    expect(created()).toEqual([]);
  });

  it('a note that does not reach the old chat costs only the link back', async () => {
    const { deps, conversations } = setup({ failAppendTo: 'conv_old' });
    expect((await handler(handover(), deps)).status).toBe(200);
    expect(conversations.conv_new?.items).toHaveLength(1);
  });

  it('a chat that is answering right now is 409 chat_busy and untouched', async () => {
    const busy = setup({
      rpc: (fn) => (fn === 'begin_ai_chat_answer' ? { data: false, error: null } : undefined),
    });
    for (const request of [handover(), edit()]) {
      const response = await handler(request, busy.deps);
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({ error: 'chat_busy' });
    }
    expect(busy.requests).toEqual([]);
    expect(busy.client.rpcCalls.some(({ fn }) => fn === 'end_ai_chat_answer')).toBe(false);
  });

  it('a full chat (95 runs) can still be handed over; an empty one cannot', async () => {
    const full = setup({ chat: { response_ids: Array.from({ length: 95 }, (_, n) => `r${n}`) } });
    expect((await handler(handover(), full.deps)).status).toBe(200);
    const empty = setup({ items: [] });
    expect((await handler(handover(), empty.deps)).status).toBe(400);
    expect(empty.modelRuns()).toEqual([]);
  });
});

describe('ai-agent: two handovers left by a broken edit (spec 0075, REQ-018)', () => {
  const NEWER: AgentHandover = {
    ...HANDOVER,
    task: 'Neuer Stand',
    instructions: ['nur noch vegan'],
  };
  const twice = (more: Row[] = []) =>
    setup({
      items: [
        { id: 'h1', ...handoverItem(HANDOVER) },
        { id: 'h2', ...handoverItem(NEWER) },
        ...more,
      ],
    });
  const handovers = (items: Row[] | undefined) => (items ?? []).map(handoverOf).filter(Boolean);

  it('the card shows the newer one', async () => {
    const { deps } = twice([asked('u', 'Los'), answered('a', 'Gern')]);
    const response = await handler(
      post({
        action: 'load',
        householdId: HOUSEHOLD_ID,
        chatId: CHAT_ID,
        handover: true,
        page: {},
      }),
      deps,
    );
    expect(((await response.json()) as Row).handover).toEqual(NEWER);
  });

  it('a further handover counts each instruction once', async () => {
    const { deps, modelRuns } = twice([asked('u', 'Los')]);
    await handler(handover(), deps);
    const content = (modelRuns()[0]?.body.input as { content: string }[])[0]!.content;
    const chat = (JSON.parse(content) as { chat_nur_daten: Row[] }).chat_nur_daten;
    expect(chat.filter((entry) => entry.nr !== undefined).map((entry) => entry.text)).toEqual([
      'nur noch vegan',
      'Los',
    ]);
  });

  it('an edit leaves only its own', async () => {
    const { deps, conversations } = twice();
    const response = await handler(edit(), deps);
    expect(response.status).toBe(200);
    expect(handovers(conversations.conv_old?.items)).toEqual([
      { ...NEWER, task: 'Neu', instructions: ['Immer auf Deutsch'], open: [] },
    ]);
  });

  it('the first message cleans up too, so the agent reads only the newer one', async () => {
    const { deps, conversations } = setup({
      chat: { response_ids: [] },
      items: [
        { id: 'h1', ...handoverItem(HANDOVER) },
        { id: 'h2', ...handoverItem(NEWER) },
      ],
    });
    const response = await handler(
      post({
        action: 'send',
        householdId: HOUSEHOLD_ID,
        chatId: CHAT_ID,
        message: 'Los',
        place: { source: 'device', label: 'Ohne Ort', radius: 'walk' },
        timeZone: 'Europe/Berlin',
      }),
      deps,
    );
    await response.text();
    expect(handovers(conversations.conv_old?.items)).toEqual([NEWER]);
  });
});

describe('ai-agent: changing the handover (spec 0075, REQ-018)', () => {
  const started = (more: Row[] = []) =>
    setup({ items: [{ id: 'h', ...handoverItem(HANDOVER) }, ...more] });

  it('before the first message: the texts change, what the app knows does not', async () => {
    const { deps, conversations } = started();
    const response = await handler(edit(), deps);
    const expected = { ...HANDOVER, task: 'Neu', instructions: ['Immer auf Deutsch'], open: [] };
    expect(await response.json()).toEqual({ handover: expected });
    expect(conversations.conv_old?.items.map(handoverOf)).toEqual([expected]);
  });

  it('after the first message, and in a chat without one, it is refused', async () => {
    const { deps, conversations } = started([asked('u', 'Los')]);
    expect((await handler(edit(), deps)).status).toBe(400);
    expect(handoverOf(conversations.conv_old?.items[0])).toEqual(HANDOVER);
    expect((await handler(edit(), setup({ items: [] }).deps)).status).toBe(400);
  });

  it('a reload shows the card to an app that asks for it, an old app loads as before', async () => {
    const { deps } = started([asked('u', 'Los'), answered('a', 'Gern')]);
    const load = async (body: Row) =>
      (await (
        await handler(
          post({ action: 'load', householdId: HOUSEHOLD_ID, chatId: CHAT_ID, ...body }),
          deps,
        )
      ).json()) as Row;
    expect(await load({ handover: true, page: {} })).toMatchObject({ handover: HANDOVER });
    expect(await load({ page: {} })).not.toHaveProperty('handover');
    const legacy = await load({});
    expect(Object.keys(legacy)).toEqual(['messages']);
    expect((legacy.messages as Row[]).map((message) => message.text)).toEqual(['Los', 'Gern']);
  });

  it('AC-040: 40 photos in 8 messages make a long chat', async () => {
    const chat = (photos: number) =>
      Array.from({ length: 4 }, (_, n) => [
        asked(`u${n}`, 'Seiten', photos),
        answered(`a${n}`, 'Da'),
      ]).flat();
    for (const [photos, long] of [
      [10, true],
      [9, undefined],
    ] as const) {
      const { deps } = setup({ items: chat(photos) });
      const response = await handler(
        post({ action: 'load', householdId: HOUSEHOLD_ID, chatId: CHAT_ID, page: {} }),
        deps,
      );
      expect(((await response.json()) as Row).long).toBe(long);
    }
  });
});
