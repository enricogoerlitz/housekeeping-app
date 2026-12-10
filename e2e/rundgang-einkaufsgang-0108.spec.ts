import { randomUUID } from 'node:crypto';

import type { Locator, Page } from '@playwright/test';
import { normalizeText } from '@housekeeping/core';

import {
  ACTIVE,
  accessToken,
  createTestHousehold,
  deleteTestHousehold,
  endShoppingRuns,
  expect,
  only,
  openInHousehold,
  rpc,
  secondDevice,
  setNetwork,
  shoppingCheck,
  supabaseFetch,
  test,
  tid,
  unique,
} from './helpers';
import { seedIds } from './seed-ids';

// Spec 0108 "Einkaufsgang gemeinsam und gespeichert": one Einkaufsgang per household, shared by
// Enrico and Nadja; progress, "Im Wagen" and "ein andermal" survive leaving, a reload and the
// other device; only "Fertig" ends it. A household of its own with both, deleted afterwards.

only('phone');

const SYNC = { timeout: 30_000 };
const household = { id: '', name: `E2E Einkaufsgang ${unique()}` };
const MILK = { id: randomUUID(), name: 'Gangmilch' };
const BREAD = { id: randomUUID(), name: 'Gangbrot' };
const EGGS = { id: randomUUID(), name: 'Gangeier' };

const entry = (item: { id: string; name: string }) => ({
  client_item_id: randomUUID(),
  client_article_id: item.id,
  article_name: item.name,
  name_key: normalizeText(item.name),
  contributions: [
    { id: randomUUID(), source: { kind: 'manual' }, count: 1, qty: null, unit: null, note: null },
  ],
});

test.beforeAll(async () => {
  household.id = await createTestHousehold(household.name, { withNadja: true });
  await rpc(await accessToken('enrico'), 'add_shopping_contributions', {
    p_household_id: household.id,
    p_entries: [entry(MILK), entry(BREAD), entry(EGGS)],
  });
});
test.afterAll(async () => {
  if (!household.id) return;
  // Only the last member deletes a household.
  await rpc(await accessToken('enrico'), 'remove_member', {
    household_id: household.id,
    profile_id: seedIds['m-nadja'],
  });
  await deleteTestHousehold(household.id);
});

/** The row of an item in "Einkaufen" by its article's name. */
const smRow = (page: Page, name: string): Locator =>
  page
    .locator(`[data-testid^="sm-item-"]:not([data-testid$="-check"])${ACTIVE}`)
    .filter({ hasText: name });

async function startShopping(page: Page): Promise<void> {
  await page.goto('/liste');
  await tid(page, 'start-shopping').click();
  await expect(tid(page, 'shopping-progress')).toBeVisible(SYNC);
}

async function postpone(page: Page, name: string): Promise<void> {
  const id = ((await smRow(page, name).first().getAttribute('data-testid')) ?? '').replace(
    /^sm-item-/,
    '',
  );
  await tid(page, `sm-more-${id}`).click();
  await page.getByText('Ein andermal einkaufen').click();
}

async function serverRuns(): Promise<{ id: string }[]> {
  const response = await supabaseFetch(
    `/rest/v1/shopping_runs?select=id&household_id=eq.${household.id}`,
    { token: await accessToken('enrico') },
  );
  return (await response.json()) as { id: string }[];
}

test('AC-001 / AC-002 / AC-005–AC-008 / AC-010 / AC-011 / AC-018: one gang for both, kept until "Fertig"', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  await endShoppingRuns(household.id);
  await openInHousehold(page, household);
  await startShopping(page);
  await expect(tid(page, 'shopping-progress')).toHaveText('0/3');
  await shoppingCheck(page, MILK.name).click();
  await expect(tid(page, 'shopping-progress')).toHaveText('1/3');
  await postpone(page, BREAD.name);
  await expect(tid(page, 'sm-later-toggle')).toHaveText('1 ein andermal · Zeigen');
  await expect.poll(async () => (await serverRuns()).length, SYNC).toBe(1);

  // AC-005: leaving "Einkaufen" keeps it; AC-006: a reload too.
  await page.goBack();
  await expect(tid(page, 'start-shopping')).toBeVisible();
  await tid(page, 'start-shopping').click();
  await expect(tid(page, 'shopping-progress')).toHaveText('1/2');
  await expect(tid(page, 'sm-later-toggle')).toHaveText('1 ein andermal · Zeigen');
  await page.reload();
  await expect(tid(page, 'shopping-progress')).toHaveText('1/2', SYNC);
  await expect(tid(page, 'sm-later-toggle')).toHaveText('1 ein andermal · Zeigen');

  // AC-002 / AC-011: Nadja joins the same gang and sees the same.
  const nadja = await secondDevice(browser, 'nadja');
  try {
    await openInHousehold(nadja.page, household, 'nadja');
    await startShopping(nadja.page);
    await expect(tid(nadja.page, 'shopping-progress')).toHaveText('1/2', SYNC);
    // AC-018: one number, one meaning: "kauft gerade ein" counts the Einkaufsgang, too.
    await expect(tid(nadja.page, 'shopping-active-shopper')).toHaveText(
      'Enrico (Test) kauft gerade ein · 1 von 2',
    );
    await expect(tid(nadja.page, 'sm-later-toggle')).toHaveText('1 ein andermal · Zeigen');
    expect(await serverRuns()).toHaveLength(1);

    // AC-007: Nadja's check counts for Enrico too.
    await shoppingCheck(nadja.page, EGGS.name).click();
    await expect(tid(nadja.page, 'shopping-progress')).toHaveText('2/2');
    await page.bringToFront();
    await expect(tid(page, 'shopping-progress')).toHaveText('2/2', SYNC);

    // AC-008 / AC-010: "Fertig" ends it for both: the marks go; Enrico, still in "Einkaufen", goes on
    // with a new gang.
    const [ended] = await serverRuns();
    await nadja.page.bringToFront();
    await tid(nadja.page, 'shopping-close').click();
    await expect(tid(nadja.page, 'start-shopping')).toBeVisible();
    await page.bringToFront();
    await expect(tid(page, 'sm-later-toggle')).toHaveCount(0, SYNC);
    await expect(smRow(page, BREAD.name)).toBeVisible();
    await expect(tid(page, 'shopping-progress')).toHaveText('0/1', SYNC);
    await expect
      .poll(async () => (await serverRuns()).map((run) => run.id), SYNC)
      .not.toContain(ended?.id);
  } finally {
    await nadja.context.close();
  }
});

test('AC-003 / AC-011: offline the gang starts and "ein andermal" waits; with network Nadja sees it', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  await endShoppingRuns(household.id);
  await openInHousehold(page, household);
  await page.goto('/liste');
  await expect(tid(page, 'start-shopping')).toBeVisible(SYNC);
  await setNetwork(page.context(), false);
  await tid(page, 'start-shopping').click();
  await expect(tid(page, 'shopping-progress')).toBeVisible();
  await postpone(page, BREAD.name);
  await expect(tid(page, 'sm-later-toggle')).toHaveText('1 ein andermal · Zeigen');
  expect(await serverRuns()).toHaveLength(0);

  await setNetwork(page.context(), true);
  await expect.poll(async () => (await serverRuns()).length, SYNC).toBe(1);

  const nadja = await secondDevice(browser, 'nadja');
  try {
    await openInHousehold(nadja.page, household, 'nadja');
    await startShopping(nadja.page);
    await expect(tid(nadja.page, 'sm-later-toggle')).toHaveText('1 ein andermal · Zeigen', SYNC);
  } finally {
    await nadja.context.close();
    await endShoppingRuns(household.id);
  }
});
