import { useEffect, useLayoutEffect, useRef } from 'react';
import { Platform, type HostInstance } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { onKeyboardLayout, useKeyboard } from './keyboard';
import { startNextFrame } from './next-frame';
import type { KeyboardState } from './keyboard-state';

/**
 * The iPhone keyboard's movement, measured in the simulator (04.12.): coming about 250 ms, fast
 * first; going it starts slowly. Going, the field must not run ahead into the keyboard, which is
 * drawn over the page.
 */
const KEYBOARD_GLIDE_MS = 250;
const RISING = 'cubic-bezier(0.38, 0.7, 0.125, 1)';
const SINKING = 'cubic-bezier(0.4, 0, 0.2, 1)';
/**
 * Rising with the tap, before WebKit reports the keyboard: it starts a few frames after the tap,
 * so the field rises evenly instead of running ahead of it (simulator, 05.12.).
 */
const LIFT = { duration: 300, easing: 'cubic-bezier(0.25, 0.1, 0.25, 1)' } as const;
/**
 * Going (the field lost the cursor): the keyboard sinks in about 125 ms, slow at both ends
 * (simulator frames, 10.12.). Safari shows the page with its new height only about 60 ms after
 * the tap, with the next frame but one: a glide started at once had run half its time unseen
 * there and jumped, one held for a frame started late and the list showed between field and
 * keyboard. Held until then, it catches up with the keyboard in the time left (spec 0117,
 * REQ-011).
 */
const LEAVE = { duration: 100, easing: 'ease-out' } as const;

/**
 * The room that comes back only once the app has rendered for the closed keyboard, each part
 * marked `data-keyboard-room`: the tab bar below the page (by the page around the node) and an
 * edge below the field (inside the node, the agent input's): the field sinks straight to where it
 * stands then, not first to the bottom and then up again (spec 0117, REQ-011).
 */
function comingRoom(element: HTMLElement, now: KeyboardState): number {
  if (now.open) return 0;
  const marked = [
    element.closest('[data-keyboard-room]'),
    ...element.querySelectorAll('[data-keyboard-room]'),
  ];
  return marked.reduce((sum, node) => {
    const room = Number(node?.getAttribute('data-keyboard-room'));
    return Number.isFinite(room) ? sum + room : sum;
  }, 0);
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

interface GlideMemory {
  state: KeyboardState;
  /** Where the layout put the node last time, without the shift. */
  top: number | undefined;
  /** The shift it stands with when no glide runs. */
  shift: number;
  glide: Animation | undefined;
  /** The glide runs with the keyboard going (spec 0117, REQ-011). */
  leaving: boolean;
  reclip: (() => void) | undefined;
}

/** The vertical shift a running glide draws now. */
function drawnShift(element: HTMLElement, seen: GlideMemory): number {
  if (!seen.glide) return seen.shift;
  try {
    return new DOMMatrixReadOnly(getComputedStyle(element).transform).m42;
  } catch {
    return seen.shift;
  }
}

function rest(element: HTMLElement, seen: GlideMemory) {
  seen.shift = 0;
  element.style.transform = '';
  element.style.caretColor = '';
  seen.reclip?.();
  seen.reclip = undefined;
}

/**
 * Where the node should stand for `now`, relative to its layout: on a keyboard only expected (the
 * tap, before WebKit reports it and the page gets shorter) it rises onto it already (spec 0091,
 * N-12); otherwise the layout is right.
 */
function wanted(now: KeyboardState, bottom: number): number {
  if (!now.open || !now.expected) return 0;
  const window = document.documentElement.clientHeight || globalThis.innerHeight;
  return -Math.max(0, now.inset - (window - bottom));
}

/**
 * Puts the node for the keyboard `now`: from where it is drawn it glides to its place, starting at
 * once. Called as the page takes a keyboard state (before the app renders, spec 0091, N-11, U-28)
 * and after each render (the tab bar coming or going moves the layout once more).
 */
function place(element: HTMLElement, seen: GlideMemory, now: KeyboardState, reduced: boolean) {
  const before = seen.state;
  seen.state = now;
  const shift = drawnShift(element, seen);
  const box = element.getBoundingClientRect();
  const top = box.top - shift;
  const moved = seen.top !== undefined && Math.round(top) !== Math.round(seen.top);
  const drawn = (seen.top ?? top) + shift;
  seen.top = top;
  // Nothing new: a glide goes on, a lift stays. Resting, a change of its own (the field grew a
  // line) is followed at once; only the keyboard makes it glide.
  if (before === now && (!moved || (!seen.glide && seen.shift === 0))) return;
  // The keyboard going, the tab bar came back while the field still sinks: on to the same place
  // in the time left, without starting over slowly.
  const leftOfLeave =
    seen.leaving && seen.glide ? LEAVE.duration - Number(seen.glide.currentTime ?? 0) : 0;
  seen.glide?.cancel();
  seen.glide = undefined;
  seen.leaving = false;
  const room = comingRoom(element, now);
  if (reduced && room === 0) {
    rest(element, seen);
    return;
  }
  const target = Math.round((reduced ? 0 : wanted(now, box.bottom - shift)) - room);
  const from = Math.round(drawn - top);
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
  const glide = element.animate(
    [{ transform: `translateY(${from}px)` }, { transform: `translateY(${target}px)` }],
    now.expected === true && target < from
      ? { ...LIFT, fill: 'forwards' }
      : leftOfLeave > 0
        ? { duration: leftOfLeave, easing: 'ease-out', fill: 'forwards' }
        : going
          ? { ...LEAVE, fill: 'forwards' }
          : {
              duration: KEYBOARD_GLIDE_MS,
              easing: target < from ? RISING : SINKING,
              fill: 'forwards',
            },
  );
  seen.glide = glide;
  seen.leaving = going;
  if (leftOfLeave <= 0) startNextFrame(glide, going ? 2 : 1);
  glide.onfinish = () => {
    if (seen.glide !== glide) return;
    seen.glide = undefined;
    seen.leaving = false;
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
    top: undefined,
    shift: 0,
    glide: undefined,
    leaving: false,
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
