import { describe, expect, it } from 'vitest';

import {
  bringBackItem,
  currentShoppingRun,
  extendShoppingRun,
  finishSummary,
  postponeItem,
  readShoppingRun,
  runProgress,
  shoppingModeGroups,
  ShoppingRunSchema,
  splitLater,
  startShoppingRun,
} from './shopping-mode';
import { articlesById } from './test-fixtures';
import type { Area, Article, Id, ShoppingItem, Store } from './types';

function item(
  partial: Partial<ShoppingItem> & Pick<ShoppingItem, 'id' | 'articleId'>,
): ShoppingItem {
  return { contributions: [], checked: false, createdAt: '2026-11-20T08:00:00.000Z', ...partial };
}

const areas: Area[] = [
  { id: 'area-obst', name: 'Obst & Gemüse', sort: 0 },
  { id: 'area-kuehl', name: 'Kühlregal & Molkerei', sort: 1 },
];
const localArticles: Record<Id, Article> = articlesById;
const rewe: Store = {
  id: 'store-rewe',
  name: 'Rewe Südstadt',
  areaOrder: ['area-kuehl', 'area-obst'],
  hiddenAreaIds: [],
};

const rows = [
  item({ id: 'mango', articleId: 'art-mango', createdAt: '2026-11-20T08:01:00.000Z' }),
  item({ id: 'milch', articleId: 'art-milch', createdAt: '2026-11-20T08:02:00.000Z' }),
  item({ id: 'spuel', articleId: 'art-spuelmittel', createdAt: '2026-11-20T08:03:00.000Z' }),
];
const summary = (groups: ReturnType<typeof shoppingModeGroups>) =>
  groups.map((group) => [group.key, group.items.map((i) => i.id)]);

describe('shoppingModeGroups', () => {
  it('AC-040: groups in the walking order of the chosen store', () => {
    expect(summary(shoppingModeGroups(rows, localArticles, areas, rewe))).toEqual([
      ['area:area-kuehl', ['milch']],
      ['area:area-obst', ['mango']],
      ['none', ['spuel']],
    ]);
  });

  it('AC-043: without a store the areas stand in their own order', () => {
    expect(summary(shoppingModeGroups(rows, localArticles, areas, undefined))).toEqual([
      ['area:area-obst', ['mango']],
      ['area:area-kuehl', ['milch']],
      ['none', ['spuel']],
    ]);
  });

  it('"nicht da" rows go to "Woanders kaufen" at the end, after hidden areas', () => {
    const hidden = { ...rewe, hiddenAreaIds: ['area-obst'] };
    const notHere = rows.map((row) => (row.id === 'milch' ? { ...row, notAvailable: true } : row));
    const groups = shoppingModeGroups(notHere, localArticles, areas, hidden);
    expect(summary(groups)).toEqual([
      ['none', ['spuel']],
      ['elsewhere', ['mango', 'milch']],
    ]);
    expect(groups.at(-1)?.title).toBe('Woanders kaufen');
  });

  it('a checked "nicht da" row in the running window stays under "Woanders kaufen"', () => {
    const checked = [
      item({ id: 'milch', articleId: 'art-milch', checked: true, notAvailable: true }),
    ];
    expect(summary(shoppingModeGroups(checked, localArticles, areas, rewe))).toEqual([
      ['elsewhere', ['milch']],
    ]);
  });

  it('an empty list has no groups', () => {
    expect(shoppingModeGroups([], localArticles, areas, rewe)).toEqual([]);
  });
});

describe('Einkaufsgang (spec 0025, REQ-013)', () => {
  const open = (id: string) => item({ id, articleId: 'art-milch' });
  const done = (id: string) => item({ id, articleId: 'art-milch', checked: true });
  const fifteen = Array.from({ length: 15 }, (_, index) => open(`i-${index}`));
  const lastTime = [done('brot'), done('butter')];

  it('AC-042: starts with what is open; checked items from last time do not count', () => {
    const run = startShoppingRun('h', [...fifteen, ...lastTime]);
    expect(runProgress(run, [...fifteen, ...lastTime])).toMatchObject({ done: 0, total: 15 });
    expect(runProgress(run, [...fifteen, ...lastTime]).inCart).toEqual([]);
  });

  it('AC-042: 3 checked → 3/15; "Butter" added again → open, 3/16', () => {
    const run = startShoppingRun('h', [...fifteen, ...lastTime]);
    const checked = fifteen.map((row, index) => (index < 3 ? { ...row, checked: true } : row));
    expect(runProgress(run, [...checked, ...lastTime])).toMatchObject({ done: 3, total: 15 });
    const withButter = [...checked, done('brot'), open('butter')];
    const extended = extendShoppingRun(run, withButter);
    expect(runProgress(extended, withButter)).toMatchObject({ done: 3, total: 16 });
    expect(runProgress(extended, withButter).inCart.map((row) => row.id)).toEqual([
      'i-0',
      'i-1',
      'i-2',
    ]);
  });

  it('AC-042: extending without anything new keeps the same run', () => {
    const run = startShoppingRun('h', fifteen);
    expect(extendShoppingRun(run, fifteen)).toBe(run);
  });

  it('AC-043: "Fertig" reports this trip only: "3 gekauft · 13 bleiben"', () => {
    const run = startShoppingRun('h', [...fifteen, ...lastTime]);
    const rows = [
      ...fifteen.map((row, index) => (index < 3 ? { ...row, checked: true } : row)),
      done('brot'),
      open('butter'),
    ];
    expect(finishSummary(extendShoppingRun(run, rows), rows)).toEqual({
      bought: 3,
      remaining: 13,
      label: '3 gekauft · 13 bleiben',
    });
  });

  it('AC-044: taking the check out of "Limetten" makes it open again, 2/16', () => {
    const rows = fifteen.map((row, index) => (index < 3 ? { ...row, checked: true } : row));
    const run = extendShoppingRun(startShoppingRun('h', fifteen), [...rows, open('butter')]);
    const unchecked = rows.map((row) => (row.id === 'i-2' ? { ...row, checked: false } : row));
    expect(runProgress(run, [...unchecked, open('butter')])).toMatchObject({ done: 2, total: 16 });
  });

  it('AC-042: a reload reads the stored run of the same household back', () => {
    const stored = JSON.stringify({ householdId: 'h', itemIds: ['i-0', 'i-1'] });
    expect(readShoppingRun(stored, 'h')).toEqual({ householdId: 'h', itemIds: ['i-0', 'i-1'] });
  });

  it('a stored run of another household, broken or missing, is not read back', () => {
    expect(readShoppingRun(JSON.stringify({ householdId: 'x', itemIds: [] }), 'h')).toBeUndefined();
    expect(readShoppingRun('{"householdId":', 'h')).toBeUndefined();
    expect(
      readShoppingRun(JSON.stringify({ householdId: 'h', itemIds: [1] }), 'h'),
    ).toBeUndefined();
    expect(readShoppingRun(null, 'h')).toBeUndefined();
    expect(readShoppingRun('', 'h')).toBeUndefined();
  });

  it('AC-042: the current run is the run extended by what is open now', () => {
    const run = startShoppingRun('h', fifteen);
    expect(currentShoppingRun(run, 'h', fifteen)).toBe(run);
    expect(currentShoppingRun(run, 'h', [...fifteen, open('butter')]).itemIds).toHaveLength(16);
  });

  it('switching the household starts a new run with its open items', () => {
    const run = startShoppingRun('h', fifteen);
    expect(currentShoppingRun(run, 'other', [open('salz'), done('brot')])).toEqual({
      householdId: 'other',
      itemIds: ['salz'],
    });
  });

  it('an item removed meanwhile no longer counts', () => {
    const run = startShoppingRun('h', fifteen);
    expect(runProgress(run, fifteen.slice(1))).toMatchObject({ done: 0, total: 14 });
  });

  it('a stored run is input: parsed, never cast', () => {
    expect(ShoppingRunSchema.safeParse({ householdId: 'h', itemIds: ['a'] }).success).toBe(true);
    expect(ShoppingRunSchema.safeParse({ householdId: 'h', itemIds: 'a' }).success).toBe(false);
  });
});

describe('Ein andermal einkaufen (spec 0102)', () => {
  const open = (id: string) => item({ id, articleId: 'art-milch' });
  const five = ['milch', 'butter', 'brot', 'salz', 'mehl'].map(open);
  const ids = (rows: readonly ShoppingItem[]) => rows.map((row) => row.id);

  it('AC-001: "Milch" leaves the rows of this trip and stays on the list', () => {
    const run = postponeItem(startShoppingRun('h', five), 'milch');
    const { today, later } = splitLater(run, five);
    expect(ids(today)).toEqual(['butter', 'brot', 'salz', 'mehl']);
    expect(ids(later)).toEqual(['milch']);
    expect(five).toHaveLength(5);
  });

  it('AC-001: postponing twice keeps one entry; the run is otherwise unchanged', () => {
    const run = startShoppingRun('h', five);
    const once = postponeItem(run, 'milch');
    expect(postponeItem(once, 'milch')).toBe(once);
    expect(once.itemIds).toEqual(run.itemIds);
    expect(once.laterIds).toEqual(['milch']);
  });

  it('AC-002 / AC-012: bringing "Milch" back puts it into the rows again', () => {
    const run = postponeItem(postponeItem(startShoppingRun('h', five), 'milch'), 'butter');
    const back = bringBackItem(run, 'milch');
    expect(ids(splitLater(back, five).later)).toEqual(['butter']);
    expect(ids(splitLater(back, five).today)).toContain('milch');
    expect(bringBackItem(back, 'gibt-es-nicht')).toBe(back);
  });

  it('AC-005: a postponed item does not count in the progress: 1/5 → 1/4', () => {
    const rows = five.map((row) => (row.id === 'brot' ? { ...row, checked: true } : row));
    const run = startShoppingRun('h', five);
    expect(runProgress(run, rows)).toMatchObject({ done: 1, total: 5 });
    expect(runProgress(postponeItem(run, 'milch'), rows)).toMatchObject({ done: 1, total: 4 });
  });

  it('AC-006: "Fertig" counts a postponed item under "bleiben": "1 gekauft · 4 bleiben"', () => {
    const rows = five.map((row) => (row.id === 'brot' ? { ...row, checked: true } : row));
    const run = postponeItem(startShoppingRun('h', five), 'milch');
    expect(finishSummary(run, rows).label).toBe('1 gekauft · 4 bleiben');
  });

  it('AC-007: a reload reads the postponed items back; an old run without them still reads', () => {
    const run = postponeItem(startShoppingRun('h', five), 'milch');
    expect(readShoppingRun(JSON.stringify(run), 'h')).toEqual(run);
    expect(readShoppingRun(JSON.stringify({ householdId: 'h', itemIds: ['milch'] }), 'h')).toEqual({
      householdId: 'h',
      itemIds: ['milch'],
    });
    expect(
      readShoppingRun(JSON.stringify({ householdId: 'h', itemIds: [], laterIds: [3] }), 'h'),
    ).toBeUndefined();
  });

  it('AC-007: extending the run keeps the postponed items', () => {
    const run = postponeItem(startShoppingRun('h', five), 'milch');
    const extended = extendShoppingRun(run, [...five, open('eier')]);
    expect(extended.laterIds).toEqual(['milch']);
  });

  it('AC-008: a new Einkaufsgang starts without postponed items', () => {
    const run = postponeItem(startShoppingRun('h', five), 'milch');
    expect(splitLater(startShoppingRun('h', five), five).later).toEqual([]);
    expect(currentShoppingRun(run, 'other', five).laterIds).toBeUndefined();
  });

  it('AC-009: checked by Nadja, a postponed item is bought: in the cart and counted', () => {
    const run = postponeItem(startShoppingRun('h', five), 'milch');
    const rows = five.map((row) => (row.id === 'milch' ? { ...row, checked: true } : row));
    expect(ids(splitLater(run, rows).later)).toEqual([]);
    expect(ids(splitLater(run, rows).today)).toContain('milch');
    expect(runProgress(run, rows)).toMatchObject({ done: 1, total: 5 });
    expect(ids(runProgress(run, rows).inCart)).toEqual(['milch']);
  });

  it('AC-010: deleted from the list, a postponed item counts nowhere', () => {
    const run = postponeItem(startShoppingRun('h', five), 'milch');
    const rows = five.filter((row) => row.id !== 'milch');
    expect(splitLater(run, rows).later).toEqual([]);
    expect(finishSummary(run, rows).label).toBe('0 gekauft · 4 bleiben');
  });

  it('AC-011 / AC-013: the postponed items keep their list order; none without postponing', () => {
    const run = postponeItem(postponeItem(startShoppingRun('h', five), 'salz'), 'milch');
    expect(ids(splitLater(run, five).later)).toEqual(['milch', 'salz']);
    expect(splitLater(startShoppingRun('h', five), five)).toEqual({ today: five, later: [] });
  });

  it('AC-014: all open items postponed leaves no rows for today', () => {
    const run = five.reduce((acc, row) => postponeItem(acc, row.id), startShoppingRun('h', five));
    expect(splitLater(run, five).today).toEqual([]);
    expect(runProgress(run, five)).toMatchObject({ done: 0, total: 0 });
  });
});
