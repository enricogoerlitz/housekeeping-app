import { randomUUID } from 'node:crypto';

import type { Locator } from '@playwright/test';

import {
  accessToken,
  createTestHousehold,
  deleteTestHousehold,
  expect,
  openInHousehold,
  rpc,
  test,
  tid,
  unique,
} from './helpers';

// Spec 0020 (Nachtrag 04.12.): a recipe without a photo shows the chef's hat everywhere, the
// cutlery belongs to restaurants. In a household of its own, deleted afterwards.

const household = { id: '', name: `Platzhalter ${unique()}` };
const recipe = { id: randomUUID(), title: 'Linsen ohne Foto', steps: [{ text: 'Kochen.' }] };

test.beforeAll(async () => {
  household.id = await createTestHousehold(household.name);
  await rpc(await accessToken('enrico'), 'apply_changes', {
    p_household_id: household.id,
    p_ops: [{ kind: 'insert', table: 'recipes', row: recipe }],
  });
});
test.afterAll(async () => {
  if (household.id) await deleteTestHousehold(household.id);
});

/** The outlines of the first symbol in `box`: equal outlines, equal symbol. */
async function symbol(box: Locator): Promise<string> {
  const svg = box.locator('svg').first();
  await expect(svg).toBeVisible();
  return svg.evaluate((node) =>
    [...node.querySelectorAll('path')].map((part) => part.getAttribute('d')).join(' '),
  );
}

test('a recipe without a photo shows the chef hat on its page, tile and row', async ({ page }) => {
  await openInHousehold(page, household);
  await page.goto(`/rezept/${recipe.id}`);
  const hat = await symbol(tid(page, 'start-cooking'));
  expect(await symbol(tid(page, 'recipe-photo'))).toBe(hat);

  await page.goto('/erleben');
  const card = tid(page, `recipe-card-${recipe.id}`).first();
  await tid(page, 'recipe-view-tiles').click();
  expect(await symbol(card)).toBe(hat);
  await tid(page, 'recipe-view-list').click();
  expect(await symbol(card)).toBe(hat);
});
