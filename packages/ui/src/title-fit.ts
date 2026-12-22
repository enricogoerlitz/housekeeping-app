// A bar with a title between buttons (a phone window's "Abbrechen · Titel · Einplanen", a page's
// "‹ Essen · Titel · Abbrechen Speichern"): when the buttons leave too little room, the title
// takes a line of its own below them instead of shrinking to "Q…" (review 0003).

/** Pixels the measured widths may be off by, rounded (review 0004, I-04). */
const ROUNDING_SLACK = 2;

/**
 * Whether the title goes on its own line: its natural width is more than the row leaves beside
 * the actions. Widths in px; `padding` is both sides together, `gap` the space between parts.
 * Until the row and the title are measured, it stays in the row. Spec 0183, REQ-007 (F9-14): a
 * title meant for the middle (a phone window's head) that fits only off centre stays in the row
 * too, "Abbrechen · Reise eintragen · Eintragen · 1 Packstück": the head keeps one line and the
 * content does not move under the finger (before, spec 0167 TF-14, it went below).
 */
export function titleOnOwnLine(input: {
  row: number;
  padding: number;
  gap: number;
  actions: readonly number[];
  title: number;
}): boolean {
  if (input.row <= 0 || input.title <= 0) return false;
  return input.title > roomBeside(input) - ROUNDING_SLACK;
}

/** What the row leaves for the title beside its actions. */
function roomBeside(input: {
  row: number;
  padding: number;
  gap: number;
  actions: readonly number[];
}): number {
  const actions = input.actions.reduce((sum, width) => sum + width, 0);
  // The parts are laid out in whole pixels (offsetWidth), so the room may seem up to a pixel or
  // two wider than it is: a title that fits only that closely is cut (I-04, review 0004).
  return input.row - input.padding - actions - input.gap * input.actions.length;
}

/**
 * Spec 0183, REQ-007: the padding on the narrower action's side that moves a title in a row of
 * two actions to the middle of the row (spec 0167, TF-14), but only as far as the title stays
 * whole. Until measured, the whole difference.
 */
export function titleBalance(input: {
  row: number;
  padding: number;
  gap: number;
  actions: readonly number[];
  title: number;
}): { left: number; right: number } {
  const [left = 0, right = 0] = input.actions;
  const apart = Math.abs(left - right);
  const spare =
    input.row > 0 && input.title > 0
      ? Math.max(0, roomBeside(input) - input.title - ROUNDING_SLACK)
      : apart;
  const pad = Math.min(apart, spare);
  return left < right ? { left: pad, right: 0 } : { left: 0, right: pad };
}

/** A title that must keep one line: its size, shrunk to the room, never below two thirds. */
export function fittedFontSize(input: { size: number; room: number; text: number }): number {
  const { size, room, text } = input;
  if (room <= 0 || text <= 0 || text <= room) return size;
  return Math.max(Math.round((size * 2) / 3), Math.floor((size * room) / text));
}

/**
 * The natural width of a title node: its text's own width where it can be measured, else its
 * `scrollWidth`. On its own line the title's box is as wide as the row, so `scrollWidth` alone
 * kept it there after the buttons beside it had shrunk (leaving the edit mode; I-19).
 */
export function naturalTitleWidth(
  node: { scrollWidth?: number; textWidth?: () => number } | null,
): number {
  if (!node) return 0;
  const text = node.textWidth?.() ?? 0;
  return Math.ceil(text > 0 ? text : (node.scrollWidth ?? 0));
}

/** The width of a DOM node's laid-out text (a Range around its contents), 0 elsewhere. */
export function domTextWidth(node: unknown): number {
  if (typeof document === 'undefined' || !(node instanceof Node)) return 0;
  const range = document.createRange();
  range.selectNodeContents(node);
  return typeof range.getBoundingClientRect === 'function'
    ? range.getBoundingClientRect().width
    : 0;
}

/**
 * Whether a word of a title is wider than its box (spec 0057, REQ-004): titles break only between
 * words, so a too long word overflows instead of being cut; `slack` pixels do not count (one
 * rounding pixel, plus a hyphen's room with `hyphenHang`).
 */
export function wordOverflows(
  node: { scrollWidth?: number; clientWidth?: number } | null | undefined,
  slack = 1,
): boolean {
  const scroll = node?.scrollWidth ?? 0;
  const client = node?.clientWidth ?? 0;
  return client > 0 && scroll > client + slack;
}

/** A hyphen is about a third of the font size wide; a little more, so it always fits. */
const HYPHEN_EM = 0.4;

/**
 * Room for a hyphen past the line (review 0004, N-18): "Kichererbsen-" a few pixels wider than a
 * narrow calendar column breaks after its hyphen and lets it stand out, instead of breaking the
 * word right before it ("Kichererbsen|-Eintopf"). In px for a font size in px.
 */
export function hyphenHang(fontSize: number): number {
  return Math.ceil(fontSize * HYPHEN_EM);
}

/**
 * Whether a title cut to one line must stay cut at a new width (spec 0070, AC-051): its widest
 * unbreakable piece — a word, or a word's part up to a hyphen — is still wider than the line.
 * Asked while a window is dragged, so the title never switches back and forth to find out.
 */
export function cutStillNeeded(
  text: string,
  width: number,
  measure: (piece: string) => number,
  slack = 1,
): boolean {
  const pieces = text.split(/\s+/).flatMap((word) => word.split(/(?<=-)/));
  const widest = Math.max(0, ...pieces.map(measure));
  return widest > width + slack;
}

/**
 * The first line of a two-line title with a word too wide for the line (spec 0205, REQ-014,
 * A12-06): the whole words from the start that fit, and the rest for the second line, which is cut
 * with "…". Undefined when the title fits whole or already its first word is too wide: then it
 * stays one line with "…" (spec 0057, REQ-004).
 */
export function firstLineWords(
  text: string,
  width: number,
  measure: (piece: string) => number,
  slack = 1,
): { lead: string; rest: string } | undefined {
  const words = text.trim().split(/\s+/);
  if (measure(words.join(' ')) <= width + slack) return undefined;
  let count = 0;
  while (count < words.length && measure(words.slice(0, count + 1).join(' ')) <= width + slack) {
    count += 1;
  }
  if (count === 0 || count === words.length) return undefined;
  return { lead: words.slice(0, count).join(' '), rest: words.slice(count).join(' ') };
}
