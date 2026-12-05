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

// Spec 0090, REQ-009: out at the finger's speed within these bounds, in over 240 ms, back 200 ms.
const OUT_BOUNDS = { min: 120, max: 220 };
const IN_MS = 240;
/** The old item leaves over this share of the width, the new one comes from this share. */
const OUT_SHARE = 0.5;
const IN_SHARE = 0.35;
const BACK_MS = 200;
/** With reduced motion the item changes by a short fade. */
const FADE_OUT_MS = 100;
const FADE_IN_MS = 150;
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
  const latest = useRef({ onSwipe: props.onSwipe, canSwipe: props.canSwipe, reduced });
  useLayoutEffect(() => {
    latest.current = { onSwipe: props.onSwipe, canSwipe: props.canSwipe, reduced };
  });
  const motion = useRef<{ stop: () => void; commit?: () => void } | null>(null);

  const place = useRef(0);
  const node = () => {
    const element = content.current as unknown;
    return typeof HTMLElement !== 'undefined' && element instanceof HTMLElement ? element : null;
  };
  const paint = (x: number, opacity = 1) => {
    place.current = x;
    const element = node();
    if (!element) return;
    element.style.transform = `translateX(${x}px)`;
    element.style.opacity = String(opacity);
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
    });
  };
  // The item changes once the content has left; then the next comes in from the other side.
  const arrive = (step: 1 | -1) => {
    latest.current.onSwipe(step);
    if (latest.current.reduced) {
      run({ duration: FADE_IN_MS, onFrame: (share) => paint(0, share) });
      return;
    }
    // From part of the way, fading in: no empty frame while the new item is drawn.
    const from = step * width() * IN_SHARE;
    paint(from, 0);
    run({
      duration: IN_MS,
      easing: ARRIVE_CURVE,
      onFrame: (share) => paint(from * (1 - share), share),
    });
  };
  const leave = (step: 1 | -1, vx: number) => {
    let done = false;
    const commit = () => {
      if (done) return;
      done = true;
      arrive(step);
    };
    const finish = () => {
      motion.current = null;
      commit();
    };
    const from = place.current;
    if (latest.current.reduced) {
      run(
        {
          duration: FADE_OUT_MS,
          onFrame: (share) => paint(from * (1 - share), 1 - share),
          onDone: finish,
        },
        commit,
      );
      return;
    }
    // Out half the width (or on from where the finger left it), fading as it goes.
    const to = -step * Math.max(Math.abs(from), width() * OUT_SHARE);
    const flight = dragAway({ remaining: Math.abs(to - from), velocity: Math.abs(vx) }, OUT_BOUNDS);
    run(
      {
        duration: flight.duration,
        easing: cubicBezier(flight.x1, flight.y1, 0.6, 1),
        onFrame: (share) => paint(from + (to - from) * share, 1 - share),
        onDone: finish,
      },
      commit,
    );
  };
  const settle = () => {
    const running = motion.current;
    motion.current = null;
    running?.stop();
    // Swiped again while the content was leaving: that item counts at once (spec 0034).
    running?.commit?.();
    // The next item stands at its place at once, under the finger again.
    (motion.current as { stop: () => void } | null)?.stop();
    motion.current = null;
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
      onPanResponderGrant: () => settle(),
      onPanResponderMove: (_event, gesture) => {
        const step = gesture.dx < 0 ? 1 : -1;
        // Past the first or last item it only gives a little.
        paint(allowed(step) ? gesture.dx : gesture.dx * EDGE_GIVE);
      },
      // Once sideways, the swipe is this area's: a swipe around it (the view tabs) never takes it
      // over (spec 0034, AC-014).
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_event, gesture) => {
        const step = swipeStep(gesture.dx, gesture.vx);
        if (step !== 0 && allowed(step)) leave(step, gesture.vx);
        else back();
      },
      onPanResponderTerminate: () => back(),
    });
  });
  useEffect(
    () => () => {
      motion.current?.stop();
    },
    [],
  );
  return (
    <View {...responder.panHandlers} testID={props.testID} style={[WEB_PAN_Y, WEB_CLIP_X]}>
      <View
        ref={content}
        testID={props.testID ? `${props.testID}-content` : undefined}
        style={props.style}
      >
        {props.children}
      </View>
    </View>
  );
}

/** Until the content is laid out: about a phone's width. */
const FALLBACK_WIDTH = 390;
