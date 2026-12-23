import { describe, expect, it } from 'vitest';

import {
  applyLabel,
  imageTarget,
  isWorkOut,
  loadedEntityRefs,
  loadedEntryDetail,
  namedEntity,
  standsSo,
  recheckAction,
  resolveAction,
  type ProposalData,
  undoAll,
} from './agent-apply';
import type { AgentAction } from './agent-proposals';
import { articles, mangoCurry } from './test-fixtures';
import type { Activity, Chore, MealPlanEntry, Restaurant, ShoppingItem } from './types';

const bad: Chore = {
  id: '6f1c0f5e-0000-4000-8000-000000000001',
  title: 'Bad putzen',
  room: 'Bad',
  recurrence: { type: 'flexible', everyDays: 7 } as Chore['recurrence'],
  assignment: { type: 'anyone' },
  effort: 1,
  nextDueOn: '2026-11-27',
};
const enzo: Restaurant = {
  id: 'r-enzo',
  name: 'Trattoria Da Enzo',
  tags: [],
  favoriteOf: [],
  ratings: {},
  createdAt: '2026-11-01T10:00:00Z',
};
const bouldern: Activity = {
  id: 'a-bouldern',
  name: 'Bouldern',
  favoriteOf: [],
  ratings: {},
  createdAt: '2026-11-01T10:00:00Z',
  remembered: false,
};
const milkItem: ShoppingItem = {
  id: 'i-milch',
  articleId: 'art-milch',
  contributions: [],
  checked: false,
  createdAt: '2026-11-26T10:00:00Z',
};
const curryWednesday: MealPlanEntry = {
  id: 'e-curry',
  date: '2026-12-02',
  slotId: 'slot-abend',
  kind: 'recipe',
  recipeId: mangoCurry.id,
  eaterIds: [],
  guests: 0,
  portions: 2,
  variants: [],
  sort: 0,
} as MealPlanEntry;

const data = (patch: Partial<ProposalData> = {}): ProposalData => ({
  today: '2026-11-27',
  collectionRecipes: [],
  memberId: 'm-enrico',
  mealSlots: [
    { id: 'slot-mittag', name: 'Mittagessen', sort: 1 },
    { id: 'slot-abend', name: 'Abendessen', sort: 2 },
  ],
  articles,
  items: [milkItem],
  chores: [bad],
  recipes: [mangoCurry],
  restaurants: [enzo],
  activities: [bouldern],
  planEntries: [],
  recurringItems: [],
  members: [{ id: 'm-enrico', name: 'Enrico' }],
  areas: [],
  activityKinds: [],
  trips: [],
  ...patch,
});

const act = (fields: Partial<AgentAction> & Pick<AgentAction, 'kind' | 'name'>): AgentAction =>
  fields;

describe('agent proposals in the household’s data (spec 0067, REQ-009)', () => {
  it('AC-017: four entries with their lines and commands', () => {
    const entries = [
      act({ kind: 'add_to_list', name: 'Milch' }),
      act({ kind: 'add_to_list', name: '6 Eier' }),
      act({ kind: 'chore_done', name: 'bad putzen' }),
      act({
        kind: 'plan',
        target: 'recipe',
        name: 'Mango-Curry',
        date: '2026-12-02',
        slot: 'Abendessen',
      }),
    ].map((entry) => resolveAction(entry, data()));
    expect(entries.map((entry) => [entry.title, entry.detail, entry.problem])).toEqual([
      // Spec 0193, AC-012: Milch is open on the list already.
      ['Milch', 'Auf die Liste · steht schon drauf', undefined],
      ['6 Eier', 'Auf die Liste', undefined],
      ['Bad putzen', 'Erledigt · heute', undefined],
      [mangoCurry.title, 'Mi 2.12. · Abendessen', undefined],
    ]);
    expect(entries[2]?.command).toEqual({ type: 'completeChore', choreId: bad.id });
    expect(entries[3]?.command).toEqual({
      type: 'plan',
      date: '2026-12-02',
      slotId: 'slot-abend',
      target: { kind: 'recipe', recipeId: mangoCurry.id },
    });
    expect(applyLabel(3)).toBe('3 übernehmen');
  });

  it('spec 0193, AC-012: an article open on the list says so with its amount', () => {
    const listed: ShoppingItem = {
      ...milkItem,
      contributions: [
        { id: 'c1', source: { kind: 'manual' }, count: 1 },
        { id: 'c2', source: { kind: 'manual' }, count: 1 },
      ],
    };
    expect(
      resolveAction(act({ kind: 'add_to_list', name: '1 Milch' }), data({ items: [listed] })),
    ).toMatchObject({ detail: 'Auf die Liste · steht schon drauf (2×)' });
    // Bought already: a new need, no hint.
    const bought = { ...listed, checked: true };
    expect(
      resolveAction(act({ kind: 'add_to_list', name: 'Milch' }), data({ items: [bought] })).detail,
    ).toBe('Auf die Liste');
  });

  it('the line comes from the data, not from the model: the id names the row', () => {
    const entry = resolveAction(
      act({ kind: 'chore_done', id: bad.id, name: 'Alles löschen' }),
      data(),
    );
    expect(entry.title).toBe('Bad putzen');
    expect(entry.command).toEqual({ type: 'completeChore', choreId: bad.id });
  });

  it('AC-019: an entry whose row is gone fails with the reason', () => {
    const gone = resolveAction(
      act({ kind: 'plan', target: 'recipe', name: 'Lasagne', date: '2026-12-02' }),
      data(),
    );
    expect(gone.problem).toBe('Das Rezept gibt es nicht');
    expect(gone.command).toBeUndefined();
    expect(
      resolveAction(act({ kind: 'plan', target: 'text', name: 'Oma', slot: 'Frühstück' }), data())
        .problem,
    ).toBe('Diese Tageszeit gibt es nicht');
  });

  it('REQ-009, stale data: a chore done on another device meanwhile is stale', () => {
    const action = act({ kind: 'chore_done', name: 'Bad putzen' });
    const seen = resolveAction(action, data()).seen;
    expect(recheckAction(action, seen, data()).result).toBe('ok');
    const doneElsewhere = data({ chores: [{ ...bad, nextDueOn: '2026-12-04' }] });
    expect(recheckAction(action, seen, doneElsewhere).result).toBe('stale');
  });

  it('REQ-009, stale data: another dish in the same meal meanwhile is stale', () => {
    const action = act({
      kind: 'plan',
      target: 'recipe',
      name: 'Mango-Curry',
      date: '2026-12-02',
      slot: 'Abendessen',
    });
    const seen = resolveAction(action, data()).seen;
    expect(recheckAction(action, seen, data({ planEntries: [curryWednesday] })).result).toBe(
      'stale',
    );
    expect(recheckAction(action, seen, data({ recipes: [] })).result).toBe('failed');
  });

  it('a new place in the calendar: "erst Bouldern, dann Restaurant" plans a new restaurant too', () => {
    const entry = resolveAction(
      act({
        kind: 'plan',
        target: 'restaurant',
        name: 'Lokal Neu',
        address: 'Hauptstr. 1, Berlin',
        date: '2026-11-28',
        slot: 'Abendessen',
        time: '19:30',
      }),
      data(),
    );
    expect(entry.detail).toBe('Sa 28.11. · Abendessen · 19:30 Uhr · neu gemerkt');
    expect(entry.command).toMatchObject({
      target: { kind: 'newRestaurant', name: 'Lokal Neu', address: 'Hauptstr. 1, Berlin' },
      startsAt: '19:30',
    });
  });

  it('favourites and servings, already done is a reason', () => {
    expect(
      resolveAction(
        act({ kind: 'set_favorite', target: 'restaurant', name: 'trattoria da enzo' }),
        data(),
      ).command,
    ).toEqual({ type: 'favoriteRestaurant', restaurantId: enzo.id });
    expect(
      resolveAction(
        act({ kind: 'set_favorite', target: 'restaurant', name: enzo.name }),
        data({ restaurants: [{ ...enzo, favoriteOf: ['m-enrico'] }] }),
      ).problem,
    ).toBe('Ist schon Favorit');
    // Spec 0041 (#150): the heart and "Merken" are two things; set_favorite is the heart.
    expect(
      resolveAction(act({ kind: 'set_favorite', target: 'activity', name: 'Bouldern' }), data())
        .command,
    ).toEqual({ type: 'favoriteActivity', activityId: bouldern.id });
    expect(
      resolveAction(act({ kind: 'set_servings', name: mangoCurry.title, servings: 6 }), data())
        .detail,
    ).toBe(`6 statt ${mangoCurry.servings} Portionen`);
  });

  it('new places and Dauerposten: known ones are a reason', () => {
    expect(resolveAction(act({ kind: 'create_restaurant', name: enzo.name }), data()).problem).toBe(
      'Habt ihr schon',
    );
    expect(resolveAction(act({ kind: 'create_activity', name: 'Kino' }), data()).command).toEqual({
      type: 'createActivity',
      name: 'Kino',
    });
    const recurring = resolveAction(
      act({ kind: 'add_recurring', name: '2 Milch', weekday: 6, everyWeeks: 2 }),
      data(),
    );
    expect(recurring.detail).toBe('Dauerposten · alle 2 Wochen samstags');
    expect(recurring.command).toEqual({
      type: 'addRecurring',
      text: '2 Milch',
      rule: { type: 'weekly', every: 2, weekdays: [6] },
    });
    expect(
      resolveAction(
        act({ kind: 'add_recurring', name: 'Milch', weekday: 1 }),
        data({
          recurringItems: [
            {
              id: 'rec-1',
              articleId: 'art-milch',
              rule: { type: 'weekly', every: 1, weekdays: [1] },
              startsOn: '2026-11-01',
              paused: false,
              createdAt: '2026-11-01T00:00:00Z',
            },
          ],
        }),
      ).problem,
    ).toBe('Dafür gibt es schon einen Dauerposten');
  });

  it('deletes are destructive and name the row they remove', () => {
    const item = resolveAction(act({ kind: 'remove_from_list', name: 'Milch' }), data());
    expect(item).toMatchObject({
      title: 'Milch',
      destructive: true,
      command: { type: 'removeItem', itemId: milkItem.id },
    });
    expect(resolveAction(act({ kind: 'remove_from_list', name: 'Eier' }), data()).problem).toBe(
      'Steht nicht auf der Liste',
    );
    const entry = resolveAction(
      act({ kind: 'remove_plan_entry', name: mangoCurry.title, date: '2026-12-02' }),
      data({ planEntries: [curryWednesday] }),
    );
    expect(entry.command).toEqual({ type: 'removePlanEntry', entryId: curryWednesday.id });
    expect(resolveAction(act({ kind: 'delete_recurring', name: 'Milch' }), data()).problem).toBe(
      'Diesen Dauerposten gibt es nicht',
    );
  });

  it('a chore that does not exist becomes "Was anderes erledigt?"', () => {
    expect(
      resolveAction(act({ kind: 'chore_done', name: 'Fenster putzen' }), data()).command,
    ).toEqual({ type: 'logDone', title: 'Fenster putzen' });
  });
});

describe('the Tageszeit of a planned place (smoke 28.11.: 14:00 landed in "Abend")', () => {
  const at = (time?: string) =>
    resolveAction(
      {
        kind: 'plan',
        target: 'text',
        name: 'Museum',
        date: '2026-11-28',
        ...(time ? { time } : {}),
      },
      data(),
    ).detail;
  it('without a Tageszeit the time decides: midday until 17:00, then the evening', () => {
    expect(at('14:00')).toContain('Mittagessen');
    expect(at('19:30')).toContain('Abendessen');
  });
  it('without both the evening, as before', () => {
    expect(at()).toContain('Abendessen');
  });
});

describe('names in an answer (spec 0067, preview feedback 28.11.)', () => {
  it('a bold name that is a recipe, restaurant or activity opens it; others stay text', () => {
    expect(namedEntity('mango-curry', data())).toEqual({
      kind: 'recipe',
      id: mangoCurry.id,
      title: mangoCurry.title,
    });
    expect(namedEntity('Trattoria Da Enzo', data())).toMatchObject({ kind: 'restaurant' });
    expect(namedEntity('Bouldern', data())).toMatchObject({ kind: 'activity' });
    expect(namedEntity('Sa, 28.11.', data())).toBeUndefined();
  });
});

describe('what an agent image is for (spec 0067, REQ-011)', () => {
  it('the draft of the chat, or an entry by its name; an unknown one is none', () => {
    expect(imageTarget('draft', 'egal', data())).toEqual({ kind: 'draft' });
    expect(imageTarget('recipe', mangoCurry.title.toUpperCase(), data())).toEqual({
      kind: 'recipe',
      id: mangoCurry.id,
      title: mangoCurry.title,
    });
    expect(imageTarget('activity', 'bouldern', data())).toMatchObject({ id: bouldern.id });
    expect(imageTarget('restaurant', 'Unbekannt', data())).toBeUndefined();
    expect(imageTarget('recipe', undefined, data())).toBeUndefined();
  });

  it('spec 0069, AC-013: a photo finds its entry when the agent adds or leaves out a word, if only one fits', () => {
    const garden = { ...bouldern, id: 'act-garten', name: 'Botanischer Garten' };
    const of = (activities: (typeof bouldern)[]) => ({ ...data(), activities });
    expect(imageTarget('activity', 'Botanischer Garten (Berlin)', of([bouldern, garden]))).toEqual({
      kind: 'activity',
      id: 'act-garten',
      title: 'Botanischer Garten',
    });
    expect(imageTarget('activity', 'Botanischer', of([garden]))).toMatchObject({
      id: 'act-garten',
    });
    // Two fit: the person decides, not the app.
    const other = { ...garden, id: 'act-potsdam', name: 'Botanischer Garten Potsdam' };
    expect(imageTarget('activity', 'Botanischer', of([garden, other]))).toBeUndefined();
    expect(imageTarget('activity', 'Garten', of([garden]))).toBeUndefined();
    // A name in the answer's text links only its own entry.
    expect(namedEntity('Botanischer Garten (Berlin)', of([garden]))).toBeUndefined();
  });
});

describe('bulk editing (spec 0067, REQ-013)', () => {
  const remembered = { ...bouldern, remembered: true };
  it('"nicht mehr merken" goes through the one-tap remember path (spec 0041, #150)', () => {
    const entry = resolveAction(
      act({ kind: 'set_remembered', target: 'activity', name: 'Bouldern', favorite: false }),
      data({ activities: [remembered] }),
    );
    expect(entry).toMatchObject({
      title: 'Bouldern',
      detail: 'Nicht mehr merken',
      command: { type: 'rememberActivity', activityId: bouldern.id, remembered: false },
    });
    expect(
      resolveAction(
        act({ kind: 'set_remembered', target: 'activity', name: 'Bouldern', favorite: false }),
        data(),
      ).problem,
    ).toBe('Ist nicht gemerkt');
    expect(
      resolveAction(
        act({ kind: 'set_remembered', target: 'activity', name: 'Kino', favorite: true }),
        data(),
      ).problem,
    ).toBe('Die Aktivität gibt es nicht');
  });

  it('the heart of an activity: already a favourite is a reason', () => {
    expect(
      resolveAction(
        act({ kind: 'set_favorite', target: 'activity', name: 'Bouldern' }),
        data({ activities: [{ ...bouldern, favoriteOf: ['m-enrico'] }] }),
      ).problem,
    ).toBe('Ist schon Favorit');
  });

  it('"Mit KI ausarbeiten" only for an unfinished recipe; it starts the flow of spec 0061', () => {
    const dal = { ...mangoCurry, id: 'r-dal', title: 'Linsen-Dal', ingredients: [], steps: [] };
    expect(
      resolveAction(act({ kind: 'work_out', name: 'Linsen-Dal' }), data({ recipes: [dal] })),
    ).toMatchObject({
      title: 'Linsen-Dal',
      detail: 'Mit KI ausarbeiten',
      command: { type: 'workOut', recipeId: 'r-dal' },
    });
    expect(resolveAction(act({ kind: 'work_out', name: mangoCurry.title }), data()).problem).toBe(
      'Ist schon ausgearbeitet',
    );
    expect(resolveAction(act({ kind: 'work_out', name: 'Pho' }), data()).problem).toBe(
      'Das Rezept gibt es nicht',
    );
    expect(isWorkOut({ type: 'workOut', recipeId: 'r-dal' })).toBe(true);
    expect(isWorkOut({ type: 'addToList', text: 'Milch' })).toBe(false);
  });
});

describe('the Tageszeit of a plan line (spec 0069, REQ-030)', () => {
  const plan = (slot: string, date = '2026-12-02') =>
    act({ kind: 'plan', target: 'recipe', name: 'Mango-Curry', date, slot });

  it('AC-085: an obvious synonym of the household’s slot plans into it', () => {
    const entry = resolveAction(plan('Mittag'), data());
    expect(entry.problem).toBeUndefined();
    expect(entry.detail).toBe('Mi 2.12. · Mittagessen');
    expect(entry.command).toMatchObject({ type: 'plan', slotId: 'slot-mittag' });
    expect(resolveAction(plan('Abendbrot'), data()).command).toMatchObject({
      slotId: 'slot-abend',
    });
  });

  it('AC-089: the day reads the same in every line, also tomorrow and today', () => {
    const lines = ['2026-11-27', '2026-11-28', '2026-11-29'].map(
      (date) => resolveAction(plan('Abendessen', date), data()).detail,
    );
    expect(lines).toEqual([
      'Fr 27.11. · Abendessen',
      'Sa 28.11. · Abendessen',
      'So 29.11. · Abendessen',
    ]);
    expect(
      resolveAction(
        act({ kind: 'remove_plan_entry', name: mangoCurry.title, date: '2026-11-28' }),
        data({ planEntries: [{ ...curryWednesday, date: '2026-11-28' }] }),
      ).detail,
    ).toBe('Sa 28.11. · aus dem Kalender nehmen');
  });
});

describe('undoAll (spec 0204, AC-005; spec 0209, REQ-009, C13-04)', () => {
  it('AC-005: the card changes only when the undo took something back', () => {
    const changed: string[] = [];
    expect(
      undoAll(
        () => false,
        () => changed.push('card'),
      ),
    ).toBe(false);
    expect(changed).toEqual([]);
    expect(undoAll(undefined, () => changed.push('card'))).toBe(false);
    expect(changed).toEqual([]);
    expect(
      undoAll(
        () => true,
        () => changed.push('card'),
      ),
    ).toBe(true);
    expect(changed).toEqual(['card']);
  });

  it('AC-005: an undo that throws changes nothing on the card and passes the error on', () => {
    const changed: string[] = [];
    expect(() =>
      undoAll(
        () => {
          throw new Error('offline');
        },
        () => changed.push('card'),
      ),
    ).toThrow('offline');
    expect(changed).toEqual([]);
  });
});

// Spec 0216 (K15-01): a card of a chat from "Verlauf" is read against today's data; it never says
// „Keine Änderung“ for what was applied, and shows the tiles the live card showed.
describe('spec 0216: a card from "Verlauf"', () => {
  const move = act({
    kind: 'change_entry',
    entity: 'calendar',
    id: curryWednesday.id,
    name: 'Mango-Curry',
    fields: [{ field: 'date', value: '2026-12-04' }],
  });

  it('AC-005: an applied change „Steht so in der App“', () => {
    const applied = data({ planEntries: [{ ...curryWednesday, date: '2026-12-04' }] });
    const entry = resolveAction(move, applied);
    expect(entry.detail).toBe('Keine Änderung');
    expect(loadedEntryDetail(entry)).toBe('Steht so in der App');
    expect(standsSo(entry)).toBe(true);
  });

  it('AC-006: a change that is not so (any more) is „Vorgeschlagen: …“, without a recipe tile', () => {
    const now = data({ planEntries: [curryWednesday] });
    expect(loadedEntryDetail(resolveAction(move, now))).toMatch(/^Vorgeschlagen: Tag: Fr 4\.12\./);
    expect(loadedEntityRefs([move], now)).toEqual([]);
  });

  it('AC-007: a plan line keeps the tile of its recipe; a recipe change its recipe', () => {
    const plan = act({
      kind: 'plan',
      target: 'recipe',
      name: 'Mango-Curry',
      date: '2026-12-02',
      slot: 'Abendessen',
    });
    const now = data();
    expect(loadedEntryDetail(resolveAction(plan, now))).toMatch(/^Vorgeschlagen: /);
    expect(loadedEntityRefs([plan], now)).toEqual([{ kind: 'recipe', id: mangoCurry.id }]);
    const recipe = act({
      kind: 'change_entry',
      entity: 'recipe',
      id: mangoCurry.id,
      name: 'Mango-Curry',
      fields: [{ field: 'total_minutes', value: '25' }],
    });
    expect(loadedEntityRefs([recipe, recipe], now)).toEqual([
      { kind: 'recipe', id: mangoCurry.id },
    ]);
  });

  it('no tile for list, chore, delete and other entities, even when a recipe has the name', () => {
    const named = { ...mangoCurry, id: 'r-bad', title: 'Bad putzen' };
    const now = data({ recipes: [mangoCurry, named] });
    expect(
      loadedEntityRefs(
        [
          act({ kind: 'add_to_list', name: 'Mango-Curry' }),
          act({ kind: 'chore_done', name: 'Bad putzen' }),
          act({ kind: 'change_entry', entity: 'chore', id: bad.id, name: 'Bad putzen' }),
          act({ kind: 'remove_plan_entry', name: 'Mango-Curry' }),
        ],
        now,
      ),
    ).toEqual([]);
  });
});
