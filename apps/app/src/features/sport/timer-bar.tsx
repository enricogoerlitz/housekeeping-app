import { timerBarLabel, timerState } from '@housekeeping/core';
import { Icon, keyboardFocusRing, Text, useBreakpoint, useTheme } from '@housekeeping/ui';
import { usePathname, useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';

import { TIMER_PATH, useSportTimer, useTimerNow } from './timer-context';
import { useRestInTrainingBar } from './training-bar';

/**
 * The way back to a running timer (spec 0131, REQ-010): „Zirkel · Runde 3/8 · 0:23 ›“ over the tab
 * bar on phones, at the foot of the sidebar on wider screens. None without a timer and none on the
 * timer itself.
 */
export function TimerBar() {
  const timer = useSportTimer();
  const theme = useTheme();
  const router = useRouter();
  const pathname = usePathname();
  const { isPhone } = useBreakpoint();
  const run = timer.run;
  const now = useTimerNow(run !== undefined);
  // Spec 0132: the rest of the running training shows in the training's bar.
  const restInTraining = useRestInTrainingBar();
  if (!run || pathname === TIMER_PATH || restInTraining) return null;
  const label = timerBarLabel(run, now);
  const finished = timerState(run, now).finished;
  return (
    <View style={isPhone ? { paddingHorizontal: theme.shape.gutter, paddingBottom: 8 } : undefined}>
      <Pressable
        testID="sport-timer-bar"
        accessibilityRole="button"
        accessibilityLabel={`${label}, Timer öffnen`}
        onPress={() => router.push(TIMER_PATH)}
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
        <Icon name={finished ? 'check' : 'timer'} size={18} />
        <Text
          variant="smallStrong"
          // Two lines in the narrow sidebar, one over the tab bar.
          numberOfLines={isPhone ? 1 : 2}
          style={{ flex: 1, fontVariant: ['tabular-nums'] }}
          testID="sport-timer-bar-label"
        >
          {label}
        </Text>
        <Icon name="chevron-right" size={18} />
      </Pressable>
    </View>
  );
}
