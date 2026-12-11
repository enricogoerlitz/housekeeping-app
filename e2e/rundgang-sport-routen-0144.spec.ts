import type { Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import { expect, isPhone, setNetwork, test, tid } from './helpers';

// Spec 0144, REQ-003 to REQ-009 on the Sport build: Routen in the
// Trainingsmodus, „Fertig“, the page, the row in „Trainings“, „Fortschritt“ and the Mitschrift.
// Trainings are named „Sport0144 …“ and deleted at the end (shared local database, no reset).

const SPORT = process.env.E2E_SPORT_URL ?? `http://127.0.0.1:${E2E_SPORT_PORT}`;
const PREFIX = 'Sport0144';

async function signIn(page: Page): Promise<void> {
  await page.goto(`${SPORT}/`);
  await tid(page, 'login-dev-nadja').click();
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
}

async function removeLeftovers(page: Page): Promise<void> {
  await page.goto(`${SPORT}/sport/trainings`);
  await expect(tid(page, 'sport-trainings')).toBeVisible({ timeout: 60_000 });
  const leftovers = tid(page, 'sport-trainings')
    .locator('[data-testid^="workout-"]')
    .filter({ hasText: PREFIX });
  for (let round = 0; round < 20 && (await leftovers.count()) > 0; round += 1) {
    await leftovers.first().click();
    await tid(page, 'workout-page-delete').click();
    await expect(tid(page, 'sport-trainings')).toBeVisible();
  }
  await page.goto(`${SPORT}/sport`);
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
  await expect(tid(page, 'sport-training-bar')).toHaveCount(0, { timeout: 30_000 });
}

async function start(page: Page, sport: string, name: string): Promise<void> {
  await tid(page, isPhone(page) ? 'tab-starten' : 'sport-add').click();
  await expect(tid(page, 'training-start-sheet')).toBeVisible();
  await tid(page, `training-start-sport-${sport}`).click();
  await tid(page, 'training-start-name').fill(name);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'training')).toBeVisible();
}

// One status per route card; the newest route stands first.
const routeCards = (page: Page) => page.locator('[data-testid^="route-status-"]:visible');
const status = (page: Page) => routeCards(page).first();
const newest = (page: Page) =>
  page
    .locator('[data-testid^="route-"]:visible')
    .filter({ has: status(page) })
    .filter({ has: page.locator('[data-testid^="route-edit-"]') })
    .first();

test.afterEach(async ({ page, context }) => {
  await setNetwork(context, true);
  await removeLeftovers(page);
});

test('AC-009, AC-010, AC-024, AC-014, AC-017, AC-022: Bouldern live, Fertig, row and Fortschritt', async ({
  page,
  context,
}) => {
  await signIn(page);
  await removeLeftovers(page);
  await start(page, 'bouldering', `${PREFIX} Bouldern`);

  // AC-009: a tap on „6A“ adds an open route on top.
  await expect(tid(page, 'routes-empty')).toBeVisible();
  await tid(page, 'routes-grade-6A').click();
  await expect(routeCards(page)).toHaveCount(1);
  await expect(newest(page)).toContainText('6A');
  await expect(status(page)).toHaveText('0 Versuche');

  // AC-010: two attempts and „Top“ → „Top · 3 Versuche“; a new route with „Top“ at once → „Flash“.
  await newest(page).locator('[data-testid^="route-attempt-"]').click();
  await newest(page).locator('[data-testid^="route-attempt-"]').click();
  await newest(page).locator('[data-testid^="route-top-"]').click();
  await expect(status(page)).toHaveText('Top · 3 Versuche');
  await tid(page, 'routes-grade-6B+').click();
  await expect(routeCards(page)).toHaveCount(2);
  await newest(page).locator('[data-testid^="route-top-"]').click();
  await expect(status(page)).toHaveText('Flash');

  // AC-024: offline a route by colour and „Top“ waits as „wird gesendet“.
  await setNetwork(context, false);
  await tid(page, 'routes-color-yellow').click();
  await expect(routeCards(page)).toHaveCount(3);
  await newest(page).locator('[data-testid^="route-attempt-"]').click();
  await newest(page).locator('[data-testid^="route-top-"]').click();
  await expect(status(page)).toHaveText('Top · 2 Versuche');
  await expect(tid(page, 'training-sync')).toBeVisible();
  await setNetwork(context, true);
  await expect(tid(page, 'training-sync')).toHaveCount(0, { timeout: 30_000 });

  // AC-014: „Fertig“ shows Tops, Flash and the hardest grade.
  await tid(page, 'training-finish').click();
  await expect(tid(page, 'stat-tops')).toContainText('3 / 3');
  await expect(tid(page, 'stat-flashes')).toContainText('1');
  await expect(tid(page, 'stat-hardest')).toContainText('6B+');
  await expect(tid(page, 'training-finish-routes')).toContainText('6B+');
  await tid(page, 'training-finish-minutes').fill('60');
  await tid(page, 'training-finish-save').click();
  await expect(tid(page, 'workout-page')).toBeVisible();

  // REQ-005: the page shows the list without „Versuch“/„Top“.
  await expect(routeCards(page)).toHaveCount(3);
  await expect(page.locator('[data-testid^="route-top-"]:visible')).toHaveCount(0);

  // AC-017: the row in „Trainings“.
  await page.goto(`${SPORT}/sport/trainings`);
  const row = tid(page, 'sport-trainings')
    .locator('[data-testid^="workout-"]')
    .filter({ hasText: `${PREFIX} Bouldern` })
    .first();
  await expect(row.locator('[data-testid^="workout-routes-"]')).toHaveText(
    '3 Tops · 1 Flash · schwerster 6B+',
  );

  // AC-022: „Fortschritt“ has „Routen“.
  await page.goto(`${SPORT}/sport/fortschritt`);
  await expect(tid(page, 'progress-routes')).toBeVisible({ timeout: 60_000 });
  await expect(tid(page, 'progress-routes')).toContainText('Bouldern');
  await expect(tid(page, 'progress-routes')).toContainText(`3 Tops · 1 Flash · schwerster 6B+`);
});

test('AC-016, AC-013, AC-029: Klettern afterwards on the page, delete and undo, Mitschrift', async ({
  page,
}) => {
  await signIn(page);
  await removeLeftovers(page);
  await start(page, 'climbing', `${PREFIX} Klettern`);

  // AC-029: „gelb top“ from the Mitschrift becomes a route „Gelb · Top“.
  await tid(page, 'training-capture').fill('gelb top');
  await expect(tid(page, 'training-capture-status')).toHaveText('gespeichert', {
    timeout: 30_000,
  });
  await tid(page, 'training-capture-enter').click();
  await expect(tid(page, 'capture-sheet')).toBeVisible();
  await expect(tid(page, 'capture-route-0')).toContainText('Gelb · Top');
  await tid(page, 'capture-sheet-enter').click();
  await expect(tid(page, 'capture-sheet')).toHaveCount(0);
  await expect(routeCards(page)).toHaveCount(1);
  await expect(newest(page)).toContainText('Gelb');
  await expect(status(page)).toHaveText('Top');

  await tid(page, 'training-finish').click();
  await tid(page, 'training-finish-minutes').fill('45');
  await tid(page, 'training-finish-save').click();
  await expect(tid(page, 'workout-page')).toBeVisible();

  // AC-016: „Route hinzufügen“ with „7-“, „Top“ and 2 attempts.
  await tid(page, 'routes-add').click();
  await expect(tid(page, 'route-editor')).toBeVisible();
  await tid(page, 'route-grade').fill('7-');
  await tid(page, 'route-result-top').click();
  await tid(page, 'route-attempts-more').click();
  await tid(page, 'route-attempts-more').click();
  await expect(tid(page, 'route-attempts')).toHaveText('2');
  await tid(page, 'route-save').click();
  await expect(tid(page, 'route-editor')).toHaveCount(0);
  await expect(routeCards(page)).toHaveCount(2);
  await expect(newest(page)).toContainText('7-');
  await expect(status(page)).toHaveText('Top · 2 Versuche');

  // AC-013: „Route löschen“ and „Rückgängig“.
  await newest(page).locator('[data-testid^="route-edit-"]').click();
  await tid(page, 'route-delete').click();
  await expect(routeCards(page)).toHaveCount(1);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(routeCards(page)).toHaveCount(2);
  await expect(newest(page)).toContainText('7-');
});
