import {
  hasExtraWeight,
  offersExtraWeight,
  readSetForm,
  setFormFields,
  setFormTexts,
  type SetFormField,
  type SetFormTexts,
  type SetValues,
} from '@housekeeping/core';
import { Button, Chip, Row, Sheet, Stack, Text, TextField } from '@housekeeping/ui';
import { useState } from 'react';
import { View, type TextInputProps } from 'react-native';

/** What „Satz bearbeiten“ shows: a set of an exercise, or a new one (`setId` undefined). */
export interface SetEditorRequest {
  exerciseId: string;
  exerciseName: string;
  logType: string;
  setId?: string;
  values?: SetValues;
  done: boolean;
  /** Spec 0140, AC-006: the Soll of a planned training: no „Abgehakt“. */
  plan?: boolean;
}

const KEYBOARDS: Record<SetFormField['keyboard'], TextInputProps['keyboardType']> = {
  number: 'number-pad',
  decimal: 'decimal-pad',
  time: 'numbers-and-punctuation',
};

/**
 * „Satz bearbeiten“ (spec 0132, REQ-004): the fields of the Erfassungsart, „Abgehakt“, „Speichern“
 * and „Satz löschen“; a refused value says why and keeps „Speichern“ off (AC-020). „Wiederholungen“
 * shows its weight only after „Zusatzgewicht“ or when the set has one (spec 0144, REQ-010).
 */
export function SetEditor(props: {
  visible: boolean;
  request: SetEditorRequest;
  onClose: () => void;
  onSave: (values: SetValues, done: boolean) => void;
  onDelete: () => void;
}) {
  const { request } = props;
  const [extraWeight, setExtraWeight] = useState(() => hasExtraWeight(request.values));
  const revealed = extraWeight && !hasExtraWeight(request.values);
  const fields = setFormFields(request.logType, { extraWeight });
  const [texts, setTexts] = useState<SetFormTexts>(() =>
    setFormTexts(request.values, request.logType),
  );
  const [done, setDone] = useState(request.done);
  const result = readSetForm(texts, request.logType, { extraWeight });
  const isNew = request.setId === undefined;
  const save = () => {
    if (result.values) props.onSave(result.values, done);
  };
  return (
    <Sheet
      visible={props.visible}
      onClose={props.onClose}
      title={request.plan ? 'Soll-Satz' : 'Satz bearbeiten'}
      size="s"
      testID="set-editor"
      actions={{
        primary: {
          label: isNew ? 'Hinzufügen' : 'Speichern',
          onPress: save,
          disabled: result.values === undefined,
          hint: result.missing ?? (result.values ? undefined : 'Bitte die Eingabe prüfen'),
          testID: 'set-save',
        },
      }}
    >
      <Stack gap={18}>
        <Text variant="bodyStrong" testID="set-editor-exercise">
          {request.exerciseName}
        </Text>
        <Row gap={12} align="flex-start">
          {fields.map((field, index) => (
            <View key={field.key} style={{ flex: 1 }}>
              <TextField
                label={field.label}
                placeholder={field.placeholder}
                value={texts[field.key] ?? ''}
                onChangeText={(value) => setTexts((before) => ({ ...before, [field.key]: value }))}
                keyboardType={KEYBOARDS[field.keyboard]}
                maxLength={field.keyboard === 'time' ? 8 : 7}
                // After „Zusatzgewicht“ the new weight field takes the keyboard.
                autoFocus={field.key === 'weightKg' && revealed ? true : index === 0 && !revealed}
                onSubmitEditing={save}
                returnKeyType="done"
                error={result.errors[field.key]}
                testID={`set-field-${field.key}`}
              />
            </View>
          ))}
        </Row>
        <Row gap={8} wrap>
          {offersExtraWeight(request.logType) && !extraWeight ? (
            <Chip
              label="Zusatzgewicht"
              icon="plus"
              selected={false}
              onPress={() => setExtraWeight(true)}
              testID="set-extra-weight"
            />
          ) : null}
          {request.plan ? null : (
            <Chip
              label="Abgehakt"
              icon="check"
              selected={done}
              onPress={() => setDone((before) => !before)}
              testID="set-done"
            />
          )}
        </Row>
        {isNew ? null : (
          <Button
            label="Satz löschen"
            icon="trash"
            variant="ghost"
            onPress={props.onDelete}
            testID="set-delete"
          />
        )}
      </Stack>
    </Sheet>
  );
}
