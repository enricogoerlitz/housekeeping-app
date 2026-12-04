import type { AgentHandover, AgentMessage, AgentStreamEvent } from '@housekeeping/core';
import type { Page } from '@playwright/test';

// Spec 0075: the edge function ai-agent inside the page, with a stream the test writes piece by
// piece and can leave hanging, end or tear. `page.route` only answers whole bodies, so it cannot
// show an answer that still runs, a silent connection or one lost halfway.

interface FakeWindow extends Window {
  agentFake: {
    calls: Record<string, unknown>[];
    streams: ReadableStreamDefaultController<Uint8Array>[];
    /** The messages `load` answers per chat; unknown chats are empty. */
    chats: Record<string, AgentMessage[]>;
    /** Spec 0075, REQ-018: the handover each chat begins with, and the chats `handover` makes. */
    handovers: Record<string, AgentHandover>;
    next: string[];
    /** Answers of `status`, in order; then "nothing runs". */
    answering: boolean[];
    /** While set, `load` waits for it. */
    held?: Promise<void>;
    release?: () => void;
  };
}

/** Installs the fake before the page loads; call it before `open`. */
export async function fakeAgent(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const own = window as unknown as FakeWindow;
    const fake: FakeWindow['agentFake'] = {
      calls: [],
      streams: [],
      chats: {},
      handovers: {},
      next: [],
      answering: [],
    };
    own.agentFake = fake;
    const real = window.fetch.bind(window);
    const json = (value: unknown) =>
      new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });
    window.fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (!url.includes('/functions/v1/ai-agent')) return real(input, init);
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      fake.calls.push(body);
      if (body.action === 'load') {
        await fake.held;
        // Newest 20 first, like the function (spec 0069, REQ-028); the cursor is a message's id.
        const all = fake.chats[String(body.chatId)] ?? [];
        const { before } = (body.page ?? {}) as { before?: string };
        const end = before ? all.findIndex((entry) => entry.id === before) : all.length;
        const start = Math.max(0, end - 20);
        const cursor = start > 0 ? all[start]?.id : undefined;
        const handover = start === 0 ? fake.handovers[String(body.chatId)] : undefined;
        // The newest page says whether the whole chat is long, as the function does (`longChat`):
        // 30 messages, 150,000 characters or 40 photos.
        const long =
          !before &&
          (all.length >= 30 ||
            all.reduce((sum, entry) => sum + entry.text.length, 0) >= 150_000 ||
            all.reduce((sum, entry) => sum + (entry.attachments ?? 0), 0) >= 40);
        return json({
          messages: all.slice(start, end),
          ...(cursor ? { before: cursor } : {}),
          ...(long ? { long: true } : {}),
          ...(handover ? { handover } : {}),
        });
      }
      if (body.action === 'handover') {
        await fake.held;
        const chatId = fake.next.shift();
        return chatId
          ? json({ chatId })
          : new Response('{"error":"ai_unavailable"}', { status: 503 });
      }
      if (body.action === 'edit_handover') {
        const id = String(body.chatId);
        const { task, instructions, open } = body as unknown as AgentHandover;
        fake.handovers[id] = { ...fake.handovers[id]!, task, instructions, open };
        return json({ handover: fake.handovers[id] });
      }
      if (body.action === 'status') return json({ answering: fake.answering.shift() ?? false });
      if (body.action === 'stop') return json({ stopped: true });
      const stream = new ReadableStream<Uint8Array>({
        start: (controller) => {
          fake.streams.push(controller);
        },
      });
      return new Response(stream, { headers: { 'content-type': 'text/event-stream' } });
    };
  });
}

/** Sends events into the `index`-th answer once it was asked for. */
export async function pushEvents(
  page: Page,
  index: number,
  events: readonly AgentStreamEvent[],
): Promise<void> {
  await page.waitForFunction(
    (at) => (window as unknown as FakeWindow).agentFake.streams[at] !== undefined,
    index,
  );
  await page.evaluate(
    ({ at, data }) => {
      const stream = (window as unknown as FakeWindow).agentFake.streams[at];
      stream?.enqueue(new TextEncoder().encode(data));
    },
    { at: index, data: events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('') },
  );
}

/** Ends the `index`-th stream: closed as after "done", or torn like a lost connection. */
export async function endStream(
  page: Page,
  index: number,
  how: 'closed' | 'torn' = 'closed',
): Promise<void> {
  await page.evaluate(
    ({ at, torn }) => {
      const stream = (window as unknown as FakeWindow).agentFake.streams[at];
      if (torn) stream?.error(new TypeError('Load failed'));
      else stream?.close();
    },
    { at: index, torn: how === 'torn' },
  );
}

/** What `load` answers from now on. */
export async function storeChat(
  page: Page,
  chatId: string,
  messages: readonly AgentMessage[],
): Promise<void> {
  await page.evaluate(
    ({ id, value }) => {
      (window as unknown as FakeWindow).agentFake.chats[id] = value;
    },
    { id: chatId, value: [...messages] },
  );
}

/** Spec 0075, REQ-018: the next `handover` makes this chat; without one it fails. */
export async function storeHandover(
  page: Page,
  chatId: string,
  handover: AgentHandover,
): Promise<void> {
  await page.evaluate(
    ({ id, value }) => {
      const fake = (window as unknown as FakeWindow).agentFake;
      fake.handovers[id] = value;
      fake.next.push(id);
    },
    { id: chatId, value: handover },
  );
}

/** The answers of `load` and `handover` wait until `releaseLoads`, so a test can measure before they come. */
export async function holdLoads(page: Page): Promise<void> {
  await page.evaluate(() => {
    const fake = (window as unknown as FakeWindow).agentFake;
    fake.held = new Promise((resolve) => {
      fake.release = resolve;
    });
  });
}

export async function releaseLoads(page: Page): Promise<void> {
  await page.evaluate(() => {
    const fake = (window as unknown as FakeWindow).agentFake;
    fake.release?.();
    fake.held = undefined;
  });
}

/** The next answers of `status`. */
export async function setAnswering(page: Page, answers: readonly boolean[]): Promise<void> {
  await page.evaluate(
    (value) => {
      (window as unknown as FakeWindow).agentFake.answering = value;
    },
    [...answers],
  );
}

/** Every request of one action so far, in order. */
export function callsOf(page: Page, action: string): Promise<Record<string, unknown>[]> {
  return page.evaluate(
    (wanted) =>
      (window as unknown as FakeWindow).agentFake.calls.filter((call) => call.action === wanted),
    action,
  );
}

/** A message as `load` answers it. */
export function message(role: AgentMessage['role'], text: string): AgentMessage {
  return { role, text, cards: [], followUps: [], sources: [], steps: [], extras: [] };
}
