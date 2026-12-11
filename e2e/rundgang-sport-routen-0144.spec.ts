import type { Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import { expect, isPhone, setNetwork, test, tid } from './helpers';

// Spec 0144, REQ-003 to REQ-009 on the Sport build: Routen on the training's page, the row in
// „Trainings“, „Fortschritt“ and the Mitschrift. Since spec 0148 there is no Trainingsmodus and no
// „Fertig“ (so no Fertig numbers, AC-014): routes are entered live on the one page, the duration is
// a chip there. Trainings are named „Sport0144 …“ and deleted at the end (shared local database, no reset).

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
    await tid(page, 'workout-page-more').click();
    await tid(page, 'workout-page-more-delete').click();
    await tid(page, 'workout-delete-confirm').click();
    await expect(tid(page, 'sport-trainings')).toBeVisible();
  }
  await page.goto(`${SPORT}/sport`);
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
}

async function start(page: Page, sport: string, name: string): Promise<void> {
  await tid(page, isPhone(page) ? 'tab-starten' : 'sport-add').click();
  await expect(tid(page, 'training-start-sheet')).toBeVisible();
  // Spec 0150: the sport chip may sit behind „Mehr …“ on the phone; „Leer“ starts without a plan.
  const chip = tid(page, `training-start-sport-${sport}`);
  if (!(await chip.isVisible())) await tid(page, 'training-start-sport-more').click();
  await chip.click();
  const empty = tid(page, 'training-start-empty');
  if (await empty.isVisible()) await empty.click();
  await tid(page, 'training-start-name').fill(name);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'workout-page')).toBeVisible();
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

test('AC-009, AC-010, AC-024, AC-017, AC-022: Bouldern live, row and Fortschritt', async ({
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
  await expect(tid(page, 'workout-page-sync')).toBeVisible();
  await setNetwork(context, true);
  await expect(tid(page, 'workout-page-sync')).toHaveCount(0, { timeout: 30_000 });

  // The duration is a chip on the page; the list of routes stays as it is.
  await tid(page, 'workout-page-duration').click();
  await tid(page, 'duration-minutes').fill('60');
  await tid(page, 'duration-save').click();
  await expect(tid(page, 'workout-page-duration')).toContainText('Dauer 60 min');
  await expect(routeCards(page)).toHaveCount(3);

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

test('AC-013, AC-016, AC-029: Klettern with the Mitschrift, edit a route, delete and undo', async ({
  page,
}) => {
  await signIn(page);
  await removeLeftovers(page);
  await start(page, 'climbing', `${PREFIX} Klettern`);

  // AC-029: „gelb top“ from the Mitschrift becomes a route „Gelb · Top“ (spec 0149: straight in;
  // spec 0157: through the capture sheet).
  await tid(page, 'workout-page-capture-open').click();
  await tid(page, 'capture-sheet-text').fill('gelb top');
  await tid(page, 'capture-sheet-submit').click();
  await expect(tid(page, 'toast-message')).toHaveText('1 Route eingetragen');
  await expect(routeCards(page)).toHaveCount(1);
  await expect(newest(page)).toContainText('Gelb');
  await expect(status(page)).toHaveText('Top');

  // AC-016: a route is changed in its editor: grade „7-“, two attempts.
  await newest(page).locator('[data-testid^="route-edit-"]').click();
  await expect(tid(page, 'route-editor')).toBeVisible();
  await tid(page, 'route-grade').fill('7-');
  await tid(page, 'route-attempts-more').click();
  await tid(page, 'route-attempts-more').click();
  await tid(page, 'route-save').click();
  await expect(tid(page, 'route-editor')).toHaveCount(0);
  await expect(newest(page)).toContainText('7-');

  // AC-013: „Route löschen“ and „Rückgängig“.
  await newest(page).locator('[data-testid^="route-edit-"]').click();
  await tid(page, 'route-delete').click();
  await expect(routeCards(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(routeCards(page)).toHaveCount(1);
  await expect(newest(page)).toContainText('7-');
});
