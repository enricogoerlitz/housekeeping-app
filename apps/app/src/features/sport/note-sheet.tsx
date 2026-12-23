import { durationMinutesError, WORKOUT_ITEM_NOTE_MAX, type Id } from '@housekeeping/core';
import { Chip, Row, Sheet, Stack, TextField } from '@housekeeping/ui';
import { useState, type ReactNode } from 'react';

import { discardFirst } from '@/features/shell/confirm-dialog';

import { useSheetOpening } from './sheet-opening';
import { useTypedValues } from './typed-values';

// Spec 0148: the small sheets of a training's page. They write through the offline queue, so they
// work without network and never show an offline hint.

/**
 * The Notiz of a training, an exercise or a set (REQ-002, REQ-004, REQ-006): multi-line, emptied
 * and saved it is gone.
 */
function NoteSheet(props: {
  visible: boolean;
  workoutId: Id;
  /** E.g. „Notiz zu Satz 2“. */
  title: string;
  initial: string;
  maxLength: number;
  /** Spec 0161: a route's Notiz is one line. */
  singleLine?: boolean;
  onSave: (text: string | null) => void;
  onClose: () => void;
  testID: string;
}) {
  const [text, setText] = useState(props.initial);
  const save = () => props.onSave(text.trim() === '' ? null : text);
  const dirty = text !== props.initial;
  useTypedValues(
    props.visible
      ? {
          workoutId: props.workoutId,
          text: dirty ? `${props.title}: „${text.trim()}“` : undefined,
          save,
          close: props.onClose,
        }
      : undefined,
  );
  return (
    <Sheet
      visible={props.visible}
      // Spec 0170, AC-006 (SP-03): typed text is not lost by a tap beside the sheet.
      onClose={() => discardFirst(dirty, props.onClose, `${props.testID}-discard`)}
      title={props.title}
      size="s"
      testID={props.testID}
      actions={{ primary: { label: 'Speichern', onPress: save, testID: `${props.testID}-save` } }}
    >
      <TextField
        label="Notiz"
        placeholder="z. B. Schulter zwickt"
        value={text}
        onChangeText={setText}
        multiline={!props.singleLine}
        autoFocus
        maxLength={props.maxLength}
        testID={`${props.testID}-text`}
      />
    </Sheet>
  );
}

/** What a Notiz sheet edits: its title, the text it starts with and where it saves. */
export interface NoteRequest {
  /** The training (or Vorlage) it belongs to. */
  workoutId: Id;
  title: string;
  initial: string;
  save: (text: string | null) => void;
  /** Spec 0161: one line of at most this many characters (a route's Notiz). */
  singleLine?: { maxLength: number };
}

/**
 * One Notiz sheet for a page: `open` shows it for a request, `sheet` goes into the page. Call `open`
 * inside the tap: on the iPhone the keyboard comes with it (spec 0154, AC-001).
 */
export function useNoteSheet(testID: string): {
  open: (request: NoteRequest) => void;
  sheet: ReactNode;
} {
  const opening = useSheetOpening<NoteRequest>();
  const { shown, close } = opening;
  const open = (request: NoteRequest) => opening.open(request, 'text');
  const sheet = shown ? (
    <NoteSheet
      // Spec 0154, AC-002: its own key beside the page's other sheets (Dauer, Nächstes Mal).
      key={`note-${shown.opening}`}
      visible={shown.visible}
      workoutId={shown.value.workoutId}
      title={shown.value.title}
      initial={shown.value.initial}
      maxLength={shown.value.singleLine?.maxLength ?? WORKOUT_ITEM_NOTE_MAX}
      singleLine={shown.value.singleLine !== undefined}
      onSave={(text) => {
        close();
        shown.value.save(text);
      }}
      onClose={close}
      testID={testID}
    />
  ) : null;
  return { open, sheet };
}

/** Quick choices of „Dauer“ in minutes, as in „Training eintragen“. */
const QUICK_MINUTES = [30, 45, 60, 90] as const;

/**
 * REQ-004, AC-011: „Dauer“ in minutes, 1 to 1440; empty takes it away. Spec 0230, REQ-003: `person`
 * in a training of several, whose it is.
 */
export function DurationSheet(props: {
  visible: boolean;
  workoutId: Id;
  person?: string;
  initial: string;
  onSave: (minutes: number | null) => void;
  onClose: () => void;
}) {
  const [minutes, setMinutes] = useState(props.initial);
  const empty = minutes.trim() === '';
  const error = empty ? undefined : durationMinutesError(minutes);
  const dirty = minutes !== props.initial;
  const save = () => props.onSave(empty ? null : Number(minutes.trim()));
  const title = props.person ? `Dauer · ${props.person}` : 'Dauer';
  useTypedValues(
    props.visible
      ? {
          workoutId: props.workoutId,
          text:
            dirty && !empty && error === undefined ? `${title}: ${minutes.trim()} min` : undefined,
          save,
          close: props.onClose,
        }
      : undefined,
  );
  return (
    <Sheet
      visible={props.visible}
      onClose={() => discardFirst(dirty, props.onClose, 'duration-discard')}
      title={title}
      size="s"
      testID="duration-sheet"
      actions={{
        primary: {
          label: 'Speichern',
          disabled: error !== undefined,
          hint: error,
          onPress: save,
          testID: 'duration-save',
        },
      }}
    >
      <Stack gap={12}>
        <TextField
          label="Dauer in Minuten (optional)"
          placeholder="z. B. 45"
          value={minutes}
          onChangeText={(value) => setMinutes(value.replace(/[^\d]/g, ''))}
          keyboardType="number-pad"
          maxLength={4}
          autoFocus
          error={error}
          testID="duration-minutes"
        />
        <Row wrap gap={8}>
          {QUICK_MINUTES.map((quick) => (
            <Chip
              key={quick}
              label={`${quick} min`}
              selected={minutes === String(quick)}
              onPress={() => setMinutes(String(quick))}
              testID={`duration-${quick}`}
            />
          ))}
        </Row>
      </Stack>
    </Sheet>
  );
}
