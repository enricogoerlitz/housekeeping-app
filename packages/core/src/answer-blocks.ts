import { Lexer, type Token, type Tokens } from 'marked';

import { closeOpenEnd } from './answer-streaming';
import { linkHost } from './web-link';

// Spec 0075, REQ-020 (ADR-0021): the agent's Markdown as plain data for the app's own components.
// `marked` only splits the text into tokens; nothing is ever rendered as HTML (10-security).

export interface AnswerSpan {
  /** May hold "\n" for a hard line break. */
  text: string;
  bold?: true;
  italic?: true;
  strike?: true;
  code?: true;
  /** REQ-025: `<u>…</u>`, the one tag of the answer that is read. */
  underline?: true;
  /** REQ-025: a footnote's number; its text is the number in superscript ("²"). */
  note?: number;
  /** Spec 0067: an https link of the answer; opened in the app's way (in-app view on iPhone). */
  url?: string;
}

/** REQ-025: a footnote's text under the answer. */
export interface AnswerNote {
  number: number;
  spans: AnswerSpan[];
}

export type AnswerAlign = 'left' | 'center' | 'right';

export interface AnswerListItem {
  /** "3." of a numbered list; a bullet has none. */
  marker?: string;
  blocks: AnswerBlock[];
}

export type AnswerBlock =
  | { kind: 'paragraph'; spans: AnswerSpan[] }
  | { kind: 'heading'; level: number; spans: AnswerSpan[] }
  | { kind: 'list'; items: AnswerListItem[] }
  | { kind: 'quote'; blocks: AnswerBlock[] }
  | { kind: 'code'; text: string }
  | { kind: 'rule' }
  | { kind: 'table'; align: AnswerAlign[]; head: AnswerSpan[][]; rows: AnswerSpan[][][] }
  /** REQ-025: `<details>` with its `<summary>`; folded until tapped. */
  | { kind: 'details'; summary: AnswerSpan[]; blocks: AnswerBlock[] }
  /** REQ-025: the footnotes, once at the end of the answer. */
  | { kind: 'notes'; notes: AnswerNote[] };

/** What one parse of an answer carries along. */
interface Parse {
  /** The text still grows: an open `<u>` or `<details>` reaches to its end, a note may follow. */
  streaming: boolean;
  /** The footnotes' texts by their id ("1" of "[^1]"), in the order they were written. */
  notes: Map<string, string>;
  /** A single line break stays one, as typed (spec 0096, REQ-003: a Notiz). */
  breaks: boolean;
}

/** Lists and quotes nest this deep; what lies deeper is shown as its text. */
const MAX_DEPTH = 5;

/**
 * A line that opens this many quotes or lists at once is no Markdown, and `marked` would recurse
 * into each of them.
 */
const ENDLESS_NESTING = /^[ \t]*(?:>[ \t]*|(?:[-*+]|\d{1,9}[.)])[ \t]+){50}/m;

/** More runs of "*", "_" and "~" than any paragraph of an answer has. */
const MAX_MARKS = 500;

/**
 * `marked` looks for the partner of every mark in all the text after it: thousands of them in one
 * paragraph (list item, cell) would hold the app for seconds, so that paragraph stays its text.
 */
class AnswerLexer extends Lexer {
  override inlineTokens(src: string, tokens: Token[] = []): Token[] {
    if ((src.match(/\*+|_+|~+/g)?.length ?? 0) <= MAX_MARKS) return super.inlineTokens(src, tokens);
    tokens.push({ type: 'text', raw: src, text: src });
    return tokens;
  }
}

type Style = Omit<AnswerSpan, 'text'>;

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&nbsp;': ' ',
};
const readEntities = (text: string) =>
  text.replace(/&(?:amp|lt|gt|quot|nbsp);/g, (entity) => ENTITIES[entity] ?? entity);

const BREAK_TAG = /^<br\s*\/?>$/i;

function sameStyle(a: Style, b: Style): boolean {
  return (
    a.bold === b.bold &&
    a.italic === b.italic &&
    a.strike === b.strike &&
    a.code === b.code &&
    a.underline === b.underline &&
    a.url === b.url
  );
}

function push(spans: AnswerSpan[], text: string, style: Style): void {
  if (text === '') return;
  const last = spans.at(-1);
  if (last && sameStyle(last, style)) last.text += text;
  else spans.push({ text, ...style });
}

const isHttps = (href: string) => /^https:\/\/[^\s/]/.test(href);

/** The host an address opens; "name@" before it is none. */
function hostOf(href: string): string {
  const host = /^https:\/\/(?:[^/?#]*@)?([^/?#:]*)/i.exec(href)?.[1] ?? '';
  try {
    // `marked` writes "müller.de" as "m%C3%BCller.de".
    return linkHost(decodeURIComponent(host));
  } catch {
    return host;
  }
}

/** "chefkoch.de" anywhere in a link text. */
const ADDRESS = /(?:[\p{L}\d-]+\.)+\p{L}{2,}/giu;

/** " (boese.example)" when the text names another address than the one it opens, else "". */
function realHost(text: string, href: string): string {
  const target = hostOf(href);
  const honest = (text.match(ADDRESS) ?? [])
    .map(linkHost)
    .every((named) => target === named || target.endsWith(`.${named}`));
  return honest ? '' : ` (${target})`;
}

/** "[^1]", a footnote's mark, even where "[^1]: Quelle" made `marked` take it for a link. */
const NOTE_MARK = /\[\^([^\]\s]+)\]/g;

function addLink(spans: AnswerSpan[], token: Tokens.Link, style: Style, parse: Parse): void {
  if (!isHttps(token.href) || /^\[\^[^\]\s]+\]$/.test(token.raw)) {
    // Spec 0067: another scheme is no link of the app; what the agent wrote stays readable.
    push(spans, token.raw, style);
    return;
  }
  // A bare address: without "https://www.", and a closing quote after it belongs to the text.
  if (token.raw === token.text || token.raw === `<${token.text}>`) {
    const url = token.href.replace(/(?:[“”„"»«’]|%E2%80%9[CDE])+$/i, '');
    const label = token.text.replace(/[“”„"»«’]+$/, '');
    push(spans, label.replace(/^https:\/\/(www\.)?/, ''), { ...style, url });
    push(spans, token.text.slice(label.length), style);
    return;
  }
  const label = addInline([], token.tokens, { ...style, url: token.href }, parse);
  for (const { text, ...own } of label) push(spans, text, own);
  const text = label.map((span) => span.text).join('');
  push(spans, realHost(text, token.href), { ...style, url: token.href });
}

/** Where the `</u>` of the `<u>` at `at` stands among its neighbours; -1 if nowhere. */
function underlineEnd(tokens: readonly Token[], at: number): number {
  let open = 0;
  for (let next = at; next < tokens.length; next += 1) {
    const { type, raw } = tokens[next]!;
    if (type !== 'html') continue;
    if (raw === '<u>') open += 1;
    else if (raw === '</u>' && --open === 0) return next;
  }
  return -1;
}

function addInline(
  spans: AnswerSpan[],
  tokens: readonly Token[] | undefined,
  style: Style,
  parse: Parse,
): AnswerSpan[] {
  const list = tokens ?? [];
  for (let at = 0; at < list.length; at += 1) {
    const token = list[at]!;
    switch (token.type) {
      case 'strong':
        addInline(spans, token.tokens, { ...style, bold: true }, parse);
        break;
      case 'em':
        addInline(spans, token.tokens, { ...style, italic: true }, parse);
        break;
      case 'del':
        // "(~30–~40 g)" is "about" twice, not struck through; only "~~" strikes.
        if (token.raw.startsWith('~~'))
          addInline(spans, token.tokens, { ...style, strike: true }, parse);
        else push(spans, token.raw, style);
        break;
      case 'codespan':
        push(spans, (token as Tokens.Codespan).text, { ...style, code: true });
        break;
      case 'br':
        push(spans, '\n', style);
        break;
      case 'checkbox':
        push(spans, (token as Tokens.Checkbox).checked ? '☑ ' : '☐ ', style);
        break;
      case 'link':
        addLink(spans, token as Tokens.Link, style, parse);
        break;
      case 'image': {
        // Never loaded from a foreign server: a picture is a link with its description.
        const image = token as Tokens.Image;
        if (isHttps(image.href)) {
          const label = (image.text || 'Bild') + realHost(image.text, image.href);
          push(spans, label, { ...style, url: image.href });
        } else push(spans, image.raw, style);
        break;
      }
      case 'html': {
        // REQ-025: exactly "<u>" to its "</u>" is underlined; any other tag stays text (AC-049).
        const end = token.raw === '<u>' ? underlineEnd(list, at) : -1;
        if (end > at || (token.raw === '<u>' && parse.streaming)) {
          const until = end > at ? end : list.length;
          addInline(spans, list.slice(at + 1, until), { ...style, underline: true }, parse);
          at = until;
        } else push(spans, BREAK_TAG.test(token.raw.trim()) ? '\n' : token.raw, style);
        break;
      }
      case 'escape':
        push(spans, (token as Tokens.Escape).text, style);
        break;
      default:
        if ('tokens' in token && token.tokens) addInline(spans, token.tokens, style, parse);
        else push(spans, readEntities(token.raw).replace(/\n/g, ' '), style);
    }
  }
  return spans;
}

/** "300 g", "12,50 €", "ca. 30 Min.", "1–2 Std.", "½ TL". */
const NUMBER =
  /^(?:ca\.|etwa|[~≈<>±+−-])?\s?[\d½¼¾][\d½¼¾.,/:]*(?:\s?[–-]\s?[\d½¼¾][\d½¼¾.,/:]*)?\s?(?:%|€|°C?|\p{L}{1,10}\.?)?$/u;
const EMPTY_CELL = /^[–—-]?$/;

/** Numbers stand under each other (AC-047), unless the answer asks for another alignment. */
function alignOf(
  asked: 'center' | 'left' | 'right' | null | undefined,
  cells: readonly string[],
): AnswerAlign {
  if (asked) return asked;
  const filled = cells.filter((cell) => !EMPTY_CELL.test(cell));
  return filled.length > 0 && filled.every((cell) => NUMBER.test(cell)) ? 'right' : 'left';
}

function tableOf(token: Tokens.Table, parse: Parse): AnswerBlock {
  const spansOf = (cell: Tokens.TableCell) => addInline([], cell.tokens, {}, parse);
  const rows = token.rows.map((row) => row.map(spansOf));
  return {
    kind: 'table',
    align: token.header.map((_, column) =>
      alignOf(
        token.align[column],
        rows.map((row) =>
          (row[column] ?? [])
            .map((span) => span.text)
            .join('')
            .trim(),
        ),
      ),
    ),
    head: token.header.map(spansOf),
    rows,
  };
}

function listOf(token: Tokens.List, depth: number, parse: Parse): AnswerBlock {
  let last: number | undefined;
  const items = token.items.map((item): AnswerListItem => {
    const blocks = blocksOf(item.tokens, depth + 1, parse);
    if (!token.ordered) return { blocks };
    // The item's own number: "24. Dezember", "26. Dezember" are no list that counts on. Only a
    // model that numbers every item "1." is counted for.
    const own = Number.parseInt(item.raw.trim(), 10);
    last = last !== undefined && !(own > last) ? last + 1 : own;
    return { marker: `${last}.`, blocks };
  });
  return { kind: 'list', items };
}

/** "[^1]: Quelle", the start of a footnote's text. */
const NOTE_TEXT = /^\[\^([^\]\s]+)\]:[ \t]*(.*)$/;

/**
 * REQ-025: a paragraph that begins with "[^1]: …" holds footnotes; each line that does not begin
 * one goes on the one before. False if the paragraph is no footnote.
 */
function readNotes(raw: string, parse: Parse): boolean {
  if (!raw.startsWith('[^')) return false;
  const lines = raw.trimEnd().split('\n');
  if (!NOTE_TEXT.test(lines[0] ?? '')) return false;
  let id = '';
  for (const line of lines) {
    const start = NOTE_TEXT.exec(line);
    if (start) {
      id = start[1]!;
      if (!parse.notes.has(id)) parse.notes.set(id, start[2]!.trim());
    } else if (parse.notes.has(id)) {
      parse.notes.set(id, `${parse.notes.get(id)} ${line.trim()}`);
    }
  }
  return true;
}

const lex = (text: string, parse: Parse) =>
  new AnswerLexer({ gfm: true, breaks: parse.breaks }).lex(text);
const lexInline = (text: string, parse: Parse) =>
  new AnswerLexer({ gfm: true, breaks: parse.breaks }).inlineTokens(text);

const DETAILS = /^[ \t]*<details>/;
const DETAILS_TAG = /<(\/?)details>/g;
const SUMMARY = /^\s*<summary>([\s\S]*?)<\/summary>/;

/**
 * REQ-025: `<details>` at `tokens[at]` to its `</details>`, which may lie tokens later. Its own
 * text is lexed again; what follows the end in the same token comes back as tokens. Undefined
 * when it never ends: then it stays text, unless the answer is still being written.
 */
function detailsAt(
  tokens: readonly Token[],
  at: number,
  depth: number,
  parse: Parse,
): { block: AnswerBlock; used: number; rest: Token[] } | undefined {
  let raw = '';
  let open = 0;
  let end: { tag: number; after: number; used: number } | undefined;
  for (let next = at; next < tokens.length && !end; next += 1) {
    const token = tokens[next]!;
    const offset = raw.length;
    raw += token.raw;
    if (token.type !== 'html') continue;
    for (const tag of token.raw.matchAll(DETAILS_TAG)) {
      open += tag[1] ? -1 : 1;
      if (open === 0) {
        const start = offset + tag.index;
        end = { tag: start, after: start + tag[0].length, used: next - at + 1 };
        break;
      }
    }
  }
  if (!end && !parse.streaming) return undefined;
  const inner = raw.slice(raw.indexOf('<details>') + '<details>'.length, end?.tag ?? raw.length);
  const summary = SUMMARY.exec(inner);
  // While written, a summary without its end yet is all there is.
  const growing = !summary && !end && /^\s*<summary>/.test(inner);
  const head = summary?.[1] ?? (growing ? inner.replace(/^\s*<summary>/, '') : '');
  const body = summary ? inner.slice(summary[0].length) : growing ? '' : inner;
  const title = addInline([], lexInline(head.trim(), parse), {}, parse);
  return {
    block: {
      kind: 'details',
      summary: title.length > 0 ? title : [{ text: 'Details' }],
      blocks: blocksOf(lex(body, parse), depth + 1, parse),
    },
    used: end?.used ?? tokens.length - at,
    rest: end && raw.slice(end.after).trim() !== '' ? lex(raw.slice(end.after), parse) : [],
  };
}

function blocksOf(source: readonly Token[], depth: number, parse: Parse): AnswerBlock[] {
  const blocks: AnswerBlock[] = [];
  const tokens = [...source];
  // The box of "- [ ] Milch" comes as a token of its own before the item's text.
  let box: AnswerSpan[] = [];
  const paragraph = (text: AnswerSpan[]) => {
    const spans = [...box, ...text];
    box = [];
    if (spans.some((span) => span.text.trim() !== '')) blocks.push({ kind: 'paragraph', spans });
  };
  for (let at = 0; at < tokens.length; at += 1) {
    const token = tokens[at]!;
    switch (token.type) {
      case 'space':
        break;
      case 'def':
        readNotes(token.raw, parse);
        break;
      case 'heading': {
        const spans = addInline([], token.tokens, {}, parse);
        if (token.raw.trimStart().startsWith('#')) {
          if (spans.length > 0)
            blocks.push({ kind: 'heading', level: (token as Tokens.Heading).depth, spans });
        } else {
          // "Fertig.\n---": the agent means a line under its sentence, not a heading.
          paragraph(spans);
          blocks.push({ kind: 'rule' });
        }
        break;
      }
      case 'list':
        if (depth < MAX_DEPTH) blocks.push(listOf(token as Tokens.List, depth, parse));
        else paragraph([{ text: token.raw.trim() }]);
        break;
      case 'blockquote':
        if (depth < MAX_DEPTH)
          blocks.push({ kind: 'quote', blocks: blocksOf(token.tokens ?? [], depth + 1, parse) });
        else paragraph([{ text: token.raw.trim() }]);
        break;
      case 'code': {
        const { text } = token as Tokens.Code;
        if (text.trim() !== '') blocks.push({ kind: 'code', text });
        break;
      }
      case 'hr':
        blocks.push({ kind: 'rule' });
        break;
      case 'table':
        blocks.push(tableOf(token as Tokens.Table, parse));
        break;
      case 'html': {
        const details =
          depth < MAX_DEPTH && DETAILS.test(token.raw)
            ? detailsAt(tokens, at, depth, parse)
            : undefined;
        if (details) {
          blocks.push(details.block);
          // What followed "</details>" is read next, as if it had always stood there.
          tokens.splice(at, details.used, ...details.rest);
          at -= 1;
        } else if (!BREAK_TAG.test(token.raw.trim())) paragraph([{ text: token.raw.trim() }]);
        break;
      }
      case 'checkbox':
        box = addInline([], [token], {}, parse);
        break;
      default:
        if ((token.type === 'paragraph' || token.type === 'text') && readNotes(token.raw, parse))
          break;
        paragraph(
          addInline([], 'tokens' in token && token.tokens ? token.tokens : [token], {}, parse),
        );
    }
  }
  return blocks;
}

const SUPERSCRIPT = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const superscript = (number: number) =>
  [...String(number)].map((digit) => SUPERSCRIPT[Number(digit)]).join('');

/**
 * REQ-025: "[^1]" whose text the answer has becomes a small number, counted in the order they
 * are first named; while the answer is written each is, since the texts come at its end.
 */
function numberNotes(blocks: readonly AnswerBlock[], parse: Parse, numbers: Map<string, number>) {
  const spansOf = (spans: AnswerSpan[]): AnswerSpan[] => {
    if (!spans.some((span) => span.text.includes('[^'))) return spans;
    return spans.flatMap((span) => {
      if (span.code || span.url || !span.text.includes('[^')) return [span];
      const { text, ...style } = span;
      const parts: AnswerSpan[] = [];
      let from = 0;
      for (const mark of text.matchAll(NOTE_MARK)) {
        const id = mark[1]!;
        if (!parse.notes.has(id) && !parse.streaming) continue;
        if (!numbers.has(id)) numbers.set(id, numbers.size + 1);
        const number = numbers.get(id)!;
        if (mark.index > from) parts.push({ ...style, text: text.slice(from, mark.index) });
        parts.push({ text: superscript(number), note: number });
        from = mark.index + mark[0].length;
      }
      if (from < text.length) parts.push({ ...style, text: text.slice(from) });
      return parts;
    });
  };
  for (const block of blocks) {
    switch (block.kind) {
      case 'paragraph':
      case 'heading':
        block.spans = spansOf(block.spans);
        break;
      case 'list':
        for (const item of block.items) numberNotes(item.blocks, parse, numbers);
        break;
      case 'quote':
        numberNotes(block.blocks, parse, numbers);
        break;
      case 'details':
        block.summary = spansOf(block.summary);
        numberNotes(block.blocks, parse, numbers);
        break;
      case 'table':
        block.head = block.head.map(spansOf);
        block.rows = block.rows.map((row) => row.map(spansOf));
        break;
    }
  }
}

/** The footnotes in the order of their numbers; one nobody names comes last, not lost. */
function notesBlock(parse: Parse, numbers: Map<string, number>): AnswerBlock {
  for (const id of parse.notes.keys()) if (!numbers.has(id)) numbers.set(id, numbers.size + 1);
  const notes: AnswerNote[] = [];
  for (const [id, number] of numbers) {
    const text = parse.notes.get(id);
    if (text) notes.push({ number, spans: addInline([], lexInline(text, parse), {}, parse) });
  }
  return { kind: 'notes', notes };
}

/**
 * The answer as blocks for the app's components. `streaming`: the text still grows, so a half
 * written mark at its end is closed or held back instead of shown (AC-048).
 */
export function answerBlocks(
  text: string,
  streaming = false,
  options: { breaks?: boolean } = {},
): AnswerBlock[] {
  // "•" is no Markdown bullet, but the agent writes it.
  const source = (streaming ? closeOpenEnd(text) : text).replace(/^(\s*)•\s+/gm, '$1- ');
  const asText: AnswerBlock[] = [{ kind: 'paragraph', spans: [{ text }] }];
  if (ENDLESS_NESTING.test(source)) return asText;
  try {
    const parse: Parse = { streaming, notes: new Map(), breaks: options.breaks ?? false };
    const blocks = blocksOf(lex(source, parse), 0, parse);
    if (parse.notes.size === 0 && !(streaming && source.includes('[^'))) return blocks;
    const numbers = new Map<string, number>();
    numberNotes(blocks, parse, numbers);
    if (parse.notes.size > 0) blocks.push(notesBlock(parse, numbers));
    return blocks;
  } catch {
    // Nesting over many lines can still end its stack. The text stays readable.
    return asText;
  }
}
