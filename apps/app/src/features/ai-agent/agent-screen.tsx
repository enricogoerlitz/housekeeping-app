import {
  loadPhotoFromAddress,
  useActiveHouseholdId,
  useAiChats,
  useAppView,
  useSelectionItems,
} from '@housekeeping/api';
import {
  addBadge,
  AGENT_LIMITS,
  agentSearchOf,
  answerToAnnounce,
  chatTitle,
  imageAddress,
  imageLink,
  insertSavedPrompt,
  longChat,
  withoutSlash,
  type AgentBadgeSlug,
  type AgentPlace,
  type AgentSearchSlug,
  type Id,
} from '@housekeeping/core';
import {
  afterSheetLeaves,
  Button,
  ComposerBar,
  READING_WIDTH,
  focusAfterChange,
  focusOnArrival,
  glassStyle,
  IconButton,
  KEYBOARD_HIDES,
  keyboardAwayFirst,
  LoadingLines,
  Menu,
  openKeyboardNow,
  useChatScroll,
  useDropAndPaste,
  useFinePointer,
  useTheme,
  useToastAvoid,
  Screen,
  ScreenHeader,
  Text,
  toast,
  useBottomInset,
  useBreakpoint,
  useChatKeyboard,
  useKeyboard,
  useKeptDraft,
  moveKeptDraft,
  WIDE_GUTTER,
} from '@housekeeping/ui';
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentRef,
} from 'react';
import { useIsFocused, useRouter } from 'expo-router';
import { Platform, View, type HostInstance, type TextInput, type ViewStyle } from 'react-native';

import { FAB_RIGHT_WIDE, FAB_SIZE, SelectionFab } from '@/features/selection/selection-fab';
import { agentInBar } from '@/features/shell/nav-items';
import { useOnlineOnly } from '@/features/shell/offline';
import { useAddressedId } from '@/lib/addressed';
import { copyText } from '@/lib/clipboard';
import { features } from '@/lib/features';
import { shareTarget } from '@/lib/share';
import { usePromptDictation } from '@/lib/use-prompt-dictation';
import { useOriginBack, usePageParams, usePressSection } from '@/lib/url-state';

import {
  ATTACHMENTS_TOO_LARGE,
  prepareAttachment,
  previewOf,
  type PickedAttachment,
} from './agent-attachments';
import { clearDraftPhoto } from './agent-draft-photo';
import { ContinuedLink, ContinueHint, HandoverCard, useHandover } from './agent-handover';
import { AgentInput } from './agent-input';
import { AgentOpenHost } from './agent-open';
import type { OpenTarget } from './agent-open-context';
import { AgentMessages } from './agent-messages';
import { AgentSearchResult } from './agent-search-result';
import { AgentSearchStart, AgentStart } from './agent-start';
import { useAttachmentPreview, useLocalCopies } from './attachment-preview';
import { surveyReplyLine, surveyReplySent } from './survey-reply';
import { chatText } from './chat-export';
import { HistorySheet } from './history-sheet';
import { SavedPromptsSheet, type PromptsStart } from './saved-prompts-sheet';
import { SearchIndexLine } from './search-index';
import { ToBottomButton } from './to-bottom-button';
import { useAgentChat } from './use-agent-chat';
import { useChatSearches } from './use-chat-searches';

// Spec 0066 "KI-Agent" (ADR-0018), since spec 0067 the one household agent: its own page — a tab
// in "KI zuerst", otherwise from ⊞ → "Agent" or ✨ of "Restaurants" and "Aktivitäten" (with the
// badge "Ausgehen"). Online only: offline it shows "Verlauf" from the cache and the input is off.

const OFFLINE_AGENT_HINT = 'Offline – für den Agent brauchst du Netz';
/**
 * Spec 0075, decision 11: header, messages, cards and the input stand in one column as wide as a
 * line of an answer, so all of them share both edges; a carousel or a table scrolls inside it.
 */
const CHAT_WIDTH = READING_WIDTH + 2 * WIDE_GUTTER;
/** Below this the header's two named buttons no longer fit beside the title. */
const NARROW_CHAT = 560;
/**
 * Spec 0069, REQ-003 (Enrico 01.12.): no place chip, no device location; the person names the place
 * in her message. The request still carries a place (2026.11.7's contract), one without
 * coordinates, which the context reads as "none sent".
 */
const NO_PLACE: AgentPlace = { source: 'device', label: 'Ohne Ort', radius: 'walk' };
/**
 * Spec 0075, AC-079: the "Auswahl" stands above the floating field and above the place of "Nach
 * unten" (60 px over the field, `ToBottomButton`), so it never covers send, microphone or that
 * button and does not move when that one comes and goes. The bar keeps 8 px below the field.
 */
const ABOVE_FIELD = 8 + 60 + 12;

/**
 * Where the "Auswahl" stands in the chat: at its usual place while the chat's column leaves room
 * beside it (wide screens), otherwise above the field. `chatWidth` is 0 on phones.
 */
function selectionFabBottom(chatWidth: number, fieldHeight: number): number | undefined {
  const besideField = (chatWidth - READING_WIDTH) / 2;
  return besideField >= FAB_RIGHT_WIDE + FAB_SIZE + 12 ? undefined : fieldHeight + ABOVE_FIELD;
}

/**
 * Spec 0175, AC-009 (S6-08): an inserted prompt shows its end, where the cursor stands; the field
 * keeps its scroll while it grows, so it showed the start.
 */
function showEnd(field: unknown) {
  if (typeof HTMLTextAreaElement === 'undefined' || !(field instanceof HTMLTextAreaElement)) return;
  field.setSelectionRange(field.value.length, field.value.length);
  field.scrollTop = field.scrollHeight;
}

/** The greeting fading as the field grows over it (spec 0168, AC-009). */
const FADE = (
  Platform.OS === 'web' ? { transitionProperty: 'opacity', transitionDuration: '150ms' } : null
) as ViewStyle | null;

/** The kept draft of a chat's field (spec 0203, REQ-010). */
const draftKey = (chatId: Id | undefined) => `ki-agent:${chatId ?? 'neu'}`;

const isPhoto = (file: File | undefined) => file?.type.startsWith('image/') === true;

/**
 * Spec 0075, AC-021: a link to a chat of another own household switches to that one, like the links
 * to entries. Each household has its own page of the agent; a person who changes the household
 * herself leaves its chat, and the old address must not send her back.
 */
export function AgentScreen() {
  const { params, replace } = usePageParams('ki-agent');
  const chats = useAiChats();
  const household = useActiveHouseholdId();
  const [before, setBefore] = useState(household);
  const [left, setLeft] = useState<Id | undefined>();
  if (before !== household) {
    setBefore(household);
    setLeft(chats.some((entry) => entry.id === params.chat) ? undefined : params.chat);
  }
  const leaving = left !== undefined && left === params.chat;
  useEffect(() => {
    if (leaving) replace({ chat: undefined });
  }, [leaving, replace]);
  const chatId = leaving ? undefined : params.chat;
  const switching = useAddressedId('aiChats', chatId) === 'switching';
  return <AgentPage key={household} chatId={switching ? undefined : chatId} />;
}

function AgentPage(props: { chatId: Id | undefined }) {
  const address = usePageParams('ki-agent');
  const { params } = address;
  const view = useAppView();
  const origin = useOriginBack(
    params.von,
    'verwalten',
    params.aus === 'aktivitaeten'
      ? { label: 'Erleben', href: '/erleben?ansicht=aktivitaeten' }
      : undefined,
  );
  // Where the agent is a tab of its own: no "Zurück" unless a page sent it here.
  const sentHere = params.von !== undefined || params.aus !== undefined;
  const showBack = !agentInBar(view) || sentHere;
  const pressSection = usePressSection();
  const { isPhone } = useBreakpoint();
  // Spec 0069, REQ-001 (AC-034, AC-002): on phones a focus view without the tab bar; ✕ leads back
  // where it came from, opened from the tab bar to the page shown last (Enrico 01.12.), without one
  // to the overview.
  const router = useRouter();
  const close = showBack
    ? origin.back
    : () => (router.canGoBack() ? router.back() : pressSection('uebersicht'));
  const theme = useTheme();
  const finePointer = useFinePointer();
  const keyboard = useKeyboard();
  const bottom = useBottomInset(10);
  const online = useOnlineOnly();
  const chats = useAiChats();
  // Spec 0224, REQ-002: the page itself goes on in another chat (the new one got its id, or the
  // handover made one): what stands in the field goes along.
  const goOnIn = (to: Id) => {
    moveKeptDraft(draftKey(props.chatId), draftKey(to));
    address.replace({ chat: to });
  };
  const chat = useAgentChat(props.chatId, goOnIn);
  // Until the server names a new chat, the title it will give it: else the header grows a line
  // later and moves the message just sent.
  const first = chat.chatId === undefined ? chat.turns[0]?.text : undefined;
  const title =
    chats.find((entry) => entry.id === chat.chatId)?.title ??
    chat.title ??
    (first ? chatTitle(first) : undefined);

  const [opened, setOpened] = useState<OpenTarget | undefined>();
  // Beside an entry the chat can be as narrow as a phone; its header then uses the phone's icons.
  const [chatWidth, setChatWidth] = useState(0);
  const narrow = isPhone || (chatWidth > 0 && chatWidth < NARROW_CHAT);
  // Spec 0203, REQ-010 (T12-05): what was typed and not sent stays for its chat when the agent
  // closes (✕, Zurück) and opens again, like a comment (spec 0187, REQ-001); gone with sign-out.
  const [text, setText] = useKeptDraft(draftKey(props.chatId));
  // Spec 0101: the window of the saved prompts, from "+" or from a message.
  const [prompts, setPrompts] = useState<PromptsStart | undefined>();
  // Spec 0075, REQ-008: a command stays for its chat until it is removed: what the person chose
  // here, else what her last message of the chat went with.
  const [chosen, setBadges] = useState<AgentBadgeSlug[] | undefined>();
  const badges = chosen ?? chat.turns.findLast((turn) => turn.role === 'user')?.badges ?? [];
  // Spec 0075, REQ-018: "im neuen Chat weitermachen" takes the command and what stands in the field.
  const handing = useHandover(chat.chatId, (made) => {
    setBadges(badges);
    setOpened(undefined);
    goOnIn(made);
  });
  /** No message goes: the agent answers, or the handover is being written. */
  const occupied = chat.busy || handing.running;
  const [chatOfBadges, setChatOfBadges] = useState(chat.chatId);
  if (chatOfBadges !== chat.chatId) {
    setChatOfBadges(chat.chatId);
    // Not when the new chat only gets its id.
    if (chatOfBadges !== undefined && chat.chatId !== handing.made) setBadges(undefined);
  }
  // Spec 0069, REQ-005: the text goes to the app's web search, not to the agent.
  const searches = useChatSearches(chat);
  const [searchCommand, setSearchCommand] = useState<AgentSearchSlug | undefined>();
  const [attachments, setAttachments] = useState<PickedAttachment[]>([]);
  // Preview feedback 28.11.: the turn of the person's message being edited (ChatGPT's way).
  const [editing, setEditing] = useState<number | undefined>();
  // Files still being prepared: "Senden" waits for all of them (spec 0075, AC-009).
  const [preparingCount, setPreparingCount] = useState(0);
  const preparing = preparingCount > 0;
  const [oneMore, setOneMore] = useState(false);
  const [attachError, setAttachError] = useState<string | undefined>();
  const end = useRef<HostInstance>(null);
  const field = useRef<HostInstance>(null);
  const input = useRef<ComponentRef<typeof TextInput> | null>(null);
  // The field floats without a bar of its own: a note stands above it.
  useToastAvoid(field);

  // ✨ of "Restaurants" and "Aktivitäten" hand over "Ausgehen" (spec 0067, ADR-0020): set once
  // (adjusted in render), then the address forgets it.
  const handed = params.badge;
  const [taken, setTaken] = useState<AgentBadgeSlug | undefined>();
  if (handed !== taken) {
    setTaken(handed);
    if (handed) setBadges(addBadge(badges, handed));
  }
  const { replace } = address;
  useEffect(() => {
    if (handed) replace({ badge: undefined });
  }, [handed, replace]);

  const turns = chat.turns;
  const lastTurn = turns[turns.length - 1];
  // Spec 0069, AC-030 (like ChatGPT and Gemini): after sending, the question goes to the top and
  // the answer grows below it; the view does not follow line by line. A chat from "Verlauf" opens
  // at its end. "Nach unten" shows when the end is out of view (REQ-015).
  const chatScroll = useChatScroll(end, chat.loadOlder);
  const exchange = useRef<HostInstance>(null);
  const pinned = useRef<string | undefined>(undefined);
  const question = turns[turns.length - 2];
  const live = lastTurn !== undefined && lastTurn.loaded !== true;
  const { pin, isPinned, toBottom, atBottom, keepPlace, shiftBy } = chatScroll;
  // Spec 0069, AC-037: older messages came in above, what is in view stays.
  const { olderLoaded } = chat;
  useLayoutEffect(() => {
    if (olderLoaded > 0) keepPlace();
  }, [olderLoaded, keepPlace]);
  useEffect(() => {
    if (!lastTurn) return;
    if (lastTurn.loaded) {
      toBottom(false);
      return;
    }
    if (question?.role !== 'user' || lastTurn.role !== 'assistant') return;
    if (pinned.current === question.key) return;
    pinned.current = question.key;
    // After the room below the question is laid out.
    requestAnimationFrame(() => pin(exchange.current));
  }, [lastTurn, question, pin, toBottom]);
  const newestSearch = searches.entries[searches.entries.length - 1];
  const searchIsLast =
    newestSearch !== undefined && newestSearch.after === turns[turns.length - 1]?.key;
  const newestSearchId = newestSearch?.id;
  useEffect(() => {
    if (newestSearchId) requestAnimationFrame(() => pin(exchange.current));
  }, [newestSearchId, pin]);
  // The keyboard opening, or the field growing over the chat (spec 0075, REQ-010), keeps the end in
  // view when the chat stood there (UI review 27.11.).
  const [fieldHeight, setFieldHeight] = useState(0);
  // Spec 0069, AC-076: with the cursor in a survey the page shows that field (`reveal`), not its end,
  // and the field below the chat makes room for it without changing its size.
  const [inSurvey, setInSurvey] = useState(false);
  const keepEnd = useEffectEvent(() => {
    if (atBottom && !inSurvey) toBottom(false);
  });
  useEffect(() => {
    if (keyboard.open) keepEnd();
  }, [keyboard.open]);
  // Sending takes photos out of the field: that must not undo the pinned question (AC-014).
  const fieldChanged = useEffectEvent(() => {
    if (!isPinned()) keepEnd();
  });
  useLayoutEffect(() => {
    if (fieldHeight > 0) fieldChanged();
  }, [fieldHeight]);
  // A photo taken for a draft lives only while the page is open.
  useEffect(() => clearDraftPhoto, []);

  const clearInput = () => {
    // Spec 0069, REQ-023: on a phone sending puts the keyboard away; with a mouse the cursor stays.
    if (!finePointer) input.current?.blur();
    setText('');
    setAttachments([]);
    setOneMore(false);
    setAttachError(undefined);
    setEditing(undefined);
  };

  /**
   * Spec 0185, REQ-002: on a phone the keyboard goes first and what the tap changes renders once its
   * glides run; with a mouse the cursor stays (spec 0069, REQ-023).
   */
  const awayFirst = (change: () => void) => {
    if (finePointer) change();
    else keyboardAwayFirst(change);
  };

  const send = (message: string) => {
    const trimmed = message.trim();
    if ((!trimmed && attachments.length === 0) || occupied || preparing) return;
    if (online.disabled || trimmed.length > AGENT_LIMITS.message) return;
    const extras = {
      badges,
      attachments: attachments.map((entry) => entry.attachment),
      previews: attachments.map(previewOf),
      searches: searches.notes(editing !== undefined || lastTurn?.status !== 'done'),
      ...(editing !== undefined ? { editTurn: editing } : {}),
    };
    const edited = editing !== undefined ? turns[editing] : undefined;
    const sent =
      editing !== undefined && edited
        ? surveyReplySent(turns[editing - 1], edited.text, trimmed)
        : trimmed;
    // Spec 0185, REQ-002 (S10-01): on a phone the keyboard goes first, then the chat renders the
    // message; rendered in the tap, the field stood over an empty area and then jumped.
    awayFirst(() => {
      chat.send(sent, NO_PLACE, extras);
      clearInput();
    });
  };
  // REQ-027: the answers of a survey; what stands in the field meanwhile stays there.
  const answerSurvey = (message: string) => {
    chat.send(message, NO_PLACE, { badges });
    // The button is gone with the survey: the cursor goes where the next message is written.
    if (finePointer) input.current?.focus();
  };
  /** The composer's text: to the agent, or with a search command to the web search (AC-008). */
  const submit = () => {
    if (!searchCommand) {
      send(text);
      return;
    }
    if (!text.trim() || occupied || online.disabled) return;
    awayFirst(() => {
      searches.start(searchCommand, text);
      setSearchCommand(undefined);
      setText('');
    });
  };
  // Spec 0068: "Senden" while dictating stops, waits for the last words and sends them along.
  const dictation = usePromptDictation({
    value: text,
    onChangeText: setText,
    onSend: submit,
  });

  // Review 03.12.: a hint goes to the agent, a search without it: one excludes the other, the newer
  // choice wins.
  const chooseBadges = (next: AgentBadgeSlug[]) => {
    setBadges(next);
    if (next.length > 0) setSearchCommand(undefined);
  };
  const chooseSearch = (slug: AgentSearchSlug | undefined) => {
    setSearchCommand(slug);
    if (slug) setBadges([]);
  };

  /**
   * A suggestion's tap writes into the field. With the cursor there already it stays (AC-090): the
   * hidden field of `focusAfterChange` would take it for a moment, and iOS let the keyboard go down
   * and up again.
   */
  const intoField = (change: () => void) => {
    if (input.current?.isFocused()) change();
    else focusAfterChange(change, () => input.current);
  };
  // AC-005: the badge and the cursor behind it in one tap, so iOS opens the keyboard too. A "/re"
  // typed meanwhile goes as in the slash menu (AC-006, click-through of step A).
  const pickBadge = (slug: AgentBadgeSlug) =>
    intoField(() => {
      chooseBadges(addBadge(badges, slug));
      setText((current) => withoutSlash(current, current.length).text);
    });
  // Spec 0075, AC-087: the search and the cursor behind it in one tap, so iOS opens the keyboard
  // too. A "/re" typed meanwhile goes as in the slash menu (spec 0067, AC-006).
  const pickSearch = (slug: AgentSearchSlug) =>
    intoField(() => {
      chooseSearch(slug);
      setText((current) => withoutSlash(current, current.length).text);
    });

  // Several files of one drop are prepared at once; each takes the newest list when it is ready.
  const attachmentsNow = useRef(attachments);
  useEffect(() => {
    attachmentsNow.current = attachments;
  }, [attachments]);
  /** Files on their way into the list; they count for the limit too. */
  const waitingFiles = useRef(0);
  // One after the other: ten photos of 24 MP decoded at once are more than an iPhone has room for,
  // and they keep the order of the pages.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const addFiles = (files: readonly File[]) => {
    const room = AGENT_LIMITS.attachments - attachmentsNow.current.length - waitingFiles.current;
    const taken = files.slice(0, Math.max(0, room));
    const left = files.length - taken.length;
    setAttachError(
      left > 0
        ? `Höchstens ${AGENT_LIMITS.attachments} Anhänge – ${left} nicht übernommen`
        : undefined,
    );
    waitingFiles.current += taken.length;
    setPreparingCount((count) => count + taken.length);
    for (const file of taken) {
      queue.current = queue.current.then(async () => {
        try {
          const picked = await prepareAttachment(file);
          if (leftPage.current) return URL.revokeObjectURL(picked.previewUri);
          // Read afterwards: one removed meanwhile stays gone (AC-008).
          const next = [...attachmentsNow.current, picked];
          const total = next.reduce((sum, entry) => sum + entry.attachment.dataUrl.length, 0);
          if (total > AGENT_LIMITS.attachmentChars) {
            URL.revokeObjectURL(picked.previewUri);
            throw new Error(ATTACHMENTS_TOO_LARGE);
          }
          attachmentsNow.current = next;
          setAttachments(next);
        } catch (cause) {
          setAttachError(cause instanceof Error ? cause.message : String(cause));
        }
        waitingFiles.current -= 1;
        setPreparingCount((count) => count - 1);
      });
    }
  };

  // Spec 0069, REQ-013: an image address (pasted, or an image dragged out of a web page) goes as
  // the image; the server loads it like the photo window does. Any other link stays text and is
  // never loaded: a one-time link would be used up.
  const addToText = (addition: string) =>
    setText((current) => [current.trim(), addition].filter(Boolean).join(' '));
  const takeImageLink = (address: string, from: 'drop' | 'image' | 'paste') => {
    const url = from === 'image' ? imageAddress(address) : imageLink(address);
    if (!url) {
      // Not left to the browser, which would open the link instead of the chat.
      if (from === 'paste' || !/^https?:\/\/\S+$/i.test(address)) return false;
      addToText(address);
      return true;
    }
    setPreparingCount((count) => count + 1);
    loadPhotoFromAddress(url).then(
      (image) => {
        setPreparingCount((count) => count - 1);
        addFiles([new File([image], 'Bild.jpg', { type: image.type || 'image/jpeg' })]);
      },
      (cause: unknown) => {
        setPreparingCount((count) => count - 1);
        // A dropped link that is no image is just a link: it goes into the text.
        if (from !== 'paste') addToText(url);
        else setAttachError(cause instanceof Error ? cause.message : String(cause));
      },
    );
    return true;
  };
  // Spec 0069, REQ-013: files dropped onto or pasted into the chat become attachments, like "+".
  const dragging = useDropAndPaste(!online.disabled && params.fenster === undefined, {
    onFiles: addFiles,
    onText: takeImageLink,
  });

  /**
   * Spec 0210, AC-012 (K13-05): out of a chat (`back`) the new one is a history entry like a
   * window, so Back returns to the chat before; otherwise the address changes in place.
   */
  const newChat = ({ back = false }: { back?: boolean } = {}) => {
    chat.reset();
    clearInput();
    searches.clear();
    setSearchCommand(undefined);
    // Spec 0075, AC-029: what was opened belongs to the old chat.
    setOpened(undefined);
    setBadges(undefined);
    clearDraftPhoto();
    if (back) address.open({ chat: undefined });
    else address.replace({ chat: undefined });
  };
  // Spec 0107, REQ-003: "Neuer Chat" puts the cursor into the field within the tap, so iOS opens
  // the keyboard too.
  const startNewChat = () =>
    focusAfterChange(
      () => newChat({ back: chat.chatId !== undefined }),
      () => input.current,
    );
  const openChat = (chatId: Id) => {
    address.replace({ chat: chatId });
    if (chatId !== chat.chatId) setBadges(undefined);
  };
  const inChat = chat.chatId !== undefined || turns.length > 0 || searches.entries.length > 0;
  const selection = useSelectionItems();
  const selectionOverChat =
    selection.length > 0 && selectionFabBottom(isPhone ? 0 : chatWidth, fieldHeight) !== undefined;
  // Spec 0117, REQ-012: whenever the page opens with a new, empty chat (tab, menu, link, back),
  // the field takes the cursor – with a mouse or a trackpad only (spec 0121, `focusOnArrival`).
  // Not when a chat empties while the page stays (spec 0107, REQ-003).
  const shown = useIsFocused();
  const fresh = !inChat && chat.load.status === 'idle' && !online.disabled;
  const [wasShown, setWasShown] = useState(false);
  const [arrivals, setArrivals] = useState(0);
  if (shown !== wasShown) {
    setWasShown(shown);
    if (shown && fresh) setArrivals(arrivals + 1);
  }
  useEffect(() => {
    if (arrivals > 0) focusOnArrival(input.current);
  }, [arrivals]);
  // Spec 0075, AC-086/AC-087: the searches right above the field of a new chat, until one of them
  // or a topic stands in the field (nothing twice); with files the message goes to the agent.
  const startSearches =
    features.aiRecipes &&
    !inChat &&
    chat.load.status === 'idle' &&
    searchCommand === undefined &&
    badges.length === 0 &&
    attachments.length === 0;
  // Spec 0185, REQ-002 (S10-02): with the keyboard up it goes first, the window after.
  const openHistory = () => awayFirst(() => address.open({ fenster: 'verlauf' }));
  // Spec 0075, AC-019: ⋯ · Neuer Chat · Verlauf · ✕.
  const right = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      {turns.length > 0 ? (
        // Spec 0069, REQ-007 (AC-011): the whole chat as Markdown; spec 0075, REQ-012: its address.
        <Menu<'markdown' | 'share'>
          trigger="icon"
          icon="ellipsis"
          label="Mehr"
          accessibilityLabel="Mehr zum Chat"
          options={[
            { value: 'markdown', label: 'Als Markdown kopieren' },
            ...(chat.chatId ? [{ value: 'share' as const, label: 'Teilen' }] : []),
          ]}
          onChange={(action) => {
            if (action === 'share') {
              // Within the tap: the browser asks for that.
              if (chat.chatId) void shareTarget({ kind: 'chat', id: chat.chatId });
              return;
            }
            // With older messages not shown yet the whole chat is loaded for it (REQ-028).
            const markdown =
              chat.older === 'none'
                ? chatText(title, turns)
                : chat.wholeChat().then((whole) => chatText(title, whole));
            void copyText(markdown).then((done) =>
              toast.show({ message: done ? 'Chat kopiert' : 'Kopieren hat nicht geklappt.' }),
            );
          }}
          testID="agent-more"
        />
      ) : null}
      {inChat ? (
        narrow ? (
          <IconButton
            icon="message-square-plus"
            label="Neuer Chat"
            onPress={startNewChat}
            testID="agent-new"
          />
        ) : (
          <Button
            label="Neuer Chat"
            icon="message-square-plus"
            size="sm"
            variant="secondary"
            onPress={startNewChat}
            testID="agent-new"
          />
        )
      ) : null}
      {narrow ? (
        <IconButton
          icon="history"
          label="Verlauf"
          // Spec 0185 (S10-02): a finger leaves the cursor in the field; `openHistory` sends the
          // keyboard away first. Taking the focus itself, the button let the window render in the tap.
          keepsField
          onPress={openHistory}
          testID="agent-history-open"
        />
      ) : (
        <Button
          label="Verlauf"
          icon="history"
          size="sm"
          variant="secondary"
          keepsField
          onPress={openHistory}
          testID="agent-history-open"
        />
      )}
      {isPhone ? (
        <IconButton icon="x" label="Schließen" onPress={close} testID="agent-close" />
      ) : null}
    </View>
  );
  const header = (
    <>
      <ScreenHeader
        title="KI-Agent"
        subtitle={
          inChat
            ? (title ?? (chat.load.status === 'loading' ? 'Wird geladen …' : undefined))
            : undefined
        }
        subtitleStays
        {...(showBack && !isPhone ? origin.header : null)}
        right={right}
        testID="agent-title"
      />
      <SearchIndexLine />
    </>
  );

  // Long-press on a message of the person, or ✎ under the last one: back into the input; sending
  // replaces it and what followed (preview feedback 28.11.).
  const startEdit = (index: number) => {
    const turn = turns[index];
    if (!turn || turn.role !== 'user' || chat.busy) return;
    focusAfterChange(
      () => {
        setEditing(index);
        // Spec 0075, AC-062: an answer to a survey as its bubble shows it.
        setText(surveyReplyLine(turns[index - 1], turn.text) ?? turn.text);
        setBadges(turn.badges ?? []);
        setAttachments([]);
      },
      () => input.current,
    );
  };
  const attachmentPreview = useAttachmentPreview();
  const leftPage = useLocalCopies([
    ...attachments.map((entry) => entry.previewUri),
    ...turns.flatMap((turn) => turn.previews?.map((preview) => preview.uri) ?? []),
  ]);
  useChatKeyboard({ anchor: end, field, open: keyboard.open });

  const disabled = online.disabled;
  const atLimit =
    (chats.find((entry) => entry.id === chat.chatId)?.responseIds.length ?? 0) >=
    AGENT_LIMITS.turns;
  const long =
    chat.long ||
    longChat(
      turns.length,
      turns.reduce((sum, turn) => sum + turn.text.length, 0),
      turns.reduce((sum, turn) => sum + (turn.attachments ?? 0), 0),
    );
  // Preview feedback 28.11.: typing goes on while the agent answers; sending waits for its end
  // (the button is "Antwort anhalten" until then), as in ChatGPT and Gemini.
  const editable = !disabled && !atLimit;
  const tooLong = text.trim().length > AGENT_LIMITS.message;
  const ready =
    (text.trim() !== '' || (attachments.length > 0 && !searchCommand) || dictation.pending) &&
    !tooLong;
  // The chat runs under the floating field (REQ-010): its hints stand on glass of their own.
  const hasHints =
    disabled ||
    atLimit ||
    long ||
    editing !== undefined ||
    dragging ||
    tooLong ||
    attachError !== undefined ||
    dictation.error !== undefined;
  // Spec 0185, AC-011 (S10-11): a hint coming or going above the field moves the chat by as much
  // (with the gap above it), so the buttons of a draft card right above the field stay free. At its
  // end the chat keeps its end anyway (`fieldChanged`).
  const [hintsHeight, setHintsHeight] = useState(0);
  if (!hasHints && hintsHeight !== 0) setHintsHeight(0);
  const hintsRoom = hintsHeight > 0 ? hintsHeight + 8 : 0;
  const hintsBefore = useRef(hintsRoom);
  useLayoutEffect(() => {
    const delta = hintsRoom - hintsBefore.current;
    hintsBefore.current = hintsRoom;
    if (delta !== 0 && !atBottom && !isPinned()) shiftBy(delta);
  }, [hintsRoom, atBottom, isPinned, shiftBy]);
  // Spec 0069 (Gemini): on wide screens the field floats with room below it.
  // Enrico 01.12.: on phones as far from the edge as the tab bar's icons, clear of the rounded
  // corners of the installed app (the safe area and its gap, `useBottomInset`).
  const edgeBelow = isPhone ? bottom + 4 : 16;
  const composer = (
    <ComposerBar testID="agent-composer" dense floating>
      <View
        ref={field}
        testID="agent-composer-field"
        pointerEvents={inSurvey && keyboard.open ? 'none' : 'box-none'}
        onLayout={(event) => setFieldHeight(event.nativeEvent.layout.height)}
        style={{
          width: '100%',
          maxWidth: READING_WIDTH,
          alignSelf: 'center',
          gap: 8,
          opacity: inSurvey && keyboard.open ? 0 : 1,
        }}
      >
        <ToBottomButton
          shown={turns.length > 0 && !chatScroll.atBottom}
          onPress={() => chatScroll.toBottom()}
        />
        {hasHints ? (
          <View
            onLayout={(event) => setHintsHeight(Math.round(event.nativeEvent.layout.height))}
            style={{
              gap: 8,
              paddingVertical: 8,
              paddingHorizontal: 12,
              borderRadius: theme.shape.radius.control,
              ...glassStyle(theme.colors.surface),
            }}
          >
            {disabled ? (
              <Text variant="small" color="warn" testID="agent-offline-hint">
                {online.hint?.startsWith('Offline') === false ? online.hint : OFFLINE_AGENT_HINT}
              </Text>
            ) : null}
            {(atLimit || long) && !disabled ? (
              // REQ-015, decision 8: a chat of many or long messages; a new one answers faster and
              // costs less.
              <ContinueHint full={atLimit} handing={handing} answering={chat.busy} />
            ) : null}
            {editing !== undefined ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text variant="small" color="muted" style={{ flex: 1 }} testID="agent-editing">
                  Nachricht bearbeiten – die Antworten danach werden ersetzt
                </Text>
                <Button
                  label="Abbrechen"
                  variant="link"
                  quiet
                  size="sm"
                  onPress={() => {
                    clearInput();
                    setBadges(undefined);
                  }}
                  testID="agent-edit-cancel"
                />
              </View>
            ) : null}
            {dragging ? (
              <View
                testID="agent-drop-hint"
                style={{
                  borderWidth: 2,
                  borderStyle: 'dashed',
                  borderColor: theme.colors.accent,
                  borderRadius: theme.shape.radius.control,
                  paddingVertical: 14,
                  alignItems: 'center',
                }}
              >
                <Text variant="smallStrong">Zum Anhängen loslassen – Fotos oder PDF</Text>
              </View>
            ) : null}
            {tooLong ? (
              <Text variant="small" color="warn" testID="agent-too-long">
                {`Höchstens ${AGENT_LIMITS.message.toLocaleString('de-DE')} Zeichen`}
              </Text>
            ) : null}
            {attachError ? (
              <Text variant="small" color="warn" testID="agent-attach-error">
                {attachError}
              </Text>
            ) : null}
            {dictation.error ? (
              // Spec 0175, AC-010 (S6-09): the microphone's hint with the others, above the field.
              <Text variant="small" color="warn" testID="agent-input-mic-error">
                {dictation.error}
              </Text>
            ) : null}
          </View>
        ) : null}
        {startSearches ? <AgentSearchStart onPick={pickSearch} disabled={!editable} /> : null}
        <View>
          {/* Spec 0185, AC-012 (S10-10): below the field the page's ground, so no chat text runs
              on in the strip under it; the field itself stays glass over the chat. */}
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: '100%',
              bottom: -(edgeBelow + 8),
              left: -(isPhone ? theme.shape.gutter : WIDE_GUTTER),
              right: -(isPhone ? theme.shape.gutter : WIDE_GUTTER),
              backgroundColor: theme.colors.bg,
            }}
          />
          <AgentInput
            text={text}
            onChangeText={(value) => {
              // Spec 0069, AC-027: a longer text stays as pasted; the hint says so, sending waits.
              setText(value);
              if (attachError) setAttachError(undefined);
            }}
            badges={badges}
            onBadges={chooseBadges}
            search={searchCommand}
            onSearch={chooseSearch}
            attachments={attachments}
            onRemoveAttachment={(key) =>
              setAttachments((current) => current.filter((entry) => entry.key !== key))
            }
            onPreview={attachmentPreview.open}
            onPickFiles={(files) => {
              addFiles(files);
              setOneMore(!finePointer && files.length === 1 && isPhoto(files[0]));
            }}
            oneMore={oneMore && attachments.length < AGENT_LIMITS.attachments}
            preparing={preparing}
            // Spec 0168, AC-004 (TS-04): on a phone the keyboard goes with this tap, so the window
            // opens for the closed keyboard in one movement. Spec 0185, REQ-002 (S10-02): the keyboard
            // first, the window once the field and the chat sink with it.
            onPrompts={() => awayFirst(() => setPrompts({ kind: 'list' }))}
            attachHint={disabled ? OFFLINE_AGENT_HINT : undefined}
            dictation={dictation}
            // Spec 0175, AC-010 (S6-09): with hints above it and the keyboard up, the field stays
            // short enough to leave the composer under the title.
            growLines={isPhone && keyboard.open && hasHints ? 4 : 7}
            editable={editable}
            typing={!atLimit}
            placeholder={
              searchCommand
                ? agentSearchOf(searchCommand).placeholder
                : inChat
                  ? 'Nachfragen …'
                  : 'Nachricht'
            }
            onSubmit={dictation.send}
            inputRef={input}
            trailing={
              chat.busy ? (
                // Review 03.12.: ■ like the chat apps, quiet: stopping is no main action.
                <IconButton
                  icon="square"
                  iconFilled
                  label="Antwort anhalten"
                  variant="soft"
                  onPress={chat.stop}
                  testID="agent-stop"
                />
              ) : (
                <IconButton
                  icon={searchCommand ? 'search' : 'send'}
                  label={searchCommand ? 'Suchen' : 'Senden'}
                  variant="filled"
                  disabled={disabled || preparing || atLimit || handing.running || !ready}
                  hint={disabled ? OFFLINE_AGENT_HINT : undefined}
                  onPress={dictation.send}
                  testID="agent-send"
                />
              )
            }
          />
        </View>
        {/* Spec 0168, AC-015 (TS-15): the edge below goes and comes in the same task as the page
            takes the keyboard, like the tab bar (spec 0117, REQ-011 marked it as room to come):
            gone with the tap, the field dropped by it before the keyboard came. */}
        {Platform.OS === 'web' || !keyboard.open || keyboard.expected ? (
          <View {...KEYBOARD_HIDES} style={{ height: edgeBelow, marginTop: -8 }} />
        ) : null}
      </View>
    </ComposerBar>
  );

  return (
    <AgentOpenHost opened={opened} onOpened={setOpened} onChatWidth={setChatWidth}>
      <Screen
        testID="agent-screen"
        tone="essen"
        header={header}
        footer={composer}
        footerFloats
        clearFab={false}
        // Spec 0168, AC-007 (TS-07): a chat has the narrow header with and without keyboard; a new,
        // empty one keeps its big title, also while typing, instead of jumping between both.
        compactHeader={inChat}
        maxWidth={CHAT_WIDTH}
      >
        <View>
          {!inChat && chat.load.status === 'idle' ? (
            // Spec 0168, AC-009 (TS-09): a long text grows the field over the greeting; it fades
            // away whole instead of peeking out half under the field or the header.
            <View
              aria-hidden={chatScroll.overflows}
              pointerEvents={chatScroll.overflows ? 'none' : 'auto'}
              style={[{ opacity: chatScroll.overflows ? 0 : 1 }, FADE]}
            >
              <AgentStart onPick={pickBadge} disabled={!editable} />
            </View>
          ) : null}
          {chat.load.status === 'loading' ? (
            <LoadingLines label="Der Chat wird geladen …" testID="agent-loading" />
          ) : null}
          {chat.load.status === 'error' ? (
            <Text color="warn" testID="agent-load-error">
              {online.disabled ? 'Offline – den Chat lädst du mit Netz.' : chat.load.message}
            </Text>
          ) : null}
          {chat.older !== 'none' ? (
            // Spec 0069, REQ-028: scrolling up loads them too; the line keeps its height.
            <View
              style={{ height: 44, alignItems: 'center', justifyContent: 'center' }}
              testID="agent-older"
            >
              {chat.older === 'loading' ? (
                <Text variant="small" color="muted">
                  Ältere Nachrichten werden geladen …
                </Text>
              ) : (
                <Button
                  label="Ältere Nachrichten laden"
                  variant="link"
                  size="sm"
                  disabled={disabled}
                  hint={disabled ? OFFLINE_AGENT_HINT : undefined}
                  onPress={() => chat.loadOlder(chatScroll.whenStill)}
                  testID="agent-older-load"
                />
              )}
            </View>
          ) : null}
          {chat.handover ? (
            <HandoverCard
              key={chat.chatId}
              chat={chat}
              handover={chat.handover}
              onOpenChat={openChat}
            />
          ) : null}
          {/* A screen reader hears an answer once it is complete, not token by token (Spec 0194,
              REQ-011, Y11-18). Hidden: 1 px, no pointer. */}
          <View
            accessibilityLiveRegion="polite"
            pointerEvents="none"
            style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 }}
            testID="agent-live-answer"
          >
            <Text>{answerToAnnounce(turns) ?? ''}</Text>
          </View>
          <AgentMessages
            turns={turns}
            onExchange={(node) => {
              exchange.current = node;
            }}
            // AC-030: a short answer leaves room under it, so its question can stand at the top.
            roomBelow={live || searchIsLast ? chatScroll.room : 0}
            inserts={[
              ...turns.flatMap((turn, index) =>
                turn.continuedIn
                  ? [
                      {
                        key: `continued-${turn.key}`,
                        after: turn.key,
                        node: (
                          <ContinuedLink
                            chatId={turn.continuedIn}
                            onOpen={openChat}
                            testID={`agent-continued-${index}`}
                          />
                        ),
                      },
                    ]
                  : [],
              ),
              ...searches.entries.map((search, index) => ({
                key: search.id,
                after: search.after,
                node: (
                  <AgentSearchResult
                    search={search}
                    onFound={searches.onFound}
                    onTaken={searches.onTaken}
                    testID={`agent-search-${index}`}
                  />
                ),
              })),
            ]}
            onFollowUp={send}
            followUpsEnabled={!disabled && !occupied && !atLimit}
            onAnswer={answerSurvey}
            onSurveyTyping={setInSurvey}
            onOpenAttachment={attachmentPreview.open}
            onSaveAsPrompt={(message) => {
              // Spec 0117, REQ-001: the title takes the keyboard of this tap once the window stands.
              openKeyboardNow();
              setPrompts({ kind: 'form', text: message });
            }}
            onEdit={!disabled && !occupied && !atLimit ? startEdit : undefined}
            onRetry={
              !disabled && !occupied && !atLimit
                ? (index) => chat.retry(index, NO_PLACE)
                : undefined
            }
          />
          {attachmentPreview.viewer}
          <View ref={end} style={{ height: 1 }} />
          {/* Spec 0168, AC-011 (TS-11): the "Auswahl" floating above the field covers no message;
              the chat ends above it. Spec 0175, AC-006, AC-007: only below messages, and it goes
              with the keyboard as the button does, in the same task as the page height. */}
          {selectionOverChat && inChat ? (
            <View {...KEYBOARD_HIDES} style={{ height: FAB_SIZE + ABOVE_FIELD - 4 }} />
          ) : null}
        </View>
        {prompts ? (
          <SavedPromptsSheet
            start={prompts}
            onInsert={(prompt) => {
              // AC-003, AC-004: into the field, never sent; the cursor follows to its end. On a
              // phone within the tap, so iOS brings the keyboard (spec 0117, REQ-004).
              const insert = () => {
                setText((current) => insertSavedPrompt(current, prompt));
                setPrompts(undefined);
              };
              if (finePointer) {
                insert();
                afterSheetLeaves(() => input.current?.focus());
              } else {
                focusAfterChange(insert, () => input.current);
                showEnd(input.current);
              }
            }}
            onClose={() => setPrompts(undefined)}
          />
        ) : null}
        {params.fenster === 'verlauf' ? (
          <HistorySheet
            activeChatId={chat.chatId}
            onOpen={(chatId) => {
              address.close({ fenster: undefined });
              openChat(chatId);
            }}
            onDeleted={(chatId) => {
              if (chatId === chat.chatId) newChat();
            }}
            onClose={() => address.close({ fenster: undefined })}
          />
        ) : null}
      </Screen>
      {/* Until the field is measured it would stand on it. */}
      {fieldHeight > 0 ? (
        <SelectionFab
          page="ki-agent"
          bottom={selectionFabBottom(isPhone ? 0 : chatWidth, fieldHeight)}
        />
      ) : null}
    </AgentOpenHost>
  );
}
