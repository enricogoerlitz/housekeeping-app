import {
  agentChatAnswering,
  AiError,
  aiErrorMessage,
  loadAgentChat,
  sendAgentMessage,
  stopAgentAnswer,
} from '@housekeeping/api';
import { appendStreamBlock, legacyBlocks, storedAnswer } from '@housekeeping/core';
import type {
  AgentAttachment,
  AgentBadgeSlug,
  AgentBlock,
  AgentCard,
  AgentExtra,
  AgentMessage,
  AgentPlace,
  AgentSource,
  AgentStep,
  AgentStreamEvent,
  Id,
} from '@housekeeping/core';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { AttachmentPreview } from './agent-attachments';

// Spec 0066, REQ-005/REQ-008: the messages of one chat while the page is open. They come from the
// stream or, for a chat of "Verlauf", online from Foundry; they are never stored on the device.

export interface ChatTurn {
  key: string;
  role: 'user' | 'assistant';
  text: string;
  cards: AgentCard[];
  cardsTitle?: string;
  cardsPending: boolean;
  followUps: string[];
  sources: AgentSource[];
  steps: AgentStep[];
  /** Spec 0067, step B: proposals, recipe drafts and images of an answer. */
  extras: AgentExtra[];
  /** Spec 0069, REQ-026: text, cards and extras in the order the agent sent them. */
  blocks: AgentBlock[];
  /** Loaded from "Verlauf": its proposals are shown, not applied again. */
  loaded?: boolean;
  /**
   * `waiting`: another answer runs in this chat, this one starts after it (AC-024). Spec 0069,
   * REQ-019: `resuming`: the connection went, the answer runs on at the server and is fetched;
   * `interrupted`: it never became complete there.
   */
  status: 'streaming' | 'waiting' | 'resuming' | 'done' | 'stopped' | 'interrupted' | 'error';
  error?: string;
  /** Spec 0067: the badges and the number of photos and files of a message of the person. */
  badges?: AgentBadgeSlug[];
  attachments?: number;
  /** Preview feedback 28.11.: the local copies of this message's files, while the page is open. */
  previews?: AttachmentPreview[];
}

/** Spec 0067: the hints and files of one message. */
export interface SendExtras {
  badges?: readonly AgentBadgeSlug[];
  attachments?: readonly AgentAttachment[];
  previews?: readonly AttachmentPreview[];
  /**
   * Preview feedback 28.11. (like ChatGPT): the turn of the person's message she edited; it and
   * everything after it are replaced by this message.
   */
  editTurn?: number;
}

export type ChatLoad =
  { status: 'idle' } | { status: 'loading' } | { status: 'error'; message: string };

let turnSeq = 0;
const turnKey = () => `t${(turnSeq += 1)}`;

function turn(role: ChatTurn['role'], text: string, status: ChatTurn['status']): ChatTurn {
  return {
    key: turnKey(),
    role,
    text,
    cards: [],
    cardsPending: false,
    followUps: [],
    sources: [],
    steps: [],
    extras: [],
    blocks: role === 'assistant' && text ? [{ type: 'text', text }] : [],
    status,
  };
}

/** A message of a chat from "Verlauf", as a turn of this page. */
function loadedTurn(message: AgentMessage): ChatTurn {
  return {
    ...turn(message.role, message.text, 'done'),
    cards: message.cards,
    cardsTitle: message.cardsTitle,
    followUps: message.followUps,
    sources: message.sources,
    steps: message.steps,
    extras: message.extras,
    blocks: message.blocks ?? legacyBlocks(message),
    loaded: true,
    ...(message.attachments ? { attachments: message.attachments } : {}),
  };
}

/** AC-024: how often and how long the page asks whether the other answer is done. */
const WAIT_POLL_MS = 3000;
const WAIT_POLLS = 60;
const BUSY_RETRIES = 3;

/** The answer of a chat that is opened while it still runs; loading again replaces it. */
const pendingTurn = (): ChatTurn => turn('assistant', '', 'resuming');

const isPending = (entry: ChatTurn) => entry.role === 'assistant' && entry.status === 'resuming';

/**
 * How often in a row the person asked these words with an answer to each, the question at
 * `index` included (core `storedAnswer`).
 */
function repeatedAt(turns: readonly ChatTurn[], index: number): number {
  const asked = turns[index]?.text;
  let repeated = 1;
  for (let at = index - 1; at >= 0; at -= 1) {
    const entry = turns[at];
    if (entry?.role !== 'user') continue;
    if (entry.text !== asked) break;
    if (turns[at + 1]?.status === 'done') repeated += 1;
  }
  return repeated;
}

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      resolve();
    });
  });

/** Until no answer runs in the chat any more (or the person stops waiting). */
async function waitWhileAnswering(chatId: Id, signal: AbortSignal): Promise<void> {
  for (let poll = 0; poll < WAIT_POLLS && !signal.aborted; poll += 1) {
    await pause(WAIT_POLL_MS, signal);
    if (signal.aborted) return;
    const answering = await agentChatAnswering(chatId).catch(() => false);
    if (!answering) return;
  }
}

/** A phone just woken needs a moment for its network: so many checks may fail in a row. */
const WAKE_TRIES = 4;

/** Spec 0069, REQ-019: the chat once its answer is over at the server; undefined without network. */
async function chatWhenAnswered(
  chatId: Id,
  signal: AbortSignal,
): Promise<AgentMessage[] | undefined> {
  let failed = 0;
  for (let poll = 0; poll < WAIT_POLLS && failed < WAKE_TRIES && !signal.aborted; poll += 1) {
    if (poll > 0) await pause(WAIT_POLL_MS, signal);
    try {
      if (await agentChatAnswering(chatId)) failed = 0;
      else return await loadAgentChat(chatId);
    } catch {
      failed += 1;
    }
  }
  return undefined;
}

/** Placeholders of cards that never came (stopped, failed or done without them). */
function withoutPending(blocks: readonly AgentBlock[]): AgentBlock[] {
  return blocks.filter(
    (block) => !(block.type === 'cards' && block.pending && !block.cards.length),
  );
}

function applyEvent(current: ChatTurn, event: AgentStreamEvent): ChatTurn {
  const blocks = appendStreamBlock(current.blocks, event, current.extras.length);
  return applyFields({ ...current, blocks }, event);
}

function applyFields(current: ChatTurn, event: AgentStreamEvent): ChatTurn {
  switch (event.type) {
    case 'text':
      return { ...current, text: current.text + event.delta };
    case 'step': {
      const others = current.steps.filter((step) => step.id !== event.step.id);
      const index = current.steps.findIndex((step) => step.id === event.step.id);
      const steps = [...others];
      steps.splice(index < 0 ? steps.length : index, 0, event.step);
      return { ...current, steps };
    }
    case 'cards_pending':
      return { ...current, cardsPending: true };
    case 'cards':
      return {
        ...current,
        cards: event.cards,
        cardsTitle: event.title,
        followUps: event.followUps,
        cardsPending: false,
      };
    case 'sources':
      return { ...current, sources: event.sources };
    case 'extra':
      return { ...current, extras: [...current.extras, event.extra] };
    case 'done':
      return {
        ...current,
        status: 'done',
        cardsPending: false,
        blocks: withoutPending(current.blocks),
        steps: current.steps.map((step) => ({ ...step, status: 'done' })),
      };
    default:
      return current;
  }
}

export interface AgentChat {
  chatId?: Id;
  /** The title the server gave a chat created here, until the history has its row. */
  title?: string;
  turns: ChatTurn[];
  load: ChatLoad;
  busy: boolean;
  send: (message: string, place: AgentPlace, extras?: SendExtras) => void;
  stop: () => void;
  /** "Nochmal senden" (spec 0069, AC-024): the message of an interrupted answer once more. */
  retry: (answerIndex: number) => void;
  /** "Neuer Chat": an empty page. */
  reset: () => void;
}

/** One answer this page waits for; aborting it only stops reading (the server goes on). */
interface Run {
  controller: AbortController;
  answerId: Id;
  chatId?: Id;
  /** "Antwort anhalten" before the new chat's id came: stopped as soon as it is known. */
  stopAsked: boolean;
  /** The turn of the answer. */
  key: string;
}

interface ChatState {
  chatId?: Id;
  title?: string;
  turns: ChatTurn[];
}

/** The chat is free for the next message once this is done; without network the answer runs on. */
const stopOnServer = (run: Run): Promise<void> =>
  run.chatId ? stopAgentAnswer(run.chatId, run.answerId).catch(() => undefined) : Promise.resolve();

/** The chat the page shows because of the address; a new object for every one it must load. */
interface Shown {
  chatId?: Id;
}

/**
 * `chatId` is the chat of the address; a chat created by the first answer reports its id through
 * `onCreated` and is not loaded again.
 */
export function useAgentChat(chatId: Id | undefined, onCreated: (id: Id) => void): AgentChat {
  const [state, setState] = useState<ChatState>(() => ({ chatId, turns: [] }));
  const [load, setLoad] = useState<ChatLoad>(() =>
    chatId ? { status: 'loading' } : { status: 'idle' },
  );
  const [busy, setBusy] = useState(false);
  const running = useRef<Run | undefined>(undefined);
  /** Waits for the answer of the chat just opened. */
  const following = useRef<AbortController | undefined>(undefined);
  /** The next message waits until the stopped answer has ended at the server. */
  const stopping = useRef<Promise<void>>(Promise.resolve());
  /** What went with each message of this page, for "Nochmal senden". */
  const sentWith = useRef(new Map<string, { place: AgentPlace; extras: SendExtras }>());
  const created = useRef(onCreated);
  useEffect(() => {
    created.current = onCreated;
  });

  // Another chat in the address: start from its empty page while it loads (adjusted in render).
  // Spec 0075, REQ-001: what counts is the chat the page shows, not one it created once.
  const [address, setAddress] = useState(chatId);
  const [shown, setShown] = useState<Shown>(() => ({ chatId }));
  if (address !== chatId) {
    setAddress(chatId);
    if (chatId !== state.chatId) {
      setState({ chatId, turns: [] });
      setLoad(chatId ? { status: 'loading' } : { status: 'idle' });
      setBusy(false);
      setShown({ chatId });
    }
  }

  /** Stops reading the answer on its way; the server writes it to its end (spec 0069, REQ-019). */
  const leave = useCallback(() => {
    running.current?.controller.abort();
    running.current = undefined;
    following.current?.abort();
    following.current = undefined;
  }, []);

  /** The answer is over for this page, unless it was left before. */
  const finish = useCallback((run: Run, change: (current: ChatTurn) => ChatTurn) => {
    if (running.current !== run) return;
    running.current = undefined;
    setState((current) => ({
      ...current,
      turns: current.turns.map((entry) => {
        if (entry.key !== run.key) return entry;
        const next = change(entry);
        return { ...next, cardsPending: false, blocks: withoutPending(next.blocks) };
      }),
    }));
    setBusy(false);
  }, []);

  const stopRun = useCallback(
    (run: Run) => {
      stopping.current = stopOnServer(run);
      run.controller.abort();
      finish(run, (current) => ({ ...current, status: 'stopped' }));
    },
    [finish],
  );

  // A chat from "Verlauf" or a reloaded address: its messages online (AC-025, AC-039).
  useEffect(() => {
    leave();
    const id = shown.chatId;
    if (!id) return;
    const follow = new AbortController();
    following.current = follow;
    const show = (messages: readonly AgentMessage[], pending: boolean) => {
      setState({
        chatId: id,
        turns: [...messages.map(loadedTurn), ...(pending ? [pendingTurn()] : [])],
      });
      setLoad({ status: 'idle' });
    };
    void (async () => {
      try {
        const answering = agentChatAnswering(id).catch(() => false);
        const messages = await loadAgentChat(id);
        if (follow.signal.aborted) return;
        show(messages, false);
        if (!(await answering) || follow.signal.aborted) return;
        show(messages, true);
        await waitWhileAnswering(id, follow.signal);
        if (follow.signal.aborted) return;
        const complete = await loadAgentChat(id).catch(() => messages);
        if (!follow.signal.aborted) show(complete, false);
      } catch (error) {
        if (!follow.signal.aborted) setLoad({ status: 'error', message: aiErrorMessage(error) });
      }
    })();
    return () => follow.abort();
  }, [shown, leave]);

  useEffect(() => leave, [leave]);

  const send = useCallback(
    (message: string, place: AgentPlace, extras: SendExtras = {}) => {
      if (running.current) return;
      following.current?.abort();
      const run: Run = {
        controller: new AbortController(),
        answerId: crypto.randomUUID(),
        chatId: state.chatId,
        stopAsked: false,
        key: '',
      };
      const { signal } = run.controller;
      running.current = run;
      const answer = turn('assistant', '', 'streaming');
      run.key = answer.key;
      const question: ChatTurn = {
        ...turn('user', message.trim(), 'done'),
        ...(extras.badges?.length ? { badges: [...extras.badges] } : {}),
        ...(extras.attachments?.length ? { attachments: extras.attachments.length } : {}),
        ...(extras.previews?.length ? { previews: [...extras.previews] } : {}),
      };
      sentWith.current.set(question.key, { place, extras });
      setBusy(true);
      const edit = extras.editTurn;
      const before = (edit === undefined ? state.turns : state.turns.slice(0, edit)).filter(
        (entry) => !isPending(entry),
      );
      const editFrom =
        edit === undefined ? undefined : before.filter((entry) => entry.role === 'user').length;
      const repeated = repeatedAt([...before, question], before.length);
      setState((current) => ({ ...current, turns: [...before, question, answer] }));
      const update = (change: (current: ChatTurn) => ChatTurn) =>
        setState((current) => ({
          ...current,
          turns: current.turns.map((entry) => (entry.key === answer.key ? change(entry) : entry)),
        }));
      const end = (change: (current: ChatTurn) => ChatTurn) => finish(run, change);
      const attempt = (again: boolean) =>
        sendAgentMessage(
          {
            chatId: run.chatId,
            answerId: run.answerId,
            // After waiting for another answer the message goes as a new one.
            ...(editFrom !== undefined && !again ? { editFrom } : {}),
            message,
            place,
            badges: extras.badges,
            attachments: extras.attachments,
          },
          (event) => {
            // Left meanwhile ("Neuer Chat"): nothing of it reaches the chat shown now (AC-003).
            if (signal.aborted) return;
            if (event.type === 'chat') {
              run.chatId = event.chatId;
              setState((current) => ({ ...current, chatId: event.chatId, title: event.title }));
              created.current(event.chatId);
              if (run.stopAsked) stopRun(run);
              return;
            }
            // Spec 0075, AC-004: "done" frees the input; the sync after it goes on behind.
            if (event.type === 'done') end((current) => applyEvent(current, event));
            else update((current) => applyEvent(current, event));
          },
          signal,
        );
      /** Spec 0069, AC-023, AC-024: the connection went; the answer as the server has it. */
      const resume = async (id: Id) => {
        update((current) => ({ ...current, status: 'resuming' }));
        const messages = await chatWhenAnswered(id, signal);
        if (signal.aborted) return;
        const stored = messages && storedAnswer(messages, question.text, repeated);
        if (!messages || !stored?.arrived) {
          // What the server kept of it goes with the next attempt ("Nochmal senden").
          if (stored)
            setState((current) => ({
              ...current,
              turns: [...stored.before.map(loadedTurn), question, answer],
            }));
          end((current) => ({ ...current, status: 'interrupted' }));
          return;
        }
        // The files of this page's message stay to be seen; the rest is as "Verlauf" loads it.
        const turns = messages.map(loadedTurn);
        turns[stored.before.length] = question;
        setState((current) => ({ ...current, turns }));
        end((current) => current);
      };
      // AC-024: another person's answer runs in this chat — "Agent antwortet gerade …" until it is
      // done, then her question and its answer appear and this message goes.
      const runAnswer = async () => {
        await stopping.current;
        for (let tries = 0; !signal.aborted; tries += 1) {
          try {
            await attempt(tries > 0);
            return;
          } catch (error) {
            const id = run.chatId;
            const reason = error instanceof AiError ? error.reason : undefined;
            if (reason === 'interrupted' && id && running.current === run) {
              await resume(id);
              return;
            }
            if (reason !== 'busy' || !id || tries >= BUSY_RETRIES) throw error;
            update((current) => ({ ...current, status: 'waiting' }));
            await waitWhileAnswering(id, signal);
            if (signal.aborted) return;
            const messages = await loadAgentChat(id);
            if (signal.aborted) return;
            setState((current) => ({
              ...current,
              turns: [...messages.map(loadedTurn), question, { ...answer, status: 'streaming' }],
            }));
          }
        }
      };
      runAnswer().catch((error: unknown) =>
        end((current) => ({
          ...current,
          status:
            error instanceof AiError && error.reason === 'interrupted' ? 'interrupted' : 'error',
          error: aiErrorMessage(error),
          // Review D: Azure's canned English refusal never stays; the hint says it in German.
          ...(error instanceof AiError && error.reason === 'blocked'
            ? { text: '', blocks: [] }
            : {}),
        })),
      );
    },
    [state.chatId, state.turns, finish, stopRun],
  );

  const retry = useCallback(
    (answerIndex: number) => {
      const question = state.turns[answerIndex - 1];
      const sent = question && sentWith.current.get(question.key);
      if (question && sent)
        send(question.text, sent.place, { ...sent.extras, editTurn: answerIndex - 1 });
    },
    [state.turns, send],
  );

  const stop = useCallback(() => {
    const run = running.current;
    if (!run) return;
    if (run.chatId) stopRun(run);
    else run.stopAsked = true;
  }, [stopRun]);
  const reset = useCallback(() => {
    leave();
    setState({ turns: [] });
    setLoad({ status: 'idle' });
    setBusy(false);
  }, [leave]);

  return {
    chatId: state.chatId,
    title: state.title,
    turns: state.turns,
    load,
    busy,
    send,
    stop,
    retry,
    reset,
  };
}
