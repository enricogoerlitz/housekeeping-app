import { useCurrentMemberId, useSportTypes, useToday, useWorkouts } from '@housekeeping/api';
import {
  circuitIntervalsDone,
  circuitTotal,
  templateSummary,
  timerClock,
  timerState,
  timerTexts,
  workoutOfDay,
  workoutTitle,
  type PhaseKind,
  type TimerCue,
  type TimerRun,
} from '@housekeeping/core';
import {
  announce,
  BigDigits,
  Button,
  IconButton,
  Row,
  SPORT_THEME_ID,
  Stack,
  Text,
  ThemeProvider,
  TIMER_PHASE_COLORS,
  useBottomInset,
  useBreakpoint,
  useTheme,
} from '@housekeeping/ui';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { Platform, View } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { holdImmersive } from '@/features/shell/install-hint';

import { CircuitSetup } from './circuit-sheet';
import { useSportTimer, useTimerCue, useTimerNow } from './timer-context';

/**
 * The timer on the whole screen (spec 0131, REQ-004, REQ-007): always Volt dark, the phase in its
 * colour, huge digits, the controls at the thumb. „Schließen“ leaves it running (the bar leads
 * back); the end shows the total time.
 */
export function SportTimerScreen() {
  return (
    <ThemeProvider themeId={SPORT_THEME_ID} mode="dark">
      <TimerView />
    </ThemeProvider>
  );
}

/** The width of the timer's column on tablets and desktops. */
const TIMER_MAX_WIDTH = 640;

const CUE_PHASE: Record<Exclude<TimerCue, 'tick'>, PhaseKind> = {
  work: 'work',
  rest: 'rest',
  done: 'work',
};

function TimerView() {
  const timer = useSportTimer();
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const bottom = useBottomInset(16);
  const { isPhone } = useBreakpoint();
  const run = timer.run;
  const now = useTimerNow(run !== undefined);
  useDarkBrowserChrome(theme.colors.bg);
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/sport'));

  // A phase change lights the screen up in the new phase's colour (REQ-008); with reduced motion a
  // short change of colour without the fade (REQ-007).
  const reducedMotion = useReducedMotion();
  const glow = useSharedValue(0);
  const glowColor = useSharedValue<string>(TIMER_PHASE_COLORS.work);
  const flash = useCallback(
    (cue: TimerCue) => {
      if (cue === 'tick') return;
      glowColor.set(TIMER_PHASE_COLORS[CUE_PHASE[cue]]);
      glow.set(
        reducedMotion
          ? // Not a movement, a change of colour: Reanimated would skip it with reduced motion.
            withSequence(
              ReduceMotion.Never,
              withTiming(0.4, { duration: 0, reduceMotion: ReduceMotion.Never }),
              withDelay(
                220,
                withTiming(0, { duration: 0, reduceMotion: ReduceMotion.Never }),
                ReduceMotion.Never,
              ),
            )
          : withSequence(withTiming(0.55, { duration: 90 }), withTiming(0, { duration: 520 })),
      );
    },
    [glow, glowColor, reducedMotion],
  );
  useTimerCue(flash);
  const glowStyle = useAnimatedStyle(() => ({
    opacity: glow.get(),
    backgroundColor: glowColor.get(),
  }));

  const texts = run ? timerTexts(run, now) : undefined;
  // Screen readers hear each new phase once (the digits themselves stay quiet).
  const phaseWords = texts ? [texts.phase, texts.station].filter(Boolean).join(': ') : undefined;
  useEffect(() => {
    if (phaseWords) announce(phaseWords);
  }, [phaseWords]);

  const gutter = isPhone ? theme.shape.gutter : 36;
  return (
    <View
      testID="sport-timer"
      style={{
        flex: 1,
        backgroundColor: theme.colors.bg,
        paddingTop: insets.top + 8,
        paddingBottom: bottom,
        paddingHorizontal: gutter,
      }}
    >
      <Animated.View
        pointerEvents="none"
        testID="sport-timer-flash"
        style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }, glowStyle]}
      />
      <Row justify="space-between" style={{ minHeight: 44 }}>
        <IconButton
          icon="chevron-down"
          label="Schließen"
          hint="Der Timer läuft weiter"
          variant="soft"
          onPress={leave}
          testID="sport-timer-close"
        />
        <Text variant="smallStrong" color="muted" numberOfLines={1} testID="sport-timer-title">
          {texts?.title ?? 'Timer'}
        </Text>
        {run && !timerState(run, now).finished ? (
          <Button
            label="Beenden"
            variant="link"
            quiet
            size="sm"
            onPress={timer.end}
            testID="sport-timer-end"
          />
        ) : (
          <View style={{ width: 44 }} />
        )}
      </Row>
      {!run || !texts ? (
        // Spec 0152, REQ-011 (AC-028): without a running timer the circuit setup, no dead end.
        <View style={{ flex: 1, width: '100%', maxWidth: TIMER_MAX_WIDTH, alignSelf: 'center' }}>
          <CircuitSetup />
        </View>
      ) : (
        // The controls stay at thumb's width on wide screens too; the digits fill the room.
        <View style={{ flex: 1, width: '100%', maxWidth: TIMER_MAX_WIDTH, alignSelf: 'center' }}>
          <TimerBody run={run} now={now} texts={texts} onDone={leave} />
        </View>
      )}
    </View>
  );
}

function TimerBody(props: {
  run: TimerRun;
  now: number;
  texts: ReturnType<typeof timerTexts>;
  onDone: () => void;
}) {
  const timer = useSportTimer();
  const theme = useTheme();
  const { run, now, texts } = props;
  const state = timerState(run, now);
  const color = state.phase ? TIMER_PHASE_COLORS[state.phase.kind] : TIMER_PHASE_COLORS.work;

  if (state.finished) {
    return (
      <View style={{ flex: 1 }}>
        <Stack gap={8} style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <Text variant="display" heading testID="sport-timer-phase">
            {texts.phase}
          </Text>
          {run.mode === 'circuit' ? (
            <>
              <Text variant="bodyStrong" color="muted">
                Gesamtzeit
              </Text>
              <BigDigits
                color={TIMER_PHASE_COLORS.work}
                accessibilityLabel={`Gesamtzeit ${timerClock(state.totalTimeMs)}`}
                testID="sport-timer-total"
              >
                {timerClock(state.totalTimeMs)}
              </BigDigits>
              <Text variant="body" color="muted">
                {templateSummary(run.config)}
              </Text>
              {run.set ? null : <CircuitInTraining run={run} now={now} />}
            </>
          ) : null}
        </Stack>
        <Row gap={12}>
          <View style={{ flex: 1 }}>
            <Button
              label="Nochmal"
              icon="repeat"
              variant="secondary"
              full
              onPress={timer.again}
              testID="sport-timer-again"
            />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              label="Fertig"
              icon="check"
              full
              onPress={() => {
                timer.clear();
                props.onDone();
              }}
              testID="sport-timer-done"
            />
          </View>
        </Row>
      </View>
    );
  }

  const pauseButton = state.paused ? (
    <Button label="Weiter" icon="play" full onPress={timer.resume} testID="sport-timer-resume" />
  ) : (
    <Button label="Pausieren" icon="pause" full onPress={timer.pause} testID="sport-timer-pause" />
  );
  return (
    <View style={{ flex: 1 }}>
      <Stack gap={10} style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <View
          testID="sport-timer-phase"
          style={{
            backgroundColor: color,
            borderRadius: theme.shape.radius.chip,
            paddingHorizontal: 18,
            paddingVertical: 6,
          }}
        >
          <Text variant="heading" style={{ color: TIMER_PHASE_COLORS.onPhase }}>
            {texts.phase}
          </Text>
        </View>
        {texts.station ? (
          <Text
            variant="title"
            numberOfLines={2}
            style={{ textAlign: 'center' }}
            testID="sport-timer-station"
          >
            {texts.station}
          </Text>
        ) : null}
        <BigDigits color={color} accessibilityLabel={texts.spoken} testID="sport-timer-clock">
          {timerClock(state.remainingMs)}
        </BigDigits>
        {state.paused ? (
          <Text variant="bodyStrong" color="muted" testID="sport-timer-paused">
            Angehalten
          </Text>
        ) : null}
        {texts.where ? (
          <Text variant="bodyStrong" color="muted" testID="sport-timer-where">
            {texts.where}
          </Text>
        ) : null}
        {texts.next ? (
          <Text variant="heading" testID="sport-timer-next">
            {texts.next}
          </Text>
        ) : null}
      </Stack>
      {run.mode === 'rest' ? (
        <Stack gap={12}>
          <Row gap={12}>
            <View style={{ flex: 1 }}>
              <Button
                label="−15 s"
                accessibilityLabel="15 Sekunden weniger"
                variant="secondary"
                full
                onPress={() => timer.adjust(-15)}
                testID="sport-timer-minus"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                label="+15 s"
                accessibilityLabel="15 Sekunden mehr"
                variant="secondary"
                full
                onPress={() => timer.adjust(15)}
                testID="sport-timer-plus"
              />
            </View>
          </Row>
          <Row gap={12}>
            <View style={{ flex: 1 }}>{pauseButton}</View>
            <View style={{ flex: 1 }}>
              <Button
                label="Überspringen"
                icon="skip-forward"
                variant="secondary"
                full
                onPress={timer.skip}
                testID="sport-timer-skip"
              />
            </View>
          </Row>
        </Stack>
      ) : (
        <Row gap={12}>
          <IconButton
            icon="skip-back"
            label="Zurück"
            hint="Eine Station zurück"
            variant="soft"
            size={52}
            onPress={timer.back}
            testID="sport-timer-back"
          />
          <View style={{ flex: 1 }}>{pauseButton}</View>
          <IconButton
            icon="skip-forward"
            label="Überspringen"
            variant="soft"
            size={52}
            onPress={timer.skip}
            testID="sport-timer-skip"
          />
        </Row>
      )}
    </View>
  );
}

/**
 * Spec 0234, REQ-006: what the finished Zirkel wrote into its training, with „Rückgängig“; without
 * one (started from the timer's own page, ended early, taken back) the offer to enter it.
 */
function CircuitInTraining(props: { run: Extract<TimerRun, { mode: 'circuit' }>; now: number }) {
  const timer = useSportTimer();
  const { run, now } = props;
  const workouts = useWorkouts();
  const sportTypes = useSportTypes();
  const me = useCurrentMemberId();
  const today = useToday();
  const entry = run.entry && !run.entry.undone ? run.entry : undefined;
  const own = workouts.find((workout) => workout.id === (entry?.workoutId ?? run.workoutId));
  if (entry) {
    return (
      <Stack gap={4} style={{ alignItems: 'center', marginTop: 12 }}>
        <Text variant="bodyStrong" style={{ textAlign: 'center' }} testID="sport-timer-entered">
          {entry.durationS !== undefined
            ? `Im Training eingetragen: Dauer ${timerClock(entry.durationS * 1000)}`
            : own?.durationS != null
              ? 'Im Training notiert, deine Dauer bleibt'
              : 'Im Training notiert'}
        </Text>
        <Row justify="center">
          <Button
            label="Rückgängig"
            variant="link"
            onPress={timer.takeBackEntry}
            testID="sport-timer-entry-undo"
          />
        </Row>
      </Stack>
    );
  }
  // It enters itself in a moment.
  if (own && !run.entry && circuitTotal(run, now) !== undefined) return null;
  if (circuitIntervalsDone(run, now) === 0) return null;
  const training = own ?? workoutOfDay(workouts, me, today);
  return (
    <Stack gap={4} style={{ alignItems: 'center', marginTop: 12 }}>
      {training ? (
        <Row justify="center">
          <Button
            label={`In „${workoutTitle(training, sportTypes)}“ eintragen`}
            icon="plus"
            variant="link"
            onPress={() => timer.enterInto(training.id)}
            testID="sport-timer-enter"
          />
        </Row>
      ) : null}
      {own ? null : (
        <Row justify="center">
          <Button
            label="Als Training eintragen"
            icon="plus"
            variant="link"
            onPress={timer.enterAsTraining}
            testID="sport-timer-enter-new"
          />
        </Row>
      )}
    </Stack>
  );
}

/**
 * The browser's bars (iPhone status bar, `theme-color`) in the timer's dark while it is shown; the
 * previous colours come back on leaving. Only while the page is focused: the Sport tabs keep a page
 * mounted after leaving it (spec 0154, R-15). Safari 26 tints its bars from the page background,
 * which `expo-system-ui` paints on `body`, so `body` turns dark as well.
 */
export function useDarkBrowserChrome(color: string): void {
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'web' || typeof document === 'undefined') return;
      // Spec 0200, REQ-008 (SH11-15): no light install tip over the dark view.
      const releaseImmersive = holdImmersive();
      const metas = [...document.querySelectorAll('meta[name="theme-color"]')];
      const before = metas.map((meta) => meta.getAttribute('content'));
      const root = document.documentElement.style;
      const body = document.body.style;
      const previous = {
        background: root.backgroundColor,
        scheme: root.colorScheme,
        body: body.backgroundColor,
      };
      for (const meta of metas) meta.setAttribute('content', color);
      root.backgroundColor = color;
      root.colorScheme = 'dark';
      body.backgroundColor = color;
      return () => {
        releaseImmersive();
        metas.forEach((meta, at) => meta.setAttribute('content', before[at] ?? color));
        root.backgroundColor = previous.background;
        root.colorScheme = previous.scheme;
        body.backgroundColor = previous.body;
      };
    }, [color]),
  );
}
