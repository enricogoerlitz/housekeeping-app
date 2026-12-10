import type { Page } from '@playwright/test';

import {
  endShoppingRuns,
  expect,
  goOffline,
  only,
  open,
  openItem,
  test,
  tid,
  tidPrefix,
  toastMessage,
} from './helpers';

// Spec 0102 "Ein andermal einkaufen": ⋯ › "Ein andermal einkaufen" takes an item out of this
// Einkaufsgang only. Since spec 0108 the Einkaufsgang is the household's and kept at the server:
// each test starts and leaves the demo household without one. It only needs one open item on the
// demo list.

only('phone');

test.beforeEach(async () => {
  await endShoppingRuns();
});
test.afterEach(async () => {
  await endShoppingRuns();
});

/** Opens "Einkaufen" and returns the first open row of an area: its id and article name. */
async function startShopping(page: Page): Promise<{ id: string; name: string }> {
  await tid(page, 'start-shopping').click();
  const more = tidPrefix(page, 'sm-more-').first();
  await expect(more).toBeVisible();
  const id = ((await more.getAttribute('data-testid')) ?? '').replace(/^sm-more-/, '');
  const name = (await tid(page, `sm-item-${id}-check`).getAttribute('aria-label')) ?? '';
  expect(name).not.toBe('');
  return { id, name };
}

async function postpone(page: Page, id: string): Promise<void> {
  await tid(page, `sm-more-${id}`).click();
  await page.getByText('Ein andermal einkaufen').click();
}

test('AC-001 / AC-002 / AC-011 / AC-012 / AC-013: away for today, „Rückgängig“, back from the end', async ({
  page,
}) => {
  await open(page, '/liste');
  const { id, name } = await startShopping(page);
  await expect(tid(page, 'sm-later-toggle')).toHaveCount(0);

  await postpone(page, id);
  await expect(tid(page, `sm-item-${id}`)).toBeHidden();
  await expect(toastMessage(page)).toHaveText(`„${name}“ ein andermal`);
  await tid(page, 'toast-action').click();
  await expect(tid(page, `sm-item-${id}`)).toBeVisible();
  await expect(tid(page, 'sm-later-toggle')).toHaveCount(0);

  await postpone(page, id);
  await expect(tid(page, 'sm-later-toggle')).toHaveText('1 ein andermal · Zeigen');
  await tid(page, 'sm-later-toggle').click();
  await expect(tid(page, 'sm-later-toggle')).toHaveText('1 ein andermal · Ausblenden');
  await expect(tid(page, 'sm-later').locator(`[data-testid="sm-item-${id}"]`)).toBeVisible();
  await tid(page, `sm-today-${id}`).click();
  await expect(tid(page, `sm-more-${id}`)).toBeVisible();
  await expect(tid(page, 'sm-later-toggle')).toHaveCount(0);
});

test('AC-003 / AC-007, AC-005 (0108): survives a reload and leaving "Einkaufen"', async ({
  page,
}) => {
  await open(page, '/liste');
  const { id, name } = await startShopping(page);
  await postpone(page, id);
  await expect(tid(page, 'sm-later-toggle')).toHaveText('1 ein andermal · Zeigen');

  await page.reload();
  await expect(tid(page, 'sm-later-toggle')).toHaveText('1 ein andermal · Zeigen');
  await expect(tid(page, `sm-item-${id}`)).toBeHidden();

  // Spec 0108, AC-005: leaving "Einkaufen" keeps the Einkaufsgang; only "Fertig" ends it.
  await page.goBack();
  await expect(openItem(page, name).first()).toBeVisible();
  await tid(page, 'start-shopping').click();
  await expect(tid(page, 'sm-later-toggle')).toHaveText('1 ein andermal · Zeigen');
  await tid(page, 'sm-later-toggle').click();
  await tid(page, `sm-today-${id}`).click();
  await expect(tid(page, `sm-more-${id}`)).toBeVisible();
});

test('AC-004: offline it works the same, without a hint about the network', async ({ page }) => {
  await open(page, '/liste');
  await goOffline(page);
  const { id, name } = await startShopping(page);
  await postpone(page, id);
  await expect(tid(page, `sm-item-${id}`)).toBeHidden();
  await expect(toastMessage(page)).toHaveText(`„${name}“ ein andermal`);
});
