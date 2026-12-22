import { answerBlocks, type AnswerBlock, type AnswerSpan } from './answer-blocks';

// Spec 0193 (K11-04, K11-15): the agent's Markdown without its marks – "Kopieren" under an answer
// gives text for a messenger or a note, a survey's question shows its bold words without "**".

/** A bare address shows shortened ("example.com/a"); in text it is the address itself. */
function spanText(span: AnswerSpan): string {
  if (!span.url) return span.text;
  const shown = span.text.replace(/…$/, '');
  const bare = span.url.replace(/^https?:\/\/(?:www\.)?/, '');
  return span.text === span.url || bare.startsWith(shown) ? span.url : `${span.text} (${span.url})`;
}

const spansText = (spans: readonly AnswerSpan[]): string => spans.map(spanText).join('');

function blockLines(block: AnswerBlock): string[] {
  switch (block.kind) {
    case 'paragraph':
    case 'heading':
      return [spansText(block.spans)];
    case 'list':
      return block.items.flatMap((item) => {
        const [first = '', ...rest] = blocksText(item.blocks).split('\n');
        return [`${item.marker ?? '•'} ${first}`, ...rest.map((line) => `  ${line}`)];
      });
    case 'quote':
      return blocksText(block.blocks).split('\n');
    case 'code':
      return [block.text];
    case 'rule':
      return ['—'];
    case 'table':
      return [block.head, ...block.rows].map((row) => row.map(spansText).join(' · '));
    case 'details':
      return [spansText(block.summary), blocksText(block.blocks)];
    case 'notes':
      return block.notes.map((note) => `${superscript(note.number)} ${spansText(note.spans)}`);
  }
}

const SUPERSCRIPT = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const superscript = (number: number) =>
  String(number)
    .split('')
    .map((digit) => SUPERSCRIPT[Number(digit)] ?? digit)
    .join('');

function blocksText(blocks: readonly AnswerBlock[]): string {
  // Items of a list stand line by line; other blocks apart by an empty line.
  return blocks
    .map((block) => blockLines(block).join('\n'))
    .join('\n\n')
    .replace(/\n{3,}/g, '\n\n');
}

/** REQ-012: the whole answer as plain text. */
export function markdownPlainText(markdown: string): string {
  return blocksText(answerBlocks(markdown)).trim();
}

/** REQ-011: one line of Markdown as spans (bold, italic …); a block mark stays out. */
export function inlineSpans(text: string): AnswerSpan[] {
  let [block] = answerBlocks(text);
  // "- Abend oder Mittag?" is a list of one item: its text.
  while (block?.kind === 'list' || block?.kind === 'quote')
    block = block.kind === 'list' ? block.items[0]?.blocks[0] : block.blocks[0];
  if (block?.kind === 'paragraph' || block?.kind === 'heading') return block.spans;
  return [{ text: markdownPlainText(text) }];
}
