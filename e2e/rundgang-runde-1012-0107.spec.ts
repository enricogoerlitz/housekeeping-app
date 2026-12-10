import { randomUUID } from 'node:crypto';

import type { CDPSession, Locator, Page } from '@playwright/test';
import { normalizeText } from '@housekeeping/core';

import { fakeAgent, pushEvents } from './agent-fake';
import {
  ACTIVE,
  accessToken,
  createTestHousehold,
  deleteTestHousehold,
  expect,
  goOffline,
  only,
  open,
  openInHousehold,
  rpc,
  test,
  tid,
  toastMessage,
  unique,
  uprightTouch,
} from './helpers';

// Spec 0107 "Runde 10.12.": the origins under each item in "Einkaufen", the keyboard that goes
// with a drag over the list or a tap on "Tastatur schließen", the cursor after "Neuer Chat", one
// ingredient edited from the recipe's read view, and a new entry beside a list that starts at the
// top. A household of its own, deleted afterwards.

const household = { id: '', name: `E2E Runde 1012 ${unique()}` };
const article = (name: string) => ({ id: randomUUID(), name });
const MILK = article('Testmilch');
const BREAD = article('Testbrot');
const SALT = article('Testsalz');
const LENTILS = article('Rote Linsen');
const FILLERS = Array.from({ length: 24 }, (_, index) =>
  article(`Füllzutat ${String(index + 1).padStart(2, '0')}`),
);
const SOUP = randomUUID();
const [LONG_A, LONG_B] = [randomUUID(), randomUUID()];
const [REST_A, REST_B] = [randomUUID(), randomUUID()];
const [ACT_A, ACT_B] = [randomUUID(), randomUUID()];
const LENTILS_ROW = randomUUID();
const LONG_TEXT = Array.from(
  { length: 40 },
  (_, index) => `Absatz ${index + 1}: Hier steht eine lange Notiz, damit die Spalte scrollt.`,
).join('\n\n');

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
const ingredient = (item: { id: string }, text: string, qty: number, unit: string) => ({
  id: item === LENTILS ? LENTILS_ROW : randomUUID(),
  articleId: item.id,
  amount: { text, qty, unit },
  shoppingRule: 'recipeAmount',
});

test.beforeAll(async () => {
  household.id = await createTestHousehold(household.name);
  const token = await accessToken('enrico');
  const articles = [LENTILS, ...FILLERS].map((item) => ({
    kind: 'insert',
    table: 'articles',
    row: {
      id: item.id,
      name: item.name,
      name_key: normalizeText(item.name),
      is_pantry: false,
      needs_review: false,
    },
  }));
  const longRecipe = (id: string, title: string) => ({
    kind: 'insert',
    table: 'recipes',
    row: {
      id,
      title,
      kind: 'recipe',
      servings: 2,
      ingredients: FILLERS.map((item) => ingredient(item, '1 g', 1, 'g')),
    },
  });
  await rpc(token, 'apply_changes', {
    p_household_id: household.id,
    p_ops: [
      ...articles,
      {
        kind: 'insert',
        table: 'recipes',
        row: {
          id: SOUP,
          title: 'Linsensuppe Runde',
          kind: 'recipe',
          servings: 2,
          ingredients: [ingredient(LENTILS, '200 g', 200, 'g')],
        },
      },
      longRecipe(LONG_A, 'Lange Suppe A'),
      longRecipe(LONG_B, 'Lange Suppe B'),
      ...[
        [REST_A, 'Restaurant Runde A'],
        [REST_B, 'Restaurant Runde B'],
      ].map(([id, name]) => ({
        kind: 'insert',
        table: 'restaurants',
        row: { id, name, tags: [], notes: LONG_TEXT },
      })),
      ...[
        [ACT_A, 'Aktivität Runde A'],
        [ACT_B, 'Aktivität Runde B'],
      ].map(([id, name]) => ({
        kind: 'insert',
        table: 'activities',
        row: { id, name, name_key: normalizeText(name ?? ''), description: LONG_TEXT },
      })),
    ],
  });
  await rpc(token, 'add_shopping_contributions', {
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
    ],
  });
});
test.afterAll(async () => {
  if (household.id) await deleteTestHousehold(household.id);
});

/** The row of an item in "Einkaufen" by its article's name. */
const smRow = (page: Page, name: string): Locator =>
  page
    .locator(`[data-testid^="sm-item-"]:not([data-testid$="-check"])${ACTIVE}`)
    .filter({ hasText: name });

const isFocused = (field: Locator) =>
  field.evaluate(
    (node) => node === document.activeElement || node.contains(document.activeElement),
  );

/** A finger dragging upwards over `target` by 120 px (a real touch, as on the iPhone). */
async function fingerDrag(cdp: CDPSession, target: Locator): Promise<void> {
  const box = await target.boundingBox();
  if (!box) throw new Error('nothing to drag');
  const x = box.x + box.width / 2;
  const y = box.y + Math.min(box.height / 2, 60);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let step = 1; step <= 6; step += 1) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: y - step * 20 }],
    });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test.describe('phone', () => {
  only('phone');
  test.use({
    viewport: { width: 390, height: 844 },
    screen: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test('AC-001 / AC-002 / AC-004: the origins stand under the item, none for "von Hand"', async ({
    page,
  }) => {
    await openInHousehold(page, household);
    await page.goto('/einkaufen');
    const milk = smRow(page, 'Testmilch');
    await expect(milk.locator('[data-testid^="sm-origins-"]')).toHaveText(
      'Lasagne (Mo) · Pancakes (Di)',
    );
    await expect(smRow(page, 'Testbrot')).toBeVisible();
    await expect(smRow(page, 'Testbrot').locator('[data-testid^="sm-origins-"]')).toHaveCount(0);
  });

  test('AC-003: long origins end after one line', async ({ page }) => {
    await openInHousehold(page, household);
    await page.goto('/einkaufen');
    const line = smRow(page, 'Testsalz').locator('[data-testid^="sm-origins-"]');
    await expect(line).toContainText('Sonntagsbraten');
    const box = await line.evaluate((node) => ({
      height: node.getBoundingClientRect().height,
      lineHeight: parseFloat(getComputedStyle(node).lineHeight),
      cut: node.scrollWidth > node.clientWidth,
    }));
    expect(box.height).toBeLessThan(box.lineHeight * 1.5);
    expect(box.cut).toBe(true);
  });

  test('AC-005 / AC-007: in "Einkaufen" a drag over the list and "Tastatur schließen" put the keyboard away', async ({
    page,
  }) => {
    await openInHousehold(page, household);
    await page.goto('/einkaufen');
    const cdp = await uprightTouch(page);
    const input = tid(page, 'shopping-add-input');
    await input.focus();
    expect(await isFocused(input)).toBe(true);
    await fingerDrag(cdp, smRow(page, 'Testmilch'));
    await expect.poll(() => isFocused(input)).toBe(false);

    await input.focus();
    await expect(tid(page, 'shopping-add-submit')).toHaveCount(0);
    const dismiss = tid(page, 'shopping-add-dismiss');
    await expect(dismiss).toHaveAccessibleName('Tastatur schließen');
    await dismiss.tap();
    await expect.poll(() => isFocused(input)).toBe(false);
    await expect(tid(page, 'shopping-add-dismiss')).toHaveCount(0);
    await expect(tid(page, 'shopping-add-submit')).toHaveAttribute('aria-disabled', 'true');
  });

  test('AC-006 / AC-008: on the list a drag puts the keyboard away; with text it is "Hinzufügen" again', async ({
    page,
  }) => {
    await openInHousehold(page, household);
    await page.goto('/liste');
    const cdp = await uprightTouch(page);
    const input = tid(page, 'smart-input');
    await input.focus();
    await expect(tid(page, 'smart-dismiss')).toBeVisible();
    await fingerDrag(cdp, page.getByText('Testmilch', { exact: true }).first());
    await expect.poll(() => isFocused(input)).toBe(false);

    await input.focus();
    await input.fill('2 Käse');
    await expect(tid(page, 'smart-dismiss')).toHaveCount(0);
    await tid(page, 'smart-submit').tap();
    await expect(toastMessage(page)).toContainText('steht auf der Liste');
    await expect(input).toHaveValue('');
    expect(await isFocused(input)).toBe(true);
    await expect(tid(page, 'smart-dismiss')).toBeVisible();
  });

  test('AC-010: "Neuer Chat" puts the cursor into the field', async ({ page }) => {
    await fakeAgent(page);
    await open(page, '/ki-agent');
    await tid(page, 'agent-input').fill('Hallo');
    await tid(page, 'agent-send').click();
    await pushEvents(page, 0, [{ type: 'text', delta: 'Guten Tag' }, { type: 'done' }]);
    await expect(tid(page, 'agent-turn-1-text')).toHaveText('Guten Tag');
    await tid(page, 'agent-input').blur();
    await tid(page, 'agent-new').tap();
    await expect(tid(page, 'agent-turn-1-text')).toHaveCount(0);
    await expect.poll(() => isFocused(tid(page, 'agent-input'))).toBe(true);
  });

  test.describe('an ingredient in the read view (REQ-004)', () => {
    const row = (page: Page) => tid(page, `ingredient-${LENTILS_ROW}-open`);

    test('AC-012 / AC-013: a tap opens „Zutat bearbeiten“; „Speichern“ saves and stays in the read view', async ({
      page,
    }) => {
      await openInHousehold(page, household);
      await page.goto(`/rezept/${SOUP}`);
      await row(page).click();
      const sheet = tid(page, 'ingredient-sheet');
      await expect(sheet).toContainText('Zutat bearbeiten');
      await expect(tid(page, 'ingredient-article-chosen')).toContainText('Rote Linsen');
      await expect(tid(page, 'ingredient-amount')).toHaveValue('200 g');
      await tid(page, 'ingredient-amount').fill('250 g');
      await tid(page, 'ingredient-save').click();
      await expect(sheet).toHaveCount(0);
      await expect(tid(page, `ingredient-amount-${LENTILS_ROW}`)).toHaveText('250 g');
      await expect(tid(page, 'recipe-edit-save')).toHaveCount(0);
      await expect(tid(page, 'recipe-edit')).toBeVisible();
    });

    test('AC-014: ⋯ → „Zutat bearbeiten“ opens the same window without the edit mode', async ({
      page,
    }) => {
      await openInHousehold(page, household);
      await page.goto(`/rezept/${SOUP}`);
      await tid(page, `ingredient-menu-${LENTILS_ROW}`).click();
      await page.getByRole('menuitem', { name: 'Zutat bearbeiten' }).click();
      await expect(tid(page, 'ingredient-sheet')).toContainText('Zutat bearbeiten');
      await expect(tid(page, 'recipe-edit-save')).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(tid(page, 'ingredient-sheet')).toHaveCount(0);
      await expect(tid(page, 'recipe-edit')).toBeVisible();
    });

    test('AC-016: the basket still puts it on the list and opens nothing', async ({ page }) => {
      await openInHousehold(page, household);
      await page.goto(`/rezept/${SOUP}`);
      await tid(page, `ingredient-empty-${LENTILS_ROW}`).click();
      await expect(toastMessage(page)).toContainText('Rote Linsen steht auf der Liste');
      await expect(tid(page, 'ingredient-sheet')).toHaveCount(0);
    });

    test('AC-015: offline a tap says why and opens nothing', async ({ page }) => {
      await openInHousehold(page, household);
      await page.goto(`/rezept/${SOUP}`);
      await expect(row(page)).toBeVisible();
      await goOffline(page);
      await row(page).click();
      await expect(toastMessage(page)).toHaveText('Offline – zum Bearbeiten brauchst du Netz');
      await expect(tid(page, 'ingredient-sheet')).toHaveCount(0);
    });
  });
});

test.describe('desktop', () => {
  only('desktop');
  test.use({ viewport: { width: 1440, height: 640 } });

  test('AC-009: on a computer the empty field keeps the greyed "Hinzufügen"', async ({ page }) => {
    await openInHousehold(page, household);
    await page.goto('/liste');
    await tid(page, 'smart-input').focus();
    await expect(tid(page, 'smart-submit')).toHaveAttribute('aria-disabled', 'true');
    await expect(tid(page, 'smart-dismiss')).toHaveCount(0);
  });

  test('AC-011: "Neuer Chat" puts the cursor into the field on a computer too', async ({
    page,
  }) => {
    await fakeAgent(page);
    await open(page, '/ki-agent');
    await tid(page, 'agent-input').fill('Hallo');
    await tid(page, 'agent-send').click();
    await pushEvents(page, 0, [{ type: 'text', delta: 'Guten Tag' }, { type: 'done' }]);
    await expect(tid(page, 'agent-turn-1-text')).toHaveText('Guten Tag');
    await page.mouse.click(5, 5);
    await tid(page, 'agent-new').click();
    await expect(tid(page, 'agent-turn-1-text')).toHaveCount(0);
    await expect.poll(() => isFocused(tid(page, 'agent-input'))).toBe(true);
  });

  for (const area of [
    {
      ac: 'AC-017',
      what: 'a recipe',
      route: `/erleben?rezept=${LONG_A}`,
      detail: 'recipes-split-detail',
      next: `recipe-card-${LONG_B}`,
      title: 'Lange Suppe B',
    },
    {
      ac: 'AC-018',
      what: 'a restaurant',
      route: `/erleben?ansicht=restaurants&restaurant=${REST_A}`,
      detail: 'restaurants-split-detail',
      next: `restaurant-${REST_B}`,
      title: 'Restaurant Runde B',
    },
    {
      ac: 'AC-019',
      what: 'an activity',
      route: `/erleben?ansicht=aktivitaeten&aktivitaet=${ACT_A}`,
      detail: 'activities-split-detail',
      next: `activity-${ACT_B}`,
      title: 'Aktivität Runde B',
    },
  ]) {
    test(`${area.ac}: ${area.what} opened after scrolling down another starts at the top`, async ({
      page,
    }) => {
      await openInHousehold(page, household);
      await page.goto(area.route);
      const detail = tid(page, area.detail);
      await expect(detail).toBeVisible();
      await expect
        .poll(() =>
          detail.evaluate((node) => {
            node.scrollTop = 400;
            return node.scrollTop;
          }),
        )
        .toBeGreaterThan(100);
      await tid(page, area.next).first().click();
      await expect(detail).toContainText(area.title);
      expect(await detail.evaluate((node) => node.scrollTop)).toBe(0);
    });
  }
});
