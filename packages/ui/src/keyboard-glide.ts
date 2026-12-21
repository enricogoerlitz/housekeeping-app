import { useEffect, useLayoutEffect, useRef } from 'react';
import { Platform, type HostInstance } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { onKeyboardLayout, useKeyboard } from './keyboard';
import { keyboardAskedRecently } from './keyboard-proxy';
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
  /** The glide runs with the keyboard going (spec 0117, REQ-011). */
  leaving: boolean;
  /** The room missing inside the node last time (`roomInside` less `givingWay`). */
  inside: number | undefined;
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
 * The app from the home screen (`standalone` is Safari's own property). There WebKit starts the
 * keyboard about two frames after the tap: the lift ran ahead of it and left a gap below the field;
 * waiting for the report instead, the keyboard covered the field for two frames (spec 0168, TS-15).
 */
function installed(): boolean {
  return (navigator as Navigator & { standalone?: boolean }).standalone === true;
}
/** How long the lift waits for the keyboard in the installed app (`installed`). */
const INSTALLED_LIFT_DELAY_MS = 60;

/**
 * Where the node should stand for `now`, relative to its layout: on a keyboard only expected (the
 * tap, before WebKit reports it and the page gets shorter) it rises onto it already (spec 0091,
 * N-12); otherwise the layout is right.
 */
function wanted(now: KeyboardState, element: HTMLElement, bottom: number): number {
  if (!now.open || !now.expected) return 0;
  // Spec 0167, REQ-013: the keyboard was asked for a window that opens now (`openKeyboardNow`), not
  // for this node's field: rising, it floated over the window sliding in (TF-18).
  if (keyboardAskedRecently() && !element.contains(document.activeElement)) return 0;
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
  const bottom = box.bottom - shift;
  const moved = seen.bottom !== undefined && Math.round(bottom) !== Math.round(seen.bottom);
  const drawn = (seen.bottom ?? bottom) + shift;
  // Spec 0168, AC-008 (TS-08): room inside the node came back (or went) with the render: the field
  // in it moved within the node, whose bottom stays. Drawn on from where the field stands.
  const inside = roomInside(element) - givingWay(element);
  const roomBack = (seen.inside ?? inside) - inside;
  seen.inside = inside;
  seen.bottom = bottom;
  // Nothing new: a glide goes on, a lift stays. Resting, a change of its own (the field grew a
  // line) is followed at once; only the keyboard makes it glide.
  if (before === now && roomBack === 0 && (!moved || (!seen.glide && seen.shift === 0))) return;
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
  const target = Math.round((reduced ? 0 : wanted(now, element, box.bottom - shift)) - room);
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
  const glide = element.animate(
    [{ transform: `translateY(${from}px)` }, { transform: `translateY(${target}px)` }],
    now.expected === true && target < from
      ? { ...LIFT, delay: installed() ? INSTALLED_LIFT_DELAY_MS : 0, fill: 'both' }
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
    bottom: undefined,
    shift: 0,
    glide: undefined,
    leaving: false,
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
