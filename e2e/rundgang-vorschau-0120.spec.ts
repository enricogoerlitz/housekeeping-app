import { randomUUID } from 'node:crypto';

import type { Page } from '@playwright/test';
import { normalizeText } from '@housekeeping/core';

import {
  accessToken,
  createTestHousehold,
  day,
  deleteTestHousehold,
  endShoppingRuns,
  expect,
  only,
  openInHousehold,
  rpc,
  setNetwork,
  supabaseFetch,
  test,
  tid,
  toastMessage,
  unique,
} from './helpers';

// Spec 0120 "Vorschau-Fixes": in "Einkaufen" a row sent "ein andermal" folds into the final layout
// without a second jump (REQ-001), ⊘ "nicht da" offers „Rückgängig“, offline too (REQ-002), and
// setting or changing stars shows no „Rückgängig“ (REQ-003). Everything in a household of its own.

only('phone');

const SYNC = { timeout: 30_000 };
const household = { id: '', name: `Vorschau ${unique()}` };

test.beforeAll(async () => {
  household.id = await createTestHousehold(household.name);
});
test.afterAll(async () => {
  if (household.id) await deleteTestHousehold(household.id);
});

/** A fresh list of the test household with these items, no Einkaufsgang running. */
async function freshList(...names: string[]): Promise<Record<string, string>> {
  const token = await accessToken('enrico');
  await endShoppingRuns(household.id);
  await rpc(token, 'clear_shopping_list', { p_household_id: household.id });
  const entries = names.map((name) => ({
    client_item_id: randomUUID(),
    client_article_id: randomUUID(),
    article_name: name,
    name_key: normalizeText(name),
    contributions: [
      { id: randomUUID(), source: { kind: 'manual' }, count: 1, qty: null, unit: null, note: null },
    ],
  }));
  await rpc(token, 'add_shopping_contributions', {
    p_household_id: household.id,
    p_entries: entries,
  });
  return Object.fromEntries(entries.map((entry) => [entry.article_name, entry.client_item_id]));
}

async function openShopping(page: Page, total: number): Promise<void> {
  await openInHousehold(page, household);
  await page.goto('/liste');
  await tid(page, 'start-shopping').click();
  await expect(tid(page, 'shopping-progress')).toHaveText(`0/${total}`, SYNC);
}

/** The ids of the rows of "Ohne Bereich", top to bottom. */
async function rowsOfGroup(page: Page, group: string): Promise<string[]> {
  const ids = await tid(page, `sm-group-${group}`)
    .locator('[data-testid^="sm-item-"]:not([data-testid$="-check"])')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-testid') ?? ''));
  return ids.map((id) => id.replace(/^sm-item-/, ''));
}

async function serverNotAvailable(itemId: string): Promise<unknown> {
  const response = await supabaseFetch(
    `/rest/v1/shopping_items?id=eq.${itemId}&select=not_available`,
    { token: await accessToken('enrico') },
  );
  return ((await response.json()) as { not_available: unknown }[])[0]?.not_available;
}

interface Watch {
  samples: [number, number][];
  done: boolean;
}

/**
 * Records every frame where the edge of the element with this test id stands, until 1.2 s after
 * it first moved (at most 10 s).
 */
async function watchEdge(page: Page, testId: string, edge: 'top' | 'bottom'): Promise<void> {
  await page.evaluate(
    ([id, side]) => {
      const node = document.querySelector(`[data-testid="${id}"]`);
      const watch: Watch = { samples: [], done: false };
      (window as unknown as { watch: Watch }).watch = watch;
      const start = performance.now();
      let moved: number | undefined;
      const frame = () => {
        const now = performance.now() - start;
        const box = node?.getBoundingClientRect();
        const at = (side === 'top' ? box?.top : box?.bottom) ?? -1;
        if (moved === undefined && Math.abs(at - (watch.samples[0]?.[1] ?? at)) > 0.5) moved = now;
        watch.samples.push([now, at]);
        if (now < 10_000 && (moved === undefined || now < moved + 1200)) {
          requestAnimationFrame(frame);
        } else watch.done = true;
      };
      requestAnimationFrame(frame);
    },
    [testId, edge] as const,
  );
}

/**
 * The watched edge moved, and from 300 ms after its first movement on (the fold takes 200 ms, the
 * glide open 260 ms) it stood still at its final place. Returns that place.
 */
async function movedOnce(page: Page): Promise<number> {
  const recorded = () => page.evaluate(() => (window as unknown as { watch: Watch }).watch);
  await expect.poll(async () => (await recorded()).done, { timeout: 15_000 }).toBe(true);
  const { samples } = await recorded();
  const final = samples.at(-1)?.[1] ?? 0;
  const firstMove = samples.find(([, top]) => Math.abs(top - (samples[0]?.[1] ?? 0)) > 0.5);
  expect(firstMove, 'the rows below move at all').toBeDefined();
  const late = samples.filter(
    ([time, top]) => time > (firstMove?.[0] ?? 0) + 300 && Math.abs(top - final) > 0.5,
  );
  expect(late, 'a late second movement of the rows below').toEqual([]);
  return final;
}

async function later(page: Page, id: string): Promise<void> {
  await tid(page, `sm-more-${id}`).click();
  await page.getByText('Ein andermal einkaufen').click();
  await expect(tid(page, `sm-item-${id}`)).toBeHidden();
}

async function bottomOf(page: Page, id: string): Promise<number> {
  const box = await tid(page, `sm-item-${id}`).boundingBox();
  return (box?.y ?? 0) + (box?.height ?? 0);
}

test('AC-001, AC-003: "ein andermal" folds the row; the rows below reach their place once and stay', async ({
  page,
}) => {
  await freshList('Vorschau Brot', 'Vorschau Joghurt', 'Vorschau Milch');
  await openShopping(page, 3);
  const [above = '', leaving = '', below = ''] = await rowsOfGroup(page, 'none');
  await watchEdge(page, `sm-item-${below}`, 'top');
  await later(page, leaving);
  // And the row stands where the gap of the list puts it: right under the row above.
  expect(Math.round((await movedOnce(page)) - (await bottomOf(page, above)))).toBe(8);

  // AC-003: back for today, the row glides open with its space, without a jump afterwards.
  await tid(page, 'sm-later-toggle').click();
  await expect(tid(page, `sm-today-${leaving}`)).toBeVisible();
  await watchEdge(page, `sm-item-${below}`, 'top');
  await tid(page, `sm-today-${leaving}`).click();
  expect(Math.round((await movedOnce(page)) - (await bottomOf(page, leaving)))).toBe(8);
});

test('AC-002: the first and the last row of an area leave without a space left behind', async ({
  page,
}) => {
  await freshList('Vorschau Brot', 'Vorschau Joghurt', 'Vorschau Milch');
  await openShopping(page, 3);
  // Added in one call, they stand in the order of their ids (spec 0120, Entscheidung 3).
  const [first = '', middle = '', last = ''] = await rowsOfGroup(page, 'none');
  await watchEdge(page, `sm-item-${middle}`, 'top');
  await later(page, first);
  await movedOnce(page);
  // The last one: the end of the area closes up to the row above it.
  await watchEdge(page, 'sm-group-none', 'bottom');
  await later(page, last);
  expect(Math.round((await movedOnce(page)) - (await bottomOf(page, middle)))).toBe(0);
});

test('AC-004, AC-005: ⊘ "nicht da" shows „Rückgängig“, which puts the row back at its place', async ({
  page,
}) => {
  const ids = await freshList('Vorschau Brot', 'Vorschau Joghurt', 'Vorschau Milch');
  await openShopping(page, 3);
  const before = await rowsOfGroup(page, 'none');
  const joghurt = ids['Vorschau Joghurt'] ?? '';
  await tid(page, `sm-not-here-${joghurt}`).click();
  await expect(toastMessage(page)).toHaveText('„Vorschau Joghurt“ unter „Woanders kaufen“');
  await expect(
    tid(page, 'sm-group-elsewhere').locator(`[data-testid="sm-item-${joghurt}"]`),
  ).toBeVisible();
  await expect.poll(() => serverNotAvailable(joghurt), SYNC).toBe(true);
  await tid(page, 'toast-action').click();
  await expect(tid(page, 'sm-group-elsewhere')).toHaveCount(0);
  await expect.poll(() => rowsOfGroup(page, 'none')).toEqual(before);
  await expect(tid(page, `sm-not-here-${joghurt}`)).toBeVisible();
  await expect.poll(() => serverNotAvailable(joghurt), SYNC).toBe(false);
});

test('AC-006: offline ⊘ and „Rückgängig“ go through the offline queue; online the item is there', async ({
  page,
  context,
}) => {
  const ids = await freshList('Vorschau Brot', 'Vorschau Joghurt', 'Vorschau Milch');
  await openShopping(page, 3);
  const before = await rowsOfGroup(page, 'none');
  const milch = ids['Vorschau Milch'] ?? '';
  try {
    await setNetwork(context, false);
    await tid(page, `sm-not-here-${milch}`).click();
    await expect(toastMessage(page)).toHaveText('„Vorschau Milch“ unter „Woanders kaufen“');
    await tid(page, 'toast-action').click();
    await expect.poll(() => rowsOfGroup(page, 'none')).toEqual(before);
    // And once more, left "nicht da", so the queue holds a value the server must end up with.
    await tid(page, `sm-not-here-${ids['Vorschau Brot']}`).click();
  } finally {
    await setNetwork(context, true);
  }
  await expect.poll(() => serverNotAvailable(ids['Vorschau Brot'] ?? ''), SYNC).toBe(true);
  await expect.poll(() => serverNotAvailable(milch), SYNC).toBe(false);
  await expect(tid(page, `sm-not-here-${milch}`)).toBeVisible();
});

test('AC-007, AC-008, AC-009: setting stars says what was saved, without „Rückgängig“; × keeps it', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const token = await accessToken('enrico');
  const pulled = await rpc<{
    small: { households: { id: string; meal_slots: { id: string }[] }[] };
  }>(token, 'sync_pull', { p_request: { households: {} } });
  const slotId = pulled.small.households
    .find((row) => row.id === household.id)
    ?.meal_slots.at(-1)?.id;
  const [mario, first, second, zoo, series] = [
    randomUUID(),
    randomUUID(),
    randomUUID(),
    randomUUID(),
    randomUUID(),
  ];
  const termin = day(-3);
  const weekday = ((new Date(`${termin}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
  const visit = (id: string, offset: number) => ({
    kind: 'insert',
    table: 'meal_plan_entries',
    row: {
      id,
      date: day(offset),
      slot_id: slotId,
      kind: 'restaurant',
      restaurant_id: mario,
      eater_ids: [],
      sort: 0,
    },
  });
  await rpc(token, 'apply_changes', {
    p_household_id: household.id,
    p_ops: [
      {
        kind: 'insert',
        table: 'restaurants',
        row: { id: mario, name: 'Vorschau Mario', tags: [] },
      },
      {
        kind: 'insert',
        table: 'activities',
        row: { id: zoo, name: 'Vorschau Tierpark', name_key: 'vorschau tierpark' },
      },
      visit(first, -1),
      visit(second, -2),
      {
        kind: 'insert',
        table: 'activity_series',
        row: {
          id: series,
          activity_id: zoo,
          rule: { type: 'weekly', every: 1, weekdays: [weekday] },
          starts_on: termin,
          ends_on: termin,
          slot_id: slotId,
          eater_ids: [],
          guests: 0,
        },
      },
    ],
  });
  await openInHousehold(page, household);

  // AC-007: stars on the card of "Wie war's?".
  await tid(page, `recap-${first}-stars-4`).click(SYNC);
  await expect(toastMessage(page)).toHaveText('★ 4 für Vorschau Mario', SYNC);
  // Counted at once: toHaveCount(0) would wait for the toast to run out.
  expect(await tid(page, 'toast-action').count()).toBe(0);

  // AC-008: stars and comment in the window of "Wie war's?".
  const card = tid(page, `recap-${second}-card`);
  await expect(card).toBeVisible(SYNC);
  const box = await card.boundingBox();
  if (!box) throw new Error('card');
  await page.mouse.click(box.x + 12, box.y + box.height - 6);
  await tid(page, 'recap-sheet-stars-3').click();
  await tid(page, 'recap-sheet-comment').fill('Vorschau ok');
  await tid(page, 'recap-sheet-save').click();
  await expect(toastMessage(page)).toHaveText('★ 3 für Vorschau Mario');
  // Counted at once: toHaveCount(0) would wait for the toast to run out.
  expect(await tid(page, 'toast-action').count()).toBe(0);

  // AC-009: a Termin of a series rated in its window.
  await page.goto(`/kalender?tag=${termin}`);
  await tid(page, `entry-${series}:${termin}`).click(SYNC);
  await tid(page, 'occurrence-visit-stars-5').click();
  await expect(tid(page, 'occurrence-sheet')).toBeHidden();
  await expect(toastMessage(page)).toHaveText('★ 5 für Vorschau Tierpark');
  // Counted at once: toHaveCount(0) would wait for the toast to run out.
  expect(await tid(page, 'toast-action').count()).toBe(0);

  // AC-010: × stays as it was, with „Rückgängig“ (spec 0119, REQ-004).
  await page.goto(`/kalender?tag=${day(-1)}&eintrag=${first}`);
  await tid(page, 'entry-visit-clear').click(SYNC);
  await expect(toastMessage(page)).toHaveText('Bewertung gelöscht');
  await expect(tid(page, 'toast-action')).toHaveText('Rückgängig');
});
