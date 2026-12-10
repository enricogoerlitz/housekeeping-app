// Spec 0098 "Kommentare": the comment beside the own stars of a visit (set_visit_comment) and the
// comments at a recipe, restaurant or activity (item_comments: the server sets the author, only she
// changes or deletes them), through the fake server and the other device's delta sync.
import { seriesPlanEntries, type MealPlanEntry } from '@housekeeping/core';
import { describe, expect, it, vi } from 'vitest';

import { onWriteRejected } from './backend';
import { H, withBackend } from './backend-test-helpers';
import { createActivitySeries } from './commands-activity-series';
import {
  addItemComment,
  deleteItemComment,
  setVisitComment,
  updateItemComment,
} from './commands-comments';
import { addPlanEntry } from './commands-plan';
import { rateVisit, rateVisitWithComment } from './commands-visits';
import { ENRICO, NADJA, SLOT_DINNER } from './seed/demo';
import { getData, OfflineError } from './store';
import { TransportError } from './transport';

const fx = withBackend();
const YESTERDAY = '2026-11-19';

const entryOf = (id: string): MealPlanEntry => {
  const entry = getData().planEntries.find((candidate) => candidate.id === id);
  if (!entry) throw new Error('fixture');
  return entry;
};

/** "Lasagne" yesterday for everyone, nobody rated it yet. */
async function cooked(): Promise<string> {
  await fx.startEnrico();
  const id = addPlanEntry({
    kind: 'recipe',
    recipeId: 'rec-lasagne',
    date: YESTERDAY,
    eaterIds: [],
    slotId: SLOT_DINNER,
  });
  await fx.settle();
  fx.clearCalls();
  return id;
}

const comments = () => getData().itemComments;

describe('spec 0098 REQ-001: a comment beside the own stars of a visit', () => {
  it('AC-001: "Etwas zu salzig" stands under the stars, also on Nadja\'s device', async () => {
    const id = await cooked();
    const nadja = await fx.startNadja();
    rateVisit(entryOf(id), 4);
    setVisitComment(entryOf(id), '  Etwas zu salzig ');
    expect(entryOf(id).comments).toEqual({ [ENRICO]: 'Etwas zu salzig' });
    await fx.settle(nadja);
    expect(fx.calls.map((call) => call.fn)).toEqual(['setVisitRating', 'setVisitComment']);
    expect(fx.calls[1]?.args).toEqual([id, 'Etwas zu salzig']);
    expect(entryOf(id).comments).toEqual({ [ENRICO]: 'Etwas zu salzig' });
    const seen = fx.nadjaData(nadja).planEntries.find((entry) => entry.id === id);
    expect(seen?.comments).toEqual({ [ENRICO]: 'Etwas zu salzig' });
  });

  it('AC-002: without own stars there is no comment: refused before anything is sent', async () => {
    const id = await cooked();
    expect(() => setVisitComment(entryOf(id), 'Lecker')).toThrow(
      'Kommentieren kannst du, sobald du Sterne gegeben hast.',
    );
    await expect(fx.server.transport(ENRICO).setVisitComment(id, 'Lecker')).rejects.toMatchObject({
      code: 'no_rating',
    });
    expect(fx.calls).toEqual([]);
  });

  it('AC-003: taking the stars back takes the comment along', async () => {
    const id = await cooked();
    rateVisit(entryOf(id), 4);
    setVisitComment(entryOf(id), 'Etwas zu salzig');
    await fx.settle();
    rateVisit(entryOf(id), null);
    expect(entryOf(id).comments).toBeUndefined();
    await fx.settle();
    expect(entryOf(id).comments).toBeUndefined();
    expect(fx.server.rows(H, 'visit_ratings')).toEqual([]);
  });

  it('changing the stars keeps the comment; an empty one removes it', async () => {
    const id = await cooked();
    rateVisit(entryOf(id), 4);
    setVisitComment(entryOf(id), 'Etwas zu salzig');
    await fx.settle();
    rateVisit(entryOf(id), 3);
    await fx.settle();
    expect(entryOf(id).comments).toEqual({ [ENRICO]: 'Etwas zu salzig' });
    setVisitComment(entryOf(id), '   ');
    await fx.settle();
    expect(entryOf(id).comments).toBeUndefined();
    expect(fx.server.row(H, 'visit_ratings', `${id}:${ENRICO}`)?.comment).toBeNull();
  });

  it("AC-004: Nadja's comment is readable, Enrico's comment never touches it", async () => {
    const id = await cooked();
    const nadja = fx.server.transport(NADJA);
    await nadja.setVisitRating(id, 5, { kind: 'recipe', id: 'rec-lasagne' });
    await nadja.setVisitComment(id, 'Lecker');
    await fx.settle();
    expect(entryOf(id).comments).toEqual({ [NADJA]: 'Lecker' });
    rateVisit(entryOf(id), 4);
    setVisitComment(entryOf(id), 'Etwas zu salzig');
    await fx.settle();
    expect(entryOf(id).comments).toEqual({ [NADJA]: 'Lecker', [ENRICO]: 'Etwas zu salzig' });
  });

  it('AC-005: more than 1000 characters: the app says so before, the server refuses', async () => {
    const id = await cooked();
    rateVisit(entryOf(id), 4);
    await fx.settle();
    fx.clearCalls();
    expect(() => setVisitComment(entryOf(id), 'a'.repeat(1001))).toThrow('Höchstens 1000 Zeichen');
    expect(() => setVisitComment(entryOf(id), 'gut\u202e')).toThrow('Ohne Steuerzeichen');
    expect(fx.calls).toEqual([]);
    const transport = fx.server.transport(ENRICO);
    await expect(transport.setVisitComment(id, 'a'.repeat(1001))).rejects.toBeInstanceOf(
      TransportError,
    );
    await expect(transport.setVisitComment(id, 'gut\u0007')).rejects.toMatchObject({
      code: '23514',
    });
  });

  it('offline: refused with the hint, nothing is queued', async () => {
    const id = await cooked();
    rateVisit(entryOf(id), 4);
    await fx.settle();
    fx.clearCalls();
    fx.environment.setOnline(false);
    expect(() => setVisitComment(entryOf(id), 'Lecker')).toThrow(OfflineError);
    fx.environment.setOnline(true);
    await fx.settle();
    expect(fx.calls).toEqual([]);
  });
});

describe('spec 0098 REQ-002: "Wie war\'s?" rates and comments in one go', () => {
  it('AC-006: ★ 4,5 and "Super": the visit carries both, sent in one call (one transaction)', async () => {
    const id = await cooked();
    rateVisitWithComment(entryOf(id), 4.5, 'Super');
    await fx.settle();
    expect(fx.calls.map((call) => call.fn)).toEqual(['setVisitRating']);
    expect(fx.calls[0]?.args[3]).toBe('Super');
    expect(fx.server.row(H, 'visit_ratings', `${id}:${ENRICO}`)).toMatchObject({
      comment: 'Super',
    });
    expect(entryOf(id).ratings).toEqual({ [ENRICO]: 4.5 });
    expect(entryOf(id).comments).toEqual({ [ENRICO]: 'Super' });
  });

  it('AC-006: refused by the server, neither stars nor comment stay', async () => {
    const id = await cooked();
    fx.server.failNext('set_visit_rating', new TransportError('permanent', 'visit_changed', 409));
    rateVisitWithComment(entryOf(id), 4, 'Super');
    await fx.settle();
    expect(entryOf(id).ratings).toBeUndefined();
    expect(entryOf(id).comments ?? {}).toEqual({});
  });

  it('without a comment only the stars; a comment too long is refused before the stars go', async () => {
    const id = await cooked();
    expect(() => rateVisitWithComment(entryOf(id), 4, 'a'.repeat(1001))).toThrow(
      'Höchstens 1000 Zeichen',
    );
    rateVisitWithComment(entryOf(id), 4, '  ');
    await fx.settle();
    expect(fx.calls.map((call) => call.fn)).toEqual(['setVisitRating']);
  });

  it('a Termin of a series becomes a plan entry with stars and comment', async () => {
    await fx.startEnrico();
    const seriesId = createActivitySeries({
      activityId: 'act-bouldern',
      rule: { type: 'weekly', every: 1, weekdays: [4] },
      startsOn: YESTERDAY,
      slotId: SLOT_DINNER,
      eaterIds: [],
      guests: 0,
    });
    await fx.settle();
    fx.clearCalls();
    const data = getData();
    const termin = seriesPlanEntries(
      data.activitySeries,
      data.activitySeriesExceptions,
      YESTERDAY,
      YESTERDAY,
    ).find((entry) => entry.series?.seriesId === seriesId);
    if (!termin) throw new Error('fixture');
    rateVisitWithComment(termin, 5, 'Neue Route geschafft');
    await fx.settle();
    expect(fx.calls.map((call) => call.fn)).toEqual(['rateOccurrence']);
    const entry = getData().planEntries.find(
      (candidate) => candidate.activityId === 'act-bouldern' && candidate.date === YESTERDAY,
    );
    expect(entry?.ratings).toEqual({ [ENRICO]: 5 });
    expect(entry?.comments).toEqual({ [ENRICO]: 'Neue Route geschafft' });
  });
});

describe('spec 0098 REQ-003: comments at the item', () => {
  it('AC-008: written and sent, the server sets the author; Nadja sees it', async () => {
    await fx.startEnrico();
    const nadja = await fx.startNadja();
    const id = addItemComment({ kind: 'recipe', id: 'rec-lasagne' }, ' Mit mehr Käse noch besser ');
    expect(comments()).toMatchObject([
      { id, recipeId: 'rec-lasagne', authorId: ENRICO, text: 'Mit mehr Käse noch besser' },
    ]);
    await fx.settle(nadja);
    expect(fx.calls.map((call) => call.fn)).toEqual(['applyChanges']);
    expect(fx.server.row(H, 'item_comments', id)).toMatchObject({
      recipe_id: 'rec-lasagne',
      author_id: ENRICO,
      text: 'Mit mehr Käse noch besser',
    });
    expect(fx.nadjaData(nadja).itemComments).toMatchObject([
      { id, authorId: ENRICO, text: 'Mit mehr Käse noch besser' },
    ]);
  });

  it('restaurants and activities too', async () => {
    await fx.startEnrico();
    addItemComment({ kind: 'restaurant', id: 'rest-enzo' }, 'Tiramisu!');
    addItemComment({ kind: 'activity', id: 'act-bouldern' }, 'Schuhe mitnehmen');
    await fx.settle();
    expect(fx.server.rows(H, 'item_comments')).toMatchObject([
      { restaurant_id: 'rest-enzo', recipe_id: null, activity_id: null },
      { activity_id: 'act-bouldern', recipe_id: null, restaurant_id: null },
    ]);
  });

  it('AC-009: an edited comment has the new text and counts as edited', async () => {
    await fx.startEnrico();
    const id = addItemComment({ kind: 'recipe', id: 'rec-lasagne' }, 'Mit Käse');
    await fx.settle();
    await vi.advanceTimersByTimeAsync(60_000);
    updateItemComment(id, 'Mit mehr Käse');
    await fx.settle();
    const [comment] = comments();
    expect(comment?.text).toBe('Mit mehr Käse');
    expect(Date.parse(comment?.updatedAt ?? '')).toBeGreaterThan(
      Date.parse(comment?.createdAt ?? ''),
    );
  });

  it('AC-010: a deleted comment is gone', async () => {
    await fx.startEnrico();
    const id = addItemComment({ kind: 'recipe', id: 'rec-lasagne' }, 'Mit Käse');
    await fx.settle();
    deleteItemComment(id);
    expect(comments()).toEqual([]);
    await fx.settle();
    expect(fx.server.rows(H, 'item_comments')).toEqual([]);
    expect(comments()).toEqual([]);
  });

  it("AC-011: Nadja's comment cannot be changed by Enrico, neither in the app nor at the server", async () => {
    await fx.startEnrico();
    await fx.server.transport(NADJA).applyChanges(H, [
      {
        kind: 'insert',
        table: 'item_comments',
        row: { id: 'c-nadja', household_id: H, recipe_id: 'rec-lasagne', text: 'Lecker' },
      },
    ]);
    await fx.settle();
    expect(comments()).toMatchObject([{ id: 'c-nadja', authorId: NADJA }]);
    expect(() => updateItemComment('c-nadja', 'Bäh')).toThrow(
      'Nur wer ihn geschrieben hat, kann den Kommentar ändern.',
    );
    expect(() => deleteItemComment('c-nadja')).toThrow();
    const transport = fx.server.transport(ENRICO);
    await expect(
      transport.applyChanges(H, [
        { kind: 'patch', table: 'item_comments', id: 'c-nadja', changes: { text: 'Bäh' } },
      ]),
    ).rejects.toMatchObject({ code: 'row_not_found' });
    await transport.applyChanges(H, [{ kind: 'delete', table: 'item_comments', id: 'c-nadja' }]);
    expect(fx.server.row(H, 'item_comments', 'c-nadja')?.text).toBe('Lecker');
  });

  it('spec 0109 AC-001: a comment of a member who left is deleted by Enrico, also at the server', async () => {
    await fx.startEnrico();
    const nadja = await fx.startNadja();
    fx.server.insertRows(H, {
      item_comments: [
        { id: 'c-left', household_id: H, recipe_id: 'rec-lasagne', author_id: null, text: 'Alt' },
      ],
    });
    await fx.settle(nadja);
    expect(comments()).toMatchObject([{ id: 'c-left', authorId: '' }]);
    expect(() => updateItemComment('c-left', 'Neu')).toThrow(
      'Nur wer ihn geschrieben hat, kann den Kommentar ändern.',
    );
    deleteItemComment('c-left');
    expect(comments()).toEqual([]);
    await fx.settle(nadja);
    expect(fx.server.rows(H, 'item_comments')).toEqual([]);
    expect(fx.nadjaData(nadja).itemComments).toEqual([]);
  });

  it('the author cannot be forged, a comment has one item and some text', async () => {
    await fx.startEnrico();
    const transport = fx.server.transport(ENRICO);
    await transport.applyChanges(H, [
      {
        kind: 'insert',
        table: 'item_comments',
        row: { id: 'c1', recipe_id: 'rec-lasagne', text: 'Lecker', author_id: NADJA },
      },
    ]);
    expect(fx.server.row(H, 'item_comments', 'c1')?.author_id).toBe(ENRICO);
    await expect(
      transport.applyChanges(H, [
        {
          kind: 'insert',
          table: 'item_comments',
          row: { id: 'c2', recipe_id: 'rec-lasagne', restaurant_id: 'rest-enzo', text: 'x' },
        },
      ]),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      transport.applyChanges(H, [
        {
          kind: 'insert',
          table: 'item_comments',
          row: { id: 'c3', recipe_id: 'rec-lasagne', text: ' ' },
        },
      ]),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('empty, too long or offline: refused before anything is sent', async () => {
    await fx.startEnrico();
    const lasagne = { kind: 'recipe' as const, id: 'rec-lasagne' };
    expect(() => addItemComment(lasagne, '  ')).toThrow('Schreib etwas, bevor du sendest.');
    expect(() => addItemComment(lasagne, 'a'.repeat(2001))).toThrow('Höchstens 2000 Zeichen');
    fx.environment.setOnline(false);
    expect(() => addItemComment(lasagne, 'Lecker')).toThrow(OfflineError);
    fx.environment.setOnline(true);
    await fx.settle();
    expect(fx.calls).toEqual([]);
    expect(comments()).toEqual([]);
  });

  it('a refused comment leaves again with the hint', async () => {
    await fx.startEnrico();
    const rejected: string[] = [];
    const stop = onWriteRejected((message) => rejected.push(message));
    fx.server.failNext('apply_changes', new TransportError('permanent', '23514', 400));
    addItemComment({ kind: 'recipe', id: 'rec-lasagne' }, 'Lecker');
    await fx.settle();
    stop();
    expect(rejected).toHaveLength(1);
    expect(comments()).toEqual([]);
  });
});
