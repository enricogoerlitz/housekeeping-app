import { randomUUID } from 'node:crypto';

import type { Locator, Page } from '@playwright/test';

import {
  accessToken,
  ACTIVE,
  createTestHousehold,
  deleteTestHousehold,
  expect,
  nav,
  openInHousehold,
  openItem,
  rpc,
  test,
  tid,
  toastMessage,
  unique,
} from './helpers';

// Spec 0025, REQ-016 (Nachtrag 04.12.2026): "Zutat tauschen" in „Was brauchst du wirklich?“. The
// chosen article replaces the ingredient only for this shopping addition; the recipe stays. In a
// household of its own.

let household: { id: string; name: string };
test.beforeEach(async ({ page }) => {
  const name = `Tauschen ${unique()}`;
  household = { id: await createTestHousehold(name), name };
  // The recipe's articles exist, so the recipe is saved with its ingredients at once.
  await rpc(await accessToken('enrico'), 'apply_changes', {
    p_household_id: household.id,
    p_ops: [
      ['veganer Feta', 'veganer feta', 'vegan'],
      ['Gurke', 'gurke', 'vegan'],
    ].map(([name, key, diet]) => ({
      kind: 'insert',
      table: 'articles',
      row: { id: randomUUID(), name, name_key: key, diet, is_pantry: false, needs_review: false },
    })),
  });
  await openInHousehold(page, household);
});
test.afterEach(() => deleteTestHousehold(household.id));

async function newRecipe(page: Page, title: string, ingredients: string): Promise<void> {
  await page.goto('/rezepte');
  await tid(page, 'recipe-new').click();
  await tid(page, 'new-recipe-title').fill(title);
  await tid(page, 'new-recipe-open-ingredients').click();
  await tid(page, 'new-recipe-ingredients').fill(ingredients);
  await expect(tid(page, 'new-recipe-ingredients-preview-0')).toBeVisible();
  await tid(page, 'new-recipe-save').click();
  await expect(tid(page, 'recipe-title')).toHaveText(title);
}

/** The press area of the pantry-check row titled `name` (`pc-row-<key>-open`). */
function pantryRow(page: Page, name: string): Locator {
  return page.locator(`[data-testid^="pc-row-"][data-testid$="-open"]${ACTIVE}`, {
    has: page.locator(`text="${name}"`),
  });
}

async function rowKey(row: Locator): Promise<string> {
  const id = (await row.getAttribute('data-testid')) ?? '';
  return id.replace(/^pc-row-/, '').replace(/-open$/, '');
}

test('AC-060, AC-061, AC-063: swap an ingredient for this addition, back, and to a new article', async ({
  page,
}) => {
  await newRecipe(page, 'Salat', '200 g veganer Feta\n1 Gurke');
  await tid(page, 'recipe-to-list').click();
  const sheet = tid(page, 'pantry-check-sheet');
  await expect(sheet).toContainText('Was brauchst du wirklich?');

  const feta = pantryRow(page, 'veganer Feta');
  const key = await rowKey(feta);
  const amount = (await tid(page, `pc-row-${key}`).innerText()).match(/\d+\s*(g|×)/)?.[0];
  expect(amount).toBeTruthy();
  await expect(feta).toHaveAttribute('aria-checked', 'true');

  // AC-060: ⇄ → "Zutat tauschen" → "Feta" (from the starter catalog, created on the way).
  await tid(page, `pc-row-${key}-swap`).click();
  await expect(sheet).toContainText('Zutat tauschen');
  await expect(tid(page, 'pc-swap-original')).toHaveCount(0);
  await tid(page, 'pc-swap-article-search-input').fill('Feta');
  await page
    .locator(`[data-testid^="pc-swap-article-search-hit-"]${ACTIVE}`, {
      has: page.locator('text="Feta"'),
    })
    .click();
  await expect(sheet).toContainText('Was brauchst du wirklich?');
  const swapped = tid(page, `pc-row-${key}`);
  await expect(swapped).toContainText('Feta');
  await expect(swapped).toContainText('statt veganer Feta');
  await expect(swapped).toContainText(amount ?? '');
  await expect(tid(page, `pc-row-${key}-open`)).toHaveAttribute('aria-checked', 'true');

  // AC-061: back to the recipe's article, then swap again.
  await tid(page, `pc-row-${key}-swap`).click();
  await tid(page, 'pc-swap-original').click();
  await expect(tid(page, `pc-row-${key}`)).toContainText('veganer Feta');
  await expect(tid(page, `pc-row-${key}`)).not.toContainText('statt');
  await tid(page, `pc-row-${key}-swap`).click();
  await tid(page, 'pc-swap-article-search-input').fill('Feta');
  await page
    .locator(`[data-testid^="pc-swap-article-search-hit-"]${ACTIVE}`, {
      has: page.locator('text="Feta"'),
    })
    .click();
  await expect(tid(page, `pc-row-${key}`)).toContainText('statt veganer Feta');

  // AC-063: a new article from the swap window.
  const cucumber = await rowKey(pantryRow(page, 'Gurke'));
  const fresh = `Snackgurke ${unique()}`;
  await tid(page, `pc-row-${cucumber}-swap`).click();
  await tid(page, 'pc-swap-article-search-input').fill(fresh);
  await tid(page, 'pc-swap-article-search-create-article').click();
  await expect(tid(page, `pc-row-${cucumber}`)).toContainText(fresh);
  await expect(tid(page, `pc-row-${cucumber}`)).toContainText('statt Gurke');

  await tid(page, 'pc-apply').click();
  await expect(toastMessage(page)).toHaveText('2 Artikel auf der Liste');

  // The recipe stays as it was.
  await expect(tid(page, 'recipe-ingredients')).toContainText('veganer Feta');
  await expect(tid(page, 'recipe-ingredients')).toContainText('Gurke');
  await expect(tid(page, 'recipe-ingredients')).not.toContainText('Snackgurke');

  // On the list: "Feta" with the recipe as Herkunft, no "veganer Feta".
  await nav(page, 'liste');
  await expect(openItem(page, fresh)).toBeVisible();
  await expect(openItem(page, 'veganer Feta')).toHaveCount(0);
  await openItem(page, 'Feta').click();
  await expect(tid(page, 'item-sheet-origins')).toContainText('Salat');
  await tid(page, 'item-sheet-done').click();
});
