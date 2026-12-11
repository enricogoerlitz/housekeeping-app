import { randomUUID } from 'node:crypto';

import type { Locator, Page } from '@playwright/test';
import { normalizeText } from '@housekeeping/core';

import {
  ACTIVE,
  accessToken,
  createTestHousehold,
  deleteTestHousehold,
  expect,
  goOffline,
  itemIdOf,
  nav,
  only,
  openInHousehold,
  openItem,
  rpc,
  showDone,
  test,
  tid,
  toastMessage,
  unique,
} from './helpers';

// Spec 0147: the origins under each open item on "Liste", the same line as in "Einkaufen"
// (spec 0107, REQ-001); tapping, swiping and "− 2× +" stay as they were. A household of its own,
// deleted afterwards.

const household = { id: '', name: `L0147 Herkunft ${unique()}` };
const article = (name: string) => ({ id: randomUUID(), name });
const MILK = article('Testmilch');
const BREAD = article('Testbrot');
const SALT = article('Testsalz');
const EGG = article('Testei');
const FLOUR = article('Testmehl');

const fromRecipe = (label: string) => ({
  id: randomUUID(),
  source: { kind: 'recipe', recipeId: randomUUID(), label },
  count: 1,
  qty: null,
  unit: null,
  note: null,
});
const byHand = () => ({
  id: randomUUID(),
  source: { kind: 'manual' },
  count: 1,
  qty: null,
  unit: null,
  note: null,
});
const listEntry = (item: { id: string; name: string }, contributions: object[]) => ({
  client_item_id: randomUUID(),
  client_article_id: item.id,
  article_name: item.name,
  name_key: normalizeText(item.name),
  contributions,
});

test.beforeAll(async () => {
  household.id = await createTestHousehold(household.name);
  await rpc(await accessToken('enrico'), 'add_shopping_contributions', {
    p_household_id: household.id,
    p_entries: [
      listEntry(MILK, [fromRecipe('Lasagne (Mo)'), byHand(), fromRecipe('Pancakes (Di)')]),
      listEntry(BREAD, [byHand()]),
      listEntry(
        SALT,
        [
          'Sonntagsbraten mit Rotkohl und Klößen (So)',
          'Kartoffelsuppe nach Omas Rezept (Mo)',
          'Gemüselasagne mit Spinat (Di)',
          'Ofengemüse mit Feta und Kräutern (Mi)',
          'Linsencurry mit Kokosmilch (Do)',
        ].map(fromRecipe),
      ),
      listEntry(EGG, [fromRecipe('Pancakes (Di)')]),
      listEntry(FLOUR, [fromRecipe('Lasagne (Mo)')]),
    ],
  });
});
test.afterAll(async () => {
  if (household.id) await deleteTestHousehold(household.id);
});

/** The origin line under the open row of `name` on "Liste". */
async function origins(page: Page, name: string): Promise<Locator> {
  const row = openItem(page, name);
  await expect(row).toHaveCount(1);
  return tid(page, `item-${await itemIdOf(row)}-origins`);
}

async function openList(page: Page): Promise<void> {
  await openInHousehold(page, household);
  await page.goto('/liste');
  await expect(openItem(page, 'Testmilch')).toHaveCount(1);
}

test.describe('phone', () => {
  only('phone');

  test('AC-001 / AC-002 / AC-007: the origins stand under the item, none for "von Hand"; the name stays', async ({
    page,
  }) => {
    await openList(page);
    const milk = await origins(page, 'Testmilch');
    await expect(milk).toHaveText('Lasagne (Mo) · Pancakes (Di)');
    // The line sits inside the row's press area, under the name.
    await expect(openItem(page, 'Testmilch').locator('[data-testid$="-origins"]')).toHaveCount(1);
    await expect(openItem(page, 'Testmilch')).toHaveAttribute(
      'aria-description',
      'Lasagne (Mo) · Pancakes (Di)',
    );
    await expect(await origins(page, 'Testbrot')).toHaveCount(0);
    await expect(openItem(page, 'Testbrot')).not.toHaveAttribute('aria-description', /.+/);
  });

  test('AC-003: long origins end after one line', async ({ page }) => {
    await openList(page);
    const line = await origins(page, 'Testsalz');
    await expect(line).toContainText('Sonntagsbraten');
    const box = await line.evaluate((node) => ({
      height: node.getBoundingClientRect().height,
      lineHeight: parseFloat(getComputedStyle(node).lineHeight),
      cut: node.scrollWidth > node.clientWidth,
    }));
    expect(box.height).toBeLessThan(box.lineHeight * 1.5);
    expect(box.cut).toBe(true);
  });

  test('AC-004: offline the line is still there', async ({ page }) => {
    await openList(page);
    await goOffline(page);
    await nav(page, 'index');
    await nav(page, 'liste');
    await expect(await origins(page, 'Testmilch')).toHaveText('Lasagne (Mo) · Pancakes (Di)');
  });

  test('AC-008: a tap still opens "Posten" with its origins', async ({ page }) => {
    await openList(page);
    await (await origins(page, 'Testmilch')).click();
    await expect(tid(page, 'item-sheet')).toBeVisible();
    await expect(tid(page, 'item-sheet-origin-0')).toContainText('Lasagne (Mo)');
    await expect(tid(page, 'item-sheet-origin-1')).toContainText('Pancakes (Di)');
  });

  test('AC-010: "+" on an item with an origin counts, no window opens', async ({ page }) => {
    await openList(page);
    const id = await itemIdOf(openItem(page, 'Testei'));
    await expect(tid(page, `item-${id}-origins`)).toHaveText('Pancakes (Di)');
    await expect(tid(page, `item-${id}-count`)).toHaveText('1×');
    await tid(page, `item-${id}-plus`).click();
    await expect(tid(page, `item-${id}-count`)).toHaveText('2×');
    await expect(tid(page, 'item-sheet')).toHaveCount(0);
  });

  test('AC-011: "Einkaufen" shows its line as before', async ({ page }) => {
    await openInHousehold(page, household);
    await page.goto('/einkaufen');
    const milk = page
      .locator(`[data-testid^="sm-item-"]:not([data-testid$="-check"])${ACTIVE}`)
      .filter({ hasText: 'Testmilch' });
    await expect(milk.locator('[data-testid^="sm-origins-"]')).toHaveText(
      'Lasagne (Mo) · Pancakes (Di)',
    );
  });

  test('AC-009 / AC-006: a swipe to the right marks it done; under "Erledigt" no origin', async ({
    page,
  }) => {
    await openList(page);
    const id = await itemIdOf(openItem(page, 'Testmehl'));
    await expect(tid(page, `item-${id}-origins`)).toHaveText('Lasagne (Mo)');
    const box = await tid(page, `item-${id}-swipe`).boundingBox();
    if (!box) throw new Error('row not visible');
    await page.mouse.move(box.x + 20, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect(toastMessage(page)).toHaveText('Testmehl erledigt');
    await expect(openItem(page, 'Testmehl')).toHaveCount(0);
    await showDone(page);
    await expect(tid(page, 'done-section').getByText('Testmehl')).toBeVisible();
    await expect(tid(page, `item-${id}-origins`)).toHaveCount(0);
  });
});

test.describe('desktop', () => {
  only('desktop');

  test('AC-005: on the desktop the line stands under the item too', async ({ page }) => {
    await openList(page);
    await expect(await origins(page, 'Testmilch')).toHaveText('Lasagne (Mo) · Pancakes (Di)');
    await expect(await origins(page, 'Testbrot')).toHaveCount(0);
  });
});
