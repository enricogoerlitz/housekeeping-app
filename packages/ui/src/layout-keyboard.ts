// Spec 0197, REQ-012 (A11-04): Android's Chrome makes the page itself lower for its keyboard
// (`interactive-widget=resizes-content`, spec 0032, decision 2), so the visual viewport and the
// page shrink alike and `keyboard.web.ts` sees no keyboard. The page's own height does: a field
// with the cursor and the page well lower than the highest seen at this width is a keyboard. It
// only takes the tab bar and its room away, as on the iPhone; windows and fields move as before.

/** Lower than this is browser chrome, not a keyboard (as `KEYBOARD_MIN` in keyboard-state.ts). */
const KEYBOARD_MIN = 150;

/** The highest page seen at one width. */
export interface LayoutRest {
  width: number;
  height: number;
}

export interface LayoutReading {
  width: number;
  height: number;
  /** A text field has the cursor. */
  typing: boolean;
  /** A finger (`pointer: coarse`): a mouse has no keyboard on the screen. */
  coarse: boolean;
}

/**
 * Whether the keyboard is taken as up after `reading`, and the rest to keep. Another width (the
 * phone turned) starts the rest anew; the rest only grows, so the address bar going while typing
 * or the keyboard staying for a moment between two fields never counts as the page at rest.
 */
export function layoutKeyboard(
  rest: LayoutRest | undefined,
  reading: LayoutReading,
): { up: boolean; rest: LayoutRest } {
  const next =
    rest === undefined || rest.width !== reading.width
      ? { width: reading.width, height: reading.height }
      : { width: rest.width, height: Math.max(rest.height, reading.height) };
  const up = reading.coarse && reading.typing && next.height - reading.height >= KEYBOARD_MIN;
  return { up, rest: next };
}
