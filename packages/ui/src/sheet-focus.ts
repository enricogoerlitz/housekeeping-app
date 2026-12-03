import { createContext } from 'react';

/**
 * Set by a window (Sheet) for its content (spec 0033, REQ-006): a text field with `autoFocus`
 * hands its input to the window, which focuses it once it has slid in, without scrolling
 * anything, and keeps the focus there while other layers (a menu closing) still move it.
 */
export const SheetFocusContext = createContext<((input: unknown) => () => void) | undefined>(
  undefined,
);

/**
 * Set by a window with a primary action that can be pressed (spec 0036, REQ-014): Enter in one
 * of its one-line text fields presses it, on the desktop.
 */
export const SheetSubmitContext = createContext<(() => void) | undefined>(undefined);

/** How long after the window took the focus a focus moved out of it is taken back. */
export const FOCUS_SETTLE_MS = 600;

/** A text that opens for editing is gone on with: browsers leave the cursor at its start. */
function cursorToEnd(input: HTMLElement): void {
  if (!(input instanceof HTMLTextAreaElement || input instanceof HTMLInputElement)) return;
  // WebKit moves the focus to a field whose cursor is set: only where it already is.
  if (input.value === '' || document.activeElement !== input) return;
  // `null`: a field without a cursor to place (number, e-mail).
  if (input.selectionStart === 0 && input.selectionEnd === 0) {
    input.setSelectionRange(input.value.length, input.value.length);
  }
}

/** Focuses a text input without letting the browser scroll anything to it. */
export function focusQuietly(input: unknown): void {
  if (typeof HTMLElement !== 'undefined' && input instanceof HTMLElement) {
    input.focus({ preventScroll: true });
    cursorToEnd(input);
    return;
  }
  (input as { focus?: () => void } | null)?.focus?.();
}
