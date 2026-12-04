import { Platform } from 'react-native';

/** Stars that can be rated: a finger dragged along them sets the value (spec 0011, REQ-004). */
const RATABLE = '[role="slider"]:not([aria-disabled="true"])';

/**
 * Web: a touch starting in an area that scrolls sideways belongs to that area (spec 0029,
 * decision 8), not to a swipe around it; so does one on the stars ("Wie war’s?", spec 0079).
 */
export function keepsSidewaysMove(target: unknown): boolean {
  if (Platform.OS !== 'web') return false;
  if ((target as { closest?: (selector: string) => unknown }).closest?.(RATABLE)) return true;
  const view = globalThis as unknown as {
    getComputedStyle?: (element: unknown) => { overflowX: string };
  };
  let node = target as { scrollWidth?: number; clientWidth?: number; parentElement?: unknown };
  while (node && typeof node.scrollWidth === 'number') {
    if (node.scrollWidth > (node.clientWidth ?? 0) + 1) {
      const overflow = view.getComputedStyle?.(node).overflowX;
      if (overflow === 'auto' || overflow === 'scroll') return true;
    }
    node = node.parentElement as typeof node;
  }
  return false;
}
