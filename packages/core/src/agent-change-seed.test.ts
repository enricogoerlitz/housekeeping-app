import { describe, expect, it } from 'vitest';

import type { ProposalData } from './agent-apply';
import { changeSeed, opensDialog, recipeChangeSections } from './agent-change-seed';
import type { ChangeEntity } from './agent-changes';
import type { AgentAction } from './agent-proposals';
import type {
  Activity,
  Article,
  Chore,
  MealPlanEntry,
  Recipe,
  RecurringItem,
  Restaurant,
  Trip,
} from './types';

// Spec 0128, REQ-001: a change line of the agent as the prefill of the real edit dialog.

const bouldern: Activity = {
  id: 'bouldern',
  name: 'Bouldern',
  description: 'Halle',
  websiteUrl: 'https://boulder.example',
  favoriteOf: [],
  ratings: {},
  createdAt: '2026-11-01T10:00:00Z',
  remembered: true,
};
const kaiserbad: Restaurant = {
  id: 'kaiserbad',
  name: 'Agent5 Kaiserbad',
  address: 'Karl-Heine-Str. 93, 04229 Leipzg',
  location: { lat: 51.33, lng: 12.33 },
  cuisine: 'Deutsch',
  notes: 'laut',
  tags: [],
  favoriteOf: [],
  ratings: {},
  createdAt: '2026-11-01T10:00:00Z',
};
const zahnarzt: MealPlanEntry = {
  id: 'zahnarzt',
  date: '2026-12-14',
  slotId: 'mittag',
  kind: 'activity',
  activityId: 'bouldern',
  startsAt: '10:00',
  eaterIds: ['enrico'],
  guests: 0,
  portions: 1,
  variants: [],
  sort: 0,
};
const hafermilch: Article = {
  id: 'hafermilch',
  name: 'Agent5 Hafermilch',
  synonyms: [],
  diet: 'unknown',
  isPantry: false,
  needsReview: false,
  createdAt: '2026-11-01T10:00:00Z',
};
const dauerposten: RecurringItem = {
  id: 'dauer',
  articleId: 'hafermilch',
  count: 2,
  rule: { type: 'weekly', weekdays: [6] },
  startsOn: '2026-11-01',
  paused: false,
  createdAt: '2026-11-01T10:00:00Z',
} as RecurringItem;
const filter: Chore = {
  id: 'filter',
  title: 'Agent5 Filter wechseln',
  recurrence: { type: 'flexible', everyDays: 30 },
  assignment: { type: 'anyone' },
  effort: 1,
};
const ostsee: Trip = {
  id: 'ostsee',
  from: '2026-12-20',
  to: '2026-12-24',
  note: 'Agent5 Ostsee',
  members: [{ id: 'tm', memberId: 'enrico' }],
};
const quiche: Recipe = {
  id: 'quiche',
  kind: 'recipe',
  title: 'Agent5 Quiche',
  servings: 4,
  course: 'main',
  tags: [],
  variants: [],
  ingredients: [
    {
      id: 'q-spinat',
      articleId: 'spinat',
      shoppingRule: 'recipeAmount',
      amount: { text: '1 Packung' },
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
};

const data: ProposalData = {
  today: '2026-12-10',
  collectionRecipes: [],
  memberId: 'enrico',
  members: [
    { id: 'enrico', name: 'Enrico' },
    { id: 'nadja', name: 'Nadja' },
  ],
  mealSlots: [
    { id: 'mittag', name: 'Mittag', sort: 1 },
    { id: 'abend', name: 'Abendessen', sort: 2 },
  ],
  articles: [hafermilch, { ...hafermilch, id: 'spinat', name: 'Spinat' }],
  areas: [],
  activityKinds: [{ id: 'sport', name: 'Sport', icon: 'mountain' }],
  items: [],
  chores: [filter],
  recipes: [quiche],
  restaurants: [kaiserbad],
  activities: [bouldern],
  planEntries: [zahnarzt],
  recurringItems: [dauerposten],
  trips: [ostsee],
};

const change = (entity: ChangeEntity, id: string, fields: [string, string][]): AgentAction => ({
  kind: 'change_entry',
  entity,
  id,
  name: 'vom Modell',
  fields: fields.map(([field, value]) => ({ field, value })),
});
const seedOf = (...args: Parameters<typeof change>) => changeSeed(change(...args), data);

describe('spec 0128 REQ-001: the prefill of the real dialog', () => {
  it('AC-001: the activity with the proposed values, the rest as stored, and the lines', () => {
    const seed = seedOf('activity', 'bouldern', [
      ['address', 'Halle 3, Leipzig'],
      ['kind', 'Sport'],
    ]);
    expect(seed?.entity).toBe('activity');
    if (seed?.entity !== 'activity') return;
    expect(seed.row).toMatchObject({
      id: 'bouldern',
      name: 'Bouldern',
      description: 'Halle',
      address: 'Halle 3, Leipzig',
      kindId: 'sport',
    });
    expect(seed.lines).toEqual(['Adresse: Halle 3, Leipzig', 'Art: Sport']);
    expect(seed.problems).toEqual([]);
    expect(seed.rest).toBeUndefined();
  });

  it('AC-002: a value that does not fit stays as stored, with its problem beside it', () => {
    const action: AgentAction = {
      ...change('activity', 'bouldern', [['description', 'neu']]),
      fields: [
        { field: 'website', value: 'ftp://x', problem: 'Ein Link mit https://' },
        { field: 'description', value: 'neu' },
      ],
    };
    const seed = changeSeed(action, data);
    if (seed?.entity !== 'activity') throw new Error('no seed');
    expect(seed.row.websiteUrl).toBe('https://boulder.example');
    expect(seed.row.description).toBe('neu');
    expect(seed.problems).toEqual(['Webseite: Ein Link mit https://']);
  });

  it('AC-002: only values that do not fit: the stored entry with the problems', () => {
    const action: AgentAction = {
      ...change('activity', 'bouldern', []),
      fields: [{ field: 'website', value: 'ftp://x', problem: 'Ein Link mit https://' }],
    };
    const seed = changeSeed(action, data);
    if (seed?.entity !== 'activity') throw new Error('no seed');
    expect(seed.row).toEqual(bouldern);
    expect(seed.problems).toEqual(['Webseite: Ein Link mit https://']);
  });

  it('AC-003: heart and stars are no field of the dialog: they stay as the rest of the line', () => {
    const seed = seedOf('restaurant', 'kaiserbad', [
      ['notes', 'ruhig'],
      ['favorite', 'ja'],
    ]);
    if (seed?.entity !== 'restaurant') throw new Error('no seed');
    expect(seed.row.notes).toBe('ruhig');
    expect(seed.rest?.fields).toEqual([{ field: 'favorite', value: 'ja' }]);
    expect(seed.lines).toEqual(['Notiz: ruhig statt laut']);
  });

  it('AC-004: the dentist moves to Thursday 15:00', () => {
    const seed = seedOf('calendar', 'zahnarzt', [
      ['date', '2026-12-17'],
      ['starts_at', '15:00'],
    ]);
    if (seed?.entity !== 'calendar') throw new Error('no seed');
    expect(seed.row).toMatchObject({ date: '2026-12-17', startsAt: '15:00', slotId: 'mittag' });
    expect(seed.lines).toHaveLength(2);
    expect(seed.lines[1]).toBe('Uhrzeit: 15:00 statt 10:00');
  });

  it('AC-005: an id of no entry of the household gives no prefill', () => {
    expect(seedOf('restaurant', 'fremd', [['notes', 'x']])).toBeUndefined();
    expect(seedOf('calendar', 'fremd', [['date', '2026-12-17']])).toBeUndefined();
  });

  it('a new address drops the stored position, as "n übernehmen" does', () => {
    const seed = seedOf('restaurant', 'kaiserbad', [
      ['address', 'Karl-Heine-Str. 93, 04229 Leipzig'],
    ]);
    if (seed?.entity !== 'restaurant') throw new Error('no seed');
    expect(seed.row.address).toBe('Karl-Heine-Str. 93, 04229 Leipzig');
    expect(seed.row.location).toBeUndefined();
    expect(seed.destructive).toBe(false);
  });

  it('AC-026: emptying a filled field is marked', () => {
    const seed = seedOf('restaurant', 'kaiserbad', [['address', '']]);
    if (seed?.entity !== 'restaurant') throw new Error('no seed');
    expect(seed.row.address).toBeUndefined();
    expect(seed.destructive).toBe(true);
  });

  it('AC-015: article fields that are written at once in the dialog come as values', () => {
    const seed = seedOf('article', 'hafermilch', [
      ['diet', 'vegan'],
      ['is_pantry', 'ja'],
      ['shopping_rule', 'skip'],
    ]);
    if (seed?.entity !== 'article') throw new Error('no seed');
    expect(seed.row).toMatchObject({ diet: 'vegan', isPantry: true, defaultShoppingRule: 'skip' });
  });

  it('AC-017: a recurring item gets its new amount', () => {
    const seed = seedOf('recurring', 'dauer', [['amount', '4']]);
    if (seed?.entity !== 'recurring') throw new Error('no seed');
    expect(seed.row.count).toBe(4);
  });

  it('AC-016: a chore gets its new rhythm', () => {
    const seed = seedOf('chore', 'filter', [['recurrence', 'alle 3 Monate']]);
    if (seed?.entity !== 'chore') throw new Error('no seed');
    expect(seed.row.recurrence).toEqual({ type: 'everyMonths', every: 3 });
  });

  it('AC-018: a trip gets its new end and keeps its people', () => {
    const seed = seedOf('trip', 'ostsee', [
      ['to_on', '2026-12-28'],
      ['people', 'Enrico, Nadja'],
    ]);
    if (seed?.entity !== 'trip') throw new Error('no seed');
    expect(seed.row.to).toBe('2026-12-28');
    expect(seed.row.members.map((member) => member.memberId)).toEqual(['enrico', 'nadja']);
    expect(seed.row.members[0]?.id).toBe('tm');
  });

  it('AC-019: a recipe comes as the changed sections of its page', () => {
    const seed = seedOf('recipe', 'quiche', [
      ['servings', '6'],
      ['ingredient_amount', 'Spinat = 450 g'],
      ['my_stars', '4'],
    ]);
    if (seed?.entity !== 'recipe') throw new Error('no seed');
    expect(seed.sections.map((section) => section.section)).toEqual(['head', 'ingredients']);
    const head = seed.sections[0];
    expect(head?.section === 'head' && head.servings).toBe('6');
    const rows = seed.sections[1];
    expect(rows?.section === 'ingredients' && rows.rows[0]?.amountText).toBe('450 g');
    expect(seed.rest?.fields).toEqual([{ field: 'my_stars', value: '4' }]);
  });

  it('a calendar entry keeps "nicht gemacht" and its stars as the rest', () => {
    const seed = seedOf('calendar', 'zahnarzt', [
      ['note', 'mit Röntgen'],
      ['not_done', 'ja'],
    ]);
    if (seed?.entity !== 'calendar') throw new Error('no seed');
    expect(seed.row.note).toBe('mit Röntgen');
    expect(seed.row.notDone).toBeUndefined();
    expect(seed.rest?.fields).toEqual([{ field: 'not_done', value: 'ja' }]);
  });
});

describe('spec 0128 REQ-004: which lines open a dialog', () => {
  it('AC-021: a line of only stars or heart opens none', () => {
    expect(opensDialog(change('restaurant', 'kaiserbad', [['my_stars', '4']]))).toBe(false);
    expect(opensDialog(change('restaurant', 'kaiserbad', [['notes', 'x']]))).toBe(true);
    expect(opensDialog({ ...change('activity', 'bouldern', []), kind: 'create_entry' })).toBe(
      false,
    );
  });
});

describe('spec 0128 decision 5: the sections of a recipe change, one source', () => {
  it('servings and an ingredient amount change only head and ingredients', () => {
    const sections = recipeChangeSections(quiche, {
      servings: 6,
      ingredients: [{ ingredientId: 'q-spinat', amountText: '450 g' }],
    });
    expect(sections.map((section) => section.section)).toEqual(['head', 'ingredients']);
  });

  it('nothing to change gives no section', () => {
    expect(recipeChangeSections(quiche, {})).toEqual([]);
  });
});
