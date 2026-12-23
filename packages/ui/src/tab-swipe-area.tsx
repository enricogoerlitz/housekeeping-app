import {
  startTransition,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { PanResponder, Platform, View, type HostInstance, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { RowExitGate, createRowExitGate } from './check';
import { DragContext } from './drag-context';
import { ARRIVE_CURVE, glide as glideFrames } from './glide';
import { useFinePointer } from './pointer';
import { keepsSidewaysMove } from './sideways-scroller';
import {
  createSwipeGlide,
  easedPath,
  springPath,
  webElement,
  type GlidePart,
  type GlidePath,
} from './swipe-glide';
import {
  claimsTabSwipe,
  scrollKeepsTabSwipe,
  tabSwipeTouchAction,
  tabSwipeOffset,
  tabSwipePreviewStep,
  tabSwipeStep,
  type TabSwipe,
} from './tab-swipe';
import type { TabSwipeMotion } from './tab-arrival';
import { TabPreviewContext, type TabPreviewFrame } from './tab-preview';
import { useBreakpoint } from './theme-context';

// Spec 0029, decision 7: the old content leaves in 180 ms, the new one arrives from 30 % of the
// width in 220 ms while fading in; a release short of the threshold springs back without overshoot.
const LEAVE_MS = 180;
const ARRIVE_MS = 220;
const ARRIVE_SHARE = 0.3;
const FADE_MS = 150;
// Spec 0089, REQ-009: with reduced motion the old content fades out, the new one in, visibly over
// several frames (a steep ease-out looked like a cut).
// Round 2 (U-36): the old content dims, never to nothing, and the new one comes in at that dim and
// brightens. A CSS transition draws both: an animation started right after the new tab was drawn
// counted the time of drawing as passed and ended in its first frame.
const DISSOLVE_OUT_MS = 120;
const DISSOLVE_IN_MS = 220;
const DISSOLVE_DIP = 0.35;
const dissolve = (dim: boolean) =>
  (Platform.OS === 'web'
    ? {
        opacity: dim ? DISSOLVE_DIP : 1,
        transitionProperty: 'opacity',
        transitionDuration: `${dim ? DISSOLVE_OUT_MS : DISSOLVE_IN_MS}ms`,
        transitionTimingFunction: 'cubic-bezier(0.4, 0, 0.2, 1)',
      }
    : { opacity: dim ? DISSOLVE_DIP : 1 }) as ViewStyle;
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const TIMING = { easing: EASE_OUT, reduceMotion: ReduceMotion.Never };
const NO_FRAME: TabPreviewFrame = { top: 0, inset: 0 };
// Spec 0089, REQ-012: `hidden` makes the area a scroll container of its own, and the sticky heads
// inside (the calendar's weekdays and day heads) jumped to stick to it while a neighbour showed.
// `clip` cuts off the same without being one; React Native's types do not name it.
const CLIP = (Platform.OS === 'web' ? 'clip' : 'hidden') as 'hidden';
// Spec 0115, REQ-003: only at the sides; `clip` allows the other direction to stay visible.
const CLIP_SIDEWAYS = (
  Platform.OS === 'web' ? { overflowX: 'clip', overflowY: 'visible' } : { overflow: 'hidden' }
) as ViewStyle;

/** The test id of the neighbour `step` tabs away: "prev" and "next" right beside the content. */
const paneName = (step: number): string =>
  step === 1 ? 'next' : step === -1 ? 'prev' : String(step);

// The content of the new tab may mount a fresh `Screen` (Essen swaps the whole page), so the
// direction it arrives from survives a remount here. Taken only right after a swipe.
// `previewed`: the new tab already stood beside the content, so it arrives without a slide.
let arriving: { step: -1 | 1; at: number; previewed: boolean; chrome?: ScreenChrome } | undefined;

/**
 * Whether what mounts now came with a swipe (spec 0089, REQ-006): a list that remembers its place
 * starts at its top instead, where its neighbour was drawn beside the content.
 */
export function arrivingBySwipe(): boolean {
  return arriving !== undefined && Date.now() - arriving.at <= ARRIVE_WITHIN_MS;
}

/** The measured header, tabs and toolbar of a phone's Screen. */
export interface ScreenChrome {
  expanded?: number;
  narrow?: number;
  toolbar: number;
  /** Spec 0089: where its list starts, the remembered place its neighbour showed. */
  start?: number;
}

/**
 * The chrome of the page a swipe with the neighbour beside it just left (spec 0034, REQ-007).
 * A page that mounts anew for the new tab (Essen) starts with it instead of one empty frame
 * before its header is measured.
 */
export function arrivingChrome(): ScreenChrome | undefined {
  if (!arriving?.previewed || Date.now() - arriving.at > ARRIVE_WITHIN_MS) return undefined;
  return arriving.chrome;
}
const ARRIVE_WITHIN_MS = 1000;

/**
 * Spec 0169, REQ-011 (WN-12): the tab shown next, chosen without a swipe (the calendar's or the
 * overview's way to today), arrives like one: from the side it lies on (-1 left, 1 right).
 */
export function arriveFromSide(step: -1 | 1): void {
  arriving = { step, at: Date.now(), previewed: false };
}

/**
 * The arrival waiting, taken once. Outside the component: the React Compiler took the module's
 * variable for a constant and read it again after it was cleared, and an arrival never slid in.
 */
function takeArriving(): typeof arriving {
  const pending = arriving;
  arriving = undefined;
  return pending;
}

/**
 * The page content below the view tabs on phones (spec 0029, REQ-003): it follows a sideways
 * finger, and a release past the threshold changes the tab like a tap would. Only with a finger;
 * inner gestures (swiping a row, dragging to reorder) claim the touch first, vertical scrolling
 * stays with the page. With `swipe.preview` the neighbour tab stands beside the content while the
 * finger moves it (spec 0034, REQ-007), drawn once the swipe takes the finger.
 */
export function TabSwipeArea(props: {
  swipe: TabSwipe;
  /** Where the page's content starts, for the neighbour drawn beside it. */
  frame?: TabPreviewFrame;
  /** The page's measured chrome, handed to a page that mounts anew for the new tab. */
  chrome?: ScreenChrome;
  /** Switched off for a while (the recipe page in its edit mode): the content stays mounted. */
  disabled?: boolean;
  /**
   * The page's side margin around an area inside the page (the calendar's grid, the overview's
   * Tagesleiste; spec 0034, REQ-013): the area reaches to the screen's edges, so the neighbour
   * comes in from there, and content and neighbour keep this margin inside.
   */
  gutter?: number;
  /**
   * A swipe brought the new tab: called before it is painted (spec 0034, REQ-015). A tap on a
   * tab changes it without this call.
   */
  onArrive?: () => void;
  /**
   * Spec 0089: the page's own part of `swipe.onCommit` (its tabs, its header gliding home), with
   * where the target's list starts when its neighbour drawn beside the content said so.
   */
  onCommit?: (step: number, start?: number) => void;
  /**
   * Spec 0186, REQ-005: a neighbour drawn beside the content starts at its remembered place `y`
   * (`step` tabs away), so the page's header can move towards it with the finger.
   */
  onNeighbourStart?: (step: number, y: number) => void;
  /** Spec 0089: the page's values for the content's place, so its view tabs can follow it. */
  motion?: Pick<TabSwipeMotion, 'offset' | 'width' | 'index' | 'parts'>;
  /**
   * Lies over the content and moves with it (spec 0087: the page's search and filter row); the
   * neighbours draw their own in its place.
   */
  over?: ReactNode;
  /**
   * Nothing stands below the area (the calendar's whole year): a neighbour taller than the content
   * shows whole, cut off only at the sides (spec 0115, REQ-003).
   */
  tall?: boolean;
  /**
   * A window's tabs: a field with the cursor keeps it, and the new tab's field takes it (spec 0055,
   * REQ-002). On a page the field lets go of it as the swipe takes the finger, so the keyboard goes
   * with the swipe instead of after it (spec 0169, REQ-006).
   */
  keepsKeyboard?: boolean;
  children: ReactNode;
}) {
  const { isPhone, width: screenWidth } = useBreakpoint();
  const fine = useFinePointer();
  const reduced = useReducedMotion();
  const ownOffset = useSharedValue(0);
  const offset = props.motion?.offset ?? ownOffset;
  const opacity = useSharedValue(1);

  // The responder is created once and reads the latest values from these.
  const enabled = useSharedValue(false);
  const still = useSharedValue(reduced);
  const ownWidth = useSharedValue(screenWidth);
  const width = props.motion?.width ?? ownWidth;
  const ownIndex = useSharedValue(props.swipe.index);
  const index = props.motion?.index ?? ownIndex;
  const count = useSharedValue(props.swipe.count);
  const replaces = useSharedValue(props.swipe.replaces === true);
  const blocked = useSharedValue(false);
  // A held entry or a trip drawn with the finger (the calendar's drag) keeps the finger: its move
  // is no tab swipe, also once its drag source lets go of the swipe in the grid (AC-029, spec 0016).
  const drag = useContext(DragContext);
  const dragging = useSharedValue(false);
  useEffect(() => {
    if (!drag) return undefined;
    const update = () => dragging.set(drag.getSnapshot().phase !== 'idle');
    update();
    return drag.subscribe(update);
  }, [drag, dragging]);
  // Where the finger went down, and how far it had come when the swipe took over: a swipe taken
  // after a native scroll counts from there (spec 0030, REQ-007).
  const start = useSharedValue({ x: 0, y: 0 });
  const base = useSharedValue(0);
  // idle: nothing yet · pending: holds the finger after a native scroll began, not decided ·
  // swiping: follows the finger · scrolling: the move is a scroll, nothing to do until release.
  const mode = useSharedValue<'idle' | 'pending' | 'swiping' | 'scrolling'>('idle');
  // Where a carried glide goes (spec 0089), until it is there.
  const carryTo = useSharedValue<number | null>(null);

  // The neighbour tabs drawn beside the content during this swipe, by how many tabs away they are,
  // and the latest way to draw them.
  const [panes, setPanes] = useState<Record<number, ReactNode>>({});
  const [paneWidth, setPaneWidth] = useState(screenWidth);
  const [panesApi] = useState(() => {
    const drawn = new Set<number>();
    // The height of each neighbour's own row (spec 0087), by how many tabs away it is.
    const rows = new Map<number, number>();
    // Where each neighbour's list starts, its remembered place (spec 0089, REQ-006).
    const starts = new Map<number, number>();
    let draw: TabSwipe['preview'];
    return {
      /** The latest way to draw a neighbour, from the screen's current render. */
      setDraw: (next: TabSwipe['preview']) => {
        draw = next;
      },
      drawn: (step: number) => drawn.has(step),
      measured: (step: number, height: number) => rows.set(step, height),
      row: (step: number) => rows.get(step),
      started: (step: number, y: number) => starts.set(step, y),
      start: (step: number) => starts.get(step),
      reveal: (step: number) => {
        if (!draw || step === 0 || drawn.has(step)) return;
        drawn.add(step);
        const pane = draw(step);
        // Drawing a whole page takes a moment; the content follows the finger meanwhile. Tabs
        // passed on the way (quick swipes on an entry's page) go again.
        for (const other of drawn) if (Math.abs(other - step) > 2) drawn.delete(other);
        startTransition(() =>
          setPanes((current) => {
            const kept: Record<number, ReactNode> = { [step]: pane };
            for (const [key, node] of Object.entries(current)) {
              if (drawn.has(Number(key))) kept[Number(key)] = node;
            }
            return kept;
          }),
        );
      },
      clear: () => {
        drawn.clear();
        rows.clear();
        starts.clear();
        setPanes((current) => (Object.keys(current).length ? {} : current));
      },
    };
  });
  useLayoutEffect(() => panesApi.setDraw(props.swipe.preview));
  useLayoutEffect(() => {
    enabled.set(isPhone && !fine && !props.disabled);
    still.set(reduced);
    index.set(props.swipe.index);
    count.set(props.swipe.count);
    replaces.set(props.swipe.replaces === true);
  }, [
    isPhone,
    fine,
    reduced,
    props.disabled,
    props.swipe.index,
    props.swipe.count,
    props.swipe.replaces,
    enabled,
    still,
    index,
    count,
    replaces,
  ]);

  // A new tab arrives from the side the finger pushed towards; reduced motion only fades. The
  // shown tab is its key where the index stays the same after a step (the overview's days).
  const shown = props.swipe.key ?? props.swipe.index;
  const shownNow = useRef(shown);
  useLayoutEffect(() => {
    shownNow.current = shown;
  });
  // A finished swipe changes the tab like a tap on it: straight from the gesture's end, outside
  // React's render and effects, so the screen's `onStep` may render the new tab at once and move
  // the cursor into its field (`focusAfterChange` flushes synchronously; review 0004, I-01/I-02).
  const latest = useRef({
    swipe: props.swipe,
    chrome: props.chrome,
    onCommit: props.onCommit,
    keepsKeyboard: props.keepsKeyboard === true,
  });
  useLayoutEffect(() => {
    latest.current = {
      swipe: props.swipe,
      chrome: props.chrome,
      onCommit: props.onCommit,
      keepsKeyboard: props.keepsKeyboard === true,
    };
  });
  // Spec 0169, REQ-001: the rows of the tab a swipe leaves go with it, without fading on their own.
  const [rowGate] = useState(createRowExitGate);
  // Spec 0169, REQ-011: an arrival moves by frames (glide.ts); timed, it ran on while the phone drew
  // the new day and its photos, and only its end was seen. A finger takes it over.
  const [arrivalSlide] = useState(() => {
    let stop: (() => void) | undefined;
    return {
      start(from: number) {
        stop?.();
        stop = glideFrames({
          duration: ARRIVE_MS,
          easing: ARRIVE_CURVE,
          onFrame: (share) => {
            offset.set(from * (1 - share));
            opacity.set(share);
          },
          onDone: () => {
            stop = undefined;
          },
        });
      },
      stop() {
        stop?.();
        stop = undefined;
      },
    };
  });
  // Spec 0236: the way after the finger let go, drawn by the browser itself for the content and
  // whatever follows it (the line of the view tabs). `offset` keeps to the same clock.
  const content = useRef<HostInstance>(null);
  const followers = props.motion?.parts;
  const [carrier] = useState(() => {
    const own: GlidePart = {
      node: () => webElement(content.current),
      style: (place) => ({ transform: `translateX(${place}px)` }),
    };
    const run = createSwipeGlide((place) => offset.set(place));
    const start = (path: GlidePath, onDone: () => void, onBegun?: () => void) =>
      run.run(path, [own, ...(followers ?? [])], onDone, onBegun);
    return {
      begin: run.begin,
      stop: run.stop,
      /** On to `to` with the finger's speed (pt/s), without overshoot (spec 0034, REQ-007). */
      spring: (to: number, velocity: number, onDone: () => void, onBegun?: () => void) =>
        start(springPath(offset.get(), to, velocity), onDone, onBegun),
      /** Out of sight, where no neighbour stands beside the content. */
      leave: (to: number, onDone: () => void, onBegun?: () => void) =>
        start(easedPath(offset.get(), to, LEAVE_MS, ARRIVE_CURVE), onDone, onBegun),
    };
  });
  useEffect(() => carrier.stop, [carrier]);
  // Spec 0169, REQ-007 (WN-07): the field that keeps the cursor while the content moves; iOS left
  // its cursor standing where the field was.
  const [cursor] = useState(() => {
    const caret: { field?: HTMLElement; color?: string } = {};
    /** The content stands: the cursor shows again. */
    const show = () => {
      if (caret.field) caret.field.style.caretColor = caret.color ?? '';
      caret.field = undefined;
    };
    /** The swipe takes the finger: a page's field lets go of the cursor, a window's hides it. */
    const take = () => {
      const field = focusedField();
      if (!field) return;
      if (!latest.current.keepsKeyboard) {
        field.blur();
        return;
      }
      if (caret.field === field) return;
      show();
      caret.field = field;
      caret.color = field.style.caretColor;
      field.style.caretColor = 'transparent';
    };
    return { take, show };
  });
  // Spec 0089, REQ-001: the target is named when the finger lets go, before the content glides.
  const [commit] = useState(() => (steps: number) => {
    latest.current.swipe.onCommit?.(steps);
    latest.current.onCommit?.(steps, panesApi.start(steps));
  });
  // Spec 0034, Nachtrag 04.12.2026: one swipe moves one tab, and the next swipe counts at once.
  // A released swipe glides on to its tab (`carrying`) and is reported at the end, or as soon as
  // a new finger takes the content meanwhile. From the report until the new tab shows
  // (`waiting`) the content stays in the old tab's frame; a release in that time (`held`) is
  // decided once the new tab is there. A page that another page replaces (`swipe.replaces`)
  // would take the touch from under the finger: there the swipes move the content along the
  // neighbours drawn beside it (`ahead` tabs), and the change is reported once it stands still
  // with no finger on it.
  const [glide] = useState<{
    carrying?: -1 | 1;
    waiting?: -1 | 1;
    held?: { dx: number; vx: number };
    ahead: number;
    /** Reduced motion: until the content has dimmed (U-36). */
    dimming?: ReturnType<typeof setTimeout>;
  }>(() => ({ ahead: 0 }));
  // From a swipe's release until its tab shows, the content takes no touch: a finger landing on
  // it would keep the content's node as the touch's target, and once the new tab replaces that
  // node the browser sends the rest of the touch outside the document, so its release is lost.
  // The area under it stays and takes the finger instead. Written straight to the element, so
  // nothing renders while the glide begins (spec 0236).
  const [setPassing] = useState(() => (passing: boolean) => {
    const node = webElement(content.current);
    if (node) node.style.pointerEvents = passing ? 'none' : '';
  });
  // Reduced motion: the content dims from the release until the new tab brightens (U-36).
  const [dimmed, setDimmed] = useState(false);
  useEffect(() => () => clearTimeout(glide.dimming), [glide]);
  useLayoutEffect(() => setPassing(false), [shown, setPassing]);
  const springBack = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(springBack.current), []);
  // A swipe reported a new tab that has not shown yet.
  const swiped = useRef(false);
  const [report] = useState(() => (steps: number) => {
    const before = shownNow.current;
    const direction = steps < 0 ? -1 : 1;
    // The content left towards the finger, so the new tab arrives from the other side. A page
    // that mounts anew starts with the height of the row its neighbour drew (spec 0087).
    const chrome = latest.current.chrome;
    const row = panesApi.row(steps);
    arriving = {
      step: direction,
      at: Date.now(),
      previewed: panesApi.drawn(steps),
      chrome: chrome && {
        ...chrome,
        ...(row === undefined ? null : { toolbar: row }),
        start: panesApi.start(steps),
      },
    };
    Object.assign(glide, { carrying: undefined, held: undefined, waiting: direction, ahead: 0 });
    swiped.current = true;
    rowGate.shut();
    latest.current.swipe.onStep(steps);
    // The tab did not change after all (e.g. the address was not taken): bring the content back.
    clearTimeout(springBack.current);
    springBack.current = setTimeout(() => {
      setPassing(false);
      rowGate.open();
      if (shownNow.current !== before) return;
      cursor.show();
      setDimmed(false);
      arriving = undefined;
      swiped.current = false;
      commit(0);
      Object.assign(glide, { carrying: undefined, held: undefined, waiting: undefined, ahead: 0 });
      carrier.spring(0, 0, panesApi.clear);
      opacity.set(withTiming(1, { ...TIMING, duration: FADE_MS }));
    }, ARRIVE_WITHIN_MS);
  });

  const [responder] = useState(() => {
    // How far the content stands moved for the tab `ahead` of the shown one, and that tab's place.
    const at = () => glide.ahead * width.get();
    const position = () => ({ index: index.get() + glide.ahead, count: count.get() });
    // The content stands still on the tab `ahead` with no finger on it: that tab is the new one.
    const landed = () => {
      const ahead = glide.ahead;
      if (mode.get() === 'swiping') return;
      if (ahead === 0) {
        setPassing(false);
        panesApi.clear();
        cursor.show();
      } else report(ahead);
    };
    // Back to the tab; the neighbour beside it goes once the content stands still.
    const settle = (velocity = 0) => carrier.spring(-at(), velocity, landed);
    // The finger takes the content where it stands, also mid-glide; the glide's tab counts now.
    const take = (dx: number) => {
      arrivalSlide.stop();
      const carrying = glide.carrying;
      glide.carrying = undefined;
      clearTimeout(glide.dimming);
      carryTo.set(null);
      carrier.stop();
      cancelAnimation(opacity);
      if (carrying !== undefined) report(carrying);
      mode.set('swiping');
      base.set(dx - offset.get());
      opacity.set(1);
      cursor.take();
    };
    const glided = (direction: -1 | 1) => {
      carryTo.set(null);
      if (glide.carrying !== direction) return;
      glide.carrying = undefined;
      carrier.begin();
      report(direction);
    };
    // Spec 0089: a carried glide counts once it is a pixel from its place; the spring's last
    // fractions of a pixel took another 150 ms in which the new tab could already be drawn.
    const nearlyThere = () => {
      if (glide.carrying !== undefined) glided(glide.carrying);
    };
    // `dx`: where the finger moved the content, `vx` the finger's speed (pt/ms).
    const release = (dx: number, vx: number) => {
      const areaWidth = width.get();
      const direction = tabSwipeStep(dx + at(), vx, { ...position(), width: areaWidth });
      // PanResponder measures in pt/ms, Reanimated in pt/s.
      const velocity = vx * 1000;
      if (direction === 0) {
        settle(velocity);
        return;
      }
      if (still.get()) {
        setPassing(true);
        // Reduced motion: nothing slides; the old content fades out, then the new tab is drawn
        // and fades in (spec 0089, REQ-009). A finger meanwhile counts the tab at once (`take`).
        commit(direction);
        glide.carrying = direction;
        setDimmed(true);
        clearTimeout(glide.dimming);
        glide.dimming = setTimeout(() => glided(direction), DISSOLVE_OUT_MS);
        return;
      }
      let target: number;
      let done: () => void;
      const replacing = replaces.get();
      if (replacing) {
        glide.ahead += direction;
        target = glide.ahead;
        done = landed;
      } else {
        glide.carrying = direction;
        target = direction;
        done = () => glided(direction);
      }
      if (glide.carrying !== undefined) carryTo.set(-target * areaWidth);
      // Spec 0236, REQ-003: drawing the page's parts for the target held the glide's first frame
      // up; they follow once it moves.
      setPassing(true);
      const begun = () => {
        commit(target);
        // The next one that way is drawn while this one glides in.
        if (replacing) panesApi.reveal(target + direction);
      };
      if (panesApi.drawn(target)) carrier.spring(-target * areaWidth, velocity, done, begun);
      else carrier.leave(-target * areaWidth, done, begun);
    };
    const pan = PanResponder.create({
      onStartShouldSetPanResponderCapture: (event) => {
        blocked.set(keepsSidewaysMove(event.nativeEvent.target));
        start.set({ x: event.nativeEvent.pageX, y: event.nativeEvent.pageY });
        mode.set('idle');
        return false;
      },
      // Every move on its way down: a move that runs mostly vertically first stays a scroll, even
      // when it turns sideways later (AC-025). Never takes the finger here.
      onMoveShouldSetPanResponderCapture: (_event, gesture) => {
        if (mode.get() === 'idle' && !scrollKeepsTabSwipe(gesture, width.get())) {
          mode.set('scrolling');
        }
        return false;
      },
      // Bubbling only: a row swipe or a reorder drag inside claims the move first.
      onMoveShouldSetPanResponder: (_event, gesture) =>
        enabled.get() &&
        !blocked.get() &&
        !dragging.get() &&
        mode.get() === 'idle' &&
        claimsTabSwipe(gesture, width.get()),
      // Spec 0030, REQ-007: once the swipe has the finger, or holds it after a native scroll
      // began, a scroll view does not take it back; a move that turned out a scroll may go.
      onPanResponderTerminationRequest: () => mode.get() === 'scrolling',
      onPanResponderReject: () => mode.set('idle'),
      onPanResponderGrant: () => {
        // Taken through a native scroll: undecided until the move tells (see `scrollClaim`).
        if (mode.get() === 'pending') return;
        take(0);
      },
      onPanResponderMove: (_event, gesture) => {
        if (mode.get() === 'pending') {
          const from = start.get();
          const move = {
            dx: gesture.moveX - from.x,
            dy: gesture.moveY - from.y,
            moveX: gesture.moveX,
          };
          if (claimsTabSwipe(move, width.get())) take(gesture.dx);
          else if (!scrollKeepsTabSwipe(move, width.get())) mode.set('scrolling');
        }
        if (mode.get() !== 'swiping' || still.get()) return;
        const here = position();
        const next = tabSwipeOffset(gesture.dx - base.get() + at(), here);
        offset.set(next - at());
        const side = tabSwipePreviewStep(next, here);
        if (side !== undefined) panesApi.reveal(glide.ahead + side);
      },
      onPanResponderRelease: (_event, gesture) => {
        if (mode.get() !== 'swiping') {
          mode.set('idle');
          return;
        }
        mode.set('idle');
        const dx = gesture.dx - base.get();
        if (glide.waiting !== undefined) {
          glide.held = { dx, vx: gesture.vx };
          return;
        }
        release(dx, gesture.vx);
      },
      onPanResponderTerminate: () => {
        mode.set('idle');
        settle();
      },
    });
    // Web: a native scroll that starts while the finger is down would make the ScrollView the
    // responder for good. The swipe area, its ancestor, takes it in the capture phase instead
    // while the move may still become a swipe; the page keeps scrolling natively either way.
    const scrollClaim = {
      onScrollShouldSetResponderCapture: () => {
        if (!enabled.get() || blocked.get() || dragging.get() || mode.get() !== 'idle')
          return false;
        mode.set('pending');
        return true;
      },
    };
    /**
     * The reported tab shows while a finger moves the content or after one let go of it: the
     * new tab stands where its neighbour stood, one width further along, and the finger goes on
     * from there, or its release is decided now. False when nothing touched the content.
     */
    const arrived = (): boolean => {
      const step = glide.waiting;
      const held = glide.held;
      glide.waiting = undefined;
      glide.held = undefined;
      if (step === undefined || (mode.get() !== 'swiping' && held === undefined)) return false;
      const shift = still.get() ? 0 : step * width.get();
      offset.set(offset.get() + shift);
      base.set(base.get() - shift);
      opacity.set(1);
      panesApi.clear();
      if (held && mode.get() !== 'swiping') release(held.dx + shift, held.vx);
      return true;
    };
    return {
      handlers: { ...pan.panHandlers, ...(Platform.OS === 'web' ? scrollClaim : {}) },
      arrived,
      nearlyThere,
    };
  });
  useAnimatedReaction(
    () => offset.get(),
    (place) => {
      const to = carryTo.get();
      if (to === null || Math.abs(place - to) > 1) return;
      carryTo.set(null);
      scheduleOnRN(responder.nearlyThere);
    },
  );

  const arrive = useEffectEvent(() => {
    const pending = takeArriving();
    rowGate.open();
    cursor.show();
    if (swiped.current) {
      swiped.current = false;
      props.onArrive?.();
    }
    if (responder.arrived()) return;
    // The new tab stands in the content's place: nothing glides on under it.
    carrier.stop();
    if (!pending || Date.now() - pending.at > ARRIVE_WITHIN_MS || pending.previewed) {
      offset.set(0);
      opacity.set(1);
      // One frame later: until the content stands at 0 again the picture beside it still covers
      // the room, so the change never shows an empty frame.
      const frame = requestAnimationFrame(panesApi.clear);
      return () => cancelAnimationFrame(frame);
    }
    if (reduced) {
      offset.set(0);
      opacity.set(1);
      return;
    }
    const from = pending.step * width.get() * ARRIVE_SHARE;
    offset.set(from);
    opacity.set(0);
    arrivalSlide.start(from);
  });
  useLayoutEffect(() => arrive(), [shown]);
  // Reduced motion: dimmed since the release. Two frames after the new tab was drawn and painted
  // dim it brightens, whichever way it arrived: on the overview another area took the arrival, or
  // drawing it took longer than the arrival waits, and the day stayed dim for good (spec 0115,
  // REQ-001).
  const brightFor = useRef(shown);
  useEffect(() => {
    if (brightFor.current === shown) return undefined;
    brightFor.current = shown;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setDimmed(false));
    });
    return () => cancelAnimationFrame(frame);
  }, [shown]);

  const style = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ translateX: offset.get() }],
  }));
  const frame = props.frame ?? NO_FRAME;
  const gutter = props.gutter ?? 0;
  const pane = (step: number, node: ReactNode) => {
    if (node === undefined) return null;
    return (
      <View
        key={step}
        ref={makeInert}
        testID={`tab-swipe-preview-${paneName(step)}`}
        pointerEvents="none"
        aria-hidden
        importantForAccessibility="no-hide-descendants"
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: step * paneWidth,
          width: paneWidth,
          paddingHorizontal: gutter,
        }}
      >
        <TabPreviewContext.Provider
          value={{
            ...frame,
            ...(frame.toolbar ? { onToolbar: (height) => panesApi.measured(step, height) } : null),
            onStart: (y) => {
              panesApi.started(step, y);
              props.onNeighbourStart?.(step, y);
            },
          }}
        >
          <RowExitGate>{node}</RowExitGate>
        </TabPreviewContext.Provider>
      </View>
    );
  };
  const showing = Object.values(panes).some((node) => node !== undefined);
  return (
    // While a neighbour stands beside the content, nothing past the area's edges shows. The
    // finger is caught by this area, which stays: a swipe right after the one before lands where
    // the content was, on the neighbour gliding in, which takes no touch (Nachtrag 04.12.2026).
    <View
      {...responder.handlers}
      style={[
        { flex: 1, marginHorizontal: -gutter },
        showing ? (props.tall ? CLIP_SIDEWAYS : { overflow: CLIP }) : null,
        reduced ? dissolve(dimmed) : null,
      ]}
    >
      <Animated.View
        ref={content}
        onLayout={(event) => {
          const measured = Math.round(event.nativeEvent.layout.width) || screenWidth;
          width.set(measured);
          setPaneWidth(measured);
        }}
        style={[{ flex: 1, paddingHorizontal: gutter }, style]}
      >
        <RowExitGate gate={rowGate}>
          {/* Spec 0220 (Y15-02): first, so it comes before the content in the tab order. */}
          {props.over}
          {props.children}
        </RowExitGate>
        {Object.entries(panes).map(([step, node]) => pane(Number(step), node))}
      </Animated.View>
    </View>
  );
}

/**
 * Where a window's tab content stands while a finger swipes it (spec 0169, REQ-007): for its
 * `TabSwipeContent` and, through `TabSwipeMotionContext`, its view tabs, whose line then follows.
 */
export function useTabSwipeMotion(count: number): TabSwipeMotion {
  const { width: screenWidth } = useBreakpoint();
  const offset = useSharedValue(0);
  const width = useSharedValue(screenWidth);
  const index = useSharedValue(0);
  const [motion] = useState(() => ({ offset, width, index, parts: new Set<GlidePart>() }));
  return useMemo(() => ({ ...motion, count }), [motion, count]);
}

/**
 * The content of a window's tabs (spec 0055, REQ-002): swipes between them like a page's tabs.
 * Inside the window's scroll area it pans only vertically, so a sideways finger reaches the swipe.
 * It fills the window down to its bottom.
 */
export function TabSwipeContent(props: {
  swipe: TabSwipe;
  /**
   * Spec 0169, REQ-007: the window's view tabs follow the content with the finger; give the same
   * motion to them through `TabSwipeMotionContext` (from `useTabSwipeMotion`).
   */
  motion?: TabSwipeMotion;
  children: ReactNode;
  testID?: string;
}) {
  return (
    <View
      testID={props.testID ?? 'tab-swipe-content'}
      // Nachklick 27.11., iN-07: down to the window's bottom, so the empty space under a short
      // tab swipes too (the window's content grows to its height).
      style={[{ flexGrow: 1 }, tabSwipeTouchAction(true, Platform.OS)]}
    >
      {/* Spec 0186, N10-07: nothing of the window stands below its tabs' content, so a taller
          neighbour ("KI-Rezept" with its switches) shows whole instead of cut at the shown one. */}
      <TabSwipeArea swipe={props.swipe} motion={props.motion} keepsKeyboard tall>
        {props.children}
      </TabSwipeArea>
    </View>
  );
}

/** The text field with the cursor, if any. */
function focusedField(): HTMLElement | undefined {
  if (typeof document === 'undefined') return undefined;
  const active = document.activeElement;
  if (!(active instanceof HTMLElement)) return undefined;
  const typing =
    active instanceof HTMLInputElement ||
    active instanceof HTMLTextAreaElement ||
    active.isContentEditable;
  return typing ? active : undefined;
}

/** A neighbour beside the content is only a picture of it: no focus, no taps, no reader. */
function makeInert(element: unknown) {
  if (typeof HTMLElement !== 'undefined' && element instanceof HTMLElement) {
    element.setAttribute('inert', '');
  }
}
