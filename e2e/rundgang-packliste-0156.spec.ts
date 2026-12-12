import type { Locator, Page } from '@playwright/test';

import { expect, open, openManaged, test, tid, tidPrefix, unique } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0156, REQ-009 (R-19) in Zuhause: „+ Packstück“ at a bag of the packing list stays open
// after „Anlegen“, so items go in one after another. The items are named „Sport0156 …“ and
// removed again, so it runs on a shared local database too.

const MALLORCA = seedIds['trip-mallorca'];

function tripItem(page: Page, name: string): Locator {
  return page.locator(
    `[data-testid^="trip-item-"][data-testid$="-check"][aria-label^="${name}"]:not([inert] *):visible`,
  );
}

function strand(page: Page): Locator {
  return tidPrefix(page, 'trip-bag-')
    .filter({ has: page.locator('[data-testid$="-counter"]') })
    .filter({ hasText: 'Strand' });
}

async function openMallorca(page: Page): Promise<void> {
  await open(page, '/');
  await openManaged(page, 'trips');
  await tid(page, `trip-${MALLORCA}`).click();
  await expect(tid(page, 'trip-window-title')).toHaveText('Urlaub Mallorca');
}

async function removeItem(page: Page, name: string, last = true): Promise<void> {
  const check = tripItem(page, name).first();
  const id = (await check.getAttribute('data-testid'))?.replace(/^trip-item-|-check$/g, '');
  await tid(page, `trip-item-${id}-more`).click();
  await tid(page, `trip-item-${id}-more-remove`).click();
  await tid(page, 'confirm-remove-packing-item-confirm').click();
  await expect(page.locator(`[data-testid="trip-item-${id}-check"]`)).toHaveCount(0);
  if (last) await expect(tripItem(page, name)).toHaveCount(0);
}

test('AC-018, AC-019: Packstücke one after another', async ({ page }) => {
  const tag = unique();
  const pullover = `Sport0156 Pullover ${tag}`;
  const socks = `Sport0156 Socken ${tag}`;
  await openMallorca(page);
  // Left by an earlier run that stopped halfway.
  for (let round = 0; round < 6 && (await tripItem(page, 'Sport0156').count()) > 0; round += 1) {
    await removeItem(page, 'Sport0156', false);
  }

  // AC-019: nothing typed yet, „Anlegen“ says „Name fehlt“.
  await strand(page).locator('[data-testid$="-add"]').click();
  await tid(page, 'trip-add-item-save').click();
  await expect(tid(page, 'trip-add-item-sheet')).toContainText('Name fehlt');

  // AC-018: Return, then „Anlegen“; the window stays open with an empty field.
  const field = tid(page, 'trip-add-item-name');
  await field.fill(pullover);
  await field.press('Enter');
  await expect(tripItem(page, pullover)).toHaveCount(1);
  await expect(tid(page, 'trip-add-item-sheet')).toBeVisible();
  await expect(field).toHaveValue('');
  await expect(field).toBeFocused();
  await field.fill(`2 ${socks}`);
  await tid(page, 'trip-add-item-save').click();
  await expect(tripItem(page, socks)).toHaveCount(1);
  await expect(field).toHaveValue('');
  await expect(tid(page, 'trip-add-item-added')).toContainText(pullover);
  await expect(tid(page, 'trip-add-item-added')).toContainText(socks);
  await expect(tid(page, 'trip-add-item-done')).toHaveText('Fertig');

  // AC-019: Return in the empty field closes.
  await field.press('Enter');
  await expect(tid(page, 'trip-add-item-sheet')).toHaveCount(0);

  await removeItem(page, pullover);
  await removeItem(page, socks);
});
