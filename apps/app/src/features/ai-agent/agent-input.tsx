import {
  addBadge,
  agentSearchOf,
  backspaceRemovesBadge,
  badgeLabel,
  matchBadges,
  matchSearches,
  messageLinks,
  slashChoice,
  slashQuery,
  takeSearchCommand,
  takeSlash,
  withoutLink,
  type AgentBadgeSlug,
  type AgentSearchSlug,
} from '@housekeeping/core';
import {
  Chip,
  Icon,
  IconButton,
  pickImageFiles,
  ScrollRow,
  Surface,
  Text,
  useKeepFieldFocus,
  useKeyboard,
  useTheme,
} from '@housekeeping/ui';
import {
  useEffect,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
  type HostInstance,
  type TextInput,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DictationField } from '@/features/shell/dictation-field';
import { features } from '@/lib/features';
import { openLink } from '@/lib/open-link';
import type { PromptDictation } from '@/lib/use-prompt-dictation';

import { AttachmentTile } from './attachment-preview';
import {
  ATTACHMENT_ACCEPT,
  previewOf,
  type AttachmentPreview,
  type PickedAttachment,
} from './agent-attachments';

// Spec 0067, REQ-004/REQ-005: the agent's input. Badges and attachments stand inside the field
// above the text, as chips with ✕ — never as free text; backspace right behind the badges removes
// the last one whole (AC-007). "/" opens the badges above the field, typing filters them (AC-006).
// The field grows to 7 lines and then scrolls (AC-009; spec 0069, Enrico 01.12.); "+" opens a small
// menu: the picker for photos and PDF, and the saved prompts (spec 0101, REQ-001).
// UI review 27.11. (Enrico): one slim rounded bar like the phone chat apps — "+" left, the text,
// mic and send right; badges and files are small chips inside it, no rows of their own.

export interface AgentInputProps {
  text: string;
  onChangeText: (text: string) => void;
  badges: readonly AgentBadgeSlug[];
  onBadges: (badges: AgentBadgeSlug[]) => void;
  /** Spec 0069, REQ-005: the search without the agent the text goes to. */
  search?: AgentSearchSlug;
  onSearch: (slug: AgentSearchSlug | undefined) => void;
  attachments: readonly PickedAttachment[];
  onRemoveAttachment: (key: string) => void;
  /** Preview feedback 28.11.: a tap on a file's chip shows it; its ✕ removes it. */
  onPreview: (preview: AttachmentPreview) => void;
  onPickFiles: (files: File[]) => void;
  /** AC-027: one photo was just taken or chosen on a phone: "Noch eins" opens the camera. */
  oneMore: boolean;
  /** A photo being prepared: attaching waits. */
  preparing: boolean;
  /** Spec 0101, REQ-001: "Prompts" behind "+", readable offline too. */
  onPrompts: () => void;
  /** Why attaching is greyed out (offline), under its line in the "+" menu. */
  attachHint?: string;
  dictation: PromptDictation;
  editable: boolean;
  placeholder: string;
  onSubmit: () => void;
  trailing: ReactNode;
  /** The input, so the start page and the slash menu put the cursor back into it. */
  inputRef: RefObject<ComponentRef<typeof TextInput> | null>;
}

/** The slash menu (spec 0075, REQ-009): at most five rows, less where there is no room for them. */
const SLASH_ROW = 44;
const SLASH_ROWS = 5;

/** One line of the slash menu: a badge for the agent or a search without it. */
interface SlashRow {
  slug: string;
  label: string;
  line: string;
  choose: () => void;
}
/** The phone's header bar (60, spec 0086) above the menu and the gaps around it; the field below is measured. */
const AROUND_MENU = 100;
/** Spec 0101: the "+" menu, as wide as its longer line needs. */
const PLUS_MENU_WIDTH = 280;

type PlusChoice = 'files' | 'prompts';

export function AgentInput(props: AgentInputProps) {
  const theme = useTheme();
  const [selection, setSelection] = useState({ start: props.text.length, end: props.text.length });
  const caret = selection.start === selection.end ? Math.min(selection.end, props.text.length) : -1;
  const slash = caret >= 0 ? slashQuery(props.text, caret) : undefined;
  /** The command chosen in place of the "/…" typed. */
  const taking = (set: () => void) => () => {
    if (!slash) return;
    const next = takeSlash(props.text, slash);
    props.onChangeText(next.text);
    setSelection({ start: next.cursor, end: next.cursor });
    set();
    props.inputRef.current?.focus();
  };
  const groups: { title: string; rows: SlashRow[] }[] = slash
    ? [
        {
          // Review 03.12.: what a row does, said in the group's name.
          title: 'Thema für den Agent',
          rows: matchBadges(slash.query, props.badges).map((badge) => ({
            ...badge,
            choose: taking(() => props.onBadges(addBadge(props.badges, badge.slug))),
          })),
        },
        {
          title: 'Nur suchen, ohne Agent',
          rows: (features.aiRecipes ? matchSearches(slash.query) : []).map((entry) => ({
            ...entry,
            choose: taking(() => props.onSearch(entry.slug)),
          })),
        },
      ].filter((group) => group.rows.length > 0)
    : [];
  const matches = groups.flatMap((group) => group.rows);
  const menu = slash !== undefined && matches.length > 0 && props.editable;
  // REQ-009: the row the arrow keys stand on; another search word starts at the first again.
  const [marked, setMarked] = useState({ query: '', at: 0 });
  const at = !slash
    ? 0
    : marked.query === slash.query
      ? Math.min(marked.at, matches.length - 1)
      : slashChoice(
          matches.map((row) => row.label),
          slash.query,
        );
  const markedRow = useRef<HostInstance | null>(null);
  useEffect(() => {
    const row = markedRow.current as unknown as Partial<HTMLElement> | null;
    if (menu) row?.scrollIntoView?.({ block: 'nearest' });
  }, [menu, at]);
  const keyboard = useKeyboard();
  const { height } = useWindowDimensions();
  // Photos, commands and more lines make the field higher and leave the menu less room.
  const [fieldHeight, setFieldHeight] = useState(60);
  const insets = useSafeAreaInsets();
  const menuRoom =
    (keyboard.open ? keyboard.visibleHeight : height) - insets.top - AROUND_MENU - fieldHeight;
  // REQ-005: nothing in here takes the cursor out of the field, ✕ and the menu's rows included.
  const keepFocus = useKeepFieldFocus(true);
  // Spec 0101, REQ-001: "+" opens a small menu above the field. It stands inside the field's
  // container, so the cursor and the iPhone keyboard stay while it is open (spec 1204, AC-067).
  const [plusOpen, setPlusOpen] = useState(false);
  useEffect(() => {
    if (!plusOpen || typeof document === 'undefined') return;
    const outside = (event: Event) => {
      const node = keepFocus.current as unknown;
      if (node instanceof Node && event.target instanceof Node && !node.contains(event.target))
        setPlusOpen(false);
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [plusOpen, keepFocus]);
  const attachDisabled = !props.editable || props.preparing;
  const plusRows: {
    value: PlusChoice;
    label: string;
    icon: 'image' | 'bookmark';
    hint?: string;
  }[] = [
    {
      value: 'files',
      label: 'Fotos oder Dateien anhängen',
      icon: 'image',
      hint: attachDisabled ? props.attachHint : undefined,
    },
    { value: 'prompts', label: 'Prompts', icon: 'bookmark' },
  ];
  const choosePlus = (choice: PlusChoice) => {
    setPlusOpen(false);
    if (choice === 'files') pickFiles(false);
    else props.onPrompts();
  };

  const pickFiles = (camera: boolean) => {
    const typing = props.inputRef.current?.isFocused() === true;
    pickImageFiles(props.onPickFiles, {
      ...(camera ? { camera } : { accept: ATTACHMENT_ACCEPT }),
      // AC-010: the cursor goes back where it was. iOS puts the keyboard away for its picker but
      // leaves the cursor, and brings the keyboard only for a tap: there a focus of ours would
      // raise the page for a keyboard that never comes (simulator 03.12.).
      onClose: () => {
        const input = props.inputRef.current;
        if (typing && input?.isFocused() === false) input.focus();
      },
    });
  };

  // REQ-005 (review D): a pasted link shows as a chip with its host; tap opens it, ✕ removes it.
  const links = messageLinks(props.text);
  const chips =
    props.badges.length > 0 ||
    props.search !== undefined ||
    props.attachments.length > 0 ||
    links.length > 0 ? (
      <View style={{ gap: 6 }}>
        {props.attachments.length > 0 ? (
          // One row that scrolls, so ten photos leave room for the chat over the keyboard.
          <ScrollRow
            gap={8}
            contentStyle={{ alignItems: 'center', paddingTop: 12, paddingRight: 12 }}
            testID="agent-input-files"
          >
            {props.attachments.map((entry) => (
              <AttachmentTile
                key={entry.key}
                preview={previewOf(entry)}
                disabled={!props.editable}
                onOpen={() => props.onPreview(previewOf(entry))}
                onRemove={() => props.onRemoveAttachment(entry.key)}
                testID={`agent-attachment-${entry.key}`}
              />
            ))}
            {props.oneMore ? (
              <Chip
                label="Noch eins"
                icon="camera"
                disabled={!props.editable || props.preparing}
                onPress={() => pickFiles(true)}
                testID="agent-attach-more"
              />
            ) : null}
          </ScrollRow>
        ) : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }} testID="agent-input-chips">
          {props.badges.map((slug) => (
            <Chip
              key={slug}
              label={`/${badgeLabel(slug)}`}
              tone="ki"
              size="sm"
              removable
              disabled={!props.editable}
              accessibilityLabel={`${badgeLabel(slug)} entfernen`}
              onPress={() => props.onBadges(props.badges.filter((entry) => entry !== slug))}
              testID={`agent-badge-${slug}`}
            />
          ))}
          {props.search ? (
            <Chip
              label={`/${agentSearchOf(props.search).label}`}
              icon="search"
              size="sm"
              removable
              disabled={!props.editable}
              accessibilityLabel={`${agentSearchOf(props.search).label} entfernen`}
              onPress={() => props.onSearch(undefined)}
              testID="agent-search-command"
            />
          ) : null}
          {links.map((link, index) => (
            <Chip
              key={link.url}
              label={link.host}
              icon="link"
              size="sm"
              disabled={!props.editable}
              accessibilityLabel={`${link.host} öffnen`}
              onPress={() => openLink(link.url)}
              onRemove={() => props.onChangeText(withoutLink(props.text, link.url))}
              removeLabel={`${link.host} entfernen`}
              testID={`agent-link-${index}`}
            />
          ))}
        </View>
      </View>
    ) : null;

  return (
    <View ref={keepFocus} onLayout={(event) => setFieldHeight(event.nativeEvent.layout.height)}>
      {plusOpen && !menu ? (
        <Surface
          padding={0}
          style={{
            position: 'absolute',
            bottom: '100%',
            left: 0,
            width: PLUS_MENU_WIDTH,
            maxWidth: '100%',
            marginBottom: 6,
            overflow: 'hidden',
            boxShadow: theme.colors.shadowRaised,
          }}
        >
          <View
            role="menu"
            aria-label="Anhängen oder Prompt einfügen"
            testID="agent-attach-menu"
            style={{ padding: 4 }}
          >
            {plusRows.map((row) => {
              const disabled = row.value === 'files' && attachDisabled;
              return (
                <Pressable
                  key={row.value}
                  role="menuitem"
                  accessibilityLabel={row.label}
                  accessibilityHint={row.hint}
                  accessibilityState={{ disabled }}
                  disabled={disabled}
                  onPress={() => choosePlus(row.value)}
                  testID={`agent-attach-${row.value}`}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 10,
                    minHeight: 44,
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: theme.shape.radius.control,
                    backgroundColor: pressed ? theme.colors.surfaceSunken : 'transparent',
                    opacity: disabled ? 0.5 : 1,
                  })}
                >
                  <Icon name={row.icon} size={20} color="muted" />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text variant="body">{row.label}</Text>
                    {row.hint ? (
                      <Text variant="small" color="muted">
                        {row.hint}
                      </Text>
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </Surface>
      ) : null}
      {menu ? (
        // UI review 27.11.: one line per area, so the menu stays small over the keyboard; spec 0069,
        // REQ-005: in two groups, what the agent gets as a hint and what searches without it.
        <Surface
          padding={0}
          style={{
            position: 'absolute',
            bottom: '100%',
            left: 0,
            right: 0,
            marginBottom: 6,
            overflow: 'hidden',
            boxShadow: theme.colors.shadowRaised,
          }}
        >
          <ScrollView
            testID="agent-slash-menu"
            style={
              {
                maxHeight: Math.max(2, Math.min(SLASH_ROWS, menuRoom / SLASH_ROW)) * SLASH_ROW + 8,
                overscrollBehavior: 'contain',
              } as object
            }
            contentContainerStyle={{ padding: 4 }}
            keyboardShouldPersistTaps="always"
          >
            {groups.map((group) => (
              <View key={group.title} role="group" aria-label={group.title}>
                <Text
                  variant="caption"
                  color="muted"
                  style={{ paddingHorizontal: 10, paddingTop: 6 }}
                >
                  {group.title}
                </Text>
                {group.rows.map((row) => (
                  <Pressable
                    key={row.slug}
                    ref={row === matches[at] ? markedRow : undefined}
                    accessibilityRole="button"
                    aria-selected={row === matches[at]}
                    accessibilityLabel={`/${row.label}: ${row.line}`}
                    onPress={row.choose}
                    testID={`agent-slash-${row.slug}`}
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 8,
                      minHeight: 44,
                      paddingHorizontal: 10,
                      borderRadius: theme.shape.radius.control,
                      backgroundColor:
                        pressed || row === matches[at] ? theme.colors.surfaceSunken : 'transparent',
                    })}
                  >
                    <Text variant="bodyStrong">/{row.label}</Text>
                    <Text variant="small" color="muted" numberOfLines={1} style={{ flex: 1 }}>
                      {row.line}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ))}
          </ScrollView>
        </Surface>
      ) : null}
      <DictationField
        accessibilityLabel="Nachricht an den Agent"
        placeholder={props.placeholder}
        value={props.text}
        onChangeText={(typed) => {
          // "/rezept-suche Lasagne" typed or pasted whole (spec 0069, AC-008).
          const command = features.aiRecipes ? takeSearchCommand(typed) : undefined;
          if (command) props.onSearch(command.slug);
          const next = command?.text ?? typed;
          // Typing leaves the cursor behind the change; a reported selection corrects it.
          setSelection({ start: next.length, end: next.length });
          props.onChangeText(next);
        }}
        onSelection={setSelection}
        onKeyPress={(event) => {
          const { key } = event.nativeEvent;
          if (plusOpen && key === 'Escape') {
            event.preventDefault();
            setPlusOpen(false);
            return;
          }
          if (menu && (key === 'ArrowDown' || key === 'ArrowUp')) {
            event.preventDefault();
            const step = key === 'ArrowDown' ? 1 : -1;
            const next = (at + step + matches.length) % matches.length;
            setMarked({ query: slash.query, at: next });
            return;
          }
          // AC-065: Return takes the marked command; on the phone Return otherwise makes a new
          // line (AC-022 of spec 0069), which left "/rest" and a line break in the field.
          const typed = event.nativeEvent as { shiftKey?: boolean; isComposing?: boolean };
          const chosen = matches[at];
          if (menu && chosen && key === 'Enter' && !typed.shiftKey && !typed.isComposing) {
            event.preventDefault();
            chosen.choose();
            return;
          }
          if (key !== 'Backspace') return;
          // The search stands last, right before the text.
          if (props.search && selection.start === 0 && selection.end === 0) {
            props.onSearch(undefined);
            return;
          }
          const next = backspaceRemovesBadge(props.badges, selection);
          if (next) props.onBadges(next);
        }}
        editable={props.editable}
        multiline
        grow
        growLines={7}
        round
        composer
        top={chips}
        left={
          <IconButton
            icon="plus"
            label="Anhängen oder Prompt einfügen"
            variant="plain"
            toggled={plusOpen}
            onPress={() => setPlusOpen((open) => !open)}
            testID="agent-attach"
          />
        }
        dictation={props.dictation}
        onSubmitEditing={() => {
          const chosen = matches[at];
          if (menu && chosen) chosen.choose();
          else props.onSubmit();
        }}
        returnKeyType="send"
        inputRef={props.inputRef}
        testID="agent-input"
        trailing={props.trailing}
      />
    </View>
  );
}
