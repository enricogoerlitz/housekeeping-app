import { NO_KEYBOARD, type KeyboardState } from './keyboard-state';
import type { KeyboardMotion } from './keyboard-motion';

/** The software keyboard (spec 0032). The app ships as a PWA; natively it reports none. */
export function useKeyboard(): KeyboardState {
  return NO_KEYBOARD;
}

/** A tap asked for the keyboard (spec 0044, decision 4); natively there is nothing to prepare. */
export function expectKeyboard(_ms: number): void {
  return undefined;
}

/** A window closed while the keyboard was open (web only, B-03). */
export function keyboardLeaving(_drawFirst = false): void {
  return undefined;
}

/** The app sends the keyboard away (spec 0185, REQ-002); natively the field lets go at once. */
export function keyboardAwayFirst(then?: () => void): void {
  then?.();
}

/** The page took a new keyboard state (web only, spec 0091); natively nothing to follow. */
export function onKeyboardLayout(_listener: (next: KeyboardState) => void): () => void {
  return () => undefined;
}

/** A predicted rise moved to the keyboard's report (web only, spec 0207); natively none. */
export function onKeyboardRetimed(_listener: () => void): () => void {
  return () => undefined;
}

/** A held ride starts with an earlier reported keyboard (web only, spec 0217); natively none. */
export function startsWithKeyboard(_animation: Animation, _hold: number): () => void {
  return () => undefined;
}

/** Runs once the keyboard has gone (web only, spec 0217); natively at once. */
export function afterKeyboardGone(then: () => void): void {
  then();
}

/** Where a field stands (web only: see `keyboard.web.ts`). */
export function fieldBox(field: HTMLElement): DOMRect {
  return field.getBoundingClientRect();
}

/** The field the keyboard is up for (web only, spec 0184); natively none is tracked. */
export function typedField(): HTMLElement | null {
  return null;
}

/** The keyboard's movement (web only, spec 0179); natively there is none to follow. */
export function keyboardMotion(): KeyboardMotion | undefined {
  return undefined;
}

/** The layout a keyboard will give (web only, spec 0179); natively the layout as it is. */
export function measureWithKeyboard<T>(_next: KeyboardState, measure: () => T): T {
  return measure();
}
