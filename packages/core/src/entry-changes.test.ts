import { describe, expect, it } from 'vitest';

import {
  changedEntryFields,
  entryConflicts,
  followEntryDraft,
  type EntryDraft,
} from './entry-changes';

// Spec 0021, REQ-009, Entscheidung 24: closing the entry window sends only what the person changed
// compared to what the window opened with, so a stale draft never overwrites newer server state.

const opened: EntryDraft = {
  text: 'Essen bei Oma',
  note: 'doppelte Menge',
  notes: '',
  startsAt: '19:00',
  endsAt: undefined,
  eaterIds: ['enrico', 'nadja'],
  guests: 1,
  portions: 3,
  variants: [
    { variantId: 'tofu', portions: 2 },
    { variantId: 'huhn', portions: 1 },
  ],
  reminderText: 'Tisch bestätigen',
};

describe('changedEntryFields (spec 0021, REQ-009)', () => {
  it('AC-049: nothing changed → no field, so closing writes nothing', () => {
    for (const kind of ['recipe', 'leftovers', 'text', 'restaurant', 'activity'] as const) {
      expect(changedEntryFields(kind, opened, { ...opened })).toEqual({});
    }
  });

  it('AC-049: one changed field → only that field, not eaters and portions', () => {
    expect(changedEntryFields('recipe', opened, { ...opened, note: 'mit Salat' })).toEqual({
      note: 'mit Salat',
    });
    expect(changedEntryFields('recipe', opened, { ...opened, guests: 2, portions: 4 })).toEqual({
      guests: 2,
      portions: 4,
    });
  });

  it('spec 0096 AC-001, AC-004: a changed "bis" is sent for restaurants and activities; removed is null', () => {
    expect(changedEntryFields('activity', opened, { ...opened, endsAt: '22:00' })).toEqual({
      endsAt: '22:00',
    });
    const withEnd = { ...opened, endsAt: '22:00' as const };
    expect(changedEntryFields('restaurant', withEnd, { ...withEnd, endsAt: undefined })).toEqual({
      endsAt: null,
    });
    expect(changedEntryFields('recipe', opened, { ...opened, endsAt: '22:00' })).toEqual({});
  });

  it('spec 0071 REQ-011: a changed Notiz is sent on its own, for every kind', () => {
    for (const kind of ['recipe', 'leftovers', 'text', 'restaurant', 'activity'] as const) {
      expect(changedEntryFields(kind, opened, { ...opened, notes: 'Schuhe leihen' })).toEqual({
        notes: 'Schuhe leihen',
      });
    }
    expect(changedEntryFields('activity', opened, { ...opened, notes: '  ' })).toEqual({});
  });

  it('AC-049: a field changed back to its original is not sent', () => {
    expect(
      changedEntryFields('recipe', opened, {
        ...opened,
        // Nadja off and on again: the same people in another order.
        eaterIds: ['nadja', 'enrico'],
        // Typed and deleted again, with a trailing space left over.
        note: 'doppelte Menge ',
        // The same split, with an empty row of a third variant.
        variants: [
          { variantId: 'huhn', portions: 1 },
          { variantId: 'tofu', portions: 2 },
          { variantId: 'kind', portions: 0 },
        ],
      }),
    ).toEqual({});
  });

  it('AC-049: sends a changed split, changed people and a changed reminder text', () => {
    const draft: EntryDraft = {
      ...opened,
      eaterIds: ['enrico'],
      portions: 2,
      variants: [
        { variantId: 'tofu', portions: 1 },
        { variantId: 'huhn', portions: 1 },
      ],
      reminderText: 'Tisch für 4 bestätigen',
    };
    expect(changedEntryFields('recipe', opened, draft)).toEqual({
      eaterIds: ['enrico'],
      portions: 2,
      variants: draft.variants,
      reminderText: 'Tisch für 4 bestätigen',
    });
  });

  it('only the fields the kind of entry has', () => {
    const draft: EntryDraft = {
      text: 'Pizza',
      note: opened.note,
      notes: opened.notes,
      startsAt: '20:00',
      endsAt: undefined,
      eaterIds: ['enrico'],
      guests: 3,
      portions: 4,
      variants: [],
      reminderText: opened.reminderText,
    };
    // "Was gibt es?" only for a free text, the time only for restaurants and activities.
    expect(changedEntryFields('text', opened, draft)).toEqual({ text: 'Pizza' });
    expect(changedEntryFields('leftovers', opened, draft)).toEqual({});
    // An activity has people and guests, no portions (spec 0041, REQ-005).
    expect(changedEntryFields('activity', opened, draft)).toEqual({
      startsAt: '20:00',
      eaterIds: ['enrico'],
      guests: 3,
    });
    expect(changedEntryFields('restaurant', opened, draft)).toEqual({
      startsAt: '20:00',
      eaterIds: ['enrico'],
      guests: 3,
      portions: 4,
    });
  });

  it('a removed time is sent as null, an emptied Zusatz as empty', () => {
    expect(
      changedEntryFields('restaurant', opened, { ...opened, startsAt: undefined, note: '  ' }),
    ).toEqual({ startsAt: null, note: '  ' });
  });
});

// Spec 0191, REQ-004 (Z11-03): the open window shows the other person's newer values in fields it
// has not touched; saving sends only its own fields; the same field changed on both sides is said.
describe('followEntryDraft (spec 0191, REQ-004)', () => {
  it('AC-013: untouched portions follow the server, so closing sends nothing', () => {
    const server = { ...opened, portions: 6, guests: 2 };
    const next = followEntryDraft('recipe', opened, { ...opened }, server);
    expect(next.draft.portions).toBe(6);
    expect(next.draft.guests).toBe(2);
    expect(changedEntryFields('recipe', next.opened, next.draft)).toEqual({});
  });

  it('AC-014: my Zusatz stays and is sent, the other portions are shown, not sent', () => {
    const draft = { ...opened, note: 'mit Brot' };
    const server = { ...opened, portions: 6 };
    const next = followEntryDraft('recipe', opened, draft, server);
    expect(next.draft.note).toBe('mit Brot');
    expect(next.draft.portions).toBe(6);
    expect(changedEntryFields('recipe', next.opened, next.draft)).toEqual({ note: 'mit Brot' });
  });

  it('AC-016: a typed Notiz stays when the other one changes it', () => {
    const draft = { ...opened, notes: 'Ich tippe' };
    const next = followEntryDraft('recipe', opened, draft, { ...opened, notes: 'Von Nadja' });
    expect(next.draft.notes).toBe('Ich tippe');
    expect(changedEntryFields('recipe', next.opened, next.draft)).toEqual({ notes: 'Ich tippe' });
  });

  it('a touched part of "Wer isst mit?", guests and portions keeps the whole group', () => {
    const draft = { ...opened, guests: 2, portions: 4 };
    const next = followEntryDraft('recipe', opened, draft, { ...opened, portions: 6 });
    expect(next.draft).toEqual(draft);
    expect(next.opened).toEqual(opened);
  });

  it('my own field the server now has (saved with Enter) is no change and no conflict', () => {
    const draft = { ...opened, note: 'mit Brot' };
    const server = { ...opened, note: 'mit Brot' };
    const next = followEntryDraft('recipe', opened, draft, server);
    expect(changedEntryFields('recipe', next.opened, next.draft)).toEqual({});
    expect(entryConflicts('recipe', next.opened, next.draft, server)).toBe(false);
  });

  it('the reminder text never follows (it is saved its own way)', () => {
    const next = followEntryDraft(
      'recipe',
      opened,
      { ...opened },
      { ...opened, reminderText: 'x' },
    );
    expect(next.opened.reminderText).toBe(opened.reminderText);
    expect(next.draft.reminderText).toBe(opened.reminderText);
  });
});

describe('entryConflicts (spec 0191, REQ-004)', () => {
  it('AC-015: both changed the portions → conflict', () => {
    const draft = { ...opened, guests: 2, portions: 4 };
    expect(entryConflicts('recipe', opened, draft, { ...opened, portions: 6 })).toBe(true);
  });

  it('AC-014: different fields → no conflict', () => {
    const draft = { ...opened, note: 'mit Brot' };
    expect(entryConflicts('recipe', opened, draft, { ...opened, portions: 6 })).toBe(false);
  });

  it('nothing changed on the server → no conflict', () => {
    expect(entryConflicts('recipe', opened, { ...opened, note: 'x' }, opened)).toBe(false);
  });
});
