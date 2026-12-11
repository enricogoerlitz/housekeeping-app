import { timerBarLabel, timerState } from '@housekeeping/core';
import {
  Icon,
  keyboardFocusRing,
  Text,
  useBreakpoint,
  useTheme,
  useToastAvoid,
} from '@housekeeping/ui';
import { useIsFocused, usePathname, useRouter } from 'expo-router';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { Pressable, View, type HostInstance } from 'react-native';

import { TIMER_PATH, useSportTimer, useTimerNow } from './timer-context';

// Spec 0149, REQ-001: a page with the Mitschrift at its bottom shows the bar above it itself, so
// the bar over the tab bar does not lie on the field.
let hosts = 0;
const hostListeners = new Set<() => void>();
function setHosts(next: number) {
  hosts = next;
  for (const listener of hostListeners) listener();
}
function subscribeHosts(listener: () => void): () => void {
  hostListeners.add(listener);
  return () => hostListeners.delete(listener);
}
const hostsSnapshot = () => hosts;

/**
 * The way back to a running timer (spec 0131, REQ-010): „Zirkel · Runde 3/8 · 0:23 ›“ over the tab
 * bar on phones, at the foot of the sidebar on wider screens. None without a timer and none on the
 * timer itself.
 */
export function TimerBar() {
  const { isPhone } = useBreakpoint();
  const takenOver = useSyncExternalStore(subscribeHosts, hostsSnapshot, hostsSnapshot) > 0;
  return isPhone && takenOver ? null : <TimerPill />;
}

/** On phones the bar above the Mitschrift of the shown page instead of over the tab bar (spec 0149). */
export function HostedTimerBar() {
  const { isPhone } = useBreakpoint();
  // Only while its page is shown: a page left open under another tab takes nothing over.
  const focused = useIsFocused();
  const hosting = isPhone && focused;
  useEffect(() => {
    if (!hosting) return;
    setHosts(hosts + 1);
    return () => setHosts(hosts - 1);
  }, [hosting]);
  return hosting ? <TimerPill hosted /> : null;
}

function TimerPill({ hosted = false }: { hosted?: boolean }) {
  const timer = useSportTimer();
  const theme = useTheme();
  const router = useRouter();
  const pathname = usePathname();
  const { isPhone } = useBreakpoint();
  // Spec 0154, AC-008 (R-34): a toast stands above the bar over the tab bar, not on it. Hosted
  // above the Mitschrift, the bar is part of the room the toast keeps clear anyway.
  const own = useRef<HostInstance>(null);
  useToastAvoid(own);
  const run = timer.run;
  const now = useTimerNow(run !== undefined);
  if (!run || pathname === TIMER_PATH) return null;
  const label = timerBarLabel(run, now);
  const finished = timerState(run, now).finished;
  return (
    <View
      ref={hosted ? undefined : own}
      style={
        isPhone
          ? { paddingHorizontal: hosted ? 0 : theme.shape.gutter, paddingBottom: 8 }
          : undefined
      }
    >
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
