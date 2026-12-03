import type { SearchIndexReply } from '@housekeeping/core';
import type { Page } from '@playwright/test';

import { expect, fulfilFunction, open, openSettings, requestBody, test, tid } from './helpers';

// Spec 0078, REQ-005: the state of the agent's search, with `search-embeddings` answered here. No
// test writes anything.

const TOTAL = 808;

/** The function with `missing` stale entries; each pass embeds `pass` of them. */
async function searchIndex(page: Page, missing: number, pass = 200) {
  const fake = { missing, pass, asked: [] as string[], lastError: null as string | null };
  await page.route('**/functions/v1/search-embeddings', async (route) => {
    const action = String(requestBody(route).action);
    fake.asked.push(action);
    const embedded = action === 'status' ? 0 : Math.min(fake.pass, fake.missing);
    fake.missing -= embedded;
    // A pass takes a moment, so the line can be seen.
    if (action !== 'status') await new Promise((resolve) => setTimeout(resolve, 600));
    const reply: SearchIndexReply = {
      total: TOTAL,
      current: TOTAL - fake.missing,
      open: fake.missing,
      running: 0,
      failed: 0,
      lastError: fake.lastError,
      embedded,
    };
    await fulfilFunction(route, 200, reply);
  });
  return fake;
}

test('AC-010: the settings show the state; "Jetzt aktualisieren" ends at "808 von 808 aktuell"', async ({
  page,
}) => {
  const fake = await searchIndex(page, 3, 2);
  await open(page, '/einstellungen?abschnitt=ki');
  const summary = tid(page, 'search-index-summary');
  await expect(summary).toHaveText('805 von 808 aktuell');
  await tid(page, 'search-index-update').click();
  await expect(summary).toHaveText('1 Eintrag wird vorbereitet …');
  await expect(summary).toHaveText('808 von 808 aktuell');
  expect(fake.asked.slice(0, 3)).toEqual(['status', 'retry', 'run']);
});

test('AC-008: the settings name the last error', async ({ page }) => {
  const fake = await searchIndex(page, 3, 0);
  fake.lastError = 'foundry_500';
  await open(page, '/');
  await openSettings(page);
  if (await page.getByTestId('settings-nav-ai').isVisible())
    await tid(page, 'settings-nav-ai').click();
  await expect(tid(page, 'search-index-error')).toHaveText(
    'Letzter Fehler: Der KI-Dienst hat mit Fehler 500 geantwortet.',
  );
});

test('AC-011: opening the agent prepares in the background; the line goes when all is current', async ({
  page,
}) => {
  await searchIndex(page, 12, 6);
  await open(page, '/ki-agent');
  const line = tid(page, 'agent-search-index');
  await expect(line).toHaveText('6 Einträge werden vorbereitet …');
  // The field is usable at once, and nothing moves when the line goes.
  const field = tid(page, 'agent-input');
  await field.fill('Was kochen wir?');
  const before = await field.boundingBox();
  await expect(page.getByTestId('agent-search-index')).toHaveCount(0);
  expect(await field.boundingBox()).toEqual(before);
  await expect(field).toHaveValue('Was kochen wir?');
});

test('REQ-005: after a failure the line offers "Jetzt starten"', async ({ page }) => {
  const fake = await searchIndex(page, 12, 0);
  await open(page, '/ki-agent');
  const line = tid(page, 'agent-search-index');
  await expect(line).toContainText('12 Einträge fehlen in der Suche');
  fake.pass = 200;
  await tid(page, 'agent-search-index-start').click();
  await expect(page.getByTestId('agent-search-index')).toHaveCount(0);
  expect(fake.asked).toContain('retry');
});

test('AC-012, AC-015: the start asks once in the background, a reload within ten minutes not again', async ({
  page,
}) => {
  const fake = await searchIndex(page, 12);
  await open(page, '/');
  expect(fake.asked).toEqual([]);
  await expect.poll(() => fake.asked, { timeout: 10_000 }).toEqual(['run']);
  await page.reload();
  await expect(tid(page, 'today-screen')).toBeVisible();
  await page.waitForTimeout(6000);
  expect(fake.asked).toEqual(['run']);
});
