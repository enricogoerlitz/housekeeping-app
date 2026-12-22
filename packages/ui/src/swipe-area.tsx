import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  PanResponder,
  Platform,
  View,
  type HostInstance,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useReducedMotion, useSharedValue } from 'react-native-reanimated';

import { RowExitsContext } from './check';

import { ARRIVE_CURVE, cubicBezier, glide } from './glide';
import { dragAway } from './sheet-drag';
import { keepsSidewaysMove } from './sideways-scroller';
import { claimsSwipe, swipeStep } from './swipe-step';

export interface SwipeAreaProps {
  /** +1 after a swipe to the left (next), -1 to the right (previous). */
  onSwipe: (step: 1 | -1) => void;
  /** False where there is no next or previous item: the content then only gives a little. */
  canSwipe?: (step: 1 | -1) => boolean;
  /** false while something else owns the finger, e.g. a drag out of the area. */
  enabled?: boolean;
  /**
   * Spec 0116, REQ-012 (R-07): the items beside this one, drawn next to it while a finger moves
   * it. `page` names the item shown; after a swipe the area keeps the neighbour in place until
   * `page` has changed, so the old item never comes back for a moment.
   */
  neighbours?: { page: string | number; render: (step: 1 | -1) => ReactNode };
  /** Above the moving item and standing still with it (the day window's week strip). */
  header?: ReactNode;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

// Vertical moves stay with the browser (scrolling); sideways ones reach the responder.
const WEB_PAN_Y: ViewStyle | null =
  Platform.OS === 'web' ? ({ touchAction: 'pan-y' } as unknown as ViewStyle) : null;
// The content leaving to the side is cut a little outside the area's edges (room for a chip or
// focus ring standing out), not drawn over a column beside it; up and down nothing is cut.
const CLIP_ROOM = 12;
const WEB_CLIP_X: ViewStyle | null =
  Platform.OS === 'web'
    ? ({
        overflowX: 'clip',
        marginHorizontal: -CLIP_ROOM,
        paddingHorizontal: CLIP_ROOM,
      } as unknown as ViewStyle)
    : null;

// Spec 0090, REQ-009: two items glide as pages, this far apart, at the finger's speed within these
// bounds; a short swipe goes back in 200 ms; with reduced motion the items cross-fade.
const PAGE_GAP = 24;
const PAGE_BOUNDS = { min: 200, max: 320 };
const BACK_MS = 200;
const FADE_IN_MS = 150;
/** A swipe whose item never changes (onSwipe did nothing) shows the item again after this. */
const ARRIVAL_WAIT_MS = 1000;
/** Share of the finger's way the content follows past the first or last item. */
const EDGE_GIVE = 0.25;

/**
 * An area that changes to the next or previous item on a sideways swipe, e.g. the day in the day
 * window (spec 0016, REQ-006). Taps on its children and vertical scrolling keep working; the swipe
 * only takes over once the finger runs clearly sideways. A swipe is a shortcut: offer the same
 * change as buttons, too.
 */
export function SwipeArea(props: SwipeAreaProps) {
  const enabled = useSharedValue(props.enabled !== false);
  useEffect(() => {
    enabled.set(props.enabled !== false);
  }, [props.enabled, enabled]);
  const reduced = useReducedMotion();

  // Spec 0090, REQ-009: the content follows the finger, leaves to the side it was swiped to, and
  // the next item comes in from the other side. Written straight to the element: no render per
  // move. The handlers are created once; they reach the latest props through `latest`.
  const content = useRef<HostInstance>(null);
  const latest = useRef({
    onSwipe: props.onSwipe,
    canSwipe: props.canSwipe,
    reduced,
    paged: props.neighbours !== undefined,
  });
  useLayoutEffect(() => {
    latest.current = {
      onSwipe: props.onSwipe,
      canSwipe: props.canSwipe,
      reduced,
      paged: props.neighbours !== undefined,
    };
  });
  const motion = useRef<{ stop: () => void; commit?: () => void } | null>(null);
  // While a finger swipes, the rows inside go without their own fade-out when their item is
  // swiped away: the pages move instead (U-33, the old rows faded over the new ones).
  const [swiping, setSwiping] = useState(false);
  // How far a neighbour stands from the item: measured when a swipe takes the finger.
  const [span, setSpan] = useState(FALLBACK_WIDTH + PAGE_GAP);
  // Set from the end of a paged swipe until the new item is drawn (spec 0116, REQ-012).
  const arriving = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Set from a swipe's release until the click the browser sends after it: the content followed
  // the pointer, so a mouse swipe ends on the button it started on, which would take it as a tap.
  const released = useRef(false);

  const place = useRef(0);
  const node = () => {
    const element = content.current as unknown;
    return typeof HTMLElement !== 'undefined' && element instanceof HTMLElement ? element : null;
  };
  // Spec 0169, REQ-008 (WN-08): with its neighbours beside it, the area's height goes from its own
  // to the neighbour's as far as the finger moved it there, so what stands below moves along
  // instead of lying under a longer step and jumping once the step is there. Measured when a swipe
  // takes the finger; the neighbours on every frame: on the iPhone a neighbour measured once, as it
  // was first drawn, lacked its timer chip, and the chip came in only after the landing (spec 0186,
  // REQ-008, N10-09).
  const sized = useRef<{ own: number; beside: Map<1 | -1, number> } | null>(null);
  const [besideNodes] = useState(() => new Map<1 | -1, HTMLElement>());
  const besideHeight = (step: 1 | -1, own: number): number => {
    const size = sized.current;
    const measured = besideNodes.get(step)?.offsetHeight ?? 0;
    if (measured > 0) {
      size?.beside.set(step, measured);
      return measured;
    }
    return size?.beside.get(step) ?? own;
  };
  const resize = (element: HTMLElement, x: number) => {
    const size = sized.current;
    if (!size) return;
    if (x === 0) {
      element.style.height = '';
      element.style.overflowY = '';
      return;
    }
    const step: 1 | -1 = x < 0 ? 1 : -1;
    const share = Math.min(1, Math.abs(x) / (width() + PAGE_GAP));
    const height = size.own + (besideHeight(step, size.own) - size.own) * share;
    element.style.height = `${Math.round(height * 10) / 10}px`;
    // What does not fit yet is cut off at the bottom, not laid over what stands below; sideways
    // the neighbours stay visible.
    element.style.overflowY = 'clip';
  };
  /** The area takes its own height again: the swipe is over. */
  const unsize = () => {
    sized.current = null;
    const element = node();
    if (element) {
      element.style.height = '';
      element.style.overflowY = '';
    }
  };
  const paint = (x: number, opacity = 1) => {
    place.current = x;
    const element = node();
    if (!element) return;
    element.style.transform = `translateX(${x}px)`;
    element.style.opacity = String(opacity);
    resize(element, x);
  };
  const width = () => node()?.offsetWidth || FALLBACK_WIDTH;
  const allowed = (step: 1 | -1) => latest.current.canSwipe?.(step) ?? true;
  const run = (options: Parameters<typeof glide>[0], commit?: () => void) => {
    motion.current = { stop: glide(options), commit };
  };
  const back = () => {
    const from = place.current;
    run({
      duration: BACK_MS,
      easing: ARRIVE_CURVE,
      onFrame: (share) => paint(from * (1 - share)),
      onDone: () => {
        unsize();
        setSwiping(false);
      },
    });
  };
  // Spec 0090, Runde 2 (U-33): like pages. At the release the next item stands in the area at
  // once; a still, inert copy of the old one lies beside it and both glide on together at the
  // finger's speed. Nothing goes blank, and the old rows do not fade out over the new ones.
  const leave = (step: 1 | -1, vx: number) => {
    const element = node();
    const from = place.current;
    const span = width() + PAGE_GAP;
    const copy = element ? stillCopy(element) : null;
    latest.current.onSwipe(step);
    const finish = () => {
      copy?.remove();
      motion.current = null;
      paint(0);
      unsize();
      setSwiping(false);
    };
    if (latest.current.reduced || !copy) {
      paint(0, 0);
      run(
        {
          duration: FADE_IN_MS,
          onFrame: (share) => {
            paint(0, share);
            if (copy) copy.style.opacity = String(1 - share);
          },
          onDone: finish,
        },
        finish,
      );
      return;
    }
    const to = -step * span;
    const flight = dragAway(
      { remaining: Math.abs(to - from), velocity: Math.abs(vx) },
      PAGE_BOUNDS,
    );
    const easing = cubicBezier(flight.x1, flight.y1, 0.6, 1);
    const glideBoth = (x: number) => {
      copy.style.transform = `translateX(${x}px)`;
      paint(x + step * span);
    };
    glideBoth(from);
    run(
      {
        duration: flight.duration,
        easing,
        onFrame: (share) => glideBoth(from + (to - from) * share),
        onDone: finish,
      },
      finish,
    );
  };
  // Spec 0116, REQ-012 (R-07): with its neighbours drawn beside it, the item and the neighbour
  // glide on together at the finger's speed and the item changes only once the neighbour stands
  // in its place. Nothing renders while they glide, so a slow redraw cannot eat their frames.
  const turn = (step: 1 | -1, vx: number) => {
    const from = place.current;
    const to = -step * (width() + PAGE_GAP);
    const arrive = () => {
      motion.current = null;
      if (arriving.current) clearTimeout(arriving.current);
      arriving.current = setTimeout(shown, ARRIVAL_WAIT_MS);
      latest.current.onSwipe(step);
    };
    const flight = dragAway(
      { remaining: Math.abs(to - from), velocity: Math.abs(vx) },
      PAGE_BOUNDS,
    );
    run(
      {
        duration: flight.duration,
        easing: cubicBezier(flight.x1, flight.y1, 0.6, 1),
        onFrame: (share) => paint(from + (to - from) * share),
        onDone: arrive,
      },
      arrive,
    );
  };
  /** The new item is drawn (or never comes): it stands in place, the neighbours go. */
  const shown = () => {
    if (arriving.current) clearTimeout(arriving.current);
    arriving.current = null;
    paint(0);
    unsize();
    setSwiping(false);
  };
  const settle = () => {
    // Swiped again while the pages still glide: the new item stands at once (spec 0034).
    const running = motion.current;
    motion.current = null;
    running?.stop();
    running?.commit?.();
    paint(0);
  };
  // A touch in a row that scrolls sideways belongs to that row (spec 0034, AC-012).
  const blocked = useSharedValue(false);
  // The handlers are made once; the functions above only reach refs, so they stay current.
  // eslint-disable-next-line react-hooks/refs -- the refs are read on touches, never in render
  const [responder] = useState(() => {
    const claims = (dx: number, dy: number) =>
      enabled.get() && !blocked.get() && claimsSwipe(dx, dy);
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: (event) => {
        blocked.set(keepsSidewaysMove(event.nativeEvent.target));
        return false;
      },
      onMoveShouldSetPanResponderCapture: (_event, gesture) => claims(gesture.dx, gesture.dy),
      onMoveShouldSetPanResponder: (_event, gesture) => claims(gesture.dx, gesture.dy),
      onPanResponderGrant: () => {
        settle();
        unsize();
        const own = node()?.offsetHeight ?? 0;
        if (latest.current.paged && own > 0) sized.current = { own, beside: new Map() };
        setSpan(width() + PAGE_GAP);
        setSwiping(true);
      },
      onPanResponderMove: (_event, gesture) => {
        const step = gesture.dx < 0 ? 1 : -1;
        // Past the first or last item it only gives a little.
        paint(allowed(step) ? gesture.dx : gesture.dx * EDGE_GIVE);
      },
      // Once sideways, the swipe is this area's: a swipe around it (the view tabs) never takes it
      // over (spec 0034, AC-014).
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_event, gesture) => {
        released.current = true;
        // The click comes right after the release, before any timer.
        setTimeout(() => {
          released.current = false;
        }, 0);
        const step = swipeStep(gesture.dx, gesture.vx);
        if (step === 0 || !allowed(step)) back();
        else if (latest.current.paged && !latest.current.reduced) turn(step, gesture.vx);
        else leave(step, gesture.vx);
      },
      onPanResponderTerminate: () => back(),
    });
  });
  useEffect(
    () => () => {
      motion.current?.stop();
      if (arriving.current) clearTimeout(arriving.current);
    },
    [],
  );
  const page = props.neighbours?.page;
  // The new item is drawn: it takes the neighbour's place in the same frame.
  useLayoutEffect(() => {
    if (arriving.current) shown();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- shown only reaches refs and a setter
  }, [page]);
  useEffect(() => {
    const element = node();
    if (!element) return;
    const swallow = (event: MouseEvent) => {
      if (!released.current) return;
      released.current = false;
      event.stopPropagation();
      event.preventDefault();
    };
    element.addEventListener('click', swallow, true);
    return () => element.removeEventListener('click', swallow, true);
  }, []);
  const neighbours = swiping && props.neighbours ? props.neighbours : null;
  return (
    <View {...responder.panHandlers} testID={props.testID} style={[WEB_PAN_Y, WEB_CLIP_X]}>
      {props.header}
      <View
        ref={content}
        testID={props.testID ? `${props.testID}-content` : undefined}
        style={props.style}
      >
        <RowExitsContext.Provider value={!swiping}>
          {props.children}
          {neighbours
            ? ([-1, 1] as const)
                .filter((step) => props.canSwipe?.(step) ?? true)
                .map((step) => (
                  <View
                    key={step}
                    ref={(element) => {
                      makeInert(element);
                      if (typeof HTMLElement !== 'undefined' && element instanceof HTMLElement)
                        besideNodes.set(step, element);
                      else besideNodes.delete(step);
                    }}
                    aria-hidden
                    pointerEvents="none"
                    testID={
                      props.testID ? `${props.testID}-${step === 1 ? 'next' : 'prev'}` : undefined
                    }
                    style={[
                      props.style,
                      {
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        right: 0,
                        transform: [{ translateX: step * span }],
                      },
                    ]}
                  >
                    {neighbours.render(step)}
                  </View>
                ))
            : null}
        </RowExitsContext.Provider>
      </View>
    </View>
  );
}

/** Until the content is laid out: about a phone's width. */
const FALLBACK_WIDTH = 390;

/** A neighbour beside the item is only a picture of it: no focus, no taps, no reader. */
function makeInert(element: unknown) {
  if (typeof HTMLElement !== 'undefined' && element instanceof HTMLElement) {
    element.setAttribute('inert', '');
  }
}

/** An inert copy of the content as it stands, laid over it, for the item leaving (U-33). */
function stillCopy(element: HTMLElement): HTMLElement | null {
  const parent = element.parentElement;
  if (!parent) return null;
  const copy = element.cloneNode(true) as HTMLElement;
  copy.setAttribute('inert', '');
  copy.setAttribute('aria-hidden', 'true');
  copy.setAttribute('data-swipe-leaving', '');
  copy.removeAttribute('data-testid');
  copy.querySelectorAll('[data-testid]').forEach((part) => part.removeAttribute('data-testid'));
  copy.querySelectorAll('[id]').forEach((part) => part.removeAttribute('id'));
  Object.assign(copy.style, {
    position: 'absolute',
    top: `${element.offsetTop}px`,
    left: `${element.offsetLeft}px`,
    width: `${element.offsetWidth}px`,
    pointerEvents: 'none',
    opacity: '1',
  });
  parent.appendChild(copy);
  return copy;
}
