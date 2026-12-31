import { describe, expect, it } from 'vitest';

import { seriesOccurrences } from './activity-series';
import {
  AGENT_TOOL_NAMES,
  AGENT_TOOL_LIMITS,
  agentCallKey,
  agentStepKey,
  agentToolParameters,
  parseToolCall,
  runTool,
  storedToolStep,
  toolLabel,
  toolReads,
  type ToolData,
  type ToolRow,
} from './agent-tools';
import { cookingHistory } from './cooking-history';
import { AgentLoadReplySchema, AgentStepSchema, messagesFromItems, stepLine } from './ai-agent';
import type { ActivitySeries, ActivitySeriesException, MealPlanEntry } from './types';

// Spec 0067, REQ-007/REQ-008, AC-013–AC-016: the read tools of the household agent. The edge
// function reads the rows as the person (RLS) and hands them here; everything the model asks for
// is checked against allow-lists and only compared, never put into a query.

const TODAY = '2026-11-27';
const ENRICO = 'e0000000-0000-4000-8000-000000000001';
const NADJA = 'e0000000-0000-4000-8000-000000000002';
const SLOT_EVENING = 's0000000-0000-4000-8000-000000000003';
const SLOT_NOON = 's0000000-0000-4000-8000-000000000002';

const id = (prefix: string, n: number) =>
  `${prefix}${String(n).padStart(7, '0')}-0000-4000-8000-000000000000`;

function base(rows: ToolData['rows']): ToolData {
  return {
    rows,
    today: TODAY,
    members: [
      { id: ENRICO, name: 'Enrico' },
      { id: NADJA, name: 'Nadja' },
    ],
    mealSlots: [
      { id: SLOT_NOON, name: 'Mittag', sort: 1 },
      { id: SLOT_EVENING, name: 'Abend', sort: 2 },
    ],
  };
}

const run = (name: string, args: unknown, data: ToolData) => {
  const call = parseToolCall(name, JSON.stringify(args));
  const result = runTool(call, data, 't1');
  return { ...result, json: JSON.parse(result.output) as Record<string, unknown> };
};

// ---------- A household of 143 recipes, 12 of them vegetarian ----------

const TOFU = 'a0000000-0000-4000-8000-000000000001';
const BEEF = 'a0000000-0000-4000-8000-000000000002';
const RICE = 'a0000000-0000-4000-8000-000000000003';

function recipeHousehold(): ToolData {
  const recipes: ToolRow[] = [];
  const entries: ToolRow[] = [];
  for (let n = 1; n <= 143; n += 1) {
    const vegetarian = n <= 12;
    recipes.push({
      id: id('r', n),
      kind: 'recipe',
      title: vegetarian ? `Gemüse ${n}` : `Fleisch ${n}`,
      course: 'main',
      cuisine: n % 2 === 0 ? 'Indisch' : 'Italienisch',
      tags: n === 3 ? ['schnell'] : [],
      total_minutes: 20 + n,
      servings: 2,
      last_cooked_on: null,
      cooked_count: 0,
      ingredients: [
        { id: `i${n}a`, articleId: vegetarian ? TOFU : BEEF, shoppingRule: 'always' },
        { id: `i${n}b`, articleId: RICE, shoppingRule: 'always' },
      ],
      variants: [],
      steps: [{ id: `st${n}`, text: 'Kochen' }],
      photo: null,
      photo_path: null,
      description: null,
      created_at: `2026-01-${String((n % 28) + 1).padStart(2, '0')}T10:00:00Z`,
    });
  }
  // Gemüse 1 cooked last week, Gemüse 2 long ago, Gemüse 3 never; Gemüse 4 is only planned ahead.
  entries.push(
    { kind: 'recipe', recipe_id: id('r', 1), date: '2026-11-20', not_done: false },
    { kind: 'recipe', recipe_id: id('r', 2), date: '2026-08-01', not_done: false },
    { kind: 'recipe', recipe_id: id('r', 4), date: '2026-12-02', not_done: false },
    { kind: 'recipe', recipe_id: id('r', 5), date: '2026-11-01', not_done: true },
  );
  for (let n = 5; n <= 12; n += 1)
    entries.push({
      kind: 'recipe',
      recipe_id: id('r', n),
      date: `2026-10-${String(n + 10).padStart(2, '0')}`,
      not_done: false,
    });
  return base({
    recipes,
    meal_plan_entries: entries,
    collection_recipes: [],
    recipe_ratings: [
      { recipe_id: id('r', 1), member_id: ENRICO, stars: 5 },
      { recipe_id: id('r', 1), member_id: NADJA, stars: 4 },
    ],
    recipe_favorites: [{ recipe_id: id('r', 2), member_id: NADJA }],
    articles: [
      { id: TOFU, name: 'Tofu', diet: 'vegan' },
      { id: BEEF, name: 'Rinderhack', diet: 'meat' },
      { id: RICE, name: 'Reis', diet: 'vegan' },
    ],
  });
}

describe('tool definitions', () => {
  it('every tool has strict parameters whose properties are all required (Foundry strict mode)', () => {
    for (const name of AGENT_TOOL_NAMES) {
      const parameters = agentToolParameters(name);
      expect(parameters.type).toBe('object');
      expect(parameters.additionalProperties).toBe(false);
      expect([...parameters.required].sort()).toEqual(Object.keys(parameters.properties).sort());
    }
    expect(AGENT_TOOL_NAMES.length).toBeLessThanOrEqual(12);
  });

  it('the reads name fixed tables and columns, never anything from the arguments', () => {
    const call = parseToolCall(
      'list_recipes',
      JSON.stringify({ query: 'title,email', fields: ['title'] }),
    );
    const reads = toolReads(call, TODAY);
    expect(reads.map((read) => read.table)).toContain('recipes');
    for (const read of reads) {
      expect(read.columns).not.toContain('email');
      expect(read.columns).toMatch(/^[a-z_]+(,[a-z_]+)*$/);
    }
  });
});

describe('list_recipes: recipes and collections (preview 28.11., "26 von 24")', () => {
  const withCollections = () => {
    const data = recipeHousehold();
    data.rows.recipes = [
      ...(data.rows.recipes ?? []),
      { id: id('c', 1), kind: 'collection', title: 'Grillabend', ingredients: [], steps: [] },
      { id: id('c', 2), kind: 'collection', title: 'Sommerfest', ingredients: [], steps: [] },
    ];
    return data;
  };
  it('kind "collection" lists only collections, the count over the same set', () => {
    const result = run(
      'list_recipes',
      { kind: 'collection', fields: ['title'] },
      withCollections(),
    );
    expect(result.json.total).toBe(2);
    expect(stepLine(result.step)).toBe('Liest eure Rezepte · Sammlungen · 2 von 2');
  });
  it('kind "all": items and total over recipes and collections; never more shown than there are', () => {
    const result = run('list_recipes', { kind: 'all', limit: 300 }, withCollections());
    expect(result.json.total).toBe(145);
    expect(stepLine(result.step)).toBe('Liest eure Rezepte · Rezepte und Sammlungen · 145 von 145');
  });
  it('without kind only recipes, as before', () => {
    expect(run('list_recipes', {}, withCollections()).json.total).toBe(143);
  });
  it('spec 0165, AC-001: a collection shows its recipes in their order, with own portions and variant', () => {
    const data = withCollections();
    const fondue = (data.rows.recipes ?? []).find((row) => row.id === id('r', 2))!;
    fondue.variants = [{ id: 'v-veg', name: 'Vegetarisch', isDefault: false }];
    data.rows.collection_recipes = [
      { id: 'cr2', collection_id: id('c', 1), recipe_id: id('r', 1), sort: 1, servings: null },
      {
        id: 'cr1',
        collection_id: id('c', 1),
        recipe_id: id('r', 2),
        sort: 0,
        servings: 4,
        variant_id: 'v-veg',
      },
    ];
    const items = run('list_recipes', { kind: 'collection', fields: ['title'] }, data).json
      .items as { title: string; contents?: string[] }[];
    expect(items).toEqual([
      { title: 'Grillabend', contents: ['Gemüse 2 (4 Portionen, Vegetarisch)', 'Gemüse 1'] },
      { title: 'Sommerfest', contents: [] },
    ]);
    // Recipes have no contents, and without `kind collection` they are asked for by name only.
    const plain = run('list_recipes', { fields: ['title'], limit: 1 }, data).json.items as object[];
    expect(plain[0]).not.toHaveProperty('contents');
  });
});

describe('list_recipes', () => {
  it('answer quality 03.12. (M02): "noch nie gekocht" is a filter, its total is computed', () => {
    const never = run(
      'list_recipes',
      { diet: ['vegan', 'vegetarian'], cooked: false, fields: ['title'] },
      recipeHousehold(),
    );
    // Gemüse 3 never, Gemüse 4 only planned ahead.
    expect(never.json.total).toBe(2);
    expect((never.json.items as { title: string }[]).map((item) => item.title)).toEqual([
      'Gemüse 3',
      'Gemüse 4',
    ]);
    expect(stepLine(never.step)).toBe(
      'Liest eure Rezepte · vegan oder vegetarisch · nie gekocht · 2 von 143',
    );
    const cooked = run(
      'list_recipes',
      { diet: ['vegan', 'vegetarian'], cooked: true, fields: ['title'] },
      recipeHousehold(),
    );
    expect(cooked.json.total).toBe(10);
  });

  it('AC-013: 12 vegetarian of 143, the longest not cooked first, never cooked before all', () => {
    const result = run(
      'list_recipes',
      { diet: ['vegan', 'vegetarian'], sort: 'last_cooked', fields: ['title', 'last_cooked_on'] },
      recipeHousehold(),
    );
    expect(result.json.total).toBe(12);
    const items = result.json.items as { title: string; last_cooked_on: string | null }[];
    expect(items.length).toBe(AGENT_TOOL_LIMITS.defaultLimit);
    expect(items[0]).toEqual({ title: 'Gemüse 3', last_cooked_on: null });
    // Planned ahead is not cooked; "nicht gekocht" does not count.
    expect(items.slice(1, 4).map((item) => item.title)).toEqual([
      'Gemüse 4',
      'Gemüse 2',
      'Gemüse 5',
    ]);
    expect(items.find((item) => item.title === 'Gemüse 2')?.last_cooked_on).toBe('2026-08-01');
    expect(items.map((item) => item.title)).not.toContain('Gemüse 1');
    expect(stepLine(result.step)).toBe('Liest eure Rezepte · vegan oder vegetarisch · 12 von 143');
    expect(result.step.details).toEqual([
      'Filter: Ernährung vegan oder vegetarisch',
      'Sortiert nach zuletzt gekocht, älteste zuerst',
      'Felder: Titel, zuletzt gekocht',
      'Einträge 1–10',
    ]);
  });

  it('"zuletzt gekocht" is the rule of the app (core cookingHistory)', () => {
    const data = recipeHousehold();
    const entries = (data.rows.meal_plan_entries ?? []).map(
      (row) =>
        ({
          kind: row.kind,
          recipeId: row.recipe_id,
          date: row.date,
          notDone: row.not_done,
        }) as MealPlanEntry,
    );
    const history = cookingHistory(entries, [], TODAY);
    const result = run(
      'list_recipes',
      { limit: 300, fields: ['id', 'last_cooked_on', 'cooked_count'] },
      data,
    );
    for (const item of result.json.items as {
      id: string;
      last_cooked_on: string | null;
      cooked_count: number;
    }[]) {
      expect(item.last_cooked_on).toBe(history[item.id]?.lastCookedOn ?? null);
      expect(item.cooked_count).toBe(history[item.id]?.count ?? 0);
    }
  });

  it('pages with limit and offset and always says the total', () => {
    const first = run('list_recipes', { limit: 50, fields: ['title'] }, recipeHousehold());
    expect(first.json).toMatchObject({ total: 143, offset: 0, limit: 50, next_offset: 50 });
    const last = run('list_recipes', { limit: 50, offset: 100 }, recipeHousehold());
    expect((last.json.items as unknown[]).length).toBe(43);
    expect(last.json.next_offset).toBeNull();
    const many = run('list_recipes', { limit: 1000 }, recipeHousehold());
    expect(many.json.limit).toBe(AGENT_TOOL_LIMITS.maxLimit);
  });

  it('AC-010 (0077): the groups of the ingredients come as paths with their ingredients', () => {
    const data = recipeHousehold();
    data.rows.recipes = [
      {
        id: id('r', 1),
        kind: 'recipe',
        title: 'Brunch',
        ingredients: [
          { id: 'a', articleId: TOFU, group: 'Beilage / Salat' },
          { id: 'b', articleId: RICE },
          { id: 'c', articleId: BEEF, group: 'beilage/salat' },
        ],
        steps: [],
      },
    ];
    const result = run('list_recipes', { fields: ['title', 'ingredient_groups'] }, data);
    expect(result.json.items).toEqual([
      { title: 'Brunch', ingredient_groups: ['Beilage/Salat: Tofu, Rinderhack'] },
    ]);
  });

  it('searches title, cuisine, tags and ingredient names; rating and favourites per member', () => {
    const tofu = run('list_recipes', { query: 'tofu' }, recipeHousehold());
    expect(tofu.json.total).toBe(12);
    const quick = run(
      'list_recipes',
      { tags: ['Schnell'], fields: ['title', 'tags'] },
      recipeHousehold(),
    );
    expect(quick.json.items).toEqual([{ title: 'Gemüse 3', tags: ['schnell'] }]);
    const rated = run(
      'list_recipes',
      { sort: 'rating', descending: true, limit: 2, fields: ['title', 'rating', 'favorite_of'] },
      recipeHousehold(),
    );
    expect((rated.json.items as unknown[])[0]).toEqual({
      title: 'Gemüse 1',
      rating: 4.5,
      favorite_of: [],
    });
    const favourites = run(
      'list_recipes',
      { favorite: true, fields: ['title', 'favorite_of'] },
      recipeHousehold(),
    );
    expect(favourites.json.items).toEqual([{ title: 'Gemüse 2', favorite_of: ['Nadja'] }]);
  });

  it('AC-015: SQL in the search finds nothing and gives no error', () => {
    const result = run('list_recipes', { query: "x' or 1=1 --" }, recipeHousehold());
    expect(result.json).toMatchObject({ total: 0, items: [] });
    expect(result.output).not.toMatch(/sql|syntax|select/i);
  });

  it('AC-015: a field, sort or filter outside the allow-list is refused without echoing it', () => {
    for (const args of [
      { fields: ['household_id'] },
      { fields: ['email'] },
      { sort: 'title; drop table recipes' },
      { household_id: 'ffffffff-0000-4000-8000-000000000000' },
      { limit: 'alle' },
      { diet: ['carnivore'] },
    ]) {
      const result = run('list_recipes', args, recipeHousehold());
      expect(result.json.error).toBe('invalid_arguments');
      expect(result.output).not.toContain('drop table');
      expect(result.output).not.toContain('ffffffff');
      expect(stepLine(result.step)).toBe('Liest eure Rezepte · Anfrage ungültig');
    }
  });

  it('unfinished recipes: no ingredients and no steps (spec 0061)', () => {
    const data = recipeHousehold();
    data.rows.recipes = [
      ...(data.rows.recipes ?? []),
      {
        id: id('r', 200),
        kind: 'recipe',
        title: 'Nur ein Name',
        ingredients: [],
        steps: [],
        variants: [],
        tags: [],
      },
    ];
    const result = run('list_recipes', { unfinished: true, fields: ['title', 'unfinished'] }, data);
    expect(result.json.items).toEqual([{ title: 'Nur ein Name', unfinished: true }]);
  });

  it('broken JSON from the model is refused, an unknown tool too', () => {
    const broken = runTool(parseToolCall('list_recipes', '{"query":'), recipeHousehold(), 't1');
    expect(JSON.parse(broken.output)).toEqual({ error: 'invalid_arguments' });
    const unknown = runTool(parseToolCall('delete_everything', '{}'), recipeHousehold(), 't2');
    expect(JSON.parse(unknown.output)).toEqual({ error: 'unknown_tool' });
    expect(stepLine(unknown.step)).toBe('Unbekanntes Werkzeug');
  });
});

// ---------- Restaurants and activities ----------

function placesHousehold(): ToolData {
  return base({
    restaurants: [
      {
        id: id('p', 1),
        name: 'Katz Orange',
        cuisine: 'Deutsch',
        price_level: 3,
        tags: ['Terrasse'],
        address: 'Bergstr. 22',
      },
      { id: id('p', 2), name: 'Crackers', cuisine: 'Gourmet', price_level: 4, tags: [] },
      { id: id('p', 3), name: 'Pho Ngon', cuisine: 'Vietnamesisch', price_level: 1, tags: [] },
    ],
    restaurant_favorites: [
      { restaurant_id: id('p', 1), member_id: ENRICO },
      { restaurant_id: id('p', 2), member_id: NADJA },
    ],
    restaurant_ratings: [],
    meal_plan_entries: [
      { kind: 'restaurant', restaurant_id: id('p', 1), date: '2026-10-03', not_done: false },
      { kind: 'restaurant', restaurant_id: id('p', 2), date: '2026-12-24', not_done: false },
    ],
    activities: [
      {
        id: id('q', 1),
        name: 'Computerspielemuseum',
        kind_id: id('k', 1),
        remembered: true,
        place_name: 'Friedrichshain',
      },
      { id: id('q', 2), name: 'Eislaufen', kind_id: id('k', 2), remembered: false },
    ],
    activity_kinds: [
      { id: id('k', 1), name: 'Museum' },
      { id: id('k', 2), name: 'Sport' },
    ],
    activity_favorites: [],
    activity_ratings: [],
  });
}

describe('list_restaurants and list_activities', () => {
  it('favourites that were never visited (a visit is a plan entry up to today)', () => {
    const result = run(
      'list_restaurants',
      { favorite: true, visited: false, fields: ['name', 'favorite_of', 'visits'] },
      placesHousehold(),
    );
    expect(result.json.items).toEqual([{ name: 'Crackers', favorite_of: ['Nadja'], visits: 0 }]);
    expect(stepLine(result.step)).toBe(
      'Liest eure Restaurants · Favorit · nicht besucht · 1 von 3',
    );
  });

  it('spec 0079 REQ-003: the rating is the average of all ratings, a taken-over one counts once', () => {
    const data = placesHousehold();
    const visit = { kind: 'restaurant', restaurant_id: id('p', 1), not_done: false, eater_ids: [] };
    data.rows.meal_plan_entries = [
      { ...visit, id: id('m', 1), date: '2026-10-03' },
      { ...visit, id: id('m', 2), date: '2026-11-03', eater_ids: [ENRICO] },
      { ...visit, id: id('m', 3), date: '2026-11-04', not_done: true },
    ];
    data.rows.restaurant_ratings = [
      { restaurant_id: id('p', 1), member_id: ENRICO, stars: 4, from_entry_id: id('m', 1) },
      { restaurant_id: id('p', 2), member_id: NADJA, stars: 5, from_entry_id: id('m', 3) },
    ];
    data.rows.visit_ratings = [
      { entry_id: id('m', 1), member_id: ENRICO, stars: 4 },
      { entry_id: id('m', 2), member_id: ENRICO, stars: 2 },
      // Not among the eaters any more, and "Nicht gemacht": do not count.
      { entry_id: id('m', 2), member_id: NADJA, stars: 5 },
      { entry_id: id('m', 3), member_id: ENRICO, stars: 5 },
    ];
    const result = run('list_restaurants', { fields: ['name', 'rating'] }, data);
    expect(result.json.items).toEqual([
      { name: 'Crackers', rating: 5 },
      { name: 'Katz Orange', rating: 3 },
      { name: 'Pho Ngon', rating: null },
    ]);
  });

  it('filters by price level and cuisine, sorts by last visit', () => {
    const cheap = run(
      'list_restaurants',
      { max_price_level: 1, fields: ['name'] },
      placesHousehold(),
    );
    expect(cheap.json.items).toEqual([{ name: 'Pho Ngon' }]);
    const visited = run(
      'list_restaurants',
      { sort: 'last_visit', descending: true, limit: 1, fields: ['name', 'last_visit'] },
      placesHousehold(),
    );
    expect(visited.json.items).toEqual([{ name: 'Katz Orange', last_visit: '2026-10-03' }]);
  });

  it('remembered activities with their kind', () => {
    const result = run(
      'list_activities',
      { remembered: true, fields: ['name', 'kind', 'remembered'] },
      placesHousehold(),
    );
    expect(result.json.items).toEqual([
      { name: 'Computerspielemuseum', kind: 'Museum', remembered: true },
    ]);
    const sport = run('list_activities', { kind: 'sport', fields: ['name'] }, placesHousehold());
    expect(sport.json.items).toEqual([{ name: 'Eislaufen' }]);
  });

  it('review D (REQ-013): "ohne Foto" is a filter, so one call counts them all', () => {
    const data = placesHousehold();
    data.rows.restaurants = (data.rows.restaurants ?? []).map((row, index) =>
      index === 0 ? { ...row, photo_path: 'h/restaurants/p1.jpg' } : row,
    );
    const without = run('list_restaurants', { has_photo: false, fields: ['name'] }, data);
    expect(without.json.items).toEqual([{ name: 'Crackers' }, { name: 'Pho Ngon' }]);
    expect(without.json.total).toBe(2);
    expect(stepLine(without.step)).toBe('Liest eure Restaurants · ohne Foto · 2 von 3');
    const activities = run('list_activities', { has_photo: true, fields: ['name'] }, data);
    expect(activities.json.items).toEqual([]);
  });
});

describe('review D (REQ-013): recipes without a photo', () => {
  it('has_photo false finds the recipes without one, true the others', () => {
    const data = recipeHousehold();
    const all = run('list_recipes', { fields: ['title', 'has_photo'], limit: 300 }, data);
    const without = run('list_recipes', { has_photo: false, fields: ['title'], limit: 300 }, data);
    const withPhoto = run('list_recipes', { has_photo: true, fields: ['title'], limit: 300 }, data);
    const items = all.json.items as { title: string; has_photo: boolean }[];
    expect((without.json.items as unknown[]).length).toBe(items.filter((i) => !i.has_photo).length);
    expect((withPhoto.json.items as unknown[]).length).toBe(
      items.filter((i) => i.has_photo).length,
    );
    expect(stepLine(without.step)).toContain('ohne Foto');
  });
});

// ---------- Calendar ----------

const SERIES = 'c0000000-0000-4000-8000-000000000001';

function calendarHousehold(): ToolData {
  return base({
    meal_plan_entries: [
      {
        id: id('m', 1),
        date: '2026-11-28',
        slot_id: SLOT_EVENING,
        sort: 0,
        kind: 'recipe',
        recipe_id: id('r', 1),
        eater_ids: [ENRICO, NADJA],
        guests: 2,
        note: null,
        not_done: false,
      },
      {
        id: id('m', 2),
        date: '2026-11-29',
        slot_id: SLOT_NOON,
        sort: 0,
        kind: 'restaurant',
        restaurant_id: id('p', 1),
        starts_at: '12:30',
        eater_ids: [],
        guests: 0,
        not_done: false,
      },
      {
        id: id('m', 3),
        date: '2026-11-29',
        slot_id: SLOT_EVENING,
        sort: 0,
        kind: 'text',
        text: 'Grillabend bei Anna',
        eater_ids: [],
        guests: 0,
        not_done: false,
      },
    ],
    recipes: [{ id: id('r', 1), title: 'Mango-Curry' }],
    restaurants: [{ id: id('p', 1), name: 'Katz Orange' }],
    activities: [{ id: id('q', 1), name: 'Schwimmen' }],
    activity_series: [
      {
        id: SERIES,
        activity_id: id('q', 1),
        rule: { type: 'weekly', every: 1, weekdays: [6] },
        starts_on: '2026-11-01',
        ends_on: null,
        slot_id: SLOT_NOON,
        starts_at: '10:00',
        eater_ids: [ENRICO],
        guests: 0,
        note: null,
      },
    ],
    activity_series_exceptions: [],
    trips: [
      {
        id: id('t', 1),
        from_on: '2026-12-03',
        to_on: '2026-12-07',
        note: 'London',
        draft: false,
        kind: 'trip',
      },
    ],
    trip_members: [{ trip_id: id('t', 1), member_id: NADJA }],
    chores: [
      {
        id: id('h', 1),
        title: 'Bad putzen',
        room: 'Bad',
        recurrence: { type: 'weekly', every: 1, weekdays: [6] },
        assignment: { type: 'fixed', memberId: ENRICO },
        next_due_on: '2026-11-28',
        next_assignee_id: ENRICO,
      },
      {
        id: id('h', 2),
        title: 'Fenster',
        room: null,
        recurrence: { type: 'once', date: '2027-01-10' },
        assignment: { type: 'anyone' },
        next_due_on: '2027-01-10',
        next_assignee_id: null,
      },
    ],
  });
}

describe('calendar', () => {
  it('spec 0079, audit 6: the calendar names only stars that count', () => {
    const stars = (changes: ToolRow, date = '2026-11-20') => {
      const household = calendarHousehold();
      household.rows.meal_plan_entries = (household.rows.meal_plan_entries ?? [])
        .filter((row) => row.id === id('m', 1))
        .map((row) => ({ ...row, ...changes, date }));
      household.rows.activity_series = [];
      household.rows.visit_ratings = [
        { entry_id: id('m', 1), member_id: NADJA, stars: 4.5 },
        { entry_id: id('m', 1), member_id: ENRICO, stars: 3 },
      ];
      const result = run('calendar', { from: date, to: date, fields: ['ratings'] }, household);
      return result.json.items;
    };
    expect(stars({})).toEqual([{ ratings: ['Enrico 3', 'Nadja 4.5'] }]);
    expect(stars({ eater_ids: [] })).toEqual([{ ratings: ['Enrico 3', 'Nadja 4.5'] }]);
    expect(stars({ eater_ids: [NADJA] })).toEqual([{ ratings: ['Nadja 4.5'] }]);
    expect(stars({ not_done: true })).toEqual([{ ratings: [] }]);
    expect(stars({ kind: 'text', text: 'Curry', recipe_id: null })).toEqual([{ ratings: [] }]);
    expect(stars({}, '2026-12-24')).toEqual([{ ratings: [] }]);
  });

  it('spec 0079: the field "ratings" has the stars of each person for that time', () => {
    const household = calendarHousehold();
    household.rows.meal_plan_entries = (household.rows.meal_plan_entries ?? []).map((row) =>
      row.id === id('m', 1) ? { ...row, date: '2026-11-20' } : row,
    );
    household.rows.visit_ratings = [
      { entry_id: id('m', 1), member_id: NADJA, stars: 4.5 },
      { entry_id: id('m', 1), member_id: ENRICO, stars: 3 },
    ];
    const result = run(
      'calendar',
      { from: '2026-11-20', to: '2026-11-20', fields: ['title', 'ratings'] },
      household,
    );
    expect(result.json.items).toContainEqual({
      title: 'Mango-Curry',
      ratings: ['Enrico 3', 'Nadja 4.5'],
    });
  });

  it('spec 0071 REQ-007: a series of a recipe shows its Termine as recipes', () => {
    const household = calendarHousehold();
    const [series] = household.rows.activity_series ?? [];
    if (!series) throw new Error('fixture');
    household.rows.activity_series = [{ ...series, activity_id: null, recipe_id: id('r', 1) }];
    const result = run('calendar', { from: '2026-11-28', to: '2026-11-28' }, household);
    expect(result.json.items).toContainEqual(
      expect.objectContaining({ kind: 'Rezept', title: 'Mango-Curry', series: true }),
    );
  });

  it('spec 0074 REQ-001: a series „am ersten Freitag“ has its Termin on the first Friday', () => {
    const household = calendarHousehold();
    const [series] = household.rows.activity_series ?? [];
    if (!series) throw new Error('fixture');
    household.rows.activity_series = [
      { ...series, rule: { type: 'monthlyWeekday', ordinal: 1, weekday: 5 } },
    ];
    const result = run('calendar', { from: '2026-12-01', to: '2026-12-31' }, household);
    const dates = (result.json.items as { date: string; series?: boolean }[])
      .filter((item) => item.series)
      .map((item) => item.date);
    expect(dates).toEqual(['2026-12-04']);
  });

  it('spec 0193, AC-008: an entry comes with its portions without asking for the field', () => {
    const household = calendarHousehold();
    household.rows.meal_plan_entries![0]!.portions = 2;
    const result = run('calendar', { from: '2026-11-28', to: '2026-11-28' }, household);
    expect(result.json.items).toContainEqual(
      expect.objectContaining({ title: 'Mango-Curry', portions: 2 }),
    );
  });

  it('the weekend: plan entries with slot, people, series Termine, chores due and trips', () => {
    const result = run('calendar', { from: '2026-11-28', to: '2026-11-29' }, calendarHousehold());
    expect(result.json.total).toBe(4);
    expect(result.json.items).toEqual([
      expect.objectContaining({
        date: '2026-11-28',
        weekday: 'Samstag',
        slot: 'Mittag',
        kind: 'Aktivität',
        title: 'Schwimmen',
        starts_at: '10:00',
        series: true,
        people: ['Enrico'],
      }),
      expect.objectContaining({
        date: '2026-11-28',
        slot: 'Abend',
        kind: 'Rezept',
        title: 'Mango-Curry',
        people: ['Enrico', 'Nadja'],
        guests: 2,
      }),
      expect.objectContaining({
        date: '2026-11-29',
        slot: 'Mittag',
        kind: 'Restaurant',
        title: 'Katz Orange',
        starts_at: '12:30',
      }),
      expect.objectContaining({
        date: '2026-11-29',
        slot: 'Abend',
        kind: 'Freitext',
        title: 'Grillabend bei Anna',
      }),
    ]);
    // Spec 0214: the household row of the calendar (core householdRow), not only the next day.
    expect(result.json.chores).toEqual([
      {
        date: '2026-11-28',
        weekday: 'Samstag',
        title: 'Bad putzen',
        people: ['Enrico'],
        status: 'geplant',
        approximate: false,
        reasons: [],
      },
    ]);
    expect(result.json.trips).toEqual([]);
    expect(stepLine(result.step)).toBe('Schaut in den Kalender · 28.–29. Nov. · 4 Einträge');
  });

  it('the series Termine are those of the app (core seriesOccurrences)', () => {
    const data = calendarHousehold();
    const exceptions: ToolRow[] = [
      {
        series_id: SERIES,
        on_date: '2026-12-05',
        moved_to: '2026-12-06',
        slot_id: null,
        starts_at: null,
      },
      { series_id: SERIES, on_date: '2026-12-12', moved_to: null, slot_id: null, starts_at: null },
    ];
    data.rows.activity_series_exceptions = exceptions;
    const series: ActivitySeries = {
      id: SERIES,
      activityId: id('q', 1),
      rule: { type: 'weekly', every: 1, weekdays: [6] },
      startsOn: '2026-11-01',
      slotId: SLOT_NOON,
      startsAt: '10:00',
      eaterIds: [ENRICO],
      guests: 0,
    } as ActivitySeries;
    const domain: ActivitySeriesException[] = [
      { id: 'x1', seriesId: SERIES, on: '2026-12-05', movedTo: '2026-12-06' },
      { id: 'x2', seriesId: SERIES, on: '2026-12-12' },
    ] as ActivitySeriesException[];
    const expected = seriesOccurrences(series, domain, '2026-11-30', '2026-12-20').map(
      (o) => o.date,
    );
    const result = run(
      'calendar',
      { from: '2026-11-30', to: '2026-12-20', kinds: ['activity'] },
      data,
    );
    const dates = (result.json.items as { date: string; series?: boolean }[])
      .filter((item) => item.series)
      .map((item) => item.date);
    expect(dates).toEqual(expected);
    expect(result.json.trips).toEqual([
      {
        id: 't0000001-0000-4000-8000-000000000000',
        from_on: '2026-12-03',
        to_on: '2026-12-07',
        note: 'London',
        people: ['Nadja'],
        draft: false,
        kind: 'Reise',
      },
    ]);
  });

  it('spec 0210, AC-001 (K13-01): filtered by kinds, the other entries of the range come along', () => {
    const result = run(
      'calendar',
      { from: '2026-11-28', to: '2026-11-29', kinds: ['recipe', 'text', 'leftovers'] },
      calendarHousehold(),
    );
    expect((result.json.items as { title: string }[]).map((item) => item.title)).toEqual([
      'Mango-Curry',
      'Grillabend bei Anna',
    ]);
    expect(result.json.other_kinds).toEqual([
      {
        date: '2026-11-28',
        weekday: 'Samstag',
        slot: 'Mittag',
        kind: 'Aktivität',
        title: 'Schwimmen',
      },
      {
        date: '2026-11-29',
        weekday: 'Sonntag',
        slot: 'Mittag',
        kind: 'Restaurant',
        title: 'Katz Orange',
      },
    ]);
    expect(String(result.json.other_kinds_note)).toMatch(
      /Frei ist eine Tageszeit nur ganz ohne Eintrag/,
    );
    // Without kinds nothing is left out, so nothing comes along.
    const all = run('calendar', { from: '2026-11-28', to: '2026-11-29' }, calendarHousehold());
    expect(all.json.other_kinds).toBeUndefined();
  });

  it('a range over 62 days, the wrong way round or a broken date is refused', () => {
    for (const args of [
      { from: '2026-01-01', to: '2026-06-01' },
      { from: '2026-11-29', to: '2026-11-28' },
      { from: '2026-11-28; drop table x', to: '2026-11-29' },
      { from: '2026-02-30', to: '2026-03-01' },
    ]) {
      expect(run('calendar', args, calendarHousehold()).json.error).toBe('invalid_arguments');
    }
  });

  it('reads plan entries only for the asked range', () => {
    const reads = toolReads(
      parseToolCall('calendar', '{"from":"2026-11-28","to":"2026-11-29"}'),
      TODAY,
    );
    const entries = reads.find((read) => read.table === 'meal_plan_entries');
    expect(entries?.filters).toEqual([
      { op: 'gte', column: 'date', value: '2026-11-28' },
      { op: 'lte', column: 'date', value: '2026-11-29' },
    ]);
  });
});

// ---------- List, Dauerposten, chores, trips, articles, overview ----------

function shoppingHousehold(): ToolData {
  return base({
    shopping_items: [
      { id: id('s', 1), article_id: id('a', 1), checked: false, not_available: false },
      { id: id('s', 2), article_id: id('a', 2), checked: true, not_available: false },
      { id: id('s', 3), article_id: id('a', 3), checked: false, not_available: true },
    ],
    shopping_contributions: [
      { item_id: id('s', 1), count: 2, qty: null, unit: null, note: null },
      { item_id: id('s', 1), count: null, qty: 500, unit: 'g', note: 'bio' },
      { item_id: id('s', 3), count: null, qty: null, unit: null, note: null },
    ],
    articles: [
      {
        id: id('a', 1),
        name: 'Milch',
        area_id: id('b', 2),
        diet: 'vegetarian',
        synonyms: [],
        is_pantry: false,
        needs_review: false,
      },
      {
        id: id('a', 2),
        name: 'Eier',
        area_id: id('b', 2),
        diet: 'vegetarian',
        synonyms: [],
        is_pantry: false,
        needs_review: false,
      },
      {
        id: id('a', 3),
        name: 'Zimt',
        area_id: id('b', 1),
        diet: 'vegan',
        synonyms: ['Ceylon-Zimt'],
        is_pantry: true,
        needs_review: false,
      },
    ],
    areas: [
      { id: id('b', 1), name: 'Gewürze', sort: 1 },
      { id: id('b', 2), name: 'Kühlregal', sort: 2 },
    ],
    recurring_items: [
      {
        id: id('d', 1),
        article_id: id('a', 1),
        count: 1,
        qty: null,
        unit: null,
        note: null,
        paused: false,
        rule: { type: 'weekly', every: 1, weekdays: [1] },
        starts_on: '2026-11-02',
        last_added_on: '2026-11-23',
      },
    ],
    chores: [
      {
        id: id('h', 1),
        title: 'Bad putzen',
        room: 'Bad',
        next_due_on: '2026-11-20',
        next_assignee_id: ENRICO,
        last_done_on: '2026-11-06',
        recurrence: { type: 'weekly', every: 2, weekdays: [5] },
        effort: 2,
        due_time: null,
      },
      {
        id: id('h', 2),
        title: 'Müll',
        room: 'Küche',
        next_due_on: '2026-11-30',
        next_assignee_id: NADJA,
        last_done_on: null,
        recurrence: { type: 'weekly', every: 1, weekdays: [1] },
        effort: 1,
        due_time: '19:00',
      },
    ],
    trips: [
      {
        id: id('t', 1),
        from_on: '2026-12-03',
        to_on: '2026-12-07',
        note: 'London',
        draft: false,
        kind: 'trip',
      },
      {
        id: id('t', 2),
        from_on: '2026-07-01',
        to_on: '2026-07-10',
        note: 'Renovieren',
        draft: false,
        kind: 'holiday',
      },
    ],
    trip_members: [{ trip_id: id('t', 1), member_id: NADJA }],
  });
}

describe('Termine of series count as done (spec 0237, REQ-004)', () => {
  // Saturdays from 1 November 2026, the last one up to TODAY as in the calendar.
  const withSeries = (target: Record<string, unknown>): ToolData => {
    const household = calendarHousehold();
    const [series] = household.rows.activity_series ?? [];
    if (!series) throw new Error('fixture');
    household.rows.activity_series = [{ ...series, activity_id: null, ...target }];
    household.rows.meal_plan_entries = [];
    return household;
  };
  const saturdays = ['2026-11-07', '2026-11-14', '2026-11-21', '2026-11-28'].filter(
    (date) => date <= TODAY,
  );

  it('AC-015: "zuletzt gekocht" and the count of a recipe', () => {
    const result = run(
      'list_recipes',
      { fields: ['title', 'last_cooked_on', 'cooked_count'] },
      withSeries({ recipe_id: id('r', 1) }),
    );
    expect(result.json.items).toContainEqual(
      expect.objectContaining({
        last_cooked_on: saturdays.at(-1),
        cooked_count: saturdays.length,
      }),
    );
  });

  it('AC-014: a first Termin moved to before the start of its series counts', () => {
    const household = withSeries({ recipe_id: id('r', 1), starts_on: saturdays[0] });
    household.rows.activity_series_exceptions = [
      { id: id('x', 1), series_id: SERIES, on_date: saturdays[0], moved_to: '2026-11-06' },
    ];
    const result = run('list_recipes', { fields: ['title', 'cooked_count'] }, household);
    expect(result.json.items).toContainEqual(
      expect.objectContaining({ cooked_count: saturdays.length }),
    );
  });

  it('AC-014, AC-015: visits of an activity, without the cancelled Termin', () => {
    const household = withSeries({ activity_id: id('q', 1) });
    household.rows.activity_series_exceptions = [
      { id: id('x', 1), series_id: SERIES, on_date: saturdays.at(-1), moved_to: null },
    ];
    const result = run('list_activities', {}, household);
    expect(JSON.stringify(result.json.items)).toContain(saturdays.at(-2));
    expect(JSON.stringify(result.json.items)).not.toContain(saturdays.at(-1));
  });
});

describe('shopping_list, Dauerposten, chores, trips, articles', () => {
  it('open items of the list in store order with their amounts', () => {
    const result = run('shopping_list', {}, shoppingHousehold());
    expect(result.json.items).toEqual([
      { article: 'Zimt', area: 'Gewürze', amount: null, not_available: true },
      { article: 'Milch', area: 'Kühlregal', amount: '2× · 500 g (bio)', not_available: false },
    ]);
    expect(stepLine(result.step)).toBe('Liest die Einkaufsliste · offen · 2 von 3');
  });

  it('spec 0193, AC-006, AC-007: the amounts are summed as the list shows them', () => {
    const data = shoppingHousehold();
    data.rows.shopping_contributions = [
      { item_id: id('s', 1), count: 1, qty: null, unit: null, note: null },
      { item_id: id('s', 1), count: 1, qty: null, unit: null, note: null },
      { item_id: id('s', 3), count: 1, qty: null, unit: null, note: null },
      { item_id: id('s', 3), count: null, qty: 500, unit: 'g', note: null },
      { item_id: id('s', 2), count: null, qty: 1, unit: 'kg', note: null },
      { item_id: id('s', 2), count: null, qty: 500, unit: 'g', note: null },
    ];
    const result = run('shopping_list', { include_checked: true }, data);
    expect(
      (result.json.items as { article: string; amount: string }[]).map((item) => [
        item.article,
        item.amount,
      ]),
    ).toEqual([
      ['Zimt', '1× · 500 g'],
      ['Eier', '1,5 kg'],
      ['Milch', '2×'],
    ]);
  });

  it('Dauerposten with their rhythm', () => {
    const result = run(
      'list_recurring_items',
      { fields: ['article', 'amount', 'rule', 'last_added_on'] },
      shoppingHousehold(),
    );
    expect(result.json.items).toEqual([
      {
        article: 'Milch',
        // Spec 0193, REQ-003: as the app shows it.
        amount: '1×',
        rule: 'wöchentlich Mo',
        last_added_on: '2026-11-23',
      },
    ]);
  });

  it('chores: overdue ones and whose turn it is', () => {
    const overdue = run(
      'list_chores',
      { overdue: true, fields: ['title', 'assignee', 'next_due_on'] },
      shoppingHousehold(),
    );
    expect(overdue.json.items).toEqual([
      { title: 'Bad putzen', assignee: 'Enrico', next_due_on: '2026-11-20' },
    ]);
    const nadja = run('list_chores', { assignee: 'nadja', fields: ['title'] }, shoppingHousehold());
    expect(nadja.json.items).toEqual([{ title: 'Müll' }]);
  });

  it('upcoming trips with their people', () => {
    const result = run('list_trips', { upcoming: true }, shoppingHousehold());
    expect(result.json.items).toEqual([
      {
        id: 't0000001-0000-4000-8000-000000000000',
        from_on: '2026-12-03',
        to_on: '2026-12-07',
        note: 'London',
        people: ['Nadja'],
        draft: false,
        kind: 'Reise',
      },
    ]);
  });

  it('REQ-001 (0080): a holiday at home is told apart from a trip', () => {
    const result = run(
      'list_trips',
      { upcoming: false, fields: ['note', 'kind'] },
      shoppingHousehold(),
    );
    expect(result.json.items).toEqual([{ note: 'Renovieren', kind: 'Urlaub' }]);
  });

  it('articles by area and diet, synonyms found by the search', () => {
    const result = run(
      'list_articles',
      { query: 'ceylon', fields: ['name', 'area', 'is_pantry'] },
      shoppingHousehold(),
    );
    expect(result.json.items).toEqual([{ name: 'Zimt', area: 'Gewürze', is_pantry: true }]);
  });

  it('household_values gives every value of one column, without pages', () => {
    const names = run('household_values', { column: 'article_names' }, shoppingHousehold());
    expect(names.json).toEqual({
      column: 'article_names',
      total: 3,
      values: ['Eier', 'Milch', 'Zimt'],
    });
    expect(stepLine(names.step)).toBe('Liest alle Artikelnamen · 3');
    const tags = run('household_values', { column: 'recipe_tags' }, recipeHousehold());
    expect(tags.json.values).toEqual(['schnell']);
    const cuisines = run('household_values', { column: 'recipe_cuisines' }, recipeHousehold());
    expect(cuisines.json.values).toEqual(['Indisch', 'Italienisch']);
    expect(
      run('household_values', { column: 'profiles.email' }, shoppingHousehold()).json.error,
    ).toBe('invalid_arguments');
  });

  it('a very large page ends at the output limit and says where to go on', () => {
    const data = recipeHousehold();
    data.rows.recipes = (data.rows.recipes ?? []).map((row) => ({
      ...row,
      description: 'x'.repeat(2000),
    }));
    const result = run('list_recipes', { limit: 300, fields: ['title', 'description'] }, data);
    expect(result.output.length).toBeLessThanOrEqual(AGENT_TOOL_LIMITS.outputChars);
    expect(result.json.hint).toContain('weiter mit offset');
    expect(result.json.next_offset).toBe((result.json.items as unknown[]).length);
  });
});

describe('steps of a stored chat', () => {
  it('a chat from "Verlauf" shows its tool steps from the call and its output', () => {
    const live = run('list_recipes', { diet: ['vegan', 'vegetarian'] }, recipeHousehold());
    const stored = storedToolStep(
      'list_recipes',
      JSON.stringify({ diet: ['vegan', 'vegetarian'] }),
      live.output,
      't1',
    );
    expect(stepLine(stored)).toBe('Liest eure Rezepte · vegan oder vegetarisch · 12 Treffer');
    expect(stored.details).toEqual(live.step.details);
    const broken = storedToolStep(
      'list_recipes',
      '{"fields":["email"]}',
      '{"error":"invalid_arguments"}',
      't2',
    );
    expect(stepLine(broken)).toBe('Liest eure Rezepte · Anfrage ungültig');
    expect(toolLabel('calendar')).toBe('Schaut in den Kalender');
    expect(toolLabel('rm_rf')).toBe('Unbekanntes Werkzeug');
  });
});

describe('the same call twice in one answer (preview 28.11.)', () => {
  it('equal tool and arguments give the same key, whatever the order or the nulls', () => {
    expect(agentCallKey('list_recipes', '{"kind":"collection","query":null,"limit":10}')).toBe(
      agentCallKey('list_recipes', '{"limit":10,"kind":"collection"}'),
    );
  });
  it('another tool, other arguments or broken JSON give another key or none', () => {
    const key = agentCallKey('list_recipes', '{"kind":"collection"}');
    expect(agentCallKey('list_recipes', '{"kind":"recipe"}')).not.toBe(key);
    expect(agentCallKey('list_activities', '{"kind":"collection"}')).not.toBe(key);
    expect(agentCallKey('list_recipes', '{nope')).toBeUndefined();
  });
});

// ---------- Spec 0069, REQ-021 and REQ-008: complete data, whole lists ----------

const SPINACH = 'a0000000-0000-4000-8000-000000000009';
const BABY = 'a0000000-0000-4000-8000-000000000010';

/** 60 recipes with Spinat (20 in g, 20 a pack, 20 without amount), one only named so. */
function spinachHousehold(): ToolData {
  const amounts = [
    { text: '200 g', qty: 200, unit: 'g' },
    { text: '1 Packung', qty: 1, unit: 'Packung' },
    undefined,
  ];
  const recipes: ToolRow[] = Array.from({ length: 60 }, (_, n) => ({
    id: id('r', n + 1),
    kind: 'recipe',
    title: `Gericht ${String(n + 1).padStart(2, '0')}`,
    tags: [],
    ingredients: [
      {
        id: `i${n}`,
        articleId: SPINACH,
        amount: amounts[n % 3],
        prepNote: 'gehackt',
        group: 'Soße',
      },
      { id: `j${n}`, articleId: RICE, amount: { text: '1 Tasse', qty: 1, unit: 'Tasse' } },
    ],
    variants: [],
    steps: [{ id: `s${n}`, text: 'Kochen', timerMinutes: 5 }],
    created_at: '2026-01-01T10:00:00Z',
  }));
  recipes.push({
    ...recipes[0]!,
    id: id('r', 99),
    title: 'Falscher Spinat (Mangold)',
    ingredients: [{ id: 'x', articleId: RICE }],
  });
  return base({
    recipes,
    articles: [
      { id: SPINACH, name: 'Spinat', synonyms: ['Blattspinat'], diet: 'vegan' },
      { id: BABY, name: 'Babyspinat', synonyms: [], diet: 'vegan' },
      { id: RICE, name: 'Reis', synonyms: [], diet: 'vegan' },
    ],
  });
}

function lentilHousehold(): ToolData {
  const recipe = (n: number, title: string, articleId: string): ToolRow => ({
    id: id('r', n),
    kind: 'recipe',
    title,
    tags: [],
    ingredients: [{ id: `i${n}`, articleId, amount: { text: '250 g', qty: 250, unit: 'g' } }],
    variants: [],
    steps: [],
    created_at: '2026-01-01T10:00:00Z',
  });
  return base({
    recipes: [
      recipe(1, 'Linsen-Dal', id('a', 2)),
      recipe(2, 'Lasagne', id('a', 2)),
      recipe(3, 'Reispfanne', RICE),
    ],
    articles: [
      { id: id('a', 1), name: 'Linsen', synonyms: ['Tellerlinsen'], diet: 'vegan' },
      { id: id('a', 2), name: 'Rote Linsen', synonyms: [], diet: 'vegan' },
      { id: id('a', 3), name: 'Belugalinsen', synonyms: [], diet: 'vegan' },
      { id: RICE, name: 'Reis', synonyms: [], diet: 'vegan' },
    ],
  });
}

describe('spec 0069 REQ-021: the tools give everything, in pages', () => {
  it('AC-028: the recipes of one article, by the article itself and not by the text', () => {
    const all = run('list_recipes', { article: 'spinat', limit: 100 }, spinachHousehold());
    expect(all.json).toMatchObject({ total: 60, article: 'Spinat', next_offset: null });
    expect(JSON.stringify(all.json.items)).not.toContain('Mangold');
    expect((all.json.items as ToolRow[])[0]).toMatchObject({
      article_lines: ['200 g Spinat (gehackt) · Gruppe Soße'],
    });
    // Its synonym names the same article.
    expect(run('list_recipes', { article: 'Blattspinat' }, spinachHousehold()).json.total).toBe(60);
  });

  it('AC-016, AC-028: only those whose amount is not in this unit', () => {
    const open = run(
      'list_recipes',
      { article: 'Spinat', amount_not_in: 'g', limit: 100 },
      spinachHousehold(),
    );
    expect(open.json).toMatchObject({ total: 40, recipes_with_article: 60 });
    expect(open.output).not.toContain('200 g');
    expect(open.step.detail).toContain('Zutat „Spinat“ · Menge nicht in g');
  });

  it('spec 0193, AC-003: „Linsen“ names the other lentils with their recipes', () => {
    const result = run('list_recipes', { article: 'Linsen' }, lentilHousehold());
    expect(result.json).toMatchObject({ total: 0, article: 'Linsen', recipes_with_article: 0 });
    expect(result.json.related_articles).toEqual([
      {
        article: 'Rote Linsen',
        recipes: [
          { id: id('r', 2), title: 'Lasagne' },
          { id: id('r', 1), title: 'Linsen-Dal' },
        ],
      },
    ]);
  });

  it('spec 0193, AC-004: an article nobody has names the related ones with their recipes', () => {
    const result = run('list_recipes', { article: 'Linse' }, lentilHousehold());
    expect(result.json).toMatchObject({ total: 0, article: null });
    expect(result.json.related_articles).toEqual([
      expect.objectContaining({ article: 'Rote Linsen' }),
    ]);
    // Only articles in a recipe: Linsen and Belugalinsen are in none.
    expect(JSON.stringify(result.json.related_articles)).not.toContain('Beluga');
  });

  it('an unknown article finds nothing and names similar ones', () => {
    const none = run('list_recipes', { article: 'Spinatt' }, spinachHousehold());
    expect(none.json).toMatchObject({ total: 0, article: null });
    const near = run('list_recipes', { article: 'spin' }, spinachHousehold());
    expect(near.json).toMatchObject({ total: 0, similar_articles: ['Babyspinat', 'Spinat'] });
  });

  it('a recipe comes with all it has: lines, steps, variants, notes, links', () => {
    const data = spinachHousehold();
    Object.assign(data.rows.recipes![0]!, {
      variants: [{ id: 'v1', name: 'Vegan', isDefault: true }],
      notes: 'Hält 3 Tage',
      lead_time: { text: 'Einweichen', hoursBefore: 8 },
      links: [{ url: 'https://example.com/a' }],
    });
    const fields = [
      'title',
      'ingredient_lines',
      'steps',
      'variants',
      'notes',
      'lead_time',
      'links',
    ];
    const first = (run('list_recipes', { fields, limit: 1 }, data).json.items as ToolRow[])[0];
    expect(first).toEqual({
      title: 'Falscher Spinat (Mangold)',
      ingredient_lines: ['Reis'],
      steps: ['Kochen (5 Min.)'],
      variants: [],
      notes: null,
      lead_time: null,
      links: [],
    });
    const second = (
      run('list_recipes', { fields, limit: 1, offset: 1 }, data).json.items as ToolRow[]
    )[0];
    expect(second).toMatchObject({
      variants: ['Vegan'],
      notes: 'Hält 3 Tage',
      lead_time: '8 Std. vorher: Einweichen',
      links: ['https://example.com/a'],
    });
  });

  it('a page too large for one answer goes on at next_offset, nothing is lost', () => {
    const data = spinachHousehold();
    for (const row of data.rows.recipes!) row.description = 'x'.repeat(1900);
    const titles: string[] = [];
    let offset: number | null = 0;
    for (let page = 0; offset !== null && page < 20; page += 1) {
      const part = run(
        'list_recipes',
        { fields: ['title', 'description'], limit: 300, offset },
        data,
      );
      expect(part.output.length).toBeLessThanOrEqual(AGENT_TOOL_LIMITS.outputChars);
      titles.push(...(part.json.items as { title: string }[]).map((item) => item.title));
      offset = part.json.next_offset as number | null;
    }
    expect(titles).toHaveLength(61);
    expect(new Set(titles).size).toBe(61);
  });

  it('one entry larger than an answer is shortened, not skipped or repeated for ever', () => {
    const data = spinachHousehold();
    data.rows.recipes![0]!.description = 'y'.repeat(90_000);
    const part = run(
      'list_recipes',
      { query: 'Gericht 01', fields: ['id', 'title', 'description'] },
      data,
    );
    expect(part.output.length).toBeLessThanOrEqual(AGENT_TOOL_LIMITS.outputChars);
    expect(part.json.next_offset).toBeNull();
    expect((part.json.items as ToolRow[])[0]).toMatchObject({
      title: 'Gericht 01',
      shortened: true,
    });
  });

  it('AC-012: "missing" finds the entries without a value in one call', () => {
    const kind = 'k0000000-0000-4000-8000-000000000001';
    const activities: ToolRow[] = Array.from({ length: 20 }, (_, n) => ({
      id: id('b', n + 1),
      name: `Aktivität ${n + 1}`,
      kind_id: n < 3 ? kind : null,
      remembered: true,
    }));
    const data = base({ activities, activity_kinds: [{ id: kind, name: 'Museum' }] });
    const result = run('list_activities', { missing: ['kind'] }, data);
    expect(result.json.total).toBe(17);
    expect(result.step.detail).toBe('ohne Art');
    // All of them for show_entities, not only the page.
    expect(result.matches).toHaveLength(17);
    expect(result.matches?.[0]).toEqual({ kind: 'activity', id: id('b', 10) });
  });

  it('every entry that can be changed has its id', () => {
    for (const name of AGENT_TOOL_NAMES.filter((tool) => tool !== 'household_values')) {
      const properties = agentToolParameters(name).properties as Record<
        string,
        { items?: { enum?: string[] } }
      >;
      expect(properties.fields?.items?.enum, name).toContain('id');
    }
  });

  it('the rhythm of a Dauerposten and a chore in words', () => {
    const data = base({
      recurring_items: [
        { id: 'x', article_id: RICE, rule: { type: 'weekly', every: 2, weekdays: [6] } },
      ],
      articles: [{ id: RICE, name: 'Reis' }],
      chores: [
        {
          id: 'c',
          title: 'Bad',
          recurrence: { type: 'flexible', everyDays: 7 },
          assignment: { type: 'rotating', memberIds: [ENRICO, NADJA] },
        },
      ],
    });
    expect(run('list_recurring_items', {}, data).output).toContain('alle 2 Wochen Sa');
    const chore = run('list_chores', { fields: ['recurrence', 'assignment'] }, data);
    expect(chore.json.items).toEqual([
      { recurrence: 'alle 7 Tage', assignment: 'abwechselnd Enrico, Nadja' },
    ]);
  });

  it('REQ-008: several known entries in one call, with the id the calendar names', () => {
    const data = recipeHousehold();
    const calendar = run(
      'calendar',
      { from: '2026-11-20', to: '2026-12-02', fields: ['title', 'item_id'] },
      data,
    );
    const ids = (calendar.json.items as { item_id: string }[]).map((item) => item.item_id);
    expect(ids).toEqual([id('r', 1), id('r', 4)]);
    const both = run('list_recipes', { ids, fields: ['title'] }, data);
    expect(both.json.items).toEqual([{ title: 'Gemüse 1' }, { title: 'Gemüse 4' }]);
    expect(run('list_recipes', { ids: ["x' or 1=1"] }, data).json.total).toBe(0);
  });

  it('AC-012: defaults spelt out are the same call; a further page is the same step', () => {
    const plain = agentCallKey('list_recipes', '{"query":"Linsen"}');
    expect(
      agentCallKey(
        'list_recipes',
        '{"query":"linsen ","offset":0,"descending":false,"sort":"title","limit":10}',
      ),
    ).toBe(plain);
    expect(agentCallKey('list_recipes', '{"query":"Linsen","offset":10}')).not.toBe(plain);
    expect(agentStepKey('list_recipes', '{"query":"Linsen","offset":10,"limit":50}')).toBe(
      agentStepKey('list_recipes', '{"query":"Linsen"}'),
    );
    expect(agentStepKey('list_recipes', '{"query":"Reis"}')).not.toBe(
      agentStepKey('list_recipes', '{"query":"Linsen"}'),
    );
  });
});

describe('spec 0069 REQ-021: several words in a search', () => {
  it('nothing for a word is not "nothing at all": the list points to the search by meaning', () => {
    const data = base({ restaurants: [{ id: 'x', name: 'Saigon', cuisine: 'Vietnamesisch' }] });
    const hint = (args: object) => run('list_restaurants', args, data).json.hint;
    expect(hint({ cuisine: 'Asiatisch' })).toContain('search_household');
    expect(hint({ query: 'asiatisch' })).toContain('search_household');
    expect(hint({ favorite: true })).toBeUndefined();
    expect(hint({ cuisine: 'Vietnam' })).toBeUndefined();
  });

  it('"… und …" or a comma means either, words side by side mean all when one has all', () => {
    const data = base({
      areas: [],
      articles: [
        { id: 'a', name: 'Zahnpasta' },
        { id: 'b', name: 'Duschgel mild' },
      ],
    });
    const total = (query: string) => run('list_articles', { query }, data).json.total;
    expect(total('Zahnpasta und Duschgel')).toBe(2);
    expect(total('Zahnpasta, Milch')).toBe(1);
    expect(total('mild Duschgel')).toBe(1);
    // Spec 0204, AC-002: no article has both words, so either counts.
    expect(total('Zahnpasta Duschgel')).toBe(2);
  });
});

describe('spec 0069 REQ-021: what the model sends for "does not matter"', () => {
  it('list_trips with a range ignores "upcoming", so December is found (catalogue C4)', () => {
    const data = base({ trips: [{ id: id('t', 9), from_on: '2026-12-15', to_on: '2026-12-21' }] });
    const range = { from: '2026-12-01', to: '2026-12-31', upcoming: false };
    expect(run('list_trips', range, data).json.total).toBe(1);
    expect(run('list_trips', { upcoming: false }, data).json.total).toBe(0);
    expect(run('list_trips', { upcoming: true }, data).json.total).toBe(1);
  });
});

// ---------- Spec 0204: review 12 (K12-01, K12-02, A12-07) ----------

const CHICKEN = 'a0000000-0000-4000-8000-000000000011';
const TOFU_V = 'v0000000-0000-4000-8000-000000000001';
const CHICKEN_V = 'v0000000-0000-4000-8000-000000000002';

function curryHousehold(): ToolData {
  return base({
    recipes: [
      {
        id: id('r', 1),
        kind: 'recipe',
        title: 'Mango-Curry',
        tags: ['schnell'],
        total_minutes: 25,
        ingredients: [
          { id: 'i1', articleId: RICE },
          { id: 'i2', articleId: TOFU, variantId: TOFU_V },
          { id: 'i3', articleId: CHICKEN, variantId: CHICKEN_V },
        ],
        variants: [
          { id: TOFU_V, name: 'mit Tofu', isDefault: true },
          { id: CHICKEN_V, name: 'mit Hähnchen', isDefault: false },
        ],
        steps: [],
        created_at: '2026-01-01T10:00:00Z',
      },
      {
        id: id('r', 2),
        kind: 'recipe',
        title: 'Reispfanne',
        tags: [],
        total_minutes: 20,
        ingredients: [{ id: 'i4', articleId: RICE }],
        variants: [],
        steps: [],
        created_at: '2026-01-01T10:00:00Z',
      },
    ],
    meal_plan_entries: [],
    collection_recipes: [],
    articles: [
      { id: TOFU, name: 'Tofu', diet: 'vegan' },
      { id: RICE, name: 'Reis', diet: 'vegan' },
      { id: CHICKEN, name: 'Hähnchenbrust', diet: 'meat' },
    ],
  });
}

describe('spec 0204: review 12', () => {
  it('AC-001: a recipe fits a diet when one of its variants does, and names its variants', () => {
    const meat = run('list_recipes', { diet: ['meat'], max_minutes: 30 }, curryHousehold());
    expect(meat.json.total).toBe(1);
    expect((meat.json.items as ToolRow[])[0]).toMatchObject({
      title: 'Mango-Curry',
      diet: 'vegan',
      variant_diets: ['mit Tofu: vegan', 'mit Hähnchen: mit Fleisch'],
    });
    const vegan = run('list_recipes', { diet: ['vegan'] }, curryHousehold());
    expect(vegan.json.total).toBe(2);
    // Without variants there is nothing to name.
    expect(
      (vegan.json.items as ToolRow[]).find((item) => item.title === 'Reispfanne'),
    ).not.toHaveProperty('variant_diets');
    expect(run('list_recipes', { diet: ['fish'] }, curryHousehold()).json.total).toBe(0);
  });

  it('AC-002: „Milch Eier“ on the list finds both when no item has both words', () => {
    const data = shoppingHousehold();
    const found = run('shopping_list', { query: 'Milch Eier', include_checked: true }, data);
    expect((found.json.items as ToolRow[]).map((item) => item.article).sort()).toEqual([
      'Eier',
      'Milch',
    ]);
    expect(found.json.any_word).toBe(true);
    // Words of one name still all have to fit when an item has them all.
    const names = base({
      areas: [],
      articles: [
        { id: 'a', name: 'Rote Linsen' },
        { id: 'b', name: 'Rote Bete' },
      ],
    });
    const lentils = run('list_articles', { query: 'Rote Linsen' }, names);
    expect(lentils.json.total).toBe(1);
    expect(lentils.json.any_word).toBeUndefined();
  });

  it('AC-003: a day in the step reads as a German date', () => {
    const result = run('list_chores', { due_before: '2026-12-22' }, shoppingHousehold());
    expect(stepLine(result.step)).toContain('fällig bis 22. Dez.');
    expect(stepLine(result.step)).not.toContain('2026-12-22');
  });
});

// Spec 0216 (D15-01): a chat in which the agent read chores did not open again – the step's
// „Felder: …“ line was longer than AgentStepSchema allows. The call and its output as the local
// Foundry stored them on 23.12. (household-agent-local v61), the output shortened to one entry.
const STORED_CHORE_CALL = JSON.stringify({
  query: 'Bad putzen',
  sort: 'next_due',
  descending: false,
  limit: 10,
  offset: 0,
  fields: [
    'id',
    'title',
    'next_due_on',
    'assignee',
    'recurrence',
    'assignment',
    'overdue',
    'status',
    'turn',
    'upcoming',
  ],
  room: null,
  assignee: null,
  due_before: null,
  overdue: null,
});
const STORED_CHORE_OUTPUT = JSON.stringify({
  total: 1,
  offset: 0,
  limit: 10,
  next_offset: null,
  items: [
    {
      id: '75da8c66-f05b-501d-9521-ef7d3039f680',
      title: 'Bad putzen',
      next_due_on: '2026-12-29',
      assignee: 'Enrico (Test)',
      recurrence: 'wöchentlich Di',
      assignment: 'Enrico (Test)',
      overdue: false,
      status: 'Nächstes Mal Di 29.12. · nach der Reise',
      turn: null,
      upcoming: [
        {
          date: '2026-12-29',
          people: ['Enrico (Test)'],
          approximate: false,
          reasons: ['Verschoben von Di 22.12.: Enrico (Test) war auf Reise bis Di 22.12.'],
          weekday: 'Dienstag',
        },
      ],
    },
  ],
});
const STORED_CHORE_ITEMS = [
  {
    type: 'message',
    role: 'user',
    content: [
      { type: 'input_text', text: '[KONTEXT]\nOrt: keiner mitgeschickt\n[/KONTEXT]' },
      { type: 'input_text', text: 'Wer ist bei Bad putzen die nächsten drei Male dran?' },
    ],
    status: 'completed',
  },
  { type: 'reasoning', summary: [], content: [] },
  {
    type: 'function_call',
    call_id: 'call_chores',
    name: 'list_chores',
    arguments: STORED_CHORE_CALL,
    status: 'completed',
  },
  { type: 'function_call_output', call_id: 'call_chores', output: STORED_CHORE_OUTPUT },
  {
    type: 'message',
    role: 'assistant',
    content: [
      {
        type: 'output_text',
        text: 'Bei **Bad putzen** bist du die nächsten drei Male dran: Di 29.12., Di 12.01., Di 19.01.',
        annotations: [],
      },
    ],
    status: 'completed',
  },
];

describe('spec 0216: steps fit the schema (D15-01)', () => {
  it('AC-001: a stored chat with list_chores and status, turn, upcoming loads', () => {
    const messages = messagesFromItems(STORED_CHORE_ITEMS, {
      toolStep: storedToolStep,
      stepKey: agentStepKey,
      blocks: true,
      full: true,
      edits: true,
      drafts: true,
      forms: true,
      collections: true,
      variants: true,
      surveys: true,
      handover: true,
    });
    const reply = AgentLoadReplySchema.parse({ messages });
    const step = reply.messages[1]?.steps[0];
    expect(step?.label).toBe('Liest die Aufgaben');
    expect(step?.count).toBe(1);
    expect(step?.details.find((line) => line.startsWith('Felder:'))).toBe(
      'Felder: ID, Titel, fällig am, dran ist, Rhythmus, wer es macht, überfällig, Stand, Durchgang, die nächsten Male',
    );
  });

  it('AC-002: every list tool with all its fields and a long search makes a valid step', () => {
    for (const name of AGENT_TOOL_NAMES) {
      if (name === 'household_values') continue;
      const properties = agentToolParameters(name).properties as Record<
        string,
        { items?: { enum?: string[] } }
      >;
      const fields = properties.fields?.items?.enum?.filter((field) => field !== null) ?? [];
      const args = JSON.stringify({
        query: 'x'.repeat(AGENT_TOOL_LIMITS.query),
        fields,
        ...(name === 'calendar' ? { from: '2026-12-21', to: '2026-12-27' } : {}),
      });
      const step = storedToolStep(name, args, '{"total":3,"items":[{},{},{}]}', 't1');
      const parsed = AgentStepSchema.safeParse(step);
      expect(parsed.success, `${name}: ${JSON.stringify(parsed.error?.issues)}`).toBe(true);
      const long = [step.detail ?? '', ...step.details].filter((line) => line.length === 200);
      for (const line of long) expect(line.endsWith('…'), name).toBe(true);
    }
  });
});
