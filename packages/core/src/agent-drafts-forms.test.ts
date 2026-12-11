import { describe, expect, it } from 'vitest';

import {
  AgentDraftSchema,
  draftsFeedback,
  draftsParameters,
  heldForms,
  legacyFormActions,
  parseDrafts,
  resolveDrafts,
  resolveFormDrafts,
  type FormHousehold,
} from './agent-drafts';

// Spec 0127, REQ-002/REQ-003: propose_drafts with the forms trip, chore, recurring and article, and
// activities and restaurants on their own – checked, resolved in the household and heard back.

const MILCH = '11111111-1111-4111-8111-111111111111';
const FENSTER = '22222222-2222-4222-8222-222222222222';

const household: FormHousehold = {
  rows: {
    recipe: [],
    restaurant: [{ id: 'r1', name: 'Osteria Lumen' }],
    activity: [{ id: 'a1', name: 'Bouldern' }],
  },
  members: [
    { id: 'm1', name: 'Enrico' },
    { id: 'm2', name: 'Nadja' },
  ],
  slots: [{ id: 's1', name: 'Abend', sort: 0 }],
  chores: [{ id: FENSTER, name: 'Fenster putzen' }],
  articles: [{ id: MILCH, name: 'Milch', synonyms: ['H-Milch', 'Vollmilch'] }],
  areas: [
    { id: 'area1', name: 'Konserven' },
    { id: 'area2', name: 'Obst & Gemüse' },
  ],
  recurring: [],
};

const NULLS = {
  ref: null,
  calendar_entry: null,
  activity: null,
  restaurant: null,
  trip: null,
  chore: null,
  recurring: null,
  article: null,
};
const draft = (form: string, value: Record<string, unknown>, ref: string | null = null) => ({
  ...NULLS,
  ref,
  form,
  [form]: value,
});
const call = (...drafts: unknown[]) => JSON.stringify({ title: null, drafts });

const rom = {
  kind: 'trip',
  from: '2027-03-03',
  to: '2027-03-07',
  people: ['Nadja'],
  note: 'Rom',
  planning: null,
};
const fenster = {
  title: 'Küchenfenster putzen',
  room: null,
  rhythm: 'alle 28 Tage',
  who: null,
  effort: null,
  next_due: null,
  due_time: null,
  season: null,
};
const milch = { article: 'h-milch', amount: '2', note: null, rhythm: 'wöchentlich Sa' };
const tahini = {
  name: 'Tahini',
  area: 'Konserven',
  diet: 'vegan',
  synonyms: [],
  pantry: null,
  shopping_rule: null,
};

describe('propose_drafts with the forms of spec 0127 (REQ-002)', () => {
  it('AC-005: a trip draft is a card of its own, new, "wird beim Übernehmen neu angelegt"', () => {
    const parsed = parseDrafts(call(draft('trip', rom)));
    expect(parsed.problems).toEqual([]);
    expect(parsed.drafts).toEqual([
      {
        form: 'trip',
        line: 1,
        trip: {
          kind: 'trip',
          from: '2027-03-03',
          to: '2027-03-07',
          people: ['Nadja'],
          note: 'Rom',
        },
        problems: [],
        assumed: [],
      },
    ]);
    expect(AgentDraftSchema.parse(parsed.drafts[0])).toEqual(parsed.drafts[0]);
    const forms = resolveFormDrafts(parsed.drafts, household);
    expect(forms[0]).toMatchObject({
      status: 'new',
      ready: true,
      people: [{ id: 'm2', name: 'Nadja' }],
    });
    expect(draftsFeedback(parsed.drafts, resolveDrafts(parsed.drafts, household), forms)).toEqual([
      {
        draft: 1,
        form: 'trip',
        name: 'Rom',
        status: 'new',
        note: 'wird beim Übernehmen neu angelegt',
        people: ['Nadja'],
      },
    ]);
  });

  it('AC-007: an activity on its own is shown, not dropped (replaces spec 0123, AC-006 third case)', () => {
    const parsed = parseDrafts(
      call(
        draft('activity', { name: 'Kletterhalle Nord', address: 'Nordstr. 1', description: null }),
      ),
    );
    expect(parsed.problems).toEqual([]);
    expect(parsed.drafts).toEqual([
      expect.objectContaining({
        form: 'activity',
        activity: { name: 'Kletterhalle Nord', address: 'Nordstr. 1' },
      }),
    ]);
    expect(resolveFormDrafts(parsed.drafts, household)).toEqual([
      expect.objectContaining({ line: 1, status: 'new', ready: true }),
    ]);
  });

  it('a place a calendar entry points at stays the target, not a row of its own', () => {
    const parsed = parseDrafts(
      call(
        draft('activity', { name: 'Kletterhalle Nord', address: null, description: null }, 'a1'),
        draft('calendar_entry', {
          target: { kind: 'activity', name: null, id: null, ref: 'a1' },
          date: '2027-03-03',
          slot: null,
          starts_at: null,
          ends_at: null,
          note: null,
          notes: null,
          people: [],
          guests: null,
          cook: null,
          repeat: null,
        }),
      ),
    );
    expect(resolveFormDrafts(parsed.drafts, household)).toEqual([]);
    expect(resolveDrafts(parsed.drafts, household)).toHaveLength(1);
  });

  it('every form is in the strict tool parameters', () => {
    const items = (
      draftsParameters() as {
        properties: {
          drafts: { items: { required: string[]; properties: Record<string, unknown> } };
        };
      }
    ).properties.drafts.items;
    expect(items.required).toEqual(
      expect.arrayContaining([
        'form',
        'trip',
        'chore',
        'recurring',
        'article',
        'activity',
        'restaurant',
      ]),
    );
    expect(JSON.stringify(items.properties.form)).toMatch(
      /"trip".*"chore".*"recurring".*"article"/,
    );
  });
});

describe('resolving the forms in the household (spec 0127, REQ-003)', () => {
  it('AC-008: "h-milch" is the article "Milch"; a second Dauerposten for it is a problem', () => {
    const parsed = parseDrafts(call(draft('recurring', milch)));
    const [row] = resolveFormDrafts(parsed.drafts, household);
    expect(row).toMatchObject({
      status: 'new',
      article: { status: 'linked', id: MILCH, name: 'Milch' },
      ready: true,
    });
    const [again] = resolveFormDrafts(parsed.drafts, { ...household, recurring: [MILCH] });
    expect(again!.problems).toEqual([
      expect.objectContaining({
        field: 'article',
        value: 'Milch',
        problem: 'gibt es schon',
        fix: expect.stringMatching(/propose_changes/),
      }),
    ]);
    expect(again!.ready).toBe(false);
  });

  it('AC-009: an existing chore is a problem, not ticked; a near article holds the card once', () => {
    const chore = parseDrafts(call(draft('chore', { ...fenster, title: 'fenster putzen' })));
    const [exists] = resolveFormDrafts(chore.drafts, household);
    expect(exists).toMatchObject({
      status: 'exists',
      existing: { id: FENSTER, name: 'Fenster putzen' },
      ready: false,
    });
    expect(exists!.problems[0]).toMatchObject({ field: 'title', problem: 'gibt es schon' });

    const hafer = parseDrafts(
      call(draft('article', { ...tahini, name: 'Hafermilch', area: null })),
    );
    const near = resolveFormDrafts(hafer.drafts, household);
    expect(near[0]).toMatchObject({ status: 'new', similar: ['Milch'] });
    const accepted = new Set<string>();
    const held = heldForms(near, accepted);
    expect(held).toEqual(['article:hafermilch']);
    for (const key of held) accepted.add(key);
    expect(heldForms(near, accepted)).toEqual([]);
  });

  it('AC-010: people, "wer" and the area resolved; unknown ones are problems with the names', () => {
    const parsed = parseDrafts(
      call(
        draft('trip', { ...rom, people: ['nadja', 'Paula'] }),
        draft('chore', { ...fenster, who: 'Paula' }),
        draft('article', { ...tahini, area: 'Kühlregal' }),
      ),
    );
    const [trip, chore, article] = resolveFormDrafts(parsed.drafts, household);
    expect(trip!.people).toEqual([{ id: 'm2', name: 'Nadja' }]);
    expect(trip!.problems).toEqual([
      expect.objectContaining({
        field: 'people',
        value: 'Paula',
        fix: expect.stringMatching(/Enrico, Nadja/),
      }),
    ]);
    expect(chore!.problems).toEqual([
      expect.objectContaining({
        field: 'who',
        value: 'Paula',
        fix: expect.stringMatching(/Enrico, Nadja/),
      }),
    ]);
    expect(article!.problems).toEqual([
      expect.objectContaining({
        field: 'area',
        value: 'Kühlregal',
        problem: 'diesen Bereich gibt es nicht',
        fix: expect.stringMatching(/Konserven, Obst & Gemüse/),
      }),
    ]);
    const tahiniRow = resolveFormDrafts(
      parseDrafts(call(draft('article', tahini))).drafts,
      household,
    )[0];
    expect(tahiniRow).toMatchObject({ area: { id: 'area1', name: 'Konserven' }, ready: true });
  });

  it('a trip without people is open: the window starts with the person herself', () => {
    const [row] = resolveFormDrafts(
      parseDrafts(call(draft('trip', { ...rom, people: [] }))).drafts,
      household,
    );
    expect(row).toMatchObject({ open: ['people'], ready: false });
  });

  it('AC-011: a chore of another household is new, without its name', () => {
    const parsed = parseDrafts(call(draft('chore', { ...fenster, title: 'Fenster putzen' })));
    const [row] = resolveFormDrafts(parsed.drafts, { ...household, chores: [] });
    expect(row).toMatchObject({ status: 'new', similar: [], ready: true });
    expect(JSON.stringify(draftsFeedback(parsed.drafts, [], [row!]))).not.toContain(FENSTER);
  });

  it('an existing place on its own is a problem with its name', () => {
    const parsed = parseDrafts(
      call(draft('restaurant', { name: 'osteria lumen', address: null, cuisine: null })),
    );
    const [row] = resolveFormDrafts(parsed.drafts, household);
    expect(row).toMatchObject({ status: 'exists', existing: { id: 'r1', name: 'Osteria Lumen' } });
  });
});

describe('older apps (spec 0127, REQ-006)', () => {
  it('AC-022: the forms become lines "Neu anlegen" of the collect card, as propose_changes made them', () => {
    const parsed = parseDrafts(
      call(
        draft('trip', rom),
        draft('chore', { ...fenster, who: 'Nadja', season: { from: 10, to: 3 } }),
        draft('recurring', milch),
        draft('article', { ...tahini, synonyms: ['Sesampaste'], pantry: true }),
        draft('activity', { name: 'Kletterhalle Nord', address: 'Nordstr. 1', description: null }),
      ),
    );
    expect(legacyFormActions(parsed.drafts)).toEqual([
      {
        kind: 'create_entry',
        entity: 'trip',
        name: 'Rom',
        fields: [
          { field: 'kind', value: 'Reise' },
          { field: 'from_on', value: '2027-03-03' },
          { field: 'to_on', value: '2027-03-07' },
          { field: 'people', value: 'Nadja' },
          { field: 'note', value: 'Rom' },
        ],
      },
      {
        kind: 'create_entry',
        entity: 'chore',
        name: 'Küchenfenster putzen',
        fields: [
          { field: 'recurrence', value: 'alle 28 Tage' },
          { field: 'assignment', value: 'Nadja' },
          { field: 'active_months', value: '10, 11, 12, 1, 2, 3' },
        ],
      },
      {
        kind: 'create_entry',
        entity: 'recurring',
        name: 'h-milch',
        fields: [
          { field: 'amount', value: '2' },
          { field: 'rule', value: 'wöchentlich Sa' },
        ],
      },
      {
        kind: 'create_entry',
        entity: 'article',
        name: 'Tahini',
        fields: [
          { field: 'area', value: 'Konserven' },
          { field: 'diet', value: 'vegan' },
          { field: 'synonyms', value: 'Sesampaste' },
          { field: 'is_pantry', value: 'ja' },
        ],
      },
      {
        kind: 'create_entry',
        entity: 'activity',
        name: 'Kletterhalle Nord',
        fields: [{ field: 'address', value: 'Nordstr. 1' }],
      },
    ]);
  });
});
