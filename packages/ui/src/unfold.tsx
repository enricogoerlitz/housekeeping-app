import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { View, type HostInstance } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { cubicBezier, glide } from './glide';

// Spec 0090, REQ-015 (U-31): what folds open in place (a calendar under "Anderes Datum …", the
// text of an ⓘ) glides open and closed: its height, the gap above it and its opacity move
// together, so what stands below slides along instead of jumping.
const OPEN_MS = 260;
const CLOSE_MS = 200;
const CURVE = cubicBezier(0.32, 0.72, 0, 1);

let unfolding = 0;
/** True while something folds open or closed: the window it stands in grows by itself then. */
export function isUnfolding(): boolean {
  return unfolding > 0;
}

interface Look {
  height: number;
  /** Margin above, against the gap of the stack it stands in. */
  lift: number;
  opacity: number;
}

function paint(node: HTMLElement, look: Look | null) {
  node.style.height = look ? `${look.height}px` : '';
  node.style.marginTop = look ? `${look.lift}px` : '';
  node.style.opacity = look ? String(look.opacity) : '';
  node.style.overflow = look ? 'hidden' : '';
}

/** The gap between this node and what stands above it, while it has no height of its own. */
function gapAbove(node: HTMLElement): number {
  const above = node.previousElementSibling;
  if (!above) return 0;
  return Math.max(0, node.getBoundingClientRect().top - above.getBoundingClientRect().bottom);
}

/**
 * Shows `children` while `open`, gliding them open and closed. Folded it takes no room and no gap.
 */
export function Unfold(props: {
  open: boolean;
  children: ReactNode;
  testID?: string;
  /** Mounts folded and glides open at once: a row that comes back into a list that stands. */
  arrive?: boolean;
  /** Once it has folded shut (spec 0116, REQ-013: a deleted comment then leaves its list). */
  onClosed?: () => void;
}) {
  const reduced = useReducedMotion();
  const [armed, setArmed] = useState(!props.arrive);
  // One tick after mounting, so the folded first frame is painted before it opens.
  useEffect(() => {
    if (armed) return;
    queueMicrotask(() => setArmed(true));
  }, [armed]);
  const open = props.open && armed;
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);
  const outer = useRef<HostInstance>(null);
  const inner = useRef<HostInstance>(null);
  const first = useRef(true);
  const look = useRef<Look | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const onClosed = useRef(props.onClosed);
  useLayoutEffect(() => {
    onClosed.current = props.onClosed;
  });
  const gone = () => {
    setShown(false);
    onClosed.current?.();
  };
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return undefined;
    }
    const node = outer.current as unknown;
    const content = inner.current as unknown;
    stop.current?.();
    const web =
      typeof HTMLElement !== 'undefined' &&
      node instanceof HTMLElement &&
      content instanceof HTMLElement;
    if (!web) {
      if (open) return undefined;
      // No element to glide: it goes on the next frame.
      return glide({ duration: 0, onFrame: () => undefined, onDone: gone });
    }
    if (!look.current) {
      // Starting from rest: folded (opening) or as it stands (closing). Closing, it never goes
      // flat to be measured: Safari would pull a page scrolled to its end up at once (spec 0116,
      // REQ-013, V-37). Its gap does not depend on its own height.
      if (open) paint(node, { height: 0, lift: 0, opacity: 0 });
      const gap = gapAbove(node);
      look.current = open
        ? { height: 0, lift: -gap, opacity: 0 }
        : { height: content.offsetHeight, lift: 0, opacity: 1 };
      paint(node, look.current);
    }
    const from = look.current;
    paint(node, { ...from, lift: 0 });
    const gap = gapAbove(node);
    const to: Look = open
      ? { height: content.offsetHeight, lift: 0, opacity: 1 }
      : { height: 0, lift: -gap, opacity: 0 };
    paint(node, from);
    const move = !reduced;
    unfolding += 1;
    let counted = true;
    const done = () => {
      if (counted) unfolding -= 1;
      counted = false;
    };
    const halt = glide({
      duration: open ? OPEN_MS : CLOSE_MS,
      easing: CURVE,
      onFrame: (share) => {
        const next: Look = {
          height: move ? from.height + (to.height - from.height) * share : to.height,
          lift: move ? from.lift + (to.lift - from.lift) * share : to.lift,
          opacity: from.opacity + (to.opacity - from.opacity) * share,
        };
        look.current = next;
        paint(node, next);
      },
      onDone: () => {
        done();
        look.current = null;
        stop.current = null;
        if (open) paint(node, null);
        else gone();
      },
    });
    stop.current = () => {
      halt();
      done();
    };
    return undefined;
  }, [open, reduced]);
  useLayoutEffect(
    () => () => {
      stop.current?.();
    },
    [],
  );
  if (!shown) return null;
  return (
    <View ref={outer} testID={props.testID}>
      <View ref={inner}>{props.children}</View>
    </View>
  );
}
