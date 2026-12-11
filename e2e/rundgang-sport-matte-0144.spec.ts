import type { Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import { expect, isPhone, test, tid } from './helpers';

// Spec 0144, REQ-010 and REQ-011 on the Sport build: Matte without
// a weight field, and the Satz-Countdown of a set „Zeit“. Trainings are named „Sport0144 …“ and
// deleted at the end, so it runs on the shared local database without a reset.

const SPORT = process.env.E2E_SPORT_URL ?? `http://127.0.0.1:${E2E_SPORT_PORT}`;
const PREFIX = 'Sport0144';

async function signIn(page: Page): Promise<void> {
  await page.goto(`${SPORT}/`);
  await tid(page, 'login-dev-nadja').click();
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
}

async function removeLeftovers(page: Page): Promise<void> {
  await page.goto(`${SPORT}/sport/trainings`);
  await expect(tid(page, 'sport-trainings')).toBeVisible({ timeout: 60_000 });
  const leftovers = tid(page, 'sport-trainings')
    .locator('[data-testid^="workout-"]')
    .filter({ hasText: `${PREFIX} Matte` });
  for (let round = 0; round < 20 && (await leftovers.count()) > 0; round += 1) {
    await leftovers.first().click();
    await tid(page, 'workout-page-delete').click();
    await expect(tid(page, 'sport-trainings')).toBeVisible();
  }
  await page.goto(`${SPORT}/sport`);
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
  await expect(tid(page, 'sport-training-bar')).toHaveCount(0, { timeout: 30_000 });
}

async function start(page: Page, name: string): Promise<void> {
  await tid(page, isPhone(page) ? 'tab-starten' : 'sport-add').click();
  await expect(tid(page, 'training-start-sheet')).toBeVisible();
  await tid(page, 'training-start-sport-mat').click();
  await tid(page, 'training-start-name').fill(name);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'training')).toBeVisible();
}

async function addFromCatalog(page: Page, name: string): Promise<void> {
  await tid(page, 'training-add-exercise').click();
  await tid(page, 'exercise-picker-search-input').fill(name);
  await tid(page, 'exercise-picker').getByText(name, { exact: true }).first().click();
  await expect(tid(page, 'exercise-picker')).toHaveCount(0);
}

const card = (page: Page, name: string) =>
  page.locator('[data-testid^="exercise-"]:visible').filter({ hasText: name }).first();
const tiles = (page: Page, name: string) =>
  card(page, name).locator('[data-testid^="set-"]:not([data-testid^="set-add"])');

test.afterEach(async ({ page }) => {
  await removeLeftovers(page);
});

test('AC-030, AC-031, AC-033: Matte without weight, Plank with its countdown', async ({ page }) => {
  await signIn(page);
  await removeLeftovers(page);
  await start(page, `${PREFIX} Matte`);

  // AC-030: „Wiederholungen“ shows only „Wdh.“ and „Zusatzgewicht“.
  await addFromCatalog(page, 'Sit-ups');
  await card(page, 'Sit-ups').locator('[data-testid^="set-add-"]').click();
  await expect(tid(page, 'set-editor')).toBeVisible();
  await expect(tid(page, 'set-field-reps')).toBeVisible();
  await expect(tid(page, 'set-field-weightKg')).toHaveCount(0);
  await expect(tid(page, 'set-extra-weight')).toBeVisible();
  await tid(page, 'set-extra-weight').click();
  await expect(tid(page, 'set-field-weightKg')).toBeVisible();
  await expect(tid(page, 'set-extra-weight')).toHaveCount(0);
  await tid(page, 'set-field-reps').fill('20');
  await tid(page, 'set-save').click();
  await expect(tiles(page, 'Sit-ups').first()).toContainText('20');

  // AC-031: „Zeit“ shows only „Zeit“; „5“ is 0:05 (short, so the countdown below is quick).
  await addFromCatalog(page, 'Plank');
  await card(page, 'Plank').locator('[data-testid^="set-add-"]').click();
  await expect(tid(page, 'set-field-durationS')).toBeVisible();
  await expect(tid(page, 'set-field-weightKg')).toHaveCount(0);
  await expect(tid(page, 'set-extra-weight')).toHaveCount(0);
  await tid(page, 'set-field-durationS').fill('5');
  await tid(page, 'set-save').click();
  const plank = tiles(page, 'Plank').first();
  await expect(plank).toContainText('0:05');
  await expect(plank).toHaveAttribute('aria-checked', 'false');

  // AC-033: a tap starts „Gleich: Plank“, then „Plank“; it runs out, ticks and the rest starts.
  await plank.click();
  await expect(tid(page, 'training-rest')).toContainText('Gleich: Plank');
  await expect(plank).toContainText('gleich');
  await expect(tid(page, 'training-rest')).toContainText(/^Plank 0:0\d$/, { timeout: 10_000 });
  await expect(plank).toContainText('läuft');
  await expect(plank).toHaveAttribute('aria-checked', 'true', { timeout: 15_000 });
  await expect(plank).toContainText('0:05');
  await expect(tid(page, 'training-rest')).toContainText('Pause');
});
