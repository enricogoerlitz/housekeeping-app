import type { Page } from '@playwright/test';

import {
  createTestHousehold,
  deleteTestHousehold,
  expect,
  openInHousehold,
  test,
  tid,
  unique,
} from './helpers';

// Code review 03.12. (release December), finding 6 and section 3: "Aus Rezept übernehmen" counts
// "1 Zutat" (not "1 Zutaten") and searches in the large window, whose height stays while typing
// changes the hits. In a household of its own.

let household: { id: string; name: string };
test.beforeEach(async ({ page }) => {
  made = 0;
  const name = `Zutaten ${unique()}`;
  household = { id: await createTestHousehold(name), name };
  await openInHousehold(page, household);
});
test.afterEach(() => deleteTestHousehold(household.id));

let made = 0;

async function newRecipe(page: Page, title: string, ingredients?: string): Promise<void> {
  await page.goto('/rezepte');
  // The list is there once the recipes of the household have come from the cache; a title typed
  // before that can go with the screen's first render.
  await expect(tid(page, made === 0 ? 'recipes-empty' : 'recipe-count')).toBeVisible();
  await tid(page, 'recipe-new').click();
  await tid(page, 'new-recipe-title').fill(title);
  await expect(tid(page, 'new-recipe-title')).toHaveValue(title);
  if (ingredients) {
    await tid(page, 'new-recipe-open-ingredients').click();
    await tid(page, 'new-recipe-ingredients').fill(ingredients);
    await expect(tid(page, 'new-recipe-ingredients-preview-0')).toBeVisible();
  }
  await tid(page, 'new-recipe-save').click();
  await expect(tid(page, 'recipe-title')).toHaveText(title);
  made += 1;
}

test('a recipe with one ingredient reads "1 Zutat"; the window keeps its height while searching', async ({
  page,
}) => {
  await newRecipe(page, 'Einzeln', '1 Zwiebel');
  await newRecipe(page, 'Doppelt', '1 Zwiebel\n2 Möhren');
  await newRecipe(page, 'Ziel');
  await tid(page, 'recipe-edit').click();
  await tid(page, 'recipe-copy-ingredients').click();
  const sheet = tid(page, 'copy-ingredients-sheet');
  const einzeln = page.locator('[data-testid^="copy-ingredients-hit-"]', { hasText: 'Einzeln' });
  const doppelt = page.locator('[data-testid^="copy-ingredients-hit-"]', { hasText: 'Doppelt' });
  await expect(einzeln).toContainText('1 Zutat ·');
  await expect(einzeln).not.toContainText('Zutaten');
  await expect(doppelt).toContainText('2 Zutaten ·');
  await expect(sheet).toBeVisible();
  const height = async () => Math.round((await sheet.boundingBox())?.height ?? 0);
  const before = await height();
  await tid(page, 'copy-ingredients-search').fill('Einzeln');
  await expect(doppelt).toHaveCount(0);
  await expect.poll(height).toBe(before);
});
