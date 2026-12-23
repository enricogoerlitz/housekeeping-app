import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  View,
  type HostInstance,
  type LayoutChangeEvent,
  type ScrollViewInstance,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { useOnAvoided } from './avoided-bands';
import { BlurSwap } from './blur-swap';
import {
  fingersDown,
  pageScrollOf,
  useHeaderScroll,
  watchFingers,
  type HeaderPull,
} from './header-scroll';
import { bottomInset } from './bottom-inset';
import { RowExitGate } from './check';
import { IconButton, keyboardFocusRing } from './controls';
import { CountBadge } from './count-badge';
import { useKeyboard } from './keyboard';
import { useLayoutKeyboard } from './use-layout-keyboard';
import { useKeyboardGlide } from './keyboard-glide';
import { linkPress } from './link-press';
import { useHover } from './pointer';
import { scrollFade, scrollFadeMask } from './scroll-fade';
import { scrollableNode, useTopScroller } from './scroll-top';
import { linkEnter } from './space-key';
import { tabSwipeTouchAction, type TabSwipe } from './tab-swipe';
import { TabPreviewContext } from './tab-preview';
import { TabSwipeArea, arrivingChrome } from './tab-swipe-area';
import { TabArrivalContext, TabSwipeMotionContext } from './tab-arrival';
import { icons, type IconName } from './icons';
import { Divider, Icon, Text } from './primitives';
import { AreaToneContext, ToneContext, pageFill, useBreakpoint, useTheme } from './theme-context';
import type { Tone } from './themes';
import { useShrinkingTitle } from './use-title-fit';
import { bottomEdge, largeTitleUnder } from './large-title';
import {
  blurShown,
  compactTitleAt,
  compactTitleShown,
  headShift,
  swipeBlend,
  headerSnap,
  pageEnd,
  toolbarOffset,
} from './header-motion';

export const TAB_BAR_HEIGHT = 62;

/**
 * Distance from the bottom edge for anything at the bottom of the screen: the safe area plus the
 * gap above the home bar, or `minimum` without a home bar (spec 0029, REQ-002).
 */
export function useBottomInset(minimum = 0): number {
  return bottomInset(useSafeAreaInsets().bottom, minimum);
}
const SIDEBAR_WIDTH = 256;
/** Widest content of a page; wider windows centre it (spec 0005, AC-012). */
const CONTENT_MAX_WIDTH = 1320;
/** Page margin from tablet width on, next to the sidebar. */
export const WIDE_GUTTER = 36;

// A `titleOnScroll` bar without a big title on its page shows its title after this much scrolling
// and hides it again near the top. The gap between both keeps it from flickering.
const COLLAPSE_AT = 56;
const EXPAND_AT = 8;
/** After a swipe from far down, header and toolbar glide back to their place (spec 0086, AC-012). */
const GLIDE_MS = 320;
const GLIDE = (
  Platform.OS === 'web'
    ? {
        transitionProperty: 'transform',
        transitionDuration: `${GLIDE_MS}ms`,
        // The curve of iOS sheets: it travels visibly instead of landing in the first frames.
        transitionTimingFunction: 'cubic-bezier(0.32, 0.72, 0, 1)',
      }
    : null
) as ViewStyle | null;
/** Spec 0092, REQ-005: once scrolling rested this long, a toolbar partly under the bar settles. */
const SNAP_AFTER_MS = 150;
const SNAP = { duration: 200, easing: Easing.bezier(0.23, 1, 0.32, 1) };
/** Spec 0092, REQ-011: a page pulled past its top on the header springs back without bouncing. */
const PULL_BACK = { duration: 400, dampingRatio: 1 };

/**
 * What a phone's Screen hands its ScreenHeader (spec 0086): the bar keeps its height, the big part
 * slides under it with the scroll (`slide`), the small title shows in the bar once the big one is
 * under it (`label`). The header reports the sizes it lays out.
 */
interface PhoneChrome {
  /** The narrow bar from the start, without big part (a chat, the agent while typing). */
  compact: boolean;
  label: boolean;
  slide: ReturnType<typeof useAnimatedStyle>;
  glide: boolean;
  gutter: number;
  barFill: ViewStyle;
  bigFill: ViewStyle;
  onBar: (height: number) => void;
  onBig: (height: number) => void;
  onTitle: (top: number, height: number) => void;
}

/**
 * Whether a `titleOnScroll` bar shows its title because the page is scrolled (`collapsed`) or its
 * big title has scrolled under it (`titleUnder`, undefined without one); on phones in a Screen the
 * bar of every other header (`phone`). Read by ScreenHeader.
 */
const ScreenChromeContext = createContext<{
  collapsed: boolean;
  titleUnder?: boolean;
  /** The page shows its title big in the content (spec 0205, REQ-003): the bar's is no heading. */
  largeTitle?: boolean;
  phone?: PhoneChrome;
}>({
  collapsed: false,
});

/** Set by a phone's Screen: the big title of its page registers here (spec 0056, REQ-009). */
const LargeTitleContext = createContext<((node: unknown) => void) | undefined>(undefined);

/**
 * For the big title of a page with a `titleOnScroll` header (the recipe page): put the returned
 * ref on it, and on phones the bar shows the title once this one has scrolled under the bar.
 */
export function useLargeTitle(): ((node: unknown) => void) | undefined {
  return useContext(LargeTitleContext);
}

/** In place of a tab swipe that was switched off: nothing to swipe to. */
const NO_SWIPE: TabSwipe = { index: 0, count: 1, onStep: () => undefined };

/**
 * Set by a Screen with `scroll={false}` for the list that scrolls the page instead (InfiniteList):
 * `inset` is the space the fixed header takes above the content on phones, `onScroll` a worklet
 * that receives the scroll offset, so header and toolbar react as on a scrolling Screen.
 */
export const PageScrollContext = createContext<
  | {
      inset: number;
      onScroll: (y: number) => void;
      touch?: ViewStyle | null;
      /**
       * Spec 0089, REQ-006: the list starts at `y` (its remembered place, else 0): header and
       * toolbar stand as after scrolling there from the top, from the first frame.
       */
      onStart?: (y: number) => void;
    }
  | undefined
>(undefined);

/**
 * The scroll switch of a Screen that scrolls itself (spec 0016, plan decision 2): a drag turns
 * the page's scrolling off on native while an entry hangs on the finger, and scrolls the page
 * along at the top and bottom edges.
 */
export interface PageScrollControl {
  setScrollEnabled: (enabled: boolean) => void;
  scrollBy: (dy: number) => void;
  /** The scroll area in window coordinates, where the bands that scroll along lie. */
  measure: (
    done: (rect: { x: number; y: number; width: number; height: number } | null) => void,
  ) => void;
}

export const PageScrollControlContext = createContext<PageScrollControl | undefined>(undefined);

/**
 * Phones (spec 0092, REQ-007): how far below the top of the scroll area a sticky head has to
 * stick, so the tabs that stay over the content do not hide it; 0 elsewhere.
 */
const StickyTopContext = createContext(0);

/** For `stickyTopStyle`: where in the page's scroll area a sticky head stays visible. */
export function useStickyTop(): number {
  return useContext(StickyTopContext);
}

/**
 * Set by Screen around its `aside`: a DockedPanel at the bottom reports the height it covers, so
 * the page gets that much room at its end.
 */
export const AsideInsetContext = createContext<((height: number) => void) | undefined>(undefined);

/** The height of a view as the browser lays it out now; undefined off the web or unmeasured. */
function domHeight(node: unknown): number | undefined {
  if (typeof HTMLElement === 'undefined' || !(node instanceof HTMLElement)) return undefined;
  const height = node.getBoundingClientRect().height;
  return height > 0 ? height : undefined;
}

/** The scroll of a neighbour tab drawn during a swipe moves nothing on the page. */
function ignoreScroll(_y: number) {
  'worklet';
}

export interface ScreenProps {
  children?: ReactNode;
  /**
   * Fixed content above the scroll area that stays visible, usually a ScreenHeader. On phones a
   * ScreenHeader here shrinks to a narrow bar while the page is scrolled.
   */
  header?: ReactNode;
  /** View tabs below the header; they stay visible. */
  tabs?: ReactNode;
  /**
   * On phones a sideways swipe over the content changes these view tabs (spec 0029, REQ-003);
   * build it with `tabSwipe(options, value, onChange)`, the same as the tabs get.
   */
  tabSwipe?: TabSwipe;
  /**
   * Search field and filter row below the tabs. On phones they slide away while scrolling down and
   * come back on scrolling up; on wider screens they stay.
   */
  toolbar?: ReactNode;
  /**
   * Spec 0087: the toolbar belongs to the shown tab. On phones it slides with the content during a
   * tab swipe, and the neighbour drawn beside it shows its own toolbar. Without it the toolbar
   * stays while the content swipes (the overview's day navigation, spec 0071, AC-012).
   */
  toolbarSwipes?: boolean;
  /** Fixed content below the scroll area, e.g. a ComposerBar. */
  footer?: ReactNode;
  /**
   * Spec 0075, REQ-010: the footer floats over the page, which scrolls under it down to the bottom
   * edge and keeps as much room at its end.
   */
  footerFloats?: boolean;
  /**
   * A DockedPanel: from 1100 px it stands right of the scroll area, below header and tabs; on
   * phones and tablets it lies over the lower part of the screen area, above the tab bar.
   */
  aside?: ReactNode;
  /**
   * false for screens that manage their own scrolling. With a header on phones the scrolling child
   * must be an InfiniteList: it takes the header's space as its inset (PageScrollContext).
   */
  scroll?: boolean;
  /** Area of the screen (spec 0005, D4); "Frisch" paints its primary action in this colour. */
  tone?: Tone;
  /**
   * Maximum page width including the margins. Keep the default: one width per area, never per tab
   * or content, or the content jumps when switching tabs (spec 0005, AC-011).
   */
  maxWidth?: number;
  /** Extra space at the end so the last row can scroll clear of the floating assistant button. */
  clearFab?: boolean;
  /**
   * Phones: the header stays the narrow bar, as if scrolled — the agent while typing, so the chat
   * keeps its room above the keyboard (spec 0067, UI review 27.11.), and in a chat: the big header
   * came back over the message just sent (spec 0075, AC-014).
   */
  compactHeader?: boolean;
  /**
   * Phones (spec 0092, REQ-004): a new value shows other content from its top, as a swipe does —
   * the overview's day changed by a tap, ‹ › or „Heute“. A scrolled page stands at its top before
   * it is painted, header and toolbar glide to their place.
   */
  topKey?: string;
  /**
   * A page that scrolls itself remembers its place under this key while the app runs, as
   * `InfiniteList` does: shown again, also by a swipe and beside one, it starts there (spec 0115,
   * REQ-005). Ignored with `scroll={false}`.
   */
  restoreKey?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

// The places of pages that scroll themselves, per `restoreKey`, while the app runs.
const pagePlaces = new Map<string, number>();

/** Where the scroll area of `view` stands; `fallback` where it has no element (native). */
function scrolledTo(view: unknown, fallback: number): number {
  const node = scrollableNode(view);
  return typeof HTMLElement !== 'undefined' && node instanceof HTMLElement
    ? node.scrollTop
    : fallback;
}

/** Scrolls at once (react-native-web's own `scrollTo` reads `{ top }` as "to 0, animated"). */
function scrollNodeTo(node: unknown, top: number): void {
  if (typeof HTMLElement === 'undefined' || !(node instanceof HTMLElement)) return;
  node.scrollTop = top;
}

/**
 * Page container: background, safe area, margins and content width (36 px next to the sidebar, at
 * most 1320 px, centred above). Header, tabs and toolbar stay at the top while the page scrolls;
 * they are opaque, without a line under them (spec 0076, REQ-006).
 */
// A page's root, for what changes the whole page at once (crossfade.ts, spec 0090).
const SCREEN_PART = { dataSet: { screen: 'true' } } as object;
/**
 * Spec 0194, REQ-013 (Y11-11): a page is the main landmark; the skip link („Zum Inhalt“) gives it
 * the focus by script, without a ring.
 */
const MAIN = { role: 'main', tabIndex: -1 } as object;
const NO_RING = { outlineStyle: 'none' } as unknown as ViewStyle;

export function Screen(props: ScreenProps) {
  // Drawn beside another tab during a swipe: only the content, in that page's frame.
  const preview = useContext(TabPreviewContext);
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { isPhone, height, width: windowWidth } = useBreakpoint();
  const fill = pageFill(theme, height);
  const gutter = isPhone ? theme.shape.gutter : WIDE_GUTTER;
  const inner: ViewStyle = {
    width: '100%',
    maxWidth: props.maxWidth ?? CONTENT_MAX_WIDTH + 2 * WIDE_GUTTER,
    alignSelf: 'center',
    paddingHorizontal: gutter,
  };
  const hasChrome = !!(props.header || props.tabs || props.toolbar);
  // Phones: header and toolbar lie over the content, which scrolls underneath; so the header can
  // shrink and the toolbar slide away without moving the content.
  const overlay = isPhone && hasChrome;

  const compact = overlay && props.compactHeader === true;
  const [scrolledNarrow, setCollapsed] = useState(false);
  const collapsed = scrolledNarrow || compact;
  const reduced = useReducedMotion();
  // For the header settling after a timer (spec 0118, REQ-004): the setting at that time.
  const reducedNow = useRef(reduced);
  useLayoutEffect(() => {
    reducedNow.current = reduced;
  });
  // A page that mounts anew after a tab swipe starts in the frame of the one it replaces.
  const [arrived] = useState(arrivingChrome);
  // `expanded`: header and tabs as they stand at rest; `narrow`: the bar that stays (status bar
  // included, from the bar's own height); `compact`: the header while it is the narrow bar only;
  // `now`: the latest of them.
  const [chrome, setChrome] = useState<{
    expanded?: number;
    bar?: number;
    big?: number;
    compact?: number;
    now: number;
  }>(() =>
    arrived
      ? {
          expanded: arrived.expanded,
          bar: arrived.narrow === undefined ? undefined : arrived.narrow - insets.top,
          now: arrived.expanded ?? 0,
        }
      : { now: 0 },
  );
  const [label, setLabel] = useState(false);
  const [gliding, setGliding] = useState(false);
  const [toolbarHeight, setToolbarHeight] = useState(arrived?.toolbar ?? 0);
  // Drawn beside the content: the height of its own toolbar, once measured (spec 0087).
  const [previewToolbar, setPreviewToolbar] = useState<number>();
  // Spec 0089: where the neighbour's list starts, drawn beside a swipe.
  const [previewStart, setPreviewStart] = useState(0);
  const [asideInset, setAsideInset] = useState(0);
  const [footerHeight, setFooterHeight] = useState(0);
  // Nachtrag 04.12. (spec 0075): the floating field rises and sinks with the keyboard.
  const glide = useKeyboardGlide();
  // Once it swiped, the page keeps its swipe area, switched off while there is no swipe: taking
  // the wrapper away (the edit mode turns the swipe off) mounted the whole page anew, and its
  // photo stood empty for a few frames (spec 0056, AC-038).
  const [swipeArea, setSwipeArea] = useState(props.tabSwipe !== undefined);
  if (props.tabSwipe && !swipeArea) setSwipeArea(true);
  // Spec 0089, REQ-004: where the swipe goes once the finger let go, for the shown tab `key`; and
  // the content's place, which the view tabs' line follows with the finger.
  const swipeKey = props.tabSwipe ? (props.tabSwipe.key ?? props.tabSwipe.index) : undefined;
  const [committed, setCommitted] = useState<{ key: unknown; step: number }>();
  // Once another tab shows, the target is done; kept, it marked the old target again when the page
  // came back to where the swipe began (N-02).
  if (committed && committed.key !== swipeKey) setCommitted(undefined);
  const ahead = committed && committed.key === swipeKey ? committed.step : 0;
  const swipeOffset = useSharedValue(0);
  const swipeWidth = useSharedValue(windowWidth);
  const swipeIndex = useSharedValue(props.tabSwipe?.index ?? 0);
  const [swipeMotion] = useState(() => ({
    offset: swipeOffset,
    width: swipeWidth,
    index: swipeIndex,
  }));

  // Spec 0089, REQ-006: a page that mounts anew after a swipe starts where its list starts, so its
  // header and toolbar stand there in the very first frame.
  const arrivedAt = arrived?.start ?? 0;
  const scrollY = useSharedValue(arrivedAt);
  const isCollapsed = useSharedValue(false);
  // Spec 0086: how far the big part has slid under the bar, how far the toolbar has moved up in
  // all, and from which shift the small title shows.
  const shift = useSharedValue(0);
  const arrivedToolbar = toolbarOffset(0, arrivedAt, arrivedAt, 0, arrived?.toolbar ?? 0);
  const bigMax = useSharedValue(0);
  const labelAt = useSharedValue<number | undefined>(undefined);
  const labelOn = useSharedValue(false);
  const toolbarShift = useSharedValue(arrivedToolbar);
  const toolbarMax = useSharedValue(arrived?.toolbar ?? 0);
  // Which way the page last went, for where a toolbar partly out settles (spec 0092, REQ-005).
  const scrolledUp = useSharedValue(false);

  // Spec 0056, REQ-009: the page's big title and the fixed part above the content, measured on
  // every scroll while a big title is there.
  const [titleUnder, setTitleUnder] = useState<boolean | undefined>();
  const hasLargeTitle = useSharedValue(false);
  const chromeNode = useRef<HostInstance>(null);
  const [largeTitle] = useState(() => {
    let node: unknown = null;
    const check = () =>
      setTitleUnder(largeTitleUnder(bottomEdge(node), bottomEdge(chromeNode.current)));
    return {
      check,
      register: (next: unknown) => {
        node = next;
        hasLargeTitle.set(next !== null);
        if (next === null) setTitleUnder(undefined);
        else check();
      },
    };
  });

  // Spec 0205, REQ-003 (Y12-03): on every width the page says that it shows its title big, so the
  // bar's small title is no second heading; the measuring only matters on phones.
  const [largeTitled, setLargeTitled] = useState(false);
  const registerTitle = useCallback(
    (next: unknown) => {
      setLargeTitled(next !== null);
      if (overlay) largeTitle.register(next);
    },
    [overlay, largeTitle],
  );

  // Also after each render: the bar is laid out after the title registered, and the page may
  // have changed under it.
  useLayoutEffect(() => {
    if (hasLargeTitle.get()) largeTitle.check();
  });

  // Before the scroll worklet, which captures it when it is made.
  const [snap] = useState(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    // A settle that waits for the finger on the page to lift (spec 0118, REQ-004).
    let waiting = false;
    const settle = () => {
      // Spec 0118, REQ-004 (R-11): never under a resting finger; its lift settles (`lifted`).
      if (fingersDown()) {
        waiting = true;
        return;
      }
      waiting = false;
      // Spec 0092, REQ-008 (N-06): near the top the page scrolls on instead of the toolbar coming
      // back over the content; spec 0118, REQ-001 (R-26): no big title stays half under the bar.
      const page = pageScrollOf(chromeNode.current);
      const target = headerSnap({
        shift: toolbarShift.get(),
        head: shift.get(),
        toolbar: toolbarMax.get(),
        y: scrollY.get(),
        up: scrolledUp.get(),
        end: page?.end ?? 0,
        max: bigMax.get(),
      });
      if (target === undefined) return;
      if ('scroll' in target) page?.scrollTo(target.scroll, reducedNow.current);
      else toolbarShift.set(withTiming(target.toolbar, SNAP));
    };
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(settle, SNAP_AFTER_MS);
    };
    return {
      later,
      lifted: () => {
        if (waiting) later();
      },
      cancel: () => clearTimeout(timer),
    };
  });
  useEffect(() => snap.cancel, [snap]);
  // Spec 0118, REQ-004: the last finger leaving the page settles what waited for it.
  useEffect(() => (overlay ? watchFingers(snap.lifted) : undefined), [overlay, snap]);
  /** Whether anything of the header can be left half under the bar. */
  const settles = () => {
    'worklet';
    return toolbarMax.get() > 0 || bigMax.get() > 0;
  };
  const onPageScroll = (y: number) => {
    'worklet';
    const delta = y - scrollY.get();
    // Nothing moved (the event after a page was put back to its top): a glide keeps running. The
    // bounce below the end moves nothing either, but the header settles only once it is over
    // (spec 0118, REQ-002).
    if (delta === 0) {
      if (overlay && settles()) scheduleOnRN(snap.later);
      return;
    }
    scrollY.set(y);
    scrolledUp.set(delta < 0);
    if (hasLargeTitle.get()) scheduleOnRN(largeTitle.check);
    if (overlay) {
      if (!isCollapsed.get() && y > COLLAPSE_AT) {
        isCollapsed.set(true);
        scheduleOnRN(setCollapsed, true);
      } else if (isCollapsed.get() && y < EXPAND_AT) {
        isCollapsed.set(false);
        scheduleOnRN(setCollapsed, false);
      }
      // Spec 0086: the big part slides with the content, the toolbar follows it up and returns as
      // soon as the page scrolls down again; the small title comes once the big one is under.
      const head = headShift(y, bigMax.get());
      shift.set(head);
      toolbarShift.set(toolbarOffset(toolbarShift.get(), delta, y, bigMax.get(), toolbarMax.get()));
      const show = compactTitleShown(head, labelAt.get());
      if (show !== labelOn.get()) {
        labelOn.set(show);
        scheduleOnRN(setLabel, show);
      }
      // Spec 0092, REQ-005: a timer that restarts with every event; the web app runs this on the
      // page's own thread, so it is no hop per frame.
      if (settles()) scheduleOnRN(snap.later);
    }
  };
  // Spec 0089, REQ-006 (Enrico: „Ich will den Scroll nicht verlieren!“): a list that starts at its
  // remembered place puts header and toolbar where scrolling there from the top leaves them, before
  // the first frame; again once the toolbar was measured, until the page really scrolls.
  const startedAt = useRef<number | undefined>(undefined);
  const placeAt = (y: number) => {
    startedAt.current = y;
    scrollY.set(y);
    if (!overlay) return;
    const head = headShift(y, bigMax.get());
    shift.set(head);
    toolbarShift.set(toolbarOffset(0, y, y, bigMax.get(), toolbarMax.get()));
    const show = compactTitleShown(head, labelAt.get());
    labelOn.set(show);
    setLabel(show);
    const narrowed = y > COLLAPSE_AT;
    isCollapsed.set(narrowed);
    setCollapsed(narrowed);
  };
  /** The toolbar's height is known now: a page still at its start place puts it there again. */
  const placeAgain = () => {
    const y = startedAt.current;
    if (y !== undefined && y > 0 && scrollY.get() === y) placeAt(y);
  };
  const scrollView = useRef<ScrollViewInstance>(null);
  const [scrollEnabled, setScrollEnabled] = useState(true);
  const [scrollControl] = useState<PageScrollControl>(() => ({
    setScrollEnabled,
    scrollBy: (dy) => {
      scrollView.current?.scrollTo({ y: Math.max(0, scrollY.get() + dy), animated: false });
    },
    measure: (done) => {
      const view = scrollView.current;
      if (!view) done(null);
      else view.measureInWindow((x, y, width, height) => done({ x, y, width, height }));
    },
  }));
  // A second tap on the active tab brings the page to the top (spec 0057, REQ-002).
  useTopScroller(
    {
      node: () => scrollableNode(scrollView.current),
      toTop: (animated) => scrollView.current?.scrollTo({ y: 0, animated }),
    },
    props.scroll !== false && !preview,
  );
  // Spec 0115, REQ-005: shown with a `restoreKey`, the page starts where it was left; beside a
  // swipe it stands there too and tells the swipe, so header and toolbar glide to that place.
  const restoreKey = props.scroll === false ? undefined : props.restoreKey;
  const previewScroll = useRef<ScrollViewInstance>(null);
  const restorePlace = useEffectEvent((key: string) => {
    const start = pagePlaces.get(key) ?? 0;
    if (start > 0) {
      if (preview) {
        scrollNodeTo(scrollableNode(previewScroll.current), start);
        preview.onStart?.(start);
      } else {
        scrollNodeTo(scrollableNode(scrollView.current), start);
        // Header and toolbar where the page now stands, before the first frame.
        placeAt(scrolledTo(scrollView.current, start));
      }
    }
  });
  const keepPlace = useEffectEvent((key: string) => {
    if (!preview) pagePlaces.set(key, scrollY.get());
  });
  // Once per key the page shows with; later places come with its scroll events.
  useLayoutEffect(() => {
    if (!restoreKey) return undefined;
    restorePlace(restoreKey);
    return () => keepPlace(restoreKey);
  }, [restoreKey]);
  // Spec 0034, REQ-015: a tab reached by a swipe starts at its top, where its neighbour was drawn
  // beside the content; before it is painted, so no frame shows the old scroll position. Header
  // and toolbar stand as at the top at once instead of a frame later with the scroll event.
  // Spec 0086, AC-012: big part and toolbar that were moved up glide back instead of jumping.
  // A page with a `restoreKey` stays at its remembered place (spec 0115, REQ-005).
  const arriveAtTop = () => {
    const view = scrollView.current;
    if (!view || restoreKey) return;
    view.scrollTo({ y: 0, animated: false });
    scrollY.set(0);
    glideHome();
  };
  // Spec 0089, REQ-003: from the moment the finger lets go, not only once the new tab shows, so the
  // header comes down beside the content gliding in instead of after it.
  const glideHome = () => glideTo(0);
  // Where header and toolbar glide to (spec 0089): the top, or the place the target's list starts.
  const glideTarget = useRef({ shift: 0, toolbar: 0 });
  const glideTo = (y: number) => {
    const head = headShift(y, bigMax.get());
    const tool = toolbarOffset(0, y, y, bigMax.get(), toolbarMax.get());
    glideTarget.current = { shift: head, toolbar: tool };
    const moved = shift.get() !== head || toolbarShift.get() !== tool;
    if (!moved || reduced) {
      shift.set(head);
      toolbarShift.set(tool);
    } else if (GLIDE) {
      // On the web a CSS transition draws it; the values follow once it is in the style.
      setGliding(true);
    } else {
      shift.set(withTiming(head, { duration: GLIDE_MS }));
      toolbarShift.set(withTiming(tool, { duration: GLIDE_MS }));
    }
    const show = compactTitleShown(head, labelAt.get());
    labelOn.set(show);
    setLabel(show);
    const narrowed = y > COLLAPSE_AT;
    isCollapsed.set(narrowed);
    setCollapsed(narrowed);
  };

  const onSwipeCommit = (step: number, start?: number) => {
    setCommitted({ key: swipeKey, step });
    if (step === 0) return;
    // A target that is a list at its remembered place (Haushalt): header and toolbar glide to
    // where it starts, so nothing moves once that list is there (spec 0089, REQ-006). A toolbar
    // that swipes leaves with its content; the neighbour drew its own.
    if (start !== undefined) {
      if (props.toolbarSwipes !== true) glideTo(start);
    } else if (scrollView.current) glideHome();
  };
  useLayoutEffect(() => {
    if (!gliding) return;
    shift.set(glideTarget.current.shift);
    toolbarShift.set(glideTarget.current.toolbar);
    const timer = setTimeout(() => setGliding(false), GLIDE_MS + 50);
    return () => clearTimeout(timer);
  }, [gliding, shift, toolbarShift]);
  // Spec 0092, REQ-004 (U-20): the new day was often shorter, the browser moved the scroll offset
  // and the toolbar took that for scrolling up and jumped in. At the top nothing needs to move.
  // Spec 0092, REQ-009 (N-14): the content stands at its top at once, header and toolbar start to
  // glide with the frame that paints the new day; started in the same task as its render, most of
  // their way was over before the first frame showed it.
  const toTopForKey = useEffectEvent(() => {
    const view = scrollView.current;
    if (!overlay || !view) return;
    if (scrollY.get() === 0 && shift.get() === 0 && toolbarShift.get() === 0) return;
    view.scrollTo({ y: 0, animated: false });
    scrollY.set(0);
    pending.current = requestAnimationFrame(glideHome);
  });
  const pending = useRef(0);
  useEffect(() => () => cancelAnimationFrame(pending.current), []);
  const shownKey = useRef(props.topKey);
  useLayoutEffect(() => {
    if (props.topKey === shownKey.current) return;
    shownKey.current = props.topKey;
    toTopForKey();
  }, [props.topKey]);
  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      // Spec 0118, REQ-002 (V-11): the bounce below the end is no scroll up.
      const end = event.contentSize.height - event.layoutMeasurement.height;
      onPageScroll(pageEnd(event.contentOffset.y, end > 0 ? end : undefined));
    },
  });
  // Spec 0092, REQ-002: a drag on tabs or toolbar scrolls the page beneath them; pulled past the
  // top there, content, big part and toolbar give way together (REQ-011).
  const pull = useSharedValue(0);
  const [headerPull] = useState<HeaderPull>(() => ({
    move: (px) => pull.set(px),
    release: () => pull.set(withSpring(0, PULL_BACK)),
  }));
  const tabsScroll = useHeaderScroll(overlay && !preview, headerPull);
  const toolbarScroll = useHeaderScroll(overlay && !preview, headerPull);
  const pullStyle = useAnimatedStyle(() => ({ transform: [{ translateY: pull.get() }] }));
  // Spec 0089: the toolbar is also measured before the first frame (`toolbarNode`).
  const toolbarNode = useRef<HostInstance>(null);
  const toolbarRef = useCallback(
    (node: HostInstance | null) => {
      toolbarNode.current = node;
      toolbarScroll?.(node);
    },
    [toolbarScroll],
  );
  // Spec 0186, REQ-005 (N10-05): while a finger swipes the content towards a neighbour, header and
  // toolbar move as far towards where that neighbour starts (its top, or its remembered place); they
  // stand there with it and do not fall in after the landing. Not where the swipe replaces the
  // page (`replaces`), nor towards an end with no neighbour.
  const blends = useSharedValue(false);
  const swipeCount = useSharedValue(props.tabSwipe?.count ?? 0);
  const neighbourStart = useSharedValue({ prev: 0, next: 0 });
  const swipesToolbar = useSharedValue(false);
  const blendable = overlay && props.tabSwipe !== undefined && props.tabSwipe.replaces !== true;
  const swipeCountNow = props.tabSwipe?.count ?? 0;
  const toolbarSwipesNow = props.toolbarSwipes === true;
  useLayoutEffect(() => {
    blends.set(blendable);
    swipeCount.set(swipeCountNow);
    swipesToolbar.set(toolbarSwipesNow);
  }, [blendable, swipeCountNow, toolbarSwipesNow, blends, swipeCount, swipesToolbar]);
  useLayoutEffect(() => {
    neighbourStart.set({ prev: 0, next: 0 });
  }, [swipeKey, neighbourStart]);
  const [onNeighbourStart] = useState(() => (step: number, y: number) => {
    if (step === 1) neighbourStart.set({ ...neighbourStart.get(), next: y });
    else if (step === -1) neighbourStart.set({ ...neighbourStart.get(), prev: y });
  });
  // Every shared value is read in the styles themselves: a style follows only the values its own
  // worklet reads, not those of a worklet it calls.
  const blendTo = (
    value: number,
    toolbar: boolean,
    swipe: {
      blends: boolean;
      offset: number;
      width: number;
      index: number;
      count: number;
      starts: { prev: number; next: number };
      toolbarSwipes: boolean;
      bigMax: number;
      toolbarMax: number;
    },
  ): number => {
    'worklet';
    const offset = swipe.offset;
    if (!swipe.blends || offset === 0) return value;
    const side = offset < 0 ? 1 : -1;
    const at = swipe.index + side;
    if (at < 0 || at >= swipe.count) return value;
    const y = side === 1 ? swipe.starts.next : swipe.starts.prev;
    // A target with its own place and a toolbar that swipes with the content: nothing glides at
    // the release either (`onSwipeCommit`).
    if (y > 0 && swipe.toolbarSwipes) return value;
    const target = toolbar
      ? toolbarOffset(0, y, y, swipe.bigMax, swipe.toolbarMax)
      : headShift(y, swipe.bigMax);
    return swipeBlend(value, target, offset, swipe.width);
  };
  const toolbarStyle = useAnimatedStyle(() => {
    const swipe = {
      blends: blends.get(),
      offset: swipeOffset.get(),
      width: swipeWidth.get(),
      index: swipeIndex.get(),
      count: swipeCount.get(),
      starts: neighbourStart.get(),
      toolbarSwipes: swipesToolbar.get(),
      bigMax: bigMax.get(),
      toolbarMax: toolbarMax.get(),
    };
    return { transform: [{ translateY: pull.get() - blendTo(toolbarShift.get(), true, swipe) }] };
  });
  const slideStyle = useAnimatedStyle(() => {
    const swipe = {
      blends: blends.get(),
      offset: swipeOffset.get(),
      width: swipeWidth.get(),
      index: swipeIndex.get(),
      count: swipeCount.get(),
      starts: neighbourStart.get(),
      toolbarSwipes: swipesToolbar.get(),
      bigMax: bigMax.get(),
      toolbarMax: toolbarMax.get(),
    };
    return { transform: [{ translateY: pull.get() - blendTo(shift.get(), false, swipe) }] };
  });

  const onChromeLayout = (event: LayoutChangeEvent) => {
    const now = event.nativeEvent.layout.height;
    // The narrow bar of `compactHeader` keeps the room of the full header below it, as before.
    setChrome((previous) =>
      compact ? { ...previous, now, compact: now } : { ...previous, now, expanded: now },
    );
  };
  // Spec 0118, REQ-005 (R-13): a list that started at its remembered place before the big part
  // and its title were measured is placed again with their sizes, so the small title shows.
  const placeAgainNow = useRef(placeAgain);
  useLayoutEffect(() => {
    placeAgainNow.current = placeAgain;
  });
  const [reports] = useState(() => ({
    onBar: (height: number) =>
      setChrome((previous) => (previous.bar === height ? previous : { ...previous, bar: height })),
    onBig: (height: number) => {
      bigMax.set(height);
      setChrome((previous) => (previous.big === height ? previous : { ...previous, big: height }));
      placeAgainNow.current();
    },
    onTitle: (top: number, height: number) => {
      labelAt.set(compactTitleAt(top, height));
      placeAgainNow.current();
    },
  }));
  // Spec 0089, REQ-007: in the browser `onLayout` reports only after the first frame was painted,
  // which showed the page empty under its header (or the toolbar hidden behind it) for a frame.
  // Header and toolbar are measured before that paint instead; `onLayout` keeps them current.
  useLayoutEffect(() => {
    if (!overlay || preview) return;
    const chromeHeight = domHeight(chromeNode.current);
    if (chromeHeight !== undefined) {
      setChrome((previous) =>
        previous.now === chromeHeight
          ? previous
          : compact
            ? { ...previous, now: chromeHeight, compact: chromeHeight }
            : { ...previous, now: chromeHeight, expanded: chromeHeight },
      );
    }
    const toolbarHeight = domHeight(toolbarNode.current);
    if (toolbarHeight !== undefined) {
      toolbarMax.set(toolbarHeight);
      setToolbarHeight(toolbarHeight);
      placeAgain();
    }
    // Once, when the page mounts; its later sizes come through `onLayout`.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- measured once on mount, later sizes come via onLayout
  }, []);
  const onToolbarLayout = (event: LayoutChangeEvent) => {
    const height = event.nativeEvent.layout.height;
    toolbarMax.set(height);
    setToolbarHeight(height);
    placeAgain();
  };

  // The scroll area starts below the bar that stays, so sticky group headings stick under it; the
  // big part, tabs and toolbar lie over the content. Never lower than the header itself (spec 0056,
  // AC-037). A header without a bar of its own (a page's own header) lies over the content whole.
  const narrow = chrome.bar === undefined ? 0 : insets.top + chrome.bar;
  const top = overlay ? Math.min(narrow, chrome.expanded ?? chrome.compact ?? narrow) : 0;
  // Spec 0030, REQ-007: under a tab swipe the scroll area pans only vertically (iOS).
  const touch = tabSwipeTouchAction(props.tabSwipe !== undefined, Platform.OS);
  // A page opened with the narrow bar (`compactHeader`, a chat) has no big header to keep room for.
  const headerHeight = chrome.expanded ?? (props.compactHeader ? chrome.compact : undefined);
  // A page without a toolbar has none to keep room for, also when it arrives after one with it.
  const toolbarRoom = props.toolbar ? toolbarHeight : 0;
  const inset = overlay ? (headerHeight ?? 0) + toolbarRoom - top : 0;
  // Spec 0087: the toolbar lies in the swiping content and moves with it.
  const toolbarSwipes = overlay && swipeArea && props.toolbarSwipes === true;
  const measured = !overlay || headerHeight !== undefined;
  // What stays over the scroll area once the big part slid away: the tabs (spec 0092, REQ-007).
  const stickyTop = overlay ? Math.max(0, (chrome.expanded ?? 0) - top - (chrome.big ?? 0)) : 0;
  const content = (
    <View
      style={[
        inner,
        {
          paddingTop: 8,
          paddingBottom: Math.max(
            (props.clearFab ?? true) ? 96 : 24,
            asideInset + 24,
            footerHeight + 12,
          ),
        },
        touch,
        props.style,
      ]}
    >
      <LargeTitleContext.Provider value={registerTitle}>
        <StickyTopContext.Provider value={stickyTop}>{props.children}</StickyTopContext.Provider>
      </LargeTitleContext.Provider>
    </View>
  );
  // Spec 0220, REQ-004 (Y15-02, WCAG 2.4.11): a row reached with Tab scrolls clear of the floating
  // footer instead of stopping under it.
  const clearFooter =
    props.footerFloats && Platform.OS === 'web'
      ? ({ scrollPaddingBottom: footerHeight + 12 } as unknown as ViewStyle)
      : null;
  const scrolling =
    props.scroll === false ? (
      <PageScrollContext.Provider
        value={{ inset, onScroll: onPageScroll, touch, onStart: placeAt }}
      >
        <Animated.View style={[{ flex: 1, marginTop: top, opacity: measured ? 1 : 0 }, pullStyle]}>
          {content}
        </Animated.View>
      </PageScrollContext.Provider>
    ) : (
      <Animated.ScrollView
        ref={scrollView}
        style={[{ flex: 1, marginTop: top, opacity: measured ? 1 : 0 }, pullStyle, clearFooter]}
        contentContainerStyle={{ paddingTop: inset }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        scrollEnabled={scrollEnabled}
        onScroll={scrollHandler}
        scrollEventThrottle={16}
      >
        <PageScrollControlContext.Provider value={scrollControl}>
          {content}
        </PageScrollControlContext.Provider>
      </Animated.ScrollView>
    );
  if (preview) {
    // Spec 0087: beside a page whose toolbar swipes, the neighbour shows its own toolbar in that
    // place, and its content starts below it.
    const bar = preview.toolbar;
    const ownBar = bar && props.toolbar ? (previewToolbar ?? bar.height) : 0;
    const previewInset = bar ? preview.inset - bar.height + ownBar : preview.inset;
    return (
      <AreaToneContext.Provider value={props.tone}>
        <RowExitGate>
          <View style={[{ flex: 1, overflow: 'hidden' }, fill]}>
            {props.scroll === false ? (
              <View style={{ flex: 1, marginTop: preview.top }}>
                <PageScrollContext.Provider
                  value={{
                    inset: previewInset,
                    onScroll: ignoreScroll,
                    onStart: (y) => {
                      setPreviewStart(y);
                      preview.onStart?.(y);
                    },
                  }}
                >
                  {content}
                </PageScrollContext.Provider>
              </View>
            ) : (
              // A scroller of its own, so a page that opens at a place (the calendar at today)
              // stands there; nobody touches it.
              <ScrollView
                ref={previewScroll}
                style={{ flex: 1, marginTop: preview.top }}
                contentContainerStyle={{ paddingTop: previewInset }}
                showsVerticalScrollIndicator={false}
              >
                {content}
              </ScrollView>
            )}
            {bar && props.toolbar ? (
              <View
                onLayout={(event) => {
                  const measuredHeight = event.nativeEvent.layout.height;
                  setPreviewToolbar(measuredHeight);
                  preview.onToolbar?.(measuredHeight);
                }}
                style={[
                  {
                    position: 'absolute',
                    top: bar.top,
                    left: 0,
                    right: 0,
                    paddingTop: 8,
                    paddingBottom: 8,
                  },
                  pageFill(theme, height, bar.top),
                  // Spec 0089, REQ-006: slid away as far as on the page once it arrives there.
                  previewStart > 0
                    ? {
                        transform: [
                          { translateY: -toolbarOffset(0, previewStart, previewStart, 0, ownBar) },
                        ],
                      }
                    : null,
                ]}
              >
                <View style={inner}>{props.toolbar}</View>
              </View>
            ) : null}
          </View>
        </RowExitGate>
      </AreaToneContext.Provider>
    );
  }
  // Spec 0089: header, tabs and toolbar learn the swipe's target and follow its content.
  // A swipe that pages periods leaves the view tabs alone (spec 0106, REQ-004).
  const tabsFollow = props.tabSwipe !== undefined && !props.tabSwipe.pages;
  const motion =
    props.tabSwipe && tabsFollow ? { ...swipeMotion, count: props.tabSwipe.count } : undefined;
  const followSwipe = (node: ReactNode) => (
    <TabSwipeMotionContext.Provider value={motion}>
      <TabArrivalContext.Provider value={tabsFollow ? ahead : 0}>{node}</TabArrivalContext.Provider>
    </TabSwipeMotionContext.Provider>
  );
  const toolbar =
    overlay && props.toolbar ? (
      <Animated.View
        ref={toolbarRef}
        testID="screen-toolbar"
        onLayout={onToolbarLayout}
        style={[
          {
            position: 'absolute',
            top: chrome.now,
            left: 0,
            right: 0,
            paddingTop: 8,
            paddingBottom: 8,
            // Spec 0220 (Y15-02): first in the document, over the content, under the head.
            zIndex: 1,
          },
          pageFill(theme, height, chrome.now),
          toolbarSwipes ? touch : undefined,
          toolbarStyle,
          gliding ? GLIDE : null,
        ]}
      >
        <View style={inner}>{followSwipe(props.toolbar)}</View>
      </Animated.View>
    ) : null;
  const body = swipeArea ? (
    <TabSwipeArea
      swipe={props.tabSwipe ?? NO_SWIPE}
      disabled={!props.tabSwipe}
      frame={{
        top,
        inset,
        // Where the toolbar stands at the top of the page, where the neighbour arrives.
        toolbar: toolbarSwipes
          ? { top: headerHeight ?? chrome.now, height: toolbarRoom }
          : undefined,
      }}
      over={toolbarSwipes ? toolbar : undefined}
      onArrive={arriveAtTop}
      onCommit={onSwipeCommit}
      onNeighbourStart={onNeighbourStart}
      motion={swipeMotion}
      chrome={
        chrome.expanded === undefined
          ? undefined
          : {
              expanded: chrome.expanded,
              narrow: chrome.bar === undefined ? undefined : top,
              toolbar: toolbarRoom,
            }
      }
    >
      {scrolling}
    </TabSwipeArea>
  ) : (
    scrolling
  );
  const phone: PhoneChrome | undefined = overlay
    ? {
        compact,
        label: compact || label,
        slide: slideStyle,
        glide: gliding,
        gutter,
        barFill: pageFill(theme, height, insets.top),
        bigFill: pageFill(theme, height, narrow),
        ...reports,
      }
    : undefined;
  const header = props.header ? (
    <ScreenChromeContext.Provider
      value={{
        collapsed: overlay && collapsed,
        titleUnder: overlay ? titleUnder : undefined,
        largeTitle: largeTitled,
        phone,
      }}
    >
      {/* Phones: where the big part slid away, the toolbar below takes the taps. */}
      <View style={inner} pointerEvents={overlay ? 'box-none' : 'auto'}>
        {followSwipe(props.header)}
      </View>
    </ScreenChromeContext.Provider>
  ) : null;
  // Phones: the tabs slide with the big part above them and then stay under the bar.
  const tabs = props.tabs ? (
    overlay ? (
      <Animated.View
        ref={tabsScroll}
        style={[
          inner,
          pageFill(theme, height, narrow + (chrome.big ?? 0)),
          slideStyle,
          gliding ? GLIDE : null,
        ]}
      >
        {followSwipe(props.tabs)}
      </Animated.View>
    ) : (
      <View style={inner}>{followSwipe(props.tabs)}</View>
    )
  ) : null;
  const aside = props.aside ? (
    <AsideInsetContext.Provider value={setAsideInset}>{props.aside}</AsideInsetContext.Provider>
  ) : null;

  const footer = props.footerFloats ? (
    <View
      ref={glide}
      pointerEvents="box-none"
      onLayout={(event) => setFooterHeight(event.nativeEvent.layout.height)}
      style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}
    >
      {props.footer}
    </View>
  ) : (
    props.footer
  );

  if (!overlay) {
    return (
      <AreaToneContext.Provider value={props.tone}>
        <RowExitGate>
          <View
            {...SCREEN_PART}
            {...MAIN}
            testID={props.testID}
            style={[{ flex: 1, paddingTop: insets.top }, fill, NO_RING]}
          >
            {hasChrome ? (
              <View style={{ zIndex: 1, paddingTop: 8 }}>
                {header}
                {tabs}
                {props.toolbar ? (
                  <View style={[inner, { paddingTop: 8, paddingBottom: 8 }]}>{props.toolbar}</View>
                ) : null}
              </View>
            ) : null}
            {props.aside ? (
              <View style={{ flex: 1, flexDirection: 'row', overflow: 'hidden' }}>
                <View style={{ flex: 1 }}>{body}</View>
                {aside}
              </View>
            ) : (
              body
            )}
            {footer}
          </View>
        </RowExitGate>
      </AreaToneContext.Provider>
    );
  }

  return (
    <AreaToneContext.Provider value={props.tone}>
      <RowExitGate>
        <View {...SCREEN_PART} {...MAIN} testID={props.testID} style={[{ flex: 1 }, fill, NO_RING]}>
          <View style={{ flex: 1, overflow: 'hidden' }}>
            {/* Spec 0086: transparent itself, so the content shows where the big part slid away;
              the bar, the big part and the tabs paint the page ground. Spec 0194, REQ-013
              (Y11-12): first in the document, so the head comes before the content when read or
              tabbed through; it lies above it anyway. */}
            <View
              ref={chromeNode}
              testID="screen-chrome"
              onLayout={onChromeLayout}
              pointerEvents="box-none"
              style={[
                {
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  right: 0,
                  paddingTop: insets.top,
                  // Over the toolbar sliding under it (spec 0220, Y15-02).
                  zIndex: 2,
                },
                chrome.bar === undefined ? fill : null,
              ]}
            >
              {/* The status bar stays opaque above everything that slides under the bar. */}
              <View
                pointerEvents="none"
                style={[
                  {
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    height: insets.top,
                    zIndex: 3,
                  },
                  fill,
                ]}
              />
              {header}
              {tabs}
            </View>
            {/* Spec 0220 (Y15-02): search and filters before the content, so Tab reaches them
              first instead of after every card, hidden under the head by then. */}
            {toolbarSwipes ? null : toolbar}
            {body}
            {/* Spec 0187, REQ-003 (B10-02): a panel pulled to full height covers the page head
              instead of sliding its own head, handle and ✕ under it. */}
            {aside ? (
              <View
                pointerEvents="box-none"
                style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 3 }}
              >
                {aside}
              </View>
            ) : null}
          </View>
          {footer}
        </View>
      </RowExitGate>
    </AreaToneContext.Provider>
  );
}

export interface ScreenHeaderProps {
  title: string;
  /** Small line above the title, e.g. the date. */
  kicker?: string;
  /** A control above the title, e.g. the household on the phone's overview (spec 0019). */
  above?: ReactNode;
  /** Small line below the title. */
  subtitle?: string;
  /** Phones: the narrow bar keeps the subtitle too, in one line (the title of a chat). */
  subtitleStays?: boolean;
  /** Content on the right: avatar, buttons, chips. They stay in the narrow bar. */
  right?: ReactNode;
  /**
   * With `titleOnScroll`: buttons left of `right` that give their room to the title on phones while
   * it stands in the bar ("Bru…" beside four buttons), e.g. the heart and ✨ of a recipe.
   */
  rightAtTop?: ReactNode;
  /** Shows a back arrow on the left. */
  onBack?: () => void;
  /**
   * In place of "Zurück" in a bar with `titleOnScroll`, e.g. the editor's "Abbrechen": one way out
   * (spec 0114, REQ-013).
   */
  leading?: ReactNode;
  /** Names where "Zurück" leads, e.g. "Kalender": shown as "‹ Kalender" above the title. */
  backLabel?: string;
  /**
   * For a page that shows its title big in its own content (spec 0008, AC-019, AC-020): one bar
   * with "‹ Back", the title small and the buttons. On phones the title appears once the page is
   * scrolled; with a big title on the page (`useLargeTitle`) it fades in, one line in the row,
   * once that one has scrolled under the bar (spec 0056, REQ-009). Wider screens show it from the
   * start.
   */
  titleOnScroll?: boolean;
  /**
   * Phones: the title keeps one line and shrinks beside many buttons (spec 0057, REQ-005); the
   * subtitle keeps one line too.
   */
  titleOneLine?: boolean;
  testID?: string;
}

/**
 * Title row of a page. In a Screen's `header` on phones it shrinks to a narrow bar (small title,
 * same buttons) once the page is scrolled.
 */
export function ScreenHeader(props: ScreenHeaderProps) {
  const { phone } = useContext(ScreenChromeContext);
  if (phone && !props.titleOnScroll) return <PhoneHeader {...props} chrome={phone} />;
  return <WideHeader {...props} />;
}

/**
 * The header on a phone in a Screen (spec 0086): a bar of fixed height with back (or the control
 * `above`, the household) on the left and the buttons on the right; the big title, `kicker` and
 * subtitle below it slide under the bar with the scroll. Once the big title is under the bar, its
 * small form blurs in on the left of the bar (the control above gives way), and out again near the
 * top. A tab's start page with nothing beside its title keeps the title in the bar: nothing to
 * hide, nothing moves. `compactHeader`: only the bar, the small title from the start.
 */
function PhoneHeader(props: ScreenHeaderProps & { chrome: PhoneChrome }) {
  const { chrome } = props;
  const theme = useTheme();
  const reduced = useReducedMotion();
  const base = props.testID ?? 'screen-title';
  const inline =
    !chrome.compact && !props.onBack && !props.above && !props.kicker && !props.subtitle;
  const { ref: titleRef, onRoom } = useShrinkingTitle(
    props.titleOneLine ? theme.type.title.fontSize : undefined,
  );
  const { onBig } = chrome;
  // Without the big part (the chat's narrow bar) nothing slides.
  const hasBig = !inline && !chrome.compact;
  useLayoutEffect(() => {
    if (!hasBig) onBig(0);
  }, [hasBig, onBig]);

  const bigTitle = (value: string, current: boolean) => (
    <Text
      ref={current ? titleRef : undefined}
      variant="title"
      heading={current}
      numberOfLines={props.titleOneLine ? 1 : undefined}
      testID={current ? base : undefined}
    >
      {value}
    </Text>
  );
  const edge = { marginHorizontal: -chrome.gutter, paddingHorizontal: chrome.gutter };
  const back = props.onBack ? (
    props.backLabel ? (
      // BackLink aligns itself to the start; the wrapper centres it in the row.
      <View>
        <BackLink label={props.backLabel} onPress={props.onBack} />
      </View>
    ) : (
      <View style={{ marginLeft: -8 }}>
        <IconButton icon="arrow-left" label="Zurück" onPress={props.onBack} testID="back" />
      </View>
    )
  ) : null;
  const label = (
    <View
      aria-hidden
      pointerEvents="none"
      style={[COMPACT_LABEL, blurShown(chrome.label, reduced)]}
    >
      <View testID={`${base}-compact`}>
        <BlurSwap value={props.title}>
          {(value) => (
            <Text variant="cardTitle" numberOfLines={1}>
              {value}
            </Text>
          )}
        </BlurSwap>
        {props.subtitleStays && props.subtitle ? (
          <Text variant="caption" color="muted" numberOfLines={1}>
            {props.subtitle}
          </Text>
        ) : null}
      </View>
    </View>
  );

  return (
    <>
      <View
        testID={`${base}-bar`}
        onLayout={(event) => chrome.onBar(event.nativeEvent.layout.height)}
        style={[BAR, edge, chrome.barFill]}
      >
        {back}
        <View
          style={{ flex: 1, minWidth: 0, alignSelf: 'stretch', justifyContent: 'center' }}
          onLayout={inline && props.titleOneLine ? onRoom : undefined}
        >
          {inline ? (
            <BlurSwap value={props.title}>{bigTitle}</BlurSwap>
          ) : (
            <>
              {props.above ? (
                <View
                  aria-hidden={chrome.label}
                  pointerEvents={chrome.label ? 'none' : 'box-none'}
                  // Never wider than the bar beside its buttons (spec 0208, REQ-011).
                  style={[
                    { alignSelf: 'flex-start', maxWidth: '100%' },
                    blurShown(!chrome.label, reduced),
                  ]}
                >
                  {props.above}
                </View>
              ) : null}
              {label}
            </>
          )}
        </View>
        {props.right ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>{props.right}</View>
        ) : null}
      </View>
      {hasBig ? (
        <Animated.View
          testID={`${base}-big`}
          // Spec 0092, REQ-002: only text; the page beneath it takes the finger and scrolls.
          pointerEvents="none"
          onLayout={(event) => onBig(event.nativeEvent.layout.height)}
          style={[
            { paddingBottom: 16, zIndex: 1 },
            edge,
            chrome.bigFill,
            chrome.slide,
            chrome.glide ? GLIDE : null,
          ]}
        >
          {props.kicker ? (
            <Text variant="small" color="muted" style={{ marginBottom: 2 }}>
              {props.kicker}
            </Text>
          ) : null}
          <View
            onLayout={(event) => {
              const { y, height } = event.nativeEvent.layout;
              chrome.onTitle(y, height);
              if (props.titleOneLine) onRoom(event);
            }}
          >
            <BlurSwap value={props.title}>{bigTitle}</BlurSwap>
          </View>
          {props.subtitle ? (
            <Text
              variant="small"
              color="muted"
              numberOfLines={props.titleOneLine ? 1 : undefined}
              style={{ marginTop: 4 }}
              testID={props.testID ? `${props.testID}-subtitle` : undefined}
            >
              {props.subtitle}
            </Text>
          ) : null}
        </Animated.View>
      ) : null}
    </>
  );
}

/** The bar of the phone header: always this high, whatever scrolls below it. */
const BAR: ViewStyle = {
  flexDirection: 'row',
  alignItems: 'center',
  gap: 12,
  minHeight: 60,
  paddingTop: 8,
  paddingBottom: 8,
  zIndex: 2,
};
const COMPACT_LABEL: ViewStyle = {
  position: 'absolute',
  top: 0,
  bottom: 0,
  left: 0,
  right: 0,
  justifyContent: 'center',
};

/** The header beside the sidebar, and wherever no phone Screen holds it. */
function WideHeader(props: ScreenHeaderProps) {
  const { isPhone } = useBreakpoint();
  const { collapsed, titleUnder, largeTitle } = useContext(ScreenChromeContext);
  const theme = useTheme();
  const oneLine = props.titleOneLine === true && isPhone && !collapsed;
  const { ref: titleRef, onRoom } = useShrinkingTitle(
    oneLine ? theme.type.title.fontSize : undefined,
  );
  if (props.titleOnScroll) {
    return (
      <TitleBar
        {...props}
        heading={!largeTitle}
        fade={isPhone && titleUnder !== undefined}
        showTitle={!isPhone || (titleUnder ?? collapsed)}
      />
    );
  }
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: collapsed ? 'center' : 'flex-start',
        justifyContent: 'space-between',
        gap: 12,
        paddingTop: 8,
        paddingBottom: collapsed ? 8 : 16,
      }}
    >
      {props.onBack && (!props.backLabel || collapsed) ? (
        <View style={{ marginLeft: -8, marginTop: collapsed ? 0 : isPhone ? -2 : 2 }}>
          <IconButton icon="arrow-left" label="Zurück" onPress={props.onBack} testID="back" />
        </View>
      ) : null}
      <View style={{ flex: 1, minWidth: 0 }} onLayout={oneLine ? onRoom : undefined}>
        {props.onBack && props.backLabel && !collapsed ? (
          <BackLink label={props.backLabel} onPress={props.onBack} />
        ) : null}
        {props.above && !collapsed ? props.above : null}
        {props.kicker && !collapsed ? (
          <Text variant="small" color="muted" style={{ marginBottom: 2 }}>
            {props.kicker}
          </Text>
        ) : null}
        <Text
          // Its own node per form: the size set on it must not stay in the narrow bar.
          key={oneLine ? 'one-line' : 'title'}
          ref={titleRef}
          variant={collapsed ? 'cardTitle' : isPhone ? 'title' : 'display'}
          heading
          numberOfLines={collapsed || oneLine ? 1 : undefined}
          testID={props.testID ?? 'screen-title'}
        >
          {props.title}
        </Text>
        {props.subtitle && (!collapsed || props.subtitleStays) ? (
          <Text
            variant={collapsed ? 'caption' : 'small'}
            color="muted"
            // With titleOneLine the subtitle keeps one line too: beside many buttons a long
            // greeting wrapped and moved everything below (spec 0020, AC-009).
            numberOfLines={collapsed || oneLine ? 1 : undefined}
            style={{ marginTop: collapsed ? 0 : 4 }}
            testID={props.testID ? `${props.testID}-subtitle` : undefined}
          >
            {props.subtitle}
          </Text>
        ) : null}
      </View>
      {props.right ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>{props.right}</View>
      ) : null}
    </View>
  );
}

const TITLE_BAR_GAP = 12;

/**
 * The header of `titleOnScroll`: back, the title once `showTitle`, the buttons. With `fade` (a
 * phone page with its own big title) the title always stands in the row, one line cut with "…",
 * and only fades in and out: the bar keeps its height, so nothing below it moves and no frame
 * shows the title big (spec 0056, REQ-009). Otherwise, when the buttons leave the title little
 * room (the edit mode's "Abbrechen" and "Speichern" on a phone), it shrinks to fit, down to two
 * thirds, and is cut with "…" below that. It no longer takes a line of its own (review 0003): the
 * bar grew and the page moved as the editor opened (spec 0088, REQ-006, U-34).
 */
function TitleBar(
  props: ScreenHeaderProps & { showTitle: boolean; fade: boolean; heading: boolean },
) {
  const reduced = useReducedMotion();
  const theme = useTheme();
  const shrinks = !props.fade && props.showTitle;
  const { ref: titleRef, onRoom } = useShrinkingTitle(
    shrinks ? theme.type.cardTitle.fontSize : undefined,
  );
  const text = (
    <Text
      ref={titleRef}
      variant="cardTitle"
      heading={props.heading}
      numberOfLines={1}
      testID={props.testID ?? 'screen-title'}
    >
      {props.title}
    </Text>
  );
  const fading = props.fade ? (
    <View
      key="title"
      aria-hidden={!props.showTitle}
      pointerEvents={props.showTitle ? 'auto' : 'none'}
      // Spec 0086: blurs in and out like the small title of every other phone header.
      style={[{ flex: 1, minWidth: 0 }, blurShown(props.showTitle, reduced)]}
    >
      {text}
    </View>
  ) : null;
  const title =
    // An empty title is none: a page may leave its bar without one (spec 0088, N-15).
    !props.fade && props.showTitle && props.title ? (
      // Keyed by the text: a new title is measured anew, even where its box keeps its size.
      <View key={`title-${props.title}`} style={{ flex: 1, minWidth: 0 }} onLayout={onRoom}>
        {text}
      </View>
    ) : null;
  return (
    <View style={{ paddingTop: 8, paddingBottom: 8, gap: 4 }}>
      <View
        style={{ flexDirection: 'row', alignItems: 'center', gap: TITLE_BAR_GAP, minHeight: 44 }}
      >
        <View>
          {props.leading ??
            (props.onBack ? (
              props.backLabel ? (
                // BackLink aligns itself to the start; the wrapper centres it in the row.
                <View>
                  <BackLink label={props.backLabel} onPress={props.onBack} />
                </View>
              ) : (
                <View style={{ marginLeft: -8 }}>
                  <IconButton
                    icon="arrow-left"
                    label="Zurück"
                    onPress={props.onBack}
                    testID="back"
                  />
                </View>
              )
            ) : null)}
        </View>
        {fading ?? title ?? <View key="spacer" style={{ flex: 1 }} />}
        <View>
          {props.right || props.rightAtTop ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {props.rightAtTop && props.fade ? (
                // Spec 0092, REQ-006: they blur out in the same move as the title comes in.
                <View
                  aria-hidden={props.showTitle}
                  pointerEvents={props.showTitle ? 'none' : 'box-none'}
                  style={[AT_TOP_ROW, AT_TOP_OVER_TITLE, blurShown(!props.showTitle, reduced)]}
                >
                  {props.rightAtTop}
                </View>
              ) : props.rightAtTop ? (
                <View style={AT_TOP_ROW}>{props.rightAtTop}</View>
              ) : null}
              {props.right}
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const AT_TOP_ROW: ViewStyle = { flexDirection: 'row', alignItems: 'center', gap: 8 };
/** Over the invisible title's end: the title keeps its width, so it never fades as "Bru…". */
const AT_TOP_OVER_TITLE: ViewStyle = { position: 'absolute', right: '100%', marginRight: 8 };

/** "‹ Kalender": back with the name of the page it leads to (spec 0010, AC-025, AC-039). */
function BackLink(props: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      testID="back"
      accessibilityRole="button"
      accessibilityLabel={`Zurück: ${props.label}`}
      onPress={props.onPress}
      hitSlop={8}
      style={(state) => {
        const { pressed, focused } = state as { pressed: boolean; focused?: boolean };
        return [
          {
            flexDirection: 'row',
            alignItems: 'center',
            alignSelf: 'flex-start',
            gap: 2,
            minHeight: 32,
            marginLeft: -6,
            paddingRight: 6,
            borderRadius: theme.shape.radius.control,
            opacity: pressed ? 0.6 : 1,
          },
          keyboardFocusRing(theme, focused),
        ];
      }}
    >
      <Icon name="chevron-left" size={20} color="accent" />
      <Text variant="smallStrong" color="accent" testID="back-label">
        {props.label}
      </Text>
    </Pressable>
  );
}

export interface NavItem {
  key: string;
  label: string;
  icon: IconName;
  tone?: Tone;
  /**
   * Spec 0067, decision 35: the agent's tab in "KI zuerst" — icon and label in its own tone
   * (`tone`), chosen a bolder label and a slightly bigger icon, never the pill of the others.
   */
  featured?: boolean;
  /**
   * Spec 0111, decision 4: an action in the middle of the bar („Training eintragen“) — a round
   * button in the FAB colours, named but without a visible label, never a selected tab. Sidebars
   * leave it out.
   */
  action?: boolean;
}

/**
 * On the web: gives its room to the open keyboard together with the page height (spec 0168,
 * AC-002; the rule lives in `keyboard.web.ts`).
 */
export const KEYBOARD_HIDES = (
  Platform.OS === 'web' ? { dataSet: { keyboardHides: '' } } : {}
) as object;

/**
 * The room of the tab bar under a page: gives way to the keyboard like `KEYBOARD_HIDES`, and to
 * Android's keyboard with the tab bar (spec 0197, REQ-012, `layout-keyboard.ts`).
 */
export const TAB_BAR_ROOM = (
  Platform.OS === 'web' ? { dataSet: { keyboardHides: '', barRoom: '' } } : {}
) as object;

/**
 * The tab bar hides with the keyboard; a page leaving as a copy ends above it (spec 0186, REQ-003,
 * `holdPageCopy`), so the bar stays one and still.
 */
const TAB_BAR_MARK = (
  Platform.OS === 'web' ? { dataSet: { keyboardHides: '', tabBar: 'true' } } : {}
) as object;

/** The round action button in the tab bar (spec 0111). */
const TAB_ACTION_SIZE = 50;

export interface TabBarProps {
  items: NavItem[];
  activeKey: string;
  onSelect: (key: string) => void;
  /** Name of the navigation, e.g. "Hauptnavigation" (spec 0194, REQ-013). */
  label?: string;
}

/** Bottom navigation for phones. */
export function TabBar(props: TabBarProps) {
  const theme = useTheme();
  const bottom = useBottomInset();
  // While typing the tab bar gives its room to the page (spec 0032, AC-001), on Android too
  // (spec 0197, REQ-012).
  const keyboard = useKeyboard();
  useLayoutKeyboard();
  const c = theme.colors;
  // Spec 0091, AC-004: a keyboard only expected leaves it, until the keyboard comes (U-09).
  // Spec 0168, AC-002: on the web it stays mounted and goes and comes back with the page height
  // (`data-keyboard-hides`), not 200 ms later with the render.
  if (Platform.OS !== 'web' && keyboard.open && !keyboard.expected) return null;
  return (
    // Spec 0194, REQ-013 (Y11-11): the bar leads to pages: a navigation of links, not tabs.
    <View
      role="navigation"
      aria-label={props.label}
      {...TAB_BAR_MARK}
      style={{
        flexDirection: 'row',
        height: TAB_BAR_HEIGHT + bottom,
        paddingBottom: bottom,
        paddingTop: 7,
        paddingHorizontal: 6,
        backgroundColor: c.barBg,
        borderTopWidth: 1,
        borderTopColor: c.border,
      }}
    >
      {props.items.map((item) => {
        if (item.action) {
          const Plus = icons[item.icon];
          return (
            <View key={item.key} style={{ flex: 1, alignItems: 'center' }}>
              <Pressable
                testID={`tab-${item.key}`}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                onPress={() => props.onSelect(item.key)}
                style={(state) => [
                  {
                    width: TAB_ACTION_SIZE,
                    height: TAB_ACTION_SIZE,
                    marginTop: -4,
                    borderRadius: TAB_ACTION_SIZE / 2,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: c.fabBg,
                    opacity: state.pressed ? 0.75 : 1,
                  },
                  keyboardFocusRing(theme, (state as { focused?: boolean }).focused),
                ]}
              >
                <Plus
                  aria-hidden
                  size={26}
                  color={c.fabText}
                  strokeWidth={theme.shape.stroke + 0.5}
                />
              </Pressable>
            </View>
          );
        }
        const active = item.key === props.activeKey;
        const featured = item.featured === true;
        // "Frisch" marks the active tab with an ink pill, never with an area colour (D4).
        const pill = active && !featured && theme.shape.tabActive === 'pill';
        const Glyph = icons[item.icon];
        const own = featured ? c.tones[item.tone ?? 'ki'].fg : undefined;
        const tint = own ?? (pill ? c.onAccent : active ? c.accent : c.textMuted);
        return (
          <Pressable
            key={item.key}
            testID={`tab-${item.key}`}
            accessibilityRole="link"
            accessibilityLabel={item.label}
            aria-current={active ? 'page' : undefined}
            onPress={() => props.onSelect(item.key)}
            {...linkEnter(() => props.onSelect(item.key))}
            style={(state) => [
              {
                flex: 1,
                alignItems: 'center',
                gap: 3,
                opacity: state.pressed ? 0.6 : 1,
                borderRadius: 12,
              },
              keyboardFocusRing(theme, (state as { focused?: boolean }).focused),
            ]}
          >
            <View
              style={{
                height: 30,
                paddingHorizontal: 14,
                borderRadius: 15,
                alignItems: 'center',
                justifyContent: 'center',
                // Spec 0070, AC-045: themes without the ink pill mark the active tab with a soft
                // accent ground, as the sidebar does; a tint alone was too faint in "Wolke".
                backgroundColor: pill
                  ? c.accent
                  : active && !featured
                    ? c.accentSoft
                    : 'transparent',
              }}
            >
              <Glyph
                aria-hidden
                size={featured && active ? 27 : 24}
                color={tint}
                strokeWidth={featured && active ? theme.shape.stroke + 0.5 : theme.shape.stroke}
              />
            </View>
            <Text
              variant="tab"
              style={
                own
                  ? { color: own, fontWeight: active ? '800' : '600' }
                  : active
                    ? { color: pill ? c.text : c.accent, fontWeight: '700' }
                    : { color: c.textMuted }
              }
            >
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export interface SidebarEntry {
  key: string;
  label: string;
  icon: IconName;
  active?: boolean;
  onPress: () => void;
  /** Its page: on the web the entry is a real link, ⌘-click opens a new tab (spec 0197, REQ-010). */
  href?: string;
  testID?: string;
}

/** A titled group below the areas, e.g. "Verwalten"; its blocks are split by fine lines. */
export interface SidebarGroup {
  key: string;
  title: string;
  blocks: SidebarEntry[][];
  /** Extra content after the entries, e.g. a switch. */
  extra?: ReactNode;
}

export interface SidebarProps extends TabBarProps {
  /** Household name at the top, with ▾. */
  brand: string;
  /** Accessible name of the brand button, e.g. "WG, Haushalt wechseln". */
  brandLabel: string;
  /** Without it the brand is a heading, not a button, and has no ▾ (Sport, spec 0110). */
  onBrandPress?: () => void;
  /** A second, muted line under the brand, e.g. "Sport". */
  brandCaption?: string;
  /** The brand's icon; a house by default. */
  brandIcon?: IconName;
  /** Beside the brand, pressable on its own, e.g. the switch to the other app (spec 0152). */
  brandAccessory?: ReactNode;
  /** Fixed content right below the areas, e.g. the assistant button. */
  belowItems?: ReactNode;
  /** Groups below the areas; only this part scrolls on a low window (spec 0005, AC-053). */
  groups?: SidebarGroup[];
  /** testID of the scrolling part. */
  groupsTestID?: string;
  /** The page of an area, so its entry is a real link (spec 0197, REQ-010). */
  itemHref?: (key: string) => string | undefined;
  /** Bottom area, e.g. the profile entry. */
  footer?: ReactNode;
}

/**
 * Side navigation for tablet and desktop (spec 0005, REQ-010): household name with ▾, the five
 * areas, titled groups ("Verwalten") and a footer. The active entry is marked neutrally in
 * `accentSoft`, also in "Frisch", where area colours belong to the screen, not the navigation.
 */
export function Sidebar(props: SidebarProps) {
  const hover = useHover();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const c = theme.colors;
  // Spec 0197, REQ-007 (D11-06): the groups fade where more follows, so a low window shows that
  // they scroll (macOS draws no scroll bar).
  const [groupsScroll, setGroupsScroll] = useState({ offset: 0, content: 0, view: 0 });
  const groupsMask =
    Platform.OS === 'web' ? scrollFadeMask(scrollFade(groupsScroll), 'to bottom') : undefined;
  return (
    // Spec 0194, REQ-013 (Y11-11): the whole bar is the navigation.
    <View
      role="navigation"
      aria-label={props.label}
      style={{
        width: SIDEBAR_WIDTH,
        paddingTop: insets.top + 24,
        paddingBottom: 18,
        backgroundColor: theme.shape.section === 'grouped' ? c.surfaceSunken : c.barBg,
        borderRightWidth: 1,
        borderRightColor: c.border,
      }}
    >
      <View style={{ paddingHorizontal: 14, gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 12 }}>
          <Pressable
            accessibilityRole={props.onBrandPress ? 'button' : 'header'}
            accessibilityLabel={props.brandLabel}
            onPress={props.onBrandPress}
            disabled={!props.onBrandPress}
            testID="sidebar-brand"
            style={(state) => {
              const { hovered, focused } = state as { hovered?: boolean; focused?: boolean };
              return [
                {
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  flex: 1,
                  minWidth: 0,
                  minHeight: 44,
                  paddingHorizontal: 10,
                  borderRadius: theme.shape.radius.control,
                  backgroundColor:
                    props.onBrandPress && hover(hovered) ? c.surfaceSunken : 'transparent',
                },
                keyboardFocusRing(theme, focused),
              ];
            }}
          >
            <Icon name={props.brandIcon ?? 'house'} size={22} color="accent" />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text variant="cardTitle" numberOfLines={1}>
                {props.brand}
              </Text>
              {props.brandCaption ? (
                <Text variant="caption" color="muted" numberOfLines={1}>
                  {props.brandCaption}
                </Text>
              ) : null}
            </View>
            {props.onBrandPress ? <Icon name="chevron-down" size={18} color="muted" /> : null}
          </Pressable>
          {props.brandAccessory}
        </View>
        <View style={{ gap: 4 }}>
          {props.items
            .filter((item) => !item.action)
            .map((item) => (
              <SidebarRow
                key={item.key}
                area
                entry={{
                  key: item.key,
                  label: item.label,
                  icon: item.icon,
                  active: item.key === props.activeKey,
                  onPress: () => props.onSelect(item.key),
                  href: props.itemHref?.(item.key),
                  testID: `nav-${item.key}`,
                }}
              />
            ))}
        </View>
        {props.belowItems}
      </View>

      <ScrollView
        style={[
          { flex: 1, marginTop: 20 },
          groupsMask
            ? ({ maskImage: groupsMask, WebkitMaskImage: groupsMask } as unknown as ViewStyle)
            : null,
        ]}
        contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 12, gap: 20 }}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onLayout={(event) => {
          const view = event.nativeEvent.layout.height;
          setGroupsScroll((now) => (now.view === view ? now : { ...now, view }));
        }}
        onContentSizeChange={(_, content) =>
          setGroupsScroll((now) => (now.content === content ? now : { ...now, content }))
        }
        onScroll={(event) => {
          const offset = event.nativeEvent.contentOffset.y;
          setGroupsScroll((now) => (now.offset === offset ? now : { ...now, offset }));
        }}
        testID={props.groupsTestID}
      >
        {props.groups?.map((group) => (
          <View key={group.key}>
            <Text
              variant="caption"
              color="muted"
              style={{ paddingHorizontal: 12, marginBottom: 6, textTransform: 'uppercase' }}
            >
              {group.title}
            </Text>
            {group.blocks.map((block, index) => (
              <View key={index} style={{ gap: 2 }}>
                {index > 0 ? (
                  <View style={{ marginVertical: 8, marginHorizontal: 12 }}>
                    <Divider />
                  </View>
                ) : null}
                {block.map((entry) => (
                  <SidebarRow key={entry.key} entry={entry} />
                ))}
              </View>
            ))}
            {group.extra}
          </View>
        ))}
      </ScrollView>

      {props.footer ? (
        <View style={{ paddingHorizontal: 14, paddingTop: 8 }}>{props.footer}</View>
      ) : null}
    </View>
  );
}

/** One row of the sidebar, a link: an area or a page in a group. */
function SidebarRow(props: { entry: SidebarEntry; area?: boolean }) {
  const hover = useHover();
  const theme = useTheme();
  const c = theme.colors;
  const { entry } = props;
  const active = !!entry.active;
  const Glyph = icons[entry.icon];
  // Themes whose accent is ink ("Frisch") keep the label in ink; others use the accent.
  const activeFg = c.accent === c.text ? c.text : c.accent;
  return (
    <Pressable
      testID={entry.testID}
      // A real link on the web (spec 0197, REQ-010); without an address Enter follows it too
      // (spec 0194, REQ-013).
      {...(entry.href
        ? linkPress(entry.href, entry.onPress)
        : { onPress: entry.onPress, ...linkEnter(entry.onPress) })}
      accessibilityRole="link"
      accessibilityLabel={entry.label}
      aria-current={active ? 'page' : undefined}
      style={(state) => {
        const { hovered, focused } = state as { hovered?: boolean; focused?: boolean };
        return [
          {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            minHeight: props.area ? 46 : 44,
            paddingHorizontal: 12,
            borderRadius: theme.shape.radius.control,
            backgroundColor: active
              ? c.accentSoft
              : hover(hovered)
                ? c.surfaceSunken
                : 'transparent',
          },
          keyboardFocusRing(theme, focused),
        ];
      }}
    >
      <Glyph
        aria-hidden
        size={props.area ? 21 : 19}
        color={active ? activeFg : c.textMuted}
        strokeWidth={theme.shape.stroke}
      />
      <Text
        variant={active ? 'bodyStrong' : 'rowTitle'}
        numberOfLines={1}
        style={{ flex: 1, color: active ? activeFg : c.textMuted }}
      >
        {entry.label}
      </Text>
    </Pressable>
  );
}

export interface FabProps {
  icon: IconName;
  label: string;
  onPress: () => void;
  /** Distance from the bottom edge of its container. */
  bottom?: number;
  /** Distance from the right edge (16 by default). */
  right?: number;
  /** The red circle with a number at its top right (spec 0070, AC-036), e.g. "3" or "9+". */
  badge?: string;
  testID?: string;
}

/** A floating round button: the assistant on phones, the "Auswahl" of "Erleben" (spec 0070). */
export function Fab(props: FabProps) {
  const theme = useTheme();
  const c = theme.colors;
  // Spec 0116, REQ-011 (V-28): on the page's main actions ("Einplanen · Auf die Liste") it steps
  // aside until they are scrolled away.
  const self = useRef(null);
  const { aside, settled } = useOnAvoided(self);
  return (
    <Pressable
      ref={self}
      testID={props.testID ?? 'assistant-open'}
      accessibilityRole="button"
      accessibilityLabel={props.label}
      aria-hidden={aside || undefined}
      tabIndex={aside ? -1 : undefined}
      onPress={props.onPress}
      style={(state) => [
        {
          opacity: aside ? 0 : state.pressed ? 0.8 : 1,
          pointerEvents: aside ? 'none' : 'auto',
          // Spec 0185, AC-010: from the first look on, not into its first frame.
          ...(Platform.OS === 'web' && settled
            ? { transitionProperty: 'opacity', transitionDuration: '150ms' }
            : null),
          position: 'absolute',
          right: props.right ?? 16,
          bottom: props.bottom ?? 16,
          width: 58,
          height: 58,
          borderRadius: theme.shape.radius.fab,
          backgroundColor: c.fabBg,
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: '0px 6px 18px rgba(0,0,0,0.22), 0px 1px 3px rgba(0,0,0,0.18)',
        },
        keyboardFocusRing(theme, (state as { focused?: boolean }).focused),
      ]}
    >
      <ToneContext.Provider value={{ fg: c.fabText }}>
        <Icon name={props.icon} size={26} />
      </ToneContext.Provider>
      {props.badge === undefined ? null : (
        <CountBadge
          count={props.badge}
          placement="fab"
          testID={`${props.testID ?? 'assistant-open'}-badge`}
        />
      )}
    </Pressable>
  );
}

/** A bar fixed above the tab bar that holds an input, e.g. "Artikel hinzufügen". */
export function ComposerBar(props: {
  children?: ReactNode;
  /** Spec 0067: the agent's slim bar, so the chat stays in view while typing. */
  dense?: boolean;
  /** Spec 0069 (Gemini): no bar of its own; the field floats over the page. */
  floating?: boolean;
  testID?: string;
}) {
  const theme = useTheme();
  const { isPhone } = useBreakpoint();
  const padding = props.dense ? 8 : 10;
  return (
    <View
      testID={props.testID}
      pointerEvents={props.floating ? 'box-none' : 'auto'}
      style={{
        backgroundColor: props.floating ? 'transparent' : theme.colors.barBg,
        ...(props.floating ? {} : { borderTopWidth: 1, borderTopColor: theme.colors.border }),
        paddingHorizontal: isPhone ? theme.shape.gutter : WIDE_GUTTER,
        paddingTop: padding,
        paddingBottom: padding,
        gap: 8,
      }}
    >
      <View
        pointerEvents={props.floating ? 'box-none' : 'auto'}
        style={{
          width: '100%',
          maxWidth: CONTENT_MAX_WIDTH,
          alignSelf: 'center',
          gap: 8,
        }}
      >
        {props.children}
      </View>
    </View>
  );
}
