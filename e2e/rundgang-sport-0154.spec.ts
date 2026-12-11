import type { Locator, Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import { expect, fulfilFunction, isPhone, test, tid } from './helpers';

// Spec 0154 on the Sport build: the review fixes of the training page and the Mitschrift. The
// Mitschrift is one composer like the agent's, an exercise comes with last time's sets, a Zeitsatz
// keeps its ▶, the toast leads to the yellow value, the AI's failure names the line. Trainings are
// named „Sport0154 …“ and deleted at the end, so it runs on a shared local database too.

const SPORT = process.env.E2E_SPORT_URL ?? `http://127.0.0.1:${E2E_SPORT_PORT}`;
const PREFIX = 'Sport0154';
const SHOTS = process.env.E2E_SHOTS;

async function signIn(page: Page): Promise<void> {
  await page.goto(`${SPORT}/`);
  await tid(page, 'login-dev-enrico').click();
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
}

async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false });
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
}

async function start(page: Page, name: string): Promise<string> {
  await page.goto(`${SPORT}/sport/trainings`);
  await expect(tid(page, 'sport-trainings')).toBeVisible({ timeout: 60_000 });
  if (isPhone(page)) await tid(page, 'tab-starten').click();
  else await page.getByRole('button', { name: 'Training starten' }).first().click();
  await expect(tid(page, 'training-start-sheet')).toBeVisible();
  await tid(page, 'training-start-sport-strength').click();
  if (await tid(page, 'training-start-empty').isVisible())
    await tid(page, 'training-start-empty').click();
  await tid(page, 'training-start-name').fill(name);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'workout-page')).toBeVisible();
  return new URL(page.url()).pathname.split('/').pop() ?? '';
}

async function pick(page: Page, query: string, name: string): Promise<void> {
  await tid(page, 'exercise-picker-search-input').fill(query);
  await tid(page, 'exercise-picker').getByText(name, { exact: true }).first().click();
}

function card(page: Page, name: string): Locator {
  return page
    .locator('[data-testid^="exercise-"]:visible')
    .filter({ has: page.locator('[data-testid^="sets-"]') })
    .filter({ hasText: name })
    .first();
}

const reps = (exercise: Locator) => exercise.locator('[data-testid^="set-"][data-testid$="-reps"]');
const times = (exercise: Locator) =>
  exercise.locator('[data-testid^="set-"][data-testid$="-durationS"]');
// REQ-017 (R-42): no ✓; a set's number tells „gemacht“ or „offen“.
const states = (exercise: Locator) => exercise.locator('[data-testid^="set-state-"]');

test('REQ-003, REQ-005, REQ-007, REQ-013 to REQ-016: training page and Mitschrift', async ({
  page,
  allowConsoleError,
}) => {
  allowConsoleError(/status of 500/);
  await signIn(page);
  await removeLeftovers(page);
  await start(page, `${PREFIX} Erstes`);

  // AC-018: one composer: ＋, the text and the round „Eintragen“ inside, no button beside it.
  const capture = tid(page, 'workout-page-capture');
  const enter = tid(page, 'workout-page-capture-enter');
  await expect(enter).toHaveAccessibleName('Eintragen');
  await expect(tid(page, 'workout-page-capture-attach')).toHaveAccessibleName('Bild anhängen');
  await expect(capture).toHaveAttribute('placeholder', 'z. B. Bankdrücken 8x60');
  const pill = await capture.locator('xpath=ancestor::*[@data-testid][1]').boundingBox();
  const button = await enter.boundingBox();
  expect(pill && button && button.x + button.width <= pill.x + pill.width + 1).toBe(true);
  await expect(page.getByRole('button', { name: 'Eintragen', exact: true })).toHaveCount(1);
  // AC-007: no tab bar on the phone.
  if (isPhone(page)) await expect(tid(page, 'tab-starten')).toHaveCount(0);
  await shot(page, 'mitschrift-leer');

  // AC-021: „Dips 10, 10, 8“ is three sets, read by the app itself.
  await capture.fill('Dips 10, 10, 8');
  await enter.click();
  await expect(tid(page, 'toast-message')).toHaveText('3 Sätze eingetragen');
  await expect(reps(card(page, 'Dips'))).toHaveCount(3);
  // AC-015: the screen reader hears the exercise with the set.
  await expect(reps(card(page, 'Dips')).first()).toHaveAccessibleName(
    'Dips Satz 1, Wiederholungen',
  );

  // AC-019: an unsure value: „1 Wert prüfen“ in the toast puts the cursor into it.
  await capture.fill('Bankdrücken 8x25g');
  await enter.click();
  await expect(tid(page, 'toast-message')).toHaveText('1 Satz eingetragen');
  await tid(page, 'toast-secondary').click();
  const weight = card(page, 'Bankdrücken').locator('[data-testid$="-weightKg"]').first();
  await expect(weight).toBeFocused();
  await expect(weight).toBeInViewport();
  await weight.blur();

  // AC-023: the AI fails: the line it should read stands above the field, the text stays.
  await page.route('**/functions/v1/ai-workout-capture', (route) =>
    fulfilFunction(route, 500, { error: 'internal' }),
  );
  await capture.fill('Dips zehn mal');
  await enter.click();
  await expect(tid(page, 'workout-page-capture-problem')).toHaveText(
    '„Dips zehn mal“ nicht verstanden – schreib z. B. Bankdrücken 8x60',
  );
  await expect(capture).toHaveValue('Dips zehn mal');
  await shot(page, 'mitschrift-nicht-verstanden');
  await capture.fill('');
  await expect(tid(page, 'workout-page-capture-problem')).toHaveCount(0);

  // AC-005: a Zeitsatz typed in stays open and keeps its ▶.
  await tid(page, 'training-add-exercise').click();
  await pick(page, 'plank', 'Plank');
  await tid(page, 'exercise-picker-add').click();
  const plank = card(page, 'Plank');
  await plank.locator('[data-testid^="set-add-"]').click();
  await times(plank).last().fill('1:00');
  await times(plank).last().blur();
  await expect(states(plank).last()).toHaveAccessibleName(/, offen$/);
  await expect(plank.locator('[data-testid^="set-play-"]').last()).toBeVisible();

  // A second training: Dips come with last time's sets (AC-003); the picker marks what is taken.
  await start(page, `${PREFIX} Zweites`);
  await tid(page, 'training-add-exercise').click();
  await pick(page, 'dips', 'Dips');
  // AC-017: searching on, the chosen Dips stay at the top under „Ausgewählt“.
  await tid(page, 'exercise-picker-search-input').fill('klimm');
  await expect(tid(page, 'exercise-picker-chosen')).toContainText('Dips');
  await tid(page, 'exercise-picker-add').click();
  const dips = card(page, 'Dips');
  await expect(reps(dips)).toHaveCount(3);
  // AC-024: open sets of today: empty fields, the plan as the placeholder, the column „Plan“.
  await expect(reps(dips).nth(2)).toHaveValue('');
  await expect(reps(dips).nth(2)).toHaveAttribute('placeholder', '8');
  await expect(states(dips).first()).toHaveAccessibleName(/, offen$/);
  await expect(dips.locator('[data-testid$="-reference"]')).toHaveText('Plan');
  // AC-026: a tap on the plan takes it over as done.
  await dips.locator('[data-testid^="set-take-"]').first().click();
  await expect(states(dips).first()).toHaveAccessibleName(/, gemacht$/);
  await expect(reps(dips).first()).toHaveValue('10');
  // AC-010: the line below names only the day.
  await expect(dips.locator('[data-testid^="exercise-last-"]')).toHaveText(/^Zuletzt am /);
  // AC-016: „im Training“ in the picker.
  await tid(page, 'training-add-exercise').click();
  await tid(page, 'exercise-picker-search-input').fill('dips');
  await expect(tid(page, 'exercise-picker')).toContainText('im Training');
  await page.keyboard.press('Escape');
  await expect(tid(page, 'exercise-picker')).toHaveCount(0);

  // AC-009: the name leads to the exercise's page.
  await dips.locator('[data-testid^="exercise-name-"]').click();
  await expect(page).toHaveURL(/\/sport\/uebungen\//);

  await removeLeftovers(page);
});

test('REQ-002, REQ-011: Notiz after Dauer, deleting from /sport/training?id=', async ({ page }) => {
  await signIn(page);
  await removeLeftovers(page);
  const id = await start(page, `${PREFIX} Notiz`);

  // AC-002: after „Dauer“ the Notiz saves and its sheet closes.
  await tid(page, 'workout-page-duration').click();
  await tid(page, 'duration-minutes').fill('45');
  await tid(page, 'duration-save').click();
  await expect(tid(page, 'duration-sheet')).toHaveCount(0);
  await tid(page, 'workout-page-add-note').click();
  await page.locator('[data-testid$="-text"]:visible').last().fill('Sport0154 Notiz');
  await page.locator('[data-testid$="-save"]:visible').last().click();
  await expect(tid(page, 'workout-page-note')).toContainText('Sport0154 Notiz');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // AC-014: opened through the old address, deleting leaves the toast with „Rückgängig“.
  await page.goto(`${SPORT}/sport/training?id=${id}`);
  await expect(tid(page, 'workout-page')).toBeVisible({ timeout: 60_000 });
  await tid(page, 'workout-page-more').click();
  await tid(page, 'workout-page-more-delete').click();
  await tid(page, 'workout-delete-confirm').click();
  await expect(tid(page, 'toast-action')).toHaveText('Rückgängig');
  await expect(tid(page, 'sport-trainings')).toBeVisible();
  await expect(
    tid(page, 'sport-trainings').locator('[data-testid^="workout-"]').filter({ hasText: PREFIX }),
  ).toHaveCount(0);
});

test('REQ-009, REQ-010: centred on the desktop, „Im Studio“ without the sidebar', async ({
  page,
}) => {
  test.skip(isPhone(page), 'desktop criteria');
  await signIn(page);
  await removeLeftovers(page);
  await start(page, `${PREFIX} Desktop`);

  // AC-012: the column (from the name chip to „⋯“) has the same room left and right of it in the
  // page beside the sidebar, which the bar of the Mitschrift spans.
  const area = await tid(page, 'workout-page-composer').boundingBox();
  const first = await tid(page, 'workout-page-name').boundingBox();
  const end = await tid(page, 'workout-page-more').boundingBox();
  if (!area || !first || !end) throw new Error('page not measured');
  const left = first.x - area.x;
  const right = area.x + area.width - (end.x + end.width);
  expect(Math.abs(left - right)).toBeLessThan(24);

  // AC-013: „Im Studio“ has no sidebar; „Schließen“ brings it back.
  await tid(page, 'workout-page-studio').click();
  await expect(tid(page, 'studio')).toBeVisible();
  await expect(page.locator('[data-testid^="nav-"]:visible')).toHaveCount(0);
  await shot(page, 'studio-desktop');
  await tid(page, 'studio-close').click();
  await expect(page.locator('[data-testid^="nav-"]:visible').first()).toBeVisible();

  await removeLeftovers(page);
});
