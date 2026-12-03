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
  /** Spec 0067: an https link of the answer; opened in the app's way (in-app view on iPhone). */
  url?: string;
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
  | { kind: 'table'; align: AnswerAlign[]; head: AnswerSpan[][]; rows: AnswerSpan[][][] };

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

function addLink(spans: AnswerSpan[], token: Tokens.Link, style: Style): void {
  if (!isHttps(token.href)) {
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
  const label = addInline([], token.tokens, { ...style, url: token.href });
  for (const { text, ...own } of label) push(spans, text, own);
  const text = label.map((span) => span.text).join('');
  push(spans, realHost(text, token.href), { ...style, url: token.href });
}

function addInline(
  spans: AnswerSpan[],
  tokens: readonly Token[] | undefined,
  style: Style,
): AnswerSpan[] {
  for (const token of tokens ?? []) {
    switch (token.type) {
      case 'strong':
        addInline(spans, token.tokens, { ...style, bold: true });
        break;
      case 'em':
        addInline(spans, token.tokens, { ...style, italic: true });
        break;
      case 'del':
        // "(~30–~40 g)" is "about" twice, not struck through; only "~~" strikes.
        if (token.raw.startsWith('~~')) addInline(spans, token.tokens, { ...style, strike: true });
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
        addLink(spans, token as Tokens.Link, style);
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
      case 'html':
        push(spans, BREAK_TAG.test(token.raw.trim()) ? '\n' : token.raw, style);
        break;
      case 'escape':
        push(spans, (token as Tokens.Escape).text, style);
        break;
      default:
        if ('tokens' in token && token.tokens) addInline(spans, token.tokens, style);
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

function tableOf(token: Tokens.Table): AnswerBlock {
  const spansOf = (cell: Tokens.TableCell) => addInline([], cell.tokens, {});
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

function listOf(token: Tokens.List, depth: number): AnswerBlock {
  let last: number | undefined;
  const items = token.items.map((item): AnswerListItem => {
    const blocks = blocksOf(item.tokens, depth + 1);
    if (!token.ordered) return { blocks };
    // The item's own number: "24. Dezember", "26. Dezember" are no list that counts on. Only a
    // model that numbers every item "1." is counted for.
    const own = Number.parseInt(item.raw.trim(), 10);
    last = last !== undefined && !(own > last) ? last + 1 : own;
    return { marker: `${last}.`, blocks };
  });
  return { kind: 'list', items };
}

function blocksOf(tokens: readonly Token[], depth: number): AnswerBlock[] {
  const blocks: AnswerBlock[] = [];
  // The box of "- [ ] Milch" comes as a token of its own before the item's text.
  let box: AnswerSpan[] = [];
  const paragraph = (text: AnswerSpan[]) => {
    const spans = [...box, ...text];
    box = [];
    if (spans.some((span) => span.text.trim() !== '')) blocks.push({ kind: 'paragraph', spans });
  };
  for (const token of tokens) {
    switch (token.type) {
      case 'space':
      case 'def':
        break;
      case 'heading': {
        const spans = addInline([], token.tokens, {});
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
        if (depth < MAX_DEPTH) blocks.push(listOf(token as Tokens.List, depth));
        else paragraph([{ text: token.raw.trim() }]);
        break;
      case 'blockquote':
        if (depth < MAX_DEPTH)
          blocks.push({ kind: 'quote', blocks: blocksOf(token.tokens ?? [], depth + 1) });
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
        blocks.push(tableOf(token as Tokens.Table));
        break;
      case 'html':
        if (!BREAK_TAG.test(token.raw.trim())) paragraph([{ text: token.raw.trim() }]);
        break;
      case 'checkbox':
        box = addInline([], [token], {});
        break;
      default:
        paragraph(addInline([], 'tokens' in token && token.tokens ? token.tokens : [token], {}));
    }
  }
  return blocks;
}

/**
 * The answer as blocks for the app's components. `streaming`: the text still grows, so a half
 * written mark at its end is closed or held back instead of shown (AC-048).
 */
export function answerBlocks(text: string, streaming = false): AnswerBlock[] {
  // "•" is no Markdown bullet, but the agent writes it.
  const source = (streaming ? closeOpenEnd(text) : text).replace(/^(\s*)•\s+/gm, '$1- ');
  const asText: AnswerBlock[] = [{ kind: 'paragraph', spans: [{ text }] }];
  if (ENDLESS_NESTING.test(source)) return asText;
  try {
    return blocksOf(new AnswerLexer({ gfm: true }).lex(source), 0);
  } catch {
    // Nesting over many lines can still end its stack. The text stays readable.
    return asText;
  }
}
