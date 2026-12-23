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
  /** Spec 0220 (A15-02): how far a piece ending in "-" may stand past the line (`hyphenHang`). */
  hyphenRoom = 0,
): boolean {
  const pieces = text.split(/\s+/).flatMap((word) => word.split(/(?<=-)/));
  return pieces.some(
    (piece) => measure(piece) > width + slack + (piece.endsWith('-') ? hyphenRoom : 0),
  );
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
  return titleLines(text, width, measure, slack, 2);
}

/**
 * The lines of a title of up to `lines` lines with a word too wide for the line (spec 0208,
 * REQ-003, D13-01): whole words, and a word's parts up to a hyphen, fill the lines as the browser
 * would break them (`lead`, lines joined by "\n"); the first piece that does not fit alone, or what
 * is left when only the last line remains, is the `rest` for one last line cut with "…". So no line
 * ever starts with the rest of a word. Undefined when the title fits whole, fits when broken at
 * spaces and hyphens, or already its first piece is too wide (one line with "…", spec 0057).
 */
export function titleLines(
  text: string,
  width: number,
  measure: (piece: string) => number,
  slack = 1,
  lines = 2,
): { lead: string; rest: string } | undefined {
  const words = text.trim().split(/\s+/);
  const fits = (piece: string) => measure(piece) <= width + slack;
  if (fits(words.join(' '))) return undefined;
  const pieces = words.flatMap((word, index) =>
    word.split(/(?<=-)/).map((part, at) => ({ text: part, sep: at > 0 || index === 0 ? '' : ' ' })),
  );
  const done: string[] = [];
  let current = '';
  for (let index = 0; index < pieces.length; index += 1) {
    const piece = pieces[index] as { text: string; sep: string };
    if (current !== '' && fits(current + piece.sep + piece.text)) {
      current += piece.sep + piece.text;
      continue;
    }
    if (current !== '') {
      done.push(current);
      current = '';
    }
    if (done.length >= lines - 1 || !fits(piece.text)) {
      if (done.length === 0) return undefined;
      const rest = pieces
        .slice(index)
        .map((part, at) => (at === 0 ? part.text : part.sep + part.text))
        .join('');
      return { lead: done.join('\n'), rest };
    }
    current = piece.text;
  }
  return undefined;
}
