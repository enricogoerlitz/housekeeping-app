import type { Browser, Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import { expect, nameNewActivity, removeActivities, test, tid } from './helpers';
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

// Spec 0158: a training on a day without a sport Termin gets a new one at „Sport0142 Studio“.
test.afterAll(() => removeActivities(PREFIX));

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
// Spec 0159: a set is a cell; its accessible name tells „gemacht“ or „offen“ and its values or plan.
const rows = (page: Page, name: string) =>
  card(page, name).getByRole('button', { name: /Satz \d+, / });
const states = rows;
/** The sheet „Satz N“ of a set: a long press opens it for any cell. */
const openSheet = (page: Page, name: string, row: number) =>
  rows(page, name).nth(row).click({ delay: 600 });

/**
 * Spec 0154, REQ-003: an exercise comes with last time's sets, and on a shared database (or after
 * the other walk-throughs) Bankdrücken has some; its cells are emptied through the sheet's
 * „Satz löschen“.
 */
async function clearSets(page: Page, name: string): Promise<void> {
  for (let left = await rows(page, name).count(); left > 0; left -= 1) {
    await openSheet(page, name, 0);
    await tid(page, 'set-sheet-delete').click();
    await expect(rows(page, name)).toHaveCount(left - 1);
  }
}

/** Saves 8 × 75 as a new set (saved in a training of today it is done). */
async function typeFirstSet(page: Page, name: string): Promise<void> {
  await card(page, name).locator('[data-testid^="set-add-"]').click();
  await tid(page, 'set-sheet-reps').fill('8');
  await tid(page, 'set-sheet-weightKg').fill('75');
  await tid(page, 'set-sheet-save').click();
  await expect(tid(page, 'set-sheet')).toHaveCount(0);
}

async function openStart(page: Page): Promise<void> {
  await page.goto(`${SPORT}/sport`);
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
  await tid(page, isPhone(page) ? 'tab-starten' : 'sport-add').click();
  await expect(tid(page, 'training-start-sheet')).toBeVisible();
}

/** Berlin's calendar day, as the app counts it. */
function day(offset: number): string {
  const now = new Date(Date.now() + offset * 86_400_000);
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(now);
}

// Spec 0150: on the phone only some Sportart chips show; „Mehr …“ reveals the rest.
async function pickSport(page: Page, key: string): Promise<void> {
  const chip = tid(page, `training-start-sport-${key}`);
  if (!(await chip.isVisible())) await tid(page, 'training-start-sport-more').click();
  await chip.click();
}

/** ⋯ › „Alle wie geplant“ (spec 0154, AC-028), so the training is done, and waits for the queue. */
async function finish(page: Page): Promise<void> {
  const menu = card(page, EXERCISE).locator('[data-testid^="exercise-more-"]').first();
  const menuId = await menu.getAttribute('data-testid');
  await menu.click();
  await tid(page, `${menuId}-allPlanned`).click();
  await expect(states(page, EXERCISE).first()).toHaveAccessibleName(/, gemacht/);
  await expect(tid(page, 'workout-page-sync')).toHaveCount(0, { timeout: 30_000 });
}

/** Two days of the month after next (spec 0235): no other walk-through plans there. */
function twoDays(): [string, string] {
  const [year = 0, month = 0] = day(0).split('-').map(Number);
  const ahead = new Date(Date.UTC(year, month + 1, 1)).toISOString().slice(0, 7);
  return [`${ahead}-10`, `${ahead}-12`];
}

/** „Mehrere Tage“ in the open start sheet, two months on, with both days chosen. */
async function pickTwoDays(page: Page): Promise<void> {
  await expect(tid(page, 'training-start-sheet')).toBeVisible();
  await tid(page, 'training-start-day-several').click();
  const [first, second] = twoDays();
  // „Einplanen“ offers a day a week on, which may lie in the next month already.
  for (let step = 0; step < 2; step += 1) {
    if (await tid(page, `training-start-days-day-${first}`).isVisible()) break;
    await tid(page, 'training-start-days-next').click();
  }
  await tid(page, `training-start-days-day-${first}`).click();
  await tid(page, `training-start-days-day-${second}`).click();
}

/** The activity of the new Termine: the walk-through's own one, so they are deleted with it. */
async function nameNewActivityOfDays(page: Page, name: string): Promise<void> {
  const own = tid(page, 'training-start-activity').getByRole('radio', { name, exact: true });
  await own.first().click();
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

  // A training with three sets 8 × 75 (a saved set is done, the copies planned with „Plan ändern“
  // stay open).
  await openStart(page);
  // Spec 0150: „Leer“ so that no plan of the shared database is taken up; the name is typed.
  await pickSport(page, 'strength');
  // Spec 0150: „Leer“ stands under „Womit“ only when there is something else to choose.
  if (await tid(page, 'training-start-empty').isVisible())
    await tid(page, 'training-start-empty').click();
  await tid(page, 'training-start-name').fill(planned);
  // Spec 0158, REQ-006: without a sport Termin today the sheet makes one.
  await nameNewActivity(page, 'training-start', `${PREFIX} Studio`);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'workout-page')).toBeVisible();
  // AC-003: no exercise yet, so no „Als Vorlage speichern“.
  await tid(page, 'workout-page-more').click();
  await expect(tid(page, 'workout-page-more-template')).toHaveCount(0);
  // On desktop the ⋯ menu kept blocking the page after Escape; a reload leaves it closed.
  await page.reload();
  await expect(tid(page, 'workout-page')).toBeVisible({ timeout: 60_000 });
  await tid(page, 'training-add-exercise').click();
  await tid(page, 'exercise-picker-search-input').fill('bank');
  await tid(page, 'exercise-picker').getByText(EXERCISE, { exact: true }).first().click();
  await tid(page, 'exercise-picker-add').click();
  await expect(card(page, EXERCISE)).toBeVisible();
  await clearSets(page, EXERCISE);
  await typeFirstSet(page, EXERCISE);
  const more = card(page, EXERCISE).locator('[data-testid^="exercise-more-"]').first();
  const moreId = await more.getAttribute('data-testid');
  await more.click();
  await tid(page, `${moreId}-editPlan`).click();
  for (let copy = 0; copy < 2; copy += 1) {
    // Plan mode: the sheet starts with the set before (8 × 75), saving adds an open set.
    await card(page, EXERCISE).locator('[data-testid^="set-add-"]').click();
    await tid(page, 'set-sheet-save').click();
    await expect(tid(page, 'set-sheet')).toHaveCount(0);
  }
  await card(page, EXERCISE).locator('[data-testid^="set-plan-done-"]').click();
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
  await expect(states(page, EXERCISE).first()).toHaveAccessibleName(/Plan 8 × 75/);

  // AC-009: a fourth set in the editor.
  await card(page, EXERCISE).locator('[data-testid^="set-add-"]').click();
  await tid(page, 'set-sheet-save').click();
  await expect(tid(page, 'set-sheet')).toHaveCount(0);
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

  // AC-006, AC-007: under „Vorlagen“ with its line; Nadja sees it too.
  await openTrainings(page);
  // Spec 0150: the „Pläne“ group is gone, „Vorlagen“ always shows.
  await expect(tid(page, 'sport-templates')).toBeVisible();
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

  // AC-017: „Jetzt starten“ (▶ in the row) opens the page with the sets open, nothing runs. Spec
  // 0158, REQ-008 (AC-025): through „Training starten“ with the Vorlage and a Termin of today.
  await tid(page, 'sport-templates').locator('[data-testid^="template-start-"]').first().click();
  await expect(tid(page, 'training-start-sheet')).toBeVisible();
  await expect(tid(page, 'training-start-name')).toHaveValue(renamed);
  await nameNewActivity(page, 'training-start', `${PREFIX} Studio`);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'workout-page-header')).toContainText(renamed);
  await expect(rows(page, EXERCISE)).toHaveCount(4);
  await expect(states(page, EXERCISE).first()).toHaveAccessibleName(/, offen, Plan 8 × 75/);
  await finish(page);

  // AC-021: a Sportart without exercises has no Vorlagen.
  await openStart(page);
  await pickSport(page, 'running');
  await expect(tid(page, 'training-start-templates')).toHaveCount(0);

  // AC-019, AC-020: the Vorlage is a row under „Womit“; it names the training.
  // Spec 0150: the template chips and „Wie letztes Mal“ are gone (rows „Vorlage“ and „Früheres Training“).
  await pickSport(page, 'strength');
  await expect(tid(page, 'training-start-templates')).toBeVisible();
  const earlier = tid(page, 'training-start-earlier').locator(
    '[data-testid^="training-start-earlier-"]',
  );
  await expect(earlier.filter({ hasText: renamed }).first()).toBeVisible();
  const chip = tid(page, 'training-start-templates').getByText(renamed, { exact: true });
  await chip.click();
  await expect(tid(page, 'training-start-name')).toHaveValue(renamed);
  // „Leer“ takes it back and empties the name it filled.
  await tid(page, 'training-start-empty').click();
  await expect(tid(page, 'training-start-name')).toHaveValue('');

  // AC-023: the earlier training starts with its exercises and values, as open sets.
  await earlier.filter({ hasText: renamed }).first().click();
  await expect(tid(page, 'training-start-name')).toHaveValue(renamed);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'workout-page-header')).toContainText(renamed);
  await expect(rows(page, EXERCISE)).toHaveCount(4);
  await expect(states(page, EXERCISE).first()).toHaveAccessibleName(/, offen, Plan 8 × 75/);
  await finish(page);

  // AC-022: the chosen Vorlage goes along into „Planen“ (tomorrow).
  // Spec 0150: no „Für später planen“ button; the day „Morgen“ turns „Starten“ into „Planen“.
  await openStart(page);
  await pickSport(page, 'strength');
  await tid(page, 'training-start-templates').getByText(renamed, { exact: true }).click();
  await tid(page, `training-start-day-${day(1)}`).click();
  await expect(tid(page, 'training-start')).toContainText('Planen');
  await expect(tid(page, 'training-start-name')).toHaveValue(renamed);
  await nameNewActivity(page, 'training-start', `${PREFIX} Studio`);
  await tid(page, 'training-start').click();
  // A new Termin is written first (online), which can take a while on CI.
  await expect(tid(page, 'workout-page')).toBeVisible({ timeout: 30_000 });
  await expect(tid(page, 'workout-page')).toContainText('geplant');
  await expect(rows(page, EXERCISE)).toHaveCount(4);

  // AC-014: „Einplanen“ opens the start sheet with the Vorlage; tomorrow plans it.
  await openTrainings(page);
  await templateRows(page, renamed).first().getByText(renamed).first().click();
  await expect(tid(page, 'template-page')).toBeVisible();
  await tid(page, 'template-page-plan').click();
  // Spec 0150: „Einplanen“ opens „Training starten“ with the Vorlage; no „Ohne Termin“ line (Termin
  // chips show only where the day has a sport Termin).
  await expect(tid(page, 'training-start-sheet')).toBeVisible();
  await expect(tid(page, 'training-start-name')).toHaveValue(renamed);
  await tid(page, `training-start-day-${day(1)}`).click();
  await expect(tid(page, 'training-start')).toContainText('Planen');
  await nameNewActivity(page, 'training-start', `${PREFIX} Studio`);
  await tid(page, 'training-start').click();
  // A new Termin is written first (online), which can take a while on CI.
  await expect(tid(page, 'workout-page')).toBeVisible({ timeout: 30_000 });
  await expect(tid(page, 'workout-page')).toContainText('geplant');
  await expect(rows(page, EXERCISE)).toHaveCount(4);

  // Spec 0235, AC-002, AC-015, AC-012, AC-017: the Vorlage on two days at once, undone in one step.
  await openTrainings(page);
  await templateRows(page, renamed).first().getByText(renamed).first().click();
  await tid(page, 'template-page-plan').click();
  await pickTwoDays(page);
  const [first, second] = twoDays();
  await expect(tid(page, 'training-start')).toContainText('2 planen');
  await tid(page, 'training-start-days-new').click();
  await nameNewActivityOfDays(page, `${PREFIX} Studio`);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'toast-message')).toContainText(`${renamed}: 2 Tage geplant`, {
    timeout: 30_000,
  });
  await expect(tid(page, 'training-start-sheet')).toHaveCount(0);
  await tid(page, 'toast-action').click();
  await expect(tid(page, 'toast-message')).toHaveCount(0, { timeout: 30_000 });
  // The days are free again: planned ones would say „steht schon im Plan“.
  await tid(page, 'template-page-plan').click();
  await pickTwoDays(page);
  for (const date of [first, second]) {
    await expect(tid(page, `training-start-day-row-${date}`)).not.toContainText(
      'steht schon im Plan',
      { timeout: 30_000 },
    );
  }
  await expect(tid(page, 'training-start')).toContainText('2 planen');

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
