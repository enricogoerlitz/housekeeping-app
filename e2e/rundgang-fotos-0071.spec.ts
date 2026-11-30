import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { Page } from '@playwright/test';

import { expect, open, secondDevice, test, tid, unique } from './helpers';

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

test('REQ-012 (AC-013): a photo still loading keeps its frame; the title stands where it stays', async ({
  page,
  browser,
}) => {
  const title = `Platzhalter ${unique()}`;
  await newRecipe(page, title);
  await choosePhoto(page, 'recipe-photo-change', 'recipe');
  await expect(tid(page, 'recipe-photo').locator('img').first()).toHaveAttribute(
    'src',
    /^blob:/,
    SYNC,
  );
  const recipeUrl = new URL(page.url()).pathname;

  // A phone that has not stored the photo yet; its download waits until the test lets it go.
  const second = await secondDevice(browser, 'enrico');
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await second.page.route('**/storage/v1/object/**', async (route) => {
    await held;
    await route.continue();
  });
  await second.page.goto(recipeUrl);
  await expect(tid(second.page, 'recipe-title')).toHaveText(title, SYNC);
  const frame = tid(second.page, 'recipe-photo');
  await expect(frame).toHaveAttribute('role', 'progressbar');
  await expect(frame).toHaveAttribute('aria-label', 'Foto wird geladen');
  await expect(tid(second.page, 'recipe-photo-change')).toHaveText(/Foto ändern/);
  const before = await tid(second.page, 'recipe-title').boundingBox();

  release();
  await expect(tid(second.page, 'recipe-photo').locator('img').first()).toHaveAttribute(
    'src',
    /^blob:/,
    SYNC,
  );
  expect((await tid(second.page, 'recipe-title').boundingBox())?.y).toBe(before?.y);
  await second.context.close();
});

test('REQ-014 (AC-019): "Weiteres Foto" → KI can start from the cover ("Aktuelles Foto als Vorlage")', async ({
  page,
}) => {
  const fake = readFileSync(PHOTO).toString('base64');
  let sentImage = false;
  await page.route('**/functions/v1/ai-image', async (route) => {
    const body = route.request().postDataJSON() as { image?: string };
    sentImage = typeof body.image === 'string' && body.image.length > 0;
    await route.fulfill({ json: { images: [fake], failed: 0 } });
  });
  await newRecipe(page, `Vorlage ${unique()}`);
  await choosePhoto(page, 'recipe-photo-change', 'recipe');
  await expect(tid(page, 'recipe-photo').locator('img').first()).toHaveAttribute(
    'src',
    /^blob:/,
    SYNC,
  );

  await tid(page, 'recipe-photo-add').click();
  await page.getByRole('tab', { name: 'KI' }).click();
  const template = tid(page, 'recipe-add-photo-window-ai-from-photo');
  await expect(page.getByText('Aktuelles Foto als Vorlage')).toBeVisible();
  await template.click();
  await tid(page, 'recipe-add-photo-window-ai-create').click();
  await expect(tid(page, 'recipe-add-photo-window-ai-variant-0')).toBeVisible(SYNC);
  expect(sentImage).toBe(true);
});
