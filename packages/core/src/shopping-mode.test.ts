import { describe, expect, it } from 'vitest';

import {
  currentShoppingRun,
  endRunPrompt,
  finishEndsRun,
  finishSummary,
  inShoppingRun,
  MAX_RUN_STARTS,
  restartRun,
  runJoinStep,
  runProgress,
  shoppingModeGroups,
  splitLater,
  storeModeHead,
  noteOwnChange,
  noteRows,
  tickMayMiss,
  type RowShift,
} from './shopping-mode';
import { articlesById } from './test-fixtures';
import type { Area, Article, Id, ShoppingItem, ShoppingRun, Store } from './types';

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

// Spec 0108: one Einkaufsgang per household, shared and synced (shopping_runs). Its items are not
// stored: an item belongs to it while open, or when it was checked since the start (checked_at).
// "Ein andermal" is the item's mark of this gang (shopping_items.later_run_id).
const START = '2026-12-10T09:00:00.000Z';
const gang: ShoppingRun = { id: 'run-1', startedAt: START };

describe('Einkaufsgang (spec 0025, REQ-013; spec 0108)', () => {
  const open = (id: string) => item({ id, articleId: 'art-milch' });
  const done = (id: string, checkedAt?: string) =>
    item({ id, articleId: 'art-milch', checked: true, ...(checkedAt ? { checkedAt } : {}) });
  const bought = (row: ShoppingItem, checkedAt = '2026-12-10T09:05:00.000Z') => ({
    ...row,
    checked: true,
    checkedAt,
  });
  const fifteen = Array.from({ length: 15 }, (_, index) => open(`i-${index}`));
  const brot = done('brot', '2026-12-09T18:00:00.000Z');
  const lastTime = [brot, done('butter', '2026-12-09T18:01:00.000Z')];

  it('AC-042: starts with what is open; checked items from last time do not count', () => {
    expect(runProgress(gang, [...fifteen, ...lastTime])).toMatchObject({ done: 0, total: 15 });
    expect(runProgress(gang, [...fifteen, ...lastTime]).inCart).toEqual([]);
  });

  it('AC-042: 3 checked → 3/15; "Butter" added again → open, 3/16', () => {
    const checked = fifteen.map((row, index) => (index < 3 ? bought(row) : row));
    expect(runProgress(gang, [...checked, ...lastTime])).toMatchObject({ done: 3, total: 15 });
    const withButter = [...checked, brot, open('butter')];
    expect(runProgress(gang, withButter)).toMatchObject({ done: 3, total: 16 });
    expect(runProgress(gang, withButter).inCart.map((row) => row.id)).toEqual([
      'i-0',
      'i-1',
      'i-2',
    ]);
  });

  it('AC-043: ending counts this trip as bought: 3 bought, 13 remain', () => {
    const rows = [...fifteen.map((row, index) => (index < 3 ? bought(row) : row)), open('butter')];
    expect(finishSummary(gang, rows)).toEqual({ bought: 3, tidied: 0, remaining: 13 });
  });

  // Spec 0119, REQ-001 (V-02): ending clears every checked item, also older ones (AC-043), so the
  // question names them too; it and the clearing come from the same set.
  const ENDS = 'Der Einkauf endet für alle.';

  it('spec 0119 AC-002: an older checked item is named: "3 gekauft, 1 aus „Erledigt“"', () => {
    const rows = [
      ...fifteen.map((row, index) => (index < 3 ? bought(row) : row)),
      brot,
      open('butter'),
    ];
    expect(finishSummary(gang, rows)).toEqual({ bought: 3, tidied: 1, remaining: 13 });
    expect(endRunPrompt(gang, rows, false)).toEqual({
      clears: true,
      message: `Von der Liste gehen: 3 gekauft, 1 aus „Erledigt“. 13 Posten bleiben. ${ENDS}`,
    });
  });

  it('spec 0119 AC-001: nothing bought, two older ones: "2 aus „Erledigt“ · 14 Posten bleiben"', () => {
    const rows = [...fifteen.slice(1), ...lastTime];
    expect(endRunPrompt(gang, rows, false)).toEqual({
      clears: true,
      message: `Von der Liste gehen: 2 aus „Erledigt“. 14 Posten bleiben. ${ENDS}`,
    });
  });

  it('spec 0119 AC-003: only this trip, one left: "3 gekauft. 1 Posten bleibt."', () => {
    const rows = fifteen.slice(0, 4).map((row, index) => (index < 3 ? bought(row) : row));
    expect(endRunPrompt(gang, rows, false).message).toBe(
      `Von der Liste gehen: 3 gekauft. 1 Posten bleibt. ${ENDS}`,
    );
    expect(endRunPrompt(gang, rows.slice(0, 3), false).message).toBe(
      `Von der Liste gehen: 3 gekauft. ${ENDS}`,
    );
  });

  it('spec 0119 AC-001/AC-002: the question counts exactly the items ending clears', () => {
    const rows = [
      ...fifteen.map((row, index) => (index < 3 ? bought(row) : row)),
      ...lastTime,
      // Checked on this device, not yet at the server: bought in this trip.
      done('offline-check'),
    ];
    const summary = finishSummary(gang, rows);
    expect(summary.bought + summary.tidied).toBe(rows.filter((row) => row.checked).length);
  });

  it('spec 0119 AC-004: nothing checked → nothing is cleared, the question says so', () => {
    expect(endRunPrompt(gang, fifteen.slice(1), false)).toEqual({
      clears: false,
      message: `Abgehakt ist nichts. 14 Posten bleiben. ${ENDS}`,
    });
    expect(endRunPrompt(undefined, [], false)).toEqual({
      clears: false,
      message: `Abgehakt ist nichts. ${ENDS}`,
    });
  });

  it('spec 0119 AC-005: offline nothing is cleared and the question says the checked ones stay', () => {
    expect(endRunPrompt(gang, [...fifteen, ...lastTime], true)).toEqual({
      clears: false,
      message: `Ohne Netz bleiben die Abgehakten unter „Erledigt“. ${ENDS}`,
    });
    expect(endRunPrompt(gang, fifteen, true)).toEqual({ clears: false, message: ENDS });
  });

  it('spec 0119: without a gang every checked item is an older one', () => {
    expect(finishSummary(undefined, [...fifteen, ...lastTime])).toEqual({
      bought: 0,
      tidied: 2,
      remaining: 15,
    });
  });

  // Spec 0119, REQ-009: "Fertig" closes; it ends the gang only when nothing is left to do.
  it('spec 0119 AC-027: everything checked → "Fertig" ends the gang too', () => {
    expect(finishEndsRun(fifteen.map((row) => bought(row)))).toBe(true);
    expect(finishEndsRun([...fifteen.map((row) => bought(row)), ...lastTime])).toBe(true);
    expect(finishEndsRun([])).toBe(true);
  });

  it('spec 0119 AC-025/AC-028: something open, "nicht da" or "ein andermal" → the gang goes on', () => {
    const rows = fifteen.map((row, index) => (index === 0 ? row : bought(row)));
    expect(finishEndsRun(rows)).toBe(false);
    expect(
      finishEndsRun(rows.map((row) => (row.checked ? row : { ...row, notAvailable: true }))),
    ).toBe(false);
    expect(
      finishEndsRun(rows.map((row) => (row.checked ? row : { ...row, laterRunId: gang.id }))),
    ).toBe(false);
  });

  it('AC-044: taking the check out of "Limetten" makes it open again, 2/16', () => {
    const rows = fifteen.map((row, index) => (index < 3 ? bought(row) : row));
    const unchecked = rows.map((row) => (row.id === 'i-2' ? { ...row, checked: false } : row));
    expect(runProgress(gang, [...unchecked, open('butter')])).toMatchObject({
      done: 2,
      total: 16,
    });
  });

  it('spec 0108 Entscheidung 2: open, checked since the start or checked offline belong to it', () => {
    expect(inShoppingRun(gang, open('a'))).toBe(true);
    expect(inShoppingRun(gang, done('a', START))).toBe(true);
    expect(inShoppingRun(gang, done('a', '2026-12-10T08:59:59.999Z'))).toBe(false);
    // Checked on this device and not yet at the server: no checked_at yet.
    expect(inShoppingRun(gang, done('a'))).toBe(true);
  });

  it('spec 0108 AC-001: before the gang exists, it counts as starting now', () => {
    expect(runProgress(undefined, [...fifteen, ...lastTime])).toMatchObject({
      done: 0,
      total: 15,
    });
    expect(splitLater(undefined, fifteen)).toEqual({ today: fifteen, later: [] });
  });

  it('an item removed meanwhile no longer counts', () => {
    expect(runProgress(gang, fifteen.slice(1))).toMatchObject({ done: 0, total: 14 });
  });

  it('spec 0108 AC-002: the running gang is the one of the household; the oldest when two show', () => {
    const later: ShoppingRun = { id: 'run-2', startedAt: '2026-12-10T09:30:00.000Z' };
    expect(currentShoppingRun([])).toBeUndefined();
    expect(currentShoppingRun([gang])).toBe(gang);
    expect(currentShoppingRun([later, gang])).toBe(gang);
  });
});

describe('Ein andermal einkaufen (spec 0102; spec 0108)', () => {
  const open = (id: string) => item({ id, articleId: 'art-milch' });
  const names = ['milch', 'butter', 'brot', 'salz', 'mehl'];
  const five = names.map(open);
  const ids = (rows: readonly ShoppingItem[]) => rows.map((row) => row.id);
  const postponed = (...later: string[]) =>
    five.map((row) => (later.includes(row.id) ? { ...row, laterRunId: gang.id } : row));
  const checkedAt = '2026-12-10T09:05:00.000Z';

  it('AC-001: "Milch" leaves the rows of this trip and stays on the list', () => {
    const { today, later } = splitLater(gang, postponed('milch'));
    expect(ids(today)).toEqual(['butter', 'brot', 'salz', 'mehl']);
    expect(ids(later)).toEqual(['milch']);
  });

  it('AC-005, AC-006: a postponed item does not count in the progress: 1/5 → 1/4', () => {
    const check = (rows: ShoppingItem[]) =>
      rows.map((row) => (row.id === 'brot' ? { ...row, checked: true, checkedAt } : row));
    expect(runProgress(gang, check(five))).toMatchObject({ done: 1, total: 5 });
    expect(runProgress(gang, check(postponed('milch')))).toMatchObject({ done: 1, total: 4 });
    expect(finishSummary(gang, check(postponed('milch')))).toMatchObject({
      bought: 1,
      remaining: 4,
    });
  });

  it('spec 0108 AC-008: a mark of an ended gang means nothing in the next one', () => {
    const next: ShoppingRun = { id: 'run-2', startedAt: '2026-12-11T09:00:00.000Z' };
    expect(splitLater(next, postponed('milch')).later).toEqual([]);
  });

  it('AC-009: checked by Nadja, a postponed item is bought: in the cart and counted', () => {
    const rows = postponed('milch').map((row) =>
      row.id === 'milch' ? { ...row, checked: true, checkedAt } : row,
    );
    expect(ids(splitLater(gang, rows).later)).toEqual([]);
    expect(ids(splitLater(gang, rows).today)).toContain('milch');
    expect(runProgress(gang, rows)).toMatchObject({ done: 1, total: 5 });
    expect(ids(runProgress(gang, rows).inCart)).toEqual(['milch']);
  });

  it('AC-010: deleted from the list, a postponed item counts nowhere', () => {
    const rows = postponed('milch').filter((row) => row.id !== 'milch');
    expect(splitLater(gang, rows).later).toEqual([]);
    expect(finishSummary(gang, rows)).toMatchObject({ bought: 0, remaining: 4 });
  });

  it('AC-011 / AC-013: the postponed items keep their list order; none without postponing', () => {
    expect(ids(splitLater(gang, postponed('salz', 'milch')).later)).toEqual(['milch', 'salz']);
    expect(splitLater(gang, five)).toEqual({ today: five, later: [] });
  });

  it('AC-014: all open items postponed leaves no rows for today', () => {
    const rows = postponed(...names);
    expect(splitLater(gang, rows).today).toEqual([]);
    expect(runProgress(gang, rows)).toMatchObject({ done: 0, total: 0 });
  });
});

// Spec 0191, REQ-001 (Z11-01): an open "Einkaufen" never starts a gang by itself after someone
// else ended it; it starts only when opened (or with "Neu starten").
describe('runJoinStep (spec 0191, REQ-001)', () => {
  const run: ShoppingRun = { id: 'run-1', startedAt: '2026-12-22T10:00:00.000Z' };
  const start = { finished: false, starts: 0 };

  it('AC-003: opening "Einkaufen" without a gang starts one', () => {
    const step = runJoinStep(start, { focused: true, householdId: 'home', run: undefined });
    expect(step.action).toBe('start');
    expect(step.endedElsewhere).toBe(false);
  });

  it('AC-001: the gang seen on this screen ended elsewhere → no start, the hint', () => {
    const seen = runJoinStep(start, { focused: true, householdId: 'home', run }).state;
    const step = runJoinStep(seen, { focused: true, householdId: 'home', run: undefined });
    expect(step.action).toBe('none');
    expect(step.endedElsewhere).toBe(true);
  });

  it('AC-002: "Neu starten" starts again and the hint goes', () => {
    const seen = runJoinStep(start, { focused: true, householdId: 'home', run }).state;
    runJoinStep(seen, { focused: true, householdId: 'home', run: undefined });
    const step = runJoinStep(restartRun(), {
      focused: true,
      householdId: 'home',
      run: undefined,
    });
    expect(step.action).toBe('start');
    expect(step.endedElsewhere).toBe(false);
  });

  it('AC-004: another household without a gang → starts, as opening does', () => {
    const seen = runJoinStep(start, { focused: true, householdId: 'home', run }).state;
    const step = runJoinStep(seen, { focused: true, householdId: 'test', run: undefined });
    expect(step.action).toBe('start');
  });

  it('leaving the screen forgets the gang: opening again starts one', () => {
    const seen = runJoinStep(start, { focused: true, householdId: 'home', run }).state;
    const left = runJoinStep(seen, { focused: false, householdId: 'home', run: undefined }).state;
    expect(runJoinStep(left, { focused: true, householdId: 'home', run: undefined }).action).toBe(
      'start',
    );
  });

  it('ended on this device ("Fertig") → neither a start nor the hint', () => {
    const seen = runJoinStep(start, { focused: true, householdId: 'home', run }).state;
    const step = runJoinStep(
      { ...seen, finished: true },
      { focused: true, householdId: 'home', run: undefined },
    );
    expect(step).toMatchObject({ action: 'none', endedElsewhere: false });
  });

  it('a start the server keeps refusing does not loop (spec 0108, Risiken)', () => {
    let state = start;
    let starts = 0;
    for (let round = 0; round < 10; round += 1) {
      const step = runJoinStep(state, { focused: true, householdId: 'home', run: undefined });
      if (step.action === 'start') starts += 1;
      state = step.state;
    }
    expect(starts).toBe(MAX_RUN_STARTS);
  });
});

describe('the head of "Einkaufen" (spec 0202, REQ-008)', () => {
  it('AC-013: ended elsewhere there is no "Beenden" and the way out ends nothing', () => {
    expect(storeModeHead({ endsRun: false, endedElsewhere: true })).toEqual({
      endButton: false,
      closeLabel: 'Zur Liste',
      closeHint: 'Einkaufen verlassen',
      closeEnds: false,
    });
    expect(storeModeHead({ endsRun: true, endedElsewhere: true }).closeEnds).toBe(false);
  });

  it('a running gang keeps "Beenden" beside "Zur Liste"; with nothing left "Fertig" ends it', () => {
    expect(storeModeHead({ endsRun: false, endedElsewhere: false })).toEqual({
      endButton: true,
      closeLabel: 'Zur Liste',
      closeHint: 'Einkaufen verlassen, der Einkauf läuft weiter',
      closeEnds: false,
    });
    expect(storeModeHead({ endsRun: true, endedElsewhere: false })).toEqual({
      endButton: false,
      closeLabel: 'Fertig',
      closeHint: 'Einkauf beenden und Einkaufen verlassen',
      closeEnds: true,
    });
  });
});

describe('a tick right after rows moved from elsewhere (spec 0202, REQ-012)', () => {
  const open = (id: string, extra: Partial<ShoppingItem> = {}) =>
    item({ id, articleId: `a-${id}`, ...extra });
  const start = (items: ShoppingItem[]): RowShift => noteRows(undefined, items, 0);

  it('AC-017: another device adding a row makes a tick within 1.5 s a possible miss', () => {
    let state = start([open('a'), open('b')]);
    state = noteRows(state, [open('a'), open('n'), open('b')], 10_000);
    expect(tickMayMiss(state, 10_400)).toBe(true);
    expect(tickMayMiss(state, 11_600)).toBe(false);
  });

  it('AC-017: a row going ("nicht da" or checked elsewhere) counts too', () => {
    let state = start([open('a'), open('b')]);
    state = noteRows(state, [open('a'), open('b', { notAvailable: true })], 5_000);
    expect(tickMayMiss(state, 5_100)).toBe(true);
  });

  it('AC-018: own changes and changes that move nothing are no miss', () => {
    let state = start([open('a'), open('b')]);
    state = noteOwnChange(state, 3_000);
    state = noteRows(state, [open('a'), open('b', { checked: true })], 3_200);
    expect(tickMayMiss(state, 3_300)).toBe(false);
    state = noteRows(state, [open('a'), open('b', { checked: true, checkedBy: 'x' })], 9_000);
    expect(tickMayMiss(state, 9_100)).toBe(false);
  });
});
