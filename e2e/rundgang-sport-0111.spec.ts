import type { Browser, Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import { chooseTermin, day, expect, isPhone, setNetwork, test, tid } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0111 on the Sport build (global-setup.ts serves it on its own port): entering, seeing,
// changing and deleting trainings, also offline, and a second device seeing the last state.
// Trainings are named „Sport …“ and deleted at the end, so the walk-through runs on a shared
// local database too. Since spec 0148 a training's page has one way to edit (the chips open the
// sheet) and one way to delete (⋯ › „Training löschen“, asked first).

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

/** Spec 0150: on the phone only 6 sport chips show; „Mehr …“ reveals the rest. */
async function pickSport(page: Page, sport: string): Promise<void> {
  const chip = tid(page, `training-start-sport-${sport}`);
  if (!(await chip.isVisible())) await tid(page, 'training-start-sport-more').click();
  await chip.click();
}

/**
 * Spec 0150: ⊕ opens „Training starten“ and always lands on the new training's page; Dauer and
 * the rest are set there. `member` picks „Für“ (default: me); `minutes` sets the Dauer.
 */
async function enter(
  page: Page,
  sport: string,
  name: string,
  minutes: number,
  member?: string,
): Promise<void> {
  await openStart(page);
  await expect(tid(page, 'training-start-sheet')).toBeVisible();
  if (member) await tid(page, `training-start-for-${member}`).click();
  await pickSport(page, sport);
  // Spec 0150: „Leer“ explicitly, so a plan of the day (maybe from other runs) is not taken.
  // Simple sports have no „Leer“ row.
  if (await tid(page, 'training-start-empty').count())
    await tid(page, 'training-start-empty').click();
  await tid(page, 'training-start-name').fill(name);
  await chooseTermin(page);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'workout-page')).toBeVisible();
  await tid(page, 'workout-page-duration').click();
  await tid(page, 'duration-minutes').fill(String(minutes));
  await tid(page, 'duration-save').click();
  await expect(tid(page, 'workout-page')).toContainText(`${minutes} min`);
  await page.locator('[data-testid="back"]:visible').first().click();
  await expect(tid(page, 'sport-today')).toBeVisible();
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

test('AC-008, AC-005, AC-001: entering a training for Nadja', async ({ page }) => {
  await signIn(page, 'enrico');
  await removeLeftovers(page);

  // Spec 0150: AC-003 (no sport/duration → no saving) and AC-004 (no day after today) are gone:
  // a sport is preselected and ahead days are planned. For Nadja (AC-005) via „Für“.
  await enter(page, 'strength', 'Sport Oberkörper', 58, NADJA);
  await openSheetOf(page, 'Sport Oberkörper');
  await tid(page, 'workout-note').fill('Schulter ok');
  await closeWith(page, 'workout-save');
  await page.locator('[data-testid="back"]:visible').first().click();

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
  await openStart(page);
  await tid(page, 'training-start-sport-more').click();
  await expect(
    tid(page, 'training-start-sheet').locator(
      '[data-testid^="training-start-sport-"][role="button"]:not([data-testid$="-more"])',
    ),
  ).toHaveCount(18);
  await tid(page, 'training-start-sheet')
    .getByRole('button', { name: 'Abbrechen' })
    .first()
    .click();
  await enter(page, 'tennis', 'Sport Tennis', 45);
  await expect(row(page, 'Sport Tennis')).toContainText('Wird gesendet');

  // AC-017: changed offline.
  await openSheetOf(page, 'Sport Tennis');
  await tid(page, 'workout-minutes').fill('62');
  await closeWith(page, 'workout-save');
  await expect(tid(page, 'workout-page')).toContainText('62 min');
  await page.locator('[data-testid="back"]:visible').first().click();
  await expect(row(page, 'Sport Tennis')).toContainText('62 min');

  // AC-023: entered and deleted before sending: nothing goes to the server.
  await enter(page, 'yoga', 'Sport Yoga', 30);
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
  // Spec 0150: the empty state has no „Eintragen“ button any more; ⊕ starts in both cases.
  if ((await tid(page, 'sport-recent').count()) === 0) {
    await expect(tid(page, 'sport-today-empty')).toContainText('Noch keine Trainings');
  }
  await enter(page, 'tennis', 'Sport Tennis', 90);
  await tid(page, 'tab-trainings').click();
  await expect(tid(page, 'tab-trainings')).toHaveAttribute('aria-current', 'page');
  const month = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' }).format(
    new Date(`${day(0)}T12:00:00`),
  );
  await expect(tid(page, `sport-month-${month}`)).toContainText('Sport Tennis');
  await deleteVia(page, 'Sport Tennis', 'sport-trainings');
  await expect(row(page, 'Sport Tennis', 'sport-trainings')).toHaveCount(0);
});
