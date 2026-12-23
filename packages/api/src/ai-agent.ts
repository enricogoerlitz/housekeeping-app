// KI-Agent (spec 0066, ADR-0018): the research chat through the edge function ai-agent. Sending
// streams the answer as events (core AgentStreamEvent); the chat's row comes into the cache with
// the pull after it, so "Verlauf" shows it. Loading and deleting are online; the content of a
// chat is never stored on the device.
import {
  AGENT_SILENCE_MS,
  type AgentAttachment,
  type AgentBadgeSlug,
  AgentStreamEventSchema,
  createSseParser,
  type AgentLoadReply,
  type AgentPlace,
  type AgentSearchNote,
  type AgentStreamEvent,
  type Id,
} from '@housekeeping/core';

import { AGENT_UNAVAILABLE_MESSAGE, AiError, aiCall, type AiErrorReason } from './ai';
import { householdCall, onlineCall } from './backend';
import { getState, OfflineError } from './store';
import { TransportError } from './transport';

const STREAM_REASON: Record<string, AiErrorReason> = {
  ai_overloaded: 'overloaded',
  chat_too_long: 'chatTooLong',
  ai_unavailable: 'unavailable',
  blocked: 'blocked',
};

/** Spec 0193, REQ-013: an AI call of the agent; unreachable, it names the KI-Agent. */
async function agentCall<T>(send: Parameters<typeof aiCall<T>>[0]): Promise<T> {
  try {
    return await aiCall(send);
  } catch (error) {
    if (error instanceof AiError && error.reason === 'unavailable')
      throw new AiError('unavailable', AGENT_UNAVAILABLE_MESSAGE);
    throw error;
  }
}

function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin';
  } catch {
    return 'Europe/Berlin';
  }
}

/** How often a silent stream is checked; a device back from sleep notices within this time. */
const SILENCE_CHECK_MS = 5000;

/**
 * Reads the answer to its "done". Spec 0075, AC-005: a stream that is torn, ends without it or is
 * silent for a minute (the function sends a ping every 15 s) is "interrupted"; by the clock, since
 * a sleeping iPhone runs no timers.
 */
export async function readEvents(
  stream: ReadableStream<Uint8Array>,
  onEvent: (event: AgentStreamEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  const parser = createSseParser();
  const stop = () => void reader.cancel().catch(() => undefined);
  signal.addEventListener('abort', stop);
  let heard = Date.now();
  const silence = setInterval(() => {
    if (Date.now() - heard > AGENT_SILENCE_MS) stop();
  }, SILENCE_CHECK_MS);
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (signal.aborted) return;
      if (done) throw new AiError('interrupted');
      heard = Date.now();
      for (const raw of parser.push(decoder.decode(value, { stream: true }))) {
        const event = AgentStreamEventSchema.safeParse(raw);
        if (!event.success) continue;
        if (event.data.type === 'error')
          throw new AiError(STREAM_REASON[event.data.error] ?? 'failed');
        onEvent(event.data);
        if (event.data.type === 'done') return;
      }
    }
  } catch (error) {
    if (signal.aborted) return;
    if (error instanceof AiError) throw error;
    throw new AiError('interrupted');
  } finally {
    clearInterval(silence);
    signal.removeEventListener('abort', stop);
  }
}

/**
 * Sends a message of the active household (REQ-005): in `chatId` or a new chat. Events arrive as
 * they come; "Recherche anhalten" aborts `signal` and the promise settles quietly. Offline:
 * OfflineError before anything is sent; refusals are AiError (overloaded, chat too long).
 */
export async function sendAgentMessage(
  input: {
    chatId?: Id;
    /** Spec 0069, REQ-019: the app's id of this answer, for `stopAgentAnswer`. */
    answerId?: Id;
    message: string;
    place: AgentPlace;
    /** Spec 0067: the badges of the message, as hints. */
    badges?: readonly AgentBadgeSlug[];
    /** Spec 0067: photos (JPEG) and PDF files, prepared by the app. */
    attachments?: readonly AgentAttachment[];
    /** Spec 0069, REQ-005: the notes of the searches without the agent. */
    searches?: readonly AgentSearchNote[];
    /** Preview feedback 28.11.: the person's n-th message is edited; it and the rest go. */
    editFrom?: number;
    /** Spec 0069, REQ-028: `editFrom` counts from this message of hers. */
    editBase?: string;
    /** Spec 0075, REQ-013: that message stays, only its answer is made anew. */
    regenerate?: boolean;
  },
  onEvent: (event: AgentStreamEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const householdId = getState().activeHouseholdId;
  try {
    // Online like every write; the pull after it brings the chat's row (REQ-008). A refusal of
    // the transport becomes the AI's message (aiCall).
    await agentCall(() =>
      householdCall(async (transport) => {
        const sending = transport.agentSend(
          {
            action: 'send',
            householdId,
            ...(input.chatId ? { chatId: input.chatId } : {}),
            ...(input.answerId ? { answerId: input.answerId } : {}),
            message: input.message.trim(),
            place: input.place,
            timeZone: deviceTimeZone(),
            badges: [...(input.badges ?? [])],
            attachments: [...(input.attachments ?? [])],
            searches: [...(input.searches ?? [])],
            surveys: true,
            ...(input.editFrom !== undefined ? { editFrom: input.editFrom } : {}),
            ...(input.editBase ? { editBase: input.editBase } : {}),
            ...(input.regenerate ? { regenerate: true as const } : {}),
            full: true,
            edits: true,
            drafts: true,
            forms: true,
            collections: true,
            variants: true,
          },
          signal,
        );
        // The message may have arrived all the same: the page looks in the chat first. Spec 0204,
        // AC-010 (O12-03): a first message too says „Antwort unterbrochen“ with „Nochmal senden“,
        // not that the agent were down.
        const stream = await sending.catch((error: unknown) => {
          const lost =
            error instanceof TransportError &&
            (error.code === 'network' || error.code === 'timeout');
          throw lost ? new AiError('interrupted') : error;
        });
        await readEvents(stream, onEvent, signal);
      }),
    );
  } catch (error) {
    if (signal.aborted && !(error instanceof OfflineError)) return;
    throw error;
  }
}

/**
 * The newest messages of a chat (AC-025), loaded online from its Foundry conversation; with the
 * cursor of an earlier reply those before it (spec 0069, REQ-028).
 */
export async function loadAgentChat(chatId: Id, before?: string): Promise<AgentLoadReply> {
  const householdId = getState().activeHouseholdId;
  return agentCall((transport) =>
    transport.agentLoad(householdId, chatId, before).catch((error: unknown) => {
      if (error instanceof TransportError && error.code === 'forbidden')
        throw new AiError('chatNotFound');
      throw error;
    }),
  );
}

/**
 * Spec 0067, AC-024: whether an answer runs in the chat (another person's, or one of this device
 * still going); the page waits with "Agent antwortet gerade …" before it sends.
 */
export async function agentChatAnswering(chatId: Id): Promise<boolean> {
  const householdId = getState().activeHouseholdId;
  return agentCall((transport) => transport.agentStatus(householdId, chatId));
}

/** "Antwort anhalten" (spec 0069, REQ-019): also after the connection went; the chat is free then. */
export async function stopAgentAnswer(chatId: Id, answerId: Id): Promise<void> {
  const householdId = getState().activeHouseholdId;
  await agentCall((transport) => transport.agentStop(householdId, chatId, answerId));
}

const AGENT_DELETE_FAILED_MESSAGE = 'Löschen hat nicht geklappt – bitte noch einmal.';
const AGENT_DELETE_BUSY_MESSAGE =
  'Der Agent antwortet in diesem Chat noch. Lösch ihn, wenn die Antwort fertig ist.';

/** AC-028, AC-029: the chat in Foundry and its row, for every device of the household. */
export async function deleteAgentChat(chatId: Id): Promise<void> {
  const householdId = getState().activeHouseholdId;
  try {
    await householdCall((transport) => transport.agentDelete(householdId, chatId));
  } catch (error) {
    if (error instanceof OfflineError) throw error;
    const busy = error instanceof TransportError && error.code === 'chat_busy';
    throw new Error(busy ? AGENT_DELETE_BUSY_MESSAGE : AGENT_DELETE_FAILED_MESSAGE);
  }
}

/** REQ-010: every chat of a household, before it is deleted. The number deleted. */
export function purgeAgentChats(householdId: Id): Promise<number> {
  return onlineCall((transport) => transport.agentDelete(householdId));
}
