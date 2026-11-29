import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { Page } from '@playwright/test';

import { expect, open, test, tid, unique } from './helpers';

// Spec 0071, REQ-004: further own photos of a recipe — "Weiteres Foto" next to "Foto ändern", the
// photo in the gallery after the cover, "Als Titelbild" and "Entfernen" on its tile. Each test works
// on its own new recipe, so the file needs no fresh seed.

const here = path.dirname(fileURLToPath(import.meta.url));
const PHOTO = path.join(here, 'fixtures/eislaufen-gps.jpg');
const SYNC = { timeout: 30_000 };

async function newRecipe(page: Page, title: string): Promise<void> {
  await open(page, '/rezepte');
  await tid(page, 'recipe-new').click();
  await tid(page, 'new-recipe-title').fill(title);
  await tid(page, 'new-recipe-save').click();
  await expect(tid(page, 'recipe-title')).toHaveText(title);
}

/** A photo from the window opened by `button`, whose test ids start with `prefix`. */
async function choosePhoto(page: Page, button: string, prefix: string): Promise<void> {
  await tid(page, button).click();
  const chooser = page.waitForEvent('filechooser');
  await tid(page, `${prefix}-photo-window-file`).click();
  await (await chooser).setFiles(PHOTO);
  await expect(tid(page, `${prefix}-photo-window-preview-new`)).toBeVisible(SYNC);
  await tid(page, `${prefix}-photo-window-apply`).click();
}

test('REQ-004: a further photo stands after the cover, becomes the cover, and goes again', async ({
  page,
}) => {
  await newRecipe(page, `Fotos ${unique()}`);
  await choosePhoto(page, 'recipe-photo-change', 'recipe');
  await expect(tid(page, 'recipe-photo').locator('img').first()).toHaveAttribute(
    'src',
    /^blob:/,
    SYNC,
  );

  await choosePhoto(page, 'recipe-photo-add', 'recipe-add');
  const tile = tid(page, 'recipe-extra-photo-0');
  await expect(tile.locator('img').first()).toHaveAttribute('src', /^blob:/, SYNC);
  await expect(tid(page, 'recipe-extra-photo-1')).toHaveCount(0);

  // "Als Titelbild": the tile now shows the former cover; still one further photo.
  await tid(page, 'recipe-extra-photo-0-cover').click();
  await expect(tid(page, 'recipe-extra-photo-0')).toBeVisible(SYNC);

  // "Entfernen" asks first, then the tile is gone.
  await tid(page, 'recipe-extra-photo-0-remove').click();
  await tid(page, 'recipe-extra-photo-0-remove-confirm-confirm').click();
  await expect(tid(page, 'recipe-extra-photo-0')).toHaveCount(0, SYNC);
  await expect(tid(page, 'recipe-photo').locator('img').first()).toHaveAttribute(
    'src',
    /^blob:/,
    SYNC,
  );
});
