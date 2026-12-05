import { useEffect, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { SWAP_IN_DELAY_MS, SWAP_IN_MS, SWAP_OUT_MS, swapKeyframes } from './header-motion';

const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';

function swapStyles(reduced: boolean) {
  const frames = swapKeyframes(reduced);
  // react-native-web turns `animationKeyframes` into a CSS @keyframes rule: the browser runs it,
  // even while React renders the new day. Native shows the new value at once.
  return StyleSheet.create({
    out: {
      animationKeyframes: [frames.out],
      animationDuration: `${SWAP_OUT_MS}ms`,
      animationTimingFunction: EASE_OUT,
      animationFillMode: 'forwards',
    } as ViewStyle,
    in: {
      animationKeyframes: [frames.in],
      animationDuration: `${SWAP_IN_MS}ms`,
      animationDelay: `${SWAP_IN_DELAY_MS}ms`,
      animationTimingFunction: EASE_OUT,
      animationFillMode: 'both',
    } as ViewStyle,
  });
}
const BLURRED = Platform.OS === 'web' ? swapStyles(false) : undefined;
const FADED = Platform.OS === 'web' ? swapStyles(true) : undefined;

/** How long the old value stays for its way out. */
const GONE_AFTER_MS = Math.max(SWAP_OUT_MS, SWAP_IN_DELAY_MS + SWAP_IN_MS) + 60;

interface Slot {
  value: string;
  /** Counts the changes, so a value that comes back mounts anew and plays its way in. */
  key: number;
}

/**
 * Shows a value that changes now and then, e.g. the day in the header (spec 0086, REQ-004): the old
 * value blurs out while the new one comes in sharp at the same place; nothing around it moves. The
 * first value stands at once. Reduced motion: a plain crossfade. `children` draws a value; `current`
 * is false for the old one on its way out (no test id, no heading, hidden from screen readers).
 */
export function BlurSwap(props: {
  value: string;
  children: (value: string, current: boolean) => ReactNode;
}) {
  const reduced = useReducedMotion();
  const [slots, setSlots] = useState<{ now: Slot; old?: Slot }>(() => ({
    now: { value: props.value, key: 0 },
  }));
  if (slots.now.value !== props.value) {
    setSlots({ now: { value: props.value, key: slots.now.key + 1 }, old: slots.now });
  }
  const old = slots.old;
  useEffect(() => {
    if (!old) return;
    const timer = setTimeout(() => setSlots((current) => ({ now: current.now })), GONE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [old]);
  const styles = reduced ? FADED : BLURRED;
  const changed = slots.now.key > 0;
  return (
    <View>
      <View key={slots.now.key} {...NOW} style={changed ? styles?.in : undefined}>
        {props.children(slots.now.value, true)}
      </View>
      {old ? (
        <View
          key={old.key}
          {...OLD_MARK}
          aria-hidden
          pointerEvents="none"
          style={[OLD, styles?.out]}
        >
          {props.children(old.value, false)}
        </View>
      ) : null}
    </View>
  );
}

const OLD: ViewStyle = { position: 'absolute', top: 0, left: 0, right: 0 };
// The two slots marked in the DOM (react-native-web), for tests and the walk-through.
const NOW = { dataSet: { swap: 'now' } } as object;
const OLD_MARK = { dataSet: { swap: 'old' } } as object;
