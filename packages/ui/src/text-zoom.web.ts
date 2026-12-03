import { useSyncExternalStore } from 'react';
import type { TextStyle } from 'react-native';

import { textZoom } from './text-zoom-scale';

// Spec 0075, AC-050: the web app sets its sizes in px and `text-size-adjust: 100%`, so a larger
// text size of the device never reaches it. Long text asks for it here and grows as a whole with
// `zoom`: sizes, line heights and spacing together, reflowing inside its width.

const IOS_BODY = '-apple-system-body';

function probe(style: { font?: string; fontSize?: string }): number {
  const node = document.createElement('span');
  Object.assign(node.style, { position: 'absolute', visibility: 'hidden' }, style);
  document.body.append(node);
  const size = Number.parseFloat(window.getComputedStyle(node).fontSize);
  node.remove();
  return size;
}

function measure(): number {
  const knowsIos = typeof CSS !== 'undefined' && CSS.supports?.('font', IOS_BODY);
  return textZoom({
    browser: probe({ fontSize: 'medium' }),
    ios: knowsIos ? probe({ font: IOS_BODY }) : undefined,
    android: probe({ fontSize: 'calc(16px * env(preferred-text-scale, 1))' }),
  });
}

let current: number | undefined;

/** The text size changes in the system settings, so it is read again on the way back. */
function subscribe(listener: () => void): () => void {
  const read = () => {
    if (document.visibilityState !== 'visible') return;
    current = measure();
    listener();
  };
  document.addEventListener('visibilitychange', read);
  return () => document.removeEventListener('visibilitychange', read);
}

const snapshot = () => (current ??= measure());

/**
 * The style for the outermost element of long text; null at the usual text size.
 *
 * @public Metro resolves the import of the native twin to this file on the web.
 */
export function useTextZoom(): TextStyle | null {
  const zoom = useSyncExternalStore(subscribe, snapshot, () => 1);
  return zoom === 1 ? null : ({ zoom } as unknown as TextStyle);
}
