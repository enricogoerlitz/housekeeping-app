/** Space above and below the text of a growing field. */
export const GROW_PADDING = 12;

/** A growing field stops at this many lines and scrolls from then on. */
const GROW_MAX_LINES = 4;

/**
 * The height of a composer field (`TextField grow`, spec 0062, decision 14): one line, growing
 * with the measured text up to four lines (the agent: 4.5, spec 0067, AC-009 — the half line
 * shows that more stands above). Empty it is one line again: the browser measures a textarea at
 * least as high as it is, so it would never shrink after sending.
 */
export function growHeight(input: {
  contentHeight: number;
  lineHeight: number;
  empty: boolean;
  maxLines?: number;
  /** Above and below the text; the composer's is its own (`composerLayout`). */
  padding?: number;
}): number {
  const padding = input.padding ?? GROW_PADDING;
  const min = padding * 2 + input.lineHeight;
  if (input.empty) return min;
  const max = padding * 2 + input.lineHeight * (input.maxLines ?? GROW_MAX_LINES);
  return Math.min(max, Math.max(min, Math.ceil(input.contentHeight)));
}

/**
 * The chat composer (`TextField composer`, spec 0067; Enrico 28.11.: the proportions of the
 * Gemini and ChatGPT apps): one rounded field at one line, "+" left and mic and send right as
 * 34 pt circles, 8 pt between them and the text, which is one step above body text. Spec 0069
 * (Enrico 01.12., Gemini, review 0003 image 10): one line of text, the field itself 56 pt high.
 */
export const COMPOSER = {
  /** The whole field at one line, its border included. */
  height: 56,
  /** "+", the microphone and "Senden". */
  button: 34,
  /** Between the controls and the text. */
  gap: 8,
  /** The text: body text one point larger, its line two (17/24 on the 16/22 themes). */
  fontStep: 1,
  lineStep: 2,
} as const;

/**
 * Spec 0104, REQ-004: room inside the composer's text box for the iOS selection handles, less than
 * the inset around the buttons (y) and the gap beside them (x).
 */
export const COMPOSER_HANDLE_ROOM = { x: 6, y: 8 } as const;

/** Spec 0075, REQ-010: the field over the chat lets 10 % of it through (the alpha, as hex). */
export const COMPOSER_GLASS = 'E6';

/** A panel floating over the chat: its colour a little see-through, what is behind it blurred. */
export function glassStyle(surface: string): object {
  return {
    backgroundColor: `${surface}${COMPOSER_GLASS}`,
    backdropFilter: 'blur(16px)',
    WebkitBackdropFilter: 'blur(16px)',
  };
}

/**
 * The same inset around the buttons on every side, and the text padded so one line is exactly as
 * high as a button: its centre is the buttons' centre, and while the field grows they stay on the
 * last line.
 */
export function composerLayout(input: { border: number; lineHeight: number }): {
  border: number;
  inset: number;
  textPadding: number;
} {
  return {
    border: input.border,
    inset: (COMPOSER.height - 2 * input.border - COMPOSER.button) / 2,
    textPadding: (COMPOSER.button - input.lineHeight) / 2,
  };
}

/**
 * Spec 0162, REQ-006: measuring a growing textarea collapses it for a moment. The browser then
 * clamps the scroll position of the field and of every scrollable ancestor, so the text jumped
 * while typing in the middle of a long note. This remembers all of them and returns the function
 * that puts them back.
 */
export function keepScrolls(node: HTMLElement): () => void {
  const saved: { el: Element; top: number }[] = [{ el: node, top: node.scrollTop }];
  const scrolling = node.ownerDocument.scrollingElement;
  for (let el = node.parentElement; el; el = el.parentElement) {
    if (el.scrollTop > 0) saved.push({ el, top: el.scrollTop });
  }
  if (scrolling && !saved.some((s) => s.el === scrolling) && scrolling.scrollTop > 0) {
    saved.push({ el: scrolling, top: scrolling.scrollTop });
  }
  return () => {
    for (const { el, top } of saved) if (el.scrollTop !== top) el.scrollTop = top;
  };
}

/**
 * `followEnd` keeps the end of the text in view, but not while the person edits somewhere in the
 * middle: then only a caret at the end (or a field without focus, e.g. a running dictation)
 * follows.
 */
export function followsEnd(input: {
  focused: boolean;
  selectionStart: number;
  selectionEnd: number;
  length: number;
}): boolean {
  if (!input.focused) return true;
  return input.selectionStart >= input.length && input.selectionEnd >= input.length;
}
