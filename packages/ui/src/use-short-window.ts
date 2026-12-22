import { useSyncExternalStore } from 'react';
import { Platform, useWindowDimensions } from 'react-native';

import { restingHeight, type LayoutRest } from './layout-keyboard';
import { typingInField } from './use-layout-keyboard';

// Spec 0202, REQ-001 (A12-01, T12-01, L12-01): react-native-web's window height is the visual
// viewport, which the iPhone keyboard makes lower; Android's Chrome makes the page itself lower
// (`interactive-widget=resizes-content`). A layout chosen by that height swaps a focused field
// out of its place and the keyboard goes. The page's own height, kept while a field is typed in,
// leaves the keyboard out.

let rest: LayoutRest | undefined;

function read(): number {
  rest = restingHeight(rest, {
    width: document.documentElement.clientWidth || window.innerWidth,
    height: document.documentElement.clientHeight || window.innerHeight,
    typing: typingInField(),
  });
  return rest.height;
}

function subscribe(listener: () => void): () => void {
  window.addEventListener('resize', listener);
  return () => window.removeEventListener('resize', listener);
}

/** The window is lower than `limit` without a keyboard (spec 0194, REQ-015: 200 % zoom). */
export function useShortWindow(limit: number): boolean {
  const native = useWindowDimensions().height;
  const web = useSyncExternalStore(
    Platform.OS === 'web' ? subscribe : noSubscribe,
    Platform.OS === 'web' ? read : () => native,
    () => native,
  );
  return (Platform.OS === 'web' ? web : native) < limit;
}

function noSubscribe(): () => void {
  return () => undefined;
}
