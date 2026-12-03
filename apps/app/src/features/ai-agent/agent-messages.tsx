import { AI_INTERRUPTED_MESSAGE } from '@housekeeping/api';
import { badgeLabel, stepLine, type AgentBlock, type AgentExtra } from '@housekeeping/core';
import {
  Button,
  Chip,
  IconButton,
  ProgressSteps,
  ScrollRow,
  Text,
  toast,
  useBreakpoint,
  useTextZoom,
  useTheme,
  openExternalLink,
} from '@housekeeping/ui';
import type { ReactNode } from 'react';
import type { HostInstance } from 'react-native';
import { View } from 'react-native';

import { copyText } from '@/lib/clipboard';

import { AnswerText } from './agent-answer-text';
import { AgentEntities } from './agent-entities';
import { AgentImageCard, AgentImagesRow } from './agent-image-cards';
import { AgentProposalCard } from './agent-proposal-card';
import { AgentRecipeChangeCard } from './agent-recipe-change-card';
import { AgentWeekFillCard } from './agent-week-fill-card';
import { AgentRecipeDraftCard } from './agent-recipe-draft-card';

import type { AttachmentPreview } from './agent-attachments';
import { SentAttachments } from './attachment-preview';
import { turnText } from './chat-export';
import type { ChatTurn } from './use-agent-chat';
import { PlaceCard, PlaceCardSkeleton } from './place-card';

// Spec 0066, REQ-005/REQ-006: the turns of a chat. The person's message is a bubble on the right;
// an answer shows its steps, its text, its cards as a carousel, its sources and follow-ups.

/** Spec 0069, AC-021: a long link breaks inside its line instead of widening the chat. */
const BREAK_ANYWHERE = { overflowWrap: 'anywhere', wordBreak: 'break-word' } as object;

/** Spec 0067: what went with the message besides its text, e.g. "/Rezepte · 1 Anhang". */
function sentWith(turn: ChatTurn): string | undefined {
  const parts = [
    ...(turn.badges ?? []).map((slug) => `/${badgeLabel(slug)}`),
    ...(turn.attachments
      ? [turn.attachments === 1 ? '1 Anhang' : `${turn.attachments} Anhänge`]
      : []),
  ];
  return parts.length > 0 ? parts.join(' · ') : undefined;
}

/**
 * Spec 0075, REQ-011: the buttons under a message are small — a 16 pt symbol, far enough apart
 * that their 44 pt to tap lie side by side.
 */
const MESSAGE_BUTTON = { size: 30, touchFrame: true, variant: 'plain' } as const;
const MESSAGE_BUTTONS = { flexDirection: 'row', gap: 14, marginHorizontal: -7 } as const;

/** Spec 0069, REQ-007: "Kopieren" of a whole message, its cards as a list of names. */
function CopyButton(props: { turn: ChatTurn; testID: string }) {
  return (
    <IconButton
      icon="copy"
      label="Kopieren"
      {...MESSAGE_BUTTON}
      onPress={() => {
        void copyText(turnText(props.turn)).then((done) =>
          toast.show({ message: done ? 'Kopiert' : 'Kopieren hat nicht geklappt.' }),
        );
      }}
      testID={props.testID}
    />
  );
}

function Bubble(props: { text: string; testID: string }) {
  const theme = useTheme();
  const zoom = useTextZoom();
  return (
    // Spec 0069, AC-025: the text can be marked and copied in parts (on the iPhone by a long
    // press, so editing is the pencil below); AC-021: long links break inside the bubble.
    <View
      testID={props.testID}
      style={{
        paddingVertical: 10,
        paddingHorizontal: 14,
        borderRadius: 18,
        borderBottomRightRadius: 4,
        backgroundColor: theme.colors.accent,
        maxWidth: '100%',
      }}
    >
      <Text variant="answer" color="onAccent" selectable style={[BREAK_ANYWHERE, zoom]}>
        {props.text}
      </Text>
    </View>
  );
}

const ON_THE_RIGHT = {
  alignSelf: 'flex-end',
  maxWidth: '85%',
  alignItems: 'flex-end',
  gap: 4,
} as const;

/** What the person searched without the agent (spec 0069, REQ-005), its command above it. */
export function SearchBubble(props: { command: string; text: string; testID: string }) {
  return (
    <View style={ON_THE_RIGHT}>
      <Text variant="caption" color="muted" testID={`${props.testID}-meta`}>
        {props.command}
      </Text>
      <Bubble text={props.text} testID={props.testID} />
    </View>
  );
}

function UserBubble(props: {
  turn: ChatTurn;
  onOpenAttachment: (preview: AttachmentPreview) => void;
  onEdit?: () => void;
  /** ✎ under the newest message of the person (Gemini's way); every one edits on a long press. */
  showEdit: boolean;
  testID: string;
}) {
  // With local copies the files show themselves; only a loaded chat says "1 Anhang".
  const meta = sentWith(
    props.turn.previews?.length ? { ...props.turn, attachments: 0 } : props.turn,
  );
  return (
    <View style={ON_THE_RIGHT}>
      {props.turn.previews?.length ? (
        <SentAttachments
          previews={props.turn.previews}
          onOpen={props.onOpenAttachment}
          testID={`${props.testID}-files`}
        />
      ) : null}
      {meta ? (
        <Text variant="caption" color="muted" testID={`${props.testID}-meta`}>
          {meta}
        </Text>
      ) : null}
      {props.turn.text ? (
        <Bubble text={props.turn.text} testID={props.testID} />
      ) : (
        <View testID={props.testID} />
      )}
      {props.turn.text ? (
        <View style={MESSAGE_BUTTONS}>
          <CopyButton turn={props.turn} testID={`${props.testID}-copy`} />
          {props.showEdit && props.onEdit ? (
            <IconButton
              icon="pencil"
              label="Nachricht bearbeiten"
              {...MESSAGE_BUTTON}
              onPress={props.onEdit}
              testID={`${props.testID}-edit`}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** Each block with its number among the blocks of its kind (for the test ids). */
function orderedBlocks(blocks: readonly AgentBlock[]): { block: AgentBlock; nth: number }[] {
  const seen: Record<string, number> = {};
  return blocks.map((block) => {
    const nth = seen[block.type] ?? 0;
    seen[block.type] = nth + 1;
    return { block, nth };
  });
}

const imagesOf = (turn: ChatTurn | undefined): string[] =>
  (turn?.previews ?? []).flatMap(({ kind, uri }) => (kind === 'image' ? [uri] : []));

/** The photos the agent counts: those of the question, else the last ones sent before it. */
const photosOf = (turns: readonly ChatTurn[]): string[] =>
  imagesOf(turns.findLast((turn) => imagesOf(turn).length > 0));

/** A proposal, a recipe draft, images or entities in the answer (spec 0067, step B). */
function AnswerExtra(props: {
  extra: AgentExtra;
  loaded: boolean;
  photos: readonly string[];
  alone: boolean;
  onMore?: () => void;
  testID: string;
}) {
  const { extra, testID: id } = props;
  switch (extra.kind) {
    case 'proposal':
      return (
        <AgentProposalCard
          proposal={extra.proposal}
          loaded={props.loaded}
          onMore={props.onMore}
          testID={id}
        />
      );
    case 'recipe_change':
      return <AgentRecipeChangeCard extra={extra} testID={id} />;
    case 'week_fill':
      return <AgentWeekFillCard extra={extra} loaded={props.loaded} testID={id} />;
    case 'recipe_draft':
      return (
        <AgentRecipeDraftCard
          extra={extra}
          loaded={props.loaded}
          photos={props.photos}
          alone={props.alone}
          testID={id}
        />
      );
    case 'image':
      return <AgentImageCard extra={extra} loaded={props.loaded} testID={id} />;
    case 'images':
      return <AgentImagesRow extra={extra} testID={id} />;
    case 'entities':
      return <AgentEntities extra={extra} testID={id} />;
  }
}

function Answer(props: {
  turn: ChatTurn;
  /** The local copies of the photos the question came with. */
  photos: readonly string[];
  onFollowUp: (text: string) => void;
  followUpsEnabled: boolean;
  /** ⟳, and "Nochmal senden" under an answer that was lost on its way (spec 0069, AC-024). */
  onRetry?: () => void;
  testID: string;
}) {
  const { turn, testID } = props;
  const { isPhone } = useBreakpoint();
  const theme = useTheme();
  const steps = turn.steps.map((step) => ({
    id: step.id,
    line: stepLine(step),
    details: step.details,
    running: turn.status === 'streaming' && step.status === 'running',
    // Search terms in quotes; a tool's filters and fields as they are (spec 0067, REQ-008).
    quoted: step.kind === 'web_search',
  }));
  const waiting = turn.status === 'streaming' && turn.text === '' && steps.length === 0;
  // AC-024: another person's answer runs in this chat; this one starts after it.
  const queued = turn.status === 'waiting';
  const ended = turn.status === 'done' || turn.status === 'stopped' || turn.status === 'error';
  return (
    <View testID={testID} style={{ gap: 12 }}>
      {/* Decision 22: from three steps on one row "4 Schritte", opened by a tap. */}
      <ProgressSteps
        steps={steps}
        runningLabel="läuft"
        summary={`${steps.length} Schritte`}
        testID={`${testID}-steps`}
      />
      {waiting ? (
        <Text variant="small" color="muted" testID={`${testID}-thinking`}>
          Denkt nach …
        </Text>
      ) : null}
      {queued ? (
        <Text variant="small" color="muted" testID={`${testID}-busy`}>
          Agent antwortet gerade … deine Nachricht geht danach.
        </Text>
      ) : null}
      {/* Spec 0069, REQ-026: text, cards and extras in the order the agent sent them. */}
      {orderedBlocks(turn.blocks).map(({ block, nth }, position) => {
        if (block.type === 'text') {
          return (
            <AnswerText
              key={`text-${position}`}
              text={block.text}
              streaming={turn.status === 'streaming'}
              testID={nth === 0 ? `${testID}-text` : `${testID}-text-${nth}`}
            />
          );
        }
        if (block.type === 'cards') {
          const id = nth === 0 ? testID : `${testID}-cards-${nth}`;
          return (
            <View key={`cards-${position}`} style={{ gap: 12 }}>
              {/* The carousel runs to the screen edge on phones; the first card stays in line with the text. */}
              <View style={isPhone ? { marginRight: -theme.shape.gutter } : null}>
                <ScrollRow
                  gap={10}
                  contentStyle={{
                    alignItems: 'stretch',
                    paddingRight: isPhone ? theme.shape.gutter : 0,
                  }}
                  testID={nth === 0 ? `${testID}-cards` : id}
                >
                  {block.cards.length > 0
                    ? block.cards.map((card) => (
                        <PlaceCard
                          key={card.index}
                          card={card}
                          testID={`${id}-card-${card.index}`}
                        />
                      ))
                    : [0, 1].map((index) => (
                        <PlaceCardSkeleton key={index} testID={`${id}-skeleton-${index}`} />
                      ))}
                </ScrollRow>
              </View>
              {block.cards.length === 0 ? (
                <Text variant="small" color="muted">
                  Vorschläge werden geladen · dauert meist 15–25 Sekunden
                </Text>
              ) : null}
            </View>
          );
        }
        const extra = turn.extras[block.index];
        return extra ? (
          <AnswerExtra
            key={`extra-${block.index}`}
            extra={extra}
            loaded={turn.loaded === true}
            photos={props.photos}
            alone={turn.extras.filter(({ kind }) => kind === 'recipe_draft').length === 1}
            onMore={props.followUpsEnabled ? () => props.onFollowUp('Weitere prüfen') : undefined}
            testID={`${testID}-extra-${block.index}`}
          />
        ) : null;
      })}
      {turn.sources.length > 0 ? (
        <View
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}
          testID={`${testID}-sources`}
        >
          {turn.sources.map((source) => (
            <Chip
              key={source.host}
              label={source.host}
              icon="external-link"
              accessibilityLabel={`Quelle ${source.host} öffnen`}
              onPress={() => openExternalLink(source.url)}
            />
          ))}
        </View>
      ) : null}
      {turn.status === 'resuming' ? (
        <Text variant="small" color="muted" testID={`${testID}-resuming`}>
          Der Agent antwortet noch – die Antwort kommt gleich …
        </Text>
      ) : null}
      {turn.status === 'interrupted' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text variant="small" color="warn" testID={`${testID}-interrupted`}>
            {AI_INTERRUPTED_MESSAGE}
          </Text>
          {props.onRetry ? (
            <Button
              label="Nochmal senden"
              variant="link"
              size="sm"
              onPress={props.onRetry}
              testID={`${testID}-retry`}
            />
          ) : null}
        </View>
      ) : null}
      {turn.status === 'stopped' ? (
        <Text variant="small" color="muted" testID={`${testID}-stopped`}>
          Angehalten.
        </Text>
      ) : null}
      {turn.status === 'error' ? (
        <Text variant="small" color="warn" testID={`${testID}-error`}>
          {turn.error}
        </Text>
      ) : null}
      {ended ? (
        <View style={MESSAGE_BUTTONS}>
          {turn.status !== 'error' && turnText(turn) ? (
            <CopyButton turn={turn} testID={`${testID}-copy`} />
          ) : null}
          {/* Spec 0075, REQ-013; a lost answer has "Nochmal senden" instead. */}
          {props.onRetry ? (
            <IconButton
              icon="refresh-cw"
              label="Neu erzeugen"
              {...MESSAGE_BUTTON}
              onPress={props.onRetry}
              testID={`${testID}-again`}
            />
          ) : null}
        </View>
      ) : null}
      {turn.status === 'done' && turn.followUps.length > 0 ? (
        <View
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}
          testID={`${testID}-follow-ups`}
        >
          {turn.followUps.map((text) => (
            <Chip
              key={text}
              label={text}
              disabled={!props.followUpsEnabled}
              onPress={() => props.onFollowUp(text)}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function lastUserIndex(turns: readonly ChatTurn[]): number {
  for (let index = turns.length - 1; index >= 0; index -= 1)
    if (turns[index]?.role === 'user') return index;
  return -1;
}

/** One exchange of the chat: a question with its answer, or a search without the agent. */
interface Exchange {
  key: string;
  nodes: ReactNode;
}

/** A search without the agent (spec 0069, REQ-005), after the message `after`. */
export interface ChatInsert {
  key: string;
  after?: string;
  node: ReactNode;
}

/**
 * The turns as exchanges with the inserts between them. An insert whose message went (edited, or
 * loaded anew after a lost connection) stands before the newest question.
 */
function exchangesOf(
  turns: readonly ChatTurn[],
  inserts: readonly ChatInsert[],
  render: (turn: ChatTurn, index: number) => ReactNode,
): Exchange[] {
  const groups: { key: string; from: number; to: number }[] = [];
  turns.forEach((turn, index) => {
    const open = groups[groups.length - 1];
    if (!open || turn.role === 'user') groups.push({ key: turn.key, from: index, to: index + 1 });
    else open.to = index + 1;
  });
  const placeOf = ({ after }: ChatInsert) => {
    if (after === undefined) return 0;
    const at = turns.findIndex((turn) => turn.key === after);
    if (at < 0) return Math.max(0, groups.length - 1);
    return groups.findIndex((group) => at < group.to) + 1;
  };
  const insertsAt = (place: number) =>
    inserts
      .filter((insert) => placeOf(insert) === place)
      .map((insert) => ({ key: insert.key, nodes: insert.node }));
  return [
    ...insertsAt(0),
    ...groups.flatMap((group, at) => [
      {
        key: group.key,
        nodes: turns
          .slice(group.from, group.to)
          .map((turn, offset) => render(turn, group.from + offset)),
      },
      ...insertsAt(at + 1),
    ]),
  ];
}

export function AgentMessages(props: {
  turns: readonly ChatTurn[];
  onFollowUp: (text: string) => void;
  followUpsEnabled: boolean;
  onOpenAttachment: (preview: AttachmentPreview) => void;
  /** Preview feedback 28.11.: "Bearbeiten" of a message of the person, when it may be edited. */
  onEdit?: (index: number) => void;
  /** "Nochmal senden" of the newest answer, when a message may be sent (spec 0069, AC-024). */
  onRetry?: (index: number) => void;
  /** Spec 0069, AC-030: the newest question and its answer, pinned to the top after sending. */
  onExchange?: (node: HostInstance | null) => void;
  /** AC-030: the room the newest exchange takes at least, so its question can reach the top. */
  roomBelow?: number;
  /** Spec 0069, REQ-005: the searches without the agent. */
  inserts?: readonly ChatInsert[];
}) {
  const last = props.turns.length - 1;
  const lastUser = lastUserIndex(props.turns);
  const renderTurn = (turn: ChatTurn, index: number) =>
    turn.role === 'user' ? (
      <UserBubble
        key={turn.key}
        turn={turn}
        onOpenAttachment={props.onOpenAttachment}
        onEdit={props.onEdit ? () => props.onEdit?.(index) : undefined}
        showEdit={index === lastUser}
        testID={`agent-turn-${index}`}
      />
    ) : (
      <Answer
        key={turn.key}
        turn={turn}
        photos={photosOf(props.turns.slice(0, index))}
        // Follow-ups only under the newest answer.
        onFollowUp={props.onFollowUp}
        followUpsEnabled={props.followUpsEnabled && index === last}
        onRetry={props.onRetry && index === last ? () => props.onRetry?.(index) : undefined}
        testID={`agent-turn-${index}`}
      />
    );
  const { turns, onExchange, roomBelow = 0 } = props;
  // Every exchange keeps its place in the tree, so a newer one does not mount its cards anew.
  const exchanges = exchangesOf(turns, props.inserts ?? [], renderTurn);
  return (
    <View style={{ gap: 20 }} testID="agent-messages">
      {exchanges.map(({ key, nodes }, index) => {
        const newest = index === exchanges.length - 1;
        return (
          <View
            key={key}
            ref={newest ? onExchange : undefined}
            style={{ gap: 20, minHeight: newest ? roomBelow : undefined }}
            testID={newest ? 'agent-exchange' : undefined}
          >
            {nodes}
          </View>
        );
      })}
    </View>
  );
}
