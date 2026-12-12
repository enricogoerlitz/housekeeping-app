import type { Browser, Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import { expect, test, tid } from './helpers';

// Spec 0140 on the Sport build, what spec 0148 left of it: a training planned with „Für später
// planen“ (no Dauer), „Als Nächstes“ and „Geplant“, Nadja seeing it without a „Starten“, „Starten“
// opening the page, and „Steigern um“ in the catalogue. Gone with spec 0148: Soll-Sätze, tapping as
// planned and holding to deviate, „Fertig“ with „Geplant ↔ gemacht“, „Nächstes Mal“ and „Einplanen“
// (a planned set is a set with values and no tick). Trainings and exercises are named „Sport0140 …“
// and deleted at the end, so the walk-through runs on a shared local database too.

const SPORT = process.env.E2E_SPORT_URL ?? `http://127.0.0.1:${E2E_SPORT_PORT}`;
const PREFIX = 'Sport0140';

async function signIn(page: Page, who: 'enrico' | 'nadja'): Promise<void> {
  await page.goto(`${SPORT}/`);
  await tid(page, `login-dev-${who}`).click();
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
}

/** Berlin's calendar day, as the app counts it. */
function day(offset: number): string {
  const now = new Date(Date.now() + offset * 86_400_000);
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(now);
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
    await tid(page, 'workout-page-more').click();
    await tid(page, 'workout-page-more-delete').click();
    await tid(page, 'workout-delete-confirm').click();
    await expect(tid(page, 'sport-trainings')).toBeVisible();
  }
  await expect(leftovers).toHaveCount(0, { timeout: 30_000 });
  await page.goto(`${SPORT}/sport`);
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
}

const catalogRows = (page: Page) =>
  tid(page, 'sport-exercises').locator('[data-testid^="sport-exercises-row-"]');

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

const card = (page: Page, name: string) =>
  page
    .locator('[data-testid^="exercise-"]:visible')
    .filter({ has: page.locator('[data-testid^="sets-"]') })
    .filter({ hasText: name })
    .first();
// Spec 0159: a set is a cell; its accessible name tells „gemacht“ or „offen“.
const states = (page: Page, name: string) =>
  card(page, name).getByRole('button', { name: /Satz \d+, / });

/** Fills the open sheet „Satz N“ with reps and weight and saves it. */
async function saveSheet(page: Page, reps: string, kg: string): Promise<void> {
  await tid(page, 'set-sheet-reps').fill(reps);
  await tid(page, 'set-sheet-weightKg').fill(kg);
  await tid(page, 'set-sheet-save').click();
  await expect(tid(page, 'set-sheet')).toHaveCount(0);
}

async function openStart(page: Page): Promise<void> {
  await page.goto(`${SPORT}/sport`);
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
  await tid(page, isPhone(page) ? 'tab-starten' : 'sport-add').click();
  await expect(tid(page, 'training-start-sheet')).toBeVisible();
}

const monthRows = (page: Page, name: string) =>
  tid(page, 'sport-trainings')
    .locator('[data-testid^="sport-month-"]')
    .locator('[data-testid^="workout-"]')
    .filter({ hasText: name });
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

test('AC-005, AC-006, AC-009, AC-012, AC-023, AC-025, AC-032, AC-034: plan, see, start and fill in', async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000);
  await signIn(page, 'enrico');
  await removeLeftovers(page);
  await removeCatalogLeftovers(page);

  const name = `${PREFIX} Oberkörper`;
  const exercise = `${PREFIX} Bankdrücken`;

  // AC-005: Spec 0150: planning is the start sheet (a future day reads „Planen“); no Dauer is asked
  // and the page opens at once. The walk-through plans for today, because only today's sets tick.
  await openStart(page);
  await tid(page, `training-start-day-${day(1)}`).click();
  await expect(tid(page, 'training-start')).toContainText('Planen');
  await tid(page, `training-start-day-${day(0)}`).click();
  await tid(page, 'training-start-sport-strength').click();
  // Spec 0150: „Leer“ stands under „Womit“ only when there is something else to choose.
  if (await tid(page, 'training-start-empty').isVisible())
    await tid(page, 'training-start-empty').click();
  await tid(page, 'training-start-name').fill(name);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'workout-page')).toBeVisible();
  // Spec 0155, REQ-001: a training of today is never „geplant“.
  await expect(tid(page, 'workout-page-header-subtitle')).not.toContainText('geplant');

  // AC-006: an exercise with three open sets, no value typed, so nothing is ticked.
  await tid(page, 'training-add-exercise').click();
  await tid(page, 'exercise-picker-search-input').fill(exercise);
  await tid(page, 'exercise-picker-search-create-new').click();
  await tid(page, 'exercise-picker-log-type-weight_reps').click();
  await tid(page, 'exercise-picker-create').click();
  await tid(page, 'exercise-picker-add').click();
  await expect(card(page, exercise)).toBeVisible();
  // Spec 0154, REQ-003: a new exercise comes with one empty open set. Spec 0159: more open sets
  // are planned with „Plan ändern“; „+“ in a training would make a set done.
  const more = card(page, exercise).locator('[data-testid^="exercise-more-"]').first();
  const moreId = await more.getAttribute('data-testid');
  await more.click();
  await tid(page, `${moreId}-editPlan`).click();
  for (let index = 0; index < 2; index += 1) {
    await card(page, exercise).locator('[data-testid^="set-add-"]').click();
    await saveSheet(page, '8', '20');
  }
  await card(page, exercise).locator('[data-testid^="set-plan-done-"]').click();
  await expect(states(page, exercise)).toHaveCount(3);
  await expect(states(page, exercise).first()).toHaveAccessibleName(/, offen/);
  await expect(tid(page, 'workout-page-header-subtitle')).not.toContainText('geplant');

  // Spec 0157: the progression fields „Steigern um“ and the rule are gone from „Übung bearbeiten“.
  await page.goto(`${SPORT}/sport/uebungen`);
  await catalogRows(page).filter({ hasText: exercise }).first().click();
  await tid(page, 'exercise-page-edit').click();
  await expect(tid(page, 'exercise-progression-step')).toHaveCount(0);
  await expect(tid(page, 'exercise-progression-rule')).toHaveCount(0);
  await page.getByRole('button', { name: 'Speichern' }).last().click();
  await expect(tid(page, 'exercise-sheet')).toHaveCount(0);

  // AC-032, AC-034 as changed by spec 0155 (REQ-002, REQ-003): a training of today stands under
  // „Training heute“ on „Heute“ and under its month in „Trainings“, not under „Geplant“.
  await page.goto(`${SPORT}/sport/trainings`);
  await expect(monthRows(page, name)).toHaveCount(1, { timeout: 30_000 });
  await expect(plannedRows(page, name)).toHaveCount(0);

  // AC-012: Nadja sees Enrico's training but has no „Los“ for it.
  const nadja = await asNadja(browser, page);
  await nadja.page.goto(`${SPORT}/sport/trainings`);
  await expect(monthRows(nadja.page, name)).toHaveCount(1, { timeout: 30_000 });
  await nadja.page.goto(`${SPORT}/sport`);
  const hers = tid(nadja.page, 'sport-today-now');
  await expect(hers).toContainText(name, { timeout: 30_000 });
  const shownToHer = hers.locator('[data-testid^="workout-"]').filter({ hasText: name });
  const herViewId = ((await shownToHer.first().getAttribute('data-testid')) ?? '').replace(
    'workout-',
    '',
  );
  await expect(tid(nadja.page, `sport-today-open-${herViewId}`)).toHaveCount(0);
  await nadja.context.close();

  await page.goto(`${SPORT}/sport`);
  await expect(tid(page, 'sport-today-now')).toContainText(name, { timeout: 30_000 });
  if (await tid(page, 'sport-recent').count()) {
    await expect(tid(page, 'sport-recent')).not.toContainText(name);
  }

  // AC-009: „Los“ opens the page (spec 0148: nothing runs); a done set makes it „fertig“
  // (spec 0154, REQ-017: no ✓, a typed value makes the set done).
  // Spec 0150: other trainings of the day may stand there too, so pick this one by its id.
  const planned = tid(page, 'sport-today-now')
    .locator('[data-testid^="workout-"]')
    .filter({ hasText: name });
  const plannedId = ((await planned.first().getAttribute('data-testid')) ?? '').replace(
    'workout-',
    '',
  );
  await tid(page, `sport-today-open-${plannedId}`).click();
  await expect(tid(page, 'workout-page-header')).toContainText(name);
  await expect(states(page, exercise)).toHaveCount(3);
  // Set 1 has no plan, so a tap opens the sheet; saving it makes the set done.
  await states(page, exercise).first().click();
  await saveSheet(page, '8', '20');
  await expect(states(page, exercise).first()).toHaveAccessibleName(/, gemacht/);
  await expect(tid(page, 'workout-page-sync')).toHaveCount(0, { timeout: 30_000 });

  // Now it is no longer planned: under its month, not under „Geplant“.
  await page.goto(`${SPORT}/sport/trainings`);
  await expect(plannedRows(page, name)).toHaveCount(0, { timeout: 30_000 });
  await expect(
    tid(page, 'sport-trainings')
      .locator('[data-testid^="sport-month-"]')
      .locator('[data-testid^="workout-"]')
      .filter({ hasText: name }),
  ).not.toHaveCount(0);

  await removeLeftovers(page);
  await removeCatalogLeftovers(page);
});
