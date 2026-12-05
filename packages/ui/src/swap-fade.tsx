import { useEffect, useState, type ReactNode } from 'react';
import { Platform, View, type ViewStyle } from 'react-native';

import { useArriving, type Arrival } from './tab-arrival';

/** How far the old content fades while the new one is on its way: dimmed, never gone. */
export const SWAP_DIP = 0.35;
const OUT_MS = 150;
const IN_MS = 220;
const transition = (ms: number) =>
  (Platform.OS === 'web'
    ? {
        transitionProperty: 'opacity',
        transitionDuration: `${ms}ms`,
        transitionTimingFunction: 'cubic-bezier(0.4, 0, 0.2, 1)',
      }
    : null) as ViewStyle | null;

/**
 * Content that is swapped without moving (spec 0089, REQ-002: the overview's day after a swipe on
 * the Tagesleiste). From the moment the swipe names its target (`arrival`) the old content dims;
 * the new one comes in at that dim and brightens. No frame is empty, nothing changes in a single
 * frame. A CSS transition draws it, so it keeps going while the browser lays out the new day.
 * Other changes (a tap, a swipe on the content itself) show at once.
 */
export function SwapFade(props: { swapKey: string; arrival: Arrival; children?: ReactNode }) {
  const leaving = useArriving(props.arrival, props.swapKey) !== props.swapKey;
  // The day shown, and whether it came through the dip: only what the swipe named does. Read while
  // the page still knows the target; it forgets it once the new day is in place.
  const [seen, setSeen] = useState({ key: props.swapKey, dim: false });
  if (seen.key !== props.swapKey) {
    setSeen({ key: props.swapKey, dim: props.arrival.get()?.to === props.swapKey });
  }
  // Two frames on, so the brightening starts after the new day was laid out and painted dim.
  useEffect(() => {
    if (!seen.dim) return undefined;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setSeen((now) => ({ ...now, dim: false })));
    });
    return () => cancelAnimationFrame(frame);
  }, [seen]);
  const dim = leaving || seen.dim;
  return (
    <View style={[{ opacity: dim ? SWAP_DIP : 1 }, transition(dim ? OUT_MS : IN_MS)]}>
      {props.children}
    </View>
  );
}
