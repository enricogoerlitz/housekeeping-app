import { describe, expect, it } from 'vitest';

import { editWhileDictating, keepCaret, liveSegment, liveWords } from './dictation-edit';

// Spec 0068, Nachtrag 04.12.2026 (REQ-004): typing while the dictation runs. The field shows the
// person's text with the live words at the insert point; an edit keeps what she typed, the words
// that come later go only to that point, and none of them twice.

describe('liveWords', () => {
  it('AC-021: nothing taken over yet: the whole transcript', () => {
    expect(liveWords('Zwei Rezepte', '')).toBe('Zwei Rezepte');
  });

  it('AC-021: the words after those an edit took over', () => {
    expect(liveWords('Zwei Rezepte mit Linsen', 'Zwei Rezepte')).toBe('mit Linsen');
    expect(liveWords('Zwei Rezepte', 'Zwei Rezepte')).toBe('');
  });

  it('AC-021: a word the recogniser finished after the edit is not added a second time', () => {
    expect(liveWords('Ich möchte Nudeln mit Soße', 'Ich möchte Nudel')).toBe('mit Soße');
    expect(liveWords('Ich möchte Pizza', 'Ich mochte')).toBe('Pizza');
  });
});

describe('liveSegment', () => {
  it('shows the live words at the insert point and says where they stand', () => {
    expect(liveSegment('Bitte', { start: 5, end: 5 }, 'Zwei Rezepte')).toEqual({
      text: 'Bitte Zwei Rezepte',
      start: 6,
      end: 18,
    });
  });

  it('without live words the field shows its text; the segment is the insert point', () => {
    expect(liveSegment('Bitte', { start: 2, end: 2 }, '')).toEqual({
      text: 'Bitte',
      start: 2,
      end: 2,
    });
  });
});

describe('editWhileDictating', () => {
  const at = (index: number) => ({ start: index, end: index });

  it('AC-019: typing before the live words changes the text; the insert point moves along', () => {
    // "Bitte Zwei Rezepte" shown; "Hallo, " typed at the start.
    expect(
      editWhileDictating(
        { value: 'Bitte', anchor: at(5), heard: 'Zwei Rezepte', taken: '' },
        'Hallo, Bitte Zwei Rezepte',
      ),
    ).toEqual({ value: 'Hallo, Bitte', anchor: 12, taken: '' });
  });

  it('AC-019: typing after the live words stays after them', () => {
    expect(
      editWhileDictating(
        { value: 'Hallo', anchor: at(5), heard: 'Zwei Rezepte', taken: '' },
        'Hallo Zwei Rezepte!',
      ),
    ).toEqual({ value: 'Hallo!', anchor: 5, taken: '' });
  });

  it('AC-019: deleting a letter of the text before the words keeps them live', () => {
    expect(
      editWhileDictating({ value: 'Hallo', anchor: at(5), heard: 'Zwei', taken: '' }, 'Hall Zwei'),
    ).toEqual({ value: 'Hall', anchor: 4, taken: '' });
  });

  it('AC-021: correcting a live word takes the words into the text as corrected', () => {
    // "Zwei" selected and replaced with "D".
    expect(
      editWhileDictating(
        { value: '', anchor: at(0), heard: 'Zwei Rezepte', taken: '' },
        'D Rezepte',
      ),
    ).toEqual({ value: 'D Rezepte', anchor: 9, taken: 'Zwei Rezepte' });
  });

  it('AC-020: after a correction the next words go behind the dictated ones', () => {
    const edited = editWhileDictating(
      { value: '', anchor: at(0), heard: 'Zwei Rezepte', taken: '' },
      'D Rezepte',
    );
    const shown = liveSegment(
      edited.value,
      at(edited.anchor),
      liveWords('Zwei Rezepte mit Linsen', edited.taken),
    );
    expect(shown.text).toBe('D Rezepte mit Linsen');
  });

  it('AC-019: an edit that leaves the field as shown never moves the cursor (the shown text stays)', () => {
    const cases: [string, number, string, string][] = [
      ['Bitte', 5, 'Zwei Rezepte', 'BitteZwei Rezepte'],
      ['Bitte', 5, 'Zwei Rezepte', 'Bitte Zwei Rezepte '],
      ['Bitte', 0, 'Zwei', 'Zwei Bitte!'],
      ['', 0, 'Zwei Rezepte', ''],
      ['Hallo', 5, '', 'Hallo du'],
    ];
    for (const [value, anchor, heard, next] of cases) {
      const edited = editWhileDictating({ value, anchor: at(anchor), heard, taken: '' }, next);
      expect(
        liveSegment(edited.value, at(edited.anchor), liveWords(heard, edited.taken)).text,
      ).toBe(next);
    }
  });

  it('a selection that the live words replace is gone from the text once it is edited', () => {
    // "alt" was selected when listening began: the words stand in its place.
    expect(
      editWhileDictating(
        { value: 'ein alt Rezept', anchor: { start: 4, end: 7 }, heard: 'neues', taken: '' },
        'Ein neues Rezept',
      ),
    ).toEqual({ value: 'Ein  Rezept', anchor: 4, taken: '' });
  });
});

describe('keepCaret', () => {
  it('AC-020: a cursor before the live words stays where it is', () => {
    expect(keepCaret(3, { start: 6, end: 10 }, { start: 6, end: 18 })).toBe(3);
  });

  it('AC-020: a cursor after the live words moves with the text after them', () => {
    expect(keepCaret(12, { start: 6, end: 10 }, { start: 6, end: 18 })).toBe(20);
  });

  it('AC-020: a cursor at the end of the words follows them, as when typing', () => {
    expect(keepCaret(10, { start: 6, end: 10 }, { start: 6, end: 18 })).toBe(18);
    expect(keepCaret(5, { start: 5, end: 5 }, { start: 6, end: 10 })).toBe(10);
  });

  it('a cursor inside the words keeps its place in them', () => {
    expect(keepCaret(8, { start: 6, end: 10 }, { start: 6, end: 18 })).toBe(8);
    expect(keepCaret(9, { start: 6, end: 10 }, { start: 6, end: 8 })).toBe(8);
  });
});
