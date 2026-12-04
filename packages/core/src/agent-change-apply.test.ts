import { describe, expect, it } from 'vitest';

import { preselected, recheckAction, resolveAction, type ProposalData } from './agent-apply';
import type { ChangeEntity } from './agent-changes';
import type { AgentAction } from './agent-proposals';
import type { Activity, Article, MealPlanEntry, Recipe, Trip } from './types';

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
