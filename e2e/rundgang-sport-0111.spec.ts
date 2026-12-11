import type { Browser, Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import { day, expect, setNetwork, test, tid } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0111 on the Sport build (global-setup.ts serves it on its own port): entering, seeing,
// changing and deleting trainings, also offline, and a second device seeing the last state.
// Trainings are named „Sport …“ and deleted at the end, so the walk-through runs on a shared
// local database too. Since spec 0148 a training's page has one way to edit (the chips open the
// sheet) and one way to delete (⋯ › „Training löschen“, asked first).

const SPORT = process.env.E2E_SPORT_URL ?? `http://127.0.0.1:${E2E_SPORT_PORT}`;
const NADJA = seedIds['m-nadja'];

async function signIn(page: Page, who: 'enrico' | 'nadja'): Promise<void> {
  await page.goto(`${SPORT}/`);
  await tid(page, `login-dev-${who}`).click();
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 30_000 });
}

function row(page: Page, name: string, screen = 'sport-today') {
  return tid(page, screen).locator('[data-testid^="workout-"]').filter({ hasText: name }).first();
}

async function closeWith(page: Page, button: string): Promise<void> {
  await tid(page, button).click();
  await expect(tid(page, 'workout-sheet')).toHaveCount(0);
}

/** Spec 0132: ⊕ starts a training; entering one afterwards goes through „Nachträglich eintragen“. */
async function openEntry(page: Page, from = 'tab-starten'): Promise<void> {
  await tid(page, from).click();
  await tid(page, 'training-start-later').click();
  await expect(tid(page, 'workout-sheet')).toBeVisible();
}

/** Spec 0148: a row opens the training's page; its name chip opens the sheet. */
async function openSheetOf(page: Page, name: string, screen = 'sport-today'): Promise<void> {
  await row(page, name, screen).click();
  await tid(page, 'workout-page-name').click();
  await expect(tid(page, 'workout-sheet')).toBeVisible();
}

/** Deletes on the training's page (⋯ › dialog) and comes back to the list it was opened from. */
async function deleteOpen(page: Page): Promise<void> {
  await tid(page, 'workout-page-more').click();
  await tid(page, 'workout-page-more-delete').click();
  await tid(page, 'workout-delete-confirm').click();
}

async function deleteVia(page: Page, name: string, screen = 'sport-today'): Promise<void> {
  await row(page, name, screen).click();
  await deleteOpen(page);
  await expect(tid(page, screen)).toBeVisible();
}

async function removeLeftovers(page: Page): Promise<void> {
  await page.goto(`${SPORT}/sport/trainings`);
  await expect(tid(page, 'sport-trainings')).toBeVisible({ timeout: 30_000 });
  const leftovers = tid(page, 'sport-trainings')
    .locator('[data-testid^="workout-"]')
    .filter({ hasText: /^Sport / });
  for (let round = 0; round < 20 && (await leftovers.count()) > 0; round += 1) {
    await leftovers.first().click();
    await deleteOpen(page);
    await expect(tid(page, 'sport-trainings')).toBeVisible();
  }
  await page.goto(`${SPORT}/sport`);
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 30_000 });
}

async function otherDevice(browser: Browser) {
  const context = await browser.newContext({
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    serviceWorkers: 'block',
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  await signIn(page, 'nadja');
  return { context, page };
}

test('AC-008, AC-003, AC-004, AC-005, AC-001: entering a training for Nadja', async ({ page }) => {
  await signIn(page, 'enrico');
  await removeLeftovers(page);

  await openEntry(page);
  // AC-003: no sport, no duration → no saving; 0 minutes neither.
  await expect(tid(page, 'workout-save')).toBeDisabled();
  await tid(page, 'workout-sport-strength').click();
  await tid(page, 'workout-minutes').fill('0');
  await expect(tid(page, 'workout-save')).toBeDisabled();
  await tid(page, 'workout-minutes-60').click();
  await expect(tid(page, 'workout-save')).toBeEnabled();
  // AC-004: no day after today.
  await tid(page, 'workout-date-pick').click();
  await expect(tid(page, `workout-date-calendar-day-${day(0)}`)).toBeEnabled();
  if (day(1).slice(0, 7) === day(0).slice(0, 7)) {
    await expect(tid(page, `workout-date-calendar-day-${day(1)}`)).toBeDisabled();
  }
  await tid(page, `workout-date-calendar-day-${day(0)}`).click();
  // AC-005: for Nadja.
  await tid(page, 'workout-name').fill('Sport Oberkörper');
  await tid(page, 'workout-minutes').fill('58');
  await tid(page, `workout-member-${NADJA}`).click();
  await tid(page, 'workout-note').fill('Schulter ok');
  await closeWith(page, 'workout-save');

  // AC-001: on top under „Zuletzt“, with person, minutes and note.
  const saved = row(page, 'Sport Oberkörper');
  await expect(saved).toContainText('Nadja');
  await expect(saved).toContainText('58 min');
  await expect(saved).toContainText('„Schulter ok“');
  await expect(saved).not.toContainText('Wird gesendet', { timeout: 15_000 });

  // AC-009 (spec 0132, Entscheidung 4): the quick start opens „Training starten“ with it chosen.
  await tid(page, 'sport-quick-strength').click();
  await expect(tid(page, 'training-start-sport-strength')).toHaveAttribute('aria-pressed', 'true');
  await tid(page, 'training-start-sheet')
    .getByRole('button', { name: 'Abbrechen' })
    .first()
    .click();
  await expect(tid(page, 'training-start-sheet')).toHaveCount(0);

  await deleteVia(page, 'Sport Oberkörper');
  await expect(row(page, 'Sport Oberkörper')).toHaveCount(0);
});

test('AC-002, AC-013, AC-017, AC-020, AC-023, AC-024: offline, then a second device sees the last state', async ({
  page,
  browser,
}) => {
  await signIn(page, 'enrico');
  await removeLeftovers(page);
  await setNetwork(page.context(), false);

  // AC-013, AC-002: all 18 sports offline; saved at once with „Wird gesendet“.
  await openEntry(page);
  await expect(tid(page, 'workout-sheet').locator('[data-testid^="workout-sport-"]')).toHaveCount(
    18,
  );
  await tid(page, 'workout-sport-tennis').click();
  await tid(page, 'workout-name').fill('Sport Tennis');
  await tid(page, 'workout-minutes-45').click();
  await closeWith(page, 'workout-save');
  await expect(row(page, 'Sport Tennis')).toContainText('Wird gesendet');

  // AC-017: changed offline.
  await openSheetOf(page, 'Sport Tennis');
  await tid(page, 'workout-minutes').fill('62');
  await closeWith(page, 'workout-save');
  await expect(tid(page, 'workout-page')).toContainText('62 min');
  await page.locator('[data-testid="back"]:visible').first().click();
  await expect(row(page, 'Sport Tennis')).toContainText('62 min');

  // AC-023: entered and deleted before sending: nothing goes to the server.
  await openEntry(page);
  await tid(page, 'workout-sport-yoga').click();
  await tid(page, 'workout-name').fill('Sport Yoga');
  await tid(page, 'workout-minutes-30').click();
  await closeWith(page, 'workout-save');
  await deleteVia(page, 'Sport Yoga');
  await expect(row(page, 'Sport Yoga')).toHaveCount(0);

  // AC-024: back online, sent.
  await setNetwork(page.context(), true);
  await expect(row(page, 'Sport Tennis')).not.toContainText('Wird gesendet', { timeout: 30_000 });

  const nadja = await otherDevice(browser);
  await expect(row(nadja.page, 'Sport Tennis')).toContainText('62 min');
  await expect(row(nadja.page, 'Sport Yoga')).toHaveCount(0);

  // AC-020: deleted offline, gone on the other device after sending.
  await page.bringToFront();
  await setNetwork(page.context(), false);
  await deleteVia(page, 'Sport Tennis');
  await expect(row(page, 'Sport Tennis')).toHaveCount(0);
  await setNetwork(page.context(), true);
  await nadja.page.bringToFront();
  await nadja.page.reload();
  await expect(tid(nadja.page, 'sport-today')).toBeVisible({ timeout: 30_000 });
  await expect(row(nadja.page, 'Sport Tennis')).toHaveCount(0, { timeout: 30_000 });
  await nadja.context.close();
});

test('AC-016, AC-014: no trainings yet, then „Trainings“ with its month', async ({ page }) => {
  await signIn(page, 'enrico');
  await removeLeftovers(page);
  const hasOthers = (await tid(page, 'sport-recent').count()) > 0;
  if (!hasOthers) {
    await expect(tid(page, 'sport-today-empty')).toContainText('Noch keine Trainings');
    await openEntry(page, 'sport-today-empty-add');
  } else {
    await openEntry(page);
  }
  await tid(page, 'workout-sport-tennis').click();
  await tid(page, 'workout-name').fill('Sport Tennis');
  await tid(page, 'workout-minutes-90').click();
  await closeWith(page, 'workout-save');
  await tid(page, 'tab-trainings').click();
  await expect(tid(page, 'tab-trainings')).toHaveAttribute('aria-selected', 'true');
  const month = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' }).format(
    new Date(`${day(0)}T12:00:00`),
  );
  await expect(tid(page, `sport-month-${month}`)).toContainText('Sport Tennis');
  await deleteVia(page, 'Sport Tennis', 'sport-trainings');
  await expect(row(page, 'Sport Tennis', 'sport-trainings')).toHaveCount(0);
});
