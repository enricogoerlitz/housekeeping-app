import type { Page } from '@playwright/test';

import { contentReady, expect, freshSeed, open, settle, test, tid } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0077: groups of ingredients as paths ("Desserts/Waffeln") that fold, with ⋯ in the edit
// mode. Every change stays in the draft and is discarded, so the Lasagne is as before.

const LASAGNE = seedIds['rec-lasagne'];
const PIZZA = seedIds['rec-pizza-margherita'];

freshSeed();

async function edit(page: Page): Promise<void> {
  await open(page, `/rezept/${LASAGNE}`);
  await contentReady(page);
  await tid(page, 'recipe-edit').click();
  await expect(tid(page, 'recipe-group-Ragù')).toBeVisible();
}

async function groupAction(page: Page, group: string, action: string): Promise<void> {
  await tid(page, `recipe-group-menu-${group}`).click();
  await tid(page, `recipe-group-menu-${group}-${action}`).click();
}

async function rename(page: Page, from: string, to: string): Promise<void> {
  await groupAction(page, from, 'group');
  await expect(tid(page, 'recipe-group-sheet-input')).toHaveValue(from);
  await tid(page, 'recipe-group-sheet-input').fill(to);
  await tid(page, 'recipe-group-sheet-apply').click();
}

test('AC-004 / AC-005: a folded group says „11 Zutaten“, stays folded after a reload and goes onto the list', async ({
  page,
}) => {
  await open(page, `/rezept/${LASAGNE}`);
  await contentReady(page);
  const toggle = tid(page, 'ingredient-group-Ragù-toggle');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await toggle.click();
  await expect(toggle).toContainText(/\d+ Zutaten/);
  await expect(tid(page, 'ingredient-group-Ragù-body')).toHaveCount(0);
  await page.reload();
  await contentReady(page);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(tid(page, 'ingredient-group-Béchamel')).toContainText('Butter');

  await tid(page, 'recipe-to-list').click();
  await expect(tid(page, 'pantry-check-sheet')).toContainText('Rote Linsen');
  await page.keyboard.press('Escape');
  await expect(tid(page, 'pantry-check-sheet')).toBeHidden();
  await settle(page);

  // The edit mode shares the state.
  await tid(page, 'recipe-edit').click();
  await expect(tid(page, 'recipe-group-Ragù-toggle')).toHaveAttribute('aria-expanded', 'false');
});

test('AC-002 / AC-006 / AC-008: renaming nests a group, takes subgroups along and joins equal ones', async ({
  page,
}) => {
  await edit(page);
  await groupAction(page, 'Béchamel', 'group');
  await tid(page, 'recipe-group-sheet-input').fill('a/b/c/d');
  await tid(page, 'recipe-group-sheet-apply').click();
  await expect(tid(page, 'recipe-group-sheet')).toContainText('Höchstens drei Ebenen');
  await tid(page, 'recipe-group-sheet-input').fill('Lasagne/Soße');
  await tid(page, 'recipe-group-sheet-apply').click();
  await rename(page, 'Ragù', 'lasagne / Ragù');
  await expect(tid(page, 'recipe-group-lasagne/Soße')).toContainText('Butter');
  await rename(page, 'lasagne', 'Hauptgericht');
  await expect(tid(page, 'recipe-group-Hauptgericht/Ragù')).toContainText('Rote Linsen');
  await expect(tid(page, 'recipe-group-Hauptgericht/Soße')).toContainText('Butter');
  await rename(page, 'Hauptgericht/Soße', 'Hauptgericht/Ragù');
  await expect(tid(page, 'recipe-group-Hauptgericht/Ragù')).toContainText('Butter');
  await expect(tid(page, 'recipe-group-Hauptgericht/Soße')).toHaveCount(0);
});

test('AC-007: „Gruppe löschen“ asks with the number, „Rückgängig“ puts the ingredients back', async ({
  page,
}) => {
  await edit(page);
  await rename(page, 'Béchamel', 'Ragù/Béchamel');
  const rows = () => tid(page, 'recipe-rows-part-all').innerText();
  const before = await rows();
  await groupAction(page, 'Ragù', 'remove');
  await expect(tid(page, 'confirm-remove-group')).toContainText(/\d+ Zutaten löschen\?/);
  await tid(page, 'confirm-remove-group-confirm').click();
  await expect(tid(page, 'recipe-group-Ragù')).toHaveCount(0);
  await tid(page, 'toast-action').click();
  await expect(tid(page, 'recipe-group-Ragù/Béchamel')).toContainText('Butter');
  expect(await rows()).toBe(before);
});

test('REQ-003: „Untergruppe hinzufügen“ asks for the name, then for the first ingredient', async ({
  page,
}) => {
  await edit(page);
  await groupAction(page, 'Béchamel', 'subgroup');
  await tid(page, 'recipe-subgroup-sheet-input').fill('Kräuter');
  await tid(page, 'recipe-subgroup-sheet-apply').click();
  const search = tid(page, 'ingredient-article-search-input');
  await search.fill('Oregano');
  // Enter takes the first hit: wait for it and for the cursor in the field, as a person does.
  await expect(
    page.locator('[data-testid^="ingredient-article-search-hit-"]', { hasText: 'Oregano' }),
  ).toBeVisible();
  await expect(search).toBeFocused();
  await search.press('Enter');
  await expect(tid(page, 'ingredient-article-chosen')).toContainText('Oregano');
  await expect(tid(page, 'ingredient-group')).toHaveValue('Béchamel/Kräuter');
  await tid(page, 'ingredient-save').click();
  await expect(tid(page, 'recipe-group-Béchamel/Kräuter')).toContainText('Oregano');
});

test('AC-009: „Aus Rezept übernehmen“ keeps the groups of the source below its name', async ({
  page,
}) => {
  await edit(page);
  await tid(page, 'recipe-copy-ingredients').click();
  await tid(page, 'copy-ingredients-search').fill('Pizza Margherita');
  await tid(page, `copy-ingredients-hit-${PIZZA}`).click();
  await expect(tid(page, 'recipe-group-Pizza Margherita/Teig')).toContainText('Trockenhefe');
  await expect(tid(page, 'recipe-group-Pizza Margherita/Belag')).toContainText('Basilikum');
});
