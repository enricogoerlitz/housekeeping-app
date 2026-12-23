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
      // Also one just below it: the toast keeps its gap to it (spec 0227, AC-010).
      (box) => box.top < below + gap && box.bottom > top && box.top < windowHeight,
    );
    if (hit.length === 0) break;
    result = windowHeight - Math.min(...hit.map((box) => box.top)) + gap;
  }
  return result > windowHeight / 2 ? bottom : result;
}

/** Space between the toast and the controls it stands below. */
const BELOW_GAP = 8;

export interface Box extends Band {
  left: number;
  right: number;
}

const overlaps = (a: Box, b: Box) =>
  a.top < b.bottom && b.top < a.bottom && a.left < b.right && b.left < a.right;

/** Space between the toast and the edge of the screen (the host's padding). */
const SIDE_GAP = 16;

/**
 * Spec 0184, REQ-004 (F10-04): at the top edge the toast may stand at the start or the end of the
 * line instead of in the middle, beside the head's buttons, over its title.
 */
export type ToastAlign = 'start' | 'end';

/** Where a toast stands at the top: `top`, centred unless `align` says otherwise. */
export type ToastTop = { top: number; align?: ToastAlign };

function toastBox(
  input: { windowWidth: number; toastWidth: number; toastHeight: number },
  top: number,
  align?: ToastAlign,
): Box {
  const left =
    align === 'start'
      ? SIDE_GAP
      : align === 'end'
        ? input.windowWidth - SIDE_GAP - input.toastWidth
        : (input.windowWidth - input.toastWidth) / 2;
  return { top, bottom: top + input.toastHeight, left, right: left + input.toastWidth };
}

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
}): { bottom: number } | ToastTop {
  const box = toastBox(input, input.windowHeight - input.bottom - input.toastHeight);
  return input.pressable.some((other) => overlaps(box, other))
    ? topPlace({ ...input, lowest: input.windowHeight / 2 - input.toastHeight })
    : { bottom: input.bottom };
}

/**
 * Spec 0183, REQ-006 (F9-13): where the toast stands at the top: at `top` while that covers
 * nothing to press, else moved down below what it covers (the head's "‹ Verwalten" and "+", a
 * chip row under it) until it covers nothing, its top edge no lower than `lowest` and the top
 * quarter; otherwise at `top` as before (spec 0180, AC-015: a list of rows up to the top). There,
 * spec 0184, REQ-004 (F10-04): at the start or the end of the line where that covers nothing (the
 * title of "Erleben" beside its "+"), else centred.
 */
function topPlace(input: {
  windowWidth: number;
  windowHeight: number;
  toastWidth: number;
  toastHeight: number;
  top: number;
  lowest: number;
  pressable: readonly Box[];
}): ToastTop {
  const hits = (top: number, align?: ToastAlign) => {
    const box = toastBox(input, top, align);
    return input.pressable.filter((other) => overlaps(box, other));
  };
  // Only in the top quarter: further down are list rows that scroll away under the toast.
  const lowest = Math.min(input.lowest, input.windowHeight / 4);
  let top = input.top;
  for (;;) {
    const hit = hits(top);
    if (hit.length === 0) return { top };
    top = Math.max(...hit.map((box) => box.bottom)) + BELOW_GAP;
    if (top > lowest) break;
  }
  for (const align of ['start', 'end'] as const) {
    if (hits(input.top, align).length === 0) return { top: input.top, align };
  }
  return { top: input.top };
}

/** Whether a toast at `top` (centred unless `align` says otherwise) covers something to press. */
export function toastCovers(
  input: {
    windowWidth: number;
    toastWidth: number;
    toastHeight: number;
    pressable: readonly Box[];
  },
  top: number,
  align?: ToastAlign,
): boolean {
  const box = toastBox(input, top, align);
  return input.pressable.some((other) => overlaps(box, other));
}

/**
 * Spec 0183, REQ-005 (E9-04): the toast keeps the top it appeared at while the keyboard comes or
 * goes; placed anew it jumped from the top over the list to the bottom a second later. Unless it
 * covers something there now, e.g. the head's buttons once the window it was placed over closed.
 */
export function keptToastPlace(
  shown: { id: number; keyboard: boolean; place: ToastTop | { bottom: number } } | undefined,
  next: { id: number; keyboard: boolean; place: ToastTop | { bottom: number } },
  /** Whether the toast at this top covers something to press now (F9-13): then it moves. */
  covers: (top: number, align?: ToastAlign) => boolean = () => false,
): ToastTop | { bottom: number } {
  if (
    shown &&
    shown.id === next.id &&
    shown.keyboard !== next.keyboard &&
    'top' in shown.place &&
    !covers(shown.place.top, shown.place.align)
  ) {
    return shown.place;
  }
  return next.place;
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
}): { bottom: number } | ToastTop {
  const bottom = keyboardToastBottom(input);
  const box = toastBox(input, input.windowHeight - bottom - input.toastHeight);
  if (!input.pressable.some((other) => overlaps(box, other))) return { bottom };
  // Above the keyboard, with a gap to it.
  const lowest = input.windowHeight - input.inset - input.toastHeight - BELOW_GAP;
  return topPlace({ ...input, lowest });
}
