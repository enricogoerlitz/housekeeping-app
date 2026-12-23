import { describe, expect, it } from 'vitest';

import {
  AGENT_SEARCH_TOOLS,
  agentSearchParameters,
  detailReads,
  detailsOutput,
  parseSearchCall,
  searchKinds,
  searchOutput,
  searchReads,
  searchToolLabel,
  storedSearchStep,
  type SearchArgs,
  type SearchData,
} from './agent-household-search';
import type { ToolRow } from './agent-tools';
import { stepLine } from './ai-agent';

// Spec 0078, REQ-001/REQ-002: the ranking and the output of `search_household` and `get_details`.
// The edge function brings the rows (the person's RLS) and the similarities of the database.

const ENRICO = 'e0000000-0000-4000-8000-000000000001';
const NADJA = 'e0000000-0000-4000-8000-000000000002';
const id = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const LASAGNE = id(1);
const CURRY = id(2);
const SALAD = id(3);
const PARTY = id(4);
const VESUVIO = id(11);
const CLIMB = id(21);
const HIKE = id(22);
const SAUNA = id(23);
const SPINACH = id(91);

const recipe = (recipeId: string, title: string, more: ToolRow = {}): ToolRow => ({
  id: recipeId,
  kind: 'recipe',
  title,
  course: 'main',
  tags: [],
  ingredients: [],
  steps: [],
  variants: [],
  cooked_count: 0,
  ...more,
});
const done = (kind: string, target: string, date: string, entry: number): ToolRow => ({
  id: id(entry),
  kind,
  [`${kind}_id`]: target,
  date,
  not_done: false,
  eater_ids: [],
});

const base = {
  today: '2026-12-03',
  members: [
    { id: ENRICO, name: 'Enrico' },
    { id: NADJA, name: 'Nadja' },
  ],
  mealSlots: [],
};
const data: SearchData = {
  recipe: {
    ...base,
    rows: {
      recipes: [
        recipe(LASAGNE, 'Lasagne', {
          total_minutes: 60,
          ingredients: [
            {
              id: 'i1',
              articleId: SPINACH,
              amount: { text: '500 g' },
              group: 'Füllung',
              prepNote: 'gehackt',
            },
            { id: 'i2', articleId: SPINACH, variantId: 'v1' },
          ],
          variants: [{ id: 'v1', name: 'Vegan', isDefault: true }],
        }),
        recipe(CURRY, 'Süßkartoffel-Curry', { total_minutes: 30, tags: ['scharf'] }),
        recipe(SALAD, 'Gurkensalat', { total_minutes: 10, course: 'side' }),
        recipe(PARTY, 'Party', { kind: 'collection', course: null }),
      ],
      articles: [{ id: SPINACH, name: 'Spinat', diet: 'vegan' }],
      recipe_ratings: [
        { recipe_id: LASAGNE, member_id: ENRICO, stars: 4, from_entry_id: null },
        { recipe_id: LASAGNE, member_id: NADJA, stars: 5, from_entry_id: null },
      ],
      visit_ratings: [{ entry_id: id(101), member_id: ENRICO, stars: 5 }],
      recipe_favorites: [{ recipe_id: LASAGNE, member_id: NADJA }],
      meal_plan_entries: [done('recipe', LASAGNE, '2026-11-20', 101)],
    },
  },
  restaurant: {
    ...base,
    rows: {
      restaurants: [{ id: VESUVIO, name: 'Pizzeria Vesuvio', tags: ['pizza'], price_level: 2 }],
    },
  },
  activity: {
    ...base,
    rows: {
      activities: [
        { id: CLIMB, name: 'Kletterwald', remembered: true },
        { id: HIKE, name: 'Wandern', remembered: true },
        { id: SAUNA, name: 'Sauna', remembered: true },
      ],
      meal_plan_entries: [done('activity', CLIMB, '2026-11-01', 102)],
    },
  },
};

const args = (input: Record<string, unknown>): SearchArgs => {
  const call = parseSearchCall('search_household', JSON.stringify(input));
  if (!call.ok || call.name !== 'search_household') throw new Error('refused');
  return call.args;
};
const search = (input: Record<string, unknown>, similarity: Record<string, number> | undefined) => {
  const result = searchOutput(
    args(input),
    data,
    similarity && new Map(Object.entries(similarity)),
    't1',
  );
  const json = JSON.parse(result.output) as { items: Record<string, unknown>[] } & Record<
    string,
    unknown
  >;
  return { ...result, json, titles: json.items.map((item) => item.title) };
};

describe('search_household (REQ-001)', () => {
  it('AC-001: "Gemüselasagne" finds "Lasagne" by meaning', () => {
    const found = search(
      { query: 'Gemüselasagne' },
      { [LASAGNE]: 0.6, [CURRY]: 0.4, [SALAD]: 0.35, [VESUVIO]: 0.38, [SAUNA]: 0.1 },
    );
    expect(found.titles[0]).toBe('Lasagne');
    // Far from the nearest one is no hit.
    expect(found.titles).not.toContain('Sauna');
  });

  it('spec 0204, AC-001: a recipe hit names the diet of each variant', () => {
    const found = search({ query: 'Lasagne', diet: ['vegan'] }, { [LASAGNE]: 0.6 });
    expect(found.json.items[0]).toMatchObject({
      title: 'Lasagne',
      variant_diets: ['Vegan: vegan'],
    });
  });

  it('decision 5: an exact name stays on top although others are nearer in meaning', () => {
    const near = { [LASAGNE]: 0.5, [SALAD]: 0.49, [CURRY]: 0.48, [PARTY]: 0.46 };
    expect(search({ query: 'Party' }, near).titles[0]).toBe('Party');
    // … but a part of a compound is no name: "Süßes" must not bring up "Süßkartoffel".
    expect(search({ query: 'was Süßes' }, near).titles[0]).toBe('Lasagne');
  });

  it('AC-003: "lange nicht gemacht": by meaning first, then the longest ago, never done on top', () => {
    const found = search(
      { query: 'aktiv und draußen', kinds: ['activity'], sort: 'longest_ago' },
      { [CLIMB]: 0.52, [HIKE]: 0.5, [SAUNA]: 0.3 },
    );
    expect(found.titles).toEqual(['Wandern', 'Kletterwald']);
    expect(found.json.items[1]).toMatchObject({ last: '2026-11-01', count: 1 });
  });

  it('gives core data, stars per person, favourite of, last and how often', () => {
    const [lasagne] = search({ query: 'Lasagne', kinds: ['recipe'] }, { [LASAGNE]: 0.6 }).json
      .items;
    expect(lasagne).toEqual({
      id: LASAGNE,
      kind: 'recipe',
      title: 'Lasagne',
      course: 'Hauptgericht',
      diet: 'vegan',
      // Spec 0204, AC-001.
      variant_diets: ['Vegan: vegan'],
      total_minutes: 60,
      // Enrico: 4 at the recipe and 5 for the visit; the average counts every rating the same.
      stars: { Enrico: 4.5, Nadja: 5 },
      rating: 4.7,
      favorite_of: ['Nadja'],
      last: '2026-11-20',
      count: 1,
    });
  });

  it('filters: minutes, diet, favourite, not since; a recipe filter means recipes', () => {
    const near = { [LASAGNE]: 0.5, [SALAD]: 0.49, [CURRY]: 0.48, [VESUVIO]: 0.5, [CLIMB]: 0.5 };
    expect(search({ query: 'x', max_minutes: 30 }, near).titles).toEqual([
      'Gurkensalat',
      'Süßkartoffel-Curry',
    ]);
    expect(search({ query: 'x', diet: ['vegan'] }, near).titles).toEqual(['Lasagne']);
    expect(search({ query: 'x', favorite: true }, near).titles).toEqual(['Lasagne']);
    expect(
      search({ query: 'x', kinds: ['activity'], not_since: '2026-10-01' }, near).titles,
    ).toEqual([]);
    expect(search({ query: 'x', max_price_level: 2 }, near).titles).toEqual(['Pizzeria Vesuvio']);
    expect(searchKinds(args({ query: 'x', kinds: ['collection'] }))).toEqual(['collection']);
  });

  it('AC-008: without similarities the words search, and the output says so', () => {
    const found = search({ query: 'Lasagne und Kletterwald' }, undefined);
    expect(found.titles).toEqual(['Kletterwald', 'Lasagne']);
    expect(found.json.semantic).toBe(false);
    expect(found.step.details).toContain('Nur nach Wörtern gesucht');
    expect(search({ query: 'Gemüselasagne' }, undefined).titles).toEqual([]);
  });

  it('an entry without a vector is still found by its name', () => {
    expect(search({ query: 'Gurkensalat' }, { [LASAGNE]: 0.3 }).titles).toContain('Gurkensalat');
  });

  it('refuses arguments outside the allow-list', () => {
    for (const bad of [
      '{',
      '{}',
      '{"query":""}',
      '{"query":"x","household_id":"y"}',
      '{"query":"x","kinds":["household"]}',
      '{"query":"x","sort":"drop table"}',
    ])
      expect(parseSearchCall('search_household', bad), bad).toMatchObject({
        ok: false,
        error: 'invalid_arguments',
      });
    expect(args({ query: 'x'.repeat(5000), limit: 9999 })).toMatchObject({ limit: 30 });
    expect(String(args({ query: 'x'.repeat(5000) }).query)).toHaveLength(300);
  });
});

describe('get_details (REQ-002)', () => {
  const details = (ids: unknown) => {
    const call = parseSearchCall('get_details', JSON.stringify({ ids }));
    return call;
  };

  it('AC-004: the whole recipe: groups, steps, variants, notes', () => {
    const result = detailsOutput(
      [LASAGNE, id(77)],
      data,
      {
        recipes: [
          {
            ...data.recipe!.rows.recipes![0]!,
            description: 'Mit viel Käse',
            notes: 'Reicht für zwei Tage',
            servings: 4,
            steps: [
              { id: 's1', text: 'Schichten' },
              { id: 's2', text: 'Backen', timerMinutes: 40, variantId: 'v1' },
            ],
            links: [{ url: 'https://example.test/lasagne' }],
          },
        ],
      },
      't1',
    );
    const json = JSON.parse(result.output) as { items: unknown[]; not_found: string[] };
    expect(json.not_found).toEqual([id(77)]);
    expect(json.items).toMatchObject([
      {
        id: LASAGNE,
        kind: 'recipe',
        title: 'Lasagne',
        description: 'Mit viel Käse',
        notes: 'Reicht für zwei Tage',
        servings: 4,
        variants: ['Vegan (Standard)'],
        ingredients: { Füllung: ['500 g Spinat (gehackt)'], 'ohne Gruppe': ['Spinat [Vegan]'] },
        steps: ['Schichten', 'Backen (40 Min.) [Vegan]'],
        links: ['https://example.test/lasagne'],
        stars: { Enrico: 4.5, Nadja: 5 },
      },
    ]);
    expect(result.step).toMatchObject({ label: 'Liest Einzelheiten', detail: 'Lasagne', count: 1 });
  });

  it('AC-004: the dishes of a collection', () => {
    const result = detailsOutput(
      [PARTY],
      data,
      {
        recipes: [{ ...data.recipe!.rows.recipes![3]!, notes: null }],
        collection_recipes: [{ collection_id: PARTY, recipe_id: CURRY, sort: 0 }],
      },
      't1',
    );
    expect(JSON.parse(result.output)).toMatchObject({
      items: [{ kind: 'collection', recipes: [{ id: CURRY, title: 'Süßkartoffel-Curry' }] }],
    });
  });

  it('takes one to ten ids and only ids', () => {
    expect(details([LASAGNE])).toMatchObject({ ok: true, ids: [LASAGNE] });
    expect(details([LASAGNE, LASAGNE])).toMatchObject({ ok: true, ids: [LASAGNE] });
    expect(details([])).toMatchObject({ ok: false });
    expect(details(null)).toMatchObject({ ok: false });
    expect(details(['id=eq.1'])).toMatchObject({ ok: false });
    expect(details(Array.from({ length: 11 }, (_, n) => id(n)))).toMatchObject({ ok: false });
  });
});

describe('the tools', () => {
  it('Foundry gets strict schemas: every key required', () => {
    for (const name of AGENT_SEARCH_TOOLS) {
      const schema = agentSearchParameters(name);
      expect(schema.additionalProperties).toBe(false);
      expect(schema.required).toEqual(Object.keys(schema.properties));
    }
  });

  it('reads only what the asked kinds need', () => {
    const tables = (kinds: Parameters<typeof searchReads>[0]) =>
      Object.fromEntries(
        Object.entries(searchReads(kinds, base.today)).map(([kind, reads]) => [
          kind,
          reads.map((read) => read.table),
        ]),
      );
    expect(Object.keys(tables(['restaurant']))).toEqual(['restaurant']);
    expect(Object.keys(tables(['collection']))).toEqual(['recipe']);
    expect(tables(['activity']).activity).toContain('activity_favorites');
    expect(detailReads().map((read) => read.table)).toEqual([
      'recipes',
      'restaurants',
      'activities',
    ]);
  });

  it('a stored conversation shows the step again', () => {
    const found = search({ query: 'Lasagne', kinds: ['recipe'] }, { [LASAGNE]: 0.6 });
    const stored = storedSearchStep(
      'search_household',
      JSON.stringify({ query: 'Lasagne', kinds: ['recipe'] }),
      found.output,
      't1',
    );
    expect(stored).toEqual(found.step);
    expect(storedSearchStep('get_details', JSON.stringify({ ids: [LASAGNE] }), '', 't1')).toEqual({
      id: 't1',
      kind: 'tool',
      label: 'Liest Einzelheiten',
      details: [],
      status: 'done',
    });
    expect(storedSearchStep('list_recipes', '{}', '{}', 't1')).toBeUndefined();
    expect(searchToolLabel('search_household')).toBe('Sucht in euren Daten');
    expect(searchToolLabel('list_recipes')).toBeUndefined();
  });
});

describe('search_household pages (REQ-006, Nachtrag 04.12.2026)', () => {
  // 25 activities near the question, one far away: the nearest first, a page of ten.
  const many: SearchData = {
    activity: {
      ...base,
      rows: {
        activities: [
          ...Array.from({ length: 25 }, (_, index) => ({
            id: id(300 + index),
            name: `Ausflug ${String(index + 1).padStart(2, '0')}`,
          })),
          { id: id(399), name: 'Sauna' },
        ],
      },
    },
  };
  const near = new Map([
    ...Array.from({ length: 25 }, (_, index) => [id(300 + index), 0.6 - index / 1000] as const),
    [id(399), 0.1] as const,
  ]);
  const page = (input: Record<string, unknown>) => {
    const result = searchOutput(args(input), many, near, 't1');
    const json = JSON.parse(result.output) as {
      items: { id: string }[];
      total: number;
      offset: number;
      next_offset: number | null;
    };
    return { ...result, json, ids: json.items.map((item) => item.id) };
  };
  const range = (from: number, count: number) =>
    Array.from({ length: count }, (_, index) => id(from + index));

  it('AC-016: the same question with the next offset brings the next ten, none twice', () => {
    const first = page({ query: 'Ausflug', kinds: ['activity'] });
    const second = page({ query: 'Ausflug', kinds: ['activity'], offset: first.json.next_offset });
    const third = page({ query: 'Ausflug', kinds: ['activity'], offset: second.json.next_offset });
    expect(first.json).toMatchObject({ total: 25, offset: 0, next_offset: 10 });
    expect(second.json).toMatchObject({ total: 25, offset: 10, next_offset: 20 });
    expect(third.json).toMatchObject({ total: 25, offset: 20, next_offset: null });
    expect(first.ids).toEqual(range(300, 10));
    expect(second.ids).toEqual(range(310, 10));
    expect(third.ids).toEqual(range(320, 5));
    expect([...first.ids, ...second.ids, ...third.ids]).not.toContain(id(399));
  });

  it('AC-016: a page keeps the limit of the call', () => {
    const second = page({ query: 'Ausflug', kinds: ['activity'], limit: 5, offset: 5 });
    expect(second.ids).toEqual(range(305, 5));
    expect(second.json.next_offset).toBe(10);
  });

  it('AC-017: the step says which hits a page brought; the first page reads as before', () => {
    const first = page({ query: 'Ausflug', kinds: ['activity'] });
    const second = page({ query: 'Ausflug', kinds: ['activity'], offset: 10 });
    expect(stepLine(first.step)).toBe(
      'Sucht in euren Daten · „Ausflug“ · Aktivitäten · 25 Treffer',
    );
    expect(first.step.details).toContain('Treffer 1–10 von 25');
    expect(stepLine(second.step)).toBe(
      'Sucht in euren Daten · „Ausflug“ · Aktivitäten · 10 weitere von 25',
    );
    expect(second.step.details).toContain('Treffer 11–20 von 25');
    const stored = storedSearchStep(
      'search_household',
      JSON.stringify({ query: 'Ausflug', kinds: ['activity'], offset: 10 }),
      second.output,
      't1',
    );
    expect(stored).toEqual(second.step);
    // Everything on one page: no range, as before.
    expect(
      search({ query: 'Lasagne', kinds: ['recipe'] }, { [LASAGNE]: 0.6 }).step.details,
    ).toEqual(['Nach Bedeutung und Wörtern gesucht']);
  });

  it('AC-018: past the end comes nothing and no next page; a bad offset is refused or clamped', () => {
    const past = page({ query: 'Ausflug', kinds: ['activity'], offset: 40 });
    expect(past.ids).toEqual([]);
    expect(past.json).toMatchObject({ total: 25, offset: 40, next_offset: null });
    expect(stepLine(past.step)).toBe(
      'Sucht in euren Daten · „Ausflug“ · Aktivitäten · 0 weitere von 25',
    );
    expect(args({ query: 'x', offset: 100_000 })).toMatchObject({ offset: 60 });
    expect(args({ query: 'x', offset: -3 })).toMatchObject({ offset: 0 });
    for (const bad of ['{"query":"x","offset":"10"}', '{"query":"x","offset":1.5}'])
      expect(parseSearchCall('search_household', bad), bad).toMatchObject({ ok: false });
  });
});
