import { pageTransition } from '@housekeeping/core';
import {
  dropPageCopy,
  EDGE_SWIPE_START,
  holdPageCopy,
  holdRenderTree,
  markPageLeaving,
  nextEdgeSwipe,
  PHONE_MAX_WIDTH,
  slidePageCopyOut,
  slidePageIn,
  systemSwipeNavigation,
} from '@housekeeping/ui';
import { CardStyleInterpolators, type StackNavigationOptions } from 'expo-router/js-stack';
import { type BottomTabNavigationOptions } from 'expo-router/tabs';
import { Easing, Platform } from 'react-native';

// Spec 0034, REQ-003: on phones a page opened in an area's stack slides in from the right and
// "‹ Zurück" slides it out to the right, like the iOS gesture; with reduced motion it only fades.
// When the system's own edge swipe changed the page, iOS has animated already: no second slide
// (AC-007). Nor when a swipe through a list's entries replaces the page (REQ-008): that swipe
// moves the content itself.

type TransitionSpec = NonNullable<StackNavigationOptions['transitionSpec']>['open'];

/** iOS-like push: 300 ms on the sheet curve (spec 0034, AC-006). */
const SLIDE: TransitionSpec = {
  animation: 'timing',
  config: { duration: 300, easing: Easing.bezier(0.32, 0.72, 0, 1) },
};
const FADE: TransitionSpec = {
  animation: 'timing',
  config: { duration: 200, easing: Easing.bezier(0.23, 1, 0.32, 1) },
};
const INSTANT: TransitionSpec = { animation: 'timing', config: { duration: 0 } };

let edgeSwipe = EDGE_SWIPE_START;
let skipUntil = 0;
let backUntil = 0;
const SKIP_MS = 600;

if (Platform.OS === 'web' && typeof window !== 'undefined') {
  const options = { capture: true, passive: true };
  window.addEventListener(
    'touchstart',
    (event) => {
      const touch = event.touches[0];
      if (!touch) return;
      edgeSwipe = nextEdgeSwipe(edgeSwipe, {
        type: 'touchstart',
        x: touch.clientX,
        width: window.innerWidth,
      });
    },
    options,
  );
  window.addEventListener(
    'touchmove',
    (event) => {
      const touch = event.touches[0];
      if (touch) edgeSwipe = nextEdgeSwipe(edgeSwipe, { type: 'touchmove', x: touch.clientX });
    },
    options,
  );
  window.addEventListener(
    'touchcancel',
    () => {
      edgeSwipe = nextEdgeSwipe(edgeSwipe, { type: 'touchcancel' });
    },
    options,
  );
  window.addEventListener(
    'popstate',
    () => {
      edgeSwipe = nextEdgeSwipe(edgeSwipe, { type: 'popstate' });
      // The browser's Back, Android's back gesture and the app's own "Zurück" through the history.
      backStackTransition();
      // Before the router takes the page away: iOS's picture of the swipe goes with the first
      // drawing, not 3 s later (spec 0082, AC-009).
      if (systemSwipeNavigation(edgeSwipe)) holdRenderTree(document);
    },
    true,
  );
  // Spec 0088, decision 2: after the capture listeners, so a Back that only closes a window (it
  // stops the event, url-state.ts) takes no copy of the page; before the router's own listener.
  window.addEventListener('popstate', () => holdPageLeftBack());
}

/** The next page change within a moment does not slide: the caller animates it itself. */
export function skipStackTransition(): void {
  skipUntil = Date.now() + SKIP_MS;
}

/**
 * The next page change within a moment goes back (spec 0082, REQ-004): a page outside the tab bar
 * shown by it comes in from the left, whatever its place in the tab order.
 * @public scripts/stack-options.test.mjs tests it; the app reaches it through leaveToStartPage.
 */
export function backStackTransition(): void {
  backUntil = Date.now() + SKIP_MS;
}

/** No motion of ours: iOS's edge swipe animated already; a stack also when its caller moves it. */
function instant(stack: boolean): boolean {
  return systemSwipeNavigation(edgeSwipe) || (stack && Date.now() < skipUntil);
}

/** A spec decided when the stack (or the tabs) start animating, not when the page was rendered. */
function decidedLate(spec: TransitionSpec, stack: boolean): TransitionSpec {
  return {
    get animation() {
      return instant(stack) ? INSTANT.animation : spec.animation;
    },
    get config() {
      return instant(stack) ? INSTANT.config : spec.config;
    },
  } as TransitionSpec;
}

type TabOptions = Pick<BottomTabNavigationOptions, 'sceneStyleInterpolator' | 'transitionSpec'>;
type TabInterpolator = NonNullable<BottomTabNavigationOptions['sceneStyleInterpolator']>;

/** How the shown tab changed last (spec 0088): kept for the whole motion, whatever renders. */
export interface TabMove {
  /** The tab left; none after loading. */
  from?: string;
  /** The tab shown. */
  to: string;
  kind: 'cut' | 'push' | 'pop';
}

let move: TabMove | undefined;
let lastPath: string | undefined;

/**
 * The move to the tab `name` showing `path`, decided once when the shown tab changes (spec 0088,
 * decision 1): a page that is no start page of the tab bar slides in over the page left, or out
 * over the page it goes back to; between start pages it cuts. Call it on every render.
 */
export function followTabs(name: string, path: string): TabMove {
  if (move?.to !== name) {
    const kind =
      move === undefined
        ? 'cut'
        : pageTransition({ back: Date.now() < backUntil, from: lastPath, to: path });
    if (kind === 'push') {
      // The whole tab slides in with its page on top: its stack must not push it a second time
      // (REQ-001, decision 3).
      skipStackTransition();
      // A window of the page left stays with it under the page coming (decision 4).
      if (Platform.OS === 'web' && typeof document !== 'undefined' && move)
        markPageLeaving(document.querySelector(`[data-testid="scene-${move.to}"]`));
    }
    move = { from: move?.to, to: name, kind };
  }
  lastPath = path;
  return move;
}

/**
 * On a way back the page shown slides out as a still copy (spec 0088, decision 2); taken before
 * the router drops it. Nothing when iOS's own edge swipe animates already (spec 0082, AC-009).
 */
function holdPageLeftBack(cover = false): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  if (!phoneWeb() || systemSwipeNavigation(edgeSwipe)) return;
  holdPageCopy(document, { cover });
}

let toStartPage = false;

/**
 * Spec 0114, REQ-010 (R-18): the active tab tapped again on a page above its start page leads back
 * like "Zurück": the page slides out to the right over the start page, as on iOS, whether that page
 * is the tab's own (its stack changes at once under the copy) or one of another section.
 */
export function leaveToStartPage(options: { cover?: boolean } = {}): void {
  backStackTransition();
  skipStackTransition();
  holdPageLeftBack(options.cover);
  toStartPage = true;
}

/**
 * The layer of a tab's page: the box with its background that is drawn above or below the others
 * (the tabs' common parent holds every tab's layer).
 */
function tabLayer(name: string | undefined): HTMLElement | null {
  if (name === undefined || typeof document === 'undefined') return null;
  let node: HTMLElement | null = document.querySelector(`[data-testid="scene-${name}"]`);
  while (node?.parentElement) {
    if (node.parentElement.querySelectorAll('[data-testid^="scene-"]').length > 1) return node;
    node = node.parentElement;
  }
  return null;
}

/**
 * After the router showed the next page (`fresh`: the move to it is new). A page of another
 * section or outside the tab bar slides in by frames (spec 0114, REQ-009, R-08); a way back lets the copy of the
 * page left slide out; on any other change of the address the copy goes before it is drawn
 * (decision 2).
 */
export function settleTabMove(shown: TabMove, fresh: boolean, reducedMotion: boolean): void {
  if (fresh && shown.kind === 'push') {
    const page = tabLayer(shown.to);
    if (page) slidePageIn({ page, under: tabLayer(shown.from), reducedMotion });
  }
  const slide = (fresh && shown.kind === 'pop') || toStartPage;
  toStartPage = false;
  const under =
    typeof document === 'undefined'
      ? null
      : document.querySelector(`[data-testid="scene-${shown.to}"]`);
  if (slide && slidePageCopyOut({ reducedMotion, under })) return;
  dropPageCopy();
}

const phoneWeb = () => typeof window !== 'undefined' && window.innerWidth < PHONE_MAX_WIDTH;

/** A tab outside the change rests at exactly ±1 and is not drawn; see `forStill`. */
const HIDDEN_AT_REST = {
  inputRange: [-1, -0.9999, 0.9999, 1],
  outputRange: [0, 1, 1, 0],
  extrapolate: 'clamp' as const,
};

/**
 * A tab stays still: it is shown at once, and a page slides in over it. On the web the tab
 * navigator keeps every tab opened before laid out (react-native-screens hides inactive screens
 * only on iOS and Android), all below the focused one at the same level; while a page slid in, the
 * one latest in the tab order showed through instead of the tab left behind ("Liste" under
 * "Verwalten" and the agent, Enrico 04.12.). A tab outside the change rests at exactly ±1, the tab
 * left behind and the one opened move in between: only those two are drawn.
 */
const forStill: TabInterpolator = ({ current }) => ({
  sceneStyle: { opacity: current.progress.interpolate(HIDDEN_AT_REST) },
});
/** The tab shown, as it is. */
const forShown: TabInterpolator = () => ({ sceneStyle: {} });
/** The interpolator of the tab `name` in the move `shown` (spec 0088). */
function tabInterpolator(name: string, shown: TabMove): TabInterpolator {
  // The tab shown is drawn from the first frame: hidden at its resting place there, the first
  // frame of Safari's Back was empty, the tab left having gone (spec 0088, AC-025, N-20). It and
  // the tab left under it move by frames in the page's own layers (`settleTabMove`, spec 0114, REQ-009), and
  // the tab left stays drawn under it until the next change.
  if (name === shown.to) return forShown;
  if (name === shown.from && shown.kind === 'push') return forShown;
  return forStill;
}

/** The options of the tab `name` on a phone on the web, in the move `shown`. */
export function phoneTabOptions(reducedMotion: boolean, name: string, shown: TabMove): TabOptions {
  // A page sliding in moves by frames itself (`settleTabMove`): the tabs only change at once.
  const spec = shown.kind === 'push' ? INSTANT : decidedLate(reducedMotion ? FADE : SLIDE, false);
  return {
    transitionSpec: spec as TabOptions['transitionSpec'],
    sceneStyleInterpolator: tabInterpolator(name, shown),
  };
}

/** The options of a phone's area stack on the web. */
export function phoneStackOptions(reducedMotion: boolean): StackNavigationOptions {
  const spec = decidedLate(reducedMotion ? FADE : SLIDE, true);
  return {
    headerShown: false,
    // There is no header; 'float' only keeps the card a bounded box. With 'screen' a stack that
    // fills the whole window ("Einkaufen", "Kochen": no tab bar) lets its card grow with the page
    // (`minHeight: 100%`, meant for a scrolling document), but the app's body never scrolls, so
    // the page's own ScrollView had no height limit and nothing scrolled (iPhone, 26.11.).
    headerMode: 'float',
    // Spec 0034, REQ-002 (H-07): the page below stays laid out under the open one. Hidden with
    // `display: none` it lost its scroll place for two frames on coming back; after iOS's own
    // edge swipe (no slide of ours to cover it) that showed as a flash of the list's top.
    detachPreviousScreen: false,
    // The JS stack does not animate on the web unless asked to.
    animation: 'default',
    // The system's edge swipe goes back; a second gesture of our own would fight it.
    gestureEnabled: false,
    cardStyleInterpolator: reducedMotion
      ? CardStyleInterpolators.forFadeFromCenter
      : CardStyleInterpolators.forHorizontalIOS,
    transitionSpec: { open: spec, close: spec },
  };
}
