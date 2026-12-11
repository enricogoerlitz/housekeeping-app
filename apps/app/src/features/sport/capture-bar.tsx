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
  captureAiPart,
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
  type CaptureForm,
  type CaptureReading,
} from '@housekeeping/core';
import {
  Icon,
  IconButton,
  Photo,
  pickImageFiles,
  ScrollRow,
  Section,
  Text,
  toast,
  useBreakpoint,
  useImageDropAndPaste,
  useBottomInset,
  useKeyboard,
  useTheme,
  useToastClearance,
  useTooltip,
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

import { useCheckUnsure, useLightSets } from './capture-glow';
import { firstName, useMemberNames } from './sport-labels';
import { useTrainingChange } from './training-change';

/** The draft is saved this long after the last keystroke (spec 0132, Entscheidung 18). */
const CAPTURE_SAVE_DELAY_MS = 1000;
/**
 * The field grows to about five lines, then scrolls (spec 0149, REQ-001); with the keyboard to three,
 * so the table above keeps its room (spec 0154, REQ-005, R-07).
 */
const GROW_LINES = 5;
const GROW_LINES_TYPING = 3;
/** Spec 0154, AC-019 (R-10): ten sets take longer than five seconds to look over. */
const ENTERED_TOAST_MS = 10_000;
const TILE = 56;
const STORED_TILE = 72;

/**
 * Spec 0149, REQ-001: the bar with the Mitschrift at the bottom of a page. `ref` is the view around
 * it, which takes the returned props.
 * - It rides on the keyboard only for its own field. Typing into a value of the table it would lie
 *   on that row: then it stays out of sight until the keyboard goes.
 * - The toast („3 Sätze eingetragen · Rückgängig“) stands above it, also right after the keyboard
 *   went. Neither the page of a training nor „Im Studio“ has a tab bar (spec 0154, REQ-005).
 */
export function useCaptureDock(ref: RefObject<HostInstance | null>): {
  style: StyleProp<ViewStyle>;
  pointerEvents: 'box-none' | 'none';
  onLayout: (event: LayoutChangeEvent) => void;
} {
  const keyboard = useKeyboard();
  const bottomEdge = useBottomInset();
  const focused = useIsFocused();
  const [height, setHeight] = useState<number | undefined>();
  useToastClearance(focused && height !== undefined ? height - bottomEdge : undefined);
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
 * a chat line that grows to five lines (three with the keyboard); since spec 0154, REQ-014 (R-41)
 * the composer of the KI-Agent: ＋ for a picture, the text, 🎤 and the round „Eintragen“ inside one
 * pill. New pictures as tiles above it, on the desktop also pasted or dropped. „Eintragen“ reads
 * the text (the app itself, then the AI for the rest and the pictures, online) and writes it
 * straight into `workout`; the text leaves the field, a toast offers „Rückgängig“. Offline the
 * lines the app cannot read stay and wait for the AI. Until then the text is a draft saved with
 * the training.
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
  const checkUnsure = useCheckUnsure();
  const keyboard = useKeyboard();
  const { isPhone } = useBreakpoint();
  const images = useCaptureImages(workout.id);
  const form = captureForm(workout, sportTypes);
  const [text, setText] = useState(workout.capture ?? '');
  const [reading, setReading] = useState(false);
  /** Spec 0154, AC-023 (R-11): which line the AI could not read, above the field until typing. */
  const [problem, setProblem] = useState<string | undefined>();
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
    setProblem(undefined);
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
        // Spec 0154, AC-022: with a line it cannot read alone, the AI gets the whole text.
        const ai = captureAiPart(part.lines, part.local, form);
        try {
          const training = trainingOf(part.memberId);
          const reply = await readCaptureAsync(training?.id ?? workout.id, ai.lines, photos);
          read = mergeAiReading(ai.base, reply, {
            lines: ai.lines,
            photos: photos.length,
            catalog,
            training: training?.exercises ?? [],
            form,
          });
          rest = [];
          if (own) readImages = photos;
        } catch (error) {
          // REQ-002: what the app read itself goes in all the same; the rest stays in the field.
          read = ai.fallback;
          setProblem(notUnderstood(rest, form) ?? errorMessage(error));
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
      if (!failed)
        setProblem(
          notUnderstood(
            parts.flatMap((part) => part.lines),
            form,
          ),
        );
      return;
    }
    setText(restText ?? '');
    const setIds = result.entered.flatMap((part) => part.entered.setIds);
    light(setIds);
    const undo = result.undo;
    const unsure = result.entered.reduce((sum, part) => sum + part.entered.unsure, 0);
    // Spec 0154, REQ-015 (R-10): ten seconds, at the bottom above the Mitschrift; „1 Wert prüfen“
    // leads to the yellow value.
    toast.show({
      message: enteredMessage(result.entered, me, names),
      actionLabel: 'Rückgängig',
      onAction: undo,
      duration: ENTERED_TOAST_MS,
      place: 'bottom',
      ...(unsure > 0
        ? {
            secondary: {
              label: `${unsure === 1 ? '1 Wert' : `${unsure} Werte`} prüfen`,
              onPress: () => checkUnsure(setIds),
            },
          }
        : {}),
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
    : problem
      ? problem
      : waiting
        ? captureWaitingText(unread, images.length)
        : dragging
          ? 'Zum Anhängen hier loslassen'
          : undefined;
  const enterLabel = reading ? 'Liest …' : 'Eintragen';
  const { onTarget, hoverProps, tooltip } = useTooltip(enterLabel, `${testID}-enter`, true);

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
        <Text
          variant="small"
          color={problem && !reading ? 'warn' : dragging ? 'accent' : 'muted'}
          testID={problem && !reading ? `${testID}-problem` : `${testID}-hint`}
        >
          {hint}
        </Text>
      ) : null}
      <DictationField
        accessibilityLabel="Mitschrift"
        placeholder={capturePlaceholder(form, props.forPerson)}
        value={text}
        onChangeText={typing}
        onBlur={flush}
        dictation={dictation}
        multiline
        grow
        growLines={keyboard.open ? GROW_LINES_TYPING : GROW_LINES}
        round
        composer
        maxLength={WORKOUT_CAPTURE_MAX}
        // Gym shorthand is no German word: iOS made „Dips“ into „Duos“ (simulator, 11.12.).
        autoCorrect={false}
        editable={!reading}
        testID={testID}
        left={
          <IconButton
            icon="plus"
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
        trailing={
          <View ref={onTarget} {...hoverProps}>
            <IconButton
              icon="send"
              label={enterLabel}
              // R-37: greyed out it is the quiet circle, not a faded green one.
              variant={enterable ? 'filled' : 'soft'}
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
            {tooltip}
          </View>
        }
      />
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
      // „1 Wert prüfen“ is the toast's own button (spec 0154, AC-019), not part of its text.
      const text = captureEnteredText({ ...part.entered, unsure: 0 }) ?? 'Eingetragen';
      return alone ? text : `${firstName(names[part.memberId] ?? '')}: ${text}`;
    })
    .join(' · ');
}

/**
 * Spec 0154, AC-023 (R-11): „„Dips zehn“ nicht verstanden – schreib z. B. Bankdrücken 8x60“ for the
 * first line nobody could read.
 */
function notUnderstood(lines: readonly string[], form: CaptureForm): string | undefined {
  const line = lines.find((one) => one.trim() !== '')?.trim();
  if (!line) return undefined;
  const shown = line.length > 40 ? `${line.slice(0, 39)}…` : line;
  return `„${shown}“ nicht verstanden – schreib ${capturePlaceholder(form)}`;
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
