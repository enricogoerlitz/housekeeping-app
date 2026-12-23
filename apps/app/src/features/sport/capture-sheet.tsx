import {
  addCaptureImage,
  AiError,
  enterCaptureParts,
  prepareCaptureImage,
  readCaptureAsync,
  removeCaptureImage,
  storeCaptureImages,
  trackTakers,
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
  captureAiUnavailable,
  captureCanFill,
  captureEnteredText,
  captureForm,
  captureNotUnderstood,
  capturePartsRest,
  capturePlaceholder,
  captureQuestion,
  captureReadingText,
  mergeAiReading,
  groupPartners,
  readCaptureLocally,
  recentExerciseChoices,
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
  LoadingLines,
  openKeyboardNow,
  Photo,
  pickImageFiles,
  ScrollRow,
  Section,
  Sheet,
  Stack,
  Text,
  toast,
  useBreakpoint,
  useFinePointer,
  useImageDropAndPaste,
  useTheme,
} from '@housekeeping/ui';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, View } from 'react-native';

import { DictationField } from '@/features/shell/dictation-field';
import { errorMessage } from '@/features/shell/error-message';
import { useOnlineOnly } from '@/features/shell/offline';
import { pasteKeys } from '@/features/shell/photo-window';
import { usePromptDictation } from '@/lib/use-prompt-dictation';

import { useCheckUnsure, useLightSets } from './capture-glow';
import { useShareTrack } from './share-track';
import { firstName, useMemberNames } from './sport-labels';
import { useTrainingChange } from './training-change';
import { useTypedValues } from './typed-values';

/** Spec 0231, Entscheidung 3: how many exercises done lately a short form may mean. */
const RECENT_EXERCISES = 40;
/** The draft is saved this long after the last keystroke (spec 0132, Entscheidung 18). */
const CAPTURE_SAVE_DELAY_MS = 1000;
/** Spec 0154, AC-019 (R-10): ten sets take longer than five seconds to look over. */
const ENTERED_TOAST_MS = 10_000;
const TILE = 56;
const STORED_TILE = 72;
const NAME = 'Mit KI ausfüllen';

/**
 * ✨ „Mit KI ausfüllen“ in the head of a training's page (spec 0157, REQ-004): the symbol on phones,
 * with its text from tablet width, quiet like „Mit KI ändern“ of a recipe; greyed out offline,
 * because the AI needs the network. It opens the sheet for `workout`, the training it writes for
 * (spec 0151, REQ-005: the person in the filter, else mine; `forPerson` names her).
 */
export function CaptureButton(props: {
  workout: WorkoutListItem;
  forPerson?: string;
  iconSize: number;
}) {
  const online = useOnlineOnly();
  const { isPhone } = useBreakpoint();
  const [open, setOpen] = useState(false);
  // Spec 0200, REQ-007 (SH11-10): the field has the cursor, so the keyboard comes with the tap
  // (autocorrect off, as the field: gym shorthand is no German word).
  const openSheet = () => {
    openKeyboardNow();
    setOpen(true);
  };
  return (
    <>
      {isPhone ? (
        <IconButton
          icon="sparkles"
          label={NAME}
          variant="soft"
          size={props.iconSize}
          disabled={online.disabled}
          hint={online.hint}
          onPress={openSheet}
          testID="workout-page-capture-open"
        />
      ) : (
        <View>
          <Button
            label={NAME}
            icon="sparkles"
            variant="ghost"
            size="sm"
            disabled={online.disabled}
            hint={online.hint}
            onPress={openSheet}
            testID="workout-page-capture-open"
          />
        </View>
      )}
      {open ? (
        <CaptureSheet
          // A sheet per training: its draft and pictures stay with it.
          key={props.workout.id}
          workout={props.workout}
          forPerson={props.forPerson}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

/**
 * The sheet „Mit KI ausfüllen“ (spec 0157, REQ-005), built like the recipe's: the text with 🎤,
 * pictures with ＋, on the desktop also pasted or dropped, „Ausfüllen“ and „Abbrechen“. It reads as
 * the Mitschrift did (spec 0149, 0154): the app first, the AI for the rest and the pictures, and
 * writes straight into `workout`; „Nadja: …“ goes to Nadja's training of the group. Done, the sheet
 * closes and a toast offers „Rückgängig“; what nobody could read stays in the sheet with the reason.
 * Until then text and pictures are a draft kept with the training (REQ-006, Entscheidung 2).
 */
function CaptureSheet(props: {
  workout: WorkoutListItem;
  forPerson?: string;
  onClose: () => void;
}) {
  const { workout } = props;
  const testID = 'capture-sheet';
  const members = useMembers();
  const names = useMemberNames();
  const workouts = useWorkouts();
  const change = useTrainingChange(workout.id);
  const online = useOnlineOnly();
  const catalog = useExercises();
  const sportTypes = useSportTypes();
  const light = useLightSets();
  const checkUnsure = useCheckUnsure();
  const { isPhone } = useBreakpoint();
  const finePointer = useFinePointer();
  const images = useCaptureImages(workout.id);
  const sharing = useShareTrack();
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
  // Closing saves what was typed last.
  useEffect(() => flush, [flush]);

  const typing = (value: string) => {
    setText(value);
    setProblem(undefined);
    pending.current = value;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, CAPTURE_SAVE_DELAY_MS);
  };

  // Spec 0230, REQ-005: the draft lives at the training and would go with it.
  useTypedValues({
    workoutId: workout.id,
    text: text.trim() === '' ? undefined : `„${text.trim()}“`,
    save: () => change((current) => setCapture(current, text)),
    close: props.onClose,
  });

  // Spec 0151, REQ-005: the lines by person („Nadja: …“), each read against her training.
  const people = useMemo(
    () => members.map((member) => ({ memberId: member.id, name: member.name })),
    [members],
  );
  const me = workout.memberId ?? '';
  const partners = useMemo(() => groupPartners(workout, workouts), [workout, workouts]);
  const trainingOf = useCallback(
    (memberId: string) =>
      memberId === me
        ? workout
        : groupPartners(workout, workouts).find((other) => other.memberId === memberId),
    [me, workout, workouts],
  );
  const recentOf = useCallback(
    (memberId: string) => recentExerciseChoices(workouts, memberId, RECENT_EXERCISES),
    [workouts],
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
        recent: recentOf(part.memberId),
      }),
    }));
  }, [text, people, me, images.length, catalog, trainingOf, recentOf, form, workout.sportKey]);
  const unread = parts.reduce((sum, part) => sum + part.local.unread.length, 0);
  const canFill = captureCanFill({
    readable: parts.some((part) => part.local.reading.lines.length > 0),
    forAi: unread > 0 || images.length > 0,
    reading,
    offline: online.disabled,
  });

  const fill = async () => {
    if (!canFill) return;
    flush();
    // Spec 0231, AC-004: a line that fits two exercises of the training is asked before anything is
    // entered, so the text stays whole and a remark keeps its line.
    const question = captureQuestion(parts.flatMap((part) => part.local.ambiguous));
    if (question) {
      setProblem(question);
      return;
    }
    const imageIds = images.map((image) => image.id);
    const entries: { memberId: string; reading: CaptureReading; rest: string[] }[] = [];
    let readImages: string[] = [];
    let failed = false;
    for (const part of parts) {
      const own = part.memberId === me;
      const photos = own ? imageIds : [];
      let read = part.local.reading;
      let rest = part.local.unread;
      if ((rest.length > 0 || photos.length > 0) && !failed) {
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
            recent: recentOf(part.memberId),
            sportKey: workout.sportKey,
          });
          rest = [];
          if (own) readImages = photos;
        } catch (error) {
          // AC-016, AC-020: what the app read itself goes in all the same; the rest stays here.
          read = ai.fallback;
          // Spec 0230, REQ-004: without an answer nothing was read, so nothing was „nicht verstanden“.
          setProblem(captureFailedText(error, rest.length > 0, photos.length > 0));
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
      if (!failed) {
        setProblem(
          captureNotUnderstood(
            parts.flatMap((part) => part.lines),
            form,
          ),
        );
      }
      return;
    }
    setText(restText ?? '');
    // AC-017: what nobody could read stays in the sheet; all read, it closes.
    if (restText === null && !failed) props.onClose();
    const setIds = result.entered.flatMap((part) => part.entered.setIds);
    light(setIds);
    const undo = result.undo;
    const unsure = result.entered.reduce((sum, part) => sum + part.entered.unsure, 0);
    // Spec 0232, AC-026: a shared Strecke is offered for who has none yet.
    const takers = form === 'track' ? trackTakers(workout.id) : [];
    // Spec 0154, REQ-015 (R-10): ten seconds at a fixed place; „1 Wert prüfen“ leads to the
    // yellow value.
    toast.show({
      message: enteredMessage(result.entered, me, names, partners.length > 0),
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
        : takers.length > 0
          ? {
              secondary: {
                label: sharing.label(takers),
                onPress: () => sharing.share(workout.id, takers, undo),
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
    onSend: () => void fill(),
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
  // Like the recipe's sheet: on the desktop also dropped and pasted (spec 0049, REQ-009).
  const desktop = Platform.OS === 'web' && !isPhone && finePointer;
  const dragging = useImageDropAndPaste(desktop && canAttach, (file) => {
    void attach([file]);
  });

  return (
    <Sheet
      visible
      size="m"
      title={NAME}
      onClose={props.onClose}
      actions={{
        primary: {
          label: reading ? 'Wird ausgefüllt …' : 'Ausfüllen',
          icon: 'sparkles',
          onPress: dictation.send,
          disabled: online.disabled || reading || (!canFill && !dictation.pending),
          hint: online.hint,
          testID: `${testID}-submit`,
        },
        cancel: { label: 'Abbrechen', onPress: props.onClose, testID: `${testID}-cancel` },
      }}
      testID={testID}
    >
      <Stack gap={12}>
        <DictationField
          label="Was hast du gemacht?"
          placeholder={capturePlaceholder(form, props.forPerson)}
          value={text}
          onChangeText={typing}
          onBlur={flush}
          dictation={dictation}
          multiline
          maxLength={WORKOUT_CAPTURE_MAX}
          // Gym shorthand is no German word: iOS made „Dips“ into „Duos“ (simulator, 11.12.).
          autoCorrect={false}
          autoFocus
          editable={!reading}
          hint="Text oder Screenshots, z. B. aus Apple Fitness – die KI trägt es ins Training ein."
          testID={`${testID}-text`}
        />
        {reading ? (
          <LoadingLines
            label={captureReadingText(unread, images.length)}
            lines={3}
            testID={`${testID}-busy`}
          />
        ) : problem ? (
          <Text variant="small" color="warn" testID={`${testID}-problem`}>
            {problem}
          </Text>
        ) : null}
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
        <Stack gap={4}>
          <View style={{ alignItems: 'flex-start' }}>
            <Button
              label="Bild anhängen"
              icon="plus"
              variant="secondary"
              size="sm"
              disabled={!canAttach || preparing}
              onPress={pick}
              testID={`${testID}-attach`}
            />
          </View>
          {desktop ? (
            <Text variant="small" color={dragging ? 'accent' : 'muted'} testID={`${testID}-drop`}>
              {dragging
                ? 'Zum Anhängen hier loslassen'
                : `Oder Screenshots hierher ziehen oder mit ${pasteKeys()} einfügen`}
            </Text>
          ) : null}
        </Stack>
      </Stack>
    </Sheet>
  );
}

/** Signed out is something the person can mend; every other failure is the AI's. */
function captureFailedText(error: unknown, lines: boolean, photos: boolean): string {
  return error instanceof AiError && error.reason === 'unauthorized'
    ? error.message
    : captureAiUnavailable(lines, photos);
}

/**
 * Spec 0151, AC-019: „3 Sätze eingetragen“ for the training alone; with others each by name:
 * „Enrico: 1 Satz eingetragen · Nadja: 1 Satz eingetragen“.
 */
function enteredMessage(
  parts: readonly { memberId: string; entered: CaptureEntered }[],
  me: string,
  names: Record<string, string>,
  shared: boolean,
): string {
  // Spec 0200, REQ-009 (SH11-09): in a training of several the person is always named.
  const alone = !shared && parts.length === 1 && parts[0]?.memberId === me;
  return parts
    .map((part) => {
      // „1 Wert prüfen“ is the toast's own button (spec 0154, AC-019), not part of its text.
      const text = captureEnteredText({ ...part.entered, unsure: 0 }) ?? 'Eingetragen';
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
