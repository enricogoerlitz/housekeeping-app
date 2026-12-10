import type { Page } from '@playwright/test';

import {
  accessToken,
  ACTIVE,
  expect,
  only,
  open,
  rpc,
  settle,
  supabaseFetch,
  test,
  tid,
  TODAY,
  unique,
} from './helpers';
import { seedIds } from './seed-ids';

// Spec 0114 "Runde 5: Navigation": pages, windows and the ways back on a phone. Recipes made here
// are named "Runde5 …" and deleted afterwards.

only('phone');
test.use({
  viewport: { width: 390, height: 844 },
  screen: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
});

/** A recipe of the demo household; `remove` deletes it whatever the test left. */
async function recipe(title: string): Promise<{ id: string; remove: () => Promise<void> }> {
  const token = await accessToken('enrico');
  const created = await supabaseFetch('/rest/v1/recipes', {
    method: 'POST',
    token,
    body: { household_id: seedIds['hh-demo'], title },
    headers: { prefer: 'return=representation' },
  });
  expect(created.ok, `insert answered ${created.status}`).toBe(true);
  const id = ((await created.json()) as { id: string }[])[0]?.id ?? '';
  return {
    id,
    remove: async () => {
      await rpc(token, 'delete_recipe', { recipe_id: id, today: TODAY }).catch(() => undefined);
    },
  };
}

async function deleteShownRecipe(page: Page): Promise<void> {
  await tid(page, 'recipe-more').click();
  await page.locator('[role="menuitem"]').filter({ hasText: 'Löschen' }).click();
  await tid(page, 'confirm-delete-recipe-confirm').click();
  await expect(tid(page, 'recipe-more')).toHaveCount(0);
  await page.waitForTimeout(900);
}

test.describe('REQ-001: a deleted recipe does not come back (R-03)', () => {
  test('AC-001: opened by its address, deleted, Back does not show it', async ({ page }) => {
    const title = `Runde5 Löschtest ${unique()}`;
    const made = await recipe(title);
    try {
      await open(page, '/');
      await page.goto(`/rezept/${made.id}`);
      await expect(tid(page, 'recipe-title')).toHaveText(title);
      await settle(page);
      await deleteShownRecipe(page);
      await page.goBack();
      await page.waitForTimeout(900);
      await expect(page.locator(`[data-testid="recipe-title"]${ACTIVE}`)).toHaveCount(0);
    } finally {
      await made.remove();
    }
  });

  test('AC-002: opened from "Erleben", deleted, Forward shows "gibt es nicht mehr"', async ({
    page,
  }) => {
    const title = `Runde5 Löschtest ${unique()}`;
    const made = await recipe(title);
    try {
      await open(page, `/erleben?suche=${encodeURIComponent(title)}`);
      await page.getByText(title, { exact: true }).first().click();
      await expect(tid(page, 'recipe-title')).toHaveText(title);
      await settle(page);
      await deleteShownRecipe(page);
      await page.goForward();
      await page.waitForTimeout(900);
      await expect(page.locator(`[data-testid="recipe-title"]${ACTIVE}`)).toHaveCount(0);
      await expect(tid(page, 'recipe-not-found')).toBeVisible();
    } finally {
      await made.remove();
    }
  });
});

/** The entry window of the bell's first notice of a recipe entry, on the Übersicht. */
async function entryFromBell(page: Page): Promise<void> {
  await open(page, '/');
  await tid(page, 'notices-bell').click();
  const notice = page
    .locator(
      '[data-testid="notice-prep"], [data-testid="notice-cook"], [data-testid="notice-entryReminder"]',
    )
    .first();
  await expect(notice).toBeVisible();
  await notice.locator('[data-testid^="notice-open-"]').click();
  await expect(tid(page, 'entry-sheet')).toBeVisible();
  await page.waitForTimeout(400);
}

test('REQ-003, AC-004: a page opened from a notice\'s entry window lies over it, back it stands (R-04)', async ({
  page,
}) => {
  await entryFromBell(page);
  await tid(page, 'entry-open-recipe').click();
  await expect(tid(page, 'recipe-title')).toBeVisible();
  await page.waitForTimeout(600);
  await expect(page.locator('[data-testid="entry-sheet"]:visible')).toHaveCount(0);
  await tid(page, 'back').click();
  await expect(tid(page, 'today-screen')).toBeVisible();
  await expect(tid(page, 'entry-sheet')).toBeVisible();
});

test.describe('REQ-013: one way out of the editor (R-17)', () => {
  test('AC-017, AC-018: "Abbrechen" left, "Speichern" right, no back; cancelled "‹ Erleben" again', async ({
    page,
  }) => {
    await open(page, '/erleben');
    await open(page, `/rezept/${seedIds['rec-lasagne']}`);
    await expect(tid(page, 'recipe-title')).toHaveText('Lasagne');
    await tid(page, 'recipe-edit').click();
    const cancel = tid(page, 'recipe-edit-cancel');
    const save = tid(page, 'recipe-edit-save');
    await expect(cancel).toBeVisible();
    await expect(page.locator(`[data-testid="back"]${ACTIVE}`)).toHaveCount(0);
    const [left, right] = await Promise.all([cancel.boundingBox(), save.boundingBox()]);
    expect(left?.x ?? 999).toBeLessThan(60);
    expect(right?.x ?? 0).toBeGreaterThan(250);
    await cancel.click();
    await expect(tid(page, 'recipe-edit')).toBeVisible();
    await expect(tid(page, 'back-label')).toHaveText('Erleben');
  });
});

test('REQ-014, AC-019, AC-020: leafing "Wie war\'s?" keeps the card\'s height and ‹ › in their places (V-30)', async ({
  page,
}) => {
  await open(page, '/');
  const next = tid(page, 'today-recap-next');
  const previous = tid(page, 'today-recap-previous');
  const card = tid(page, 'today-recap');
  await next.scrollIntoViewIfNeeded();
  // From the first card with "Passt so" (the taller kind) on: at the end of the page a shorter
  // card pulled everything above it down (iPhone, review 4).
  for (let tap = 0; tap < 5 && !(await card.getByText('Passt so').isVisible()); tap += 1)
    await next.click();
  const at = async () => {
    const [n, p, c] = await Promise.all([
      next.boundingBox(),
      previous.boundingBox(),
      card.boundingBox(),
    ]);
    return [n?.x, n?.y, p?.x, p?.y, c?.height].map((value) => Math.round(value ?? 0)).join(',');
  };
  const places = new Set([await at()]);
  for (let tap = 0; tap < 10; tap += 1) {
    await next.click();
    await page.waitForTimeout(250);
    places.add(await at());
  }
  await expect(tid(page, 'today-recap-position')).toHaveText(/^1\d von /);
  expect([...places]).toEqual([...places].slice(0, 1));
});
