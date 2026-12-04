// Spec 0075, AC-048: an answer that is still being written ends in half a mark ("**Dal", "| Ta",
// "[Chef"). It is closed or held back for a moment, so it never shows raw and nothing flips.

/** A last line that is only the start of a mark: "-", "1.", "##", "``", "--", "> ", "|". */
const ONLY_A_MARK = /^[\s>]*(?:[-*+•]|\d{1,3}[.)]|#{1,6}|`{1,3}|~{1,3}|-{2,}|\*{2,}|_{2,}|\|)?\s*$/;
/** A line that starts a block of its own, so marks before it are closed by the block's end. */
const STARTS_BLOCK = /^\s*(?:[-*+•>#|]|\d{1,3}[.)]\s)/;
const FENCE = /^\s*(?:```|~~~)/;

const columnsOf = (row: string) =>
  row
    .trim()
    .replace(/^\||\|$/g, '')
    .replace(/\\\|/g, '')
    .split('|').length;

/** Spec 0075, REQ-025: the tags that are read, half written at the end ("<", "</u", "<det"). */
const TAG_START = /<\/?([a-z]*)$/;
const READ_TAGS = ['u', 'details', 'summary'];

function withoutTagStart(text: string): string {
  const tag = TAG_START.exec(text);
  return tag && READ_TAGS.some((name) => name.startsWith(tag[1] ?? ''))
    ? text.slice(0, tag.index)
    : text;
}

/**
 * "[Chefkoch](https://…" at the end: its label until the address is complete. A footnote's "[^1"
 * or "[^1]" waits until it is clear whether a link or a note follows.
 */
function openLinkAsText(text: string): string {
  const start = text.lastIndexOf('[');
  if (start < 0) return text;
  const link = /^\[([^\]\n]*)(?:\](?:\([^)\n]*)?)?$/.exec(text.slice(start));
  if (!link) return text;
  if (link[1]?.startsWith('^')) return text.slice(0, start);
  const image = text[start - 1] === '!';
  return text.slice(0, image ? start - 1 : start) + (link[1] ?? '');
}

/** Closes "**", "*", "***" and "`" that are open at the end, or drops one that only just began. */
function closeMarks(text: string): string {
  const open: string[] = [];
  let inCode: string | undefined;
  const marks = /\\[\s\S]|`+|\*+/g;
  for (let match = marks.exec(text); match; match = marks.exec(text)) {
    const [mark] = match;
    if (mark.startsWith('\\')) continue;
    if (mark.startsWith('`')) {
      if (inCode === undefined) inCode = mark;
      else if (inCode === mark) inCode = undefined;
      continue;
    }
    if (inCode !== undefined) continue;
    const before = text[match.index - 1] ?? ' ';
    const after = text[marks.lastIndex];
    if (open.length > 0 && /\S/.test(before)) {
      let rest = mark.length;
      while (open.length > 0 && rest >= (open.at(-1) ?? '').length)
        rest -= (open.pop() ?? '').length;
      // Half of the closing "**" is there: the whole one is added below.
      if (rest > 0 && after === undefined && open.length > 0) text = text.slice(0, -rest);
    } else if (after === undefined) {
      text = text.slice(0, match.index);
    } else if (/\S/.test(after)) {
      open.push(mark);
    }
  }
  if (inCode !== undefined) {
    // Only the opening marks are there yet: without them, then what stands before.
    const bare = text.replace(/`+$/, '');
    return bare.length < text.length ? closeMarks(bare) : closeAll(text + inCode, open);
  }
  return closeAll(text, open);
}

/** More marks open at once than any sentence has: no Markdown, and slow to close. */
const MAX_OPEN = 6;

function closeAll(text: string, open: readonly string[]): string {
  return open.length === 0 || open.length > MAX_OPEN
    ? text
    : text.trimEnd() + [...open].reverse().join('');
}

/** The last lines of a table: the head only shows whole, then a complete line under it. */
function closeTable(lines: string[]): string[] {
  const last = lines.length - 1;
  let first = lines[last] === '' ? last - 1 : last;
  if (!/^\s*\|/.test(lines[first] ?? '')) return lines;
  while (/^\s*\|/.test(lines[first - 1] ?? '')) first -= 1;
  const head = lines[first] ?? '';
  const count = last - first;
  if (count === 0) return lines.slice(0, first);
  if (count === 1 && /^[\s|:-]*$/.test(lines[last] ?? ''))
    return [...lines.slice(0, last), `|${'---|'.repeat(columnsOf(head))}`];
  return lines;
}

/** The text so far with its unfinished end closed; everything before that end stays as it is. */
export function closeOpenEnd(text: string): string {
  const lines = text.split('\n');
  const inFence = lines.slice(0, -1).filter((line) => FENCE.test(line)).length % 2 === 1;
  if (inFence)
    return /^\s*[`~]{1,2}$/.test(lines.at(-1) ?? '') ? lines.slice(0, -1).join('\n') : text;
  const table = closeTable(lines);
  if (table !== lines) return table.join('\n');

  let start = lines.length - 1;
  while (
    start > 0 &&
    !STARTS_BLOCK.test(lines[start] ?? '') &&
    (lines[start - 1] ?? '').trim() !== ''
  )
    start -= 1;
  const end = closeMarks(openLinkAsText(withoutTagStart(lines.slice(start).join('\n')))).split(
    '\n',
  );
  if (ONLY_A_MARK.test(end.at(-1) ?? '')) end.pop();
  return [...lines.slice(0, start), ...end].join('\n');
}
