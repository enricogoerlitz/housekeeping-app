import { describe, expect, it } from 'vitest';

import { answerToAnnounce, inlineSpans, markdownPlainText } from './answer-plain';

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

// Spec 0194, REQ-011 (Y11-18) moved here from the app; spec 0214 (Z14-05): plain text, no "**".
describe('the live region of the chat says the last complete answer', () => {
  const user = { role: 'user', text: 'Hallo', status: 'done' } as const;
  const streaming = { role: 'assistant', text: 'Hal', status: 'streaming' } as const;

  it('spec 0194 AC-022: only a complete answer is announced, not one opened from „Verlauf“', () => {
    expect(answerToAnnounce([user, streaming])).toBeUndefined();
    expect(answerToAnnounce([user, { ...streaming, status: 'waiting', text: '' }])).toBeUndefined();
    expect(answerToAnnounce([user, { ...streaming, status: 'done', text: 'Hallo!' }])).toBe(
      'Hallo!',
    );
    expect(
      answerToAnnounce([user, { ...streaming, status: 'done', loaded: true }]),
    ).toBeUndefined();
    expect(answerToAnnounce([])).toBeUndefined();
    expect(
      answerToAnnounce([{ ...streaming, status: 'done', text: 'x'.repeat(2000) }])?.length,
    ).toBeLessThanOrEqual(401);
  });

  it('AC-020 (Z14-05): the announcement is plain text without Markdown marks', () => {
    const text = 'Ich schlage vor, **R14Z Suppe** vom _Sonntag_ zu verschieben:\n\n- **Mo** frei';
    const said = answerToAnnounce([user, { ...streaming, status: 'done', text }]);
    expect(said).toBe('Ich schlage vor, R14Z Suppe vom Sonntag zu verschieben:\n\n• Mo frei');
    expect(said).not.toMatch(/[*_]/);
  });
});
