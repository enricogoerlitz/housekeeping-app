import { checkComment } from '@housekeeping/core';
import { Button, Row, Stack, TextField } from '@housekeeping/ui';
import { useState } from 'react';

import { errorMessage } from '@/features/shell/error-message';
import { useOnlineOnly } from '@/features/shell/offline';

/**
 * A comment typed right where it belongs (spec 0098): several lines, "Abbrechen" and "Speichern".
 * Too long or with control characters, it says so before anything is sent (AC-005); a command's
 * own refusal stays as the field's message. Offline "Speichern" is greyed out with the hint.
 */
export function CommentField(props: {
  /** The accessible name, e.g. "Dein Kommentar zum 5.12.". */
  label: string;
  initial?: string;
  max: number;
  /** Saves; throws with the message to show. */
  onSave: (text: string) => void;
  onCancel: () => void;
  /** Saving it empty removes the comment (a visit's); otherwise "Speichern" waits for text. */
  allowEmpty?: boolean;
  /** Every change of the text, for a window that saves it when it closes (spec 0119, REQ-003). */
  onChangeText?: (text: string) => void;
  testID: string;
}) {
  const online = useOnlineOnly();
  const [text, setText] = useState(props.initial ?? '');
  const [error, setError] = useState<string>();
  const check = checkComment(text, props.max);
  const shownError = error ?? (check.ok ? undefined : check.error);
  const blocked = !check.ok || (check.value === undefined && !props.allowEmpty);
  const save = () => {
    if (blocked || online.disabled) return;
    try {
      props.onSave(text);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  };
  return (
    <Stack gap={8}>
      <TextField
        accessibilityLabel={props.label}
        placeholder="Kommentar"
        value={text}
        onChangeText={(value) => {
          setText(value);
          setError(undefined);
          props.onChangeText?.(value);
        }}
        multiline
        grow
        growLines={8}
        autoFocus
        error={shownError}
        testID={`${props.testID}-input`}
      />
      <Row gap={8} justify="flex-end">
        <Button
          label="Abbrechen"
          variant="secondary"
          size="sm"
          onPress={props.onCancel}
          testID={`${props.testID}-cancel`}
        />
        <Button
          label="Speichern"
          size="sm"
          icon="check"
          disabled={online.disabled || blocked}
          hint={online.hint}
          onPress={save}
          testID={`${props.testID}-save`}
        />
      </Row>
    </Stack>
  );
}
