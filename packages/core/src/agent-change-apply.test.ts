import { describe, expect, it } from 'vitest';

import { preselected, recheckAction, resolveAction, type ProposalData } from './agent-apply';
import type { ChangeEntity } from './agent-changes';
import { editChangeAction, editableChange, restOfChange } from './agent-change-apply';
import { parseChangeProposal, type AgentAction } from './agent-proposals';
import type { Activity, Article, MealPlanEntry, Recipe, Trip } from './types';
import type { ChangeCommand } from './agent-change-apply';

const article = (id: string, name: string): Article => ({
  id,
  name,
  synonyms: [],
  diet: 'vegan',
  isPantry: false,
  needsReview: false,
  createdAt: '2026-11-01T10:00:00Z',
});
const spinach = (id: string, amount: string | undefined): Recipe => ({
  id,
  kind: 'recipe',
  title: `Gericht ${id}`,
  servings: 2,
  course: 'main',
  tags: ['schnell'],
  variants: [],
  ingredients: [
    {
      id: `${id}-i`,
      articleId: 'spinat',
      shoppingRule: 'recipeAmount',
      ...(amount ? { amount: { text: amount } } : {}),
    },
  ],
  steps: [],
  favoriteOf: [],
  ratings: {},
  cookedCount: 0,
  createdAt: '2026-11-01T10:00:00Z',
  links: [],
  videos: [],
  photos: [],
});
const zoo: Activity = {
  id: 'zoo',
  name: 'Zoo',
  favoriteOf: [],
  ratings: {},
  createdAt: '2026-11-01T10:00:00Z',
  remembered: true,
};
const visit: MealPlanEntry = {
  id: 'visit',
  date: '2026-11-20',
  slotId: 'abend',
  kind: 'activity',
  activityId: 'zoo',
  eaterIds: ['enrico'],
  guests: 0,
  portions: 1,
  variants: [],
  sort: 0,
};
const trip: Trip = {
  id: 'trip',
  from: '2026-12-10',
  to: '2026-12-12',
  note: 'Hamburg',
  members: [{ id: 'tm', memberId: 'enrico' }],
};

const data: ProposalData = {
  today: '2026-11-27',
  memberId: 'enrico',
  members: [
    { id: 'enrico', name: 'Enrico' },
    { id: 'nadja', name: 'Nadja' },
  ],
  mealSlots: [{ id: 'abend', name: 'Abendessen', sort: 2 }],
  articles: [article('spinat', 'Spinat'), article('reis', 'Reis')],
  areas: [{ id: 'kuehl', name: 'Kühlregal', sort: 1 }],
  activityKinds: [{ id: 'museum', name: 'Museum', icon: 'landmark' }],
  items: [],
  chores: [
    {
      id: 'bad',
      title: 'Bad putzen',
      recurrence: { type: 'flexible', everyDays: 7 },
      assignment: { type: 'anyone' },
      effort: 1,
    },
  ],
  recipes: [spinach('a', '1 Packung'), spinach('b', '200 g'), spinach('c', undefined)],
  restaurants: [],
  activities: [zoo],
  planEntries: [visit],
  recurringItems: [],
  trips: [trip],
};

const change = (
  entity: ChangeEntity,
  id: string | undefined,
  fields: [string, string][],
  name = 'Name vom Modell',
): AgentAction => ({
  kind: id ? 'change_entry' : 'create_entry',
  entity,
  ...(id ? { id } : {}),
  name,
  fields: fields.map(([field, value]) => ({ field, value })),
});
const resolve = (...args: Parameters<typeof change>) => resolveAction(change(...args), data);

describe('spec 0069 REQ-006: a change of any field in the household’s data', () => {
  it('AC-010: an activity gets its kind; the line names the field, the command the own id', () => {
    const entry = resolve('activity', 'zoo', [
      ['kind', 'museum'],
      ['website', 'https://zoo.example'],
    ]);
    expect(entry).toMatchObject({
      title: 'Zoo',
      detail: 'Art: museum · Webseite: https://zoo.example',
      destructive: false,
      command: {
        type: 'change',
        entity: 'activity',
        id: 'zoo',
        patch: { kindId: 'museum', websiteUrl: 'https://zoo.example' },
      },
    });
    expect(resolve('activity', 'zoo', [['kind', 'Zirkus']])).toMatchObject({
      problem: 'Die Art „Zirkus“ gibt es nicht',
    });
  });

  it('AC-016: Spinat in g – the old amount in the line, what is so already has no command', () => {
    expect(resolve('recipe', 'a', [['ingredient_amount', 'Spinat = 450 g']])).toMatchObject({
      detail: 'Menge: Spinat = 450 g statt 1 Packung',
      command: { patch: { ingredients: [{ ingredientId: 'a-i', amountText: '450 g' }] } },
    });
    const done = resolve('recipe', 'b', [['ingredient_amount', 'Spinat = 200 g']]);
    expect(done.problem).toBe('Ist schon so');
    expect(done.command).toBeUndefined();
    expect(resolve('recipe', 'a', [['ingredient_amount', 'Reis = 450 g']]).problem).toBe(
      '„Reis“ ist keine Zutat dieses Rezepts',
    );
  });

  it('AC-010 (0077): an ingredient moves into a group; tags are added, not replaced', () => {
    expect(
      resolve('recipe', 'a', [
        ['ingredient_group', 'Spinat = Beilage/Rahmspinat'],
        ['add_tags', 'grün, schnell'],
      ]).command,
    ).toMatchObject({
      patch: {
        ingredients: [{ ingredientId: 'a-i', group: 'Beilage/Rahmspinat' }],
        tags: ['schnell', 'grün'],
      },
    });
  });

  it('0079: the stars of a visit, only of one the person was at', () => {
    expect(resolve('calendar', 'visit', [['my_stars', '4.5']])).toMatchObject({
      title: 'Zoo · Fr 20.11.',
      command: { entity: 'calendar', id: 'visit', patch: { stars: 4.5 } },
    });
    const others = { ...data, memberId: 'nadja' };
    expect(resolveAction(change('calendar', 'visit', [['my_stars', '4.5']]), others).problem).toBe(
      'Diesen Besuch kannst du nicht bewerten',
    );
  });

  it('spec 0069, AC-085: a calendar slot by an obvious synonym; an unknown one fails', () => {
    expect(resolve('calendar', 'visit', [['slot', 'Abend']]).command).toMatchObject({
      patch: { slotId: 'abend' },
    });
    expect(resolve('calendar', 'visit', [['slot', 'Nachtwache']]).problem).toBe(
      'Die Tageszeit „Nachtwache“ gibt es nicht',
    );
  });

  it('0080: a Reise becomes an Urlaub; a new one needs its days and people', () => {
    expect(resolve('trip', 'trip', [['kind', 'Urlaub']])).toMatchObject({
      title: 'Hamburg · Do 10.12.',
      detail: 'Art: Urlaub statt Reise',
      command: { patch: { kind: 'holiday' } },
    });
    expect(resolve('trip', undefined, [['from_on', '2026-12-20']], 'Rom').problem).toBe(
      'Zeitraum und Personen fehlen',
    );
    expect(
      resolve(
        'trip',
        undefined,
        [
          ['from_on', '2026-12-20'],
          ['to_on', '2026-12-22'],
          ['people', 'Enrico, nadja'],
        ],
        'Rom',
      ).command,
    ).toEqual({
      type: 'change',
      entity: 'trip',
      patch: { note: 'Rom', from: '2026-12-20', to: '2026-12-22', memberIds: ['enrico', 'nadja'] },
    });
  });

  it('a chore, an article and a new Dauerposten', () => {
    expect(
      resolve('chore', 'bad', [
        ['recurrence', 'alle 2 Wochen Sa'],
        ['assignment', 'abwechselnd Enrico, Nadja'],
        ['active_months', '4, 5'],
      ]).command,
    ).toMatchObject({
      patch: {
        recurrence: { type: 'weekly', every: 2, weekdays: [6] },
        assignment: { type: 'rotating', memberIds: ['enrico', 'nadja'] },
        activeMonths: [4, 5],
      },
    });
    expect(
      resolve('article', 'reis', [
        ['area', 'kühlregal'],
        ['is_pantry', 'ja'],
      ]).command,
    ).toMatchObject({ patch: { areaId: 'kuehl', isPantry: true } });
    expect(
      resolve(
        'recurring',
        undefined,
        [
          ['amount', '500 g'],
          ['rule', 'wöchentlich Sa'],
        ],
        'Reis',
      ),
    ).toMatchObject({
      detail: 'Neu anlegen · Menge: 500 g · Rhythmus: wöchentlich Sa',
      command: {
        name: 'Reis',
        patch: {
          amount: { qty: 500, unit: 'g' },
          rule: { type: 'weekly', every: 1, weekdays: [6] },
        },
      },
    });
    expect(resolve('recurring', undefined, [['rule', 'bei Bedarf']], 'Reis').problem).toBe(
      'Dieser Rhythmus geht bei Dauerposten nicht',
    );
  });

  it('a mistyped id finds the one own entry of exactly this name, never a similar or double one', () => {
    const wrong = '6f1c0f5e-0000-4000-8000-0000000000e9';
    const notes: [string, string][] = [['description', 'x']];
    expect(resolve('activity', wrong, notes, 'Zoo').command).toMatchObject({ id: 'zoo' });
    expect(resolve('activity', wrong, notes, 'Zoo Berlin').problem).toMatch(/gibt es nicht/);
    const twice = { ...data, activities: [zoo, { ...zoo, id: 'zoo-2' }] };
    expect(resolveAction(change('activity', wrong, notes, 'Zoo'), twice).command).toBeUndefined();
  });

  it('an id of another household changes nothing: neither its id nor its name is here', () => {
    const foreign = '6f1c0f5e-0000-4000-8000-0000000000e2';
    for (const entity of ['recipe', 'restaurant', 'activity', 'calendar'] as const) {
      const entry = resolve(entity, foreign, [['notes', 'x']], 'Fremd');
      expect(entry.problem, entity).toMatch(/gibt es nicht$/);
      expect(entry.command, entity).toBeUndefined();
    }
  });

  it('creating one that exists says so; changed meanwhile is "stale" (REQ-009)', () => {
    expect(resolve('activity', undefined, [['kind', 'Museum']], 'zoo').problem).toBe(
      'Habt ihr schon',
    );
    const action = change('activity', 'zoo', [['kind', 'Museum']]);
    const { seen } = resolveAction(action, data);
    const later = { ...data, activities: [{ ...zoo, address: 'Neu 1' }] };
    expect(recheckAction(action, seen, data).result).toBe('ok');
    expect(recheckAction(action, seen, later).result).toBe('stale');
  });
});

describe('security check G3 (finding 1): a change that empties or redirects is destructive', () => {
  const linked = {
    ...data,
    activities: [
      {
        ...zoo,
        description: 'Großer Zoo',
        websiteUrl: 'https://zoo.example/start',
        mapsUrl: 'https://maps.google.com/?q=Zoo',
      },
    ],
  };
  const at = (fields: [string, string][]) =>
    resolveAction(change('activity', 'zoo', fields), linked);

  it('emptying a filled text field is destructive', () => {
    expect(at([['description', '']]).destructive).toBe(true);
    expect(at([['description', 'Kleiner Zoo']]).destructive).toBe(false);
  });

  it('a link to another host is destructive, the same host over https is not', () => {
    expect(at([['website', 'https://evil.example/zoo']]).destructive).toBe(true);
    expect(at([['maps_url', 'https://maps.evil.example/?q=Zoo']]).destructive).toBe(true);
    expect(at([['website', 'https://ZOO.example/tickets']]).destructive).toBe(false);
    expect(at([['website', 'http://zoo.example/tickets']]).destructive).toBe(true);
  });

  it('a link over plain http is destructive, also one added to a recipe', () => {
    const recipe = (value: string) =>
      resolveAction(change('recipe', 'a', [['add_link', value]], 'Gericht a'), data);
    expect(recipe('http://rezepte.example/a').destructive).toBe(true);
    expect(recipe('https://rezepte.example/a').destructive).toBe(false);
  });

  it('only rows on screen are preselected, never a delete or a destructive change', () => {
    const action = change('activity', 'zoo', [['description', 'x']]);
    const plain = resolveAction(action, linked);
    const emptied = at([['description', '']]);
    expect(preselected(action, plain, true)).toBe(true);
    expect(preselected(action, plain, false)).toBe(false);
    expect(preselected(action, emptied, true)).toBe(false);
    expect(preselected({ kind: 'remove_from_list', name: 'Milch' }, plain, true)).toBe(false);
  });
});

// Spec 0103: the arguments of the agent's two cards in production chat 8cfc8663 (06.12.2026), and
// the recipe "Pancakes" as production has it (ingredients with Zusatz, groups, no variants).
const PANCAKES_ID = 'e845895f-cd83-4a52-92ee-36913bb7ee13';
const PANCAKES_FIRST =
  '{"title":"Pancakes auf 3 echte Portionen umrechnen","mode":"change","entity":"recipe","entries":[{"id":"e845895f-cd83-4a52-92ee-36913bb7ee13","name":"Pancakes","fields":[{"field":"servings","value":"3"},{"field":"ingredient_amount","value":"Mehl = 225 g"},{"field":"ingredient_amount","value":"Zucker = 1,5 EL"},{"field":"ingredient_amount","value":"Backpulver = 3 TL"},{"field":"ingredient_amount","value":"Salz = 1,5 Prise"},{"field":"ingredient_amount","value":"Eier = 1,5"},{"field":"ingredient_amount","value":"Milch = 300 ml"},{"field":"ingredient_amount","value":"Butter (geschmolzen, plus etwas zum Braten) = 3 EL"},{"field":"ingredient_amount","value":"Pistaziencreme (Aufstrich) = 150 g"},{"field":"ingredient_amount","value":"Sahne = 4,5 EL"},{"field":"ingredient_amount","value":"Pistazien (gehackt) = 45 g"},{"field":"ingredient_amount","value":"TK-Beeren (frisch oder TK, gemischt) = 120 g"}]}],"more":null}';
const PANCAKES_SECOND =
  '{"title":"Pancakes: Mengen korrigieren, 2 Portionen behalten","mode":"change","entity":"recipe","entries":[{"id":"e845895f-cd83-4a52-92ee-36913bb7ee13","name":"Pancakes","fields":[{"field":"servings","value":"2"},{"field":"ingredient_amount","value":"Mehl = 225 g"},{"field":"ingredient_amount","value":"Zucker = 1,5 EL"},{"field":"ingredient_amount","value":"Backpulver = 3 TL"},{"field":"ingredient_amount","value":"Salz = 1,5 Prise"},{"field":"ingredient_amount","value":"Eier = 1,5"},{"field":"ingredient_amount","value":"Milch = 300 ml"},{"field":"ingredient_amount","value":"Butter (geschmolzen, plus etwas zum Braten) ="},{"field":"ingredient_amount","value":"Pistaziencreme (Aufstrich) = 150 g"},{"field":"ingredient_amount","value":"Sahne = 4,5 EL"},{"field":"ingredient_amount","value":"Pistazien (gehackt) = 45 g"},{"field":"ingredient_amount","value":"TK-Beeren (frisch oder TK, gemischt) = 120 g"}]}],"more":null}';
const own = (id: string, name: string, synonyms: string[] = []): Article => ({
  ...article(id, name),
  synonyms,
});
const ingredient = (
  articleId: string,
  text: string,
  group: string,
  prepNote?: string,
  variantId?: string,
): Recipe['ingredients'][number] => ({
  id: `${articleId}-row${variantId ? `-${variantId}` : ''}`,
  articleId,
  shoppingRule: 'recipeAmount',
  amount: { text },
  group,
  ...(prepNote ? { prepNote } : {}),
  ...(variantId ? { variantId } : {}),
});
const pancakes: Recipe = {
  ...spinach(PANCAKES_ID, undefined),
  title: 'Pancakes',
  ingredients: [
    ingredient('mehl', '150 g', 'Pancakes'),
    ingredient('zucker', '1 EL', 'Pancakes'),
    ingredient('backpulver', '2 TL', 'Pancakes'),
    ingredient('salz', '1 Prise', 'Pancakes'),
    ingredient('eier', '1', 'Pancakes'),
    ingredient('milch', '200 ml', 'Pancakes'),
    ingredient('butter', '2 EL', 'Pancakes', 'geschmolzen, plus etwas zum Braten'),
    ingredient('pistaziencreme', '100 g', 'Pistaziensauce', 'Aufstrich'),
    ingredient('sahne', '3 EL', 'Pistaziensauce'),
    ingredient('pistazien', '30 g', 'Topping', 'gehackt'),
    ingredient('beeren', '80 g', 'Topping', 'frisch oder TK, gemischt'),
  ],
};
const kitchen: ProposalData = {
  ...data,
  members: [
    { id: 'enrico', name: 'Enrico Goerlitz' },
    { id: 'beispiel-enrico', name: 'Beispiel-Enrico' },
    { id: 'nadja', name: 'Beispiel-Nadja' },
  ],
  articles: [
    ...data.articles,
    own('mehl', 'Mehl', ['Weizenmehl']),
    own('zucker', 'Zucker'),
    own('backpulver', 'Backpulver'),
    own('salz', 'Salz'),
    own('eier', 'Eier', ['Ei']),
    own('milch', 'Milch'),
    own('butter', 'Butter'),
    own('pistaziencreme', 'Pistaziencreme'),
    own('sahne', 'Sahne'),
    own('pistazien', 'Pistazien'),
    own('beeren', 'TK-Beeren', ['Tiefkühlbeeren']),
    own('kadayif', 'Kadayif'),
  ],
  recipes: [...data.recipes, pancakes],
};
const card = (raw: string) => parseChangeProposal(raw, 'call').proposal.actions[0]!;
type RecipeCommand = Extract<ChangeCommand, { entity: 'recipe' }>;
const amounts = (entry: ReturnType<typeof resolveAction>) =>
  Object.fromEntries(
    ((entry.command as RecipeCommand | undefined)?.patch.ingredients ?? []).map((row) => [
      row.ingredientId.replace('-row', ''),
      row.amountText,
    ]),
  );

describe('spec 0103: ingredients as the recipe shows them, partial changes, fixing values', () => {
  it('AC-010: the first card of production goes through, Zusatz in brackets and all', () => {
    const entry = resolveAction(card(PANCAKES_FIRST), kitchen);
    expect(entry.problem).toBeUndefined();
    expect(entry.fieldProblems ?? []).toEqual([]);
    expect((entry.command as RecipeCommand).patch.servings).toBe(3);
    expect(amounts(entry)).toEqual({
      mehl: '225 g',
      zucker: '1,5 EL',
      backpulver: '3 TL',
      salz: '1,5 Prise',
      eier: '1,5',
      milch: '300 ml',
      butter: '3 EL',
      pistaziencreme: '150 g',
      sahne: '4,5 EL',
      pistazien: '45 g',
      beeren: '120 g',
    });
  });

  it('AC-010: the second card empties only the amount of the butter and is not ticked at first', () => {
    const action = card(PANCAKES_SECOND);
    const entry = resolveAction(action, kitchen);
    expect(entry.problem).toBeUndefined();
    expect(amounts(entry).butter).toBe('');
    expect(entry.destructive).toBe(true);
    expect(preselected(action, entry, true)).toBe(false);
  });

  it('AC-008: one ingredient the recipe does not have leaves the others to apply and stays to fix', () => {
    const action = change(
      'recipe',
      PANCAKES_ID,
      [
        ['servings', '3'],
        ['ingredient_amount', 'Kadayif = 30 g'],
        ['ingredient_amount', 'Mehl = 225 g'],
      ],
      'Pancakes',
    );
    const entry = resolveAction(action, kitchen);
    expect(entry.problem).toBeUndefined();
    expect(amounts(entry)).toEqual({ mehl: '225 g' });
    expect(entry.fieldProblems).toEqual([
      {
        index: 1,
        field: 'ingredient_amount',
        value: 'Kadayif = 30 g',
        problem: '„Kadayif“ ist keine Zutat dieses Rezepts',
      },
    ]);
    expect(entry.detail).toBe('Portionen: 3 statt 2 · Menge: Mehl = 225 g statt 150 g');
    const rest = restOfChange(action, entry);
    expect(rest?.fields).toEqual([{ field: 'ingredient_amount', value: 'Kadayif = 30 g' }]);
  });

  it('AC-011: a variant in square brackets means only its rows', () => {
    const vegan: Recipe = {
      ...pancakes,
      variants: [
        { id: 'klassisch', name: 'Klassisch', isDefault: true },
        { id: 'vegan', name: 'Vegan', isDefault: false },
      ],
      ingredients: [
        ingredient('milch', '200 ml', 'Pancakes', undefined, 'klassisch'),
        ingredient('milch', '200 ml', 'Pancakes', undefined, 'vegan'),
      ],
    };
    const entry = resolveAction(
      change('recipe', PANCAKES_ID, [['ingredient_amount', 'Milch [Vegan] = 250 ml']], 'Pancakes'),
      { ...kitchen, recipes: [vegan] },
    );
    expect(amounts(entry)).toEqual({ 'milch-vegan': '250 ml' });
  });

  it('AC-013: the fields to fix name the recipe’s ingredients to pick from', () => {
    const action = change('recipe', PANCAKES_ID, [['ingredient_amount', 'Kadayif = 30 g']], 'P');
    const entry = resolveAction(action, kitchen);
    expect(entry.problem).toBe('„Kadayif“ ist keine Zutat dieses Rezepts');
    const [field] = editableChange(action, entry, kitchen);
    expect(field).toMatchObject({
      index: 0,
      field: 'ingredient_amount',
      label: 'Menge',
      value: 'Kadayif = 30 g',
      problem: '„Kadayif“ ist keine Zutat dieses Rezepts',
      pair: true,
    });
    expect(field?.choices).toContain('Butter');
    expect(field?.choices).toHaveLength(11);
  });

  it('AC-014: people of a ticket by their first name or one word of their name', () => {
    const entry = resolveAction(
      change(
        'trip',
        undefined,
        [
          ['from_on', '2026-12-20'],
          ['to_on', '2026-12-23'],
          ['people', 'Enrico, Nadja'],
        ],
        'München',
      ),
      kitchen,
    );
    expect(entry.problem).toBeUndefined();
    expect(entry.command).toMatchObject({
      entity: 'trip',
      patch: { memberIds: ['enrico', 'nadja'], from: '2026-12-20', to: '2026-12-23' },
    });
    const unknown = resolveAction(
      change(
        'trip',
        undefined,
        [
          ['from_on', '2026-12-20'],
          ['to_on', '2026-12-23'],
          ['people', 'Oma Gerda'],
        ],
        'München',
      ),
      kitchen,
    );
    expect(unknown.command).toBeUndefined();
    expect(unknown.problem).toBe('Person „Oma Gerda“ gibt es nicht');
    expect(unknown.fieldProblems).toEqual([
      {
        index: 2,
        field: 'people',
        value: 'Oma Gerda',
        problem: 'Person „Oma Gerda“ gibt es nicht',
      },
    ]);
  });

  it('AC-003: a new trip without people shows the field as missing, with the members to pick', () => {
    const action = change(
      'trip',
      undefined,
      [
        ['from_on', '2026-12-20'],
        ['to_on', '2026-12-23'],
      ],
      'München',
    );
    const entry = resolveAction(action, kitchen);
    expect(entry.problem).toBe('Zeitraum und Personen fehlen');
    const fields = editableChange(action, entry, kitchen);
    // Follow-up: days show as the person writes them.
    expect(fields.map((field) => [field.field, field.value, field.problem ?? ''])).toEqual([
      ['from_on', '20.12.2026', ''],
      ['to_on', '23.12.2026', ''],
      ['people', '', 'Fehlt'],
    ]);
    expect(fields[0]).toMatchObject({ date: true, placeholder: '24.12.2026' });
    expect(fields[2]).toMatchObject({
      multi: true,
      choices: ['Enrico Goerlitz', 'Beispiel-Enrico', 'Beispiel-Nadja'],
    });
    const fixed = editChangeAction(
      action,
      [
        ...fields.slice(0, 2).map(({ field, value }) => ({ field, value })),
        { field: 'people', value: 'Beispiel-Nadja' },
      ],
      kitchen.today,
    );
    expect(resolveAction(fixed, kitchen).command).toMatchObject({
      patch: { memberIds: ['nadja'], from: '2026-12-20', to: '2026-12-23' },
    });
  });

  it('AC-001: several things to fix are counted in the line, none hides behind another', () => {
    const action = change('trip', undefined, [['from_on', '20. Dezember']], 'München');
    action.fields = [{ field: 'from_on', value: '20. Dezember', problem: 'Ein Tag wie …' }];
    expect(resolveAction(action, kitchen).problem).toBe('3 Angaben passen nicht');
  });

  it('AC-015: "bis" before "von" is named at "bis" before applying', () => {
    const entry = resolveAction(
      change(
        'trip',
        undefined,
        [
          ['to_on', '2026-12-18'],
          ['from_on', '2026-12-20'],
          ['people', 'Enrico Goerlitz'],
        ],
        'München',
      ),
      kitchen,
    );
    expect(entry.command).toBeUndefined();
    expect(entry.fieldProblems).toEqual([
      { index: 0, field: 'to_on', value: '2026-12-18', problem: '„Bis“ liegt vor „Von“' },
    ]);
  });

  it('AC-001: a value the edge function refused is shown to fix and never written', () => {
    const action: AgentAction = {
      ...change(
        'trip',
        undefined,
        [
          ['to_on', '2026-12-23'],
          ['people', 'Enrico Goerlitz'],
        ],
        'München',
      ),
    };
    action.fields = [
      { field: 'from_on', value: '20. Dezember', problem: 'Ein Tag wie 24.12.2026' },
      ...(action.fields ?? []),
    ];
    const entry = resolveAction(action, kitchen);
    expect(entry.command).toBeUndefined();
    expect(entry.fieldProblems).toEqual([
      {
        index: 0,
        field: 'from_on',
        value: '20. Dezember',
        problem: 'Ein Tag wie 24.12.2026',
      },
    ]);
    expect(editChangeAction(action, [{ field: 'from_on', value: '2026-12-20' }]).fields).toEqual([
      { field: 'from_on', value: '2026-12-20' },
    ]);
  });

  it('AC-014: a first name two members share is no guess', () => {
    const entry = resolveAction(
      change(
        'trip',
        undefined,
        [
          ['from_on', '2026-12-20'],
          ['to_on', '2026-12-23'],
          ['people', 'Enrico'],
        ],
        'München',
      ),
      { ...kitchen, members: [...kitchen.members, { id: 'e2', name: 'Enrico Meyer' }] },
    );
    expect(entry.fieldProblems?.[0]?.problem).toBe('„Enrico“ ist nicht eindeutig');
  });
});
