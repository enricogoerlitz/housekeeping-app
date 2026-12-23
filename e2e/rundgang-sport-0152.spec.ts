import type { Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import { expect, isPhone, test, tid } from './helpers';

// Spec 0152 on the Sport build: five places on phone and desktop, „Fortschritt“ with the tabs
// „Übungen · Körper · Ziele“, „Übungen“ with „Übungen · Geräte“, an exercise's page with its
// history, the old addresses forwarding, lean settings and „Zu Zuhause“ in the head. The training is
// named „Sport0152 …“ and deleted at the end, so it runs on a shared local database too.

const SPORT = process.env.E2E_SPORT_URL ?? `http://127.0.0.1:${E2E_SPORT_PORT}`;
const PREFIX = 'Sport0152';
const SHOTS = process.env.E2E_SHOTS;

async function signIn(page: Page): Promise<void> {
  await page.goto(`${SPORT}/`);
  await tid(page, 'login-dev-enrico').click();
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
}

async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false });
}

async function deleteTraining(page: Page): Promise<void> {
  await tid(page, 'workout-page-more').click();
  await tid(page, 'workout-page-more-delete').click();
  await tid(page, 'workout-delete-confirm').click();
}

async function removeLeftovers(page: Page): Promise<void> {
  await page.goto(`${SPORT}/sport/trainings`);
  await expect(tid(page, 'sport-trainings')).toBeVisible({ timeout: 60_000 });
  const leftovers = tid(page, 'sport-trainings')
    .locator('[data-testid^="workout-"]')
    .filter({ hasText: PREFIX });
  for (let round = 0; round < 10 && (await leftovers.count()) > 0; round += 1) {
    await leftovers.first().click();
    await deleteTraining(page);
    await expect(tid(page, 'sport-trainings')).toBeVisible();
  }
}

test('REQ-001 to REQ-004, REQ-006, REQ-007: navigation, tabs, old addresses, settings', async ({
  page,
}) => {
  await signIn(page);
  const phone = isPhone(page);

  if (phone) {
    // AC-002: Heute · Trainings · ⊕ · Kalender · Fortschritt.
    await expect(tid(page, 'tab-kalender')).toHaveAccessibleName('Kalender');
    await expect(tid(page, 'tab-kalender')).toBeVisible();
    const kalender = await tid(page, 'tab-kalender').boundingBox();
    const fortschritt = await tid(page, 'tab-fortschritt').boundingBox();
    expect(kalender && fortschritt && kalender.x < fortschritt.x).toBe(true);
    // AC-020 (spec 0157): no „Zu Zuhause“ in the head any more, only in the settings.
    await expect(tid(page, 'experience-switch')).toHaveCount(0);
  } else {
    // AC-001: five entries, no „Auswertung“.
    for (const key of ['index', 'trainings', 'kalender', 'fortschritt', 'uebungen']) {
      await expect(tid(page, `nav-${key}`)).toBeVisible();
    }
    await expect(page.getByText('Auswertung', { exact: true })).toHaveCount(0);
    // Spec 0157: no switch beside the name in the sidebar.
    await expect(tid(page, 'experience-switch')).toHaveCount(0);
    // AC-004: „Übungen“ marked while it is open.
    await tid(page, 'nav-uebungen').click();
    await expect(tid(page, 'sport-exercises')).toBeVisible();
    await expect(tid(page, 'nav-uebungen')).toHaveAttribute('aria-current', 'page');
  }

  // AC-005: from „Fortschritt“ two taps to „Gewicht eintragen“.
  await page.goto(`${SPORT}/sport/fortschritt`);
  await expect(tid(page, 'sport-progress')).toBeVisible({ timeout: 60_000 });
  await tid(page, 'sport-progress-tab-koerper').click();
  await tid(page, 'body-add-weight').click();
  await expect(tid(page, 'weight-sheet')).toBeVisible();
  await shot(page, `${phone ? 'phone' : 'desk'}-weight-sheet`);
  await page.keyboard.press('Escape');
  await expect(tid(page, 'weight-sheet')).toHaveCount(0);
  await expect(page).toHaveURL(/reiter=koerper/);
  // AC-006: one „Gewicht eintragen“, in the head.
  await expect(tid(page, 'body-add-weight')).toHaveCount(1);
  await expect(tid(page, 'body-add-weight-inline')).toHaveCount(0);
  await shot(page, `${phone ? 'phone' : 'desk'}-koerper`);

  await tid(page, 'sport-progress-tab-ziele').click();
  await expect(tid(page, 'sport-goals')).toBeVisible();
  await expect(tid(page, 'goals-add')).toHaveCount(1);
  await expect(tid(page, 'goals-empty-add')).toHaveCount(0);
  await shot(page, `${phone ? 'phone' : 'desk'}-ziele`);

  // AC-007: an unknown tab shows „Übungen“ and leaves the address.
  await page.goto(`${SPORT}/sport/fortschritt?reiter=quatsch`);
  await expect(tid(page, 'sport-progress')).toBeVisible({ timeout: 60_000 });
  await expect(page).not.toHaveURL(/reiter=/);

  // AC-011: the old addresses forward.
  await page.goto(`${SPORT}/sport/koerper`);
  await expect(page).toHaveURL(/\/sport\/fortschritt\?reiter=koerper$/, { timeout: 60_000 });
  await expect(tid(page, 'sport-body')).toBeVisible();
  await page.goto(`${SPORT}/sport/ziele`);
  await expect(page).toHaveURL(/\/sport\/fortschritt\?reiter=ziele$/, { timeout: 60_000 });
  await page.goto(`${SPORT}/sport/geraete`);
  await expect(page).toHaveURL(/\/sport\/uebungen\?reiter=geraete$/, { timeout: 60_000 });
  // AC-010, AC-023: „Geräte“ with only „Gerät anlegen“ (spec 0156) in the head; the photo way is in
  // the sheet.
  await expect(tid(page, 'sport-equipment')).toBeVisible();
  await expect(tid(page, 'sport-equipment-new')).toBeVisible();
  await expect(tid(page, 'sport-equipment-photo')).toHaveCount(0);
  await tid(page, 'sport-equipment-new').click();
  await expect(tid(page, 'equipment-photo')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(tid(page, 'equipment-photo')).toHaveCount(0);
  await shot(page, `${phone ? 'phone' : 'desk'}-geraete`);

  // AC-003, AC-017, AC-018, AC-019: the settings mark nothing and hold only what is personal.
  await page.goto(`${SPORT}/sport/einstellungen`);
  await expect(tid(page, 'settings')).toBeVisible({ timeout: 60_000 });
  if (phone) {
    await expect(page.locator('[data-testid^="tab-"][aria-current="page"]')).toHaveCount(0);
    await expect(tid(page, 'settings-sport-manage')).toHaveCount(0);
    await expect(tid(page, 'settings-ai')).toHaveCount(0);
    await expect(tid(page, 'settings-sport-reminder')).toBeVisible();
  } else {
    await expect(tid(page, 'nav-index')).not.toHaveAttribute('aria-current', 'page');
    await expect(tid(page, 'settings-nav-ai')).toHaveCount(0);
    await expect(tid(page, 'settings-nav-reminder')).toBeVisible();
  }
  await expect(tid(page, 'profile-current')).not.toContainText('Ernährung');
  if (!phone) await tid(page, 'settings-nav-appearance').click();
  await expect(tid(page, 'sport-color-standard')).toHaveCount(0);
  await expect(page.locator('[data-testid^="sport-color-"][aria-pressed="true"]')).toHaveCount(1);
  await shot(page, `${phone ? 'phone' : 'desk'}-einstellungen`);
});

test("REQ-005, REQ-003, REQ-012: an exercise's page with its history", async ({ page }) => {
  await signIn(page);
  await removeLeftovers(page);
  const phone = isPhone(page);

  // A training with Bankdrücken 8 × 80 (typed = done).
  await page.goto(`${SPORT}/sport`);
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
  await tid(page, phone ? 'tab-starten' : 'sport-add').click();
  await tid(page, 'training-start-sport-strength').click();
  // A plan of today (another walk-through's on a shared database) is preselected and hides the name.
  if (await tid(page, 'training-start-empty').isVisible())
    await tid(page, 'training-start-empty').click();
  await tid(page, 'training-start-name').fill(`${PREFIX} Push`);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'workout-page')).toBeVisible();
  await tid(page, 'training-add-exercise').click();
  // AC-009 is checked below; first add the exercise.
  await tid(page, 'exercise-picker-search-input').fill('Bankdrücken');
  await tid(page, 'exercise-picker').getByText('Bankdrücken', { exact: true }).first().click();
  await tid(page, 'exercise-picker-add').click();
  const bench = page
    .locator('[data-testid^="exercise-"]:visible')
    .filter({ has: page.locator('[data-testid^="sets-"]') })
    .filter({ hasText: 'Bankdrücken' })
    .first();
  // Spec 0154, REQ-003: a new exercise comes with one empty open set.
  // Spec 0159: „+“ opens the sheet; saved, the set is done.
  await bench.locator('[data-testid^="set-add-"]').click();
  await tid(page, 'set-sheet-reps').fill('8');
  await tid(page, 'set-sheet-weightKg').fill('80');
  await tid(page, 'set-sheet-save').click();
  await expect(tid(page, 'set-sheet')).toHaveCount(0);

  // AC-009: „Übungen verwalten“ in „Übung hinzufügen“ leads to „Übungen“.
  await tid(page, 'training-add-exercise').click();
  await tid(page, 'exercise-picker-manage').click();
  await expect(tid(page, 'exercise-picker')).toHaveCount(0);
  await expect(tid(page, 'sport-exercises')).toBeVisible();

  // AC-013: a tap on „Bankdrücken“ opens its page with the Bestwert and „Letzte Male“.
  await tid(page, 'sport-exercises-search-input').fill('Bankdrücken');
  await tid(page, 'sport-exercises-search')
    .getByText('Bankdrücken', { exact: true })
    .first()
    .click();
  await expect(tid(page, 'exercise-page')).toBeVisible();
  await expect(page).toHaveURL(/\/sport\/uebungen\/[0-9a-f-]{36}/);
  await expect(tid(page, 'exercise-bests')).toBeVisible();
  await expect(tid(page, 'exercise-sessions')).toContainText('80');
  await shot(page, `${phone ? 'phone' : 'desk'}-uebung`);
  // ✎ edits.
  await tid(page, 'exercise-page-edit').click();
  await expect(tid(page, 'exercise-sheet')).toBeVisible();
  // Closed first: its step back in the history would stop the next page from loading (spec 0190).
  await page.keyboard.press('Escape');
  await expect(tid(page, 'exercise-sheet')).toHaveCount(0);

  // AC-015: an unknown id.
  await page.goto(`${SPORT}/sport/uebungen/00000000-0000-4000-8000-000000000999`);
  await expect(tid(page, 'exercise-not-found')).toBeVisible({ timeout: 60_000 });

  // REQ-005, AC-029: from „Fortschritt“ to the history; „Wdh. je Satz“. Spec 0233, REQ-011: the
  // exercises stand under their Sportart.
  await page.goto(`${SPORT}/sport/fortschritt?sportart=strength`);
  await expect(tid(page, 'sport-progress')).toBeVisible({ timeout: 60_000 });
  await tid(page, 'progress-exercise').getByRole('radio', { name: 'Bankdrücken' }).click();
  await expect(tid(page, 'progress-table')).toContainText('Wdh. je Satz');
  await tid(page, 'progress-exercise-open').click();
  await expect(tid(page, 'exercise-page')).toBeVisible();

  await removeLeftovers(page);
});
