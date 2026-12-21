import { Sheet, TextField } from '@housekeeping/ui';
import { useState } from 'react';

import { discardFirst } from '@/features/shell/confirm-dialog';

/**
 * A small window for one text of the open section (a variant or group name). "Übernehmen" only
 * changes the draft; "Fertig" of the section saves (E9).
 */
export function TextSheet(props: {
  title: string;
  label: string;
  initial: string;
  placeholder?: string;
  /** Under the field, e.g. what „/“ does in the name of a group. */
  hint?: string;
  /** "Weiter →" instead of "Übernehmen": another window follows. */
  continues?: boolean;
  /** The message that keeps the text from being taken ("Name fehlt", "Gibt es schon"). */
  check: (text: string) => string | undefined;
  /** "Übernehmen" with a text that passed `check`; the caller closes the window. */
  onApply: (text: string) => void;
  /** ✕, Escape or Android back without taking the text. */
  onClose: () => void;
  testID: string;
}) {
  const [text, setText] = useState(props.initial);
  const [error, setError] = useState<string | undefined>();
  const apply = () => {
    const problem = props.check(text);
    if (problem) {
      setError(problem);
      return;
    }
    props.onApply(text);
  };
  return (
    <Sheet
      visible
      size="s"
      title={props.title}
      // Spec 0174, REQ-001: a changed text asks before it goes.
      onClose={() => discardFirst(text.trim() !== props.initial.trim(), props.onClose)}
      testID={props.testID}
      actions={{
        primary: {
          label: props.continues ? 'Weiter' : 'Übernehmen',
          icon: props.continues ? 'arrow-right' : 'check',
          onPress: apply,
          testID: `${props.testID}-apply`,
        },
      }}
    >
      <TextField
        label={props.label}
        placeholder={props.placeholder}
        hint={props.hint}
        value={text}
        onChangeText={(value) => {
          setText(value);
          setError(undefined);
        }}
        onSubmitEditing={apply}
        error={error}
        autoFocus
        testID={`${props.testID}-input`}
      />
    </Sheet>
  );
}
