import { AI_INTERRUPTED_MESSAGE, useAgentProposalData } from '@housekeeping/api';
import {
  answerBlocks,
  badgeLabel,
  namedEntity,
  stepLine,
  type AgentBlock,
  type AgentExtra,
} from '@housekeeping/core';
import {
  Button,
  Chip,
  IconButton,
  ProgressSteps,
  ScrollRow,
  Text,
  toast,
  useBreakpoint,
  useTheme,
  openExternalLink,
} from '@housekeeping/ui';
import type { HostInstance } from 'react-native';
import { Text as NativeText, View } from 'react-native';

import { copyText } from '@/lib/clipboard';

import { AgentEntities } from './agent-entities';
import { useAgentOpen } from './agent-open';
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

function UserBubble(props: {
  turn: ChatTurn;
  onOpenAttachment: (preview: AttachmentPreview) => void;
  onEdit?: () => void;
  /** ✎ under the newest message of the person (Gemini's way); every one edits on a long press. */
  showEdit: boolean;
  testID: string;
}) {
  const theme = useTheme();
  // With local copies the files show themselves; only a loaded chat says "1 Anhang".
  const meta = sentWith(
    props.turn.previews?.length ? { ...props.turn, attachments: 0 } : props.turn,
  );
  return (
    <View style={{ alignSelf: 'flex-end', maxWidth: '85%', alignItems: 'flex-end', gap: 4 }}>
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
          <Text color="onAccent" selectable style={BREAK_ANYWHERE}>
            {props.turn.text}
          </Text>
        </View>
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

/**
 * Spec 0067 (preview feedback 28.11.): a bold name that is one of the household's recipes,
 * restaurants or activities opens it in the app; an https link opens the app's way — on the
 * iPhone's installed app iOS shows it in its in-app browser over the app.
 */
function AnswerText(props: { text: string; streaming: boolean; testID: string }) {
  const blocks = answerBlocks(props.text);
  const theme = useTheme();
  const data = useAgentProposalData();
  const openEntry = useAgentOpen();
  const open = (target: NonNullable<ReturnType<typeof namedEntity>>) => {
    openEntry({ kind: target.kind, id: target.id });
  };
  return (
    <View testID={props.testID} style={{ gap: 8 }}>
      {blocks.map((block, index) => (
        <View
          key={index}
          style={block.kind === 'bullet' ? { flexDirection: 'row', gap: 8, paddingLeft: 4 } : null}
        >
          {block.kind === 'bullet' ? <Text>•</Text> : null}
          <Text selectable style={[{ flexShrink: 1 }, BREAK_ANYWHERE]}>
            {block.spans.map((span, at) => {
              const url = span.url;
              if (url)
                return (
                  <NativeText
                    key={at}
                    accessibilityRole="link"
                    onPress={() => openExternalLink(url)}
                    style={{ color: theme.colors.accent, textDecorationLine: 'underline' }}
                  >
                    {span.text}
                  </NativeText>
                );
              const target =
                span.bold && data && !props.streaming ? namedEntity(span.text, data) : undefined;
              if (target)
                return (
                  <NativeText
                    key={at}
                    accessibilityRole="link"
                    accessibilityHint={`Öffnet ${target.title}`}
                    onPress={() => open(target)}
                    testID={`${props.testID}-entity-${at}`}
                    style={[theme.type.bodyStrong, { color: theme.colors.accent }]}
                  >
                    {span.text}
                  </NativeText>
                );
              return (
                <Text key={at} variant={span.bold ? 'bodyStrong' : 'body'}>
                  {span.text}
                </Text>
              );
            })}
          </Text>
        </View>
      ))}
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

/** A proposal, a recipe draft, images or entities in the answer (spec 0067, step B). */
function AnswerExtra(props: {
  extra: AgentExtra;
  loaded: boolean;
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
      return <AgentRecipeDraftCard reply={extra.reply} testID={id} />;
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
  onFollowUp: (text: string) => void;
  followUpsEnabled: boolean;
  /** "Nochmal senden" under an answer that was lost on its way (spec 0069, AC-024). */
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
      {(turn.status === 'done' || turn.status === 'stopped') && turnText(turn) ? (
        <View style={MESSAGE_BUTTONS}>
          <CopyButton turn={turn} testID={`${testID}-copy`} />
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
        // Follow-ups only under the newest answer.
        onFollowUp={props.onFollowUp}
        followUpsEnabled={props.followUpsEnabled && index === last}
        onRetry={props.onRetry && index === last ? () => props.onRetry?.(index) : undefined}
        testID={`agent-turn-${index}`}
      />
    );
  const { turns, onExchange, roomBelow = 0 } = props;
  const split = lastUser < 0 ? turns.length : lastUser;
  return (
    <View style={{ gap: 20 }} testID="agent-messages">
      {turns.slice(0, split).map(renderTurn)}
      {split < turns.length ? (
        <View ref={onExchange} style={{ gap: 20, minHeight: roomBelow }} testID="agent-exchange">
          {turns.slice(split).map((turn, offset) => renderTurn(turn, split + offset))}
        </View>
      ) : null}
    </View>
  );
}
