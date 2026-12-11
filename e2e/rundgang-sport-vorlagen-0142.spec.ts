import type { Browser, Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import { expect, test, tid } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0142 on the Sport build: „Als Vorlage speichern“ on a planned training, the page of the
// Vorlage (editor, Umbenennen, offline lock, Löschen with Rückgängig), „Vorlagen“ under „Pläne“,
// „Jetzt starten“, the chips in the start sheet, „Einplanen“ through the plan sheet and „Wie
// letztes Mal“. Since spec 0148 there is no Soll and nothing runs: a Vorlage takes the values of
// the training as they are, „Jetzt starten“ opens the page with open sets. Trainings and Vorlagen are named „Sport0142 …“ and deleted at the end, so the
// walk-through runs on a shared local database too.

const SPORT = process.env.E2E_SPORT_URL ?? `http://127.0.0.1:${E2E_SPORT_PORT}`;
const PREFIX = 'Sport0142';
const EXERCISE = 'Bankdrücken';

async function signIn(page: Page, who: 'enrico' | 'nadja'): Promise<void> {
  await page.goto(`${SPORT}/`);
  await tid(page, `login-dev-${who}`).click();
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
}

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 700;

async function openTrainings(page: Page): Promise<void> {
  await page.goto(`${SPORT}/sport/trainings`);
  await expect(tid(page, 'sport-trainings')).toBeVisible({ timeout: 60_000 });
}

const templateRows = (page: Page, name?: string) => {
  const rows = tid(page, 'sport-trainings').locator(
    '[data-testid^="template-"]:not([data-testid^="template-start-"]):not([data-testid$="-open"])',
  );
  return name ? rows.filter({ hasText: name }) : rows.filter({ hasText: PREFIX });
};

/** Deletes the walk-through's trainings and Vorlagen from „Trainings“. */
async function removeLeftovers(page: Page): Promise<void> {
  await openTrainings(page);
  const trainings = tid(page, 'sport-trainings')
    .locator('[data-testid^="workout-"]')
    .filter({ hasText: PREFIX });
  for (let round = 0; round < 20 && (await trainings.count()) > 0; round += 1) {
    await trainings.first().click();
    await tid(page, 'workout-page-more').click();
    await tid(page, 'workout-page-more-delete').click();
    await tid(page, 'workout-delete-confirm').click();
    await expect(tid(page, 'sport-trainings')).toBeVisible();
  }
  await expect(trainings).toHaveCount(0, { timeout: 30_000 });
  for (let round = 0; round < 10 && (await templateRows(page).count()) > 0; round += 1) {
    await templateRows(page).first().getByText(PREFIX).first().click();
    await tid(page, 'template-page-delete').click();
    await tid(page, 'template-delete-confirm').click();
    await expect(tid(page, 'sport-trainings')).toBeVisible();
  }
  await expect(templateRows(page)).toHaveCount(0, { timeout: 30_000 });
  await page.goto(`${SPORT}/sport`);
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
}

const card = (page: Page, name: string) =>
  page
    .locator('[data-testid^="exercise-"]:not([inert] *):visible')
    .filter({ has: page.locator('[data-testid^="sets-"]') })
    .filter({ hasText: name })
    .first();
const checks = (page: Page, name: string) =>
  card(page, name).locator('[data-testid^="set-check-"]');
const rows = (page: Page, name: string) =>
  card(page, name).locator('[data-testid^="set-"][data-testid$="-reps"]');
const field = (page: Page, name: string, row: number, key: 'reps' | 'weightKg') =>
  card(page, name).locator(`[data-testid^="set-"][data-testid$="-${key}"]`).nth(row);

/** Types 8 × 75 into the first set of an exercise (a typed value ticks it in a training of today). */
async function typeFirstSet(page: Page, name: string): Promise<void> {
  await field(page, name, 0, 'reps').fill('8');
  await field(page, name, 0, 'weightKg').fill('75');
  await field(page, name, 0, 'weightKg').blur();
}

async function openStart(page: Page): Promise<void> {
  await page.goto(`${SPORT}/sport`);
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
  await tid(page, isPhone(page) ? 'tab-starten' : 'sport-add').click();
  await expect(tid(page, 'training-start-sheet')).toBeVisible();
}

/** Ticks every set of the exercise, so the training is done, and waits for the queue. */
async function finish(page: Page): Promise<void> {
  const boxes = checks(page, EXERCISE);
  for (let index = 0; index < (await boxes.count()); index += 1) {
    if ((await boxes.nth(index).getAttribute('aria-checked')) === 'false') {
      await boxes.nth(index).click();
    }
  }
  await expect(tid(page, 'workout-page-sync')).toHaveCount(0, { timeout: 30_000 });
}

async function asNadja(browser: Browser, page: Page) {
  const context = await browser.newContext({
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    serviceWorkers: 'block',
    viewport: page.viewportSize() ?? { width: 390, height: 844 },
  });
  const other = await context.newPage();
  await signIn(other, 'nadja');
  return { context, page: other };
}

test('AC-001 to AC-003, AC-005 to AC-007, AC-009 to AC-014, AC-017, AC-019 to AC-023: Vorlagen and „Wie letztes Mal“', async ({
  page,
  browser,
}) => {
  test.setTimeout(420_000);
  await signIn(page, 'enrico');
  await removeLeftovers(page);

  const planned = `${PREFIX} Oberkörper`;
  const named = `${PREFIX} Oberkörper A`;
  const renamed = `${PREFIX} Oberkörper B`;

  // A training with three sets 8 × 75 (a typed set ticks itself, the copies stay open).
  await openStart(page);
  await tid(page, 'training-start-sport-strength').click();
  await tid(page, 'training-start-name').fill(planned);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'workout-page')).toBeVisible();
  // AC-003: no exercise yet, so no „Als Vorlage speichern“.
  await tid(page, 'workout-page-more').click();
  await expect(tid(page, 'workout-page-more-template')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await tid(page, 'training-add-exercise').click();
  await tid(page, 'exercise-picker-search-input').fill('bank');
  await tid(page, 'exercise-picker').getByText(EXERCISE, { exact: true }).first().click();
  await tid(page, 'exercise-picker-add').click();
  await card(page, EXERCISE).locator('[data-testid^="set-add-"]').click();
  await typeFirstSet(page, EXERCISE);
  await card(page, EXERCISE).locator('[data-testid^="set-add-"]').click();
  await card(page, EXERCISE).locator('[data-testid^="set-add-"]').click();
  await expect(rows(page, EXERCISE)).toHaveCount(3);

  // AC-005: offline „Speichern“ is off with the hint.
  await tid(page, 'workout-page-more').click();
  await tid(page, 'workout-page-more-template').click();
  await expect(tid(page, 'workout-template-name-name')).toHaveValue(planned);
  await page.context().setOffline(true);
  await expect(tid(page, 'workout-template-name-save')).toBeDisabled({ timeout: 30_000 });
  await expect(tid(page, 'workout-template-name-save')).toHaveAttribute(
    'aria-description',
    'Offline – zum Bearbeiten brauchst du Netz',
  );
  await page.context().setOffline(false);
  await expect(tid(page, 'workout-template-name-save')).toBeEnabled({ timeout: 30_000 });

  // AC-002: the sets become the Vorlage's; AC-001: „Öffnen“ in the toast leads to it.
  await tid(page, 'workout-template-name-name').fill(named);
  await tid(page, 'workout-template-name-save').click();
  await expect(tid(page, 'toast-message')).toContainText(`Vorlage „${named}“ gespeichert`);
  await tid(page, 'toast-action').click();
  await expect(tid(page, 'template-page')).toBeVisible();
  await expect(tid(page, 'template-page-header')).toContainText(named);
  await expect(tid(page, 'template-page')).toContainText('Vorlage · Krafttraining · von');
  await expect(rows(page, EXERCISE)).toHaveCount(3);
  await expect(field(page, EXERCISE, 0, 'reps')).toHaveValue('8');
  await expect(field(page, EXERCISE, 0, 'weightKg')).toHaveValue('75');
  await expect(checks(page, EXERCISE)).toHaveCount(0);

  // AC-009: a fourth set in the editor.
  await card(page, EXERCISE).locator('[data-testid^="set-add-"]').click();
  await expect(rows(page, EXERCISE)).toHaveCount(4);

  // AC-012: offline the page reads, the editor and the actions are locked.
  await page.context().setOffline(true);
  await expect(tid(page, 'template-page-offline')).toContainText(
    'Offline – zum Bearbeiten brauchst du Netz',
    { timeout: 30_000 },
  );
  await expect(rows(page, EXERCISE)).toHaveCount(4);
  await expect(tid(page, 'template-page-delete')).toBeDisabled();
  await expect(tid(page, 'template-page-rename')).toBeDisabled();
  await page.context().setOffline(false);
  await expect(tid(page, 'template-page-offline')).toHaveCount(0, { timeout: 30_000 });

  // AC-010: Umbenennen.
  await tid(page, 'template-page-rename').click();
  await tid(page, 'template-rename-name').fill(renamed);
  // The write is online; the next page load must not cut it off.
  const written = page.waitForResponse((response) =>
    response.url().includes('/rest/v1/rpc/apply_changes'),
  );
  await tid(page, 'template-rename-save').click();
  await expect(tid(page, 'template-page-header')).toContainText(renamed);
  expect((await written).ok()).toBe(true);

  // AC-006, AC-007: under „Pläne“ → „Vorlagen“ with its line; Nadja sees it too.
  await openTrainings(page);
  await expect(tid(page, 'sport-plans')).toBeVisible();
  await expect(templateRows(page, renamed)).toHaveCount(1, { timeout: 30_000 });
  await expect(templateRows(page, renamed).first()).toContainText('1 Übung');
  const nadja = await asNadja(browser, page);
  await openTrainings(nadja.page);
  // AC-007: with „Nur ich“ Nadja still sees the Vorlage Enrico saved.
  const her = seedIds['m-nadja'];
  if (isPhone(nadja.page)) await tid(nadja.page, 'sport-person-filter').click();
  await tid(nadja.page, `sport-person-filter-${her}`).click();
  await expect(templateRows(nadja.page, renamed)).toHaveCount(1, { timeout: 30_000 });
  if (isPhone(nadja.page)) await tid(nadja.page, 'sport-person-filter').click();
  await tid(nadja.page, 'sport-person-filter-all').click();
  await nadja.context.close();

  // AC-017: „Jetzt starten“ (▶ in the row) opens the page with the sets open, nothing runs.
  await tid(page, 'sport-templates').locator('[data-testid^="template-start-"]').first().click();
  await expect(tid(page, 'workout-page-header')).toContainText(renamed);
  await expect(rows(page, EXERCISE)).toHaveCount(4);
  await expect(checks(page, EXERCISE).first()).toHaveAttribute('aria-checked', 'false');
  await expect(field(page, EXERCISE, 0, 'weightKg')).toHaveValue('75');
  await finish(page);

  // AC-021: a Sportart without exercises has no chips.
  await openStart(page);
  await tid(page, 'training-start-sport-running').click();
  await expect(tid(page, 'training-start-templates')).toHaveCount(0);

  // AC-019, AC-020: „Wie letztes Mal“ and the Vorlage as chips; the Vorlage names the training.
  await tid(page, 'training-start-sport-strength').click();
  await expect(tid(page, 'training-start-templates')).toBeVisible();
  await expect(tid(page, 'training-start-last')).toBeVisible();
  const chip = tid(page, 'training-start-templates').getByText(renamed, { exact: true });
  await chip.click();
  await expect(tid(page, 'training-start-name')).toHaveValue(renamed);
  await expect(tid(page, 'training-start-chosen')).toContainText(`${renamed} · 1 Übung`);
  // A second tap takes it back and empties the name it filled.
  await chip.click();
  await expect(tid(page, 'training-start-chosen')).toHaveCount(0);
  await expect(tid(page, 'training-start-name')).toHaveValue('');

  // AC-023: „Wie letztes Mal“ starts with the last training's exercises and values.
  await tid(page, 'training-start-last').click();
  await expect(tid(page, 'training-start-chosen')).toContainText(renamed);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'workout-page-header')).toContainText(renamed);
  await expect(rows(page, EXERCISE)).toHaveCount(4);
  await expect(checks(page, EXERCISE).first()).toHaveAttribute('aria-checked', 'false');
  await finish(page);

  // AC-022: the chosen Vorlage goes along into „Für später planen“ and „Planen“.
  await openStart(page);
  await tid(page, 'training-start-sport-strength').click();
  await tid(page, 'training-start-templates').getByText(renamed, { exact: true }).click();
  await tid(page, 'training-start-plan').click();
  await expect(tid(page, 'workout-sheet')).toContainText('Training planen');
  await expect(tid(page, 'workout-name')).toHaveValue(renamed);
  await expect(tid(page, 'workout-chosen')).toContainText(`${renamed} · 1 Übung`);
  await tid(page, 'workout-save').click();
  await expect(tid(page, 'workout-page')).toContainText('geplant');
  await expect(rows(page, EXERCISE)).toHaveCount(4);

  // AC-014: „Einplanen“ opens the plan sheet with the Vorlage; without series in a week.
  await openTrainings(page);
  await templateRows(page, renamed).first().getByText(renamed).first().click();
  await expect(tid(page, 'template-page')).toBeVisible();
  await tid(page, 'template-page-plan').click();
  await expect(tid(page, 'workout-sheet')).toContainText('Training planen');
  await expect(tid(page, 'workout-name')).toHaveValue(renamed);
  await expect(tid(page, 'workout-chosen')).toContainText(`${renamed} · 1 Übung`);
  await expect(tid(page, 'workout-plan-entry')).toContainText('Ohne Termin');
  await tid(page, 'workout-save').click();
  await expect(tid(page, 'workout-page')).toBeVisible();
  await expect(tid(page, 'workout-page')).toContainText('geplant');
  await expect(rows(page, EXERCISE)).toHaveCount(4);

  // AC-011: „Vorlage löschen“ with „Rückgängig“; the trainings made from it stay.
  await openTrainings(page);
  await templateRows(page, renamed).first().getByText(renamed).first().click();
  await tid(page, 'template-page-delete').click();
  await tid(page, 'template-delete-confirm').click();
  await expect(tid(page, 'sport-trainings')).toBeVisible();
  await expect(templateRows(page, renamed)).toHaveCount(0, { timeout: 30_000 });
  await tid(page, 'toast-action').click();
  await expect(templateRows(page, renamed)).toHaveCount(1, { timeout: 30_000 });
  await expect(
    tid(page, 'sport-trainings').locator('[data-testid^="workout-"]').filter({ hasText: renamed }),
  ).not.toHaveCount(0);

  // AC-013: an address that does not exist.
  await page.goto(`${SPORT}/sport/trainings/vorlagen/00000000-0000-4000-8000-000000000142`);
  await expect(tid(page, 'template-not-found')).toContainText('Vorlage nicht gefunden');
  await expect(tid(page, 'template-not-found-back')).toBeVisible();

  await removeLeftovers(page);
});
