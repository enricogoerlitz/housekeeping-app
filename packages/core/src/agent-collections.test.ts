import { describe, expect, it } from 'vitest';

import {
  preselected,
  recheckAction,
  resolveAction,
  STALE_HINT,
  type ProposalData,
} from './agent-apply';
import { CHANGE_LIMITS, changeProblems, parseChangeEntries } from './agent-changes';
import {
  AGENT_COLLECTION_LIMITS,
  planCollection,
  REMOVES_HINT,
  type CollectionBook,
  type CollectionEntry,
} from './agent-collections';
import { deleteWished, parseProposalArgs, type AgentAction } from './agent-proposals';
import { extraForApp } from './ai-agent';
import { COLLECTION_LIMITS } from './collections';
import type { CollectionRecipe, Recipe } from './types';

// Spec 0165: the agent proposes changes of collections (create, rename, contents, delete); they are
// checked against the household's recipes before a card shows and again before applying.

const SILVESTER = '6f1c0f5e-0000-4000-8000-0000000000a1';
const WEIHNACHTEN = '6f1c0f5e-0000-4000-8000-0000000000a2';
const FONDUE = '6f1c0f5e-0000-4000-8000-0000000000b1';
const RACLETTE = '6f1c0f5e-0000-4000-8000-0000000000b2';
const WAFFELN = '6f1c0f5e-0000-4000-8000-0000000000b3';
const LASAGNE_A = '6f1c0f5e-0000-4000-8000-0000000000b4';
const LASAGNE_B = '6f1c0f5e-0000-4000-8000-0000000000b5';

const recipe = (
  id: string,
  title: string,
  extra: Partial<Recipe> = {},
  kind: Recipe['kind'] = 'recipe',
): Recipe => ({
  id,
  kind,
  title,
  servings: 4,
  ...(kind === 'recipe' ? { course: 'main' as const } : {}),
  tags: [],
  variants: [],
  ingredients: [],
  steps: [],
  favoriteOf: [],
  ratings: {},
  cookedCount: 0,
  createdAt: '2026-11-01T10:00:00Z',
  links: [],
  videos: [],
  photos: [],
  ...extra,
});

const recipes: Recipe[] = [
  recipe(SILVESTER, 'Silvester', {}, 'collection'),
  recipe(WEIHNACHTEN, 'Weihnachten', {}, 'collection'),
  recipe(FONDUE, 'Fondue', {
    variants: [
      { id: 'v-klassisch', name: 'Klassisch', isDefault: true },
      { id: 'v-veggie', name: 'Vegetarisch', isDefault: false },
    ],
  }),
  recipe(RACLETTE, 'Raclette'),
  recipe(WAFFELN, 'Raclette-Waffeln'),
  recipe(LASAGNE_A, 'Lasagne'),
  recipe(LASAGNE_B, 'Lasagne'),
];
const row = (
  id: string,
  recipeId: string,
  sort: number,
  extra: Partial<CollectionRecipe> = {},
) => ({
  id,
  collectionId: SILVESTER,
  recipeId,
  sort,
  ...extra,
});
const contents: CollectionRecipe[] = [
  row('r1', FONDUE, 0, { servings: 4 }),
  row('r2', RACLETTE, 1),
];
const book: CollectionBook = { recipes, collectionRecipes: contents };

const entry = (
  fields: [string, string][],
  extra: Partial<CollectionEntry> = {},
): CollectionEntry => ({
  kind: 'change_entry',
  id: SILVESTER,
  name: 'Silvester',
  fields: fields.map(([field, value]) => ({ field, value })),
  ...extra,
});
const action = (fields: [string, string][], extra: Partial<AgentAction> = {}): AgentAction => ({
  kind: 'change_entry',
  entity: 'collection',
  id: SILVESTER,
  name: 'Silvester',
  fields: fields.map(([field, value]) => ({ field, value })),
  ...extra,
});

const data: ProposalData = {
  today: '2026-12-20',
  memberId: 'enrico',
  members: [{ id: 'enrico', name: 'Enrico' }],
  mealSlots: [],
  articles: [],
  items: [],
  chores: [],
  recipes,
  restaurants: [],
  activities: [],
  planEntries: [],
  recurringItems: [],
  areas: [],
  activityKinds: [],
  trips: [],
  collectionRecipes: contents,
};

const order = (plan: ReturnType<typeof planCollection>) =>
  plan.change?.contents?.map((content) => content.recipeId);

describe('spec 0165: what propose_changes takes for a collection', () => {
  it('AC-002: a new collection is creatable even where nothing else is; its recipes keep their order', () => {
    const { entries, refused, invalid } = parseChangeEntries(
      {
        mode: 'create',
        entity: 'collection',
        entries: [
          {
            id: null,
            name: 'Weihnachten 2026',
            fields: [
              { field: 'servings', value: '6' },
              { field: 'add_recipe', value: ' Gans ' },
              { field: 'add_recipe', value: 'Rotkohl =1' },
            ],
          },
        ],
      },
      { allowCreate: false },
    );
    expect(invalid).toBeUndefined();
    expect(refused).toEqual([]);
    expect(entries).toEqual([
      {
        kind: 'create_entry',
        entity: 'collection',
        name: 'Weihnachten 2026',
        fields: [
          { field: 'servings', value: '6' },
          { field: 'add_recipe', value: 'Gans' },
          { field: 'add_recipe', value: 'Rotkohl = 1' },
        ],
      },
    ]);
    expect(
      parseChangeEntries({ mode: 'create', entity: 'chore', entries: [] }, { allowCreate: false })
        .invalid,
    ).toBe('not_creatable');
  });

  it('AC-005 – AC-009: each content field as the app takes it, a wrong one stays with why', () => {
    const { entries } = parseChangeEntries({
      mode: 'change',
      entity: 'collection',
      entries: [
        {
          id: SILVESTER,
          name: 'Silvester',
          fields: [
            { field: 'remove_recipe', value: 'Fondue' },
            { field: 'move_recipe', value: 'Raclette = 1' },
            { field: 'recipe_servings', value: 'Fondue =' },
            { field: 'recipe_variant', value: 'Fondue = Vegetarisch' },
            { field: 'move_recipe', value: 'Raclette' },
            { field: 'recipe_servings', value: 'Fondue = 0' },
            { field: 'add_recipe', value: 'Fondue = 51' },
          ],
        },
      ],
    });
    expect(entries[0]?.fields).toEqual([
      { field: 'remove_recipe', value: 'Fondue' },
      { field: 'move_recipe', value: 'Raclette = 1' },
      { field: 'recipe_servings', value: 'Fondue =' },
      { field: 'recipe_variant', value: 'Fondue = Vegetarisch' },
      { field: 'move_recipe', value: 'Raclette', problem: 'Rezept und Platz: „Fondue = 1“' },
      {
        field: 'recipe_servings',
        value: 'Fondue = 0',
        problem: 'Rezept und Portionen: „Fondue = 4“, leer = wie die Sammlung',
      },
      {
        field: 'add_recipe',
        value: 'Fondue = 51',
        problem: 'Rezept und Platz: „Fondue“ oder „Fondue = 2“',
      },
    ]);
  });

  it(`decision 8: up to ${CHANGE_LIMITS.collectionFields} fields per collection, ${CHANGE_LIMITS.fields} elsewhere`, () => {
    const many = Array.from({ length: CHANGE_LIMITS.collectionFields + 1 }, (_, n) => ({
      field: 'add_recipe',
      value: `Rezept ${n}`,
    }));
    const result = parseChangeEntries({
      mode: 'change',
      entity: 'collection',
      entries: [{ id: SILVESTER, name: 'Silvester', fields: many }],
    });
    expect(result.entries[0]?.fields).toHaveLength(CHANGE_LIMITS.collectionFields);
    expect(changeProblems('collection', result.entries, result.refused)[0]?.problem).toBe(
      `mehr als ${CHANGE_LIMITS.collectionFields} Felder`,
    );
  });

  it('the limits are those of the collection page', () => {
    expect(AGENT_COLLECTION_LIMITS).toEqual(COLLECTION_LIMITS);
  });
});

describe('spec 0165: a collection change in the household', () => {
  it('AC-004: title and portions, each as a line with the value before', () => {
    const plan = planCollection(
      entry([
        ['title', 'Silvester 2026'],
        ['servings', '8'],
      ]),
      book,
    );
    expect(plan.problems).toEqual([]);
    expect(plan.lines).toEqual(['Titel: Silvester 2026 statt Silvester', 'Portionen: 8 statt 4']);
    expect(plan.change).toEqual({ title: 'Silvester 2026', servings: 8 });
  });

  it('AC-005: a recipe goes in at the end, by title or by id', () => {
    const plan = planCollection(entry([['add_recipe', 'raclette-waffeln']]), book);
    expect(plan.lines).toEqual(['+ Raclette-Waffeln']);
    expect(order(plan)).toEqual([FONDUE, RACLETTE, WAFFELN]);
    // The portions of a row stay with it.
    expect(plan.change?.contents?.[0]).toEqual({ recipeId: FONDUE, servings: 4 });
    expect(order(planCollection(entry([['add_recipe', WAFFELN]]), book))).toEqual([
      FONDUE,
      RACLETTE,
      WAFFELN,
    ]);
  });

  it('AC-006: a recipe goes in at a place', () => {
    const plan = planCollection(entry([['add_recipe', 'Raclette-Waffeln = 1']]), book);
    expect(plan.lines).toEqual(['+ Raclette-Waffeln (Platz 1)']);
    expect(order(plan)).toEqual([WAFFELN, FONDUE, RACLETTE]);
  });

  it('AC-007: a recipe comes out; the recipe itself is not touched', () => {
    const plan = planCollection(entry([['remove_recipe', 'Fondue']]), book);
    expect(plan.lines).toEqual(['– Fondue']);
    expect(order(plan)).toEqual([RACLETTE]);
  });

  it('AC-008: moving says "neu sortiert" once', () => {
    const plan = planCollection(
      entry([
        ['move_recipe', 'Raclette = 1'],
        ['move_recipe', 'Fondue = 1'],
        ['move_recipe', 'Raclette = 1'],
      ]),
      book,
    );
    expect(plan.lines).toEqual(['neu sortiert']);
    expect(order(plan)).toEqual([RACLETTE, FONDUE]);
  });

  it('AC-009: portions and variant of a contained recipe; empty means the collection’s and the default', () => {
    const plan = planCollection(
      entry([
        ['recipe_servings', 'Fondue = 6'],
        ['recipe_variant', 'Fondue = vegetarisch'],
        ['recipe_servings', 'Raclette = 2'],
      ]),
      book,
    );
    expect(plan.lines).toEqual([
      'Fondue: 6 Portionen',
      'Fondue: Variante Vegetarisch',
      'Raclette: 2 Portionen',
    ]);
    expect(plan.change?.contents).toEqual([
      { recipeId: FONDUE, servings: 6, variantId: 'v-veggie' },
      { recipeId: RACLETTE, servings: 2 },
    ]);
    const back = planCollection(
      entry([
        ['recipe_servings', 'Fondue ='],
        ['recipe_variant', 'Fondue ='],
      ]),
      book,
    );
    expect(back.lines).toEqual(['Fondue: Portionen wie die Sammlung']);
    expect(back.change?.contents?.[0]).toEqual({ recipeId: FONDUE });
  });

  it('AC-010: an unknown recipe is a problem with similar titles', () => {
    const plan = planCollection(entry([['add_recipe', 'Raclette Waffeln']]), book);
    expect(plan.problems).toEqual([
      {
        index: 0,
        field: 'add_recipe',
        value: 'Raclette Waffeln',
        problem: 'Rezept „Raclette Waffeln“ gibt es nicht',
        fix: 'Gemeint ist vielleicht: Raclette, Raclette-Waffeln. Nimm genau diesen Titel oder die id; frag sonst die Person.',
      },
    ]);
    expect(plan.change).toBeUndefined();
  });

  it('AC-011: a collection never goes into a collection, not even itself', () => {
    for (const value of ['Weihnachten', SILVESTER])
      expect(planCollection(entry([['add_recipe', value]]), book).problems[0]?.problem).toBe(
        `„${value === SILVESTER ? 'Silvester' : 'Weihnachten'}“ ist eine Sammlung – eine Sammlung enthält nur Rezepte`,
      );
  });

  it('AC-012: a recipe already in it is skipped with a note; with nothing else it is "Ist schon so"', () => {
    const plan = planCollection(
      entry([
        ['add_recipe', 'Fondue'],
        ['add_recipe', 'Raclette-Waffeln'],
      ]),
      book,
    );
    expect(plan.lines).toEqual(['+ Raclette-Waffeln']);
    expect(plan.notes).toEqual(['Fondue ist schon drin']);
    expect(order(plan)).toEqual([FONDUE, RACLETTE, WAFFELN]);
    const only = planCollection(entry([['add_recipe', 'Fondue']]), book);
    expect(only.change).toBeUndefined();
    expect(only.problem).toBe('Ist schon so');
  });

  it('AC-013: more than 50 recipes is a problem', () => {
    const full: CollectionBook = {
      recipes: [
        ...recipes,
        ...Array.from({ length: 51 }, (_, n) =>
          recipe(`6f1c0f5e-0000-4000-8000-1${String(n).padStart(11, '0')}`, `Gericht ${n}`),
        ),
      ],
      collectionRecipes: Array.from({ length: 49 }, (_, n) =>
        row(`x${n}`, `6f1c0f5e-0000-4000-8000-1${String(n).padStart(11, '0')}`, n),
      ),
    };
    const plan = planCollection(
      entry([
        ['add_recipe', 'Gericht 49'],
        ['add_recipe', 'Gericht 50'],
      ]),
      full,
    );
    expect(plan.problems.map((problem) => problem.problem)).toEqual([
      'Höchstens 50 Rezepte je Sammlung',
    ]);
    expect(plan.problems[0]?.fix).toBe(
      'Sie hat schon 49 Rezepte: höchstens 1 dazu, oder erst welche entfernen.',
    );
  });

  it('AC-014: more than 20 removals at once is a problem', () => {
    const many: CollectionBook = {
      recipes: [
        ...recipes,
        ...Array.from({ length: 25 }, (_, n) =>
          recipe(`6f1c0f5e-0000-4000-8000-2${String(n).padStart(11, '0')}`, `Gericht ${n}`),
        ),
      ],
      collectionRecipes: Array.from({ length: 25 }, (_, n) =>
        row(`y${n}`, `6f1c0f5e-0000-4000-8000-2${String(n).padStart(11, '0')}`, n),
      ),
    };
    const plan = planCollection(
      entry(Array.from({ length: 21 }, (_, n) => ['remove_recipe', `Gericht ${n}`])),
      many,
    );
    expect(plan.problems).toEqual([
      expect.objectContaining({
        field: 'remove_recipe',
        problem: 'Höchstens 20 Rezepte auf einmal entfernen',
        fix: 'Höchstens 20 remove_recipe je Eintrag; den Rest schlägst du nach dem Übernehmen in einer zweiten Karte vor.',
      }),
    ]);
  });

  it('AC-015: an id that is no collection of this household finds nothing', () => {
    for (const id of [FONDUE, '6f1c0f5e-0000-4000-8000-0000000000ff']) {
      const plan = planCollection(entry([['add_recipe', 'Raclette']], { id, name: 'X' }), book);
      expect(plan.problem).toBe('Die Sammlung gibt es nicht');
      expect(plan.problemFix).toContain('list_recipes');
    }
    // A digit missed: the only collection of exactly this name (as for other changes).
    const near = planCollection(
      entry([['add_recipe', 'Raclette-Waffeln']], { id: '6f1c0f5e-0000-4000-8000-0000000000ff' }),
      book,
    );
    expect(near.problem).toBeUndefined();
    expect(near.collection?.id).toBe(SILVESTER);
  });

  it('AC-016: what is not in it cannot come out, move or change', () => {
    const plan = planCollection(
      entry([
        ['remove_recipe', 'Raclette-Waffeln'],
        ['move_recipe', 'Lasagne = 1'],
        ['recipe_variant', 'Fondue = Vegan'],
      ]),
      book,
    );
    expect(plan.problems.map(({ problem }) => problem)).toEqual([
      '„Raclette-Waffeln“ ist nicht in der Sammlung',
      '„Lasagne“ ist nicht in der Sammlung',
      '„Fondue“ hat keine Variante „Vegan“',
    ]);
    expect(plan.problems[2]?.fix).toBe(
      'Varianten: Klassisch, Vegetarisch; leer nach = ist Standard',
    );
  });

  it('decision 9: two recipes of one title need the id', () => {
    const plan = planCollection(entry([['add_recipe', 'Lasagne']]), book);
    expect(plan.problems[0]?.problem).toBe('„Lasagne“ gibt es mehrmals');
    expect(order(planCollection(entry([['add_recipe', LASAGNE_B]]), book))).toEqual([
      FONDUE,
      RACLETTE,
      LASAGNE_B,
    ]);
  });

  it('AC-002, AC-003: a new collection with its recipes; one of that name exists already', () => {
    const plan = planCollection(
      entry(
        [
          ['servings', '6'],
          ['add_recipe', 'Raclette'],
          ['add_recipe', 'Fondue = 1'],
        ],
        { kind: 'create_entry', id: undefined, name: 'Neujahr' },
      ),
      book,
    );
    expect(plan.problems).toEqual([]);
    expect(plan.lines).toEqual(['Portionen: 6', '+ Raclette', '+ Fondue (Platz 1)']);
    expect(plan.change).toEqual({
      title: 'Neujahr',
      servings: 6,
      contents: [{ recipeId: FONDUE }, { recipeId: RACLETTE }],
    });
    const twice = planCollection(
      entry([], { kind: 'create_entry', id: undefined, name: 'silvester' }),
      book,
    );
    expect(twice.problem).toBe('Eine Sammlung „Silvester“ habt ihr schon');
    expect(twice.problemFix).toBe(
      `Nicht neu anlegen: ändere „Silvester“ (id ${SILVESTER}) mit mode change.`,
    );
  });
});

describe('spec 0165: the card line and its command', () => {
  it('AC-005, AC-007, AC-008: the line names the collection and lists its changes', () => {
    const entry = resolveAction(
      action([
        ['add_recipe', 'Raclette-Waffeln'],
        ['remove_recipe', 'Fondue'],
        ['move_recipe', 'Raclette-Waffeln = 1'],
        ['add_recipe', 'Raclette'],
      ]),
      data,
    );
    expect(entry.title).toBe('Silvester');
    expect(entry.detail).toBe(
      '+ Raclette-Waffeln\n– Fondue\nneu sortiert\nRaclette ist schon drin',
    );
    // Security check 0165 (finding 1): a line that takes recipes out is never ticked at first.
    expect(entry.destructive).toBe(true);
    expect(entry.hint).toBe(REMOVES_HINT);
    expect(preselected(action([]), entry, true)).toBe(false);
    const adding = resolveAction(action([['add_recipe', 'Raclette-Waffeln']]), data);
    expect(adding.destructive).toBe(false);
    expect(preselected(action([]), adding, true)).toBe(true);
    expect(entry.problem).toBeUndefined();
    expect(entry.command).toEqual({
      type: 'change',
      entity: 'collection',
      id: SILVESTER,
      patch: { contents: [{ recipeId: WAFFELN }, { recipeId: RACLETTE }] },
    });
  });

  it('AC-002: a new collection is "Neue Sammlung" and a command without id', () => {
    const entry = resolveAction(
      action([['add_recipe', 'Fondue']], { kind: 'create_entry', id: undefined, name: 'Neujahr' }),
      data,
    );
    expect(entry.title).toBe('Neujahr');
    expect(entry.detail).toBe('Neue Sammlung\n+ Fondue');
    expect(entry.command).toEqual({
      type: 'change',
      entity: 'collection',
      patch: { title: 'Neujahr', contents: [{ recipeId: FONDUE }] },
    });
  });

  it('AC-010: a line with a problem has no command and says why', () => {
    const entry = resolveAction(
      action([
        ['add_recipe', 'Raclette Waffeln'],
        ['add_recipe', 'Weihnachten'],
      ]),
      data,
    );
    expect(entry.command).toBeUndefined();
    expect(entry.problem).toBe('2 Angaben passen nicht');
    expect(resolveAction(action([['add_recipe', 'Weihnachten']]), data).problem).toBe(
      '„Weihnachten“ ist eine Sammlung – eine Sammlung enthält nur Rezepte',
    );
  });

  it('AC-017: a change of the collection on another device makes the line stale', () => {
    const wish = action([['add_recipe', 'Raclette-Waffeln']]);
    const { seen } = resolveAction(wish, data);
    expect(recheckAction(wish, seen, data).result).toBe('ok');
    const moved = {
      ...data,
      collectionRecipes: [row('r1', FONDUE, 1, { servings: 4 }), row('r2', RACLETTE, 0)],
    };
    expect(recheckAction(wish, seen, moved).result).toBe('stale');
    expect(STALE_HINT).toBe('Inzwischen geändert – prüf es und wähl es neu');
  });

  it('AC-020: deleting a collection is its own line; the recipes stay', () => {
    const entry = resolveAction(
      { kind: 'delete_collection', id: SILVESTER, name: 'Silvester' },
      data,
    );
    expect(entry).toMatchObject({
      title: 'Silvester',
      detail: 'Sammlung löschen · Rezepte bleiben',
      destructive: true,
      command: { type: 'deleteCollection', collectionId: SILVESTER },
    });
    // A recipe of that name is no collection.
    expect(resolveAction({ kind: 'delete_collection', name: 'Fondue' }, data).problem).toBe(
      'Diese Sammlung gibt es nicht',
    );
  });
});

describe('spec 0165: deletes and older apps', () => {
  it('AC-020, AC-021: delete_collection only when the person asks for a delete', () => {
    const args = JSON.stringify({
      title: null,
      actions: [
        { kind: 'delete_collection', target: null, id: SILVESTER, name: 'Silvester', date: null },
      ],
      more: null,
    });
    const wished = 'Lösche die Sammlung Silvester';
    expect(deleteWished(wished)).toBe(true);
    expect(
      parseProposalArgs(args, { id: 'c', deletesAllowed: deleteWished(wished) }).proposal.actions,
    ).toEqual([{ kind: 'delete_collection', id: SILVESTER, name: 'Silvester' }]);
    const refused = parseProposalArgs(args, {
      id: 'c',
      deletesAllowed: deleteWished('Was ist in der Sammlung Silvester?'),
    });
    expect(refused.proposal.actions).toEqual([]);
    expect(refused.deletesDropped).toBe(1);
    // In a long message only a sentence at its edge that names where counts.
    const pasted = `Lösch die Sammlung Silvester.\n${'Text '.repeat(100)}`;
    expect(deleteWished(pasted)).toBe(true);
  });

  it('AC-023: an app without `collections` gets the other lines only', () => {
    const recipeChange: AgentAction = {
      kind: 'change_entry',
      entity: 'recipe',
      id: FONDUE,
      name: 'Fondue',
      fields: [{ field: 'servings', value: '6' }],
    };
    const extra = {
      kind: 'proposal' as const,
      proposal: {
        id: 'p',
        actions: [
          action([['add_recipe', 'Raclette']]),
          { kind: 'delete_collection' as const, id: SILVESTER, name: 'Silvester' },
          recipeChange,
        ],
      },
    };
    const app = { full: true, edits: true, drafts: true };
    expect(extraForApp(extra, app)).toEqual({
      ...extra,
      proposal: { ...extra.proposal, actions: [recipeChange] },
    });
    expect(extraForApp(extra, { ...app, collections: true })).toEqual(extra);
    expect(
      extraForApp(
        { kind: 'proposal', proposal: { id: 'p', actions: [action([['add_recipe', 'R']])] } },
        app,
      ),
    ).toBeUndefined();
  });
});
