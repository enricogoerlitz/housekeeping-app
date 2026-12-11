import type { Locator, Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import { expect, isPhone, test, tid } from './helpers';

// Spec 0144, REQ-010 and REQ-011 on the Sport build, as the set table of spec 0148: Matte without
// a weight column („Zusatzgewicht“ through ⋯), and the Satz-Countdown of a set „Zeit“ (▶, ticked at
// its end, no rest after it). Trainings are named „Sport0144 …“ and deleted at the end, so it runs
// on the shared local database without a reset.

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
    await tid(page, 'workout-page-more').click();
    await tid(page, 'workout-page-more-delete').click();
    await tid(page, 'workout-delete-confirm').click();
    await expect(tid(page, 'sport-trainings')).toBeVisible();
  }
  await page.goto(`${SPORT}/sport`);
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
}

async function start(page: Page, name: string): Promise<void> {
  await tid(page, isPhone(page) ? 'tab-starten' : 'sport-add').click();
  await expect(tid(page, 'training-start-sheet')).toBeVisible();
  await tid(page, 'training-start-sport-mat').click();
  await tid(page, 'training-start-name').fill(name);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'workout-page')).toBeVisible();
}

async function addFromCatalog(page: Page, name: string): Promise<void> {
  await tid(page, 'training-add-exercise').click();
  await tid(page, 'exercise-picker-search-input').fill(name);
  await tid(page, 'exercise-picker').getByText(name, { exact: true }).first().click();
  await tid(page, 'exercise-picker-add').click();
  await expect(tid(page, 'exercise-picker')).toHaveCount(0);
}

const card = (page: Page, name: string) =>
  page
    .locator('[data-testid^="exercise-"]:visible')
    .filter({ has: page.locator('[data-testid^="sets-"]') })
    .filter({ hasText: name })
    .first();
const field = (exercise: Locator, row: number, key: string) =>
  exercise.locator(`[data-testid^="set-"][data-testid$="-${key}"]`).nth(row);

test.afterEach(async ({ page }) => {
  await removeLeftovers(page);
});

test('AC-030, AC-031, AC-033: Matte without weight, Plank with its countdown', async ({ page }) => {
  await signIn(page);
  await removeLeftovers(page);
  await start(page, `${PREFIX} Matte`);

  // AC-030: „Wiederholungen“ shows only „Wdh.“; „Zusatzgewicht“ through ⋯ adds the column.
  await addFromCatalog(page, 'Sit-ups');
  const situps = card(page, 'Sit-ups');
  await situps.locator('[data-testid^="set-add-"]').click();
  await expect(field(situps, 0, 'reps')).toBeVisible();
  await expect(field(situps, 0, 'weightKg')).toHaveCount(0);
  const menu = situps.locator('[data-testid^="exercise-more-"]').first();
  const menuId = await menu.getAttribute('data-testid');
  await menu.click();
  await tid(page, `${menuId}-addedWeight`).click();
  await expect(field(situps, 0, 'weightKg')).toBeVisible();
  await field(situps, 0, 'reps').fill('20');
  await field(situps, 0, 'reps').blur();
  await expect(field(situps, 0, 'reps')).toHaveValue('20');

  // AC-031: „Zeit“ shows only „Zeit“; „5“ is 0:05 (short, so the countdown below is quick).
  await addFromCatalog(page, 'Plank');
  const plank = card(page, 'Plank');
  await plank.locator('[data-testid^="set-add-"]').click();
  await expect(field(plank, 0, 'durationS')).toBeFocused();
  await expect(field(plank, 0, 'weightKg')).toHaveCount(0);
  await expect(plank.locator('[data-testid^="exercise-more-"]').first()).toBeVisible();
  await field(plank, 0, 'durationS').fill('5');
  await field(plank, 0, 'durationS').blur();
  await expect(field(plank, 0, 'durationS')).toHaveValue('0:05');
  // Typing ticked it; the next set takes 0:05 over and stays open, with ▶.
  await plank.locator('[data-testid^="set-add-"]').click();
  await expect(field(plank, 1, 'durationS')).toHaveValue('0:05');
  const checks = plank.locator('[data-testid^="set-check-"]');
  await expect(checks.nth(0)).toHaveAttribute('aria-checked', 'true');
  await expect(checks.nth(1)).toHaveAttribute('aria-checked', 'false');

  // AC-033: ▶ starts „gleich“, then the countdown; it runs out and ticks, no rest follows.
  await plank.locator('[data-testid^="set-play-"]').click();
  const countdown = plank.locator('[data-testid^="set-countdown-"]');
  await expect(countdown).toContainText('gleich');
  await expect(countdown).toHaveText(/^0:0\d$/, { timeout: 10_000 });
  await expect(checks.nth(1)).toHaveAttribute('aria-checked', 'true', { timeout: 15_000 });
  await expect(field(plank, 1, 'durationS')).toHaveValue('0:05');
  await expect(tid(page, 'sport-timer-bar')).toHaveCount(0);
});
