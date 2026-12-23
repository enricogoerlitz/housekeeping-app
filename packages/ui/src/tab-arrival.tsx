import {
  createContext,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import type { SharedValue } from 'react-native-reanimated';

import type { GlidePart } from './swipe-glide';

/**
 * Set by a Screen around its header, tabs and toolbar: how many tabs on from the shown one a
 * decided swipe goes (spec 0089, REQ-004), 0 at rest. Its view tabs mark the target at once.
 */
export const TabArrivalContext = createContext(0);

/**
 * The swipe of a Screen's content as it moves (spec 0089, REQ-004): where the content stands, how
 * wide it is and which tab it shows. The underline of the view tabs follows it with the finger.
 */
export interface TabSwipeMotion {
  offset: SharedValue<number>;
  width: SharedValue<number>;
  index: SharedValue<number>;
  /** What glides on with the content once the finger let go (spec 0236). */
  parts: Set<GlidePart>;
  count: number;
}
export const TabSwipeMotionContext = createContext<TabSwipeMotion | undefined>(undefined);

/**
 * What a decided swipe will show, before it shows (spec 0089, REQ-001). A swipe names its target
 * when the finger lets go (`TabSwipe.onCommit`); the page draws the new tab only once the content
 * stands. The parts of the page that name the shown tab (title, range, Tagesleiste) read the target
 * through `Arriving`, so they change at once and only they draw again: drawing the whole page then
 * would make the glide stutter in the browser.
 */
export interface Arrival {
  /** The swipe from `from` goes to `to`; undefined takes it back. */
  set: (from: string, to: string | undefined) => void;
  subscribe: (listener: () => void) => () => void;
  get: () => { from: string; to: string } | undefined;
}

function createArrival(): Arrival {
  let current: { from: string; to: string } | undefined;
  const listeners = new Set<() => void>();
  return {
    set: (from, to) => {
      current = to === undefined ? undefined : { from, to };
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    get: () => current,
  };
}

/**
 * One per page: lives as long as the page. `shown` is the tab the page shows: once another one
 * shows, a named target is done (it arrived, or a tap went elsewhere) and is forgotten, before the
 * frame is painted. Kept, it named the old target again when the page came back to where the swipe
 * began (spec 0089, N-02).
 */
export function useArrival(shown: string): Arrival {
  const [arrival] = useState(createArrival);
  const last = useRef(shown);
  useLayoutEffect(() => {
    if (last.current === shown) return;
    last.current = shown;
    if (arrival.get() !== undefined) arrival.set(shown, undefined);
  }, [arrival, shown]);
  return arrival;
}

/**
 * The tab to name: the target of a swipe that left `shown`, else `shown`. A target named for
 * another shown tab counts no more, so the new tab and a stale target never meet.
 */
export function useArriving(arrival: Arrival, shown: string): string {
  const current = useSyncExternalStore(arrival.subscribe, arrival.get, arrival.get);
  return current && current.from === shown ? current.to : shown;
}

/** Draws `children` with the tab to name; only this part draws again when a swipe names one. */
export function Arriving(props: {
  arrival: Arrival;
  shown: string;
  children: (value: string) => ReactNode;
}) {
  return props.children(useArriving(props.arrival, props.shown));
}
