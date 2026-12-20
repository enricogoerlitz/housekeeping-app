import { saveEntry, setOccurrenceNotes } from '@housekeeping/api';
import { MAX_ENTRY_NOTES, type Id, type MealPlanEntry } from '@housekeeping/core';
import {
  Button,
  focusAfterChange,
  Row,
  Sheet,
  Text,
  TextField,
  useBreakpoint,
} from '@housekeeping/ui';
import { useRef, useState, type ComponentRef } from 'react';
import { View, type TextInput } from 'react-native';

import { discardFirst } from '@/features/shell/confirm-dialog';
import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';
import { AnswerText } from '@/features/ai-agent/agent-answer-text';
import { useOnlineOnly } from '@/features/shell/offline';

/** The text of a TextField inside its frame: its border and inner padding. */
const READ_INSET = { paddingHorizontal: 15, paddingVertical: 13 } as const;

/**
 * The whole Notiz of a planned entry on the Übersicht (spec 0074, REQ-002; Enrico 01.12.: on the
 * phone and on the desktop alike). "Bearbeiten" changes it right here and "Speichern" shows the
 * new text (spec 0076, REQ-002); emptied, the Notiz and its window are gone. A Termin of a series
 * keeps it at the Termin (spec 0162, REQ-003). A refused save keeps the text with its hint (AC-012).
 */
export function TodayNoteSheet(props: {
  entryId: Id;
  /** The Termin of a series the entry stands for (it has no row of its own). */
  series?: MealPlanEntry['series'];
  title: string;
  note: string;
  onEntry?: () => void;
  onClose: () => void;
}) {
  const online = useOnlineOnly();
  // Enrico 07.12.: on the phone the Notiz opens high, e.g. a restaurant's menu to read out there.
  const { isPhone } = useBreakpoint();
  // What is typed while editing; reading without it.
  const [draft, setDraft] = useState<string>();
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const editing = draft !== undefined;
  const dirty = editing && draft.trim() !== props.note;
  const stop = () => {
    setDraft(undefined);
    setError(undefined);
  };
  const persist = (text: string): Promise<unknown> =>
    props.series
      ? setOccurrenceNotes(props.series.seriesId, props.series.on, text)
      : saveEntry(props.entryId, { notes: text });
  const save = () => {
    if (!editing || online.disabled || saving) return;
    let pending: Promise<unknown>;
    try {
      pending = persist(draft);
    } catch (caught) {
      setError(errorMessage(caught, FAILED_MESSAGE));
      return;
    }
    // The text shows at once; it stays in the field until the server took it, and with the
    // hint when it refused (spec 0162, AC-012).
    setSaving(true);
    pending.then(
      () => {
        setSaving(false);
        stop();
      },
      (caught: unknown) => {
        setSaving(false);
        setError(errorMessage(caught));
      },
    );
  };
  return (
    <Sheet
      visible
      onClose={() => discardFirst(dirty, props.onClose)}
      title="Notiz"
      size={isPhone ? 'l' : 's'}
      actions={
        editing
          ? {
              cancel: {
                label: 'Abbrechen',
                onPress: () => discardFirst(dirty, stop),
                testID: 'today-note-sheet-cancel',
              },
              primary: {
                label: 'Speichern',
                icon: 'check',
                onPress: save,
                disabled: online.disabled || saving,
                hint: online.hint,
                testID: 'today-note-sheet-save',
              },
            }
          : // Only reading: title and ✕, nothing to confirm (review 03.12., finding 39).
            undefined
      }
      footer={
        editing ? undefined : (
          <Row gap={10} wrap>
            {props.onEntry ? (
              <Button
                label="Eintrag öffnen"
                variant="secondary"
                icon="calendar-days"
                onPress={props.onEntry}
                testID="today-note-sheet-entry"
              />
            ) : null}
            <Button
              label="Bearbeiten"
              variant="secondary"
              icon="pencil"
              // The keyboard comes with the tap (iPhone).
              onPress={() =>
                focusAfterChange(
                  () => setDraft(props.note),
                  () => field.current,
                )
              }
              disabled={online.disabled}
              hint={online.hint}
              testID="today-note-sheet-edit"
            />
          </Row>
        )
      }
      testID="today-note-sheet"
    >
      <Text variant="caption" color="muted" numberOfLines={1}>
        {props.title}
      </Text>
      {editing ? (
        <TextField
          accessibilityLabel="Notiz"
          value={draft}
          onChangeText={(value) => {
            setDraft(value);
            setError(undefined);
          }}
          maxLength={MAX_ENTRY_NOTES}
          multiline
          grow
          growLines={20}
          inputRef={field}
          error={error}
          testID="today-note-sheet-input"
        />
      ) : (
        // Where the field's text will stand, so nothing jumps on "Bearbeiten" (review 03.12., 39).
        <View style={READ_INSET}>
          {/* Spec 0096, REQ-003: typed as Markdown, read formatted. */}
          <AnswerText text={props.note} streaming={false} note testID="today-note-sheet-text" />
        </View>
      )}
    </Sheet>
  );
}
