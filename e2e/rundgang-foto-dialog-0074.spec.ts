import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { Page } from '@playwright/test';

import { expect, freshSeed, only, open, test, tid } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0074, REQ-011 / REQ-012: adding a photo opens the same photo window everywhere (also when
// creating an activity, a restaurant or a recipe), and its tab "KI" takes an own picture as the
// template. The image model is stubbed (no paid call). A new activity is created, so the file
// starts from a fresh seed.

const here = path.dirname(fileURLToPath(import.meta.url));
const PHOTO = path.join(here, 'fixtures/eislaufen-gps.jpg');
const SYNC = { timeout: 15_000 };

only('phone');
freshSeed();

/** The photo window behind `opener`: both tabs, a file chosen and taken. */
async function chooseInWindow(page: Page, opener: string, prefix: string): Promise<void> {
  await tid(page, opener).click();
  const window = tid(page, `${prefix}-photo-window`);
  await expect(window).toBeVisible();
  await expect(window.getByRole('tab', { name: 'Bild wählen', exact: true })).toBeVisible();
  await expect(window.getByRole('tab', { name: 'KI', exact: true })).toBeVisible();
  const chooser = page.waitForEvent('filechooser');
  await tid(page, `${prefix}-photo-window-file`).click();
  await (await chooser).setFiles(PHOTO);
  await expect(tid(page, `${prefix}-photo-window-preview-new`)).toBeVisible(SYNC);
  await tid(page, `${prefix}-photo-window-apply`).click();
  await expect(tid(page, `${prefix}-photo-window`)).toBeHidden();
}

test('AC-013: „Aktivität anlegen“ → „Foto“ opens the photo window; the photo is saved with it', async ({
  page,
}) => {
  await open(page, '/aktivitaeten');
  await tid(page, 'activity-add').click();
  await tid(page, 'activity-name').fill(`Minigolf ${Date.now()}`);
  await chooseInWindow(page, 'activity-form-photo', 'activity-form');
  await expect(tid(page, 'activity-form-photo-preview')).toBeVisible();
  await tid(page, 'activity-save').click();
  await expect(tid(page, 'activity-image-photo')).toBeVisible(SYNC);
});

test('AC-013: „Restaurant anlegen“ and „Rezept anlegen“ open the same window', async ({ page }) => {
  await open(page, '/rezepte?ansicht=restaurants');
  await tid(page, 'restaurant-new').click();
  await chooseInWindow(page, 'restaurant-form-photo', 'restaurant-form');
  await expect(tid(page, 'restaurant-form-photo-preview')).toBeVisible();
  // The chosen photo is not saved yet: closing asks first.
  await tid(page, 'restaurant-sheet-close').click();
  await tid(page, 'confirm-discard-confirm').click();

  await open(page, '/rezepte');
  await tid(page, 'recipe-new').click();
  await tid(page, 'new-recipe-title').fill('Pfannkuchen mit Apfel');
  await tid(page, 'new-recipe-open-photo').click();
  await chooseInWindow(page, 'new-recipe-photo-pick', 'new-recipe');
  await expect(tid(page, 'new-recipe-photo-state')).toHaveText('Foto gewählt');
});

test('AC-014: in „KI“ an own picture goes along as the template', async ({ page }) => {
  const fake = readFileSync(PHOTO).toString('base64');
  let sent: { image?: string; prompt?: string } = {};
  await page.route('**/functions/v1/ai-image', async (route) => {
    sent = route.request().postDataJSON() as typeof sent;
    await route.fulfill({ json: { images: [fake], failed: 0 } });
  });
  await open(page, `/aktivitaet/${seedIds['act-eislaufen']}`);
  await tid(page, 'activity-photo-change').click();
  await page.getByRole('tab', { name: 'KI' }).click();
  const chooser = page.waitForEvent('filechooser');
  await tid(page, 'activity-photo-window-ai-reference').click();
  await (await chooser).setFiles(PHOTO);
  await expect(tid(page, 'activity-photo-window-ai-reference-preview')).toBeVisible(SYNC);
  await tid(page, 'activity-photo-window-ai-prompt').fill('wie ein Food-Foto');
  await tid(page, 'activity-photo-window-ai-create').click();
  await expect(tid(page, 'activity-photo-window-ai-variant-0')).toBeVisible(SYNC);
  expect(sent.prompt).toBe('wie ein Food-Foto');
  expect(sent.image?.length ?? 0).toBeGreaterThan(0);
});
