import { describe, expect, it } from 'vitest';

import { chatMarkdown, messageMarkdown, messagePlainText } from './agent-markdown';

// Spec 0069, REQ-007 (AC-011): a chat as Markdown, for the clipboard or the share menu.

describe('chatMarkdown', () => {
  it('AC-011: the title as #, each message under ## Du / ## Agent, cards as a list of names', () => {
    const markdown = chatMarkdown('Vegetarisch, lange nicht', [
      { role: 'user', parts: ['Was kochen wir?'] },
      {
        role: 'assistant',
        parts: ['Drei Ideen:', ['Mango-Curry', 'Lasagne'], 'Soll ich eins einplanen?'],
      },
      { role: 'user', parts: ['Ja, das Curry'] },
    ]);
    expect(markdown).toBe(
      [
        '# Vegetarisch, lange nicht',
        '',
        '## Du',
        '',
        'Was kochen wir?',
        '',
        '## Agent',
        '',
        'Drei Ideen:',
        '',
        '- Mango-Curry',
        '- Lasagne',
        '',
        'Soll ich eins einplanen?',
        '',
        '## Du',
        '',
        'Ja, das Curry',
        '',
      ].join('\n'),
    );
  });

  it('AC-011 (spec 0171, AC-016): without a title it is "KI-Agent"; empty parts and empty messages are left out', () => {
    const markdown = chatMarkdown(undefined, [
      { role: 'user', parts: ['  '] },
      { role: 'assistant', parts: ['', [], 'Hallo'] },
    ]);
    expect(markdown).toBe(['# KI-Agent', '', '## Agent', '', 'Hallo', ''].join('\n'));
  });
});

describe('messageMarkdown', () => {
  it('AC-011: one message without a heading, for "Kopieren"', () => {
    expect(messageMarkdown(['Hier:', ['Mango-Curry']])).toBe('Hier:\n\n- Mango-Curry');
  });

  it('spec 0193, AC-019: "Kopieren" gives the message as plain text, cards as bullets', () => {
    expect(messagePlainText(['Ich schlage **R11K Klopapier** vor.', ['Mango-Curry']])).toBe(
      'Ich schlage R11K Klopapier vor.\n\n• Mango-Curry',
    );
  });
});
