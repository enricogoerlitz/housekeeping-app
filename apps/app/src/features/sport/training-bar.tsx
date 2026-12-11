import { useRunningWorkout, useSportTypes } from '@housekeeping/api';
import { elapsedS, formatDuration, timerClock, timerState, workoutTitle } from '@housekeeping/core';
import { Icon, keyboardFocusRing, Text, useBreakpoint, useTheme } from '@housekeeping/ui';
import { usePathname, useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';

import { useSportTimer, useTimerNow } from './timer-context';
import { TRAINING_PATH, trainingHref } from './training-start';

/**
 * The way back into a running training (spec 0132, REQ-002, AC-008): „Oberkörper · 34:12 ›“ over the
 * tab bar on phones, at the foot of the sidebar on wider screens; with its rest running „· Pause
 * 1:12“ (then the timer's own bar stays away). None without a running training of mine and none in
 * the Trainingsmodus.
 */
export function TrainingBar() {
  const workout = useRunningWorkout();
  const sportTypes = useSportTypes();
  const timer = useSportTimer();
  const theme = useTheme();
  const router = useRouter();
  const pathname = usePathname();
  const { isPhone } = useBreakpoint();
  const now = useTimerNow(workout !== undefined);
  if (!workout || pathname === TRAINING_PATH) return null;
  const run = timer.run;
  const rest =
    run?.mode === 'rest' && run.source?.workoutId === workout.id && !timerState(run, now).finished
      ? ` · Pause ${timerClock(timerState(run, now).remainingMs)}`
      : '';
  const label = `${workoutTitle(workout, sportTypes)} · ${formatDuration(elapsedS(workout, now))}${rest}`;
  return (
    <View style={isPhone ? { paddingHorizontal: theme.shape.gutter, paddingBottom: 8 } : undefined}>
      <Pressable
        testID="sport-training-bar"
        accessibilityRole="button"
        accessibilityLabel={`${label}, Training öffnen`}
        onPress={() => router.push(trainingHref(workout.id))}
        style={(state) => {
          const { focused } = state as { focused?: boolean };
          return [
            {
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              minHeight: 44,
              paddingHorizontal: 14,
              borderRadius: theme.shape.radius.control,
              backgroundColor: theme.colors.accentSoft,
              opacity: state.pressed ? 0.8 : 1,
            },
            keyboardFocusRing(theme, focused),
          ];
        }}
      >
        <Icon name="play" size={18} />
        <Text
          variant="smallStrong"
          numberOfLines={isPhone ? 1 : 2}
          style={{ flex: 1, fontVariant: ['tabular-nums'] }}
          testID="sport-training-bar-label"
        >
          {label}
        </Text>
        <Icon name="chevron-right" size={18} />
      </Pressable>
    </View>
  );
}

/** Whether the timer's own bar stays away because the training bar shows its rest. */
export function useRestInTrainingBar(): boolean {
  const workout = useRunningWorkout();
  const timer = useSportTimer();
  const run = timer.run;
  return workout !== undefined && run?.mode === 'rest' && run.source?.workoutId === workout.id;
}
