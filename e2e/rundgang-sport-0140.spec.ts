import type { Browser, Page } from '@playwright/test';

import { choreDayLabel } from '@housekeeping/core';

import { E2E_SPORT_PORT } from './global-setup';
import { day, expect, test, tid, TODAY } from './helpers';

// Spec 0140 on the Sport build: a training planned with Soll-Sätze, started from „Als Nächstes“,
// tapped as planned and held to deviate, „Fertig“ with „Geplant ↔ gemacht“, „Nächstes Mal“ and
// „Einplanen“, and „Steigern um“ in the catalogue. Trainings and exercises are named „Sport0140 …“
// and deleted at the end, so the walk-through runs on a shared local database too.

const SPORT = process.env.E2E_SPORT_URL ?? `http://127.0.0.1:${E2E_SPORT_PORT}`;
const PREFIX = 'Sport0140';

async function signIn(page: Page, who: 'enrico' | 'nadja'): Promise<void> {
  await page.goto(`${SPORT}/`);
  await tid(page, `login-dev-${who}`).click();
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
}

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 700;

/** Deletes the walk-through's trainings, planned and running ones included, from „Trainings“. */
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
  await expect(leftovers).toHaveCount(0, { timeout: 30_000 });
  await page.goto(`${SPORT}/sport`);
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
  // The deletions are applied (no running training of mine left) before the next step starts.
  await expect(tid(page, 'sport-training-bar')).toHaveCount(0, { timeout: 30_000 });
}

const catalogRows = (page: Page) =>
  tid(page, 'sport-exercises').locator('[data-testid^="sport-exercises-row-"]');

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

async function openStart(page: Page): Promise<void> {
  await page.goto(`${SPORT}/sport`);
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
  await tid(page, isPhone(page) ? 'tab-starten' : 'sport-add').click();
  await expect(tid(page, 'training-start-sheet')).toBeVisible();
}

const plannedRows = (page: Page, name: string) =>
  tid(page, 'sport-planned').locator('[data-testid^="workout-"]').filter({ hasText: name });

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

test('AC-005, AC-006, AC-009, AC-012 to AC-014, AC-016, AC-023, AC-025, AC-026, AC-028, AC-029, AC-032, AC-034: plan, start, finish and plan the next one', async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000);
  await signIn(page, 'enrico');
  await removeLeftovers(page);
  await removeCatalogLeftovers(page);

  const name = `${PREFIX} Oberkörper`;
  const exercise = `${PREFIX} Bankdrücken`;

  // AC-005: „Für später planen“ opens „Training planen“ without Dauer; „Planen“ opens its page.
  await openStart(page);
  await tid(page, 'training-start-sport-strength').click();
  await tid(page, 'training-start-plan').click();
  await expect(tid(page, 'workout-sheet')).toContainText('Training planen');
  await expect(tid(page, 'workout-minutes')).toHaveCount(0);
  await tid(page, 'workout-name').fill(name);
  await tid(page, 'workout-save').click();
  await expect(tid(page, 'workout-page')).toBeVisible();
  await expect(tid(page, 'workout-page')).toContainText('heute · geplant');
  await expect(tid(page, 'workout-page-capture')).toHaveCount(0);

  // AC-006: an exercise with three Soll-Sätze; `+` repeats the Soll.
  await tid(page, 'training-add-exercise').click();
  await tid(page, 'exercise-picker-search-input').fill(exercise);
  await tid(page, 'exercise-picker-search-create-new').click();
  await tid(page, 'exercise-picker-log-type-weight_reps').click();
  await tid(page, 'exercise-picker-create').click();
  await expect(card(page, exercise)).toBeVisible();
  await card(page, exercise).locator('[data-testid^="set-add-"]').click();
  await expect(tid(page, 'set-editor')).toContainText('Soll-Satz');
  await fillSet(page, { reps: '8', weightKg: '75' });
  await card(page, exercise).locator('[data-testid^="set-add-"]').click();
  await card(page, exercise).locator('[data-testid^="set-add-"]').click();
  await expect(tiles(page, exercise)).toHaveCount(3);
  await expect(tiles(page, exercise).nth(2)).toContainText('8 × 75');
  await expect(tiles(page, exercise).nth(2)).toContainText('Soll');

  // AC-025, AC-023: „Steigern um“ refuses 0 and takes 1,25.
  await page.goto(`${SPORT}/sport/uebungen`);
  await catalogRows(page).filter({ hasText: exercise }).first().click();
  await expect(tid(page, 'exercise-progression-step')).toHaveAttribute(
    'placeholder',
    'Standard: 2,5 kg',
  );
  await tid(page, 'exercise-progression-step').fill('0');
  await expect(tid(page, 'exercise-sheet')).toContainText('Zwischen 0,25 und 1000');
  await tid(page, 'exercise-progression-step').fill('1,25');
  await expect(tid(page, 'exercise-sheet')).not.toContainText('Zwischen 0,25 und 1000');
  await page.getByRole('button', { name: 'Speichern' }).last().click();
  await expect(tid(page, 'exercise-sheet')).toHaveCount(0);

  // AC-032: „Als Nächstes“ on „Heute“, not under „Zuletzt“; AC-034: „Geplant“ in „Trainings“.
  await page.goto(`${SPORT}/sport/trainings`);
  await expect(plannedRows(page, name)).toHaveCount(1, { timeout: 30_000 });
  await expect(plannedRows(page, name).first()).toContainText('geplant');

  // AC-012: Nadja sees Enrico's plan but has no „Starten“.
  const nadja = await asNadja(browser, page);
  await nadja.page.goto(`${SPORT}/sport/trainings`);
  await expect(plannedRows(nadja.page, name)).toHaveCount(1, { timeout: 30_000 });
  await plannedRows(nadja.page, name).first().click();
  await expect(tid(nadja.page, 'workout-page')).toBeVisible();
  await expect(tid(nadja.page, 'workout-page-start')).toHaveCount(0);
  await nadja.context.close();

  await page.goto(`${SPORT}/sport`);
  await expect(tid(page, 'sport-upcoming')).toContainText(name, { timeout: 30_000 });
  if (await tid(page, 'sport-recent').count()) {
    await expect(tid(page, 'sport-recent')).not.toContainText(name);
  }

  // AC-009, AC-013: „Starten“ opens the Trainingsmodus with the Soll as open sets.
  await tid(page, 'sport-upcoming').locator('[data-testid^="sport-upcoming-start-"]').click();
  await expect(tid(page, 'training-title')).toHaveText(name);
  await expect(tiles(page, exercise)).toHaveCount(3);
  await expect(tiles(page, exercise).first()).toHaveAttribute('aria-checked', 'false');
  await tiles(page, exercise).first().click();
  await expect(tiles(page, exercise).first()).toHaveAttribute('aria-checked', 'true');
  await tiles(page, exercise).nth(1).click();
  // AC-014: holding deviates: „Soll 8 × 75“ stays on the tile.
  await tiles(page, exercise).nth(2).click({ delay: 700 });
  await tid(page, 'set-field-weightKg').fill('77,5');
  await tid(page, 'set-done').click();
  await tid(page, 'set-save').click();
  await expect(tid(page, 'set-editor')).toHaveCount(0);
  await expect(tiles(page, exercise).nth(2)).toContainText('8 × 77,5');
  await expect(tiles(page, exercise).nth(2)).toContainText('Soll 8 × 75');
  await expect(tiles(page, exercise).nth(2)).toHaveAttribute('aria-checked', 'true');
  // AC-013: ticked as planned, the tile shows no „Soll“ any more.
  await expect(tiles(page, exercise).first()).not.toContainText('Soll');

  // AC-016: „mehr“; AC-023: the next Soll +1,25 kg; AC-026: `−` and `+` change only this one.
  await tid(page, 'training-finish').click();
  await expect(tid(page, 'training-finish-exercises')).toContainText('mehr');
  await expect(tid(page, 'training-finish-exercises')).toContainText(
    'Soll 3 × 8 · 75 kg → 3 × 8 · bis 77,5 kg',
  );
  await expect(tid(page, 'finish-next-0')).toContainText('3 × 8 · 76,25 kg · +1,25 kg');
  await tid(page, 'finish-next-minus-0').click();
  await expect(tid(page, 'finish-next-0')).toContainText('3 × 8 · 75 kg · angepasst');
  await tid(page, 'finish-next-plus-0').click();
  await tid(page, 'finish-next-plus-0').click();
  await expect(tid(page, 'finish-next-0')).toContainText('3 × 8 · 77,5 kg · angepasst');

  // AC-028, AC-031: „Einplanen“ on request, then a week later without a series.
  await expect(tid(page, 'training-finish-next')).toContainText('Fürs nächste Mal anlegen');
  await tid(page, 'training-finish-plan').click();
  await expect(tid(page, 'training-finish-next')).toContainText(
    `${choreDayLabel(day(7), TODAY)} · Ohne Termin`,
  );
  await tid(page, 'training-finish-minutes').fill('50');
  await tid(page, 'training-finish-save').click();
  await expect(tid(page, 'workout-page')).toBeVisible();
  if (await tid(page, 'workout-calendar-sheet').count()) {
    await tid(page, 'workout-calendar-no').click();
  }

  // The finished one under its month, the next one under „Geplant“ with its Soll.
  await page.goto(`${SPORT}/sport/trainings`);
  await expect(plannedRows(page, name)).toHaveCount(1, { timeout: 30_000 });
  await expect(
    tid(page, 'sport-trainings')
      .locator('[data-testid^="sport-month-"]')
      .locator('[data-testid^="workout-"]')
      .filter({ hasText: name }),
  ).not.toHaveCount(0);
  await plannedRows(page, name).first().click();
  const go = tid(page, 'workout-page-start');
  await expect(go).toBeVisible();
  // „Starten“ lies whole inside the window beside „Bearbeiten“ (as in spec 0145, AC-007).
  const width = page.viewportSize()?.width ?? 0;
  await expect
    .poll(async () => {
      const box = await go.boundingBox();
      return box ? box.x + box.width : Number.POSITIVE_INFINITY;
    })
    .toBeLessThanOrEqual(width);
  await expect(tiles(page, exercise)).toHaveCount(3);
  await expect(tiles(page, exercise).first()).toContainText('8 × 77,5');

  await removeLeftovers(page);
  await removeCatalogLeftovers(page);
});

test('AC-029: without „Einplanen“ no second training', async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page, 'enrico');
  await removeLeftovers(page);

  const name = `${PREFIX} Ohne Plan`;
  await openStart(page);
  await tid(page, 'training-start-sport-strength').click();
  await tid(page, 'training-start-name').fill(name);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'training-title')).toHaveText(name);
  await tid(page, 'training-add-exercise').click();
  await tid(page, 'exercise-picker-search-input').fill('bank');
  await tid(page, 'exercise-picker').getByText('Bankdrücken', { exact: true }).first().click();
  await card(page, 'Bankdrücken').locator('[data-testid^="set-add-"]').click();
  await fillSet(page, { reps: '8', weightKg: '60' });
  await tiles(page, 'Bankdrücken').first().click();

  await tid(page, 'training-finish').click();
  // A training without Soll keeps the summary of spec 0132 and offers „wie heute“.
  await expect(tid(page, 'training-finish-exercises')).not.toContainText('Geplant');
  await expect(tid(page, 'finish-next-0')).toContainText('8 × 60 kg · wie heute');
  // Einplanen stays off unless switched on.
  await expect(tid(page, 'training-finish-next')).toContainText('Fürs nächste Mal anlegen');
  await tid(page, 'training-finish-minutes').fill('30');
  await tid(page, 'training-finish-save').click();
  await expect(tid(page, 'workout-page')).toBeVisible();

  await page.goto(`${SPORT}/sport/trainings`);
  await expect(tid(page, 'sport-trainings')).toContainText(name, { timeout: 30_000 });
  await expect(plannedRows(page, name)).toHaveCount(0);
  await removeLeftovers(page);
});
