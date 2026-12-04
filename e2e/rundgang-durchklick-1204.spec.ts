import type { Page, Route } from '@playwright/test';

import {
  ACTIVE,
  createTestHousehold,
  deleteAiChatRow,
  deleteTestHousehold,
  expect,
  forgetAiChatDeletions,
  insertAiChat,
  nav,
  openInHousehold,
  test,
  tid,
  toastMessage,
  unique,
} from './helpers';

// Final walk-through of 04.12.2026: small things the click-through found. A household of its own.

const household = { id: '', name: `E2E Durchklick ${unique()}` };
const rows: string[] = [];

test.beforeAll(async () => {
  household.id = await createTestHousehold(household.name);
});
test.afterEach(() => {
  for (const id of rows.splice(0)) deleteAiChatRow(id);
});
test.afterAll(async () => {
  if (!household.id) return;
  forgetAiChatDeletions(household.id);
  await deleteTestHousehold(household.id);
});

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
};

/** `delete` of ai-agent waits for `answer`: the server's reply, or a failure. */
async function holdDelete(page: Page): Promise<(ok: boolean) => void> {
  let answer: (ok: boolean) => void = () => {};
  const decided = new Promise<boolean>((resolve) => {
    answer = resolve;
  });
  await page.route('**/functions/v1/ai-agent', async (route: Route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: CORS });
      return;
    }
    const ok = await decided;
    await route.fulfill(
      ok
        ? { status: 200, headers: CORS, json: { deleted: 1 } }
        : { status: 503, headers: CORS, json: { error: 'ai_unavailable' } },
    );
  });
  return (ok) => answer(ok);
}

async function deleteFromHistory(page: Page, id: string): Promise<void> {
  await tid(page, `agent-history-${id}-more`).click();
  await tid(page, `agent-history-${id}-more-delete`).click();
  await tid(page, 'agent-history-confirm-confirm').click();
}

test('"Verlauf": a deleted chat goes at once and comes back with a hint when deleting fails', async ({
  page,
  allowConsoleError,
}) => {
  allowConsoleError(/status of 503/);
  const id = insertAiChat({ householdId: household.id, title: 'Brunch am Sonntag' });
  rows.push(id);
  const answer = await holdDelete(page);
  await openInHousehold(page, household);
  await page.goto('/ki-agent');
  await tid(page, 'agent-history-open').click();
  await expect(tid(page, `agent-history-${id}`)).toBeVisible();

  await deleteFromHistory(page, id);
  // Before the server answered.
  await expect(tid(page, `agent-history-${id}`)).toHaveCount(0);
  answer(false);
  await expect(toastMessage(page)).toHaveText('Löschen hat nicht geklappt – bitte noch einmal.');
  await expect(tid(page, `agent-history-${id}`)).toBeVisible();
});

test('"Verwalten" names the page it leads back to, like its sub pages', async ({ page }) => {
  await openInHousehold(page, household);
  await nav(page, 'rezepte');
  await page.locator(`[data-testid="header-manage"]${ACTIVE}`).click();
  await expect(tid(page, 'manage-screen')).toBeVisible();
  const label = page.locator(`[data-testid="back-label"]${ACTIVE}`);
  await expect(label).toHaveText('Erleben');
  await page.locator(`[data-testid="back"]${ACTIVE}`).click();
  await expect(page).toHaveURL(/\/erleben/);
});
