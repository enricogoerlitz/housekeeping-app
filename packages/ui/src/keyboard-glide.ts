import { useLayoutEffect, useRef } from 'react';
import { Platform, type HostInstance } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { useKeyboard } from './keyboard';
import type { KeyboardState } from './keyboard-state';

/**
 * How a field docked at the bottom moves when the keyboard changes (spec 0075, Nachtrag 04.12.):
 * `hold` stays where it was drawn, `glide` moves from there to its new place, `follow` stands
 * where the layout puts it.
 *
 * On iPhone a tap into the field takes the coming keyboard's height at once (`expectKeyboard`), so
 * Safari does not push the page up; the field then jumped up and the keyboard came after it. Now
 * the field holds while the keyboard is only expected and glides up as WebKit reports it, which
 * is the start of the keyboard's movement. The keyboard going is the same movement downwards.
 */
export function keyboardGlideStep(
  before: KeyboardState,
  now: KeyboardState,
  reducedMotion: boolean,
): 'hold' | 'glide' | 'follow' {
  if (reducedMotion) return 'follow';
  if (now.expected) return 'hold';
  if (before.open !== now.open || (before.expected === true && now.open)) return 'glide';
  return 'follow';
}

/**
 * The iPhone keyboard's movement, measured in the simulator (04.12.): coming about 250 ms, fast
 * first; going it starts slowly. Going, the field must not run ahead into the keyboard, which is
 * drawn over the page.
 */
const KEYBOARD_GLIDE_MS = 250;
const RISING = 'cubic-bezier(0.38, 0.7, 0.125, 1)';
const SINKING = 'cubic-bezier(0.4, 0, 0.2, 1)';

/**
 * The ancestors that would cut the node off while it is drawn below its place (the page is already
 * as high as the area above the keyboard) show what lies outside them until the node is home.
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
  /** The shift drawn now: held, or where a glide starts. */
  shift: number;
  glide: Animation | undefined;
  reclip: (() => void) | undefined;
}

/**
 * Lets the node it is put on glide with the software keyboard instead of jumping (web only, see
 * `keyboardGlideStep`). For a floating footer such as the agent's input.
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
    reclip: undefined,
  });

  useLayoutEffect(() => {
    const element = node.current as unknown;
    if (Platform.OS !== 'web' || !(element instanceof HTMLElement)) return;
    const seen = memory.current;
    const before = seen.state;
    seen.state = keyboard;
    // Another render while it glides: the glide goes on.
    if (before === keyboard && seen.glide) return;
    // A glide caught half way goes on from where it is drawn.
    const shift = seen.glide ? drawnShift(element) : seen.shift;
    seen.glide?.cancel();
    seen.glide = undefined;
    element.style.transform = '';
    const top = element.getBoundingClientRect().top;
    const drawn = seen.top === undefined ? top : seen.top + shift;
    seen.top = top;
    const step = keyboardGlideStep(before, keyboard, reducedMotion);
    const from = Math.round(drawn - top);
    const moving = step === 'hold' || (step === 'glide' && typeof element.animate === 'function');
    if (!moving || from === 0) {
      rest(element, seen);
      return;
    }
    seen.reclip ??= unclip(element);
    // Drawn where it was; a glide starts from there, also in the frame before it runs.
    seen.shift = from;
    element.style.transform = `translateY(${from}px)`;
    // iOS draws the cursor where the layout puts the field, not where it is drawn: it stood
    // alone below or above the field while it moved (spec 0091, U-28). Hidden until it is home.
    element.style.caretColor = 'transparent';
    if (step === 'hold') return;
    const glide = element.animate(
      [{ transform: `translateY(${from}px)` }, { transform: 'translateY(0)' }],
      { duration: KEYBOARD_GLIDE_MS, easing: from > 0 ? RISING : SINKING, fill: 'forwards' },
    );
    seen.glide = glide;
    glide.onfinish = () => {
      if (seen.glide !== glide) return;
      seen.glide = undefined;
      rest(element, seen);
      glide.cancel();
    };
  });
  return node;
}

/** The vertical shift a running glide draws now. */
function drawnShift(element: HTMLElement): number {
  try {
    return new DOMMatrixReadOnly(getComputedStyle(element).transform).m42;
  } catch {
    return 0;
  }
}

function rest(element: HTMLElement, seen: GlideMemory) {
  seen.shift = 0;
  element.style.transform = '';
  element.style.caretColor = '';
  seen.reclip?.();
  seen.reclip = undefined;
}
