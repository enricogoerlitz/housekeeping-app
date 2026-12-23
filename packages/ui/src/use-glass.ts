import { useSyncExternalStore } from 'react';
import { Platform, type ViewStyle } from 'react-native';

import { glassOf } from './glass';
import { useTheme } from './theme-context';

/** Chrome tells it; Safari does not (iOS "Transparenz reduzieren" stays unknown to a page). */
const LESS_TRANSPARENCY = '(prefers-reduced-transparency: reduce)';

function lessTransparency(): MediaQueryList | undefined {
  if (Platform.OS !== 'web' || typeof matchMedia === 'undefined') return undefined;
  return matchMedia(LESS_TRANSPARENCY);
}

function subscribe(listener: () => void): () => void {
  const list = lessTransparency();
  list?.addEventListener?.('change', listener);
  return () => list?.removeEventListener?.('change', listener);
}

function blurs(): boolean {
  if (Platform.OS !== 'web' || typeof CSS === 'undefined' || !CSS.supports) return false;
  return (
    CSS.supports('backdrop-filter', 'blur(1px)') ||
    CSS.supports('-webkit-backdrop-filter', 'blur(1px)')
  );
}

const solid = () => !blurs() || lessTransparency()?.matches === true;

/** The glass of what floats at the bottom of a phone (spec 0227), opaque where it cannot blur. */
export function useGlass(radius: number): ViewStyle {
  const theme = useTheme();
  return glassOf(theme, radius, useSyncExternalStore(subscribe, solid, solid));
}
