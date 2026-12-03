import { Tokenizer } from 'marked';
import { describe, expect, it, vi } from 'vitest';

import { answerBlocks, type AnswerBlock, type AnswerSpan } from './answer-blocks';

const p = (...spans: AnswerSpan[]): AnswerBlock => ({ kind: 'paragraph', spans });
const t = (text: string): AnswerSpan => ({ text });
const b = (text: string): AnswerSpan => ({ text, bold: true });

const spanText = (spans: readonly AnswerSpan[]) => spans.map((span) => span.text).join('');

/** What a person would read, block by block. */
function shown(blocks: readonly AnswerBlock[]): string {
  return blocks
    .map((block) => {
      switch (block.kind) {
        case 'paragraph':
        case 'heading':
          return spanText(block.spans);
        case 'list':
          return block.items
            .map((item) => `${item.marker ?? '•'} ${shown(item.blocks)}`)
            .join('\n');
        case 'quote':
          return shown(block.blocks);
        case 'code':
          return block.text;
        case 'rule':
          return '———';
        case 'table':
          return [block.head, ...block.rows]
            .map((row) => row.map((cell) => spanText(cell)).join('\t'))
            .join('\n');
      }
    })
    .join('\n');
}

describe('answer text (spec 0075, REQ-020)', () => {
  it('paragraphs, headings, bullets and bold names', () => {
    expect(
      answerBlocks(
        'Drei Häuser in **Mitte**.\n\n### Crackers\nVersteckt.\n- Für Vegetarier: **stark**\n* Atmosphäre: dunkel\n\nEher klassisch?',
      ),
    ).toEqual([
      p(t('Drei Häuser in '), b('Mitte'), t('.')),
      { kind: 'heading', level: 3, spans: [t('Crackers')] },
      p(t('Versteckt.')),
      { kind: 'list', items: [{ blocks: [p(t('Für Vegetarier: '), b('stark'))] }] },
      { kind: 'list', items: [{ blocks: [p(t('Atmosphäre: dunkel'))] }] },
      p(t('Eher klassisch?')),
    ]);
    expect(answerBlocks('• eins\n• zwei')).toEqual([
      { kind: 'list', items: [{ blocks: [p(t('eins'))] }, { blocks: [p(t('zwei'))] }] },
    ]);
  });

  it('AC-046: numbered and nested lists keep their numbers', () => {
    expect(answerBlocks('1. Teig\n   - Mehl\n   - Wasser\n2. Soße\n\n   Mit Deckel.')).toEqual([
      {
        kind: 'list',
        items: [
          {
            marker: '1.',
            blocks: [
              p(t('Teig')),
              { kind: 'list', items: [{ blocks: [p(t('Mehl'))] }, { blocks: [p(t('Wasser'))] }] },
            ],
          },
          { marker: '2.', blocks: [p(t('Soße')), p(t('Mit Deckel.'))] },
        ],
      },
    ]);
    const markers = (text: string) =>
      answerBlocks(text).flatMap((block) =>
        block.kind === 'list' ? block.items.map((item) => item.marker) : [],
      );
    // Models number every item "1."; the dates of two days are no list that counts on.
    expect(markers('1. a\n1. b\n1. c')).toEqual(['1.', '2.', '3.']);
    expect(markers('24. Dezember: A\n26. Dezember: B')).toEqual(['24.', '26.']);
  });

  it('AC-046: italic, struck, inline code, code block, quote, rule and checkboxes', () => {
    expect(answerBlocks('*kursiv*, ***beides***, ~~alt~~ und `a < b`')).toEqual([
      p(
        { text: 'kursiv', italic: true },
        t(', '),
        { text: 'beides', bold: true, italic: true },
        t(', '),
        { text: 'alt', strike: true },
        t(' und '),
        { text: 'a < b', code: true },
      ),
    ]);
    expect(
      answerBlocks('```js\nlet a = "**x**";\n```\n\n> Tipp: *kalt*\n> stellen\n\n---'),
    ).toEqual([
      { kind: 'code', text: 'let a = "**x**";' },
      {
        kind: 'quote',
        blocks: [p(t('Tipp: '), { text: 'kalt', italic: true }, t(' stellen'))],
      },
      { kind: 'rule' },
    ]);
    expect(shown(answerBlocks('- [ ] Milch\n- [x] Brot'))).toBe('• ☐ Milch\n• ☑ Brot');
  });

  it('a line above "---" stays a paragraph, "~30 g" is no strike, breaks and entities are read', () => {
    expect(answerBlocks('Fertig.\n---\nWeiter')).toEqual([
      p(t('Fertig.')),
      { kind: 'rule' },
      p(t('Weiter')),
    ]);
    expect(shown(answerBlocks('etwa (~30–~40 g) je Person'))).toBe('etwa (~30–~40 g) je Person');
    expect(shown(answerBlocks('eins  \nzwei\ndrei<br>vier &amp; 5&nbsp;g'))).toBe(
      'eins\nzwei drei\nvier & 5 g',
    );
  });

  it('spec 0067: Markdown links and bare https addresses are links; other schemes stay text', () => {
    expect(
      answerBlocks(
        'Rezept bei [Chefkoch](https://www.chefkoch.de/r/1) und https://koch.de/dal. [x](javascript:alert(1))',
      ),
    ).toEqual([
      p(
        t('Rezept bei '),
        { text: 'Chefkoch', url: 'https://www.chefkoch.de/r/1' },
        t(' und '),
        { text: 'koch.de/dal', url: 'https://koch.de/dal' },
        t('. [x](javascript:alert(1))'),
      ),
    ]);
    expect(answerBlocks('„https://koch.de/dal“ **[Dal](https://koch.de)**')).toEqual([
      p(t('„'), { text: 'koch.de/dal', url: 'https://koch.de/dal' }, t('“ '), {
        text: 'Dal',
        bold: true,
        url: 'https://koch.de',
      }),
    ]);
    for (const text of [
      '[x](http://a.de)',
      '[x](data:text/html,hi)',
      '[x](//a.de)',
      '[x](/rezepte)',
      'www.a.de und a@b.de',
      '[x](HTTPS:evil)',
    ])
      expect(answerBlocks(text), text).toEqual([p(t(text))]);
  });

  it('release security check: a link text that names another address shows where it leads', () => {
    const evil = 'https://boese.example/login';
    const link = (text: string, url = evil) => answerBlocks(`[${text}](${url})`);
    for (const text of [
      'chefkoch.de',
      'https://www.chefkoch.de/r/1',
      'Zu chefkoch.de',
      'müller.de',
    ])
      expect(link(text), text).toEqual([p({ text: `${text} (boese.example)`, url: evil })]);
    expect(link('**chefkoch**.de')).toEqual([
      p({ text: 'chefkoch', bold: true, url: evil }, { text: '.de (boese.example)', url: evil }),
    ]);
    // "name@" before the host is no host.
    expect(link('chefkoch.de', 'https://chefkoch.de@boese.example/')).toEqual([
      p({ text: 'chefkoch.de (boese.example)', url: 'https://chefkoch.de@boese.example/' }),
    ]);
    expect(answerBlocks(`![chefkoch.de](${evil})`)).toEqual([
      p({ text: 'chefkoch.de (boese.example)', url: evil }),
    ]);
  });

  it('release security check: a text without an address, or with the right one, stays as it is', () => {
    for (const [text, url] of [
      ['Chefkoch', 'https://www.chefkoch.de/r/1'],
      ['chefkoch.de', 'https://www.chefkoch.de/r/1'],
      ['www.chefkoch.de/r/1', 'https://chefkoch.de/r/1'],
      ['Chefkoch.de', 'https://mein.chefkoch.de/'],
      ['z.B. Dal am 24.12.2026 für 3.50', 'https://koch.de/dal'],
    ] as const)
      expect(answerBlocks(`[${text}](${url})`), text).toEqual([p({ text, url })]);
    expect(shown(answerBlocks('[müller.de](https://müller.de/)'))).toBe('müller.de');
  });

  it('AC-049: raw HTML stays text and an image is never loaded, only linked', () => {
    expect(shown(answerBlocks('a <b>x</b> <script>alert(1)</script>'))).toBe(
      'a <b>x</b> <script>alert(1)</script>',
    );
    expect(answerBlocks('<img src="https://a.de/x.png" onerror="alert(1)">')).toEqual([
      p(t('<img src="https://a.de/x.png" onerror="alert(1)">')),
    ]);
    expect(answerBlocks('![Foto](https://a.de/x.png) ![y](http://a.de/y.png)')).toEqual([
      p({ text: 'Foto', url: 'https://a.de/x.png' }, t(' ![y](http://a.de/y.png)')),
    ]);
  });
});

describe('tables (spec 0075, AC-047)', () => {
  it('AC-047: head, rows, marks in cells; columns of numbers align right', () => {
    expect(
      answerBlocks(
        'Plan:\n| Tag | Gericht | Menge |\n|---|:--|---|\n| Mo | **Dal**<br>mit Reis | 300 g |\n| Di | a \\| b | – |',
      ),
    ).toEqual([
      p(t('Plan:')),
      {
        kind: 'table',
        align: ['left', 'left', 'right'],
        head: [[t('Tag')], [t('Gericht')], [t('Menge')]],
        rows: [
          [[t('Mo')], [b('Dal'), t('\nmit Reis')], [t('300 g')]],
          [[t('Di')], [t('a | b')], [t('–')]],
        ],
      },
    ]);
  });

  it('AC-047: what counts as a number, and the alignment the answer asks for', () => {
    const align = (cells: string[], rule = '---') => {
      const [table] = answerBlocks(
        `| x |\n| ${rule} |\n${cells.map((c) => `| ${c} |`).join('\n')}`,
      );
      return table?.kind === 'table' ? table.align[0] : undefined;
    };
    for (const cells of [
      ['4', '12'],
      ['12,50 €', '1.200 €'],
      ['ca. 30 Min.', '1–2 Std.'],
      ['~ 85 %', ''],
      ['**4**', '½ TL'],
    ])
      expect(align(cells), cells.join()).toBe('right');
    for (const cells of [['4', 'viele'], ['Mo, 07.12.'], ['3 Eier und Milch'], ['', '–'], ['a 1']])
      expect(align(cells), cells.join()).toBe('left');
    expect(align(['4'], ':--')).toBe('left');
    expect(align(['a'], ':-:')).toBe('center');
    expect(align(['a'], '--:')).toBe('right');
  });

  it('AC-047: uneven rows are filled up or cut to the head', () => {
    const [table] = answerBlocks('| a | b |\n|---|---|\n| 1 |\n| 1 | 2 | 3 |');
    expect(table).toMatchObject({
      rows: [
        [[t('1')], []],
        [[t('1')], [t('2')]],
      ],
    });
  });
});

describe('while the answer is written (spec 0075, AC-048)', () => {
  const ANSWER = `Für **Mo** und *Di* nimm das **Linsen-Dal (vegan)**, siehe [Chefkoch](https://www.chefkoch.de/r/1) und \`Notiz\`.

## Plan **heute**

| Tag | Gericht | Menge |
|---|:--:|--:|
| Mo | **Dal** mit *Reis* | 300 g |
| Di | [Rest](https://a.de/b) | – |

- **Gemüse:** Möhren
  - ***frisch***
- Kühlregal

1. Kochen
2. Essen

> **Tipp:** kalt

---

\`\`\`
roh
\`\`\`

Passt das?`;

  it('AC-048: no half Markdown shows at any point of a whole answer', () => {
    for (let end = 1; end <= ANSWER.length; end += 1) {
      const text = shown(answerBlocks(ANSWER.slice(0, end), true));
      expect(text, JSON.stringify(ANSWER.slice(0, end).slice(-60))).not.toMatch(
        /[|*`#[\]>]|--|\(h|• *$|• *\n|\d\. *$/,
      );
    }
    expect(answerBlocks(ANSWER, true)).toEqual(answerBlocks(ANSWER));
  });

  it('AC-048: open bold is bold at once, an open table stands from its head on', () => {
    expect(answerBlocks('Das **Crack', true)).toEqual([p(t('Das '), b('Crack'))]);
    expect(answerBlocks('Das **', true)).toEqual([p(t('Das '))]);
    expect(answerBlocks('Plan:\n\n| Tag | Ger', true)).toEqual([p(t('Plan:'))]);
    const head = { kind: 'table', head: [[t('Tag')], [t('Gericht')]], rows: [] };
    expect(answerBlocks('| Tag | Gericht |\n', true)).toMatchObject([head]);
    expect(answerBlocks('| Tag | Gericht |\n|--', true)).toMatchObject([head]);
    expect(answerBlocks('| Tag | Gericht |\n|---|---|\n|', true)).toMatchObject([head]);
    expect(answerBlocks('| Tag | Gericht |\n|---|---|\n| Mo', true)).toMatchObject([
      { rows: [[[t('Mo')], []]] },
    ]);
  });

  it('AC-048: text that only looks like Markdown stays as it is', () => {
    for (const text of ['2 * 3 = 6', 'a_b und c', 'Preis: 5', 'x | y', 'C#', 'a > b'])
      expect(shown(answerBlocks(text, true)), text).toBe(text);
  });

  it('a finished answer loses nothing: open marks stay text', () => {
    expect(answerBlocks('Das **Crack')).toEqual([p(t('Das **Crack'))]);
    expect(shown(answerBlocks('| Tag | Ger'))).toBe('| Tag | Ger');
  });
});

describe('malformed and huge answers (spec 0075, AC-049)', () => {
  it('AC-049: nothing, blanks and lone marks', () => {
    for (const text of ['', '\n', '   ', '\n\n\n']) expect(answerBlocks(text)).toEqual([]);
    for (const text of ['**', '|', '[', '```', '- ', '#', '>', '![', '\\', '||||\n|-|'])
      expect(() => answerBlocks(text) && answerBlocks(text, true), text).not.toThrow();
  });

  it('AC-049: endless or deeply nested marks neither throw nor hang', () => {
    const n = 10_000;
    const inputs = [
      '**a '.repeat(n),
      '[a]('.repeat(n),
      '> '.repeat(n),
      '1. '.repeat(n),
      '- '.repeat(n),
      '`'.repeat(n),
      '|'.repeat(n),
      '<'.repeat(n),
      '['.repeat(n),
      ' '.repeat(n) + 'x',
      Array.from({ length: 100 }, (_, depth) => `${'  '.repeat(depth)}- a`).join('\n'),
    ];
    for (const text of inputs)
      for (const streaming of [false, true])
        expect(Array.isArray(answerBlocks(text, streaming)), text.slice(0, 10)).toBe(true);
    // A hang fails by the limit below; measured it takes well under a second on a quiet machine.
  }, 30_000);

  it('release security check: a paragraph of endless marks is its text, its marks are never paired', () => {
    // `marked` looks for a partner of every mark in the rest of the paragraph: quadratic. Counted
    // are its looks, not the time.
    const looks = [vi.spyOn(Tokenizer.prototype, 'emStrong'), vi.spyOn(Tokenizer.prototype, 'del')];
    try {
      for (const unit of [')**a', ')_a', ')~~a']) {
        const text = unit.repeat(5000);
        expect(answerBlocks(text)).toEqual([p(t(text))]);
        expect(answerBlocks(`- ${text}`)).toEqual([
          { kind: 'list', items: [{ blocks: [p(t(text))] }] },
        ]);
      }
      expect(looks.reduce((sum, spy) => sum + spy.mock.calls.length, 0)).toBeLessThan(100);
    } finally {
      for (const spy of looks) spy.mockRestore();
    }
  });

  it('release security check: long normal answers keep their marks', () => {
    const paragraph = 'Nimm **Möhren** und *Dill* dazu. '.repeat(100).trim();
    const list = Array.from({ length: 400 }, (_, at) => `- **Zutat ${at}:** *frisch*`).join('\n');
    const blocks = answerBlocks(`${paragraph}\n\n${list}\n\n${paragraph}`);
    const text = shown(blocks);
    expect(text).not.toContain('*');
    expect(text).toContain('Zutat 399');
    expect(blocks).toHaveLength(3);
  });

  it('AC-049: thousands of nested quotes or lists in one line are shown as their text', () => {
    for (const mark of ['> ', '1. ', '- '])
      expect(answerBlocks(mark.repeat(5000) + 'x')).toEqual([p(t(mark.repeat(5000) + 'x'))]);
    expect(answerBlocks('-'.repeat(200))).toEqual([{ kind: 'rule' }]);
  });

  it('AC-049: deep nesting ends in text instead of ever narrower blocks', () => {
    const depth = (blocks: readonly AnswerBlock[]): number =>
      Math.max(
        0,
        ...blocks.map((block) => {
          if (block.kind === 'quote') return 1 + depth(block.blocks);
          if (block.kind === 'list')
            return 1 + Math.max(0, ...block.items.map((item) => depth(item.blocks)));
          return 0;
        }),
      );
    const text = Array.from({ length: 30 }, (_, at) => `${'  '.repeat(at)}- e${at}`).join('\n');
    const blocks = answerBlocks(text);
    expect(depth(blocks)).toBeLessThanOrEqual(6);
    expect(shown(blocks)).toContain('e29');
  });
});
