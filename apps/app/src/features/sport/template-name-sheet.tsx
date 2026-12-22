import { templateNameProblem, WORKOUT_NAME_MAX } from '@housekeeping/core';
import { Sheet, Text, TextField } from '@housekeeping/ui';
import { useState } from 'react';

import { discardFirst } from '@/features/shell/confirm-dialog';
import { errorMessage } from '@/features/shell/error-message';
import { useOnlineOnly } from '@/features/shell/offline';

/**
 * The name of a Vorlage (spec 0142): „Als Vorlage speichern“ (REQ-001, the training's name
 * prefilled) and „Umbenennen“ (AC-010). Online only (AC-005): offline „Speichern“ is off with the
 * hint. `onSave` throws to keep the sheet open with its message.
 */
export function TemplateNameSheet(props: {
  visible: boolean;
  title: string;
  initialName: string;
  onSave: (name: string) => void;
  onClose: () => void;
  testID: string;
}) {
  const online = useOnlineOnly();
  const [name, setName] = useState(props.initialName);
  const [error, setError] = useState<string>();
  // AC-004: the rule shows once the name was touched, also for an emptied field.
  const [touched, setTouched] = useState(false);
  const problem = templateNameProblem(name);
  const shownProblem = touched ? problem : undefined;

  const save = () => {
    if (problem || online.disabled) return;
    try {
      props.onSave(name.trim());
    } catch (caught) {
      setError(errorMessage(caught));
    }
  };

  return (
    <Sheet
      visible={props.visible}
      size="s"
      title={props.title}
      // Spec 0170, AC-006 (SP-03).
      onClose={() =>
        discardFirst(name !== props.initialName, props.onClose, `${props.testID}-discard`)
      }
      testID={props.testID}
      actions={{
        primary: {
          label: 'Speichern',
          icon: 'check',
          onPress: save,
          disabled: online.disabled || problem !== undefined,
          hint: online.hint ?? shownProblem,
          testID: `${props.testID}-save`,
        },
      }}
      footer={
        error ? (
          <Text variant="small" color="warn" testID={`${props.testID}-error`}>
            {error}
          </Text>
        ) : undefined
      }
    >
      <TextField
        label="Name"
        placeholder="z. B. Oberkörper A"
        value={name}
        onChangeText={(value) => {
          setName(value);
          setTouched(true);
          setError(undefined);
        }}
        onSubmitEditing={save}
        returnKeyType="done"
        maxLength={WORKOUT_NAME_MAX}
        error={shownProblem}
        editable={!online.disabled}
        autoFocus
        testID={`${props.testID}-name`}
      />
    </Sheet>
  );
}
