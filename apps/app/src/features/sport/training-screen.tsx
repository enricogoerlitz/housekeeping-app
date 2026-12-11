import {
  discardWorkout,
  useRunningWorkout,
  useSportTypes,
  useWorkout,
  useWorkouts,
  type WorkoutListItem,
} from '@housekeeping/api';
import {
  elapsedS,
  finishMinutes,
  forgottenSuggestion,
  forgottenText,
  formatDuration,
  restFor,
  setCapture,
  timerClock,
  timerState,
  usesExercises,
  WORKOUT_CAPTURE_MAX,
  workoutTitle,
  type WorkoutExercise,
} from '@housekeeping/core';
import {
  BigDigits,
  Button,
  EmptyState,
  Icon,
  IconButton,
  keyboardFocusRing,
  Notice,
  Row,
  SPORT_THEME_ID,
  Stack,
  Text,
  TextField,
  ThemeProvider,
  useBottomInset,
  useBreakpoint,
  useTheme,
  useWakeLock,
} from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { usePageParams } from '@/lib/url-state';

import { useTrainingChange } from './training-change';
import { TrainingFinish } from './training-finish';
import { useTrainingStart, workoutHref } from './training-start';
import { TIMER_PATH, useSportTimer, useTimerNow } from './timer-context';
import { useDarkBrowserChrome } from './timer-screen';
import { WorkoutExercises } from './workout-exercises';

/** The width of the Trainingsmodus on tablets and desktops. */
const TRAINING_MAX_WIDTH = 720;

/** The Mitschrift is saved this long after the last keystroke (REQ-009, Entscheidung 18). */
const CAPTURE_SAVE_DELAY_MS = 1000;

/** „18:52“ in the device's time. */
export function clockTime(iso: string): string {
  const date = new Date(iso);
  return `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/**
 * The Trainingsmodus (spec 0132, REQ-002): a page without the tab bar, always Volt dark, the screen
 * stays on. `/sport/training?id=<id>`, without `id` my running training (Entscheidung 20).
 */
export function TrainingScreen() {
  return (
    <ThemeProvider themeId={SPORT_THEME_ID} mode="dark">
      <TrainingView />
    </ThemeProvider>
  );
}

function TrainingView() {
  const { params } = usePageParams('training');
  const running = useRunningWorkout();
  const addressed = useWorkout(params.id);
  const workout = params.id ? addressed : running;
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const bottom = useBottomInset(16);
  const { isPhone } = useBreakpoint();
  const start = useTrainingStart();
  useDarkBrowserChrome(theme.colors.bg);
  const live = workout?.status === 'running';
  useWakeLock(live);
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/sport'));

  const gutter = isPhone ? theme.shape.gutter : 36;
  return (
    <View
      testID="training"
      style={{
        flex: 1,
        backgroundColor: theme.colors.bg,
        paddingTop: insets.top + 8,
        paddingHorizontal: gutter,
      }}
    >
      <View style={{ flex: 1, width: '100%', maxWidth: TRAINING_MAX_WIDTH, alignSelf: 'center' }}>
        {workout && live ? (
          <LiveTraining
            key={`${workout.id}:${params.fertig ?? ''}:${params.dauer ?? ''}`}
            workout={workout}
            finishing={params.fertig === '1'}
            minutes={params.dauer}
            bottom={bottom}
            onLeave={leave}
          />
        ) : (
          <Stack gap={8} style={{ flex: 1 }}>
            <Row style={{ minHeight: 44 }}>
              <IconButton
                icon="chevron-left"
                label="Zurück"
                variant="soft"
                onPress={leave}
                testID="training-leave"
              />
            </Row>
            <EmptyState
              icon="play"
              title="Kein laufendes Training"
              text="Starte ein Training, dann erfasst du hier deine Sätze."
              testID="training-none"
            >
              <Stack gap={8}>
                <Button
                  label="Training starten"
                  icon="play"
                  onPress={() => start.open()}
                  testID="training-none-start"
                />
                {workout ? (
                  <Button
                    label="Zum Training"
                    variant="secondary"
                    onPress={() => router.replace(workoutHref(workout.id))}
                    testID="training-none-view"
                  />
                ) : null}
              </Stack>
            </EmptyState>
          </Stack>
        )}
      </View>
    </View>
  );
}

function LiveTraining(props: {
  workout: WorkoutListItem;
  finishing: boolean;
  minutes: number | undefined;
  bottom: number;
  onLeave: () => void;
}) {
  const { workout } = props;
  const router = useRouter();
  const theme = useTheme();
  const timer = useSportTimer();
  const sportTypes = useSportTypes();
  const workouts = useWorkouts();
  const change = useTrainingChange(workout.id);
  const now = useTimerNow(true);
  // `fertig=1` comes from „Fertig um 18:52“ on „Heute“; without a ticked set it has no `dauer`.
  const [finish, setFinish] = useState<{ minutes: number | undefined } | undefined>(() =>
    props.finishing ? { minutes: props.minutes } : undefined,
  );
  const title = workoutTitle(workout, sportTypes);
  const readOnly = workout.memberId === null;
  const exercises = usesExercises(workout, sportTypes);
  const forgotten = forgottenSuggestion(workout, now);

  const run = timer.run;
  const rest =
    run && run.mode === 'rest' && !timerState(run, now).finished
      ? timerClock(timerState(run, now).remainingMs)
      : undefined;

  const tick = (exercise: WorkoutExercise) =>
    timer.startRest(restFor(workouts, workout, exercise), {
      open: false,
      source: { workoutId: workout.id, exerciseId: exercise.id },
    });

  if (finish) {
    return (
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: props.bottom + 24 }}
        keyboardShouldPersistTaps="handled"
      >
        <TrainingFinish
          workout={workout}
          minutes={finish.minutes}
          onBack={() => setFinish(undefined)}
          onChange={change}
          onSaved={() => router.replace(workoutHref(workout.id))}
        />
      </ScrollView>
    );
  }

  const clock = formatDuration(elapsedS(workout, now));
  return (
    <View style={{ flex: 1 }}>
      <Row justify="space-between" gap={8} style={{ minHeight: 44 }}>
        <IconButton
          icon="chevron-left"
          label="Zurück"
          hint="Das Training läuft weiter"
          variant="soft"
          onPress={props.onLeave}
          testID="training-leave"
        />
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text variant="bodyStrong" numberOfLines={1} testID="training-title">
            {title}
          </Text>
          <Row gap={6}>
            <Icon name="circle-dot" size={12} color="accent" />
            <Text
              variant="smallStrong"
              color="accent"
              style={{ fontVariant: ['tabular-nums'] }}
              testID="training-clock"
            >
              {clock}
            </Text>
          </Row>
        </View>
        <Button
          label="Fertig"
          variant="secondary"
          size="sm"
          disabled={readOnly}
          onPress={() => setFinish({ minutes: finishMinutes(workout, Date.now()) })}
          testID="training-finish"
        />
      </Row>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingTop: 12, paddingBottom: props.bottom + 24, gap: 16 }}
        keyboardShouldPersistTaps="handled"
      >
        {/* Always there and as high as the chip: the rest and „wird gesendet“ come and go with
            every tap, and the sets below must not move under the thumb. */}
        <View style={{ minHeight: 44, justifyContent: 'center' }}>
          <Row gap={10} wrap>
            {rest ? <RestChip clock={rest} onPress={() => router.push(TIMER_PATH)} /> : null}
            {workout.sync === 'pending' ? (
              <Text variant="small" color="muted" testID="training-sync">
                wird gesendet
              </Text>
            ) : null}
          </Row>
        </View>
        {workout.sync === 'rejected' ? (
          <Notice
            icon="circle-alert"
            text="Nicht gespeichert: Der Server hat diesen Stand abgelehnt."
            action={
              <Button
                label="Verwerfen"
                variant="secondary"
                size="sm"
                onPress={() => discardWorkout(workout.id)}
                testID="training-discard"
              />
            }
            testID="training-rejected"
          />
        ) : null}
        {forgotten ? (
          <Notice
            icon="clock"
            text={forgottenText(
              forgotten,
              forgotten.endAt ? clockTime(forgotten.endAt) : undefined,
            )}
            action={
              <Button
                label={forgotten.endAt ? `Fertig um ${clockTime(forgotten.endAt)}` : 'Fertig'}
                variant="secondary"
                size="sm"
                onPress={() =>
                  setFinish({
                    minutes:
                      forgotten.durationS === undefined
                        ? undefined
                        : Math.round(forgotten.durationS / 60),
                  })
                }
                testID="training-forgotten-finish"
              />
            }
            testID="training-forgotten"
          />
        ) : null}

        {exercises ? (
          <WorkoutExercises
            workout={workout}
            mode="live"
            readOnly={readOnly}
            onChange={change}
            onTicked={tick}
          />
        ) : (
          <View style={{ alignItems: 'center', paddingVertical: 24 }}>
            <BigDigits color={theme.colors.accent} accessibilityLabel={`Läuft seit ${clock}`}>
              {clock}
            </BigDigits>
          </View>
        )}

        <CaptureField workout={workout} readOnly={readOnly} />
      </ScrollView>
    </View>
  );
}

function RestChip(props: { clock: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      testID="training-rest"
      accessibilityRole="button"
      accessibilityLabel={`Pause ${props.clock}, Timer öffnen`}
      onPress={props.onPress}
      style={(state) => {
        const { focused } = state as { focused?: boolean };
        return [
          {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            minHeight: 44,
            paddingHorizontal: 14,
            borderRadius: theme.shape.radius.chip,
            borderWidth: 1,
            borderColor: theme.colors.accent,
            backgroundColor: theme.colors.accentSoft,
            opacity: state.pressed ? 0.8 : 1,
          },
          keyboardFocusRing(theme, focused),
        ];
      }}
    >
      <Icon name="timer" size={16} color="accent" />
      <Text variant="smallStrong" color="accent" style={{ fontVariant: ['tabular-nums'] }}>
        {`Pause ${props.clock}`}
      </Text>
    </Pressable>
  );
}

/**
 * The Mitschrift (REQ-009): free text, saved with the training 1 s after the last keystroke and on
 * leaving; „gespeichert“ or „wird gesendet“ beside it.
 */
function CaptureField(props: { workout: WorkoutListItem; readOnly: boolean }) {
  const { workout } = props;
  const change = useTrainingChange(workout.id);
  const [text, setText] = useState(workout.capture ?? '');
  const [dirty, setDirty] = useState(false);
  const pending = useRef<string | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const changeRef = useRef(change);
  useEffect(() => {
    changeRef.current = change;
  }, [change]);

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = undefined;
    const value = pending.current;
    pending.current = undefined;
    if (value === undefined) return;
    changeRef.current((current) => setCapture(current, value));
    setDirty(false);
  }, []);
  // Leaving the Trainingsmodus saves what was typed last.
  useEffect(() => flush, [flush]);

  const typing = (value: string) => {
    setText(value);
    setDirty(true);
    pending.current = value;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, CAPTURE_SAVE_DELAY_MS);
  };

  const status =
    dirty || text.trim() === ''
      ? undefined
      : workout.sync === 'pending'
        ? 'wird gesendet'
        : workout.sync === 'saved'
          ? 'gespeichert'
          : undefined;
  return (
    <Stack gap={6}>
      <Row justify="space-between">
        <Text variant="smallStrong" color="muted">
          MITSCHRIFT
        </Text>
        {status ? (
          <Row gap={4}>
            {status === 'gespeichert' ? <Icon name="check" size={14} color="muted" /> : null}
            <Text variant="small" color="muted" testID="training-capture-status">
              {status}
            </Text>
          </Row>
        ) : null}
      </Row>
      <TextField
        accessibilityLabel="Mitschrift"
        placeholder="z. B. rudern 3x12 50"
        value={text}
        onChangeText={typing}
        onBlur={flush}
        multiline
        numberOfLines={4}
        maxLength={WORKOUT_CAPTURE_MAX}
        editable={!props.readOnly}
        testID="training-capture"
      />
    </Stack>
  );
}
