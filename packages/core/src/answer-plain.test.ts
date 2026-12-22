import { describe, expect, it } from 'vitest';

import { inlineSpans, markdownPlainText } from './answer-plain';

describe('spec 0193, REQ-012: an answer as plain text („Kopieren“)', () => {
  it('AC-019: bold and italic lose their marks', () => {
    expect(markdownPlainText('Ich schlage **R11K Klopapier** für die _Liste_ vor.')).toBe(
      'Ich schlage R11K Klopapier für die Liste vor.',
    );
  });

  it('AC-020: lists, a table, a link, a heading and code read as text', () => {
    const markdown = [
      '## Plan',
      '',
      '- **Lasagne** am Di',
      '- Curry',
      '',
      '1. Einkaufen',
      '2. Kochen',
      '',
      '| Tag | Gericht |',
      '| --- | --- |',
      '| Di | Lasagne |',
      '',
      'Mehr bei [Chefkoch](https://www.chefkoch.de/rezept) und https://example.com/a',
      '',
      '`code` bleibt',
    ].join('\n');
    expect(markdownPlainText(markdown)).toBe(
      [
        'Plan',
        '',
        '• Lasagne am Di',
        '• Curry',
        '',
        '1. Einkaufen',
        '2. Kochen',
        '',
        'Tag · Gericht',
        'Di · Lasagne',
        '',
        'Mehr bei Chefkoch (https://www.chefkoch.de/rezept) und https://example.com/a',
        '',
        'code bleibt',
      ].join('\n'),
    );
  });

  it('a footnote stays as its number with the text at the end', () => {
    expect(markdownPlainText('Frisch[^1]\n\n[^1]: vom Markt')).toBe('Frisch¹\n\n¹ vom Markt');
  });
});

describe('spec 0193, REQ-011: one line of inline Markdown (Rückfrage)', () => {
  it('AC-018: the bold name is a bold span, the marks are gone', () => {
    expect(inlineSpans('Welches **Mango-Curry** meinst du?')).toEqual([
      { text: 'Welches ' },
      { text: 'Mango-Curry', bold: true },
      { text: ' meinst du?' },
    ]);
  });

  it('a line that would be a block (heading, list) stays its text', () => {
    expect(inlineSpans('# Wie viele?')).toEqual([{ text: 'Wie viele?' }]);
    expect(inlineSpans('- Abend oder Mittag?')).toEqual([{ text: 'Abend oder Mittag?' }]);
  });
});
