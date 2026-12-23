import { describe, expect, it } from 'vitest';

import {
  canChangeComment,
  canDeleteComment,
  checkComment,
  commentChanged,
  commentLostMessage,
  commentTimeLabel,
  ITEM_COMMENT_MAX,
  itemCommentLines,
  VISIT_COMMENT_MAX,
} from './comments';
import { enrico, nadja } from './test-fixtures';
import type { ItemComment, MealPlanEntry } from './types';

// Monday, 7 December 2026, in Berlin.
const today = '2026-12-07';
const timeZone = 'Europe/Berlin';

function comment(partial: Partial<ItemComment> & Pick<ItemComment, 'id'>): ItemComment {
  return {
    recipeId: 'lasagne',
    authorId: enrico.id,
    text: 'Mit mehr Käse noch besser',
    createdAt: '2026-12-07T09:00:00.000Z',
    updatedAt: '2026-12-07T09:00:00.000Z',
    ...partial,
  };
}

function visit(partial: Partial<MealPlanEntry> & Pick<MealPlanEntry, 'id'>): MealPlanEntry {
  return {
    date: '2026-12-05',
    slotId: 'abend',
    kind: 'recipe',
    recipeId: 'lasagne',
    eaterIds: [],
    guests: 0,
    portions: 2,
    variants: [],
    sort: 0,
    ...partial,
  };
}

const lines = (comments: ItemComment[], entries: MealPlanEntry[] = []) =>
  itemCommentLines({ kind: 'recipe', itemId: 'lasagne', comments, entries, today, timeZone });

describe('spec 0098 REQ-004: all comments of an item together', () => {
  it('AC-013: the direct comment of today stands above the visit comment of Sa 5.12.', () => {
    const shown = lines(
      [comment({ id: 'c1' })],
      [
        visit({
          id: 'v1',
          ratings: { [enrico.id]: 4 },
          comments: { [enrico.id]: 'Etwas zu salzig' },
        }),
      ],
    );
    expect(
      shown.map(({ authorId, when, stars, text }) => ({ authorId, when, stars, text })),
    ).toEqual([
      { authorId: enrico.id, when: 'heute', stars: undefined, text: 'Mit mehr Käse noch besser' },
      { authorId: enrico.id, when: 'Gekocht am Sa 5.12.', stars: 4, text: 'Etwas zu salzig' },
    ]);
    expect(shown[0]?.comment?.id).toBe('c1');
    expect(shown[1]?.entry?.id).toBe('v1');
  });

  it('newest first; only this item, visits without a comment and other items stay out', () => {
    const shown = lines(
      [
        comment({ id: 'old', createdAt: '2026-12-01T10:00:00.000Z' }),
        comment({ id: 'new', createdAt: '2026-12-06T10:00:00.000Z' }),
        comment({ id: 'other', recipeId: 'pizza' }),
        comment({ id: 'place', recipeId: undefined, restaurantId: 'lasagne' }),
      ],
      [
        visit({ id: 'v-rated', date: '2026-12-03', ratings: { [nadja.id]: 3 } }),
        visit({
          id: 'v-pizza',
          recipeId: 'pizza',
          ratings: { [nadja.id]: 3 },
          comments: { [nadja.id]: 'Lecker' },
        }),
        visit({
          id: 'v-03',
          date: '2026-12-03',
          ratings: { [nadja.id]: 5 },
          comments: { [nadja.id]: 'Wie bei Oma' },
        }),
      ],
    );
    expect(shown.map((line) => line.text)).toEqual([
      'Mit mehr Käse noch besser',
      'Wie bei Oma',
      'Mit mehr Käse noch besser',
    ]);
    expect(shown.map((line) => line.when)).toEqual(['gestern', 'Gekocht am Do 3.12.', 'Di 1.12.']);
  });

  it('AC-009: an edited comment says so', () => {
    const [line] = lines([comment({ id: 'c1', updatedAt: '2026-12-07T10:00:00.000Z' })]);
    expect(line?.edited).toBe(true);
    expect(lines([comment({ id: 'c1' })])[0]?.edited).toBe(false);
  });

  it('spec 0109 REQ-001: leaving touches the comment, it does not count as edited', () => {
    const [line] = lines([
      comment({ id: 'c1', authorId: '', updatedAt: '2026-12-08T10:00:00.000Z' }),
    ]);
    expect(line?.edited).toBe(false);
  });

  it('a restaurant and an activity collect their own comments', () => {
    const atPlace = itemCommentLines({
      kind: 'restaurant',
      itemId: 'enzo',
      comments: [comment({ id: 'c1', recipeId: undefined, restaurantId: 'enzo' })],
      entries: [
        visit({
          id: 'v1',
          kind: 'restaurant',
          recipeId: undefined,
          restaurantId: 'enzo',
          ratings: { [enrico.id]: 4.5 },
          comments: { [enrico.id]: 'Super' },
        }),
      ],
      today,
      timeZone,
    });
    expect(atPlace.map((line) => line.text)).toEqual(['Mit mehr Käse noch besser', 'Super']);
    expect(atPlace[1]?.stars).toBe(4.5);
  });
});

describe('spec 0098 Entscheidung 3: relative times', () => {
  it('"heute", "gestern", otherwise the date; another year with the year', () => {
    expect(commentTimeLabel('2026-12-06T23:30:00.000Z', today, timeZone)).toBe('heute');
    expect(commentTimeLabel('2026-12-06T12:00:00.000Z', today, timeZone)).toBe('gestern');
    expect(commentTimeLabel('2026-12-03T12:00:00.000Z', today, timeZone)).toBe('Do 3.12.');
    expect(commentTimeLabel('2025-12-03T12:00:00.000Z', today, timeZone)).toBe('Mi 3.12.2025');
  });
});

describe('spec 0098 AC-004, AC-011: only the author changes a comment', () => {
  it("own yes, Nadja's and one of a member who left no", () => {
    expect(canChangeComment(comment({ id: 'c1' }), enrico.id)).toBe(true);
    expect(canChangeComment(comment({ id: 'c1', authorId: nadja.id }), enrico.id)).toBe(false);
    expect(canChangeComment(comment({ id: 'c1', authorId: '' }), '')).toBe(false);
  });
});

describe('spec 0109 REQ-001: a comment of a member who left', () => {
  it('AC-001: every current member may delete it', () => {
    expect(canDeleteComment(comment({ id: 'c1', authorId: '' }), enrico.id)).toBe(true);
    expect(canDeleteComment(comment({ id: 'c1', authorId: '' }), nadja.id)).toBe(true);
  });

  it('AC-002: an own comment only its author', () => {
    expect(canDeleteComment(comment({ id: 'c1' }), enrico.id)).toBe(true);
    expect(canDeleteComment(comment({ id: 'c1', authorId: nadja.id }), enrico.id)).toBe(false);
  });

  it('AC-003: nobody edits it', () => {
    expect(canChangeComment(comment({ id: 'c1', authorId: '' }), enrico.id)).toBe(false);
  });

  it('nobody without a member id deletes anything', () => {
    expect(canDeleteComment(comment({ id: 'c1', authorId: '' }), '')).toBe(false);
  });
});

describe('spec 0098 AC-005: the text of a comment', () => {
  it('trimmed, several lines, empty is none', () => {
    expect(checkComment('  Etwas zu salzig\r\nAber gut  ', VISIT_COMMENT_MAX)).toEqual({
      ok: true,
      value: 'Etwas zu salzig\nAber gut',
    });
    expect(checkComment('   ', VISIT_COMMENT_MAX)).toEqual({ ok: true, value: undefined });
  });

  it('"Höchstens 1000 Zeichen" before the server refuses; 2000 at the item', () => {
    expect(checkComment('a'.repeat(1000), VISIT_COMMENT_MAX).ok).toBe(true);
    expect(checkComment('a'.repeat(1001), VISIT_COMMENT_MAX)).toEqual({
      ok: false,
      error: 'Höchstens 1000 Zeichen',
    });
    expect(checkComment('a'.repeat(2001), ITEM_COMMENT_MAX)).toEqual({
      ok: false,
      error: 'Höchstens 2000 Zeichen',
    });
  });

  it('control and direction characters are refused', () => {
    expect(checkComment('gut\u0007', VISIT_COMMENT_MAX)).toEqual({
      ok: false,
      error: 'Ohne Steuerzeichen',
    });
    expect(checkComment('gut\u202e', ITEM_COMMENT_MAX).ok).toBe(false);
  });
});

describe('commentChanged (spec 0178, REQ-004)', () => {
  it('AC-007: an appended word is a change, the same text is none', () => {
    expect(commentChanged('Lecker zwei', 'Lecker')).toBe(true);
    expect(commentChanged('Lecker', 'Lecker')).toBe(false);
  });

  it('AC-007: spaces around it and a new comment left empty change nothing', () => {
    expect(commentChanged('  Lecker \n', 'Lecker')).toBe(false);
    expect(commentChanged('   ', undefined)).toBe(false);
    expect(commentChanged('Neu', undefined)).toBe(true);
  });
});

describe('spec 0208 REQ-005 (L13-05): recipes say "Gekocht am"', () => {
  const rated = visit({
    id: 'v1',
    ratings: { [enrico.id]: 3.5 },
    comments: { [enrico.id]: 'Gut' },
  });

  it('AC-011: a recipe names the day it was cooked', () => {
    expect(lines([], [rated]).map((line) => line.when)).toEqual(['Gekocht am Sa 5.12.']);
  });

  it('AC-012: a restaurant keeps "Besuch am"', () => {
    const shown = itemCommentLines({
      kind: 'restaurant',
      itemId: 'enzo',
      comments: [],
      entries: [{ ...rated, kind: 'restaurant', recipeId: undefined, restaurantId: 'enzo' }],
      today,
      timeZone,
    });
    expect(shown.map((line) => line.when)).toEqual(['Besuch am Sa 5.12.']);
  });
});

describe('commentLostMessage (spec 0220, Z15-02)', () => {
  it('spec 0220, AC-012 (Z15-02): names the deleted page and the comment that was typed, word for word', () => {
    expect(commentLostMessage('Salat', '  Etwas mehr Essig  ')).toBe(
      '„Salat“ wurde gelöscht. Nicht gespeichert: „Etwas mehr Essig“',
    );
  });

  it('spec 0220, AC-012: nothing typed (or only spaces): no message, the page alone says it is gone', () => {
    expect(commentLostMessage('Salat', undefined)).toBeUndefined();
    expect(commentLostMessage('Salat', '   ')).toBeUndefined();
  });
});
