import {
  aiErrorMessage,
  changeAgentHandover,
  continueInNewChat,
  useAiChats,
} from '@housekeeping/api';
import {
  HANDOVER_LIMITS,
  type AgentHandover,
  type HandoverTexts,
  type Id,
} from '@housekeeping/core';
import {
  Button,
  expandableA11y,
  Icon,
  IconButton,
  keyboardFocusRing,
  Sheet,
  Surface,
  Text,
  TextField,
  toast,
  useTheme,
  Unfold,
} from '@housekeeping/ui';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { discardFirst } from '@/features/shell/confirm-dialog';
import { useOnlineOnly } from '@/features/shell/offline';

import type { AgentChat } from './use-agent-chat';

// Spec 0075, REQ-018: a long chat goes on in a new one. One tap writes the handover and opens the new
// chat; it stands there at the top as a card that folds and can be changed until the first message.
// Nobody is moved without that tap, and a failure leaves her where she is.

const CREATED_SHOWN = 12;

export interface Handing {
  running: boolean;
  error?: string;
  /** The chat this page went on in last: what stood in the field goes along. */
  made?: Id;
  start: () => void;
}

export function useHandover(chatId: Id | undefined, onDone: (chatId: Id) => void): Handing {
  const [state, setState] = useState<{ of?: Id; running: boolean; error?: string; made?: Id }>({
    running: false,
  });
  const shown = useRef(chatId);
  const done = useRef(onDone);
  useEffect(() => {
    shown.current = chatId;
    done.current = onDone;
  });
  useEffect(
    () => () => {
      shown.current = undefined;
    },
    [],
  );
  const here = state.of === chatId;
  return {
    running: here && state.running,
    error: here ? state.error : undefined,
    made: state.made,
    start: () => {
      if (!chatId || state.running) return;
      setState({ of: chatId, running: true });
      continueInNewChat(chatId).then(
        (made) => {
          setState({ running: false, made });
          if (shown.current === chatId) done.current(made);
          // She went elsewhere meanwhile and stays there.
          else toast.show({ message: 'Die Übergabe ist fertig – der neue Chat steht im Verlauf.' });
        },
        (error: unknown) => setState({ of: chatId, running: false, error: aiErrorMessage(error) }),
      );
    },
  };
}

/** The line over the field: "Langer Chat" with the way on, how it goes, or why it did not. */
export function ContinueHint(props: {
  /** The chat takes no further message. */
  full: boolean;
  handing: Handing;
  /** The agent answers: its answer belongs to the handover. */
  answering: boolean;
}) {
  const { handing, answering } = props;
  const online = useOnlineOnly();
  const state = props.full ? 'Dieser Chat ist voll' : 'Langer Chat';
  const label = handing.error ? 'Nochmal versuchen' : 'Im neuen Chat weitermachen';
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36 }}
    >
      <Text
        variant="small"
        color={handing.error ? 'warn' : 'muted'}
        style={{ flex: 1 }}
        testID={props.full ? 'agent-limit-hint' : 'agent-long-hint'}
      >
        {handing.running
          ? 'Übergabe wird geschrieben … das kann eine Minute dauern.'
          : (handing.error ?? state)}
      </Text>
      {handing.running ? null : (
        <Button
          label={label}
          variant="link"
          size="sm"
          disabled={online.disabled || answering}
          hint={online.hint ?? (answering ? 'Der Agent antwortet noch' : undefined)}
          onPress={handing.start}
          testID="agent-continue"
        />
      )}
    </View>
  );
}

/** In the old chat, after the message it was handed over at. */
export function ContinuedLink(props: { chatId: Id; onOpen: (chatId: Id) => void; testID: string }) {
  const chat = useAiChats().find((entry) => entry.id === props.chatId);
  if (!chat) return null;
  return (
    <View style={{ flexDirection: 'row' }}>
      <Button
        label={`Weiter in „${chat.title}“`}
        icon="arrow-right"
        variant="link"
        size="sm"
        onPress={() => props.onOpen(chat.id)}
        testID={props.testID}
      />
    </View>
  );
}

function Section(props: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 4 }}>
      <Text variant="smallStrong">{props.title}</Text>
      {props.children}
    </View>
  );
}

const KIND = {
  recipe: 'Rezeptvorschlag',
  restaurant: 'Restaurant',
  activity: 'Aktivität',
} as const;
const openLine = ({ kind, text }: AgentHandover['open'][number]) =>
  kind === 'note' ? text : `${KIND[kind]}: ${text}`;

/** Folds by itself only when the chat is opened again with messages in it. */
export function HandoverCard(props: {
  chat: AgentChat;
  handover: AgentHandover;
  onOpenChat: (chatId: Id) => void;
}) {
  const { chat, handover } = props;
  const { from, created } = handover;
  const theme = useTheme();
  const online = useOnlineOnly();
  const source = useAiChats().find((entry) => entry.id === from.chatId);
  const changeable = chat.turns.length === 0;
  const [expanded, setExpanded] = useState(changeable);
  const [all, setAll] = useState(false);
  const [editing, setEditing] = useState(false);
  const title = `Übergabe aus „${source?.title ?? from.title}“`;
  const names = (all ? created : created.slice(0, CREATED_SHOWN)).map((entry) => entry.name);
  return (
    <Surface testID="agent-handover" style={{ gap: 12, marginBottom: 20 }}>
      <Pressable
        testID="agent-handover-toggle"
        accessibilityRole="button"
        {...expandableA11y(title, expanded, Platform.OS, {
          expanded: 'aufgeklappt',
          collapsed: 'eingeklappt',
        })}
        onPress={() => setExpanded(!expanded)}
        style={(state) => [
          {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            minHeight: 44,
            borderRadius: 6,
            opacity: state.pressed ? 0.6 : 1,
          },
          keyboardFocusRing(theme, (state as { focused?: boolean }).focused),
        ]}
      >
        <Icon name="file-text" size={18} color="accent" />
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          {title}
        </Text>
        <Icon name={expanded ? 'chevron-down' : 'chevron-right'} size={18} color="muted" />
      </Pressable>
      <Unfold open={expanded}>
        <View style={{ gap: 16 }} testID="agent-handover-body">
          {handover.task ? (
            <Section title="Aufgabe und Stand">
              <Text selectable testID="agent-handover-task">
                {handover.task}
              </Text>
            </Section>
          ) : null}
          <Section title="Deine Anweisungen">
            {handover.instructions.length === 0 ? (
              <Text variant="small" color="muted">
                Keine gefunden.
              </Text>
            ) : null}
            {handover.instructions.map((text, at) => (
              <View
                key={at}
                style={{
                  borderLeftWidth: 2,
                  borderLeftColor: theme.colors.border,
                  paddingLeft: 10,
                  marginVertical: 2,
                }}
              >
                <Text selectable testID={`agent-handover-instruction-${at}`}>
                  {text}
                </Text>
              </View>
            ))}
          </Section>
          {created.length > 0 ? (
            <Section title={`Angelegt (${created.length})`}>
              <Text selectable testID="agent-handover-created">
                {names.join(' · ')}
              </Text>
              {created.length > CREATED_SHOWN ? (
                <View style={{ flexDirection: 'row' }}>
                  <Button
                    label={all ? 'Weniger zeigen' : `Alle ${created.length} zeigen`}
                    variant="link"
                    size="sm"
                    onPress={() => setAll(!all)}
                    testID="agent-handover-all"
                  />
                </View>
              ) : null}
            </Section>
          ) : null}
          {handover.open.length > 0 ? (
            <Section title={`Offen (${handover.open.length})`}>
              {handover.open.map((point, at) => (
                <Text key={at} selectable testID={`agent-handover-open-${at}`}>
                  {openLine(point)}
                </Text>
              ))}
            </Section>
          ) : null}
          <Text variant="small" color="muted">
            Fotos und Vorschläge bleiben im alten Chat.
          </Text>
        </View>
      </Unfold>
      <Unfold open={expanded && !!(changeable || source)}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          {changeable ? (
            <Button
              label="Ändern"
              icon="pencil"
              variant="secondary"
              size="sm"
              disabled={online.disabled}
              hint={online.hint}
              onPress={() => setEditing(true)}
              testID="agent-handover-edit"
            />
          ) : null}
          {source ? (
            <Button
              label="Zum alten Chat"
              variant="link"
              size="sm"
              onPress={() => props.onOpenChat(source.id)}
              testID="agent-handover-source"
            />
          ) : null}
        </View>
      </Unfold>
      {editing && chat.chatId ? (
        <HandoverSheet
          chatId={chat.chatId}
          handover={handover}
          onSaved={chat.setHandover}
          onClose={() => setEditing(false)}
        />
      ) : null}
    </Surface>
  );
}

/** What was created is the app's and not here. */
function HandoverSheet(props: {
  chatId: Id;
  handover: AgentHandover;
  onSaved: (handover: AgentHandover) => void;
  onClose: () => void;
}) {
  const { handover, onClose } = props;
  const online = useOnlineOnly();
  const [task, setTask] = useState(handover.task);
  const [instructions, setInstructions] = useState(() =>
    handover.instructions.map((text, key) => ({ key, text })),
  );
  const [open, setOpen] = useState(() => handover.open.map(openLine).join('\n'));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  const texts: HandoverTexts = {
    task: task.trim(),
    instructions: instructions.map(({ text }) => text.trim()).filter(Boolean),
    open: open
      .split('\n')
      .map((line) => line.trim().slice(0, HANDOVER_LIMITS.line).trim())
      .filter(Boolean)
      .slice(0, HANDOVER_LIMITS.open)
      // A line left as it was keeps what the app knows about it.
      .map(
        (line) =>
          handover.open.find((point) => openLine(point) === line) ?? { kind: 'note', text: line },
      ),
  };
  const before: HandoverTexts = {
    task: handover.task,
    instructions: handover.instructions,
    open: handover.open,
  };
  const dirty = JSON.stringify(texts) !== JSON.stringify(before);
  const save = () => {
    if (!dirty) return onClose();
    setSaving(true);
    setError(undefined);
    changeAgentHandover(props.chatId, texts).then(
      (saved) => {
        props.onSaved(saved);
        onClose();
      },
      (cause: unknown) => {
        setSaving(false);
        setError(aiErrorMessage(cause));
      },
    );
  };
  return (
    <Sheet
      visible
      size="l"
      title="Übergabe ändern"
      onClose={() => discardFirst(dirty, onClose)}
      actions={{
        cancel: {
          label: 'Abbrechen',
          onPress: () => discardFirst(dirty, onClose),
          testID: 'agent-handover-cancel',
        },
        primary: {
          label: 'Speichern',
          icon: 'check',
          onPress: save,
          disabled: saving || online.disabled,
          hint: online.hint,
          testID: 'agent-handover-save',
        },
      }}
      testID="agent-handover-sheet"
    >
      <View style={{ gap: 16 }}>
        {error ? (
          <Text color="warn" testID="agent-handover-error">
            {error}
          </Text>
        ) : null}
        <TextField
          label="Aufgabe und Stand"
          value={task}
          onChangeText={setTask}
          maxLength={HANDOVER_LIMITS.task}
          multiline
          grow
          growLines={12}
          testID="agent-handover-task-input"
        />
        <View style={{ gap: 8 }}>
          <Text variant="smallStrong">Deine Anweisungen</Text>
          {instructions.map(({ key, text }, at) => (
            <View key={key} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 4 }}>
              <View style={{ flex: 1 }}>
                <TextField
                  accessibilityLabel={`Anweisung ${at + 1}`}
                  value={text}
                  onChangeText={(value) =>
                    setInstructions((current) =>
                      current.map((entry) => (entry.key === key ? { key, text: value } : entry)),
                    )
                  }
                  maxLength={HANDOVER_LIMITS.instruction}
                  multiline
                  grow
                  growLines={14}
                  testID={`agent-handover-instruction-input-${at}`}
                />
              </View>
              <IconButton
                icon="trash"
                label={`Anweisung ${at + 1} entfernen`}
                onPress={() =>
                  setInstructions((current) => current.filter((entry) => entry.key !== key))
                }
                testID={`agent-handover-instruction-remove-${at}`}
              />
            </View>
          ))}
          {instructions.length < HANDOVER_LIMITS.instructions ? (
            <View style={{ flexDirection: 'row' }}>
              <Button
                label="Anweisung hinzufügen"
                icon="plus"
                variant="link"
                size="sm"
                onPress={() =>
                  setInstructions((current) => [
                    ...current,
                    { key: Math.max(-1, ...current.map((entry) => entry.key)) + 1, text: '' },
                  ])
                }
                testID="agent-handover-instruction-add"
              />
            </View>
          ) : null}
        </View>
        <TextField
          label="Offen (ein Punkt je Zeile)"
          value={open}
          onChangeText={setOpen}
          multiline
          grow
          growLines={12}
          testID="agent-handover-open-input"
        />
      </View>
    </Sheet>
  );
}
