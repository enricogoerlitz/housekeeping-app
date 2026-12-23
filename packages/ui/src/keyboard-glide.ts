import { useEffect, useLayoutEffect, useRef } from 'react';
import { Platform, type HostInstance } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { EASE_OUT, installedApp as installed } from './dom-input';
import { cubicBezier } from './glide';
import {
  keyboardMotion,
  measureWithKeyboard,
  onKeyboardLayout,
  onKeyboardRetimed,
  useKeyboard,
} from './keyboard';
import {
  KEYBOARD_RISE,
  KEYBOARD_SINK,
  motionAnimation,
  riseAfterReport,
  sinkDelay,
  type KeyboardMotion,
  type MotionTiming,
} from './keyboard-motion';
import type { KeyboardState } from './keyboard-state';

/**
 * The iPhone keyboard's movement (`keyboard-motion.ts`, measured in spec 0175): rising about
 * 350 ms, going about 120 ms from 36 ms (installed 44 ms) after the field lost the cursor. Spec
 * 0179: rising after a tap whose keyboard was measured before, the field's glide is made in the
 * tap and held until the keyboard starts, so it runs on the compositor while WebKit draws nothing;
 * the page takes the keyboard only once it has arrived. Other changes of the keyboard (its height
 * changing while it stays) take 250 ms.
 */
const OTHER_RISING: MotionTiming = { duration: 250, curve: [0.38, 0.7, 0.125, 1] };
const OTHER_SINKING: MotionTiming = { duration: 250, curve: [0.4, 0, 0.2, 1] };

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
  /** The keyboard a glide was made for ahead of its report (spec 0179, AC-008). */
  ahead: KeyboardMotion | undefined;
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
  // Spec 0179, AC-008: a tap into the field brings a keyboard whose height and delay are known:
  // the glide is made now, held until the keyboard starts, to where the page will put the field
  // once it has arrived. Made at the report it started 30–50 ms late and jumped (lab 22.12.).
  const engine = keyboardMotion();
  if (!now.expected) seen.ahead = undefined;
  // Made ahead, it goes on whatever renders meanwhile: the page keeps its height until the keyboard
  // has arrived. A render taken as a move glided it back down under the keyboard (simulator).
  else if (seen.ahead !== undefined && seen.ahead === engine) return;
  if (
    now.expected &&
    engine?.rising &&
    !reduced &&
    element.contains(document.activeElement) &&
    typeof element.animate === 'function'
  ) {
    riseAhead(element, seen, now, engine, clock);
    return;
  }
  // Nothing new: a glide goes on. Resting, a change of its own (the field grew a line) is followed
  // at once; only the keyboard makes it glide.
  if (before === now && roomBack === 0 && (!moved || (!seen.glide && seen.shift === 0))) return;
  // The keyboard going, the tab bar came back while the field still sinks: on to the same place
  // in the time left, without starting over slowly.
  const running = seen.glide ? seen.motion : undefined;
  const leftOfLeave = running?.going ? running.duration - (clock - running.startedAt) : 0;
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
  // Started by the clock, not by the next frame WebKit draws: the keyboard does not wait for it
  // either (spec 0175, AC-002, AC-003). Until then it is drawn where it was, held by a keyframe:
  // with a start time in the future WebKit drew it without its shift (spec 0179).
  const motion: KeyboardMotion =
    leftOfLeave > 0
      ? { rising: false, start: clock, duration: leftOfLeave, curve: EASE_OUT }
      : going
        ? engine && !engine.rising
          ? engine
          : { rising: false, start: clock + sinkDelay(installed()), ...KEYBOARD_SINK }
        : target < from && reported
          ? engine?.rising
            ? engine
            : { rising: true, start: clock + riseAfterReport(installed()), ...KEYBOARD_RISE }
          : {
              rising: target < from,
              start: clock,
              ...(target < from ? OTHER_RISING : OTHER_SINKING),
            };
  const { keyframes, options, track } = motionAnimation(from, target, motion, clock);
  const glide = element.animate(keyframes, options);
  seen.glide = glide;
  seen.motion = {
    from: track.from,
    target,
    get startedAt() {
      return track.start;
    },
    duration: track.duration,
    ease: cubicBezier(...track.curve),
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
 * Spec 0179, AC-008: the field rises with a keyboard not reported yet, from the tap on. The page
 * keeps its height until the keyboard has arrived (`keyboard.web.ts`), so nothing clips the field
 * and nothing is cut below it; then the page takes the keyboard and the field stands where it
 * glided to.
 */
function riseAhead(
  element: HTMLElement,
  seen: GlideMemory,
  now: KeyboardState,
  engine: KeyboardMotion,
  clock: number,
) {
  const top = element.getBoundingClientRect().top - shiftInBox(element, seen);
  const ahead = measureWithKeyboard(
    { ...now, expected: false },
    () => element.getBoundingClientRect().top - shiftInBox(element, seen),
  );
  const target = Math.round(ahead - top);
  seen.ahead = engine;
  if (target >= 0) return;
  glideAhead(element, seen, target, engine, clock);
}

/** The glide to `target` (measured at the tap) along the engine's predicted rise. */
function glideAhead(
  element: HTMLElement,
  seen: GlideMemory,
  target: number,
  engine: KeyboardMotion,
  clock: number,
) {
  seen.glide?.cancel();
  seen.reclip ??= unclip(element);
  const { keyframes, options, track } = motionAnimation(0, target, engine, clock);
  element.style.caretColor = 'transparent';
  const glide = element.animate(keyframes, options);
  seen.glide = glide;
  seen.shift = 0;
  seen.motion = {
    from: track.from,
    target,
    get startedAt() {
      return track.start;
    },
    duration: track.duration,
    ease: cubicBezier(...track.curve),
    going: false,
  };
  glide.onfinish = () => {
    if (seen.glide !== glide) return;
    seen.glide = undefined;
    seen.motion = undefined;
    seen.shift = target;
    element.style.transform = `translateY(${target}px)`;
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
    ahead: undefined,
  });

  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    return onKeyboardLayout((next) => {
      const element = node.current as unknown;
      if (element instanceof HTMLElement) place(element, memory.current, next, reducedMotion);
    });
  }, [reducedMotion]);

  // Spec 0207, REQ-001 (T13-01): the keyboard came before its prediction; a glide still held for
  // it starts with the keyboard instead (from its place: a held glide has not moved yet).
  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    return onKeyboardRetimed(() => {
      const element = node.current as unknown;
      const seen = memory.current;
      const engine = keyboardMotion();
      const target = seen.motion?.target;
      if (!(element instanceof HTMLElement) || !seen.ahead || !seen.glide || !engine?.rising) {
        return;
      }
      if (target === undefined || seen.motion?.going) return;
      // The target measured at the tap still holds: laid out with the keyboard again while it is
      // reported, Safari would scroll the page for a frame.
      seen.ahead = engine;
      glideAhead(element, seen, target, engine, performance.now());
    });
  }, []);

  useLayoutEffect(() => {
    const element = node.current as unknown;
    if (Platform.OS !== 'web' || !(element instanceof HTMLElement)) return;
    place(element, memory.current, keyboard, reducedMotion);
  });
  // Spec 0184, AC-011 (C10-04): gone while it is drawn away (back from the agent's chat with the
  // keyboard up), it stops and gives its ancestors their clip back; whether a removed node still
  // finishes its animation is up to the browser.
  useEffect(
    () => () => {
      const seen = memory.current;
      seen.glide?.cancel();
      seen.glide = undefined;
      seen.motion = undefined;
      seen.reclip?.();
      seen.reclip = undefined;
    },
    [],
  );
  return node;
}
