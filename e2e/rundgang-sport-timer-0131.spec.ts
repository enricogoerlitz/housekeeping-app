import type { Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import { expect, test, tid } from './helpers';

// Spec 0131 on the Sport build: the Pausen-Timer and the Zirkel-Timer, their bar, a reload, offline.
// The timer lives only on the device; nothing is written to the database. Playwright's clock moves
// time, so a whole Tabata runs in a moment. Since spec 0148 a rest starts only by hand (the chips on
// „Heute“); ticking a set starts none.

const SPORT = process.env.E2E_SPORT_URL ?? `http://127.0.0.1:${E2E_SPORT_PORT}`;

async function signIn(page: Page): Promise<void> {
  await page.clock.install();
  await page.goto(`${SPORT}/`);
  await tid(page, 'login-dev-enrico').click();
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
}

const clock = (page: Page) => tid(page, 'sport-timer-clock');
const phase = (page: Page) => tid(page, 'sport-timer-phase');

test('AC-035, AC-001 to AC-004, AC-033: a rest with one tap', async ({ page }) => {
  await signIn(page);
  const section = tid(page, 'sport-timer-section');
  for (const label of ['1:00', '1:30', '2:00', '3:00', 'Zirkel'])
    await expect(section.getByText(label, { exact: true })).toBeVisible();
  await expect(tid(page, 'sport-timer-bar')).toHaveCount(0);

  await tid(page, 'sport-rest-90').click();
  await expect(page).toHaveURL(`${SPORT}/sport/timer`);
  await expect(phase(page)).toHaveText('Pause');
  await expect(clock(page)).toHaveText('1:30');
  await page.clock.runFor(1000);
  await expect(clock(page)).toHaveText('1:29');

  await page.clock.runFor(29_000);
  await expect(clock(page)).toHaveText('1:00');
  await tid(page, 'sport-timer-plus').click();
  await expect(clock(page)).toHaveText('1:15');
  await tid(page, 'sport-timer-minus').click();
  await expect(clock(page)).toHaveText('1:00');

  await page.clock.runFor(50_000);
  await expect(clock(page)).toHaveText('0:10');
  await tid(page, 'sport-timer-minus').click();
  await expect(phase(page)).toHaveText('Pause vorbei');

  await tid(page, 'sport-timer-again').click();
  await expect(clock(page)).toHaveText('1:30');
  await tid(page, 'sport-timer-skip').click();
  await expect(phase(page)).toHaveText('Pause vorbei');
  await tid(page, 'sport-timer-done').click();
  await expect(tid(page, 'sport-today')).toBeVisible();
  await expect(tid(page, 'sport-timer-bar')).toHaveCount(0);
});

test('AC-016, AC-032, AC-020, AC-014, AC-024, AC-023, AC-025, AC-034: a circuit', async ({
  page,
}) => {
  // Appearance „Hell“: the timer is dark all the same (AC-023).
  await page.emulateMedia({ colorScheme: 'light' });
  await signIn(page);

  await tid(page, 'sport-circuit').click();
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
  await tid(page, 'sport-circuit').click();
  const first = sheet.locator('[data-testid^="circuit-template-"]').first();
  await expect(first).toContainText('Bauch');

  // Tabata to the end, from another page.
  await tid(page, 'circuit-template-tabata').click();
  await tid(page, 'circuit-start').click();
  await tid(page, 'sport-timer-close').click();
  await page.clock.runFor(241_000);
  await expect(tid(page, 'sport-timer-bar-label')).toHaveText('Zirkel · Geschafft');
  await tid(page, 'sport-timer-bar').click();
  await expect(phase(page)).toHaveText('Geschafft');
  await expect(tid(page, 'sport-timer-total')).toHaveText('4:00');
  await tid(page, 'sport-timer-done').click();
  await expect(tid(page, 'sport-timer-bar')).toHaveCount(0);
});

test('AC-018, AC-036, AC-031: templates and the timer without network', async ({ page }) => {
  await signIn(page);
  await page.context().setOffline(true);
  await tid(page, 'sport-circuit').click();
  // No `navigator.audioSession` in Chromium: no switch, but the word on the locked screen.
  await expect(tid(page, 'circuit-sound-muted')).toHaveCount(0);
  await expect(tid(page, 'circuit-sheet')).toContainText('Bei gesperrtem Bildschirm gibt es');

  await tid(page, 'circuit-template-remove-bauch').click();
  await tid(page, 'circuit-template-delete-confirm').click();
  await expect(tid(page, 'circuit-template-bauch')).toHaveCount(0);
  await tid(page, 'circuit-template-tabata').click();
  await tid(page, 'circuit-start').click();
  await page.clock.runFor(11_000);
  await expect(phase(page)).toHaveText('Arbeit');
  await expect(tid(page, 'sport-timer-where')).toHaveText('Runde 1/8');

  await tid(page, 'sport-timer-end').click();
  await tid(page, 'sport-timer-done').click();
  await tid(page, 'sport-circuit').click();
  await expect(tid(page, 'circuit-template-bauch')).toHaveCount(0);
  await page.context().setOffline(false);
});
