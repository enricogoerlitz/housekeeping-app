import type { Locator, Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import { expect, isPhone, nameNewActivity, removeActivities, test, tid } from './helpers';

// Spec 0148 on the Sport build: the training as a Trainingsbuch. One page for every training, sets
// as a table with fields typed straight in („Eintippen = gemacht“), ✓ that starts nothing, ⋯ at set
// and exercise, deleting with a dialog, „Im Studio“. Trainings are named „Sport0148 …“ and deleted
// at the end, so the walk-through runs on a shared local database too.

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
const PREFIX = 'Sport0148';

test.afterAll(() => removeActivities(PREFIX));
const SHOTS = process.env.E2E_SHOTS;

async function signIn(page: Page): Promise<void> {
  await page.goto(`${SPORT}/`);
  await tid(page, 'login-dev-enrico').click();
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
}

async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false });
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
    await deleteTraining(page);
    await expect(tid(page, 'sport-trainings')).toBeVisible();
  }
}

async function deleteTraining(page: Page): Promise<void> {
  await tid(page, 'workout-page-more').click();
  await tid(page, 'workout-page-more-delete').click();
  await tid(page, 'workout-delete-confirm').click();
}

async function start(page: Page, sport: string, name: string): Promise<void> {
  await openStart(page);
  await expect(tid(page, 'training-start-sheet')).toBeVisible();
  // Spec 0150: the sport chip may sit behind „Mehr …“ on the phone; „Leer“ starts without a plan.
  const chip = tid(page, `training-start-sport-${sport}`);
  if (!(await chip.isVisible())) await tid(page, 'training-start-sport-more').click();
  await chip.click();
  const empty = tid(page, 'training-start-empty');
  if (await empty.isVisible()) await empty.click();
  await tid(page, 'training-start-name').fill(name);
  // Spec 0158, REQ-006: without a sport Termin today the sheet makes one.
  await nameNewActivity(page, 'training-start', `${PREFIX} Studio`);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'workout-page')).toBeVisible();
  await expect(page).toHaveURL(/\/sport\/trainings\/[0-9a-f-]{36}$/);
}

/** The card of an exercise on the page. */
function card(page: Page, name: string): Locator {
  return page
    .locator('[data-testid^="exercise-"]:visible')
    .filter({ has: page.locator('[data-testid^="sets-"]') })
    .filter({ hasText: name })
    .first();
}

/** Opens a ⋯ menu and picks an entry (`<testID>-<value>`). */
async function pick(page: Page, trigger: Locator, value: string): Promise<void> {
  const id = await trigger.getAttribute('data-testid');
  await trigger.click();
  await tid(page, `${id}-${value}`).click();
}

// Spec 0159: a set is a cell; its accessible name tells „gemacht“ or „offen“ and its values.
const states = (exercise: Locator) => exercise.getByRole('button', { name: /Satz \d+, / });
const done = (exercise: Locator, row: number) =>
  expect(states(exercise).nth(row)).toHaveAccessibleName(/, gemacht/);
const open = (exercise: Locator, row: number) =>
  expect(states(exercise).nth(row)).toHaveAccessibleName(/, offen/);
/** The sheet „Satz N“ of a set: a tap on a done cell, a long press on an open one. */
const openSheet = (exercise: Locator, row: number) =>
  states(exercise).nth(row).click({ delay: 600 });
/** Fills fields of the open sheet („reps“, „weightKg“) and saves it. */
async function saveSheet(page: Page, values: { reps?: string; weightKg?: string }): Promise<void> {
  if (values.reps !== undefined) await tid(page, 'set-sheet-reps').fill(values.reps);
  if (values.weightKg !== undefined) await tid(page, 'set-sheet-weightKg').fill(values.weightKg);
  await tid(page, 'set-sheet-save').click();
  await expect(tid(page, 'set-sheet')).toHaveCount(0);
}

test('REQ-004 to REQ-006, REQ-008 to REQ-010, REQ-013: a training as a Trainingsbuch', async ({
  page,
}) => {
  await signIn(page);
  await removeLeftovers(page);
  await page.goto(`${SPORT}/sport`);
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });

  // REQ-011: „Training starten“ opens the new page; nothing runs (AC-027).
  await start(page, 'strength', `${PREFIX} Push`);
  const url = page.url();
  const id = url.split('/').pop() ?? '';
  await expect(tid(page, 'sport-training-bar')).toHaveCount(0);
  await expect(tid(page, 'workout-page-header')).toContainText(`${PREFIX} Push`);

  // REQ-009, AC-024 to AC-025: all exercises at once, two ticked, „2 hinzufügen“.
  await tid(page, 'training-add-exercise').click();
  await expect(tid(page, 'exercise-picker')).toBeVisible();
  await expect(tid(page, 'exercise-picker-add')).toBeDisabled();
  await tid(page, 'exercise-picker-search-input').fill('Bankdrücken');
  await tid(page, 'exercise-picker').getByText('Bankdrücken', { exact: true }).first().click();
  await tid(page, 'exercise-picker-search-input').fill('Klimmzüge');
  await tid(page, 'exercise-picker').getByText('Klimmzüge', { exact: true }).first().click();
  await expect(tid(page, 'exercise-picker-add')).toContainText('2 hinzufügen');
  await tid(page, 'exercise-picker-add').click();
  await expect(tid(page, 'exercise-picker')).toHaveCount(0);
  const bench = card(page, 'Bankdrücken');
  await expect(bench).toBeVisible();
  await expect(card(page, 'Klimmzüge')).toBeVisible();
  // Spec 0154, REQ-003: an exercise comes with last time's sets; on a shared database Bankdrücken
  // may have some, so the cells are emptied first (spec 0159: „Satz löschen“ in the sheet).
  for (let left = await states(bench).count(); left > 0; left -= 1) {
    await openSheet(bench, 0);
    await tid(page, 'set-sheet-delete').click();
    await expect(states(bench)).toHaveCount(left - 1);
  }

  // AC-012: „+“ without a set before opens the sheet with empty fields and no reference.
  await bench.locator('[data-testid^="set-add-"]').click();
  await expect(tid(page, 'set-sheet-reps')).toHaveValue('');
  await expect(tid(page, 'set-sheet-take')).toHaveCount(0);
  await expect(tid(page, 'set-sheet-repeat')).toHaveCount(0);
  await expect(tid(page, 'set-sheet-save')).toBeDisabled();
  // AC-031: saved values make the set done at once (today's training).
  await saveSheet(page, { reps: '12', weightKg: '22' });
  await done(bench, 0);

  // AC-012: the next set starts empty, the set before stands above as „Wie Satz 1“ (spec 0231,
  // REQ-003: a tap there saves it, so it no longer fills the fields); it is done with the first
  // value saved (spec 0157: no grey placeholder with the plan).
  await bench.locator('[data-testid^="set-add-"]').click();
  await expect(tid(page, 'set-sheet-repeat')).toContainText('Wie Satz 1: 12 × 22 kg');
  await expect(tid(page, 'set-sheet-repeat')).toContainText('eintragen');
  await expect(tid(page, 'set-sheet-take')).toHaveCount(0);
  await expect(tid(page, 'set-sheet-reps')).toHaveValue('');
  await expect(tid(page, 'set-sheet-weightKg')).toHaveValue('');
  await saveSheet(page, { reps: '8' });
  await done(bench, 1);
  await openSheet(bench, 1);
  await saveSheet(page, { weightKg: '50' });
  await expect(states(bench).nth(1)).toHaveAccessibleName(/8 × 50 kg/);
  await shot(page, 'phone-light-table');

  // AC-013: a weight changed in the sheet; „abc“ gives a reason and blocks „Speichern“.
  await openSheet(bench, 1);
  await tid(page, 'set-sheet-weightKg').fill('abc');
  await expect(tid(page, 'set-sheet-save')).toBeDisabled();
  await saveSheet(page, { weightKg: '55' });
  await expect(states(bench).nth(1)).toHaveAccessibleName(/8 × 55 kg/);

  // AC-014 (spec 0154, REQ-017, AC-030): emptying a done set's fields opens it again („Wieder
  // offen“), and nothing starts a timer or rest.
  await openSheet(bench, 0);
  await tid(page, 'set-sheet-reps').fill('');
  await tid(page, 'set-sheet-weightKg').fill('');
  await expect(tid(page, 'set-sheet-save')).toHaveAccessibleName('Wieder offen');
  await tid(page, 'set-sheet-save').click();
  await expect(tid(page, 'set-sheet')).toHaveCount(0);
  await open(bench, 0);
  await expect(tid(page, 'sport-timer-bar')).toHaveCount(0);
  await openSheet(bench, 0);
  await saveSheet(page, { reps: '12', weightKg: '22' });
  await done(bench, 0);

  // AC-019 (spec 0157): the „+2,5 kg“ step button is gone; a new set stays empty in a training.
  await bench.locator('[data-testid^="set-add-"]').click();
  await expect(tid(page, 'set-sheet-weightKg')).toHaveValue('');
  await expect(bench.locator('[data-testid^="exercise-raise-"]')).toHaveCount(0);
  await saveSheet(page, { reps: '5', weightKg: '60' });
  await expect(states(bench).nth(1)).toHaveAccessibleName(/8 × 55 kg/);

  // AC-005: a Notiz at set 2 in its sheet.
  await openSheet(bench, 1);
  await tid(page, 'set-sheet-note').fill('Schulter zwickt');
  await tid(page, 'set-sheet-save').click();
  await expect(tid(page, 'set-sheet')).toHaveCount(0);
  await expect(states(bench).nth(1)).toHaveAccessibleName(/Notiz: Schulter zwickt/);

  // AC-017: „Satz löschen“ in the sheet without a dialog, „Rückgängig“ brings it back.
  await openSheet(bench, 2);
  await tid(page, 'set-sheet-delete').click();
  await expect(states(bench)).toHaveCount(2);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(states(bench)).toHaveCount(3);

  // AC-020 (spec 0154, AC-028): „Alle wie geplant“; „nach oben“ is off at the first exercise.
  // Spec 0159, REQ-005: an open set is planned with „Plan ändern“; „+“ there starts with the set
  // before.
  const benchMore = bench.locator('[data-testid^="exercise-more-"]').first();
  const benchMenu = await benchMore.getAttribute('data-testid');
  await benchMore.click();
  await tid(page, `${benchMenu}-editPlan`).click();
  await bench.locator('[data-testid^="set-add-"]').click();
  await expect(tid(page, 'set-sheet-reps')).toHaveValue('5');
  await expect(tid(page, 'set-sheet-weightKg')).toHaveValue('60');
  await tid(page, 'set-sheet-save').click();
  await expect(tid(page, 'set-sheet')).toHaveCount(0);
  await bench.locator('[data-testid^="set-plan-done-"]').click();
  await open(bench, 3);
  await benchMore.click();
  await expect(tid(page, `${benchMenu}-up`)).toHaveAttribute('aria-disabled', 'true');
  await tid(page, `${benchMenu}-allPlanned`).click();
  await done(bench, 3);
  await expect(states(bench).nth(3)).toHaveAccessibleName(/5 × 60 kg/);

  // AC-018: „Übung löschen“ asks first; „Abbrechen“ keeps it, „Löschen“ removes it.
  const pullUps = card(page, 'Klimmzüge');
  await pick(page, pullUps.locator('[data-testid^="exercise-more-"]').first(), 'delete');
  await tid(page, 'exercise-delete-cancel').click();
  await expect(tid(page, 'exercise-delete')).toHaveCount(0);
  await expect(card(page, 'Klimmzüge')).toBeVisible();
  await pick(page, pullUps.locator('[data-testid^="exercise-more-"]').first(), 'delete');
  await tid(page, 'exercise-delete-confirm').click();
  await expect(card(page, 'Klimmzüge')).toHaveCount(0);

  // AC-011: „Dauer –“ → 45 min; 0 is not saved.
  await tid(page, 'workout-page-duration').click();
  await tid(page, 'duration-minutes').fill('0');
  await expect(tid(page, 'duration-save')).toBeDisabled();
  await tid(page, 'duration-minutes').fill('45');
  await tid(page, 'duration-save').click();
  await expect(tid(page, 'workout-page-duration')).toContainText('Dauer 45 min');

  // REQ-008, AC-023: „Im Studio“ dark, without the tab bar; „Schließen“ goes back.
  await tid(page, 'workout-page-studio').click();
  await expect(tid(page, 'studio')).toBeVisible();
  await expect(tid(page, 'tab-starten')).toHaveCount(0);
  await expect(card(page, 'Bankdrücken')).toBeVisible();
  await shot(page, 'phone-studio');
  await tid(page, 'studio-close').click();
  await expect(tid(page, 'workout-page')).toBeVisible();

  // AC-009: the former address of the Trainingsmodus leads here.
  await page.goto(`${SPORT}/sport/training?id=${id}`);
  await expect(page).toHaveURL(new RegExp(`/sport/trainings/${id}$`));
  await expect(tid(page, 'workout-page')).toBeVisible({ timeout: 60_000 });
  // Back into the app's own history: from the list, as one opens a training.
  await page.goto(`${SPORT}/sport/trainings`);
  await tid(page, 'sport-trainings')
    .locator('[data-testid^="workout-"]')
    .filter({ hasText: `${PREFIX} Push` })
    .first()
    .click();
  await expect(tid(page, 'workout-page')).toBeVisible();

  // AC-010: „Training löschen“ asks; „Löschen“ deletes and offers „Rückgängig“.
  await tid(page, 'workout-page-more').click();
  await tid(page, 'workout-page-more-delete').click();
  await tid(page, 'workout-delete-cancel').click();
  await expect(tid(page, 'workout-delete')).toHaveCount(0);
  await expect(tid(page, 'workout-page')).toBeVisible();
  await deleteTraining(page);
  await expect(page.getByRole('button', { name: 'Rückgängig' })).toBeVisible();
});

test('AC-022: a run shows Dauer, Strecke and Notiz, no table', async ({ page }) => {
  await signIn(page);
  await start(page, 'running', `${PREFIX} Lauf`);
  // Spec 0161, REQ-005: the Zeit is a cell of the Strecke, no Dauer chip.
  await expect(tid(page, 'workout-page-duration')).toHaveCount(0);
  await expect(tid(page, 'track-time')).toBeVisible();
  await expect(tid(page, 'workout-page-add-note')).toBeVisible();
  await expect(page.getByText('Strecke', { exact: true }).first()).toBeVisible();
  await expect(tid(page, 'training-add-exercise')).toHaveCount(0);
  await deleteTraining(page);
});
