import { timerBarLabel, timerState } from '@housekeeping/core';
import {
  Icon,
  keyboardFocusRing,
  Text,
  useBottomInset,
  useBreakpoint,
  useTheme,
  useToastAvoid,
} from '@housekeeping/ui';
import { useIsFocused, usePathname, useRouter } from 'expo-router';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { Pressable, View, type HostInstance } from 'react-native';

import { TIMER_PATH, useSportTimer, useTimerNow } from './timer-context';

// Spec 0149, REQ-001; spec 0157, REQ-004: a training's page has no tab bar on phones, so it shows
// the bar at its bottom itself.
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
 * The way back to a running timer (spec 0131, REQ-010): „Zirkel · Runde 3/8 · 0:23 ›“ on phones in
 * the glass of the tab bar above its icons (spec 0227), at the foot of the sidebar on wider screens. None without a timer and none on the
 * timer itself.
 */
export function TimerBar() {
  const { isPhone } = useBreakpoint();
  const takenOver = useSyncExternalStore(subscribeHosts, hostsSnapshot, hostsSnapshot) > 0;
  return isPhone && takenOver ? null : <TimerPill />;
}

/** On phones the bar at the bottom of a training's page, which has no tab bar (spec 0157). */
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
  const inBar = isPhone && !hosted;
  // Spec 0154, AC-008 (R-34): a toast stands above the bar, not on it; hosted at the bottom of a
  // training's page too (spec 0157, AC-013).
  const own = useRef<HostInstance>(null);
  useToastAvoid(own);
  const bottomEdge = useBottomInset();
  const run = timer.run;
  const now = useTimerNow(run !== undefined);
  if (!run || pathname === TIMER_PATH) return null;
  const label = timerBarLabel(run, now);
  const finished = timerState(run, now).finished;
  return (
    <View
      ref={own}
      style={
        hosted
          ? {
              paddingHorizontal: theme.shape.gutter,
              paddingBottom: bottomEdge + 8,
              paddingTop: 8,
            }
          : inBar
            ? { paddingHorizontal: 6, paddingTop: 6 }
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
              // In the bar's glass no box of its own; as round as the mark below it.
              borderRadius: inBar ? 24 : theme.shape.radius.control,
              backgroundColor: inBar ? 'transparent' : theme.colors.accentSoft,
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
