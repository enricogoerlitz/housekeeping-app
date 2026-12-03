import { saveEntry } from '@housekeeping/api';
import { MAX_ENTRY_NOTES, type Id } from '@housekeeping/core';
import { Button, focusAfterChange, Sheet, Text, TextField, useBreakpoint } from '@housekeeping/ui';
import { useRef, useState, type ComponentRef } from 'react';
import type { TextInput } from 'react-native';

import { discardFirst } from '@/features/shell/confirm-dialog';
import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';
import { useOnlineOnly } from '@/features/shell/offline';

/**
 * The whole Notiz of a planned entry on the Übersicht (spec 0074, REQ-002; Enrico 01.12.: on the
 * phone and on the desktop alike). "Bearbeiten" changes it right here and "Speichern" shows the
 * new text (spec 0076, REQ-002); emptied, the Notiz and its window are gone.
 */
export function TodayNoteSheet(props: {
  entryId: Id;
  title: string;
  note: string;
  onEntry?: () => void;
  onClose: () => void;
}) {
  const online = useOnlineOnly();
  const { isPhone } = useBreakpoint();
  // What is typed while editing; reading without it.
  const [draft, setDraft] = useState<string>();
  const [error, setError] = useState<string>();
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const editing = draft !== undefined;
  const dirty = editing && draft.trim() !== props.note;
  const stop = () => {
    setDraft(undefined);
    setError(undefined);
  };
  const save = () => {
    if (!editing || online.disabled) return;
    try {
      // A refusal of the server springs back and is reported for the whole app.
      saveEntry(props.entryId, { notes: draft }).catch(() => undefined);
      stop();
    } catch (caught) {
      setError(errorMessage(caught, FAILED_MESSAGE));
    }
  };
  return (
    <Sheet
      visible
      onClose={() => discardFirst(dirty, props.onClose)}
      title="Notiz"
      size="s"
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
                disabled: online.disabled,
                hint: online.hint,
                testID: 'today-note-sheet-save',
              },
            }
          : {
              // Nothing to cancel while reading; wider windows have their ✕.
              cancel: isPhone
                ? { label: 'Schließen', onPress: props.onClose, testID: 'today-note-sheet-close' }
                : undefined,
              primary: {
                label: 'Bearbeiten',
                icon: 'pencil',
                // The keyboard comes with the tap (iPhone).
                onPress: () =>
                  focusAfterChange(
                    () => setDraft(props.note),
                    () => field.current,
                  ),
                disabled: online.disabled,
                hint: online.hint,
                testID: 'today-note-sheet-edit',
              },
            }
      }
      footer={
        props.onEntry && !editing ? (
          <Button
            label="Eintrag öffnen"
            variant="secondary"
            icon="calendar-days"
            onPress={props.onEntry}
            testID="today-note-sheet-entry"
          />
        ) : undefined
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
        <Text selectable testID="today-note-sheet-text">
          {props.note}
        </Text>
      )}
    </Sheet>
  );
}
