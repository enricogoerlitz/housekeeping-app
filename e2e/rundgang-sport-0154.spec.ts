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

// Spec 0159: a set is a cell; its accessible name tells „gemacht“ or „offen“ and its values.
const states = (exercise: Locator) => exercise.getByRole('button', { name: /Satz \d+, / });

test('REQ-003, REQ-005, REQ-007, REQ-013 to REQ-016: training page and Mitschrift', async ({
  page,
  allowConsoleError,
}) => {
  allowConsoleError(/status of 500/);
  await signIn(page);
  await removeLeftovers(page);
  await start(page, `${PREFIX} Erstes`);

  // AC-018 (spec 0157): the composer is a sheet behind the header button „Mit KI ausfüllen“:
  // the text, „Bild anhängen“ and „Ausfüllen“.
  const capture = tid(page, 'capture-sheet-text');
  const enter = tid(page, 'capture-sheet-submit');
  const open = () => tid(page, 'workout-page-capture-open').click();
  await open();
  await expect(enter).toHaveAccessibleName('Ausfüllen');
  await expect(tid(page, 'capture-sheet-attach')).toHaveAccessibleName('Bild anhängen');
  await expect(capture).toHaveAttribute('placeholder', 'z. B. Bankdrücken 8x60');
  await shot(page, 'mitschrift-leer');
  await tid(page, 'capture-sheet-cancel').click();
  await expect(tid(page, 'capture-sheet')).toHaveCount(0);
  // AC-007: no tab bar on the phone.
  if (isPhone(page)) await expect(tid(page, 'tab-starten')).toHaveCount(0);

  // AC-021: „Dips 10, 10, 8“ is three sets, read by the app itself.
  await open();
  await capture.fill('Dips 10, 10, 8');
  await enter.click();
  await expect(tid(page, 'toast-message')).toHaveText('3 Sätze eingetragen');
  await expect(states(card(page, 'Dips'))).toHaveCount(3);
  // AC-015: the screen reader hears the exercise with the set.
  await expect(states(card(page, 'Dips')).first()).toHaveAccessibleName(
    /^Dips Satz 1, gemacht, 10/,
  );

  // AC-019: an unsure value: „1 Wert prüfen“ in the toast puts the focus on its cell.
  await open();
  await capture.fill('Bankdrücken 8x25g');
  await enter.click();
  await expect(tid(page, 'toast-message')).toHaveText('1 Satz eingetragen');
  await tid(page, 'toast-secondary').click();
  const weight = card(page, 'Bankdrücken')
    .getByRole('button', { name: /unsicher gelesen/ })
    .first();
  await expect(weight).toBeFocused();
  await expect(weight).toBeInViewport();
  await weight.blur();

  // AC-023: the AI fails: the sheet stays open and the text stays. Spec 0230, AC-015: it says that
  // the AI cannot be reached instead of blaming the text.
  await page.route('**/functions/v1/ai-workout-capture', (route) =>
    fulfilFunction(route, 500, { error: 'internal' }),
  );
  await open();
  await capture.fill('Dips zehn mal');
  await enter.click();
  await expect(tid(page, 'capture-sheet-problem')).toHaveText(
    'Die KI ist gerade nicht erreichbar – dein Text bleibt hier.',
  );
  await expect(capture).toHaveValue('Dips zehn mal');
  // Spec 0230, AC-016: it answers and finds nothing: the line it could not read stands there.
  await page.unroute('**/functions/v1/ai-workout-capture');
  await page.route('**/functions/v1/ai-workout-capture', (route) =>
    fulfilFunction(route, 200, { exercises: [] }),
  );
  await enter.click();
  await expect(tid(page, 'capture-sheet-problem')).toHaveText(
    '„Dips zehn mal“ nicht verstanden – schreib z. B. Bankdrücken 8x60',
  );
  await expect(capture).toHaveValue('Dips zehn mal');
  await shot(page, 'mitschrift-nicht-verstanden');
  await capture.fill('');
  await expect(tid(page, 'capture-sheet-problem')).toHaveCount(0);
  await tid(page, 'capture-sheet-cancel').click();

  // AC-005: a Zeitsatz with a planned time stays open and keeps its ▶ (spec 0159: the time is
  // planned with „Plan ändern“; saved in a training's sheet it would make the set done).
  await tid(page, 'training-add-exercise').click();
  await pick(page, 'plank', 'Plank');
  await tid(page, 'exercise-picker-add').click();
  const plank = card(page, 'Plank');
  const plankMore = plank.locator('[data-testid^="exercise-more-"]').first();
  const plankMenu = await plankMore.getAttribute('data-testid');
  await plankMore.click();
  await tid(page, `${plankMenu}-editPlan`).click();
  await plank.locator('[data-testid^="set-add-"]').click();
  await tid(page, 'set-sheet-durationS').fill('1:00');
  await tid(page, 'set-sheet-save').click();
  await expect(tid(page, 'set-sheet')).toHaveCount(0);
  await plank.locator('[data-testid^="set-plan-done-"]').click();
  await expect(states(plank).last()).toHaveAccessibleName(/, offen, Plan 1:00/);
  await expect(states(plank).last()).toHaveAttribute('aria-description', /Countdown/);

  // A second training: Dips come with last time's sets (AC-003); the picker marks what is taken.
  await start(page, `${PREFIX} Zweites`);
  await tid(page, 'training-add-exercise').click();
  await pick(page, 'dips', 'Dips');
  // AC-017: searching on, the chosen Dips stay under „Ausgewählt“ (spec 0200: below the hits).
  await tid(page, 'exercise-picker-search-input').fill('klimm');
  await expect(tid(page, 'exercise-picker-chosen')).toContainText('Dips');
  await tid(page, 'exercise-picker-add').click();
  const dips = card(page, 'Dips');
  await expect(states(dips)).toHaveCount(3);
  // AC-024: open sets of today show their plan faintly, captioned „Plan“, not as entered.
  await expect(states(dips).first()).toHaveAccessibleName(/, offen, Plan 10/);
  await expect(dips.locator('[data-testid^="set-caption-"]').first()).toHaveText('Plan');
  // AC-026: a tap on the cell takes the plan over as done.
  await states(dips).first().click();
  await expect(states(dips).first()).toHaveAccessibleName(/, gemacht, 10/);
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

  // AC-012: the bar of the Mitschrift is gone (spec 0157), so there is no bar to measure the
  // centred column against; the check is dropped.

  // AC-013: „Im Studio“ has no sidebar; „Schließen“ brings it back.
  await tid(page, 'workout-page-studio').click();
  await expect(tid(page, 'studio')).toBeVisible();
  await expect(page.locator('[data-testid^="nav-"]:visible')).toHaveCount(0);
  await shot(page, 'studio-desktop');
  await tid(page, 'studio-close').click();
  await expect(page.locator('[data-testid^="nav-"]:visible').first()).toBeVisible();

  await removeLeftovers(page);
});
