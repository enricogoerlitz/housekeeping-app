/**
 * Something one screen hands to the page it is opening (spec 0128, AC-030): one at a time, taken
 * once, and gone after `ttlMs` when no page took it, so a later normal open of that entry never
 * starts from a stale hand-over.
 */
export interface PageHandover<T> {
  put: (key: string, value: T) => void;
  /** What waits for this key, without taking it (for a page's first render). */
  peek: (key: string) => T | undefined;
  /** What waits for this key, once. */
  take: (key: string) => T | undefined;
  clear: () => void;
}

export function createPageHandover<T>(
  ttlMs: number,
  now: () => number = Date.now,
): PageHandover<T> {
  let waiting: { key: string; value: T; at: number } | undefined;
  const current = (key: string) => {
    if (waiting && now() - waiting.at > ttlMs) waiting = undefined;
    return waiting?.key === key ? waiting.value : undefined;
  };
  return {
    put: (key, value) => {
      waiting = { key, value, at: now() };
    },
    peek: current,
    take: (key) => {
      const value = current(key);
      if (value !== undefined) waiting = undefined;
      return value;
    },
    clear: () => {
      waiting = undefined;
    },
  };
}
