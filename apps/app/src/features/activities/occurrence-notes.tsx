import { setOccurrenceNotes } from '@housekeeping/api';
import { MAX_ENTRY_NOTES, type Id, type ISODate } from '@housekeeping/core';
import { Button, focusAfterChange, Row, Text, TextField } from '@housekeeping/ui';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { View, type TextInput } from 'react-native';

import { AnswerText } from '@/features/ai-agent/agent-answer-text';
import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';

/**
 * The Notiz of one Termin of a series in its window (spec 0162, REQ-001, REQ-003, AC-016): read in
 * the size of the text (Markdown), changed right here with "Speichern"; emptied, it is gone. A
 * refused save keeps the text with its hint ("Die Serie gibt es nicht mehr.", AC-012). `draft` is
 * held by the window, so closing it asks before typed text goes.
 */
export function OccurrenceNotes(props: {
  seriesId: Id;
  on: ISODate;
  notes: string | undefined;
  draft: string | undefined;
  onDraft: (draft: string | undefined) => void;
  disabled: boolean;
  /** Why it cannot be changed (offline). */
  hint: string | undefined;
  /** Beside the label: the paperclip for a PDF (spec 0238). */
  beside?: ReactNode;
}) {
  const { draft, onDraft } = props;
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const editing = draft !== undefined;
  const stop = () => {
    onDraft(undefined);
    setError(undefined);
  };
  const start = () =>
    // The keyboard comes with the tap (iPhone).
    focusAfterChange(
      () => onDraft(props.notes ?? ''),
      () => field.current,
    );
  const save = () => {
    if (!editing || props.disabled || saving) return;
    let pending: Promise<void>;
    try {
      pending = setOccurrenceNotes(props.seriesId, props.on, draft);
    } catch (caught) {
      setError(errorMessage(caught, FAILED_MESSAGE));
      return;
    }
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

  if (editing) {
    return (
      <View style={{ gap: 10 }} testID="occurrence-notes">
        <TextField
          label="Notiz"
          labelRight={props.beside}
          value={draft}
          onChangeText={(value) => {
            onDraft(value);
            setError(undefined);
          }}
          maxLength={MAX_ENTRY_NOTES}
          multiline
          grow
          growLines={40}
          inputRef={field}
          editable={!props.disabled}
          error={error}
          hint={
            props.hint ?? 'Mit Markdown: **fett**, *kursiv*, - Liste. Gilt nur für diesen Termin.'
          }
          testID="occurrence-notes-input"
        />
        {/* Spec 0171, REQ-008 (TF-14): "Abbrechen · Speichern" at the right, as a comment. */}
        <Row gap={8} justify="flex-end">
          <Button
            label="Abbrechen"
            variant="secondary"
            size="sm"
            onPress={stop}
            testID="occurrence-notes-cancel"
          />
          <Button
            label="Speichern"
            size="sm"
            icon="check"
            onPress={save}
            disabled={props.disabled || saving}
            hint={props.hint}
            testID="occurrence-notes-save"
          />
        </Row>
      </View>
    );
  }
  if (!props.notes) {
    return (
      <Row justify="space-between" align="center">
        <Button
          label="Notiz hinzufügen"
          icon="plus"
          variant="link"
          onPress={start}
          disabled={props.disabled}
          hint={props.hint}
          testID="occurrence-notes-add"
        />
        {props.beside}
      </Row>
    );
  }
  return (
    <View testID="occurrence-notes">
      <Row justify="space-between" align="center" style={{ marginBottom: 6 }}>
        <Text variant="smallStrong">Notiz</Text>
        {props.beside}
      </Row>
      {/* AC-016: in the size of the text, not small. */}
      <AnswerText text={props.notes} streaming={false} note testID="occurrence-notes-text" />
      <Row>
        <Button
          label="Notiz bearbeiten"
          icon="pencil"
          variant="link"
          onPress={start}
          disabled={props.disabled}
          hint={props.hint}
          testID="occurrence-notes-edit"
        />
      </Row>
    </View>
  );
}
