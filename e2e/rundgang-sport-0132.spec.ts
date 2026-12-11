import type { Browser, Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import { expect, setNetwork, test, tid } from './helpers';

// Spec 0132 on the Sport build: starting a training, exercises and sets with one thumb, the rest
// when ticking off, „Fertig“, the page of a training, offline and a second device. Trainings and
// exercises are named „Sport0132 …“ and deleted at the end, so the walk-through runs on a shared
// local database too.

const SPORT = process.env.E2E_SPORT_URL ?? `http://127.0.0.1:${E2E_SPORT_PORT}`;
const PREFIX = 'Sport0132';

async function signIn(page: Page, who: 'enrico' | 'nadja'): Promise<void> {
  await page.goto(`${SPORT}/`);
  await tid(page, `login-dev-${who}`).click();
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
}

function row(page: Page, name: string, screen = 'sport-trainings') {
  return tid(page, screen).locator('[data-testid^="workout-"]').filter({ hasText: name }).first();
}

/** Deletes the walk-through's trainings, running ones included, from „Trainings“. */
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
  // The deletions are applied (no running training of mine left) before the next step starts.
  await expect(tid(page, 'sport-training-bar')).toHaveCount(0, { timeout: 30_000 });
}

const catalogRows = (page: Page) =>
  tid(page, 'sport-exercises').locator('[data-testid^="sport-exercises-row-"]');

/** Deletes the walk-through's exercises from the catalogue. */
async function removeCatalogLeftovers(page: Page): Promise<void> {
  await page.goto(`${SPORT}/sport/uebungen`);
  await expect(tid(page, 'sport-exercises')).toBeVisible({ timeout: 60_000 });
  const leftovers = catalogRows(page).filter({ hasText: PREFIX });
  for (let round = 0; round < 10 && (await leftovers.count()) > 0; round += 1) {
    await leftovers.first().click();
    await tid(page, 'exercise-delete').click();
    await tid(page, 'exercise-delete-confirm-confirm').click();
    await expect(tid(page, 'exercise-sheet')).toHaveCount(0);
  }
  await expect(leftovers).toHaveCount(0, { timeout: 30_000 });
}

async function start(page: Page, sport: string, name: string): Promise<void> {
  await tid(page, 'tab-starten').click();
  await expect(tid(page, 'training-start-sheet')).toBeVisible();
  // AC-003: no sport, no start.
  await expect(tid(page, 'training-start')).toBeDisabled();
  await tid(page, `training-start-sport-${sport}`).click();
  await tid(page, 'training-start-name').fill(name);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'training')).toBeVisible();
  await expect(tid(page, 'training-title')).toHaveText(name);
}

async function addFromCatalog(page: Page, query: string, name: string): Promise<void> {
  await tid(page, 'training-add-exercise').click();
  await tid(page, 'exercise-picker-search-input').fill(query);
  await tid(page, 'exercise-picker').getByText(name, { exact: true }).first().click();
  await expect(tid(page, 'exercise-picker')).toHaveCount(0);
}

const card = (page: Page, name: string) =>
  page.locator('[data-testid^="exercise-"]:visible').filter({ hasText: name }).first();
const tiles = (page: Page, name: string) =>
  card(page, name).locator('[data-testid^="set-"]:not([data-testid^="set-add"])');

async function fillSet(page: Page, values: Record<string, string>): Promise<void> {
  await expect(tid(page, 'set-editor')).toBeVisible();
  for (const [field, value] of Object.entries(values)) {
    await tid(page, `set-field-${field}`).fill(value);
  }
  await tid(page, 'set-save').click();
  await expect(tid(page, 'set-editor')).toHaveCount(0);
}

async function otherDevice(browser: Browser) {
  const context = await browser.newContext({
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    serviceWorkers: 'block',
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  await signIn(page, 'nadja');
  return { context, page };
}

test('AC-001 to AC-003, AC-006, AC-008, AC-011, AC-014 to AC-018, AC-020, AC-031, AC-032, AC-034, AC-035, AC-037, AC-038, AC-044, AC-045, AC-055: a training with one thumb', async ({
  page,
}) => {
  await signIn(page, 'enrico');
  await removeLeftovers(page);

  const name = `${PREFIX} Oberkörper`;
  await start(page, 'strength', name);
  // AC-006: the clock runs.
  await expect(tid(page, 'training-clock')).toHaveText(/^0:0\d$/);
  // AC-055
  await expect(tid(page, 'training-no-exercise')).toContainText('Noch keine Übung');

  // AC-011: from the catalogue, with its body part.
  await addFromCatalog(page, 'bank', 'Bankdrücken');
  await expect(card(page, 'Bankdrücken')).toContainText('Brust');

  // Without a set and without „Letztes Mal“ `+` opens the editor; AC-020 refuses wrong values.
  await card(page, 'Bankdrücken').locator('[data-testid^="set-add-"]').click();
  await expect(tid(page, 'set-editor')).toBeVisible();
  await tid(page, 'set-field-reps').fill('8');
  await tid(page, 'set-field-weightKg').fill('abc');
  await expect(tid(page, 'set-save')).toBeDisabled();
  await expect(tid(page, 'set-editor')).toContainText('Nur Zahlen, z. B. 77,5');
  await tid(page, 'set-field-weightKg').fill('1001');
  await expect(tid(page, 'set-editor')).toContainText('Höchstens 1 000 kg');
  await fillSet(page, { weightKg: '75' });
  await expect(tiles(page, 'Bankdrücken')).toHaveCount(1);
  await expect(tiles(page, 'Bankdrücken').first()).toContainText('8 × 75');

  // AC-015: `+` repeats the last set, open.
  await card(page, 'Bankdrücken').locator('[data-testid^="set-add-"]').click();
  await expect(tiles(page, 'Bankdrücken')).toHaveCount(2);
  await expect(tiles(page, 'Bankdrücken').nth(1)).toContainText('8 × 75');
  await expect(tiles(page, 'Bankdrücken').nth(1)).toHaveAttribute('aria-checked', 'false');

  // AC-016, AC-031: a tap ticks off, the rest starts and the Trainingsmodus stays.
  await tiles(page, 'Bankdrücken').first().click();
  await expect(tiles(page, 'Bankdrücken').first()).toHaveAttribute('aria-checked', 'true');
  await expect(tid(page, 'training-rest')).toContainText(/Pause 1:(30|29|28)/);
  await expect(tid(page, 'training')).toBeVisible();

  // AC-034: taking it back starts no new rest; AC-032: „+15 s“ is kept for the next set.
  await tid(page, 'training-rest').click();
  await expect(tid(page, 'sport-timer')).toBeVisible();
  await tid(page, 'sport-timer-plus').click();
  await tid(page, 'sport-timer-close').click();
  await expect(tid(page, 'training-rest')).toContainText(/Pause 1:(4\d)/);
  await tiles(page, 'Bankdrücken').first().click();
  await expect(tiles(page, 'Bankdrücken').first()).toHaveAttribute('aria-checked', 'false');
  await expect(tid(page, 'training-rest')).toContainText(/Pause 1:(4\d)/);
  await tiles(page, 'Bankdrücken').first().click();
  await expect(tid(page, 'training-rest')).toContainText(/Pause 1:4[45]/);

  // AC-017: holding opens „Satz bearbeiten“.
  await tiles(page, 'Bankdrücken').nth(1).click({ delay: 700 });
  await fillSet(page, { reps: '6', weightKg: '77,5' });
  await expect(tiles(page, 'Bankdrücken').nth(1)).toContainText('6 × 77,5');

  // AC-018: a third set, deleted.
  await card(page, 'Bankdrücken').locator('[data-testid^="set-add-"]').click();
  await expect(tiles(page, 'Bankdrücken')).toHaveCount(3);
  await tiles(page, 'Bankdrücken').nth(2).click({ delay: 700 });
  await tid(page, 'set-delete').click();
  await expect(tiles(page, 'Bankdrücken')).toHaveCount(2);

  // AC-014: an exercise removed and brought back with its sets.
  await addFromCatalog(page, 'latzug', 'Latzug breit');
  await card(page, 'Latzug breit').locator('[data-testid^="exercise-remove-"]').click();
  await expect(card(page, 'Latzug breit')).toHaveCount(0);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(card(page, 'Latzug breit')).toBeVisible();
  await card(page, 'Latzug breit').locator('[data-testid^="exercise-remove-"]').click();
  await expect(card(page, 'Latzug breit')).toHaveCount(0);

  // AC-035: the Mitschrift is saved a second after typing.
  await tid(page, 'training-capture').fill('rudern 3x12 50');
  await expect(tid(page, 'training-capture-status')).toHaveText('gespeichert', {
    timeout: 15_000,
  });
  // … and is there again after reloading.
  await page.reload();
  await expect(tid(page, 'training-capture')).toHaveValue('rudern 3x12 50', { timeout: 60_000 });

  // AC-008: leaving keeps it running; the bar leads back. AC-002: ⊕ too, without a second one.
  await tid(page, 'training-leave').click();
  await expect(tid(page, 'sport-today')).toBeVisible();
  await expect(tid(page, 'sport-training-bar')).toContainText(name);
  await tid(page, 'sport-training-bar').click();
  await expect(tid(page, 'training-title')).toHaveText(name);
  await expect(tid(page, 'training-capture')).toHaveValue('rudern 3x12 50');
  await tid(page, 'training-leave').click();
  await tid(page, 'tab-starten').click();
  await expect(tid(page, 'training-title')).toHaveText(name);
  await expect(tid(page, 'training-start-sheet')).toHaveCount(0);

  // AC-037, AC-038: „Fertig“ with its numbers, then the page of the training.
  await tid(page, 'training-finish').click();
  await expect(tid(page, 'training-finish-title')).toHaveText(`${name} · fertig`);
  await expect(tid(page, 'stat-sets')).toContainText('1 / 2');
  await expect(tid(page, 'stat-volume')).toContainText('600 kg');
  await tid(page, 'training-finish-minutes').fill('');
  await expect(tid(page, 'training-finish-save')).toBeDisabled();
  await tid(page, 'training-finish-minutes').fill('55');
  await tid(page, 'training-finish-note').fill('Schulter ok');
  await tid(page, 'training-finish-save').click();
  await expect(tid(page, 'workout-page')).toBeVisible();
  await expect(tid(page, 'workout-page')).toContainText('55 min');
  await expect(tid(page, 'workout-page-note')).toHaveText('Schulter ok');
  await expect(tid(page, 'workout-page-capture')).toHaveValue('rudern 3x12 50');

  // AC-045: on the page a tap opens „Satz bearbeiten“.
  await tiles(page, 'Bankdrücken').first().click();
  await expect(tid(page, 'set-editor')).toBeVisible();
  await tid(page, 'set-editor').getByRole('button', { name: 'Abbrechen' }).first().click();
  await expect(tid(page, 'set-editor')).toHaveCount(0);

  // AC-044: the row in „Trainings“.
  await tid(page, 'tab-trainings').click();
  await expect(row(page, name)).toContainText('1 Übung · 55 min');
  await expect(row(page, name)).toContainText('Bankdrücken');

  await row(page, name).click();
  await tid(page, 'workout-page-delete').click();
  await expect(row(page, name)).toHaveCount(0);
});

test('AC-005, AC-013, AC-036, AC-046, AC-048, AC-049: offline in the cellar, then Nadja sees and changes it', async ({
  page,
  browser,
}) => {
  await signIn(page, 'enrico');
  await removeLeftovers(page);
  await setNetwork(page.context(), false);

  const name = `${PREFIX} Keller`;
  const exercise = `${PREFIX} Landmine`;
  await start(page, 'strength', name);

  // AC-013: a new exercise offline goes only into the training.
  await tid(page, 'training-add-exercise').click();
  await tid(page, 'exercise-picker-search-input').fill(exercise);
  await expect(tid(page, 'exercise-picker-offline-note')).toContainText(
    'Offline – die Übung kommt nur in dieses Training.',
  );
  await tid(page, 'exercise-picker-search-create-new').click();
  await tid(page, 'exercise-picker-create').click();
  await expect(card(page, exercise)).toBeVisible();

  await card(page, exercise).locator('[data-testid^="set-add-"]').click();
  await fillSet(page, { reps: '8', weightKg: '40' });
  await tiles(page, exercise).first().click();
  // AC-049: quietly „wird gesendet“.
  await expect(tid(page, 'training-sync')).toHaveText('wird gesendet');
  await expect(tid(page, 'training-rejected')).toHaveCount(0);
  // AC-036: the Mitschrift offline waits quietly too.
  await tid(page, 'training-capture').fill('landmine 1x8 40');
  await expect(tid(page, 'training-capture-status')).toHaveText('wird gesendet', {
    timeout: 15_000,
  });

  await tid(page, 'training-finish').click();
  await tid(page, 'training-finish-minutes-45').click();
  await tid(page, 'training-finish-save').click();
  await expect(tid(page, 'workout-page-sync')).toHaveText('Wird gesendet');

  await setNetwork(page.context(), true);
  await expect(tid(page, 'workout-page-sync')).toHaveCount(0, { timeout: 30_000 });

  // AC-048: the other device sees exactly this state.
  const nadja = await otherDevice(browser);
  await nadja.page.goto(`${SPORT}/sport/trainings`);
  await expect(row(nadja.page, name)).toContainText('1 Übung · 45 min', { timeout: 30_000 });
  await expect(row(nadja.page, name)).toContainText(exercise);
  await row(nadja.page, name).click();
  await expect(tiles(nadja.page, exercise).first()).toContainText('8 × 40');
  await expect(tid(nadja.page, 'workout-page-capture')).toHaveValue('landmine 1x8 40');

  // AC-046: Nadja changes a set of Enrico's training; Enrico's page names her.
  await tiles(nadja.page, exercise).first().click();
  await fillSet(nadja.page, { reps: '10' });
  await expect(tiles(nadja.page, exercise).first()).toContainText('10 × 40');
  await expect(tid(nadja.page, 'workout-page-sync')).toHaveCount(0, { timeout: 30_000 });
  await nadja.context.close();
  await page.bringToFront();
  await page.reload();
  await expect(tid(page, 'workout-page-editor')).toContainText('Zuletzt geändert von Nadja', {
    timeout: 30_000,
  });
  await expect(tiles(page, exercise).first()).toContainText('10 × 40');

  // Not in the catalogue (AC-013).
  await page.goto(`${SPORT}/sport/uebungen`);
  await tid(page, 'sport-exercises-search-input').fill(exercise);
  await expect(tid(page, 'sport-exercises').getByText(exercise, { exact: true })).toHaveCount(0);

  await removeLeftovers(page);
});

test('AC-004, AC-007, AC-009, AC-039, AC-010, AC-056, REQ-012: a simple sport, and empty addresses', async ({
  page,
}) => {
  await signIn(page, 'enrico');
  await removeLeftovers(page);

  // AC-010
  await page.goto(`${SPORT}/sport/training`);
  await expect(tid(page, 'training-none')).toContainText('Kein laufendes Training');
  // AC-056
  await page.goto(`${SPORT}/sport/trainings/00000000-0000-4000-8000-000000000132`);
  await expect(tid(page, 'workout-not-found')).toContainText('Training nicht gefunden');
  await tid(page, 'workout-not-found-back').click();
  await expect(tid(page, 'sport-trainings')).toBeVisible();

  const name = `${PREFIX} Tennis`;
  await page.goto(`${SPORT}/sport`);
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
  // AC-004: „Nachträglich eintragen“ keeps the chosen sport.
  await tid(page, 'tab-starten').click();
  await tid(page, 'training-start-sport-tennis').click();
  await tid(page, 'training-start-later').click();
  await expect(tid(page, 'workout-sheet')).toBeVisible();
  await expect(tid(page, 'workout-sport-tennis')).toHaveAttribute('aria-selected', 'true');
  await tid(page, 'workout-sheet-close').click();
  await expect(tid(page, 'workout-sheet')).toHaveCount(0);

  await start(page, 'tennis', name);
  // AC-007: graphite in the light appearance too.
  const background = await tid(page, 'training').evaluate((node) => {
    for (let el: Element | null = node; el; el = el.parentElement) {
      const color = getComputedStyle(el).backgroundColor;
      if (color !== 'rgba(0, 0, 0, 0)' && color !== 'transparent') return color;
    }
    return '';
  });
  const [red = 255, green = 255, blue = 255] = (background.match(/\d+/g) ?? []).map(Number);
  expect(red + green + blue, background).toBeLessThan(200);
  // AC-009
  await expect(tid(page, 'training-add-exercise')).toHaveCount(0);
  await expect(tid(page, 'training-capture')).toBeVisible();
  // REQ-012: the page of a running training has „Weiter trainieren“ and „Bearbeiten“, whose sheet
  // has no Dauer.
  await tid(page, 'training-leave').click();
  // „Zurück“ goes back in the history; wait for it, or it can overtake the next address.
  await expect(tid(page, 'sport-today')).toBeVisible();
  await page.goto(`${SPORT}/sport/trainings`);
  await row(page, name).click();
  await expect(tid(page, 'workout-page-continue')).toBeVisible();
  await tid(page, 'workout-page-edit').click();
  await expect(tid(page, 'workout-sheet')).toBeVisible();
  await expect(tid(page, 'workout-minutes')).toHaveCount(0);
  await tid(page, 'workout-save').click();
  await expect(tid(page, 'workout-sheet')).toHaveCount(0);
  await tid(page, 'workout-page-continue').click();
  await expect(tid(page, 'training-title')).toHaveText(name);
  // AC-039
  await tid(page, 'training-finish').click();
  await expect(tid(page, 'stat-sets')).toHaveCount(0);
  await expect(tid(page, 'training-finish-minutes')).toBeVisible();
  await tid(page, 'training-finish-minutes-60').click();
  await tid(page, 'training-finish-save').click();
  await expect(tid(page, 'workout-page')).toContainText('60 min');

  await removeLeftovers(page);
});

test('AC-041: a forgotten training is finished at its last set', async ({ page }) => {
  await page.clock.install();
  await signIn(page, 'enrico');
  await removeLeftovers(page);

  const name = `${PREFIX} Vergessen`;
  await start(page, 'strength', name);
  await addFromCatalog(page, 'bank', 'Bankdrücken');
  await card(page, 'Bankdrücken').locator('[data-testid^="set-add-"]').click();
  await fillSet(page, { reps: '8', weightKg: '70' });
  await page.clock.fastForward('20:00');
  await tiles(page, 'Bankdrücken').first().click();
  await expect(tiles(page, 'Bankdrücken').first()).toHaveAttribute('aria-checked', 'true');
  await tid(page, 'training-leave').click();

  await page.clock.fastForward('07:00:00');
  const notice = tid(page, 'sport-forgotten');
  await expect(notice).toContainText(/Läuft seit 7 h – fertig mit dem letzten Satz um \d+:\d\d\?/);
  await tid(page, 'sport-forgotten-finish').click();
  await expect(tid(page, 'training-finish-minutes')).toHaveValue('20');
  await tid(page, 'training-finish-save').click();
  await expect(tid(page, 'workout-page')).toContainText('20 min');

  await removeLeftovers(page);
});

test('AC-050: a set ticked off offline that the server refuses shows „Nicht gespeichert“', async ({
  page,
  allowConsoleError,
}) => {
  allowConsoleError(/status of 400/);
  await signIn(page, 'enrico');
  await removeLeftovers(page);
  await setNetwork(page.context(), false);

  const name = `${PREFIX} Abgelehnt`;
  await start(page, 'strength', name);
  await addFromCatalog(page, 'Bankdr', 'Bankdrücken');
  await card(page, 'Bankdrücken').locator('[data-testid^="set-add-"]').click();
  await fillSet(page, { reps: '8', weightKg: '75' });
  await tiles(page, 'Bankdrücken').first().click();
  await expect(tid(page, 'training-sync')).toHaveText('wird gesendet');

  // The server refuses the document, as save_workout does for an invalid one.
  await page.route('**/rest/v1/rpc/save_workout', (route) =>
    route.fulfill({
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify({ code: '22023', message: 'invalid_workout', details: null }),
    }),
  );
  await setNetwork(page.context(), true);
  await expect(tid(page, 'training-rejected')).toContainText('Nicht gespeichert', {
    timeout: 30_000,
  });
  await expect(tid(page, 'training-discard')).toBeVisible();
  await tid(page, 'training-discard').click();
  await expect(tid(page, 'training-none')).toBeVisible();

  await page.unroute('**/rest/v1/rpc/save_workout');
  await removeLeftovers(page);
});

test('AC-012: a new exercise online goes into the training and the catalogue', async ({ page }) => {
  await signIn(page, 'enrico');
  await removeCatalogLeftovers(page);
  await removeLeftovers(page);

  const name = `${PREFIX} Neu`;
  const exercise = `${PREFIX} Landmine Press`;
  await start(page, 'strength', name);
  await tid(page, 'training-add-exercise').click();
  await tid(page, 'exercise-picker-search-input').fill(exercise);
  await tid(page, 'exercise-picker-search-create-new').click();
  await tid(page, 'exercise-picker-log-type-weight_reps').click();
  await tid(page, 'exercise-picker-create').click();
  await expect(card(page, exercise)).toBeVisible();

  await tid(page, 'training-leave').click();
  // „Zurück“ goes back in the history; wait for it, or it can overtake the next address.
  await expect(tid(page, 'training')).toHaveCount(0);
  await page.goto(`${SPORT}/sport/uebungen`);
  await expect(catalogRows(page).filter({ hasText: exercise })).toHaveCount(1, {
    timeout: 30_000,
  });

  await removeCatalogLeftovers(page);
  await removeLeftovers(page);
});
