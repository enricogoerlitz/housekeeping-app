import type { Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import { expect, isPhone, sql, test, tid } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0131 on the Sport build: the Pausen-Timer and the Zirkel-Timer, their bar, a reload, offline.
// The timer lives only on the device. Since spec 0234 a circuit started with a name is a template of
// the household: each test starts and the file ends without those of „Bauch“ and „Tabata“. Playwright's clock moves
// time, so a whole Tabata runs in a moment. Since spec 0148 ticking a set starts no rest. Spec 0150:
// the „Timer“ section on „Heute“ (rest chips, „Zirkel“) is gone; the circuit is opened from a
// training's ⋯ › „Zirkel-Timer“. The rest chips have no entry any more, so the rest test is dropped.
// Trainings made for it are named „Sport0131 …“ and deleted at the end (shared local database).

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

async function signIn(page: Page): Promise<void> {
  await page.clock.install();
  await page.goto(`${SPORT}/`);
  await tid(page, 'login-dev-enrico').click();
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
}

const PREFIX = 'Sport0131';

function removeTemplates(): void {
  sql(
    `delete from public.circuit_templates
     where household_id = '${seedIds['hh-demo']}' and name in ('Bauch', 'Tabata');`,
  );
}

test.beforeEach(removeTemplates);
test.afterAll(removeTemplates);

/** Deletes the walk-through's trainings from „Trainings“. */
async function removeLeftovers(page: Page): Promise<void> {
  await page.goto(`${SPORT}/sport/trainings`);
  await expect(tid(page, 'sport-trainings')).toBeVisible({ timeout: 60_000 });
  const leftovers = tid(page, 'sport-trainings')
    .locator('[data-testid^="workout-"]')
    .filter({ hasText: PREFIX });
  for (let round = 0; round < 10 && (await leftovers.count()) > 0; round += 1) {
    await leftovers.first().click();
    await tid(page, 'workout-page-more').click();
    await tid(page, 'workout-page-more-delete').click();
    await tid(page, 'workout-delete-confirm').click();
    await expect(tid(page, 'sport-trainings')).toBeVisible();
  }
}

// Spec 0150: a training to open the circuit from (Sport „Kraft“, started empty).
async function startTraining(page: Page): Promise<string> {
  await openStart(page);
  await expect(tid(page, 'training-start-sheet')).toBeVisible();
  const chip = tid(page, 'training-start-sport-strength');
  if (!(await chip.isVisible())) await tid(page, 'training-start-sport-more').click();
  await chip.click();
  // Spec 0150: „Leer“ stands under „Womit“ only when there is something else to choose.
  if (await tid(page, 'training-start-empty').isVisible())
    await tid(page, 'training-start-empty').click();
  await tid(page, 'training-start-name').fill(`${PREFIX} Zirkel`);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'workout-page')).toBeVisible();
  return page.url();
}

/** The training's ⋯ › „Zirkel-Timer“: the circuit sheet (or the timer page while one runs). */
async function openCircuit(page: Page): Promise<void> {
  await tid(page, 'workout-page-more').click();
  await tid(page, 'workout-page-more-timer').click();
}

const clock = (page: Page) => tid(page, 'sport-timer-clock');
const phase = (page: Page) => tid(page, 'sport-timer-phase');

test('AC-016, AC-032, AC-020, AC-014, AC-024, AC-023, AC-025, AC-034: a circuit', async ({
  page,
}) => {
  // Appearance „Hell“: the timer is dark all the same (AC-023).
  await page.emulateMedia({ colorScheme: 'light' });
  await signIn(page);
  const training = await startTraining(page);

  // Spec 0150: the sheet opens from the training's ⋯ (no „Zirkel“ chip on „Heute“).
  await openCircuit(page);
  const sheet = tid(page, 'circuit-sheet');
  await expect(sheet).toBeVisible();
  // The first opening: the templates of the concept, „Tabata“ first.
  await expect(tid(page, 'circuit-template-tabata')).toBeVisible();
  await tid(page, 'circuit-template-bauch').click();
  await expect(tid(page, 'circuit-stations-value')).toHaveText('6');
  await tid(page, 'circuit-rounds-plus').click();
  await tid(page, 'circuit-rounds-plus').click();
  await tid(page, 'circuit-roundRestS-plus').click();
  // 3 × 6 × 45 + 3 × 5 × 15 + 2 × 5 = 810 + 225 + 10.
  await expect(tid(page, 'circuit-duration')).toHaveText('Dauer 17:25');
  await tid(page, 'circuit-stations-toggle').click();
  await tid(page, 'circuit-station-4').fill('Plank');
  await tid(page, 'circuit-start').click();

  await expect(page).toHaveURL(`${SPORT}/sport/timer`);
  await expect(tid(page, 'sport-timer-title')).toHaveText('Zirkel · Bauch');
  await expect(phase(page)).toHaveText('Vorlauf');
  await expect(clock(page)).toHaveText('0:10');
  const background = await tid(page, 'sport-timer').evaluate(
    (node) => getComputedStyle(node).backgroundColor,
  );
  expect(background).toBe('rgb(14, 16, 19)');

  // The rest after station 3: work 3 runs from 130 s to 175 s.
  await page.clock.runFor(180_000);
  await expect(phase(page)).toHaveText('Pause');
  await expect(tid(page, 'sport-timer-where')).toHaveText('Runde 1/3 · Station 3/6');
  await expect(tid(page, 'sport-timer-next')).toHaveText('Als Nächstes: Plank');

  // Leaving it running: the bar over the tab bar leads back.
  await tid(page, 'sport-timer-close').click();
  await expect(tid(page, 'sport-timer-bar-label')).toHaveText(/^Zirkel · Runde 1\/3 · 0:\d\d$/);
  await tid(page, 'sport-timer-bar').click();
  await expect(page).toHaveURL(`${SPORT}/sport/timer`);

  // Paused, reloaded, still paused at the same time.
  await tid(page, 'sport-timer-pause').click();
  const paused = await clock(page).textContent();
  await page.reload();
  await expect(tid(page, 'sport-timer-paused')).toBeVisible({ timeout: 60_000 });
  await page.clock.runFor(120_000);
  await expect(clock(page)).toHaveText(paused ?? '');
  await tid(page, 'sport-timer-resume').click();

  await tid(page, 'sport-timer-end').click();
  await expect(phase(page)).toHaveText('Beendet');
  await tid(page, 'sport-timer-done').click();

  // The template started last comes first.
  await page.goto(training);
  await openCircuit(page);
  const first = sheet.locator('[data-testid^="circuit-template-"]').first();
  await expect(first).toContainText('Bauch');
  // Spec 0234, AC-014: started with a name, it is a template of the household, once in the list.
  await expect(first).toContainText('3 Runden');
  await expect(first).not.toContainText('nur auf diesem Gerät');
  await expect(tid(page, 'circuit-template-bauch')).toHaveCount(0);
  // AC-016: deleting it says that it goes for everyone.
  await sheet.locator('[data-testid^="circuit-template-"][data-testid$="-more"]').first().click();
  await page.locator('[data-testid^="circuit-template-"][data-testid$="-more-delete"]').click();
  await expect(tid(page, 'circuit-template-delete-message')).toContainText('auf allen Geräten');
  await tid(page, 'circuit-template-delete-cancel').click();

  // Tabata to the end, from another page.
  await tid(page, 'circuit-template-tabata').click();
  await tid(page, 'circuit-start').click();
  await tid(page, 'sport-timer-close').click();
  await page.clock.runFor(241_000);
  await expect(tid(page, 'sport-timer-bar-label')).toHaveText('Zirkel · Geschafft');
  await tid(page, 'sport-timer-bar').click();
  await expect(phase(page)).toHaveText('Geschafft');
  // Spec 0201, REQ-015: without the 10 seconds before the start.
  await expect(tid(page, 'sport-timer-total')).toHaveText('3:50');
  // Spec 0234, AC-021: it enters itself in the training it was started from.
  await expect(tid(page, 'sport-timer-entered')).toHaveText('Im Training eingetragen: Dauer 3:50');
  await tid(page, 'sport-timer-done').click();
  await expect(tid(page, 'sport-timer-bar')).toHaveCount(0);
  await removeLeftovers(page);
});

test('AC-018, AC-036, AC-031: templates and the timer without network', async ({ page }) => {
  await signIn(page);
  await startTraining(page);
  await page.context().setOffline(true);
  await openCircuit(page);
  // No `navigator.audioSession` in Chromium: no switch, but the word on the locked screen.
  await expect(tid(page, 'circuit-sound-muted')).toHaveCount(0);
  await expect(tid(page, 'circuit-sheet')).toContainText('Bei gesperrtem Bildschirm gibt es');

  // Spec 0156, REQ-003: ⋯ › „Löschen“ instead of a trash in the row.
  await tid(page, 'circuit-template-bauch-more').click();
  await tid(page, 'circuit-template-bauch-more-delete').click();
  await tid(page, 'circuit-template-delete-confirm').click();
  await expect(tid(page, 'circuit-template-bauch')).toHaveCount(0);
  await tid(page, 'circuit-template-tabata').click();
  await tid(page, 'circuit-start').click();
  await page.clock.runFor(11_000);
  await expect(phase(page)).toHaveText('Arbeit');
  await expect(tid(page, 'sport-timer-where')).toHaveText('Runde 1/8');

  await tid(page, 'sport-timer-end').click();
  await tid(page, 'sport-timer-done').click();
  // Spec 0150: offline, so back through the app: the Trainings tab, the training's row. Spec 0154,
  // REQ-005: the training's page has no tab bar on the phone, so first back from it.
  await expect(tid(page, 'workout-page')).toBeVisible();
  await page.locator('[data-testid="back"]:visible').first().click();
  await tid(page, 'tab-trainings').click();
  await tid(page, 'sport-trainings')
    .locator('[data-testid^="workout-"]')
    .filter({ hasText: PREFIX })
    .first()
    .click();
  await openCircuit(page);
  await expect(tid(page, 'circuit-template-bauch')).toHaveCount(0);
  await page.context().setOffline(false);
  await removeLeftovers(page);
});
