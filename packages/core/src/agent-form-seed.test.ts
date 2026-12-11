import { describe, expect, it } from 'vitest';

import { parseDrafts, type AgentDraft } from './agent-drafts';
import {
  ARTICLE_FORM_FIELDS,
  CHORE_FORM_FIELDS,
  formProblemLine,
  formRow,
  formSeed,
  formWrite,
  RECURRING_FORM_FIELDS,
  resolveCardForms,
  TRIP_FORM_FIELDS,
  type FormSeedData,
} from './agent-form-seed';
import { choreDraftErrors, choreFieldsOf } from './chore-form';
import type { Article, Member } from './types';

// Spec 0127, REQ-004/REQ-005: a form draft in the app – its row on the card, the real window with
// the draft ("Vorschlag prüfen") and what "n übernehmen" writes, exactly as that window would.

const member = (id: string, name: string): Member => ({
  id,
  name,
  color: '#000000',
  dietPreference: 'flexible',
  dislikes: [],
});
const article = (id: string, name: string, synonyms: string[] = []): Article => ({
  id,
  name,
  synonyms,
  diet: 'unknown',
  isPantry: false,
  needsReview: false,
  createdAt: '',
});
const ENRICO = member('m-enrico', 'Enrico');
const NADJA = member('m-nadja', 'Nadja');

const data: FormSeedData = {
  members: [ENRICO, NADJA],
  meId: ENRICO.id,
  today: '2027-02-01',
  chores: [{ id: 'c-1', title: 'Bad putzen' }],
  articles: [article('a-milk', 'Milch', ['H-Milch'])],
  areas: [
    { id: 'area-kons', name: 'Konserven' },
    { id: 'area-obst', name: 'Obst & Gemüse' },
  ],
  recurringItems: [],
  activities: [],
  restaurants: [],
};

/** The drafts as the strict tool schema sends them, checked like the edge function does. */
const drafts = (...items: Record<string, unknown>[]): AgentDraft[] =>
  parseDrafts(JSON.stringify({ title: null, drafts: items })).drafts;

const rome = {
  form: 'trip',
  ref: null,
  trip: {
    kind: 'trip',
    from: '2027-03-03',
    to: '2027-03-07',
    people: ['Nadja'],
    note: 'Rom',
    planning: null,
  },
};
const windows = {
  form: 'chore',
  ref: null,
  chore: {
    title: 'Fenster putzen',
    room: null,
    rhythm: 'alle 28 Tage',
    who: 'Nadja',
    effort: null,
    next_due: null,
    due_time: '18:00',
    season: null,
  },
};
const milk = {
  form: 'recurring',
  ref: null,
  recurring: { article: 'h-milch', amount: '2', note: null, rhythm: 'wöchentlich Sa' },
};
const tahini = {
  form: 'article',
  ref: null,
  article: {
    name: 'Tahini',
    area: 'Konserven',
    diet: 'vegan',
    synonyms: ['Sesammus'],
    pantry: true,
    shopping_rule: null,
  },
};

describe('form drafts in the app (spec 0127)', () => {
  it('AC-013: the trip row says title, kind, days, people and "neu"', () => {
    const [row] = resolveCardForms(drafts(rome), data);
    expect(formRow(row!)).toEqual({
      title: 'Rom',
      detail: 'Reise · Mi 3.3.–So 7.3. · Nadja',
      status: 'neu',
      creates: true,
    });
  });

  it('AC-017: the trip window starts with the draft; "n übernehmen" writes the same', () => {
    const [row] = resolveCardForms(drafts(rome), data);
    const seed = formSeed(row!, data);
    expect(seed).toMatchObject({
      form: 'trip',
      fields: {
        who: [NADJA.id],
        range: { from: '2027-03-03', to: '2027-03-07', editing: null },
        note: 'Rom',
        draft: false,
        kind: 'trip',
      },
    });
    expect(formWrite(row!, data)).toEqual({
      form: 'trip',
      input: {
        memberIds: [NADJA.id],
        from: '2027-03-03',
        to: '2027-03-07',
        note: 'Rom',
        bagIds: [],
        draft: false,
        kind: 'trip',
      },
    });
  });

  it('decision 5: a trip without people opens with oneself and is not taken over', () => {
    const [row] = resolveCardForms(drafts({ ...rome, trip: { ...rome.trip, people: [] } }), data);
    expect(row!.ready).toBe(false);
    expect(formRow(row!).status).toBe('offen');
    expect(formSeed(row!, data)).toMatchObject({ fields: { who: [ENRICO.id] } });
    expect(formWrite(row!, data)).toBeUndefined();
  });

  it('AC-018: the chore window is "Flexibel" every 28 days, "Fest: Nadja", at 18:00', () => {
    const [row] = resolveCardForms(drafts(windows), data);
    const seed = formSeed(row!, data);
    if (seed.form !== 'chore') throw new Error('chore expected');
    expect(seed.draft).toMatchObject({
      title: 'Fenster putzen',
      rhythm: 'flexible',
      everyDays: 28,
      assignment: 'fixed',
      fixedMemberId: NADJA.id,
      effort: '1',
    });
    expect(choreDraftErrors(seed.draft)).toEqual({});
    expect(seed.time).toEqual('18:00');
    expect(formRow(row!).detail).toBe('Aufgabe · alle 28 Tage · Nadja');
  });

  it('AC-014: "n übernehmen" writes the chore as "Anlegen" of the window would', () => {
    const [row] = resolveCardForms(drafts(windows), data);
    const seed = formSeed(row!, data);
    if (seed.form !== 'chore') throw new Error('chore expected');
    expect(formWrite(row!, data)).toEqual({
      form: 'chore',
      input: {
        ...choreFieldsOf(seed.draft, [...data.members]),
        dueTime: '18:00',
        remindAtDueTime: true,
        noticeDaysBefore: 0,
      },
    });
  });

  it('a chore without a rhythm is open: the person chooses the day', () => {
    const [row] = resolveCardForms(
      drafts({ ...windows, chore: { ...windows.chore, rhythm: null } }),
      data,
    );
    expect(row!.open).toContain('rhythm');
    expect(formWrite(row!, data)).toBeUndefined();
  });

  it('AC-019: the Dauerposten has the article Milch, amount 2 and weekly on Saturday', () => {
    const [row] = resolveCardForms(drafts(milk), data);
    expect(formSeed(row!, data)).toEqual({
      form: 'recurring',
      articleId: 'a-milk',
      query: 'Milch',
      amountText: '2',
      note: '',
      rule: { type: 'weekly', every: 1, weekdays: [6] },
      problems: [],
    });
    expect(formRow(row!)).toMatchObject({
      title: 'Milch',
      detail: 'Dauerposten · 2 · wöchentlich Sa',
      status: 'neu',
    });
    expect(formWrite(row!, data)).toEqual({
      form: 'recurring',
      article: { id: 'a-milk' },
      input: {
        amount: { count: 2 },
        note: '',
        rule: { type: 'weekly', every: 1, weekdays: [6] },
        paused: false,
      },
    });
  });

  it('AC-015, AC-019: a new article of a Dauerposten is searched by its name and created once', () => {
    const [row] = resolveCardForms(
      drafts({ ...milk, recurring: { ...milk.recurring, article: 'Tahini' } }),
      data,
    );
    expect(formSeed(row!, data)).toMatchObject({ articleId: undefined, query: 'Tahini' });
    expect(formRow(row!).saves).toBe('Artikel „Tahini“ wird neu angelegt');
    expect(formWrite(row!, data)).toMatchObject({ article: { create: 'Tahini' } });
  });

  it('decision 6: an amount the app does not read is a problem of the row', () => {
    const [row] = resolveCardForms(
      drafts({ ...milk, recurring: { ...milk.recurring, amount: 'ein paar' } }),
      data,
    );
    expect(row!.problems).toEqual([
      expect.objectContaining({ field: 'amount', value: 'ein paar' }),
    ]);
    expect(row!.ready).toBe(false);
  });

  it('AC-008: a Dauerposten the article has already says "gibt es schon"', () => {
    const [row] = resolveCardForms(drafts(milk), {
      ...data,
      recurringItems: [{ articleId: 'a-milk' }],
    });
    expect(formRow(row!).status).toBe('gibt es schon');
    expect(formWrite(row!, data)).toBeUndefined();
  });

  it('AC-020: the article is created with the draft values; the Bereich by its id', () => {
    const [row] = resolveCardForms(drafts(tahini), data);
    const input = {
      name: 'Tahini',
      synonyms: ['Sesammus'],
      areaId: 'area-kons',
      diet: 'vegan',
      isPantry: true,
    };
    expect(formSeed(row!, data)).toEqual({ form: 'article', input, problems: [] });
    expect(formWrite(row!, data)).toEqual({ form: 'article', input });
    expect(formRow(row!).detail).toBe('Artikel · Konserven · vegan · Vorrat');
  });

  it('AC-021: an activity on its own opens "Aktivität anlegen" with name and address', () => {
    const [row] = resolveCardForms(
      drafts({
        form: 'activity',
        ref: null,
        activity: { name: 'Kletterhalle Nord', address: 'Nordstr. 1', description: null },
      }),
      data,
    );
    expect(formSeed(row!, data)).toEqual({
      form: 'activity',
      create: { name: 'Kletterhalle Nord', address: 'Nordstr. 1' },
      problems: [],
    });
    expect(formRow(row!)).toMatchObject({
      title: 'Kletterhalle Nord',
      detail: 'Aktivität · Nordstr. 1',
      status: 'neu',
    });
  });

  it('a problem in the words of its window: "Notiz" of a trip, "Zusatz" of a Dauerposten', () => {
    const long = {
      field: 'note',
      value: '600 Zeichen',
      problem: 'zu lang: 600 Zeichen, höchstens 500',
      fix: '',
    };
    expect(formProblemLine('trip', long)).toBe('Notiz zu lang: 600 Zeichen, höchstens 500');
    expect(
      formProblemLine('recurring', { ...long, problem: 'zu lang: 600 Zeichen, höchstens 200' }),
    ).toBe('Zusatz zu lang: 600 Zeichen, höchstens 200');
    expect(
      formProblemLine('article', {
        field: 'area',
        value: 'Kühlregal',
        problem: 'diesen Bereich gibt es nicht',
        fix: '',
      }),
    ).toBe('Bereich „Kühlregal“: diesen Bereich gibt es nicht');
  });

  it('AC-004: every field of the commands comes from the draft or is left out with a reason', () => {
    expect(Object.keys(TRIP_FORM_FIELDS).sort()).toEqual(
      ['bagIds', 'draft', 'from', 'kind', 'memberIds', 'note', 'to'].sort(),
    );
    expect(Object.keys(RECURRING_FORM_FIELDS).sort()).toEqual(
      ['amount', 'articleId', 'note', 'paused', 'rule'].sort(),
    );
    expect(Object.keys(ARTICLE_FORM_FIELDS).sort()).toEqual(
      ['areaId', 'defaultShoppingRule', 'diet', 'isPantry', 'name', 'synonyms'].sort(),
    );
    expect(CHORE_FORM_FIELDS.lastDoneOn).toEqual({ omitted: expect.any(String) });
  });
});

describe('a row names every field it saves (spec 0127, Risiken)', () => {
  const saves = (item: Record<string, unknown>) =>
    formRow(resolveCardForms(drafts(item), data)[0]!).saves;

  it('AC-013: an article shows other names and the Einkaufsregel', () => {
    expect(
      saves({
        ...tahini,
        article: { ...tahini.article, synonyms: ['Milch', 'Sesammus'], shopping_rule: 'skip' },
      }),
    ).toBe('Andere Namen: Milch, Sesammus · Einkaufsregel: nie auf die Liste');
  });

  it('AC-013: a chore shows Raum, Aufwand, Saison, Nächstes Mal and Uhrzeit', () => {
    expect(
      saves({
        ...windows,
        chore: {
          ...windows.chore,
          room: 'Küche',
          effort: 3,
          season: { from: 4, to: 9 },
          next_due: '2027-03-03',
        },
      }),
    ).toBe('Raum: Küche · Aufwand 3 · Saison: Apr–Sep · fällig ab Mi 3.3. · um 18:00');
  });

  it('AC-013: a trip shows that it is an Entwurf', () => {
    expect(saves({ ...rome, trip: { ...rome.trip, planning: true } })).toBe('Entwurf');
    expect(saves(rome)).toBeUndefined();
  });

  it('AC-013: a long value is cut with "…" but keeps its label', () => {
    const long = saves({ ...windows, chore: { ...windows.chore, room: 'x'.repeat(80) } }) ?? '';
    expect(long).toContain(`Raum: ${'x'.repeat(39)}…`);
  });
});
