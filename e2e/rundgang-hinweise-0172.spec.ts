import type { Page } from '@playwright/test';

import { expect, only, open, test, tid, toastMessage } from './helpers';

// Spec 0172 "Rückgängig nur bei Löschen": after a deliberate „Anlegen“ / „Speichern“ in a window
// no hint stands in the way; a one-tap change keeps its „Rückgängig“. No fresh seed: the chore
// has a name of its own, so the file runs against any local database.

only('phone');

const CHORE_ROW = '[data-testid^="chore-"][role="button"]';
const NAME = `R0172 Fenster ${Date.now().toString(36)}`;

test.describe.configure({ mode: 'serial' });

/**
 * No hint right after the window closed. Not `toHaveCount(0)`: that waits until a hint has gone
 * by itself. A hint would come with the closing window, so a short pause is enough.
 */
async function expectNoHint(page: Page): Promise<void> {
  await page.waitForTimeout(500);
  expect(await toastMessage(page).count()).toBe(0);
}

test('AC-001: „Anlegen“ of a chore closes the window without a hint', async ({ page }) => {
  await open(page, '/haushalt');
  await tid(page, 'chore-new').click();
  await tid(page, 'chore-title').fill(NAME);
  await tid(page, 'rec-asNeeded').click();
  await tid(page, 'chore-save').click();
  await expect(tid(page, 'chore-new-sheet')).toBeHidden();
  await expectNoHint(page);
  await tid(page, 'chores-tab-all').click();
  await expect(tid(page, 'chores-all').locator(CHORE_ROW).filter({ hasText: NAME })).toHaveCount(1);
});

test('AC-002: „Eintragen“ in „Was anderes erledigt?“ shows no hint', async ({ page }) => {
  await open(page, '/');
  await tid(page, 'today-spontaneous').click();
  await tid(page, 'chore-done-search-input').fill(NAME);
  await tid(page, 'chore-done-search-hits').getByText(NAME).first().click();
  await expect(tid(page, 'chore-done-chosen')).toContainText(NAME);
  await tid(page, 'chore-done-save').click();
  await expect(tid(page, 'chore-done-sheet')).toBeHidden();
  await expectNoHint(page);
});

test('AC-003: „Erledigt“ in one tap keeps „Rückgängig“', async ({ page }) => {
  await open(page, '/haushalt');
  await tid(page, 'chores-tab-all').click();
  await tid(page, 'chores-all').locator(CHORE_ROW).filter({ hasText: NAME }).first().click();
  await tid(page, 'chore-done').click();
  await expect(toastMessage(page)).toHaveText(`„${NAME}“ erledigt`);
  await expect(tid(page, 'toast-action')).toHaveText('Rückgängig');
});
