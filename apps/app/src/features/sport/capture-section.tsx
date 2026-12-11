import {
  addCaptureImage,
  prepareCaptureImage,
  removeCaptureImage,
  useCaptureImages,
  usePhoto,
  type CaptureImage,
  type WorkoutListItem,
} from '@housekeeping/api';
import {
  captureButtonLabel,
  captureDisplayLines,
  captureWaitingText,
  newCaptureLines,
  parseCaptureLine,
  setCapture,
  WORKOUT_CAPTURE_LIMITS,
  WORKOUT_CAPTURE_MAX,
  WORKOUT_CAPTURE_PHOTOS_MAX,
} from '@housekeeping/core';
import {
  Button,
  Icon,
  IconButton,
  Photo,
  pickImageFiles,
  Row,
  Stack,
  Text,
  toast,
  useBreakpoint,
  useImageDropAndPaste,
  useTheme,
} from '@housekeeping/ui';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { DictationField } from '@/features/shell/dictation-field';
import { errorMessage } from '@/features/shell/error-message';
import { useOnlineOnly } from '@/features/shell/offline';
import { pasteKeys } from '@/features/shell/photo-window';
import { usePromptDictation } from '@/lib/use-prompt-dictation';

import { CaptureSheet, type CaptureRequest } from './capture-sheet';
import { useTrainingChange } from './training-change';

/** The Mitschrift is saved this long after the last keystroke (spec 0132, Entscheidung 18). */
const CAPTURE_SAVE_DELAY_MS = 1000;
const TILE = 72;

/**
 * The Mitschrift (spec 0132, REQ-009; spec 0135, REQ-003 – REQ-009): free text with dictation,
 * saved with the training 1 s after the last keystroke and on leaving; new pictures as tiles
 * („Bild anhängen“, on the desktop also pasting and dropping), stored ones with ✓; „N Zeilen
 * eintragen“ opens „Aus der Mitschrift“. Entered lines show struck through while the field is not
 * being edited. Offline the lines the app cannot read and the pictures wait visibly for the AI.
 * Used by the Trainingsmodus (`training-capture`) and the page of a training (`workout-page-capture`).
 */
export function CaptureSection(props: {
  workout: WorkoutListItem;
  readOnly: boolean;
  testID: string;
}) {
  const { workout, readOnly, testID } = props;
  const change = useTrainingChange(workout.id);
  const online = useOnlineOnly();
  const { isPhone } = useBreakpoint();
  const images = useCaptureImages(workout.id);
  const [text, setText] = useState(workout.capture ?? '');
  const [dirty, setDirty] = useState(false);
  const [editing, setEditing] = useState(false);
  const [sheet, setSheet] = useState<{ request: CaptureRequest; opening: number }>();
  const [sheetVisible, setSheetVisible] = useState(false);
  const pending = useRef<string | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const changeRef = useRef(change);
  useEffect(() => {
    changeRef.current = change;
  }, [change]);

  // A new state from elsewhere (an entered proposal, another device) shows while nothing waits.
  const shownCapture = workout.capture ?? '';
  useEffect(() => {
    if (pending.current === undefined) setText(shownCapture);
  }, [shownCapture]);

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = undefined;
    const value = pending.current;
    pending.current = undefined;
    if (value === undefined) return;
    changeRef.current((current) => setCapture(current, value));
    setDirty(false);
  }, []);
  // Leaving saves what was typed last.
  useEffect(() => flush, [flush]);

  const typing = (value: string) => {
    setText(value);
    setDirty(true);
    pending.current = value;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, CAPTURE_SAVE_DELAY_MS);
  };
  const dictation = usePromptDictation({ value: text, onChangeText: typing, onSend: () => {} });

  const lines = useMemo(() => newCaptureLines(text), [text]);
  const readable = lines.filter((line) => parseCaptureLine(line) !== undefined).length;
  const forAi = lines.length - readable;
  const offline = online.offline;
  const enterable = offline ? readable > 0 : lines.length > 0 || images.length > 0;
  const waiting = offline && (forAi > 0 || images.length > 0);
  const label = captureButtonLabel(lines.length, images.length);

  const stored = workout.capturePhotos ?? [];
  const room = Math.min(
    WORKOUT_CAPTURE_LIMITS.photos - images.length,
    WORKOUT_CAPTURE_PHOTOS_MAX - stored.length - images.length,
  );
  const [preparing, setPreparing] = useState(false);
  const attach = useCallback(
    async (files: readonly Blob[]) => {
      setPreparing(true);
      try {
        for (const file of files) {
          await addCaptureImage(workout.id, await prepareCaptureImage(file));
        }
      } catch (error) {
        toast.show({ message: errorMessage(error) });
      } finally {
        setPreparing(false);
      }
    },
    [workout.id],
  );
  const pick = () => pickImageFiles((files) => void attach(files.slice(0, Math.max(room, 0))));
  const desktop = Platform.OS === 'web' && !isPhone;
  const canAttach = !readOnly && room > 0;
  const dragging = useImageDropAndPaste(desktop && canAttach && !sheetVisible, (file) => {
    void attach([file]);
  });

  const open = () => {
    flush();
    setEditing(false);
    setSheet((before) => ({
      request: { lines, imageIds: offline ? [] : images.map((image) => image.id) },
      opening: (before?.opening ?? 0) + 1,
    }));
    setSheetVisible(true);
  };

  const status =
    dirty || text.trim() === ''
      ? undefined
      : workout.sync === 'pending'
        ? 'wird gesendet'
        : workout.sync === 'saved'
          ? 'gespeichert'
          : undefined;
  const display = captureDisplayLines(text);
  const hasDone = display.some((line) => line.done);
  const showLines = hasDone && !editing && !dirty;

  return (
    <Stack gap={8}>
      <Row justify="space-between">
        <Text variant="smallStrong" color="muted">
          MITSCHRIFT
        </Text>
        {status ? (
          <Row gap={4}>
            {status === 'gespeichert' ? <Icon name="check" size={14} color="muted" /> : null}
            <Text variant="small" color="muted" testID={`${testID}-status`}>
              {status}
            </Text>
          </Row>
        ) : null}
      </Row>
      {stored.length > 0 || images.length > 0 ? (
        <View
          testID={`${testID}-images`}
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}
        >
          {stored.map((path, index) => (
            <StoredTile key={path} path={path} index={index} testID={testID} />
          ))}
          {images.map((image, index) => (
            <NewTile
              key={image.id}
              image={image}
              index={index}
              disabled={readOnly}
              onRemove={() => void removeCaptureImage(workout.id, image.id)}
              testID={testID}
            />
          ))}
        </View>
      ) : null}
      {showLines ? (
        <CaptureLines
          lines={display}
          readOnly={readOnly}
          onPress={() => setEditing(true)}
          testID={`${testID}-lines`}
        />
      ) : (
        <DictationField
          accessibilityLabel="Mitschrift"
          placeholder="z. B. bank 3x8 75"
          value={text}
          onChangeText={typing}
          dictation={dictation}
          onBlur={() => {
            flush();
            setEditing(false);
          }}
          autoFocus={editing}
          multiline
          numberOfLines={4}
          maxLength={WORKOUT_CAPTURE_MAX}
          editable={!readOnly}
          testID={testID}
        />
      )}
      {waiting ? (
        <Text variant="small" color="muted" testID={`${testID}-waiting`}>
          {captureWaitingText(forAi, images.length)}
        </Text>
      ) : null}
      {readOnly ? null : (
        <Row gap={8} wrap>
          {canAttach ? (
            <Button
              label="Bild anhängen"
              icon="image"
              variant="secondary"
              size="sm"
              disabled={preparing}
              onPress={pick}
              testID={`${testID}-attach`}
            />
          ) : null}
          <Button
            label={label}
            icon="sparkles"
            size="sm"
            disabled={!enterable}
            hint={
              enterable
                ? undefined
                : waiting
                  ? captureWaitingText(forAi, images.length)
                  : 'Nichts Neues in der Mitschrift'
            }
            onPress={open}
            testID={`${testID}-enter`}
          />
        </Row>
      )}
      {desktop && canAttach ? (
        <Text variant="small" color={dragging ? 'accent' : 'muted'} testID={`${testID}-drop-hint`}>
          {dragging
            ? 'Zum Anhängen hier loslassen'
            : `Screenshots hierher ziehen oder mit ${pasteKeys()} einfügen`}
        </Text>
      ) : null}
      {sheet ? (
        <CaptureSheet
          key={sheet.opening}
          visible={sheetVisible}
          workout={workout}
          request={sheet.request}
          onClose={() => setSheetVisible(false)}
        />
      ) : null}
    </Stack>
  );
}

/** Entered lines struck through and pale (Entscheidung 2); a tap edits the field. */
function CaptureLines(props: {
  lines: { text: string; done: boolean }[];
  readOnly: boolean;
  onPress: () => void;
  testID: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole={props.readOnly ? undefined : 'button'}
      accessibilityLabel={props.readOnly ? undefined : 'Mitschrift bearbeiten'}
      disabled={props.readOnly}
      onPress={props.onPress}
      testID={props.testID}
      style={{
        minHeight: 96,
        paddingHorizontal: 14,
        paddingVertical: 10,
        gap: 2,
        borderRadius: theme.shape.radius.input,
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface,
      }}
    >
      {props.lines.map((line, index) => (
        <Text
          key={index}
          color={line.done ? 'muted' : undefined}
          style={line.done ? { textDecorationLine: 'line-through', opacity: 0.7 } : undefined}
          testID={line.done ? `${props.testID}-done-${index}` : `${props.testID}-line-${index}`}
        >
          {line.text || ' '}
        </Text>
      ))}
    </Pressable>
  );
}

function NewTile(props: {
  image: CaptureImage;
  index: number;
  disabled: boolean;
  onRemove: () => void;
  testID: string;
}) {
  const uri = useMemo(() => URL.createObjectURL(props.image.small), [props.image.small]);
  useEffect(() => () => URL.revokeObjectURL(uri), [uri]);
  const name = `Neues Bild ${props.index + 1}`;
  return (
    <View style={{ width: TILE, gap: 2, alignItems: 'center' }}>
      <Photo
        source={{ uri }}
        width={TILE}
        aspectRatio={1}
        alt={name}
        testID={`${props.testID}-image-${props.index}`}
      />
      <IconButton
        icon="x"
        size={32}
        label={`${name} entfernen`}
        disabled={props.disabled}
        onPress={props.onRemove}
        testID={`${props.testID}-image-remove-${props.index}`}
      />
    </View>
  );
}

/** A read picture, stored small at the training, with ✓ (AC-025). */
function StoredTile(props: { path: string; index: number; testID: string }) {
  const theme = useTheme();
  const photo = usePhoto(props.path);
  return (
    <View style={{ width: TILE }}>
      <Photo
        source={photo.uri ? { uri: photo.uri } : undefined}
        loading={photo.loading}
        width={TILE}
        aspectRatio={1}
        alt={`Eingetragenes Bild ${props.index + 1}`}
        testID={`${props.testID}-photo-${props.index}`}
      />
      <View
        style={{
          position: 'absolute',
          right: 4,
          bottom: 4,
          width: 20,
          height: 20,
          borderRadius: 10,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.colors.success,
        }}
      >
        <Icon name="check" size={12} color="onSuccess" />
      </View>
    </View>
  );
}
