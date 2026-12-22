import {
  agentChatAnswering,
  AiError,
  aiErrorMessage,
  loadAgentChat,
  sendAgentMessage,
  stopAgentAnswer,
} from '@housekeeping/api';
import {
  appendStreamBlock,
  shieldText,
  hasPastedText,
  legacyBlocks,
  storedAnswer,
} from '@housekeeping/core';
import type {
  AgentAttachment,
  AgentBadgeSlug,
  AgentBlock,
  AgentCard,
  AgentExtra,
  AgentHandover,
  AgentLoadReply,
  AgentMessage,
  AgentPlace,
  AgentSearchNote,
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
  /** Spec 0069, REQ-028: the stored id of a loaded message of the person, for editing it. */
  itemId?: string;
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
  /** Spec 0075, REQ-018: after it the chat was handed over to that one. */
  continuedIn?: Id;
  /** Preview feedback 28.11.: the local copies of this message's files, while the page is open. */
  previews?: AttachmentPreview[];
}

/** Spec 0067: the hints and files of one message. */
export interface SendExtras {
  badges?: readonly AgentBadgeSlug[];
  attachments?: readonly AgentAttachment[];
  previews?: readonly AttachmentPreview[];
  /** Spec 0069, REQ-005: what she searched without the agent since. */
  searches?: readonly AgentSearchNote[];
  /**
   * Preview feedback 28.11. (like ChatGPT): the turn of the person's message she edited; it and
   * everything after it are replaced by this message.
   */
  editTurn?: number;
  /** Spec 0075, REQ-013: that message stays at the server with its files; only its answer goes. */
  regenerate?: boolean;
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
    ...(message.id ? { itemId: message.id } : {}),
    ...(message.attachments ? { attachments: message.attachments } : {}),
    ...(message.badges ? { badges: message.badges } : {}),
    ...(message.continuedIn ? { continuedIn: message.continuedIn } : {}),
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

/**
 * Spec 0069, REQ-028: which message of the person goes with everything after it, for the server:
 * counted from the last one before it (or itself) whose id the page knows, else from the first.
 */
function editPoint(
  turns: readonly ChatTurn[],
  at: number,
): { editFrom: number; editBase?: string } {
  let between = 0;
  for (let index = at; index >= 0; index -= 1) {
    const entry = turns[index];
    if (entry?.role !== 'user') continue;
    if (entry.itemId) return { editFrom: between, editBase: entry.itemId };
    between += 1;
  }
  return { editFrom: Math.max(0, between - 1) };
}

/** A phone just woken needs a moment for its network: so many checks may fail in a row. */
const WAKE_TRIES = 4;

/** Spec 0069, REQ-019: the chat once its answer is over at the server; undefined without network. */
async function chatWhenAnswered(
  chatId: Id,
  signal: AbortSignal,
): Promise<AgentLoadReply | undefined> {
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
  /** Spec 0069, REQ-028: messages before the first one shown: to load, or being loaded. */
  older: 'none' | 'more' | 'loading';
  /** `whenStill`: they come in above only once nobody scrolls. */
  loadOlder: (whenStill: () => Promise<void>) => void;
  /** Every message of the chat, for "Als Markdown kopieren": the older ones are loaded for it. */
  wholeChat: () => Promise<readonly ChatTurn[]>;
  /** How often older messages came in above: the view keeps its place then. */
  olderLoaded: number;
  /** Decision 8: the chat as stored counts as long, also what is not shown. */
  long: boolean;
  /** Spec 0075, REQ-018: what an older chat handed over to this one. */
  handover?: AgentHandover;
  setHandover: (handover: AgentHandover) => void;
  /** ⟳ and "Nochmal senden" (spec 0075, REQ-013): the question of this answer once more. */
  retry: (answerIndex: number, place: AgentPlace) => void;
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
  /** The cursor of the messages before the first one shown (spec 0069, REQ-028). */
  before?: string;
  long?: boolean;
  handover?: AgentHandover;
}

/** What a reply of `load` says about the rest of the chat. */
const restOf = (reply: AgentLoadReply) => ({
  before: reply.before,
  long: reply.long === true,
  handover: reply.handover,
});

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
    const show = (reply: AgentLoadReply, pending: boolean) => {
      setState({
        chatId: id,
        turns: [...reply.messages.map(loadedTurn), ...(pending ? [pendingTurn()] : [])],
        ...restOf(reply),
      });
      setLoad({ status: 'idle' });
    };
    void (async () => {
      try {
        const answering = agentChatAnswering(id).catch(() => false);
        const reply = await loadAgentChat(id);
        if (follow.signal.aborted) return;
        show(reply, false);
        if (!(await answering) || follow.signal.aborted) return;
        setState((current) => ({ ...current, turns: [...current.turns, pendingTurn()] }));
        await waitWhileAnswering(id, follow.signal);
        if (follow.signal.aborted) return;
        const complete = await loadAgentChat(id).catch(() => reply);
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
      const edit = extras.editTurn;
      const kept = extras.regenerate && edit !== undefined ? state.turns[edit] : undefined;
      if (kept) Object.assign(question, kept, { key: question.key });
      else sentWith.current.set(question.key, { place, extras });
      setBusy(true);
      const before = (edit === undefined ? state.turns : state.turns.slice(0, edit)).filter(
        (entry) => !isPending(entry),
      );
      // Spec 0204, AC-006 (O12-01): a chat the server never made has nothing to edit; the
      // question goes again as a new message (the server refuses editFrom without a chatId).
      const point = edit === undefined || !state.chatId ? undefined : editPoint(state.turns, edit);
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
            ...(point && !again ? point : {}),
            message,
            place,
            badges: extras.badges,
            attachments: extras.attachments,
            searches: extras.searches,
            regenerate: kept !== undefined,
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
        const reply = await chatWhenAnswered(id, signal);
        if (signal.aborted) return;
        const stored = reply && storedAnswer(reply.messages, question.text, repeated);
        if (!reply || !stored?.arrived) {
          // What the server kept of it goes with the next attempt ("Nochmal senden").
          if (stored)
            setState((current) => ({
              ...current,
              ...restOf(reply),
              turns: [
                ...stored.before.map(loadedTurn),
                question,
                // The half that had come stays to be read.
                current.turns.find((entry) => entry.key === answer.key) ?? answer,
              ],
            }));
          end((current) => ({ ...current, status: 'interrupted' }));
          return;
        }
        // The files of this page's message stay to be seen; the rest is as "Verlauf" loads it.
        const turns = reply.messages.map(loadedTurn);
        const asked = stored.before.length;
        turns[asked] = { ...question, itemId: turns[asked]?.itemId };
        setState((current) => ({ ...current, ...restOf(reply), turns }));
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
            // A kept question cannot go as a new message after the other answer.
            if (reason !== 'busy' || kept || !id || tries >= BUSY_RETRIES) throw error;
            update((current) => ({ ...current, status: 'waiting' }));
            await waitWhileAnswering(id, signal);
            if (signal.aborted) return;
            const reply = await loadAgentChat(id);
            if (signal.aborted) return;
            setState((current) => ({
              ...current,
              ...restOf(reply),
              turns: [
                ...reply.messages.map(loadedTurn),
                question,
                { ...answer, status: 'streaming' },
              ],
            }));
          }
        }
      };
      runAnswer().catch((error: unknown) =>
        end((current) => ({
          ...current,
          status:
            error instanceof AiError && error.reason === 'interrupted' ? 'interrupted' : 'error',
          // Spec 0069, AC-017: the hint speaks of pasted text only where there was some.
          error:
            error instanceof AiError && error.reason === 'blocked'
              ? shieldText(hasPastedText(question.text, question.attachments ?? 0))
              : aiErrorMessage(error),
          // Review D: Azure's canned English refusal never stays; the hint says it in German.
          ...(error instanceof AiError && error.reason === 'blocked'
            ? { text: '', blocks: [] }
            : {}),
        })),
      );
    },
    [state.chatId, state.turns, finish, stopRun],
  );

  const loadingOlder = useRef(false);
  const [older, setOlder] = useState({ loading: false, loaded: 0 });
  const { chatId: shownId, before: cursor } = state;
  const loadOlder = useCallback(
    (whenStill: () => Promise<void>) => {
      if (!shownId || !cursor || loadingOlder.current) return;
      loadingOlder.current = true;
      setOlder((current) => ({ ...current, loading: true }));
      loadAgentChat(shownId, cursor)
        .then(
          async (reply) => {
            await whenStill();
            // Another chat, or this one loaded anew meanwhile: its own cursor counts.
            setState((current) =>
              current.chatId === shownId && current.before === cursor
                ? {
                    ...current,
                    before: reply.before,
                    handover: reply.handover,
                    turns: [...reply.messages.map(loadedTurn), ...current.turns],
                  }
                : current,
            );
            setOlder((current) => ({ ...current, loaded: current.loaded + 1 }));
          },
          // "Ältere Nachrichten laden" stays; scrolling up tries again.
          () => undefined,
        )
        .finally(() => {
          loadingOlder.current = false;
          setOlder((current) => ({ ...current, loading: false }));
        });
    },
    [shownId, cursor],
  );

  const wholeChat = async () => {
    const turns = [...state.turns];
    for (let before = cursor; shownId && before;) {
      const reply = await loadAgentChat(shownId, before);
      turns.unshift(...reply.messages.map(loadedTurn));
      before = reply.before;
    }
    return turns;
  };

  const retry = useCallback(
    (answerIndex: number, place: AgentPlace) => {
      const question = state.turns[answerIndex - 1];
      const sent = question && sentWith.current.get(question.key);
      if (question?.role !== 'user') return;
      const editTurn = answerIndex - 1;
      // What this page sent goes once more, so a draft gets its photos; of a loaded message only
      // the server has the files.
      if (sent) send(question.text, sent.place, { ...sent.extras, editTurn });
      else send(question.text, place, { badges: question.badges, editTurn, regenerate: true });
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
    older: state.before === undefined ? 'none' : older.loading ? 'loading' : 'more',
    loadOlder,
    wholeChat,
    olderLoaded: older.loaded,
    long: state.long === true,
    handover: state.handover,
    setHandover: (handover) => setState((current) => ({ ...current, handover })),
    retry,
    reset,
  };
}
