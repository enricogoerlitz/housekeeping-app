import { useLayoutEffect, useRef, type ReactNode } from 'react';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

const FADE = {
  duration: 200,
  easing: Easing.bezier(0.4, 0, 0.2, 1),
  reduceMotion: ReduceMotion.Never,
};

/**
 * Content that is swapped without moving (spec 0089, REQ-002: the overview's day after a swipe on
 * the Tagesleiste): when `swapKey` changes while `fade` is set, the new content fades in over
 * 200 ms instead of replacing the old one in a single frame. Other changes show at once.
 */
export function SwapFade(props: { swapKey: string; fade: boolean; children?: ReactNode }) {
  const opacity = useSharedValue(1);
  const shown = useRef(props.swapKey);
  useLayoutEffect(() => {
    if (shown.current === props.swapKey) return;
    shown.current = props.swapKey;
    if (!props.fade) return;
    opacity.set(0);
    opacity.set(withTiming(1, FADE));
  });
  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  return <Animated.View style={style}>{props.children}</Animated.View>;
}
