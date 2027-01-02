import { isoWeekday } from '@housekeeping/core';
import type { Browser, Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import { expect, isPhone, sql, test, tid, TODAY } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0158 „Ein Kalender“ on the Sport build, Enrico and Nadja in two sessions: Sport's calendar is
// Zuhause's (week, month, year, the same windows), Enrico plans tomorrow at a new activity created
// in the start sheet, Nadja's sheet preselects that Termin, both trainings stand under it, and
// „Termin ändern“ moves his. Rows are named „Sport2-0158 …“ and deleted at the end.

const SPORT = process.env.E2E_SPORT_URL ?? `http://127.0.0.1:${E2E_SPORT_PORT}`;
const PREFIX = 'Sport2-0158';
const HOUSEHOLD = seedIds['hh-demo'];

async function signIn(page: Page, who: 'enrico' | 'nadja'): Promise<void> {
  await page.goto(`${SPORT}/`);
  await tid(page, `login-dev-${who}`).click();
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
}

async function asNadja(browser: Browser, page: Page) {
  const context = await browser.newContext({
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    serviceWorkers: 'block',
    viewport: page.viewportSize() ?? { width: 390, height: 844 },
  });
  const other = await context.newPage();
  await signIn(other, 'nadja');
  return { context, page: other };
}

/** Opens „Training planen“ for tomorrow with Krafttraining from Heute. */
async function planTomorrow(page: Page, name: string): Promise<void> {
  await page.goto(`${SPORT}/sport`);
  // The ⊕ of the tab bar on the phone, the button in the head of Heute on wider screens.
  await tid(page, isPhone(page) ? 'tab-starten' : 'sport-add').click();
  await expect(tid(page, 'training-start-sheet')).toBeVisible();
  await page.getByText('Morgen', { exact: true }).first().click();
  await tid(page, 'training-start-sport-strength').click();
  await tid(page, 'training-start-name').fill(name);
}

function cleanUp(): void {
  sql(
    `delete from public.workouts where household_id = '${HOUSEHOLD}' and name like '${PREFIX}%';
     delete from public.meal_plan_entries where household_id = '${HOUSEHOLD}'
       and activity_id in (select id from public.activities where name like '${PREFIX}%');
     delete from public.activities where household_id = '${HOUSEHOLD}' and name like '${PREFIX}%';`,
  );
}

test.afterAll(cleanUp);

test('REQ-001 to REQ-006, REQ-009: one calendar, a training at a new activity, two people at one Termin', async ({
  page,
  browser,
}) => {
  cleanUp();
  await signIn(page, 'enrico');

  // REQ-001, AC-001: Sport's calendar is Zuhause's, without „Zuhause-Kalender“.
  await page.goto(`${SPORT}/sport/kalender`);
  await expect(tid(page, 'calendar-screen')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('Jahr', { exact: true }).first()).toBeVisible();
  await expect(tid(page, 'sport-calendar-home')).toHaveCount(0);

  // REQ-006, AC-017: „Neuer Termin“ › „Neue Aktivität“ in the start sheet.
  await planTomorrow(page, `${PREFIX} Push`);
  await tid(page, 'training-start-entry-new').click();
  await tid(page, 'training-start-activity-new').click();
  await tid(page, 'training-start-activity-name').fill(`${PREFIX} John Reed`);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'workout-calendar')).toContainText(`Kalender: ${PREFIX} John Reed`, {
    timeout: 30_000,
  });

  // REQ-005, AC-014: Nadja's sheet preselects the only Termin of the day; „Ohne Termin“ is gone.
  const nadja = await asNadja(browser, page);
  await planTomorrow(nadja.page, `${PREFIX} Beine`);
  await expect(nadja.page.getByText('Ohne Termin', { exact: true })).toHaveCount(0);
  // The local stack is shared: other walk-throughs' Termine that day (e.g. „Bouldern“) mean no
  // single Termin to preselect, so she picks John Reed herself.
  if (await tid(nadja.page, 'training-start').isDisabled()) {
    await tid(nadja.page, 'training-start-entry')
      .locator('[data-testid^="training-start-entry-"]', { hasText: `${PREFIX} John Reed` })
      .click();
  }
  await tid(nadja.page, 'training-start').click();
  await expect(tid(nadja.page, 'workout-calendar')).toContainText(`${PREFIX} John Reed`, {
    timeout: 30_000,
  });
  await nadja.context.close();

  // REQ-003, AC-006: both trainings stand under the Termin.
  await page.goto(`${SPORT}/sport/kalender`);
  // On a Sunday tomorrow is in next week.
  if (isoWeekday(TODAY) === 7) await tid(page, 'week-next').click();
  await expect(page.getByText(`Enrico · ${PREFIX} Push`).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(`Nadja · ${PREFIX} Beine`).first()).toBeVisible();

  // REQ-004, AC-012: the window of Zuhause with the full „Trainings“ in Sport.
  await page.getByText(`${PREFIX} John Reed`).first().click();
  await expect(tid(page, 'sport-entry-trainings')).toBeVisible();
  // Spec 0170, AC-027: my training's row opens it (no „Mein Training öffnen“ beside it).
  await expect(tid(page, 'sport-entry-action')).toHaveCount(0);
  // The window names the person in full („Enrico (Test) · …“).
  await tid(page, 'sport-entry-trainings')
    .getByText(new RegExp(`^Enrico.* · ${PREFIX} Push`))
    .click();

  // REQ-009, AC-026: to today at a new Termin of the same activity. Spec 0200, REQ-015: with a
  // Termin linked the day chip in the head opens the window.
  await tid(page, 'workout-page-day').click();
  await expect(tid(page, 'workout-calendar-sheet')).toBeVisible();
  await page.getByText('Heute', { exact: true }).last().click();
  await tid(page, 'workout-calendar-entry-new').click();
  // The chip itself: on the phone its enlarged hit area lies over its label.
  await tid(page, 'workout-calendar-activity')
    .getByRole('radio', { name: new RegExp(`${PREFIX} John Reed`) })
    .click();
  await tid(page, 'workout-calendar-apply').click();
  // The line names the Termin with its date, the day chip says „heute“.
  await expect(tid(page, 'workout-calendar')).toContainText(
    new RegExp(
      `${PREFIX} John Reed · \\S+ ${Number(TODAY.slice(8, 10))}\\.${Number(TODAY.slice(5, 7))}\\.`,
    ),
    { timeout: 30_000 },
  );
  await expect(tid(page, 'workout-page-day')).toContainText('heute');
});
