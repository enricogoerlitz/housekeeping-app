import { durationMinutesError, WORKOUT_ITEM_NOTE_MAX } from '@housekeeping/core';
import { Chip, openKeyboardNow, Row, Sheet, Stack, TextField } from '@housekeeping/ui';
import { useCallback, useState, type ReactNode } from 'react';

// Spec 0148: the small sheets of a training's page. They write through the offline queue, so they
// work without network and never show an offline hint.

/**
 * The Notiz of a training, an exercise or a set (REQ-002, REQ-004, REQ-006): multi-line, emptied
 * and saved it is gone.
 */
function NoteSheet(props: {
  visible: boolean;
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
  return (
    <Sheet
      visible={props.visible}
      onClose={props.onClose}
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
  const [shown, setShown] = useState<{ request: NoteRequest; opening: number }>();
  const [visible, setVisible] = useState(false);
  const open = useCallback((request: NoteRequest) => {
    openKeyboardNow();
    setShown((before) => ({ request, opening: (before?.opening ?? 0) + 1 }));
    setVisible(true);
  }, []);
  const sheet = shown ? (
    <NoteSheet
      // Spec 0154, AC-002: its own key beside the page's other sheets (Dauer, Nächstes Mal).
      key={`note-${shown.opening}`}
      visible={visible}
      title={shown.request.title}
      initial={shown.request.initial}
      maxLength={shown.request.singleLine?.maxLength ?? WORKOUT_ITEM_NOTE_MAX}
      singleLine={shown.request.singleLine !== undefined}
      onSave={(text) => {
        setVisible(false);
        shown.request.save(text);
      }}
      onClose={() => setVisible(false)}
      testID={testID}
    />
  ) : null;
  return { open, sheet };
}

/** Quick choices of „Dauer“ in minutes, as in „Training eintragen“. */
const QUICK_MINUTES = [30, 45, 60, 90] as const;

/** REQ-004, AC-011: „Dauer“ in minutes, 1 to 1440; empty takes it away. */
export function DurationSheet(props: {
  visible: boolean;
  initial: string;
  onSave: (minutes: number | null) => void;
  onClose: () => void;
}) {
  const [minutes, setMinutes] = useState(props.initial);
  const empty = minutes.trim() === '';
  const error = empty ? undefined : durationMinutesError(minutes);
  return (
    <Sheet
      visible={props.visible}
      onClose={props.onClose}
      title="Dauer"
      size="s"
      testID="duration-sheet"
      actions={{
        primary: {
          label: 'Speichern',
          disabled: error !== undefined,
          hint: error,
          onPress: () => props.onSave(empty ? null : Number(minutes.trim())),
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
