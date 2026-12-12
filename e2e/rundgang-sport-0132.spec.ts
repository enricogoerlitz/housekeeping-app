import type { Browser, Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import {
  day,
  expect,
  isPhone,
  nameNewActivity,
  removeActivities,
  setNetwork,
  test,
  tid,
} from './helpers';

// Spec 0132 on the Sport build, what spec 0148 left of it: exercises and sets on the one page of a
// training, „Letztes Mal“ and Bestwert, offline and a second device, a plan ahead without ✓, a new
// exercise (offline only in the training, online also in the catalogue). Gone with spec 0148: the
// running clock, the rest after ticking, „Fertig“ and its numbers, the forgotten notice, the
// Satz-Blatt (tap/hold). The basics of the page itself are in rundgang-sport-0148. Trainings and
// exercises are named „Sport0132 …“ and deleted at the end, so the walk-through runs on a shared
// local database too.

const SPORT = process.env.E2E_SPORT_URL ?? `http://127.0.0.1:${E2E_SPORT_PORT}`;

/**
 * Spec 0150: opens „Training starten“ – the ⊕ of the tab bar on the phone, the button in the head of
 * Heute or Trainings on wider screens.
 */
async function openStart(page: Page): Promise<void> {
  if (isPhone(page)) {
    await tid(page, 'tab-starten').click();
  } else if (await tid(page, 'sport-trainings-add').isVisible()) {
    await tid(page, 'sport-trainings-add').click();
  } else {
    if (!(await tid(page, 'sport-add').isVisible())) {
      await page.goto(`${SPORT}/sport`);
      await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
    }
    await tid(page, 'sport-add').click();
  }
  await expect(tid(page, 'training-start-sheet')).toBeVisible();
}
const PREFIX = 'Sport0132';

// Spec 0158: a training on a day without a sport Termin gets a new one at „Sport0132 Studio“.
test.afterAll(() => removeActivities(PREFIX));

async function signIn(page: Page, who: 'enrico' | 'nadja'): Promise<void> {
  await page.goto(`${SPORT}/`);
  await tid(page, `login-dev-${who}`).click();
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
}

function row(page: Page, name: string, screen = 'sport-trainings') {
  return tid(page, screen).locator('[data-testid^="workout-"]').filter({ hasText: name }).first();
}

/** Deletes the walk-through's trainings from „Trainings“: ⋯ › „Training löschen“ › „Löschen“. */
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

const catalogRows = (page: Page) =>
  tid(page, 'sport-exercises').locator('[data-testid^="sport-exercises-row-"]');

/** Deletes the walk-through's exercises from the catalogue. */
async function removeCatalogLeftovers(page: Page): Promise<void> {
  await page.goto(`${SPORT}/sport/uebungen`);
  await expect(tid(page, 'sport-exercises')).toBeVisible({ timeout: 60_000 });
  const leftovers = catalogRows(page).filter({ hasText: PREFIX });
  for (let round = 0; round < 10 && (await leftovers.count()) > 0; round += 1) {
    // Spec 0152, REQ-005: a tap opens the exercise's page, ✎ edits; deleted, it goes back.
    await leftovers.first().click();
    await tid(page, 'exercise-page-edit').click();
    await tid(page, 'exercise-delete').click();
    await tid(page, 'exercise-delete-confirm-confirm').click();
    await expect(tid(page, 'exercise-sheet')).toHaveCount(0);
    await expect(tid(page, 'sport-exercises')).toBeVisible();
  }
  await expect(leftovers).toHaveCount(0, { timeout: 30_000 });
}

/** Spec 0150: on the phone only 6 sport chips show; „Mehr …“ reveals the rest. */
async function pickSport(page: Page, sport: string): Promise<void> {
  const chip = tid(page, `training-start-sport-${sport}`);
  if (!(await chip.isVisible())) await tid(page, 'training-start-sport-more').click();
  await chip.click();
}

async function start(page: Page, sport: string, name: string): Promise<void> {
  await openStart(page);
  await expect(tid(page, 'training-start-sheet')).toBeVisible();
  await pickSport(page, sport);
  // Spec 0150: „Leer“ explicitly, so a plan of the day (maybe from other runs) is not taken.
  // Simple sports have no „Leer“ row.
  if (await tid(page, 'training-start-empty').count())
    await tid(page, 'training-start-empty').click();
  await tid(page, 'training-start-name').fill(name);
  await nameNewActivity(page, 'training-start', `${PREFIX} Studio`);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'workout-page')).toBeVisible();
  await expect(tid(page, 'workout-page-header')).toContainText(name);
}

/** Picks one exercise in the picker and confirms with „1 hinzufügen“. */
async function addFromCatalog(page: Page, query: string, name: string): Promise<void> {
  await tid(page, 'training-add-exercise').click();
  await tid(page, 'exercise-picker-search-input').fill(query);
  await tid(page, 'exercise-picker').getByText(name, { exact: true }).first().click();
  await tid(page, 'exercise-picker-add').click();
  await expect(tid(page, 'exercise-picker')).toHaveCount(0);
}

const card = (page: Page, name: string) =>
  page
    .locator('[data-testid^="exercise-"]:visible')
    .filter({ has: page.locator('[data-testid^="sets-"]') })
    .filter({ hasText: name })
    .first();
// Spec 0154, REQ-017 (R-42): no ✓; a set's number tells „gemacht“ or „offen“.
const states = (page: Page, name: string) =>
  card(page, name).locator('[data-testid^="set-state-"]');
const field = (page: Page, name: string, index: number, key: 'reps' | 'weightKg') =>
  card(page, name).locator(`[data-testid^="set-"][data-testid$="-${key}"]`).nth(index);

/** Types reps and weight into a set row; a typed value makes a set of a training up to today done. */
async function typeSet(
  page: Page,
  name: string,
  index: number,
  reps: string,
  kg: string,
): Promise<void> {
  await field(page, name, index, 'reps').fill(reps);
  // Left before the next field is typed, as a finger does: `fill` focuses and types in one go, and
  // the „Wdh.“ that ticks the set must not land while „kg“ is already typed.
  await field(page, name, index, 'reps').blur();
  await field(page, name, index, 'weightKg').fill(kg);
  await field(page, name, index, 'weightKg').blur();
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

test('AC-015, AC-044: „Letztes Mal“, Bestwert and the row in „Trainings“', async ({ page }) => {
  await signIn(page, 'enrico');
  await removeLeftovers(page);

  // A first training with Bankdrücken 8 × 75, ticked by typing.
  const first = `${PREFIX} Erstes`;
  await start(page, 'strength', first);
  await addFromCatalog(page, 'bank', 'Bankdrücken');
  await expect(card(page, 'Bankdrücken')).toContainText('Brust');
  await card(page, 'Bankdrücken').locator('[data-testid^="set-add-"]').click();
  await typeSet(page, 'Bankdrücken', 0, '8', '75');
  await expect(states(page, 'Bankdrücken').first()).toHaveAccessibleName(/, gemacht$/);
  await tid(page, 'workout-page-duration').click();
  await tid(page, 'duration-minutes').fill('55');
  await tid(page, 'duration-save').click();
  await expect(tid(page, 'workout-page-sync')).toHaveCount(0, { timeout: 30_000 });

  // A second one: „Letztes Mal“ shows 75, a heavier set gets the Bestwert star.
  await page.goto(`${SPORT}/sport`);
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
  await start(page, 'strength', `${PREFIX} Zweites`);
  await addFromCatalog(page, 'bank', 'Bankdrücken');
  await card(page, 'Bankdrücken').locator('[data-testid^="set-add-"]').click();
  await expect(
    card(page, 'Bankdrücken').locator('[data-testid^="set-last-"]').first(),
  ).toContainText('75');
  await expect(card(page, 'Bankdrücken').locator('[data-testid^="set-best-"]')).toHaveCount(0);
  await typeSet(page, 'Bankdrücken', 0, '8', '250'); // heavy: other runs on the shared DB may hold 80+
  await expect(card(page, 'Bankdrücken').locator('[data-testid^="set-best-"]')).toHaveCount(1);

  // AC-044: the row in „Trainings“ names the exercise and the minutes.
  await page.goto(`${SPORT}/sport/trainings`);
  await expect(row(page, first)).toContainText('1 Übung · 55 min', { timeout: 30_000 });
  await expect(row(page, first)).toContainText('Bankdrücken');

  await removeLeftovers(page);
});

test('REQ-001: a plan ahead has no ✓ and keeps its values open', async ({ page }) => {
  await signIn(page, 'enrico');
  await removeLeftovers(page);
  const name = `${PREFIX} Morgen`;

  await openStart(page);
  await pickSport(page, 'strength');
  // Spec 0150: the day chip „Morgen“ plans; the head button reads „Planen“.
  await tid(page, `training-start-day-${day(1)}`).click();
  await expect(tid(page, 'training-start')).toContainText('Planen');
  // Spec 0150: „Leer“ explicitly, so a plan of the day (maybe from other runs) is not taken.
  // Simple sports have no „Leer“ row.
  if (await tid(page, 'training-start-empty').count())
    await tid(page, 'training-start-empty').click();
  await tid(page, 'training-start-name').fill(name);
  // Spec 0158, REQ-006: tomorrow has no sport Termin, so the sheet makes a new one.
  await nameNewActivity(page, 'training-start', `${PREFIX} Studio`);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'workout-page')).toBeVisible();
  await expect(tid(page, 'workout-page')).toContainText('geplant');
  await addFromCatalog(page, 'bank', 'Bankdrücken');
  await card(page, 'Bankdrücken').locator('[data-testid^="set-add-"]').click();
  await typeSet(page, 'Bankdrücken', 0, '8', '70');
  await expect(field(page, 'Bankdrücken', 0, 'weightKg')).toHaveValue('70');
  // Neither done nor open: a plan has no state at its sets.
  await expect(states(page, 'Bankdrücken').first()).toHaveAccessibleName(/Satz 1$/);
  await expect(tid(page, 'workout-page')).toContainText('geplant');

  await removeLeftovers(page);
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
  await tid(page, 'exercise-picker-add').click();
  await expect(card(page, exercise)).toBeVisible();

  await card(page, exercise).locator('[data-testid^="set-add-"]').click();
  await typeSet(page, exercise, 0, '8', '40');
  // AC-049: quietly „wird gesendet“.
  await expect(tid(page, 'workout-page-sync')).toHaveText('Wird gesendet');
  await expect(tid(page, 'workout-page-rejected')).toHaveCount(0);
  // Spec 0157, AC-011 (replaces AC-036, the Mitschrift offline): „Mit KI ausfüllen“ is off offline
  // and says why.
  await expect(tid(page, 'workout-page-capture-open')).toBeDisabled();
  await expect(tid(page, 'workout-page-capture-open')).toHaveAttribute(
    'aria-description',
    'Offline – zum Bearbeiten brauchst du Netz',
  );
  await tid(page, 'workout-page-duration').click();
  await tid(page, 'duration-minutes').fill('45');
  await tid(page, 'duration-save').click();

  await setNetwork(page.context(), true);
  await expect(tid(page, 'workout-page-sync')).toHaveCount(0, { timeout: 30_000 });
  // Spec 0157, REQ-006: the text of the closed sheet stays at the training as its draft.
  await tid(page, 'workout-page-capture-open').click();
  await tid(page, 'capture-sheet-text').fill('landmine 1x8 40');
  await tid(page, 'capture-sheet-cancel').click();
  await expect(tid(page, 'workout-page-sync')).toHaveCount(0, { timeout: 30_000 });

  // AC-048: the other device sees exactly this state.
  const nadja = await otherDevice(browser);
  await nadja.page.goto(`${SPORT}/sport/trainings`);
  await expect(row(nadja.page, name)).toContainText('1 Übung · 45 min', { timeout: 30_000 });
  await expect(row(nadja.page, name)).toContainText(exercise);
  await row(nadja.page, name).click();
  await expect(field(nadja.page, exercise, 0, 'reps')).toHaveValue('8');
  await expect(field(nadja.page, exercise, 0, 'weightKg')).toHaveValue('40');
  await tid(nadja.page, 'workout-page-capture-open').click();
  await expect(tid(nadja.page, 'capture-sheet-text')).toHaveValue('landmine 1x8 40');
  await tid(nadja.page, 'capture-sheet-cancel').click();

  // AC-046: Nadja changes a set of Enrico's training; Enrico's page names her.
  await field(nadja.page, exercise, 0, 'reps').fill('10');
  await field(nadja.page, exercise, 0, 'reps').blur();
  await expect(field(nadja.page, exercise, 0, 'reps')).toHaveValue('10');
  await expect(tid(nadja.page, 'workout-page-sync')).toHaveCount(0, { timeout: 30_000 });
  await nadja.context.close();
  await page.bringToFront();
  await page.reload();
  await expect(tid(page, 'workout-page-editor')).toContainText('Zuletzt geändert von Nadja', {
    timeout: 30_000,
  });
  await expect(field(page, exercise, 0, 'reps')).toHaveValue('10');

  // Not in the catalogue (AC-013).
  await page.goto(`${SPORT}/sport/uebungen`);
  await tid(page, 'sport-exercises-search-input').fill(exercise);
  await expect(tid(page, 'sport-exercises').getByText(exercise, { exact: true })).toHaveCount(0);

  await removeLeftovers(page);
});

test('AC-009, AC-056: a simple sport, and an address with no training', async ({ page }) => {
  await signIn(page, 'enrico');
  await removeLeftovers(page);

  // AC-056
  await page.goto(`${SPORT}/sport/trainings/00000000-0000-4000-8000-000000000132`);
  await expect(tid(page, 'workout-not-found')).toContainText('Training nicht gefunden');
  await tid(page, 'workout-not-found-back').click();
  await expect(tid(page, 'sport-trainings')).toBeVisible();

  await page.goto(`${SPORT}/sport`);
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
  // Spec 0150: AC-004 („Nachträglich eintragen“ keeps the sport) is gone; the sheet keeps the pick.
  await openStart(page);
  await pickSport(page, 'tennis');
  await expect(tid(page, 'training-start-sport-tennis')).toHaveAttribute('aria-pressed', 'true');
  await tid(page, 'training-start-sheet')
    .getByRole('button', { name: 'Abbrechen' })
    .first()
    .click();
  await expect(tid(page, 'training-start-sheet')).toHaveCount(0);

  // AC-009: a simple sport has no exercises to add, but the Mitschrift (spec 0157: the header button).
  await start(page, 'tennis', `${PREFIX} Tennis`);
  await expect(tid(page, 'training-add-exercise')).toHaveCount(0);
  await expect(tid(page, 'workout-page-capture-open')).toBeVisible();

  await removeLeftovers(page);
});

test('AC-050: a set typed offline that the server refuses shows „Nicht gespeichert“', async ({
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
  await typeSet(page, 'Bankdrücken', 0, '8', '75');
  await expect(tid(page, 'workout-page-sync')).toHaveText('Wird gesendet');

  // The server refuses the document, as save_workout does for an invalid one.
  await page.route('**/rest/v1/rpc/save_workout', (route) =>
    route.fulfill({
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify({ code: '22023', message: 'invalid_workout', details: null }),
    }),
  );
  await setNetwork(page.context(), true);
  await expect(tid(page, 'workout-page-rejected')).toContainText('Nicht gespeichert', {
    timeout: 30_000,
  });
  await expect(tid(page, 'workout-page-discard')).toBeVisible();
  await tid(page, 'workout-page-discard').click();
  await expect(tid(page, 'workout-page-rejected')).toHaveCount(0);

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
  await tid(page, 'exercise-picker-add').click();
  await expect(card(page, exercise)).toBeVisible();

  await page.goto(`${SPORT}/sport/uebungen`);
  await expect(catalogRows(page).filter({ hasText: exercise })).toHaveCount(1, {
    timeout: 30_000,
  });

  await removeCatalogLeftovers(page);
  await removeLeftovers(page);
});
