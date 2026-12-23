import type { Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import { chooseTermin, expect, isPhone, setNetwork, test, tid } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0144, REQ-003 to REQ-009 on the Sport build: Routen on the training's page, the row in
// „Trainings“, „Fortschritt“ and the Mitschrift. Since spec 0148 there is no Trainingsmodus and no
// „Fertig“ (so no Fertig numbers, AC-014): routes are entered live on the one page, the duration is
// a chip there. Trainings are named „Sport0144 …“ and deleted at the end (shared local database, no reset).

const SPORT = process.env.E2E_SPORT_URL ?? `http://127.0.0.1:${E2E_SPORT_PORT}`;
const PREFIX = 'Sport0144';
const NADJA = seedIds['m-nadja'];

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
  await chooseTermin(page);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'workout-page')).toBeVisible();
}

// One attempt count per route row; spec 0161: the newest route stands last (the Verlauf).
const routeCards = (page: Page) => page.locator('[data-testid^="route-status-"]:visible');
const rows = (page: Page) =>
  tid(page, 'routes-list').locator('> div[data-testid^="route-"]:visible');
const newest = (page: Page) => rows(page).last();
const status = (page: Page) => newest(page).locator('[data-testid^="route-status-"]');
const top = (page: Page) => newest(page).locator('[data-testid^="route-top-"]');
const more = (page: Page) => newest(page).locator('[data-testid^="route-more-"]');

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

  // AC-009: a tap on „6A“ adds an open route (spec 0161: at the end).
  await expect(tid(page, 'routes-empty')).toBeVisible();
  await tid(page, 'routes-grade-6A').click();
  await expect(routeCards(page)).toHaveCount(1);
  await expect(newest(page)).toContainText('6A');
  await expect(status(page)).toHaveText('0 Versuche');

  // Spec 0161, AC-006, AC-009: two attempts with „+“ and „Top“ → Top with 2; a new route with
  // „Top“ at once → „Flash“. AC-011: a Notiz right in the row.
  await more(page).click();
  await more(page).click();
  await top(page).click();
  await expect(status(page)).toHaveText('2 Versuche');
  await expect(top(page)).toHaveText('Top');
  await newest(page).locator('[data-testid^="route-menu-"]').click();
  await page.getByRole('menuitem', { name: 'Notiz hinzufügen' }).click();
  await tid(page, 'route-note-sheet-text').fill('Überhang links');
  await tid(page, 'route-note-sheet-save').click();
  await tid(page, 'routes-grade-6B+').click();
  await expect(routeCards(page)).toHaveCount(2);
  await top(page).click();
  await expect(top(page)).toHaveText('Flash');
  await expect(status(page)).toHaveText('1 Versuch');
  await expect(rows(page).first().locator('[data-testid^="route-note-text-"]')).toHaveText(
    '· Überhang links',
  );

  // AC-024: offline a route by colour and „Top“ waits as „wird gesendet“.
  await setNetwork(context, false);
  await tid(page, 'routes-color-yellow').click();
  await expect(routeCards(page)).toHaveCount(3);
  await more(page).click();
  await more(page).click();
  await top(page).click();
  await expect(status(page)).toHaveText('2 Versuche');
  await expect(top(page)).toHaveText('Top');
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

  // AC-022, replaced by spec 0233, REQ-007 (Entscheidung 10): „Fortschritt › Bouldern“ has the
  // Tops per grade, a route without one per colour, and the training with its hardest.
  await page.goto(`${SPORT}/sport/fortschritt`);
  await tid(page, 'progress-sport-bouldering').click({ timeout: 60_000 });
  await expect(tid(page, 'progress-grades')).toBeVisible();
  const grade = (key: string) => tid(page, `progress-grade-${NADJA}-${key}`);
  await expect(grade('g:6B+')).toContainText('1 Top · 1 Flash');
  await expect(grade('g:6A')).toContainText('1 Top');
  await expect(grade('g:6A')).not.toContainText('Flash');
  await expect(grade('c:yellow')).toContainText('1 Top');
  const hardest = await grade('g:6B+').boundingBox();
  const easier = await grade('g:6A').boundingBox();
  expect(hardest!.y).toBeLessThan(easier!.y);
  await expect(tid(page, `progress-total-${NADJA}-tops`)).toHaveAttribute(
    'aria-label',
    'Tops: diese Woche 3, dieser Monat 3, dieses Jahr 3',
  );
  await expect(tid(page, 'progress-route-sessions')).toContainText('3 Tops · 6B+');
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
  await expect(top(page)).toHaveText('Top');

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
