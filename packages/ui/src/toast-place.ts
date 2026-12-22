import type { Band } from './scroll-reveal';

/**
 * How far above the bottom edge the toast stands (spec 0033, REQ-009): at `bottom`, unless that
 * would put it on one of the page's buttons that ask to stay clear; then above the highest of
 * them, but never higher than the middle of the screen.
 */
export function toastBottom(input: {
  bottom: number;
  windowHeight: number;
  toastHeight: number;
  gap: number;
  /** Rectangles in window coordinates. */
  obstacles: readonly Band[];
}): number {
  const { bottom, windowHeight, toastHeight, gap } = input;
  let result = bottom;
  // Clearing one obstacle can bring the toast onto the next one above it.
  for (let round = 0; round < input.obstacles.length; round += 1) {
    const top = windowHeight - result - toastHeight;
    const below = windowHeight - result;
    const hit = input.obstacles.filter(
      (box) => box.top < below && box.bottom > top && box.top < windowHeight,
    );
    if (hit.length === 0) break;
    result = windowHeight - Math.min(...hit.map((box) => box.top)) + gap;
  }
  return result > windowHeight / 2 ? bottom : result;
}

export interface Box extends Band {
  left: number;
  right: number;
}

const overlaps = (a: Box, b: Box) =>
  a.top < b.bottom && b.top < a.bottom && a.left < b.right && b.left < a.right;

/**
 * Which edge the toast stands at (spec 0033, REQ-009, decision 12): at its place `bottom` above
 * the bottom edge while that covers nothing to press; else `top` below the top edge. Spec 0180,
 * REQ-012 (E8-12, S8-15): also when the head's buttons are there, as with the keyboard (spec 0178):
 * the next row's ↩ or basket is wanted sooner than "Zur Liste". Centred horizontally.
 */
export function toastEdge(input: {
  windowWidth: number;
  windowHeight: number;
  toastWidth: number;
  toastHeight: number;
  bottom: number;
  top: number;
  /** Everything to press on screen, in window coordinates. */
  pressable: readonly Box[];
}): { bottom: number } | { top: number } {
  const left = (input.windowWidth - input.toastWidth) / 2;
  const at = (top: number): Box => ({
    top,
    bottom: top + input.toastHeight,
    left,
    right: left + input.toastWidth,
  });
  const free = (box: Box) => !input.pressable.some((other) => overlaps(box, other));
  return free(at(input.windowHeight - input.bottom - input.toastHeight))
    ? { bottom: input.bottom }
    : { top: input.top };
}

/**
 * What stays free while the keyboard is open (review 03.12.): the field with the cursor, grown to the
 * top of a bar kept clear (`useToastAvoid`) that holds it, e.g. "Nachricht bearbeiten" above the
 * agent's field.
 */
export function keptFree(field: Band | undefined, avoided: readonly Band[]): Band | undefined {
  if (!field) return undefined;
  const around = avoided.filter((band) => band.top <= field.top && band.bottom >= field.bottom);
  if (around.length === 0) return field;
  return { top: Math.min(...around.map((band) => band.top)), bottom: field.bottom };
}

/**
 * How far above the bottom edge the toast stands while the keyboard is open (spec 0032, REQ-002):
 * 12 above the keyboard, unless the field with the cursor is there (an input bar right above the
 * keyboard such as "Was fehlt?"); then 8 above that field, if it fits below the top edge
 * (iPhone click-through, review 0003).
 */
export function keyboardToastBottom(input: {
  windowHeight: number;
  /** How much of the window the keyboard covers. */
  inset: number;
  toastHeight: number;
  /** The field with the cursor, in window coordinates. */
  field?: Band;
}): number {
  const { windowHeight, inset, toastHeight, field } = input;
  const bottom = inset + 12;
  if (!field) return bottom;
  const top = windowHeight - bottom - toastHeight;
  const covers = field.top < windowHeight - bottom && field.bottom > top;
  if (!covers || field.top - 8 - toastHeight < 0) return bottom;
  return windowHeight - field.top + 8;
}

/**
 * Spec 0178, REQ-006 (F7-08, E7-11): with the keyboard open the toast stands where
 * `keyboardToastBottom` puts it unless it covers something to press there (the day chips above the
 * keyboard, the stepper of the row above "Was fehlt?"); then at the top edge, far from the field
 * one types in, as without the keyboard (`toastEdge`).
 */
export function keyboardToastEdge(input: {
  windowWidth: number;
  windowHeight: number;
  inset: number;
  toastWidth: number;
  toastHeight: number;
  field?: Band;
  top: number;
  pressable: readonly Box[];
}): { bottom: number } | { top: number } {
  const bottom = keyboardToastBottom(input);
  const left = (input.windowWidth - input.toastWidth) / 2;
  const top = input.windowHeight - bottom - input.toastHeight;
  const box = { top, bottom: top + input.toastHeight, left, right: left + input.toastWidth };
  return input.pressable.some((other) => overlaps(box, other)) ? { top: input.top } : { bottom };
}
