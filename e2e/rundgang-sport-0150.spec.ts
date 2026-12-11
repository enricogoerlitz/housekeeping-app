import type { Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import { expect, sql, test, tid } from './helpers';

// Spec 0150 on the Sport build: one sheet „Training starten“ for today, ahead and a past day, the
// calendar with trainings and a tap on a day, „Nächstes Mal planen“, „Nicht gemacht“, Heute and
// Trainings. Trainings are named „Sport2-0150 …“ and deleted at the end, so the walk-through runs on
// a shared local database too.

const SPORT = process.env.E2E_SPORT_URL ?? `http://127.0.0.1:${E2E_SPORT_PORT}`;
const PREFIX = 'Sport2-0150';
const SHOTS = process.env.E2E_SHOTS;

async function signIn(page: Page): Promise<void> {
  await page.goto(`${SPORT}/`);
  await tid(page, 'login-dev-enrico').click();
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
}

async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false });
}

/** Berlin's calendar day, as the app counts it. */
function day(offset: number): string {
  const now = new Date(Date.now() + offset * 86_400_000);
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(now);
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
    await tid(page, 'workout-page-more').click();
    await tid(page, 'workout-page-more-delete').click();
    await tid(page, 'workout-delete-confirm').click();
    await expect(tid(page, 'sport-trainings')).toBeVisible();
  }
  const templates = tid(page, 'sport-templates')
    .locator('[data-testid^="template-"]')
    .filter({ hasText: PREFIX });
  for (let round = 0; round < 5 && (await templates.count()) > 0; round += 1) {
    await templates.first().click();
    await tid(page, 'template-page-delete').click();
    await tid(page, 'template-delete-confirm').click();
    await expect(tid(page, 'sport-trainings')).toBeVisible();
  }
}

const idOf = (page: Page) => page.url().split('/').pop() ?? '';

test('REQ-001 to REQ-011: start, plan and enter from one sheet; calendar, Heute, Trainings', async ({
  page,
}) => {
  await signIn(page);
  await removeLeftovers(page);
  await page.goto(`${SPORT}/sport`);
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
  // REQ-010, AC-024: no timer on Heute; „Training starten“ is named.
  await expect(tid(page, 'sport-timer-section')).toHaveCount(0);
  await expect(tid(page, 'sport-quick')).toContainText('Training starten');

  // AC-001, AC-002: a past day is entered; the page opens at once.
  await tid(page, 'sport-quick-other').click();
  const sheet = tid(page, 'training-start-sheet');
  await expect(sheet).toBeVisible();
  await expect(tid(page, 'training-start')).toContainText('Starten');
  await tid(page, `training-start-day-${day(-1)}`).click();
  await expect(tid(page, 'training-start')).toContainText('Eintragen');
  await tid(page, `training-start-day-${day(1)}`).click();
  await expect(tid(page, 'training-start')).toContainText('Planen');
  await tid(page, `training-start-day-${day(-1)}`).click();
  await tid(page, 'training-start-sport-strength').click();
  await tid(page, 'training-start-name').fill(`${PREFIX} Push`);
  await shot(page, 'start-sheet');
  await tid(page, 'training-start').click();
  await expect(tid(page, 'workout-page')).toBeVisible();
  await expect(page).toHaveURL(/\/sport\/trainings\/[0-9a-f-]{36}$/);
  const pastId = idOf(page);

  // The past training gets Bankdrücken 8 × 60 (typed = done).
  await tid(page, 'training-add-exercise').click();
  await tid(page, 'exercise-picker-search-input').fill('Bankdrücken');
  await tid(page, 'exercise-picker').getByText('Bankdrücken', { exact: true }).first().click();
  await tid(page, 'exercise-picker-add').click();
  const bench = page
    .locator('[data-testid^="exercise-"]:visible')
    .filter({ hasText: 'Bankdrücken' });
  // Spec 0154, REQ-003: a new exercise comes with one empty open set.
  await bench.locator('[data-testid$="-reps"]').first().fill('8');
  await bench.locator('[data-testid$="-weightKg"]').first().fill('60');
  await bench.locator('[data-testid$="-weightKg"]').first().blur();
  // Spec 0154, REQ-017 (R-42): no ✓; the set's number tells „gemacht“.
  await expect(bench.locator('[data-testid^="set-state-"]').first()).toHaveAccessibleName(
    /, gemacht$/,
  );

  // AC-005, AC-006: today from the earlier training: same values, open.
  await page.goto(`${SPORT}/sport`);
  await tid(page, 'sport-quick-strength').click();
  await expect(sheet).toBeVisible();
  const earlier = tid(page, `training-start-earlier-${pastId}`);
  await expect(earlier).toContainText(`${PREFIX} Push`);
  await earlier.click();
  await expect(tid(page, 'training-start-name')).toHaveValue(`${PREFIX} Push`);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'workout-page')).toBeVisible();
  const todayId = idOf(page);
  expect(todayId).not.toBe(pastId);
  const copied = page
    .locator('[data-testid^="exercise-"]:visible')
    .filter({ hasText: 'Bankdrücken' });
  // Spec 0154, REQ-017: an open set of today shows its plan as the placeholder.
  await expect(copied.locator('[data-testid$="-weightKg"]').first()).toHaveAttribute(
    'placeholder',
    '60',
  );
  await expect(copied.locator('[data-testid^="set-state-"]').first()).toHaveAccessibleName(
    /, offen$/,
  );

  // REQ-008, AC-019: „Nächstes Mal planen“ from ⋯ copies with open sets.
  await tid(page, 'workout-page-more').click();
  await tid(page, 'workout-page-more-next').click();
  await expect(tid(page, 'next-time-sheet')).toBeVisible();
  await tid(page, `next-time-day-${day(1)}`).click();
  await shot(page, 'next-time');
  await tid(page, 'next-time-plan').click();
  await expect(page).not.toHaveURL(new RegExp(todayId));
  await expect(tid(page, 'workout-page')).toContainText('geplant');
  const nextId = idOf(page);

  // REQ-006, REQ-007, AC-014, AC-017: the calendar shows it ringed; a tap on a day plans there.
  await page.goto(`${SPORT}/sport/kalender`);
  await expect(tid(page, 'sport-calendar-week')).toBeVisible({ timeout: 30_000 });
  await expect(tid(page, `sport-calendar-training-${nextId}`)).toBeVisible();
  await expect(tid(page, `sport-calendar-training-${todayId}`)).toBeVisible();
  await shot(page, 'calendar-week');
  await tid(page, `sport-calendar-day-${day(2)}-start`).click();
  await expect(sheet).toBeVisible();
  await expect(tid(page, 'training-start')).toContainText('Planen');
  await tid(page, 'training-start-sport-strength').click();
  await tid(page, 'training-start-empty').click();
  await tid(page, 'training-start-name').fill(`${PREFIX} Beine`);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'workout-page-header')).toContainText(`${PREFIX} Beine`);
  await expect(tid(page, 'workout-page')).toContainText('geplant');

  // AC-013: in the month, a tap on tomorrow shows what the day has.
  await page.goto(`${SPORT}/sport/kalender?ansicht=monat`);
  await expect(tid(page, 'sport-calendar-month')).toBeVisible();
  await shot(page, 'calendar-month');
  await tid(page, `sport-calendar-cell-${day(1)}`).click();
  await expect(tid(page, 'training-start-sheet')).toBeVisible();
  await expect(tid(page, `training-start-plan-${nextId}`)).toBeVisible();
  await expect(tid(page, 'training-start')).toContainText('Öffnen');
  await tid(page, 'training-start').click();
  await expect(page).toHaveURL(new RegExp(nextId));

  // REQ-011, AC-026: „Geplant“ once, „Vorlagen“ with „Vorlage anlegen“.
  await page.goto(`${SPORT}/sport/trainings`);
  await expect(tid(page, 'sport-planned')).toContainText(`${PREFIX} Beine`);
  await expect(tid(page, 'sport-plans')).toHaveCount(0);
  await expect(tid(page, 'sport-templates-add')).toBeVisible();
  // AC-027: an empty Vorlage opens.
  await tid(page, 'sport-templates-add').click();
  await expect(tid(page, 'template-create-save')).toBeDisabled();
  await tid(page, 'template-create-name').fill(`${PREFIX} Vorlage`);
  await tid(page, 'template-create-sport-strength').click();
  await tid(page, 'template-create-save').click();
  await expect(tid(page, 'template-page')).toBeVisible();
  await expect(tid(page, 'template-page-header')).toContainText(`${PREFIX} Vorlage`);

  // REQ-009, AC-021, AC-022: a plan of yesterday without a tick is „Nicht gemacht“.
  await page.goto(`${SPORT}/sport`);
  await tid(page, 'sport-quick-other').click();
  await tid(page, `training-start-day-${day(-1)}`).click();
  await tid(page, 'training-start-sport-strength').click();
  await tid(page, 'training-start-empty').click();
  await tid(page, 'training-start-name').fill(`${PREFIX} Alt`);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'workout-page')).toBeVisible();
  const missedId = idOf(page);
  // Spec 0155, REQ-001: entered afterwards it is „eingetragen“; a plan last changed before its day
  // is „nicht gemacht“, so the walk-through moves the last change back.
  await expect(tid(page, 'workout-page-sync')).toHaveCount(0, { timeout: 30_000 });
  sql(
    `update public.workouts set edited_at = edited_at - interval '2 days' where id = '${missedId}'`,
  );
  await page.goto(`${SPORT}/sport`);
  const missed = tid(page, 'sport-missed');
  await expect(missed).toContainText(`${PREFIX} Alt`);
  await shot(page, 'today');
  await tid(page, `sport-missed-remove-${missedId}`).click();
  await tid(page, `sport-missed-delete-${missedId}-cancel`).click();
  await expect(missed).toContainText(`${PREFIX} Alt`);
  await tid(page, `sport-missed-move-${missedId}`).click();
  // Spec 0155, REQ-002: moved to today it stands under „Training heute“; „Los“ opens it (AC-025).
  await expect(tid(page, 'sport-today-now')).toContainText(`${PREFIX} Alt`);
  await tid(page, `sport-today-open-${missedId}`).click();
  await expect(page).toHaveURL(new RegExp(missedId));

  await removeLeftovers(page);
});
