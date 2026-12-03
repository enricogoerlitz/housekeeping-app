import { randomUUID } from 'node:crypto';

import type { Page } from '@playwright/test';

import {
  accessToken,
  ACTIVE,
  createTestHousehold,
  deleteTestHousehold,
  expect,
  isPhone,
  openInHousehold,
  rpc,
  test,
  tid,
  unique,
} from './helpers';

// Spec 0074, REQ-004 and REQ-006: the heart on recipe tiles and rows, and the mouse wheel beside
// the list. In a household of its own, deleted afterwards.

const household = { id: '', name: `Erleben ${unique()}` };
const recipes = Array.from({ length: 20 }, (_, index) => ({
  id: randomUUID(),
  title: `Gericht ${String(index + 1).padStart(2, '0')}`,
}));
const first = recipes[0]!.id;

test.beforeAll(async () => {
  household.id = await createTestHousehold(household.name);
  await rpc(await accessToken('enrico'), 'apply_changes', {
    p_household_id: household.id,
    p_ops: recipes.map((row) => ({ kind: 'insert', table: 'recipes', row })),
  });
});
test.afterAll(async () => {
  if (household.id) await deleteTestHousehold(household.id);
});

async function openRecipes(page: Page): Promise<void> {
  await openInHousehold(page, household);
  await page.goto('/erleben?sortierung=name');
  await expect(tid(page, `recipe-card-${first}`)).toBeVisible();
}

test('AC-008: the heart on a recipe tile and row makes it a favourite without opening it', async ({
  page,
}) => {
  await openRecipes(page);
  const heart = tid(page, `recipe-card-${first}-favorite`);
  await tid(page, 'recipe-view-tiles').click();
  await heart.click();
  await expect(heart).toHaveAttribute('aria-label', 'Favorit');
  await expect(page).toHaveURL(/\/erleben/);

  await tid(page, 'recipe-view-list').click();
  await expect(heart).toHaveAttribute('aria-label', 'Favorit');
  await heart.click();
  await expect(heart).toHaveAttribute('aria-label', 'Als Favorit markieren');
  await expect(page).toHaveURL(/\/erleben/);
});

test('AC-006: the mouse wheel over the free margin beside the tiles scrolls them', async ({
  page,
}) => {
  test.skip(isPhone(page), 'there is no margin on a phone');
  await page.setViewportSize({ width: 1900, height: 900 });
  await openRecipes(page);
  const list = page.locator(`[data-testid="recipe-list"]${ACTIVE}`).first();
  expect(await list.evaluate((node) => node.scrollTop)).toBe(0);
  await page.mouse.move(1860, 500);
  await page.mouse.wheel(0, 400);
  await expect.poll(() => list.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
});
