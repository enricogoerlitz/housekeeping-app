import { stickyTopStyle, useStickyTop, useTabPreview } from '@housekeeping/ui';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
} from 'react';
import { Platform, type HostInstance, type ViewStyle } from 'react-native';

// Phones and scrolling tablets open week and year at today (spec 0021, REQ-004): the page scrolls
// so the day or month stands right under the tabs. The app ships as a web app (PWA), where the
// page is a scrolling element of the DOM; other platforms keep the top.

function isElement(node: unknown): node is HTMLElement {
  return typeof HTMLElement !== 'undefined' && node instanceof HTMLElement;
}

function scrollerOf(node: HTMLElement): HTMLElement | null {
  for (let parent = node.parentElement; parent; parent = parent.parentElement) {
    const { overflowY } = getComputedStyle(parent);
    if (overflowY === 'auto' || overflowY === 'scroll') return parent;
  }
  return null;
}

/**
 * Puts the scroll area at `top` at once. Not `scrollTo`: react-native-web gives a scroll view's
 * element its own `scrollTo({ x, y, animated })`, which read `{ top }` as "to 0, animated" – the
 * week no longer opened at today and a swiped year slid up (spec 0089, N-01, N-05).
 */
function scrollAreaTo(scroller: HTMLElement, top: number): void {
  scroller.scrollTop = top;
}

/**
 * The page to the node's top, without animation; `toTop` to the start of the page instead. The
 * neighbour tab drawn beside a tab swipe (`own`, spec 0034, REQ-007) moves only its own scroller:
 * `scrollIntoView` would also move the page it stands beside.
 */
function scrollPageTo(
  node: HostInstance | undefined,
  toTop: boolean,
  own: boolean,
  first?: HostInstance,
): void {
  if (Platform.OS !== 'web' || !isElement(node)) return;
  const scroller = scrollerOf(node);
  if (toTop) {
    if (scroller) scrollAreaTo(scroller, 0);
  } else if (!own && !scroller) node.scrollIntoView({ block: 'start', inline: 'nearest' });
  else if (scroller && isElement(first)) {
    // Where the first node stands at the top of the page, with the same room above it (spec 0115,
    // REQ-008): the distance between the two does not depend on how far the page is scrolled.
    scrollAreaTo(scroller, node.getBoundingClientRect().top - first.getBoundingClientRect().top);
  } else if (scroller) {
    // On phones header and tabs lie over the top of the scroll area, which keeps that much room
    // above its content: the node goes right below them. Measured before the first frame since
    // spec 0089, so the room is there from the start.
    const content = scroller.firstElementChild;
    const room = content ? Number.parseFloat(getComputedStyle(content).paddingTop) || 0 : 0;
    const shift = node.getBoundingClientRect().top - scroller.getBoundingClientRect().top - room;
    scrollAreaTo(scroller, scroller.scrollTop + shift);
  }
}

/**
 * Set around the neighbouring week, month or year drawn beside the grid during a swipe (spec 0034,
 * REQ-013). It stands in the page's own scroller, so it never scrolls.
 */
export const PeriodPreviewContext = createContext(false);

/**
 * The style of a head that stays at the top while its period scrolls (spec 0030, REQ-001), on
 * `background`. Not in the neighbouring period beside the grid: it stands moved down to where it
 * will stand, and a sticky head there stuck against the scrolled page's place, low in its day over
 * the entries (spec 0115, REQ-002).
 */
export function usePeriodSticky(): (background: string) => ViewStyle {
  const top = useStickyTop();
  const beside = useContext(PeriodPreviewContext);
  return (background) => (beside ? {} : stickyTopStyle(Platform.OS, background, top));
}

/**
 * How far the page around `node` is scrolled. The neighbouring period drawn beside the grid
 * moves down by as much, so it stands where it will stand at the top of the page (spec 0089).
 */
export function pageScrollTop(node: unknown): number {
  if (Platform.OS !== 'web' || !isElement(node)) return 0;
  return scrollerOf(node)?.scrollTop ?? 0;
}

/**
 * Nodes by key and a scroll to `target` on mount and whenever `request` or `period` changes: the
 * first key means the start of the page. `request` changes on a change of view, paging and
 * „Heute“; the address may follow a moment later, so the shown `period` counts too. Choosing a
 * day changes neither, so the year stays where it is while the day window opens. `swiped`: a
 * period reached by swiping starts at the top of the page, where its neighbour was drawn beside
 * the grid, before the first frame shows it (spec 0089, REQ-005).
 */
export function useScrollTo<K>(options: {
  enabled: boolean;
  request: number;
  period: string;
  target: K;
  first: K;
  swiped: boolean;
  /** The target goes where the first node stands at the top of the page, not right under the tabs. */
  alignWithFirst?: boolean;
}): (key: K, node: HostInstance | null) => void {
  const nodes = useRef(new Map<K, HostInstance>());
  const preview = useTabPreview();
  const beside = useContext(PeriodPreviewContext);
  const scroll = useEffectEvent(() => {
    if (!options.enabled || options.swiped || beside) return;
    scrollPageTo(
      nodes.current.get(options.target),
      options.target === options.first,
      preview,
      options.alignWithFirst ? nodes.current.get(options.first) : undefined,
    );
  });
  const toTop = useEffectEvent(() => {
    if (!options.enabled || !options.swiped || beside) return;
    scrollPageTo(nodes.current.get(options.first), true, preview);
  });
  useLayoutEffect(() => toTop(), [options.period, options.swiped]);
  useEffect(() => {
    const frame = requestAnimationFrame(() => scroll());
    return () => cancelAnimationFrame(frame);
  }, [options.request, options.period]);
  return useCallback((key: K, node: HostInstance | null) => {
    if (node) nodes.current.set(key, node);
    else nodes.current.delete(key);
  }, []);
}
