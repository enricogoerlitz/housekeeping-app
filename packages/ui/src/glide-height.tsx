import { useEffect, useState, type ReactNode } from 'react';
import { Platform, View, type ViewStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

/** How long a page stands before a change of height glides (its build-up is over). */
const SETTLE_MS = 600;
const GLIDE_MS = 200;
const GLIDE = (
  Platform.OS === 'web'
    ? {
        transitionProperty: 'height',
        transitionDuration: `${GLIDE_MS}ms`,
        transitionTimingFunction: 'cubic-bezier(0.4, 0, 0.2, 1)',
      }
    : null
) as ViewStyle | null;

/**
 * A line that comes and goes with what it is about (spec 0089, REQ-005: "Abende frei" under the
 * calendar's week navigation): its height glides in 200 ms instead of pushing everything below it
 * in a single frame. While the page builds up and with reduced motion it changes at once.
 */
export function GlideHeight(props: { children?: ReactNode; testID?: string }) {
  const [height, setHeight] = useState<number>();
  const [settled, setSettled] = useState(false);
  const reduced = useReducedMotion();
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <View
      testID={props.testID}
      style={[{ overflow: 'hidden', height }, settled && !reduced ? GLIDE : null]}
    >
      <View onLayout={(event) => setHeight(event.nativeEvent.layout.height)}>{props.children}</View>
    </View>
  );
}
