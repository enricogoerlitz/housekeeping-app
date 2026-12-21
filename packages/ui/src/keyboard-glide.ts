import { useEffect, useLayoutEffect, useRef } from 'react';
import { Platform, type HostInstance } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { cubicBezier } from './glide';
import { onKeyboardLayout, useKeyboard } from './keyboard';
import type { KeyboardState } from './keyboard-state';

/** A glide's timing: its CSS easing and the same curve as a function, for the wall clock. */
interface Timing {
  duration: number;
  curve: readonly [number, number, number, number];
}

const css = (timing: Timing) => `cubic-bezier(${timing.curve.join(', ')})`;

/**
 * The iPhone keyboard's movement, measured frame by frame in the simulator (spec 0175, 21.12.):
 * rising it takes about 350 ms, fast first and slowly settling; going about 120 ms. WebKit draws
 * no frame between the tap and the report of the keyboard, so the field waits for the report; the
 * keyboard rises about 20 ms after it. Going, it starts about 36 ms after the field lost the
 * cursor (installed about 44 ms), while WebKit often draws nothing: the glide runs by the clock
 * from then, not from the first frame drawn. Other changes of the keyboard (its height changing
 * while it stays) take 250 ms.
 */
const RISE: Timing = { duration: 350, curve: [0.25, 0.9, 0.3, 1] };
const RISE_AFTER_REPORT_MS = 20;
const SINK: Timing = { duration: 120, curve: [0.1, 0.1, 0.65, 1] };
const sinkAfterLeavingMs = () => (installed() ? 44 : 36);
const OTHER_RISING: Timing = { duration: 250, curve: [0.38, 0.7, 0.125, 1] };
const OTHER_SINKING: Timing = { duration: 250, curve: [0.4, 0, 0.2, 1] };
/** The rest of a glide whose place moved while it ran (the tab bar back): CSS `ease-out`. */
const EASE_OUT: readonly [number, number, number, number] = [0, 0, 0.58, 1];

/** The app from the home screen (`standalone` is Safari's own property). */
function installed(): boolean {
  return (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** The room marked `data-keyboard-room` on `nodes`. */
function marked(nodes: (Element | null)[]): number {
  return nodes.reduce((sum, node) => {
    const room = Number(node?.getAttribute('data-keyboard-room'));
    return Number.isFinite(room) ? sum + room : sum;
  }, 0);
}

/** The room marked inside the node: the agent input's edge below, missing while it is marked. */
function roomInside(element: HTMLElement): number {
  return marked([...element.querySelectorAll('[data-keyboard-room]')]);
}

/**
 * The room inside the node that gives way to the keyboard (`data-keyboard-hides`, the agent
 * input's edge below): it goes and comes in the same task as the page height, so the field moves
 * within the node then (spec 0168, TS-15).
 */
function givingWay(element: HTMLElement): number {
  let room = 0;
  for (const node of element.querySelectorAll<HTMLElement>('[data-keyboard-hides]')) {
    // Beside the field (the list's basket, spec 0175, AC-005) it gives width, not height.
    const parent = node.parentElement;
    if (parent && getComputedStyle(parent).flexDirection.startsWith('row')) continue;
    room += node.offsetHeight;
  }
  return room;
}

/**
 * The room that comes back only once the app has rendered for the closed keyboard, each part
 * marked `data-keyboard-room`: room below the page (by the page around the node) and an edge
 * below the field (inside the node, the agent input's): the field sinks straight to where it
 * stands then, not first to the bottom and then up again (spec 0117, REQ-011). The tab bar's room
 * comes back with the page height (spec 0168, AC-002).
 */
function comingRoom(element: HTMLElement, now: KeyboardState): number {
  if (now.open) return 0;
  return marked([element.closest('[data-keyboard-room]')]) + roomInside(element);
}

/**
 * The ancestors that would cut the node off while it is drawn away from its place show what lies
 * outside them until the node is home.
 */
function unclip(element: HTMLElement): () => void {
  const opened: { node: HTMLElement; overflow: string }[] = [];
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    if (parent === document.body || parent.id === 'root') break;
    if (getComputedStyle(parent).overflowY === 'visible') continue;
    opened.push({ node: parent, overflow: parent.style.overflow });
    parent.style.overflow = 'visible';
  }
  return () => {
    for (const { node, overflow } of opened) node.style.overflow = overflow;
  };
}

interface Motion {
  from: number;
  target: number;
  startedAt: number;
  duration: number;
  ease: (t: number) => number;
  /** It runs with the keyboard going (spec 0117, REQ-011). */
  going: boolean;
}

/** How far the motion is at `now` (0..1). */
function progress(motion: Motion, now: number): number {
  return motion.ease(Math.min(1, Math.max(0, (now - motion.startedAt) / motion.duration)));
}

interface GlideMemory {
  state: KeyboardState;
  /**
   * Where the layout put the node's bottom edge last time, without the shift. The bottom, not the
   * top: the footer stands on the bottom and grows upwards when something above the field comes
   * back with the render (the FAB on the list), which is no movement of the field (spec 0168,
   * TS-01).
   */
  bottom: number | undefined;
  /** The shift it stands with when no glide runs. */
  shift: number;
  glide: Animation | undefined;
  /**
   * The running glide by the wall clock: WebKit may draw no frame for 70 ms around the keyboard,
   * and the glide's own time stands still then while the keyboard moves on (spec 0175).
   */
  motion: Motion | undefined;
  /** The room missing inside the node last time (`roomInside` less `givingWay`). */
  inside: number | undefined;
  reclip: (() => void) | undefined;
}

/** The vertical shift in the node's box now: that of the last frame WebKit drew. */
function shiftInBox(element: HTMLElement, seen: GlideMemory): number {
  if (!seen.glide) return seen.shift;
  try {
    return new DOMMatrixReadOnly(getComputedStyle(element).transform).m42;
  } catch {
    return seen.shift;
  }
}

/** The vertical shift a running glide stands at now by the wall clock (spec 0175). */
function clockShift(seen: GlideMemory, now: number): number {
  const motion = seen.glide ? seen.motion : undefined;
  if (!motion) return seen.shift;
  return motion.from + (motion.target - motion.from) * progress(motion, now);
}

function rest(element: HTMLElement, seen: GlideMemory) {
  seen.shift = 0;
  element.style.transform = '';
  element.style.caretColor = '';
  seen.reclip?.();
  seen.reclip = undefined;
}

/**
 * Puts the node for the keyboard `now`: from where it is drawn it glides to its place in the
 * layout. Called as the page takes a keyboard state (before the app renders, spec 0091, N-11, U-28)
 * and after each render (the tab bar coming or going moves the layout once more). A keyboard only
 * expected (the tap, before WebKit reports it) leaves the page as it is: WebKit draws nothing until
 * the report, so a lift with the tap showed as a jump ahead of the keyboard (spec 0175, AC-001).
 */
function place(element: HTMLElement, seen: GlideMemory, now: KeyboardState, reduced: boolean) {
  const before = seen.state;
  seen.state = now;
  const clock = performance.now();
  const box = element.getBoundingClientRect();
  const bottom = box.bottom - shiftInBox(element, seen);
  const moved = seen.bottom !== undefined && Math.round(bottom) !== Math.round(seen.bottom);
  const drawn = (seen.bottom ?? bottom) + clockShift(seen, clock);
  // Spec 0168, AC-008 (TS-08): room inside the node came back (or went) with the render: the field
  // in it moved within the node, whose bottom stays. Drawn on from where the field stands.
  const inside = roomInside(element) - givingWay(element);
  const roomBack = (seen.inside ?? inside) - inside;
  seen.inside = inside;
  seen.bottom = bottom;
  // Nothing new: a glide goes on. Resting, a change of its own (the field grew a line) is followed
  // at once; only the keyboard makes it glide.
  if (before === now && roomBack === 0 && (!moved || (!seen.glide && seen.shift === 0))) return;
  // The keyboard going, the tab bar came back while the field still sinks: on to the same place
  // in the time left, without starting over slowly.
  const motion = seen.glide ? seen.motion : undefined;
  const leftOfLeave = motion?.going ? motion.duration - (clock - motion.startedAt) : 0;
  seen.glide?.cancel();
  seen.glide = undefined;
  seen.motion = undefined;
  const room = comingRoom(element, now);
  if (reduced && room === 0) {
    rest(element, seen);
    return;
  }
  const target = Math.round(-room);
  const from = Math.round(drawn - bottom + roomBack);
  if (reduced || from === target || typeof element.animate !== 'function') {
    if (target === 0) rest(element, seen);
    else {
      seen.shift = target;
      element.style.transform = `translateY(${target}px)`;
    }
    return;
  }
  seen.reclip ??= unclip(element);
  // Drawn where it was, also in the frame before the glide runs.
  seen.shift = from;
  element.style.transform = `translateY(${from}px)`;
  // iOS draws the cursor where the layout puts the field, not where it is drawn: it stood
  // alone below or above the field while it moved (spec 0091, U-28). Hidden until it is home.
  element.style.caretColor = 'transparent';
  const going = !now.open && (before.open || leftOfLeave > 0);
  const reported = now.open && (!before.open || before.expected === true);
  const timing: Timing =
    leftOfLeave > 0
      ? { duration: leftOfLeave, curve: EASE_OUT }
      : going
        ? SINK
        : target < from
          ? reported
            ? RISE
            : OTHER_RISING
          : OTHER_SINKING;
  const glide = element.animate(
    [{ transform: `translateY(${from}px)` }, { transform: `translateY(${target}px)` }],
    {
      duration: timing.duration,
      easing: leftOfLeave > 0 ? 'ease-out' : css(timing),
      fill: 'forwards',
    },
  );
  // Started by the clock, not by the next frame WebKit draws: the keyboard does not wait for it
  // either (spec 0175, AC-002, AC-003). Until then it is drawn where it was.
  const startedAt =
    timing === RISE
      ? clock + RISE_AFTER_REPORT_MS
      : timing === SINK
        ? clock + sinkAfterLeavingMs()
        : clock;
  glide.startTime = startedAt;
  seen.glide = glide;
  seen.motion = {
    from,
    target,
    startedAt,
    duration: timing.duration,
    ease: cubicBezier(...timing.curve),
    going,
  };
  glide.onfinish = () => {
    if (seen.glide !== glide) return;
    seen.glide = undefined;
    seen.motion = undefined;
    if (target === 0) rest(element, seen);
    else {
      seen.shift = target;
      element.style.transform = `translateY(${target}px)`;
    }
    glide.cancel();
  };
}

/**
 * Lets the node it is put on glide with the software keyboard instead of jumping (web only). For a
 * floating footer such as the agent's input or "Was fehlt?".
 */
export function useKeyboardGlide() {
  const node = useRef<HostInstance | null>(null);
  const keyboard = useKeyboard();
  const reducedMotion = useReducedMotion();
  const memory = useRef<GlideMemory>({
    state: keyboard,
    bottom: undefined,
    shift: 0,
    glide: undefined,
    motion: undefined,
    inside: undefined,
    reclip: undefined,
  });

  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    return onKeyboardLayout((next) => {
      const element = node.current as unknown;
      if (element instanceof HTMLElement) place(element, memory.current, next, reducedMotion);
    });
  }, [reducedMotion]);

  useLayoutEffect(() => {
    const element = node.current as unknown;
    if (Platform.OS !== 'web' || !(element instanceof HTMLElement)) return;
    place(element, memory.current, keyboard, reducedMotion);
  });
  return node;
}
