import {
  createSavedPrompt,
  deleteSavedPrompt,
  updateSavedPrompt,
  useCurrentMemberId,
  useMembers,
  useMembersById,
  useSavedPrompts,
} from '@housekeeping/api';
import {
  filterSavedPrompts,
  savedPromptErrors,
  savedPromptFilters,
  savedPromptPreview,
  type SavedPrompt,
} from '@housekeeping/core';
import {
  Button,
  Chip,
  ChipBar,
  CreateButton,
  EmptyState,
  focusAfterChange,
  List,
  ListRow,
  Menu,
  Sheet,
  SwipeToRemove,
  Text,
  TextField,
  toast,
  useBreakpoint,
} from '@housekeeping/ui';
import { useRef, useState, type ComponentRef } from 'react';
import { View, type TextInput } from 'react-native';

import { confirmFirst, discardFirst } from '@/features/shell/confirm-dialog';
import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';
import { useOnlineOnly } from '@/features/shell/offline';

// Spec 0101: the household's saved prompts of the AI Agent. "Prompts" behind "+" lists them with a
// filter by author; a tap puts one into the input field (nothing is sent). "Neuer Prompt", ⋯
// "Bearbeiten" and "Löschen" for everyone in the household; "Als Prompt speichern" at a message
// opens the form with its text. Offline the list is complete, writing is greyed out.

const PHONE_SHARE = 0.75;

/** What the window opens with: the list, or the form with a message's text (REQ-004). */
export type PromptsStart = { kind: 'list' } | { kind: 'form'; text: string };

interface FormStep {
  kind: 'form';
  prompt?: SavedPrompt;
  /** The text the form opened with, to know whether something was typed. */
  initial: string;
  title: string;
  text: string;
  errors: { title?: string; prompt?: string };
  fromList: boolean;
}
type Step = { kind: 'list' } | FormStep;

const formStep = (prompt: SavedPrompt | undefined, text: string, fromList: boolean): FormStep => ({
  kind: 'form',
  prompt,
  initial: text,
  title: prompt?.title ?? '',
  text,
  errors: {},
  fromList,
});

/**
 * One window: the list (step 0) and its form slide in as a step (spec 0090), so "Neuer Prompt" and
 * "Bearbeiten" come back to the list. Opened from a message, the window is only the form.
 */
export function SavedPromptsSheet(props: {
  start: PromptsStart;
  /** AC-003: the prompt's text goes into the input field; the window closes. */
  onInsert: (prompt: string) => void;
  onClose: () => void;
}) {
  const prompts = useSavedPrompts();
  const members = useMembers();
  const membersById = useMembersById();
  const me = useCurrentMemberId();
  const online = useOnlineOnly();
  const { isPhone } = useBreakpoint();
  const [step, setStep] = useState<Step>(() =>
    props.start.kind === 'list' ? { kind: 'list' } : formStep(undefined, props.start.text, false),
  );
  const [filter, setFilter] = useState('all');
  // Spec 0117, REQ-003: the form of a step takes the cursor within the tap ("Neuer Prompt",
  // "Bearbeiten"); the window is open already, its `autoFocus` came too late for iOS.
  const titleInput = useRef<ComponentRef<typeof TextInput>>(null);
  const toForm = (next: FormStep) =>
    focusAfterChange(
      () => setStep(next),
      () => titleInput.current,
    );
  const nameOf = (memberId: string) => membersById[memberId]?.name ?? '';

  if (step.kind === 'form') {
    const form = step;
    const editing = form.prompt !== undefined;
    const dirty = form.title !== (form.prompt?.title ?? '') || form.text !== form.initial;
    const done = form.fromList ? () => setStep({ kind: 'list' }) : props.onClose;
    const change = (next: Partial<FormStep>) => setStep({ ...form, ...next });
    const save = () => {
      const errors = savedPromptErrors({ title: form.title, prompt: form.text });
      if (errors.title || errors.prompt) {
        change({ errors });
        return;
      }
      try {
        const draft = { title: form.title, prompt: form.text };
        if (form.prompt) updateSavedPrompt(form.prompt.id, draft);
        else createSavedPrompt(draft);
      } catch (caught) {
        change({ errors: { title: errorMessage(caught, FAILED_MESSAGE) } });
        return;
      }
      toast.show({ message: editing ? 'Prompt gespeichert' : 'Prompt angelegt' });
      done();
    };
    return (
      <Sheet
        visible
        size="m"
        // Review 07.12.: on phones always 3/4 of the height; the middle scrolls inside.
        phoneShare={PHONE_SHARE}
        title={editing ? 'Prompt bearbeiten' : 'Prompt anlegen'}
        onClose={() => discardFirst(dirty, props.onClose)}
        step={form.fromList ? 1 : 0}
        actions={{
          cancel: {
            label: 'Abbrechen',
            onPress: () => discardFirst(dirty, done),
            testID: 'agent-prompt-form-cancel',
          },
          primary: {
            label: editing ? 'Speichern' : 'Anlegen',
            icon: 'check',
            onPress: save,
            disabled: online.disabled,
            hint: online.hint,
            testID: 'agent-prompt-form-save',
          },
        }}
        testID="agent-prompts"
      >
        {/* AC-012: the prompt takes the window's height down to its footer. */}
        <View style={{ gap: 14, flexGrow: 1 }} testID="agent-prompt-form">
          <TextField
            label="Titel"
            value={form.title}
            onChangeText={(title) =>
              change({ title, errors: { ...form.errors, title: undefined } })
            }
            placeholder="z. B. Wochenplan vegetarisch"
            error={form.errors.title}
            autoFocus
            inputRef={titleInput}
            returnKeyType="next"
            testID="agent-prompt-form-title"
          />
          <TextField
            label="Prompt"
            value={form.text}
            onChangeText={(text) => change({ text, errors: { ...form.errors, prompt: undefined } })}
            placeholder="Was der Agent tun soll"
            error={form.errors.prompt}
            multiline
            // Enrico 07.12.: on the phone three to four lines are enough; the desktop fills the window.
            fill={!isPhone}
            testID="agent-prompt-form-text"
          />
          {online.hint ? (
            <Text variant="small" color="warn">
              {online.hint}
            </Text>
          ) : null}
        </View>
      </Sheet>
    );
  }

  const openNew = () => toForm(formStep(undefined, '', true));
  const filters = savedPromptFilters(
    members.map((member) => member.id),
    me,
    nameOf,
  );
  // A member who left takes her chip along; her prompts stay under "Alle".
  const current = filters.some((chip) => chip.value === filter) ? filter : 'all';
  const shown = filterSavedPrompts(prompts, current, me);

  const remove = (prompt: SavedPrompt) =>
    confirmFirst({
      title: `„${prompt.title}“ löschen?`,
      message: 'Der Prompt verschwindet für alle im Haushalt.',
      confirmLabel: 'Löschen',
      testID: 'agent-prompt-delete-confirm',
      onConfirm: () => {
        try {
          deleteSavedPrompt(prompt.id);
        } catch (caught) {
          return errorMessage(caught, FAILED_MESSAGE);
        }
        toast.show({ message: `„${prompt.title}“ gelöscht` });
        return undefined;
      },
    });

  // Review 07.12.: the chips never run under "Neuer Prompt" (ChipBar); room to the list below.
  const header =
    prompts.length > 0 ? (
      <View style={{ paddingBottom: 12 }}>
        <ChipBar
          testID="agent-prompts-filters"
          chips={filters.map((chip) => (
            <Chip
              key={chip.value}
              label={chip.label}
              selected={current === chip.value}
              onPress={() => setFilter(chip.value)}
              testID={`agent-prompts-filter-${chip.value}`}
            />
          ))}
          trailing={
            <CreateButton
              label="Neuer Prompt"
              onPress={openNew}
              disabled={online.disabled}
              hint={online.hint}
              testID="agent-prompts-new"
            />
          }
        />
      </View>
    ) : undefined;

  return (
    <Sheet
      visible
      size="m"
      phoneShare={PHONE_SHARE}
      title="Prompts"
      onClose={props.onClose}
      header={header}
      step={0}
      testID="agent-prompts"
    >
      {online.hint ? (
        <Text variant="small" color="warn" style={{ marginBottom: 8 }}>
          {online.hint}
        </Text>
      ) : null}
      {prompts.length === 0 ? (
        <EmptyState
          icon="bookmark-plus"
          title="Noch keine Prompts"
          text="Was du oft fragst, speicherst du hier mit einem Namen – für alle im Haushalt."
          testID="agent-prompts-empty"
        >
          <Button
            label="Neuer Prompt"
            icon="plus"
            variant="secondary"
            onPress={openNew}
            disabled={online.disabled}
            hint={online.hint}
            testID="agent-prompts-empty-new"
          />
        </EmptyState>
      ) : shown.length === 0 ? (
        <Text color="muted" testID="agent-prompts-none">
          {current === 'mine'
            ? 'Du hast noch keine Prompts.'
            : `Keine Prompts von ${nameOf(current)}.`}
        </Text>
      ) : (
        <List testID="agent-prompts-list">
          {shown.map((prompt) => {
            const author = nameOf(prompt.authorId);
            return (
              <SwipeToRemove
                key={prompt.id}
                label="Löschen"
                enabled={isPhone && !online.disabled}
                onRemove={() => remove(prompt)}
                testID={`agent-prompt-${prompt.id}-swipe`}
              >
                <ListRow
                  title={prompt.title}
                  // Who wrote it first, so a long prompt never cuts the name off.
                  subtitle={
                    <Text variant="small" color="muted" numberOfLines={1}>
                      {[author, savedPromptPreview(prompt.prompt)].filter(Boolean).join(' · ')}
                    </Text>
                  }
                  accessibilityLabel={`${prompt.title} einfügen`}
                  onPress={() => props.onInsert(prompt.prompt)}
                  controls={
                    <Menu<'edit' | 'delete'>
                      trigger="icon"
                      icon="ellipsis"
                      iconSize={44}
                      label="Mehr"
                      accessibilityLabel={`Mehr zu „${prompt.title}“`}
                      options={[
                        {
                          value: 'edit',
                          label: 'Bearbeiten',
                          disabled: online.disabled,
                          hint: online.hint,
                        },
                        {
                          value: 'delete',
                          label: 'Löschen',
                          disabled: online.disabled,
                          hint: online.hint,
                        },
                      ]}
                      onChange={(action) =>
                        action === 'edit'
                          ? toForm(formStep(prompt, prompt.prompt, true))
                          : remove(prompt)
                      }
                      testID={`agent-prompt-${prompt.id}-more`}
                    />
                  }
                  testID={`agent-prompt-${prompt.id}`}
                />
              </SwipeToRemove>
            );
          })}
        </List>
      )}
    </Sheet>
  );
}
