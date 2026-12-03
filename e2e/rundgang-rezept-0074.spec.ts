import type { Route } from '@playwright/test';
import type { RecipeDraftReply } from '@housekeeping/core';

import { contentReady, expect, freshSeed, only, open, test, tid } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0074, REQ-008 – REQ-010: a group of ingredients is renamed in the edit mode, "+ Zutat"
// under a group of the read view adds into it, and "Rezept importieren" works without the edit
// mode first. The AI answer is stubbed (no paid call). The tests change the Lasagne and add a
// recipe, so the file starts from a fresh seed.

const LASAGNE = seedIds['rec-lasagne'];

only('phone');
freshSeed();

test('AC-012: "+ Zutat" under „Béchamel“ adds Oregano into it, without the edit mode', async ({
  page,
}) => {
  await open(page, `/rezept/${LASAGNE}`);
  await contentReady(page);
  await tid(page, 'recipe-read-add-ingredient-Béchamel').click();
  await tid(page, 'ingredient-article-search-input').fill('Oregano');
  await page.keyboard.press('Enter');
  await tid(page, 'ingredient-amount').fill('1 TL');
  await tid(page, 'ingredient-save').click();
  await expect(tid(page, 'ingredient-sheet')).toBeHidden();
  await expect(tid(page, 'recipe-edit-save')).toHaveCount(0);
  await expect(tid(page, 'ingredient-group-Béchamel')).toContainText('Oregano');
});

test('AC-010: „Zum Schichten“ renamed in the edit mode is „Zum Belegen“ on the page', async ({
  page,
}) => {
  await open(page, `/rezept/${LASAGNE}`);
  await contentReady(page);
  await tid(page, 'recipe-edit').click();
  await tid(page, 'recipe-group-menu-Zum Schichten').click();
  await tid(page, 'recipe-group-menu-Zum Schichten-group').click();
  await tid(page, 'recipe-group-sheet-input').fill('Zum Belegen');
  await tid(page, 'recipe-group-sheet-apply').click();
  await tid(page, 'recipe-edit-save').click();
  await expect(tid(page, 'recipe-edit-save')).toHaveCount(0);
  await expect(tid(page, 'ingredient-group-Zum Belegen')).toBeVisible();
  await expect(tid(page, 'ingredient-group-Zum Schichten')).toHaveCount(0);
});

test('AC-011: „Rezept importieren“ on an empty recipe fills the draft; it saves only with „Speichern“', async ({
  page,
}) => {
  const reply: RecipeDraftReply = {
    draft: {
      title: 'Shakshuka',
      description: 'Eier in würziger Tomatensoße.',
      servings: 2,
      course: 'main',
      tags: [],
      variants: [],
      ingredients: [{ name: 'Eier', amount: '4' }],
      steps: [{ text: 'Eier in die Soße setzen' }],
    },
    sources: [],
  };
  await page.route('**/functions/v1/ai-recipe-draft', (route: Route) =>
    route.fulfill({ json: reply }),
  );
  await open(page, '/rezepte');
  await tid(page, 'recipe-new').click();
  await tid(page, 'new-recipe-title').fill('Shakshuka');
  await tid(page, 'new-recipe-save').click();
  // Spec 0076, REQ-008: the demo data has one of that name.
  await tid(page, 'known-entries-create').click();
  await expect(tid(page, 'recipe-title')).toHaveText('Shakshuka');

  // Also in ⋯ of the page (decision 3).
  await tid(page, 'recipe-more').click();
  await expect(page.getByRole('menuitem', { name: 'Rezept importieren' })).toBeVisible();
  await page.keyboard.press('Escape');
  await tid(page, 'recipe-import-empty').click();
  await expect(tid(page, 'recipe-ai-fill')).toBeVisible();
  await tid(page, 'recipe-ai-fill-field-text').fill(
    'https://www.chefkoch.de/rezepte/2/shakshuka.html',
  );
  await tid(page, 'recipe-ai-fill-submit').click();
  await tid(page, 'recipe-proposal-apply').click();
  await expect(tid(page, 'recipe-edit-save')).toBeVisible();
  await expect(tid(page, 'recipe-ingredients')).toContainText('Eier');
  await tid(page, 'recipe-edit-save').click();
  await expect(tid(page, 'recipe-edit-save')).toHaveCount(0);
  await expect(tid(page, 'recipe-ingredients')).toContainText('Eier');
});
