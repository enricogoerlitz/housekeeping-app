// Spec 0187 (C10-06): what the keyboard's mechanisms ask of the page, answered in one place, so a
// change reaches all of them. The copies in chat-keyboard.ts follow after spec 0185, which rewrites
// that file.

/** A field that takes typed text and brings the keyboard on a phone. */
export function isTextField(element: unknown): element is HTMLInputElement | HTMLTextAreaElement {
  return (
    (typeof HTMLTextAreaElement !== 'undefined' && element instanceof HTMLTextAreaElement) ||
    (typeof HTMLInputElement !== 'undefined' &&
      element instanceof HTMLInputElement &&
      !/^(button|checkbox|radio|file|submit|range|color|image|reset)$/.test(element.type))
  );
}

/** The app from the home screen (`standalone` is Safari's own property). */
export function installedApp(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/**
 * A finger that moved this far is scrolling or dragging, not tapping. The engine, the chat and the
 * controls must agree: what one takes as a drag, another must not take as a tap.
 */
export const TAP_SLOP = 10;

/** CSS `ease-out`: the rest of a glide joined late. */
export const EASE_OUT: readonly [number, number, number, number] = [0, 0, 0.58, 1];
