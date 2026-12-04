import { insertAtCursor } from './recipe-draft';

// Spec 0068, Nachtrag 04.12.2026 (REQ-004): the field stays editable while the dictation runs. It
// shows the person's text with the live words at the insert point (`liveSegment`). Her edits go
// into her text and move the insert point along; an edit of the live words themselves takes them
// into the text as edited, and only the words heard after that are live from then on (`taken`).

type Selection = { start: number; end: number };

/** Where the live words stand in the field's text. Without words, the insert point. */
export interface LiveSegment {
  text: string;
  start: number;
  end: number;
}

const isSpace = (char: string | undefined) => char !== undefined && /\s/u.test(char);

/**
 * The words of `heard` not yet in the text: those after `taken`, the transcript an edit took over.
 * The recogniser may still finish or change a word of that part; such a word does not come again.
 */
export function liveWords(heard: string, taken: string): string {
  if (taken === '') return heard;
  let index = 0;
  while (index < heard.length && index < taken.length && heard[index] === taken[index]) index += 1;
  // Ended inside a word of the transcript: the rest of that word belongs to the edited text.
  if (index > 0 && !isSpace(heard[index - 1])) {
    while (index < heard.length && !isSpace(heard[index])) index += 1;
  }
  return heard.slice(index).trim();
}

/** The field's text with `words` at the insert point, and where they stand in it. */
export function liveSegment(
  value: string,
  anchor: Selection | undefined,
  words: string,
): LiveSegment {
  const shown = insertAtCursor(value, anchor, words);
  const length = words.trim().length;
  return { text: shown.text, start: shown.cursor - length, end: shown.cursor };
}

/**
 * The person changed the field to `next` while it showed `value` with the live words of `heard`
 * (after `taken`) at `anchor`. Returns her text without the live words, the new insert point and
 * what of the transcript is now part of her text. Showing the result gives exactly `next`, so the
 * browser keeps her cursor.
 */
export function editWhileDictating(
  state: { value: string; anchor: Selection | undefined; heard: string; taken: string },
  next: string,
): { value: string; anchor: number; taken: string } {
  const words = liveWords(state.heard, state.taken);
  const start = Math.min(state.anchor?.start ?? state.value.length, state.value.length);
  const end = Math.max(
    start,
    Math.min(state.anchor?.end ?? state.value.length, state.value.length),
  );
  // With live words a selection at the start is hidden behind them: it is replaced.
  const value = words ? state.value.slice(0, start) + state.value.slice(end) : state.value;
  const at = words ? start : end;
  const shown = liveSegment(value, { start: at, end: at }, words);
  const before = shown.text;

  let prefix = 0;
  const shorter = Math.min(before.length, next.length);
  while (prefix < shorter && before[prefix] === next[prefix]) prefix += 1;
  let suffix = 0;
  while (
    suffix < shorter - prefix &&
    before[before.length - 1 - suffix] === next[next.length - 1 - suffix]
  )
    suffix += 1;
  const changedEnd = before.length - suffix;
  const delta = next.length - before.length;

  const keeps = (candidate: string, anchor: number) =>
    liveSegment(candidate, { start: anchor, end: anchor }, words).text === next;
  // Only in her text before the insert point.
  if (changedEnd <= at) {
    const edited = next.slice(0, at + delta) + value.slice(at);
    if (keeps(edited, at + delta)) return { value: edited, anchor: at + delta, taken: state.taken };
  }
  // Only in her text after the live words.
  const after = before.length - (value.length - at);
  if (prefix >= after) {
    const edited = value.slice(0, at) + next.slice(after);
    if (keeps(edited, at)) return { value: edited, anchor: at, taken: state.taken };
  }
  // The live words (or the space beside them) changed: they become her text as edited; the next
  // words go behind them.
  const anchor = changedEnd <= shown.end ? shown.end + delta : next.length - suffix;
  return { value: next, anchor, taken: state.heard };
}

/**
 * Where the cursor goes when new live words change the field: before them it stays, behind them
 * (or at their end) it moves with them, inside them it keeps its place.
 */
export function keepCaret(
  caret: number,
  before: LiveSegment | Selection,
  after: Selection,
): number {
  if (caret >= before.end) return caret + (after.end - before.end);
  if (caret <= before.start) return caret;
  return Math.min(caret, after.end);
}
