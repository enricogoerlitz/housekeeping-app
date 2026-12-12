import type { Locator, Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import { expect, isPhone, test, tid } from './helpers';

// Spec 0149 on the Sport build: the Mitschrift pinned at the bottom of a training's page writes
// straight into the table — no sheet, the text leaves the field, „Rückgängig“ brings back sets and
// text, an unsure value stands yellow until a tap confirms it. Trainings are named „Sport0149 …“
// and deleted at the end, so the walk-through runs on a shared local database too.

const SPORT = process.env.E2E_SPORT_URL ?? `http://127.0.0.1:${E2E_SPORT_PORT}`;
const PREFIX = 'Sport0149';
const SHOTS = process.env.E2E_SHOTS;
const ENRICOS_TEXT =
  'Bankdrücken: 10x20, 8x50, 8x80, 8x85, 8x90, 6x90 / Klimmzüge: 8x5kg, 8x 15kg, 7x15kg, 8x25g';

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

async function start(page: Page, sport: string, name: string): Promise<void> {
  await page.goto(`${SPORT}/sport/trainings`);
  await expect(tid(page, 'sport-trainings')).toBeVisible({ timeout: 60_000 });
  if (isPhone(page)) await tid(page, 'tab-starten').click();
  else await page.getByRole('button', { name: 'Training starten' }).first().click();
  await expect(tid(page, 'training-start-sheet')).toBeVisible();
  // Spec 0150: on the phone 6 Sportarten show, „Mehr …“ the rest; „Leer“ when there is a choice.
  const chip = tid(page, `training-start-sport-${sport}`);
  if (!(await chip.isVisible())) await tid(page, 'training-start-sport-more').click();
  await chip.click();
  if (await tid(page, 'training-start-empty').isVisible())
    await tid(page, 'training-start-empty').click();
  await tid(page, 'training-start-name').fill(name);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'workout-page')).toBeVisible();
}

function card(page: Page, name: string): Locator {
  return page
    .locator('[data-testid^="exercise-"]:visible')
    .filter({ has: page.locator('[data-testid^="sets-"]') })
    .filter({ hasText: name })
    .first();
}

const weights = (exercise: Locator) =>
  exercise.locator('[data-testid^="set-"][data-testid$="-weightKg"]');
// Spec 0154, REQ-017 (R-42): no ✓; a set's number tells „gemacht“ or „offen“.
const states = (exercise: Locator) => exercise.locator('[data-testid^="set-state-"]');

// Spec 0157: the Mitschrift is a sheet behind a header button; opens it and fills in the text.
async function fillWithAi(page: Page, text: string) {
  await tid(page, 'workout-page-capture-open').click();
  await tid(page, 'capture-sheet-text').fill(text);
  await tid(page, 'capture-sheet-submit').click();
}

test('REQ-001 to REQ-005, REQ-007: the Mitschrift sheet writes straight into the table', async ({
  page,
}) => {
  await signIn(page);
  await removeLeftovers(page);
  await start(page, 'strength', `${PREFIX} Kraft`);

  // AC-001 (spec 0157): a header button opens the sheet with a placeholder of the sport and the
  // button „Ausfüllen“; no bar at the bottom any more.
  const capture = tid(page, 'capture-sheet-text');
  await expect(tid(page, 'capture-sheet')).toHaveCount(0);
  await tid(page, 'workout-page-capture-open').click();
  await expect(capture).toHaveAttribute('placeholder', 'z. B. Bankdrücken 8x60');
  await expect(tid(page, 'capture-sheet-submit')).toHaveAccessibleName('Ausfüllen');

  // AC-003, AC-010: Enrico's text: ten ticked sets, 25 kg yellow, the sheet closed, a toast.
  await capture.fill(ENRICOS_TEXT);
  await shot(page, 'mitschrift-getippt');
  await tid(page, 'capture-sheet-submit').click();
  // Spec 0154, AC-019: „1 Wert prüfen“ is a button of the toast.
  await expect(tid(page, 'toast-message')).toHaveText('10 Sätze eingetragen');
  await expect(tid(page, 'toast-secondary')).toHaveText('1 Wert prüfen');
  await expect(tid(page, 'capture-sheet')).toHaveCount(0);
  const bench = card(page, 'Bankdrücken');
  const pullups = card(page, 'Klimmzüge');
  await expect(weights(bench)).toHaveCount(6);
  await expect(weights(pullups)).toHaveCount(4);
  await expect(weights(pullups).nth(3)).toHaveValue('25');
  await expect(weights(pullups).nth(3)).toHaveAttribute('aria-label', /unsicher/);
  await expect(weights(pullups).nth(2)).not.toHaveAttribute('aria-label', /unsicher/);
  await expect(states(bench).nth(5)).toHaveAccessibleName(/, gemacht$/);
  await shot(page, 'mitschrift-eingetragen');

  // AC-004: „Rückgängig“ takes the sets away and puts the text back.
  await tid(page, 'toast-action').click();
  await expect(card(page, 'Bankdrücken')).toHaveCount(0);
  await tid(page, 'workout-page-capture-open').click();
  await expect(capture).toHaveValue(ENRICOS_TEXT);

  // AC-013: entered again, a tap into the yellow field and leaving it confirms 25 kg.
  await tid(page, 'capture-sheet-submit').click();
  await expect(weights(pullups)).toHaveCount(4);
  const marked = weights(pullups).nth(3);
  await marked.scrollIntoViewIfNeeded();
  await shot(page, 'mitschrift-unsicher');
  await marked.click();
  await marked.blur();
  await expect(marked).not.toHaveAttribute('aria-label', /unsicher/);
  await expect(marked).toHaveValue('25');

  // AC-007: open sets are filled first: „+ Satz“ makes an open one, the Mitschrift fills it.
  await bench.locator('[data-testid^="set-add-"]').click();
  await expect(weights(bench)).toHaveCount(7);
  await fillWithAi(page, 'Bankdrücken 5x95');
  await expect(tid(page, 'toast-message')).toHaveText('1 Satz eingetragen');
  await expect(weights(bench)).toHaveCount(7);
  await expect(weights(bench).nth(6)).toHaveValue('95');
  await expect(states(bench).nth(6)).toHaveAccessibleName(/, gemacht$/);

  // AC-001 (spec 0157): „Im Studio“ has no Mitschrift; the text goes in on the training page.
  await tid(page, 'workout-page-studio').click();
  await expect(tid(page, 'studio')).toBeVisible();
  await expect(
    tid(page, 'studio').locator('[data-testid="workout-page-capture-open"]'),
  ).toHaveCount(0);
  await tid(page, 'studio-close').click();
  await expect(tid(page, 'workout-page')).toBeVisible();
  await fillWithAi(page, 'Kniebeuge 3x5 100');
  await expect(tid(page, 'toast-message')).toHaveText('3 Sätze eingetragen');
  await expect(weights(card(page, 'Kniebeuge'))).toHaveCount(3);
  await shot(page, 'mitschrift-kniebeuge');

  // AC-002, AC-017: Tennis has its own placeholder; the text is Dauer and Notiz.
  await start(page, 'tennis', `${PREFIX} Tennis`);
  await tid(page, 'workout-page-capture-open').click();
  await expect(capture).toHaveAttribute('placeholder', 'z. B. 90 min, gut gespielt');
  await capture.fill('90 min Doppel, gut gespielt');
  await tid(page, 'capture-sheet-submit').click();
  await expect(tid(page, 'toast-message')).toHaveText('Dauer und Notiz eingetragen');
  await expect(tid(page, 'workout-page-duration')).toContainText('90 min');
  await expect(tid(page, 'workout-page-note')).toContainText('Doppel, gut gespielt');

  await removeLeftovers(page);
});
