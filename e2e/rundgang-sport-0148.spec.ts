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

// Spec 0154, REQ-017 (R-42): no ✓; a set's number tells „gemacht“ or „offen“.
const states = (exercise: Locator) => exercise.locator('[data-testid^="set-state-"]');
const done = (exercise: Locator, row: number) =>
  expect(states(exercise).nth(row)).toHaveAccessibleName(/, gemacht$/);
const open = (exercise: Locator, row: number) =>
  expect(states(exercise).nth(row)).toHaveAccessibleName(/, offen$/);
const field = (exercise: Locator, row: number, key: 'reps' | 'weightKg') =>
  exercise.locator(`[data-testid^="set-"][data-testid$="-${key}"]`).nth(row);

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
  // may have some, so the table is emptied first.
  for (let left = await states(bench).count(); left > 0; left -= 1) {
    await pick(page, bench.locator('[data-testid^="set-more-"]').first(), 'delete');
    await expect(states(bench)).toHaveCount(left - 1);
  }

  // AC-012: „+ Satz“ without a set before: a row with the cursor in „Wdh.“.
  await bench.locator('[data-testid^="set-add-"]').click();
  await expect(field(bench, 0, 'reps')).toBeFocused();
  // AC-031: typed values make the set done at once (today's training).
  await field(bench, 0, 'reps').fill('12');
  await field(bench, 0, 'weightKg').fill('22');
  await field(bench, 0, 'weightKg').blur();
  await done(bench, 0);

  // AC-012: the next set is open until a value is typed (spec 0157: no grey placeholder with the
  // plan any more).
  await bench.locator('[data-testid^="set-add-"]').click();
  await expect(field(bench, 1, 'reps')).toHaveValue('');
  await expect(field(bench, 1, 'reps')).not.toHaveAttribute('placeholder', '12');
  await expect(field(bench, 1, 'weightKg')).toHaveValue('');
  await expect(field(bench, 1, 'weightKg')).not.toHaveAttribute('placeholder', '22');
  await open(bench, 1);
  // AC-032: leaving the field without typing keeps it open.
  await field(bench, 1, 'reps').blur();
  await open(bench, 1);
  await field(bench, 1, 'reps').fill('8');
  await field(bench, 1, 'reps').blur();
  await done(bench, 1);
  await field(bench, 1, 'weightKg').fill('50');
  await field(bench, 1, 'weightKg').blur();
  await expect(field(bench, 1, 'weightKg')).toHaveValue('50');
  await shot(page, 'phone-light-table');

  // AC-013: a weight changed by typing; „abc“ is dropped and 55 stays.
  await field(bench, 1, 'weightKg').fill('55');
  await field(bench, 1, 'weightKg').blur();
  await expect(field(bench, 1, 'weightKg')).toHaveValue('55');
  await field(bench, 1, 'weightKg').fill('abc');
  await field(bench, 1, 'weightKg').blur();
  await expect(field(bench, 1, 'weightKg')).toHaveValue('55');

  // AC-014 (spec 0154, REQ-017, AC-030): emptying a done set opens it again, and nothing starts a
  // timer or rest.
  await field(bench, 0, 'reps').fill('');
  await field(bench, 0, 'reps').blur();
  await field(bench, 0, 'weightKg').fill('');
  await field(bench, 0, 'weightKg').blur();
  await open(bench, 0);
  await expect(tid(page, 'sport-timer-bar')).toHaveCount(0);
  await field(bench, 0, 'reps').fill('12');
  await field(bench, 0, 'weightKg').fill('22');
  await field(bench, 0, 'weightKg').blur();
  await done(bench, 0);

  // AC-019 (spec 0157): the „+2,5 kg“ step button is gone; a new set stays empty.
  await bench.locator('[data-testid^="set-add-"]').click();
  await expect(field(bench, 2, 'weightKg')).toHaveValue('');
  await expect(field(bench, 2, 'weightKg')).not.toHaveAttribute('placeholder', '55');
  await expect(bench.locator('[data-testid^="exercise-raise-"]')).toHaveCount(0);
  await expect(field(bench, 1, 'weightKg')).toHaveValue('55');

  // AC-005: a Notiz at set 2 through ⋯.
  await pick(page, bench.locator('[data-testid^="set-more-"]').nth(1), 'note');
  await expect(tid(page, 'note-sheet')).toBeVisible();
  await tid(page, 'note-sheet-text').fill('Schulter zwickt');
  await tid(page, 'note-sheet-save').click();
  await expect(bench.getByText('Schulter zwickt')).toBeVisible();

  // AC-017: ⋯ › „Satz löschen“ without a dialog, „Rückgängig“ brings it back.
  await pick(page, bench.locator('[data-testid^="set-more-"]').nth(2), 'delete');
  await expect(states(bench)).toHaveCount(2);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(states(bench)).toHaveCount(3);

  // AC-020 (spec 0154, AC-028): „Alle wie geplant“; „nach oben“ is off at the first exercise.
  const benchMore = bench.locator('[data-testid^="exercise-more-"]').first();
  const benchMenu = await benchMore.getAttribute('data-testid');
  await benchMore.click();
  await expect(tid(page, `${benchMenu}-up`)).toHaveAttribute('aria-disabled', 'true');
  await tid(page, `${benchMenu}-allPlanned`).click();
  await done(bench, 2);
  // Spec 0157, REQ-001: no „+2,5 kg“ any more, so the new set's plan is set 2's 55.
  await expect(field(bench, 2, 'weightKg')).toHaveValue('55');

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
  await expect(tid(page, 'workout-page-duration')).toBeVisible();
  await expect(tid(page, 'workout-page-add-note')).toBeVisible();
  await expect(page.getByText('Strecke', { exact: true }).first()).toBeVisible();
  await expect(tid(page, 'training-add-exercise')).toHaveCount(0);
  await deleteTraining(page);
});
