import { checkComment, commentChanged } from '@housekeeping/core';
import {
  Button,
  FIELD_WITH_ACTIONS,
  focusAfterChange,
  Row,
  Stack,
  TextField,
} from '@housekeeping/ui';
import { useRef, useState, type ComponentRef, type Ref } from 'react';
import { View, type TextInput } from 'react-native';

import { discardFirst } from '@/features/shell/confirm-dialog';
import { errorMessage } from '@/features/shell/error-message';
import { useOnlineOnly } from '@/features/shell/offline';

/**
 * "Kommentar" shows the field and gives it the cursor within the tap (spec 0117, REQ-005): in an
 * open window its `autoFocus` comes too late, and iOS showed the cursor without the keyboard.
 */
export function useOpenComment(open: () => void): {
  input: Ref<ComponentRef<typeof TextInput>>;
  openComment: () => void;
} {
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  return { input, openComment: () => focusAfterChange(open, () => input.current) };
}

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
  /** The field, for `useOpenComment`. */
  inputRef?: Ref<ComponentRef<typeof TextInput>>;
  /**
   * Takes the cursor as it mounts (default). Off where the tap that shows it gives it the cursor
   * (`useOpenComment`) on a page: `autoFocus` there came after the tap, left the cursor at the
   * start and revealed the field twice (spec 0168, TS-05).
   */
  autoFocus?: boolean;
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
    // Its buttons come into view with it above the keyboard (spec 0167, TF-07).
    <View {...FIELD_WITH_ACTIONS}>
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
          autoFocus={props.autoFocus ?? true}
          inputRef={props.inputRef}
          error={shownError}
          testID={`${props.testID}-input`}
        />
        <Row gap={8} justify="flex-end">
          <Button
            label="Abbrechen"
            variant="secondary"
            size="sm"
            // Spec 0178, REQ-004 (S7-06): a change goes only after the question of every window.
            onPress={() => discardFirst(commentChanged(text, props.initial), props.onCancel)}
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
    </View>
  );
}
