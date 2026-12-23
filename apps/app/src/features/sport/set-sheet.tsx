import {
  exerciseLogType,
  followSetSheet,
  readSetSheet,
  setFieldText,
  setValuesText,
  WORKOUT_ITEM_NOTE_MAX,
  type Id,
  type SetFormField,
  type SetFormTexts,
  type SetSheetReference,
  type SetValues,
} from '@housekeeping/core';
import {
  Button,
  KEEPS_FIELD,
  Row,
  Sheet,
  Stack,
  Text,
  TextField,
  useTheme,
} from '@housekeeping/ui';
import { useState } from 'react';
import { Pressable, View, type TextInputProps } from 'react-native';

import { discardFirst } from '@/features/shell/confirm-dialog';

import { useTypedValues } from './typed-values';

// Spec 0170, AC-004 (SP-11): a time takes the number pad with its comma („1,30“ = „1:30“); Safari
// has no pad with a colon and showed the letters for „numbers-and-punctuation“.
const KEYBOARDS: Record<SetFormField['keyboard'], TextInputProps['keyboardType']> = {
  number: 'number-pad',
  decimal: 'decimal-pad',
  time: 'decimal-pad',
};

/** What the sheet „Satz N“ edits (spec 0159, REQ-003, REQ-005). */
export interface SetSheetRequest {
  title: string;
  fields: SetFormField[];
  /** In a training empty for an open or new set; in a plan the plan. */
  texts: SetFormTexts;
  reference: SetSheetReference | undefined;
  /** Spec 0201, REQ-011 (SA11-03): „Zuletzt …“ beside the plan when last time was different. */
  lastReference?: SetSheetReference;
  /** Spec 0231, REQ-003: „Wie Satz 1: 8 × 62,5 kg“, entered with one tap. */
  repeat?: SetSheetReference;
  note: string;
  /** A set that exists: „Satz löschen“. */
  existing: boolean;
  /** A done set in a training: emptied, it is open again („Wieder offen“). */
  reopens: boolean;
  exercise: Pick<Parameters<typeof readSetSheet>[1], 'logType' | 'addedWeight' | 'sets'>;
}

/** Spec 0201, REQ-005: the open set as it is now on the device, and who changed it last. */
export interface SetSheetLive {
  texts: SetFormTexts;
  /** „10 × 25 kg“. */
  valuesText: string;
  /** The first name of someone else; undefined for me or unknown. */
  by: string | undefined;
}

/**
 * Spec 0201, REQ-005 (SA11-12): what the sheet says when the set was saved elsewhere while I had
 * typed into it.
 */
function savedMeanwhileText(live: Pick<SetSheetLive, 'valuesText' | 'by'>): string {
  const who = live.by ? `${live.by} hat den Satz` : 'Der Satz wurde';
  const did = live.by ? 'gerade gespeichert' : 'gerade anderswo gespeichert';
  return `${who} ${did} (${live.valuesText}) – speicherst du, gilt deins.`;
}

/**
 * Spec 0159, REQ-003: the sheet of one set: above the fields its plan (or „Zuletzt“, „Wie Satz N“)
 * as a line that fills them with one tap; the fields, the Notiz and „Satz löschen“. The fields
 * start empty in a training, so nothing looks entered that was not.
 */
export function SetSheet(props: {
  visible: boolean;
  request: SetSheetRequest;
  workoutId: Id;
  live?: SetSheetLive;
  onSave: (values: SetValues, note: string | null) => void;
  /** „Wie Satz 1 … eintragen“: saved as the set done last, with the Notiz typed so far. */
  onRepeat: (values: SetValues, note: string | null) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const { request } = props;
  const [texts, setTexts] = useState<SetFormTexts>(request.texts);
  const [note, setNote] = useState(request.note);
  // Spec 0201, REQ-005: what the fields were last set to — at the opening, or by a save elsewhere.
  const [base, setBase] = useState<SetFormTexts>(request.texts);
  const [meanwhile, setMeanwhile] = useState<string>();
  // Adjusted while rendering (React's „storing information from previous renders“), not in an
  // effect: only when the set itself changed on the device.
  const live = props.live;
  const incomingKey = JSON.stringify(live?.texts ?? null);
  const [seenKey, setSeenKey] = useState(incomingKey);
  if (incomingKey !== seenKey) {
    setSeenKey(incomingKey);
    if (live) {
      const followed = followSetSheet({ base, typed: texts, incoming: live.texts });
      setTexts(followed.texts);
      if (followed.clash) setMeanwhile(savedMeanwhileText(live));
      setBase(live.texts);
    }
  }
  // Spec 0170, AC-006, AC-007 (SP-03): typed values are not lost by a tap beside the sheet.
  const dirty =
    note !== request.note ||
    request.fields.some((field) => (texts[field.key] ?? '') !== (base[field.key] ?? ''));
  const read = readSetSheet(texts, request.exercise);
  const reopening = request.reopens && read.empty;
  const typedNote = note.trim() === '' ? null : note;
  const save = () => {
    if (read.values && (!read.empty || reopening)) props.onSave(read.values, typedNote);
  };
  const typedValues = read.values
    ? setValuesText(read.values, exerciseLogType(request.exercise))
    : '';
  useTypedValues(
    props.visible
      ? {
          workoutId: props.workoutId,
          text:
            dirty && read.values && !read.empty
              ? `${request.title}: ${[typedValues, note.trim()].filter(Boolean).join(', ')}`
              : undefined,
          save,
          close: props.onClose,
        }
      : undefined,
  );
  const references = [request.reference, request.lastReference].flatMap((item) =>
    item ? [item] : [],
  );
  const { repeat } = request;
  const fill = (reference: SetSheetReference) => {
    const filled: SetFormTexts = {};
    for (const field of request.fields) {
      const value = reference.values[field.key];
      filled[field.key] = value === undefined ? '' : setFieldText(field.key, value);
    }
    setTexts(filled);
  };
  return (
    <Sheet
      visible={props.visible}
      onClose={() => discardFirst(dirty, props.onClose, 'set-sheet-discard')}
      title={request.title}
      size="s"
      testID="set-sheet"
      actions={{
        primary: {
          label: reopening ? 'Wieder offen' : 'Speichern',
          onPress: save,
          disabled: read.values === undefined || (read.empty && !reopening),
          hint: read.values === undefined ? 'Bitte die Eingabe prüfen' : undefined,
          testID: 'set-sheet-save',
        },
      }}
    >
      <Stack gap={16}>
        {references.length > 0 || repeat ? (
          <Stack gap={8}>
            {references.map((reference, index) => (
              <ReferenceLine
                key={reference.label}
                reference={reference}
                action="übernehmen"
                onPress={() => fill(reference)}
                testID={index === 0 ? 'set-sheet-take' : 'set-sheet-take-last'}
              />
            ))}
            {repeat ? (
              <ReferenceLine
                reference={repeat}
                action="eintragen"
                onPress={() => props.onRepeat(repeat.values, typedNote)}
                testID="set-sheet-repeat"
              />
            ) : null}
          </Stack>
        ) : null}
        {meanwhile ? (
          <Text variant="small" color="warn" testID="set-sheet-meanwhile">
            {meanwhile}
          </Text>
        ) : null}
        <Row gap={12} align="flex-start">
          {request.fields.map((field, index) => (
            <View key={field.key} style={{ flex: 1 }}>
              <TextField
                label={field.label}
                value={texts[field.key] ?? ''}
                onChangeText={(value) => setTexts((before) => ({ ...before, [field.key]: value }))}
                keyboardType={KEYBOARDS[field.keyboard]}
                maxLength={field.keyboard === 'time' ? 8 : 7}
                autoFocus={index === 0}
                onSubmitEditing={save}
                returnKeyType="done"
                error={read.errors[field.key]}
                testID={`set-sheet-${field.key}`}
              />
            </View>
          ))}
        </Row>
        <TextField
          label="Notiz (optional)"
          placeholder="z. B. Schulter zwickt"
          value={note}
          onChangeText={setNote}
          multiline
          maxLength={WORKOUT_ITEM_NOTE_MAX}
          testID="set-sheet-note"
        />
        {request.existing ? (
          <Button
            label="Satz löschen"
            icon="trash"
            variant="ghost"
            onPress={props.onDelete}
            testID="set-sheet-delete"
          />
        ) : null}
      </Stack>
    </Sheet>
  );
}

/**
 * „Plan: 8 × 60 kg – übernehmen“ fills the fields; „Wie Satz 1: 8 × 62,5 kg – eintragen“ saves
 * (spec 0231, Entscheidung 6).
 */
function ReferenceLine(props: {
  reference: SetSheetReference;
  action: 'übernehmen' | 'eintragen';
  onPress: () => void;
  testID: string;
}) {
  const theme = useTheme();
  const line = `${props.reference.label}: ${props.reference.text}`;
  return (
    <Pressable
      // Spec 0200, REQ-006 (SH11-07): a value button (spec 0176): field and keyboard stay.
      {...KEEPS_FIELD}
      accessibilityRole="button"
      accessibilityLabel={`${line} ${props.action}`}
      onPress={props.onPress}
      hitSlop={4}
      testID={props.testID}
      style={({ pressed }) => ({
        minHeight: 44,
        justifyContent: 'center',
        paddingHorizontal: 12,
        borderRadius: theme.shape.radius.control,
        backgroundColor: theme.colors.surfaceSunken,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Row gap={8}>
        <Text color="muted" style={{ flex: 1, fontVariant: ['tabular-nums'] }}>
          {line}
        </Text>
        <Text variant="bodyStrong" color="accent">
          {props.action}
        </Text>
      </Row>
    </Pressable>
  );
}
