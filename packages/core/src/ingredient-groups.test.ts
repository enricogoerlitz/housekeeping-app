import { describe, expect, it } from 'vitest';

import {
  copiedGroupPaths,
  fitGroupPath,
  groupCount,
  groupIngredients,
  groupName,
  groupPath,
  groupProblem,
  groupSuggestions,
  ingredientSections,
  isGroupFolded,
  parseFoldedGroups,
  toggleFoldedGroup,
} from './ingredient-groups';

const row = (id: string, group?: string) => ({ id, group });

describe('groupIngredients', () => {
  it('AC-013: ingredients without group first without heading, then each group', () => {
    expect(
      groupIngredients([
        row('linsen'),
        row('zwiebeln'),
        row('butter', 'Béchamel'),
        row('mehl', 'Béchamel'),
        row('milch', 'Béchamel'),
      ]),
    ).toEqual([
      { items: [row('linsen'), row('zwiebeln')] },
      {
        group: 'Béchamel',
        items: [row('butter', 'Béchamel'), row('mehl', 'Béchamel'), row('milch', 'Béchamel')],
      },
    ]);
  });

  it('AC-014: the same name in other case or with spaces is one group, written as first', () => {
    expect(
      groupIngredients([row('butter', 'Béchamel'), row('salz'), row('milch', 'béchamel ')]),
    ).toEqual([
      { items: [row('salz')] },
      { group: 'Béchamel', items: [row('butter', 'Béchamel'), row('milch', 'béchamel ')] },
    ]);
  });

  it('keeps groups in the order of their first ingredient; a blank group is no group', () => {
    expect(
      groupIngredients([row('a', 'Teig'), row('b', 'Füllung'), row('c', '  '), row('d', 'teig')]),
    ).toEqual([
      { items: [row('c', '  ')] },
      { group: 'Teig', items: [row('a', 'Teig'), row('d', 'teig')] },
      { group: 'Füllung', items: [row('b', 'Füllung')] },
    ]);
  });

  it('gives no part without ingredients', () => {
    expect(groupIngredients([])).toEqual([]);
    expect(groupIngredients([row('a', 'Teig')])).toEqual([
      { group: 'Teig', items: [row('a', 'Teig')] },
    ]);
  });
});

describe('groupSuggestions and groupProblem', () => {
  it('AC-006: the groups of the recipe, each once, as first written', () => {
    expect(
      groupSuggestions([row('a', 'Béchamel'), row('b'), row('c', 'béchamel'), row('d', 'Teig')]),
    ).toEqual(['Béchamel', 'Teig']);
  });

  it('REQ-004: a group has at most 60 characters', () => {
    expect(groupProblem('x'.repeat(60))).toBeUndefined();
    expect(groupProblem(` ${'x'.repeat(60)} `)).toBeUndefined();
    expect(groupProblem('x'.repeat(61))).toBe('Höchstens 60 Zeichen');
  });
});

describe('ingredientSections (Nachklick 27.11., N-01)', () => {
  const line = (id: string, variantId?: string, group?: string) => ({ id, variantId, group });
  const variants = [
    { id: 'v-orig', name: 'Original' },
    { id: 'v-vegan', name: 'Vegan' },
  ];

  it('N-01: without variants one part without heading, split by group like the recipe page', () => {
    expect(ingredientSections([line('salz'), line('butter', undefined, 'Béchamel')], [])).toEqual([
      {
        groups: [
          { items: [line('salz')] },
          { group: 'Béchamel', items: [line('butter', undefined, 'Béchamel')] },
        ],
      },
    ]);
  });

  it('N-01: with variants „Alle Varianten“ first, then each variant in its order; empty parts are left out', () => {
    const rows = [
      line('tofu', 'v-vegan'),
      line('tomaten'),
      line('eier', 'v-orig'),
      line('feta', 'v-orig', 'Topping'),
    ];
    expect(ingredientSections(rows, [...variants, { id: 'v-leer', name: 'Leer' }])).toEqual([
      { title: 'Alle Varianten', groups: [{ items: [line('tomaten')] }] },
      {
        variantId: 'v-orig',
        title: 'Original',
        groups: [
          { items: [line('eier', 'v-orig')] },
          { group: 'Topping', items: [line('feta', 'v-orig', 'Topping')] },
        ],
      },
      { variantId: 'v-vegan', title: 'Vegan', groups: [{ items: [line('tofu', 'v-vegan')] }] },
    ]);
  });

  it('a row of a variant that is gone counts for all variants; a variant without name reads so', () => {
    expect(
      ingredientSections([line('salz', 'v-weg'), line('tofu', 'v-x')], [{ id: 'v-x', name: ' ' }]),
    ).toEqual([
      { title: 'Alle Varianten', groups: [{ items: [line('salz', 'v-weg')] }] },
      { variantId: 'v-x', title: 'Ohne Namen', groups: [{ items: [line('tofu', 'v-x')] }] },
    ]);
  });
});

describe('subgroups by path (spec 0077)', () => {
  it('REQ-001: spaces around „/“ do not count, empty parts fall away', () => {
    expect(groupPath(' Desserts / Waffeln ')).toBe('Desserts/Waffeln');
    expect(groupPath('/Desserts//Waffeln/')).toBe('Desserts/Waffeln');
    expect(groupPath(' / ')).toBe('');
    expect(groupPath(undefined)).toBe('');
    expect(groupName('Desserts/Joghurt/Frozen')).toBe('Frozen');
  });

  it('AC-001: one group „Desserts“ with its ingredients and the subgroups „Waffeln“ and „Kuchen“', () => {
    const rows = [
      row('mehl', 'Desserts/Waffeln'),
      row('eier', 'desserts / Kuchen'),
      row('sahne', 'Desserts'),
      row('zucker', 'Desserts/waffeln'),
    ];
    const [group, ...others] = groupIngredients(rows);
    expect(others).toEqual([]);
    expect(group).toEqual({
      group: 'Desserts',
      items: [rows[2]],
      subgroups: [
        { group: 'Desserts/Waffeln', items: [rows[0], rows[3]] },
        { group: 'Desserts/Kuchen', items: [rows[1]] },
      ],
    });
  });

  it('AC-001: a third level; a parent without own ingredients is there too', () => {
    expect(groupIngredients([row('joghurt', 'Desserts/Joghurt/Frozen'), row('salz')])).toEqual([
      { items: [row('salz')] },
      {
        group: 'Desserts',
        items: [],
        subgroups: [
          {
            group: 'Desserts/Joghurt',
            items: [],
            subgroups: [
              {
                group: 'Desserts/Joghurt/Frozen',
                items: [row('joghurt', 'Desserts/Joghurt/Frozen')],
              },
            ],
          },
        ],
      },
    ]);
  });

  it('a stored path deeper than three levels shows its rest as the third level', () => {
    const [group] = groupIngredients([row('x', 'a/b/c/d')]);
    expect(group?.subgroups?.[0]?.subgroups).toEqual([
      { group: 'a/b/c/d', items: [row('x', 'a/b/c/d')] },
    ]);
    expect(groupName('a/b/c/d')).toBe('c/d');
  });

  it('AC-002: more than three levels or 60 characters in the whole path name the limit', () => {
    expect(groupProblem('a/b/c')).toBeUndefined();
    expect(groupProblem('a / b // c /')).toBeUndefined();
    expect(groupProblem('a/b/c/d')).toBe('Höchstens drei Ebenen, getrennt mit „/“');
    expect(groupProblem(`${'x'.repeat(30)}/${'y'.repeat(29)}`)).toBeUndefined();
    expect(groupProblem(`${'x'.repeat(30)}/${'y'.repeat(30)}`)).toBe('Höchstens 60 Zeichen');
  });

  it('AC-003: „Salz/Pfeffer“ of an old recipe is „Pfeffer“ below „Salz“', () => {
    expect(groupIngredients([row('salz', 'Salz/Pfeffer')])).toEqual([
      {
        group: 'Salz',
        items: [],
        subgroups: [{ group: 'Salz/Pfeffer', items: [row('salz', 'Salz/Pfeffer')] }],
      },
    ]);
  });

  it('REQ-001: suggestions name every level, parents first', () => {
    expect(groupSuggestions([row('a', 'Desserts/Waffeln'), row('b', 'Teig')])).toEqual([
      'Desserts',
      'Desserts/Waffeln',
      'Teig',
    ]);
  });

  it('AC-004: the count of a group is that of all its levels', () => {
    const [group] = groupIngredients([
      row('a', 'Desserts'),
      row('b', 'Desserts/Waffeln'),
      row('c', 'Desserts/Kuchen/Boden'),
    ]);
    expect(group && groupCount(group)).toBe(3);
  });

  it('AC-004: folded groups are kept per recipe, in any spelling; all open leaves nothing behind', () => {
    let folded = toggleFoldedGroup({}, 'rec-1', 'Desserts');
    expect(isGroupFolded(folded, 'rec-1', 'desserts ')).toBe(true);
    expect(isGroupFolded(folded, 'rec-1', 'Desserts/Waffeln')).toBe(false);
    expect(isGroupFolded(folded, 'rec-2', 'Desserts')).toBe(false);
    expect(parseFoldedGroups(JSON.parse(JSON.stringify(folded)))).toEqual(folded);
    folded = toggleFoldedGroup(folded, 'rec-1', 'DESSERTS');
    expect(folded).toEqual({});
  });

  it('AC-004: broken stored values mean that everything is open', () => {
    expect(parseFoldedGroups(undefined)).toEqual({});
    expect(parseFoldedGroups(['x'])).toEqual({});
    expect(parseFoldedGroups({ a: 'x', b: [1, 'teig'], c: [] })).toEqual({ b: ['teig'] });
  });
});

describe('paths of other sources (spec 0077)', () => {
  it('AC-010: a path from the AI is brought within the limits', () => {
    expect(fitGroupPath('Beilage / Kartoffelsalat')).toBe('Beilage/Kartoffelsalat');
    expect(fitGroupPath('a/b/c/d')).toBe('a/b/c – d');
    expect(fitGroupPath('x'.repeat(70))).toBe(`${'x'.repeat(59)}…`);
  });

  it('AC-009: the recipe name is the top group, the groups of the source stand below it', () => {
    expect(copiedGroupPaths('Waffeln', ['Teig', 'Topping', undefined])).toEqual([
      'Waffeln/Teig',
      'Waffeln/Topping',
      'Waffeln',
    ]);
  });

  it('REQ-004: „/“ in the recipe name becomes „–“; the lowest levels are joined', () => {
    expect(copiedGroupPaths('Süß/Sauer', ['Teig'])).toEqual(['Süß–Sauer/Teig']);
    expect(copiedGroupPaths('Süß / Sauer', [''])).toEqual(['Süß – Sauer']);
    expect(copiedGroupPaths('Menü', ['a/b/c', 'a/b'])).toEqual(['Menü/a/b – c', 'Menü/a/b']);
  });

  it('REQ-004: a long recipe name is cut, the same for every group', () => {
    const paths = copiedGroupPaths('W'.repeat(80), ['Teig', 'Für das Topping']);
    const [first, second] = paths;
    expect(first?.split('/')[0]).toBe(second?.split('/')[0]);
    expect(second).toHaveLength(60);
    expect(second?.endsWith('…/Für das Topping')).toBe(true);
    for (const path of paths) expect(groupProblem(path)).toBeUndefined();
  });

  it('REQ-004: a source group as long as allowed never takes the recipe name away', () => {
    const [path] = copiedGroupPaths('Waffeln mit heißen Kirschen und Sahne', ['T'.repeat(60)]);
    expect(path?.startsWith('Waffeln')).toBe(true);
    expect(groupProblem(path ?? '')).toBeUndefined();
  });
});
