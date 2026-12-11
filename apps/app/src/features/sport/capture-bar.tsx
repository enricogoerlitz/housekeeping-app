import {
  addCaptureImage,
  enterCaptureParts,
  prepareCaptureImage,
  readCaptureAsync,
  removeCaptureImage,
  storeCaptureImages,
  useCaptureImages,
  useExercises,
  useMembers,
  usePhoto,
  useSportTypes,
  useWorkouts,
  type CaptureImage,
  type WorkoutListItem,
} from '@housekeeping/api';
import {
  captureEnteredText,
  captureForm,
  capturePartsRest,
  capturePlaceholder,
  captureReadingText,
  captureWaitingText,
  mergeAiReading,
  groupPartners,
  readCaptureLocally,
  setCapture,
  splitCaptureByPerson,
  WORKOUT_CAPTURE_LIMITS,
  WORKOUT_CAPTURE_MAX,
  WORKOUT_CAPTURE_PHOTOS_MAX,
  type CaptureEntered,
  type CaptureReading,
} from '@housekeeping/core';
import {
  Button,
  Icon,
  IconButton,
  Photo,
  pickImageFiles,
  Row,
  ScrollRow,
  Section,
  Text,
  toast,
  useBreakpoint,
  useImageDropAndPaste,
  TAB_BAR_HEIGHT,
  useBottomInset,
  useKeyboard,
  useTheme,
  useToastClearance,
} from '@housekeeping/ui';
import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import {
  Platform,
  View,
  type HostInstance,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { DictationField } from '@/features/shell/dictation-field';
import { errorMessage } from '@/features/shell/error-message';
import { useOnlineOnly } from '@/features/shell/offline';
import { pasteKeys } from '@/features/shell/photo-window';
import { usePromptDictation } from '@/lib/use-prompt-dictation';

import { useLightSets } from './capture-glow';
import { firstName, useMemberNames } from './sport-labels';
import { useTrainingChange } from './training-change';

/** The draft is saved this long after the last keystroke (spec 0132, Entscheidung 18). */
const CAPTURE_SAVE_DELAY_MS = 1000;
/** The field grows to about five lines, then scrolls (spec 0149, REQ-001). */
const GROW_LINES = 5;
const TILE = 56;
const STORED_TILE = 72;

/**
 * Spec 0149, REQ-001: the bar with the Mitschrift at the bottom of a page. `ref` is the view around
 * it, which takes the returned props.
 * - It rides on the keyboard only for its own field. Typing into a value of the table it would lie
 *   on that row: then it stays out of sight until the keyboard goes.
 * - The toast („3 Sätze eingetragen · Rückgängig“) stands above it, over the tab bar (`tabs`) or
 *   over the bottom edge of a page without one, also right after the keyboard went.
 */
export function useCaptureDock(
  ref: RefObject<HostInstance | null>,
  below: 'tabs' | 'edge',
): {
  style: StyleProp<ViewStyle>;
  pointerEvents: 'box-none' | 'none';
  onLayout: (event: LayoutChangeEvent) => void;
} {
  const keyboard = useKeyboard();
  const { isPhone } = useBreakpoint();
  const bottomEdge = useBottomInset();
  const focused = useIsFocused();
  const [height, setHeight] = useState<number | undefined>();
  const under = below === 'tabs' ? (isPhone ? TAB_BAR_HEIGHT : 0) : -bottomEdge;
  useToastClearance(focused && height !== undefined ? height + under : undefined);
  const [typingElsewhere, setTypingElsewhere] = useState(false);
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const look = () => {
      const node = ref.current as unknown;
      const field = document.activeElement;
      const typing =
        field instanceof HTMLInputElement ||
        field instanceof HTMLTextAreaElement ||
        (field instanceof HTMLElement && field.isContentEditable);
      setTypingElsewhere(typing && node instanceof HTMLElement && !node.contains(field));
    };
    look();
    document.addEventListener('focusin', look);
    document.addEventListener('focusout', look);
    return () => {
      document.removeEventListener('focusin', look);
      document.removeEventListener('focusout', look);
    };
  }, [ref]);
  const away = keyboard.open && typingElsewhere;
  return {
    style: away ? { opacity: 0 } : null,
    pointerEvents: away ? 'none' : 'box-none',
    onLayout: (event) => setHeight(event.nativeEvent.layout.height),
  };
}

/**
 * The Mitschrift at the bottom of a training's page and „Im Studio“ (spec 0149, REQ-001, REQ-002):
 * a chat line that grows to five lines, 🖼 and 🎤 inside, „Eintragen“ beside it; new pictures as
 * tiles above it, on the desktop also pasted or dropped. „Eintragen“ reads the text (the app
 * itself, then the AI for the rest and the pictures, online) and writes it straight into
 * `workout`; the text leaves the field, a toast offers „Rückgängig“. Offline the lines the app
 * cannot read stay and wait for the AI. Until then the text is a draft saved with the training.
 *
 * Spec 0151, REQ-005: `workout` is the training it writes for (in a shared training the person in
 * the filter, else mine); a line „Nadja: …“ goes to Nadja's training of the group, which she gets
 * when she has none. `forPerson`: „Für Nadja: …“ in the field.
 */
export function CaptureBar(props: {
  workout: WorkoutListItem;
  forPerson?: string;
  testID: string;
}) {
  const { workout, testID } = props;
  const members = useMembers();
  const names = useMemberNames();
  const workouts = useWorkouts();
  const change = useTrainingChange(workout.id);
  const online = useOnlineOnly();
  const catalog = useExercises();
  const sportTypes = useSportTypes();
  const light = useLightSets();
  const { isPhone } = useBreakpoint();
  const images = useCaptureImages(workout.id);
  const form = captureForm(workout, sportTypes);
  const [text, setText] = useState(workout.capture ?? '');
  const [reading, setReading] = useState(false);
  const pending = useRef<string | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const changeRef = useRef(change);
  useEffect(() => {
    changeRef.current = change;
  }, [change]);

  // A new state from elsewhere (entered, „Rückgängig“, another device) shows while nothing waits.
  const stored = workout.capture ?? '';
  useEffect(() => {
    if (pending.current === undefined) setText(stored);
  }, [stored]);

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = undefined;
    const value = pending.current;
    pending.current = undefined;
    if (value === undefined) return;
    changeRef.current((current) => setCapture(current, value));
  }, []);
  // Leaving saves what was typed last.
  useEffect(() => flush, [flush]);

  const typing = (value: string) => {
    setText(value);
    pending.current = value;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, CAPTURE_SAVE_DELAY_MS);
  };

  // Spec 0151, REQ-005: the lines by person („Nadja: …“), each read against her training.
  const people = useMemo(
    () => members.map((member) => ({ memberId: member.id, name: member.name })),
    [members],
  );
  const me = workout.memberId ?? '';
  const trainingOf = useCallback(
    (memberId: string) =>
      memberId === me
        ? workout
        : groupPartners(workout, workouts).find((other) => other.memberId === memberId),
    [me, workout, workouts],
  );
  const parts = useMemo(() => {
    const split = splitCaptureByPerson(text, people, me);
    // The pictures are read with the training's own lines.
    if (images.length > 0 && !split.some((part) => part.memberId === me)) {
      split.unshift({ memberId: me, lines: [] });
    }
    return split.map((part) => ({
      ...part,
      local: readCaptureLocally(part.lines, catalog, trainingOf(part.memberId)?.exercises ?? [], {
        form,
        sportKey: workout.sportKey,
      }),
    }));
  }, [text, people, me, images.length, catalog, trainingOf, form, workout.sportKey]);
  const offline = online.offline;
  const unread = parts.reduce((sum, part) => sum + part.local.unread.length, 0);
  const hasLocal = parts.some((part) => part.local.reading.lines.length > 0);
  const forAi = unread > 0 || images.length > 0;
  const enterable = !reading && (hasLocal || (forAi && !offline));
  const waiting = offline && forAi;

  const enter = async () => {
    if (!enterable) return;
    flush();
    const imageIds = images.map((image) => image.id);
    const entries: { memberId: string; reading: CaptureReading; rest: string[] }[] = [];
    let readImages: string[] = [];
    let failed = false;
    for (const part of parts) {
      const own = part.memberId === me;
      const photos = own ? imageIds : [];
      let read = part.local.reading;
      let rest = part.local.unread;
      if ((rest.length > 0 || photos.length > 0) && !offline && !failed) {
        setReading(true);
        try {
          const training = trainingOf(part.memberId);
          const reply = await readCaptureAsync(training?.id ?? workout.id, rest, photos);
          read = mergeAiReading(read, reply, {
            lines: rest,
            photos: photos.length,
            catalog,
            training: training?.exercises ?? [],
            form,
          });
          rest = [];
          if (own) readImages = photos;
        } catch (error) {
          // REQ-002: what the app read itself goes in all the same; the rest stays in the field.
          toast.show({ message: errorMessage(error) });
          failed = true;
        } finally {
          setReading(false);
        }
      }
      entries.push({ memberId: part.memberId, reading: read, rest });
    }
    const restText = capturePartsRest(
      entries.map((entry) => ({ memberId: entry.memberId, lines: entry.rest })),
      people,
      me,
    );
    let result: ReturnType<typeof enterCaptureParts>;
    try {
      result = enterCaptureParts(workout.id, entries, restText);
    } catch (error) {
      toast.show({ message: errorMessage(error) });
      return;
    }
    if (!result) {
      if (!failed) toast.show({ message: 'Nichts erkannt' });
      return;
    }
    setText(restText ?? '');
    light(result.entered.flatMap((part) => part.entered.setIds));
    const undo = result.undo;
    toast.show({
      message: enteredMessage(result.entered, me, names),
      actionLabel: 'Rückgängig',
      onAction: undo,
    });
    if (readImages.length > 0) {
      storeCaptureImages(workout.id, readImages).catch((error: unknown) =>
        toast.show({ message: errorMessage(error) }),
      );
    }
  };
  const dictation = usePromptDictation({
    value: text,
    onChangeText: typing,
    onSend: () => void enter(),
  });

  const storedPhotos = workout.capturePhotos ?? [];
  const room = Math.min(
    WORKOUT_CAPTURE_LIMITS.photos - images.length,
    WORKOUT_CAPTURE_PHOTOS_MAX - storedPhotos.length - images.length,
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
  const canAttach = room > 0 && !reading;
  const pick = () => pickImageFiles((files) => void attach(files.slice(0, Math.max(room, 0))));
  const desktop = Platform.OS === 'web' && !isPhone;
  const dragging = useImageDropAndPaste(desktop && canAttach, (file) => {
    void attach([file]);
  });

  const hint = reading
    ? captureReadingText(unread, images.length)
    : waiting
      ? captureWaitingText(unread, images.length)
      : dragging
        ? 'Zum Anhängen hier loslassen'
        : undefined;

  return (
    <View style={{ gap: 8 }} testID={`${testID}-bar`}>
      {images.length > 0 ? (
        <ScrollRow gap={8} testID={`${testID}-images`}>
          {images.map((image, index) => (
            <NewTile
              key={image.id}
              image={image}
              index={index}
              disabled={reading}
              onRemove={() => void removeCaptureImage(workout.id, image.id)}
              testID={testID}
            />
          ))}
        </ScrollRow>
      ) : null}
      {hint ? (
        <Text variant="small" color={dragging ? 'accent' : 'muted'} testID={`${testID}-hint`}>
          {hint}
        </Text>
      ) : null}
      <Row gap={8} align="flex-end">
        <View style={{ flex: 1, minWidth: 0 }}>
          <DictationField
            accessibilityLabel="Mitschrift"
            placeholder={
              props.forPerson
                ? `Für ${props.forPerson}: ${capturePlaceholder(form)}`
                : capturePlaceholder(form)
            }
            value={text}
            onChangeText={typing}
            onBlur={flush}
            dictation={dictation}
            multiline
            grow
            growLines={GROW_LINES}
            round
            composer
            maxLength={WORKOUT_CAPTURE_MAX}
            // Gym shorthand is no German word: iOS made „Dips“ into „Duos“ (simulator, 11.12.).
            autoCorrect={false}
            editable={!reading}
            testID={testID}
            trailing={
              <IconButton
                icon="image"
                label="Bild anhängen"
                hint={
                  desktop
                    ? `Oder Screenshots hierher ziehen oder mit ${pasteKeys()} einfügen`
                    : undefined
                }
                variant="plain"
                disabled={!canAttach || preparing}
                onPress={pick}
                testID={`${testID}-attach`}
              />
            }
          />
        </View>
        <View style={{ paddingBottom: 5 }}>
          <Button
            label={reading ? 'Liest …' : 'Eintragen'}
            disabled={!enterable && !dictation.pending}
            hint={
              enterable
                ? undefined
                : reading
                  ? 'Die KI liest noch'
                  : waiting
                    ? captureWaitingText(unread, images.length)
                    : 'Schreib erst, was du gemacht hast'
            }
            onPress={dictation.send}
            testID={`${testID}-enter`}
          />
        </View>
      </Row>
    </View>
  );
}

/**
 * Spec 0151, AC-019: „3 Sätze eingetragen“ for the training alone; with others each by name:
 * „Enrico: 1 Satz eingetragen · Nadja: 1 Satz eingetragen“.
 */
function enteredMessage(
  parts: readonly { memberId: string; entered: CaptureEntered }[],
  me: string,
  names: Record<string, string>,
): string {
  const alone = parts.length === 1 && parts[0]?.memberId === me;
  return parts
    .map((part) => {
      const text = captureEnteredText(part.entered) ?? 'Eingetragen';
      return alone ? text : `${firstName(names[part.memberId] ?? '')}: ${text}`;
    })
    .join(' · ');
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
    <View style={{ width: TILE, paddingTop: 8, paddingRight: 8 }}>
      <Photo
        source={{ uri }}
        width={TILE - 8}
        aspectRatio={1}
        alt={name}
        testID={`${props.testID}-image-${props.index}`}
      />
      <View style={{ position: 'absolute', top: 0, right: 0 }}>
        <IconButton
          icon="x"
          size={28}
          label={`${name} entfernen`}
          variant="soft"
          disabled={props.disabled}
          onPress={props.onRemove}
          testID={`${props.testID}-image-remove-${props.index}`}
        />
      </View>
    </View>
  );
}

/**
 * The pictures the Mitschrift read, stored small at the training (spec 0135, AC-025; spec 0149,
 * REQ-008: below the page, not in the field).
 */
export function CapturePhotos(props: { workout: WorkoutListItem; testID: string }) {
  const stored = props.workout.capturePhotos ?? [];
  if (stored.length === 0) return null;
  return (
    <Section title="Bilder">
      <View
        testID={`${props.testID}-photos`}
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}
      >
        {stored.map((path, index) => (
          <StoredTile key={path} path={path} index={index} testID={props.testID} />
        ))}
      </View>
    </Section>
  );
}

function StoredTile(props: { path: string; index: number; testID: string }) {
  const theme = useTheme();
  const photo = usePhoto(props.path);
  return (
    <View style={{ width: STORED_TILE }}>
      <Photo
        source={photo.uri ? { uri: photo.uri } : undefined}
        loading={photo.loading}
        width={STORED_TILE}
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
