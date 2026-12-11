import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  ArticleDraftSchema,
  checkFormDraft,
  choreWho,
  ChoreDraftSchema,
  FORM_LIMITS,
  RecurringDraftSchema,
  TripDraftSchema,
} from './agent-form-drafts';

// Spec 0127, REQ-001: the drafts of "Reise eintragen", "Aufgabe anlegen", "Dauerposten anlegen" and
// "Artikel anlegen", checked field by field like the calendar entry of spec 0123.

const trip = (fields: Record<string, unknown> = {}) => ({
  kind: 'trip',
  from: '2027-03-03',
  to: '2027-03-07',
  people: ['Nadja'],
  note: 'Rom',
  planning: null,
  ...fields,
});

describe('the trip draft (spec 0127, REQ-001)', () => {
  it('AC-001: "bis" before "von" is a problem at "to"; a note beyond 500 characters too', () => {
    const checked = checkFormDraft('trip', trip({ from: '2027-03-07', to: '2027-03-03' }));
    expect(checked.problems).toEqual([
      expect.objectContaining({
        field: 'to',
        value: '2027-03-03',
        problem: 'liegt vor dem ersten Tag',
        fix: 'to am oder nach from',
      }),
    ]);
    expect(checked.values).not.toHaveProperty('to');
    expect(checked.values.from).toBe('2027-03-07');

    const long = checkFormDraft('trip', trip({ note: 'x'.repeat(600) }));
    expect(long.problems).toEqual([
      expect.objectContaining({ field: 'note', problem: 'zu lang: 600 Zeichen, höchstens 500' }),
    ]);
    expect(long.values).not.toHaveProperty('note');
  });

  it('a missing day is a problem; null and empty fields are "not set"', () => {
    const checked = checkFormDraft('trip', trip({ to: null, note: '', people: [] }));
    expect(checked.problems).toEqual([expect.objectContaining({ field: 'to', problem: 'fehlt' })]);
    expect(checked.values).toEqual({ kind: 'trip', from: '2027-03-03', people: [] });
  });

  it('an unknown kind is named with the kinds there are', () => {
    const checked = checkFormDraft('trip', trip({ kind: 'Urlaubsreise' }));
    expect(checked.problems[0]).toMatchObject({ field: 'kind', value: 'Urlaubsreise' });
    expect(checked.problems[0]!.fix).toMatch(/trip.*holiday/);
  });
});

describe('the chore draft (spec 0127, REQ-001)', () => {
  const chore = (fields: Record<string, unknown> = {}) => ({
    title: 'Fenster putzen',
    room: null,
    rhythm: 'alle 28 Tage',
    who: null,
    effort: null,
    next_due: null,
    due_time: null,
    season: null,
    ...fields,
  });

  it('AC-002: "alle 4 Wochen" without a day is a problem with the notation; "alle 28 Tage" fits', () => {
    const wrong = checkFormDraft('chore', chore({ rhythm: 'alle 4 Wochen' }));
    expect(wrong.problems).toEqual([
      expect.objectContaining({ field: 'rhythm', value: 'alle 4 Wochen' }),
    ]);
    expect(wrong.problems[0]!.fix).toMatch(/wöchentlich Mo, Do/);
    expect(wrong.values).not.toHaveProperty('rhythm');

    const right = checkFormDraft('chore', chore());
    expect(right.problems).toEqual([]);
    expect(right.values).toMatchObject({ title: 'Fenster putzen', rhythm: 'alle 28 Tage' });
  });

  it('a time snaps to five minutes and says so; a season needs months 1–12', () => {
    const checked = checkFormDraft(
      'chore',
      chore({ due_time: '18:42', season: { from: 4, to: 13 } }),
    );
    expect(checked.values.due_time).toBe('18:40');
    expect(checked.assumed).toEqual([
      'due_time: 18:42 → 18:40 (die App speichert 5-Minuten-Schritte)',
    ]);
    expect(checked.problems).toEqual([expect.objectContaining({ field: 'season' })]);
  });

  it("a title beyond 200 characters is a problem; the limits are the database's", () => {
    const checked = checkFormDraft('chore', chore({ title: 'y'.repeat(201) }));
    expect(checked.problems[0]).toMatchObject({
      field: 'title',
      problem: 'zu lang: 201 Zeichen, höchstens 200',
    });
    expect(FORM_LIMITS).toMatchObject({ choreTitle: 200, room: 80, tripNote: 500 });
  });

  it('"wer macht es": a name, "abwechselnd", "zusammen" or "egal wer"', () => {
    expect(choreWho(undefined)).toEqual({ type: 'rotating' });
    expect(choreWho('abwechselnd')).toEqual({ type: 'rotating' });
    expect(choreWho('Zusammen')).toEqual({ type: 'together' });
    expect(choreWho('egal wer')).toEqual({ type: 'anyone' });
    expect(choreWho('Nadja')).toEqual({ type: 'fixed', name: 'Nadja' });
  });
});

describe('the recurring item and article drafts (spec 0127, REQ-001)', () => {
  it('AC-003: a Dauerposten takes only weekly or monthly; an article its diet and rule', () => {
    const recurring = checkFormDraft('recurring', {
      article: 'Milch',
      amount: '2',
      note: null,
      rhythm: 'alle 3 Monate',
    });
    expect(recurring.problems).toEqual([
      expect.objectContaining({
        field: 'rhythm',
        value: 'alle 3 Monate',
        problem: 'nur wöchentlich oder monatlich',
      }),
    ]);
    expect(
      checkFormDraft('recurring', {
        article: 'Milch',
        amount: null,
        note: null,
        rhythm: 'wöchentlich Sa',
      }).problems,
    ).toEqual([]);

    const article = checkFormDraft('article', {
      name: 'Tahini',
      area: 'Konserven',
      diet: 'vegan',
      synonyms: ['Sesampaste'],
      pantry: true,
      shopping_rule: 'skip',
    });
    expect(article.problems).toEqual([]);
    expect(article.values).toEqual({
      name: 'Tahini',
      area: 'Konserven',
      diet: 'vegan',
      synonyms: ['Sesampaste'],
      pantry: true,
      shopping_rule: 'skip',
    });
  });

  it('an article with 31 other names or an unknown diet: problems at those fields', () => {
    const checked = checkFormDraft('article', {
      name: 'Tahini',
      area: null,
      diet: 'roh',
      synonyms: Array.from({ length: 31 }, (_, index) => `Name ${index}`),
      pantry: null,
      shopping_rule: null,
    });
    expect(checked.problems.map((problem) => problem.field)).toEqual(['diet', 'synonyms']);
    expect(checked.values).toEqual({ name: 'Tahini', synonyms: [] });
  });

  it('the schemas are strict objects with descriptions for the model', () => {
    for (const schema of [
      TripDraftSchema,
      ChoreDraftSchema,
      RecurringDraftSchema,
      ArticleDraftSchema,
    ]) {
      const json = z.toJSONSchema(schema, { io: 'input' }) as {
        properties: Record<string, { description?: string }>;
        additionalProperties: boolean;
      };
      expect(json.additionalProperties).toBe(false);
      for (const [name, field] of Object.entries(json.properties))
        expect(field.description, `${name} is described`).toBeTruthy();
    }
  });
});
