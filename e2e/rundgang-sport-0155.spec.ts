import type { Browser, Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import { expect, nameNewActivity, removeActivities, sql, test, tid, tidPrefix } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0155 on the Sport build, Enrico and Nadja in two sessions: a training entered for yesterday
// or started today never reads „geplant“ / „Nicht gemacht“, today's stands on top of Heute, the
// start sheet preselects the last training and is named after its button, „Gemeinsam“ gives Nadja
// her own values and the group is one row, „Nächstes Mal planen“ copies the ticked sets, and a
// Termin „Bouldern“ without a Sportart preselects Bouldern. Rows are named „Sport2-0155 …“ and
// deleted at the end, so it runs on a shared local database too.

const SPORT = process.env.E2E_SPORT_URL ?? `http://127.0.0.1:${E2E_SPORT_PORT}`;
const PREFIX = 'Sport2-0155';
const HOUSEHOLD = seedIds['hh-demo'];
const NADJA_ID = seedIds['m-nadja'];
const ACTIVITY = '01550155-0000-4000-8000-000000000001';
const ENTRY = '01550155-0000-4000-8000-000000000002';

/** Berlin's calendar day, as the app counts it. */
function day(offset: number): string {
  const now = new Date(Date.now() + offset * 86_400_000);
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(now);
}

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 700;
const idOf = (page: Page) => page.url().split('/').pop() ?? '';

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

/** A sport Termin „Bouldern“ tomorrow: the dumbbell, no Sportart (spec 0150, Entscheidung 9). */
function createBoulderTermin(): void {
  sql(
    `insert into public.activities (id, household_id, name, name_key, icon)
       values ('${ACTIVITY}', '${HOUSEHOLD}', '${PREFIX} Bouldern', 'sport2-0155 bouldern', 'dumbbell')
       on conflict (id) do nothing;
     insert into public.meal_plan_entries
       (id, household_id, date, slot_id, kind, activity_id, eater_ids, starts_at)
       select '${ENTRY}', id, '${day(1)}', (meal_slots -> 2 ->> 'id')::uuid, 'activity',
         '${ACTIVITY}', array['${seedIds['m-enrico']}']::uuid[], '18:00'
       from public.households where id = '${HOUSEHOLD}'
       on conflict (id) do update set date = excluded.date;`,
  );
}

function removeBoulderTermin(): void {
  sql(
    `delete from public.meal_plan_entries where id = '${ENTRY}';
     delete from public.activities where id = '${ACTIVITY}';`,
  );
}

/** Deletes the walk-through's trainings of both from „Trainings“ (filter „Alle“). */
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

/** The person filter of Heute (spec 0137): chips on wider screens, a menu on phones. */
async function choosePerson(page: Page, value: string): Promise<void> {
  if (isPhone(page)) await tid(page, 'sport-person-filter').click();
  await tid(page, `sport-person-filter-${value}`).click();
}

async function openStart(page: Page): Promise<void> {
  await page.goto(`${SPORT}/sport`);
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
  await tid(page, isPhone(page) ? 'tab-starten' : 'sport-add').click();
  await expect(tid(page, 'training-start-sheet')).toBeVisible();
}

/** „Gestern“ › Krafttraining › „Leer“ › name › „Eintragen“, then the Mitschrift. */
async function enterYesterday(page: Page, name: string, capture: string): Promise<string> {
  await openStart(page);
  await tid(page, `training-start-day-${day(-1)}`).click();
  await tid(page, 'training-start-sport-strength').click();
  // A training of yesterday (another walk-through's on a shared database) would be opened.
  if (await tid(page, 'training-start-empty').isVisible())
    await tid(page, 'training-start-empty').click();
  // REQ-007: the sheet is named after its button.
  await expect(tid(page, 'training-start-sheet')).toContainText('Training eintragen');
  await tid(page, 'training-start-name').fill(name);
  // Spec 0158, REQ-006: without a sport Termin yesterday the sheet makes one.
  await nameNewActivity(page, 'training-start', `${PREFIX} Studio`);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'workout-page')).toBeVisible();
  const id = idOf(page);
  // Spec 0157: through the capture sheet, which closes after a full success.
  await tid(page, 'workout-page-capture-open').click();
  await tid(page, 'capture-sheet-text').fill(capture);
  await tid(page, 'capture-sheet-submit').click();
  await expect(tid(page, 'capture-sheet')).toHaveCount(0);
  // REQ-001: an entered training is never „geplant“; the chip says „gestern · …“.
  await expect(tid(page, 'workout-page-header-subtitle')).not.toContainText(
    /geplant|nicht gemacht/,
  );
  await expect(tid(page, 'workout-page-day')).toContainText('gestern ·');
  return id;
}

test.beforeAll(() => createBoulderTermin());
test.afterAll(() => {
  removeBoulderTermin();
  removeActivities(PREFIX);
});

test('REQ-001 to REQ-008: entered, today, gemeinsam with her own values, one row, next time, Termin', async ({
  page,
  browser,
}) => {
  test.setTimeout(400_000);
  await signIn(page, 'enrico');
  await removeLeftovers(page);
  const nadja = await asNadja(browser, page);

  // Nadja's last Bankdrücken: 10 × 30, entered for yesterday.
  const hersBefore = await enterYesterday(
    nadja.page,
    `${PREFIX} N-Alt`,
    'Bankdrücken 10x30, 10x30',
  );

  // AC-001: Enrico enters yesterday's „Push“; on Heute it is under „Zuletzt“, not „Nicht gemacht“.
  const push = `${PREFIX} Push`;
  const pastId = await enterYesterday(page, push, 'Bankdrücken 8x60, 8x60');
  await page.goto(`${SPORT}/sport`);
  await expect(tid(page, `workout-${pastId}`)).toBeVisible();
  await expect(tid(page, 'sport-missed').filter({ hasText: push })).toHaveCount(0);

  // AC-016, AC-019, AC-020: today the last „Push“ is preselected and „Womit“ is in view.
  await openStart(page);
  await expect(tid(page, 'training-start-sheet')).toContainText('Training starten');
  await tid(page, 'training-start-sport-strength').click();
  const earlier = tid(page, `training-start-earlier-${pastId}`);
  // The local stack is shared: another walk-through's plan for today wins the preselection.
  const todayPlans = tidPrefix(page, 'training-start-plan-');
  if ((await todayPlans.count()) > 0) {
    await expect(todayPlans.first()).toHaveAttribute('aria-current', 'true');
    await expect(todayPlans.first()).toBeInViewport();
    await earlier.click();
  }
  await expect(earlier).toHaveAttribute('aria-current', 'true');
  await expect(earlier).toBeInViewport();
  await expect(tid(page, 'training-start-sport-more')).toBeVisible();
  await expect(tid(page, 'training-start-name')).toHaveValue(push);
  await tid(page, `training-start-day-${day(1)}`).click();
  await expect(tid(page, 'training-start-sheet')).toContainText('Training planen');
  await tid(page, `training-start-day-${day(0)}`).click();

  // AC-013 (R-33): „Gemeinsam“: Nadja gets Bankdrücken with her own 10 × 30, no plan follows.
  await tid(page, 'training-start-for-together').click();
  await tid(page, 'training-start').click();
  await expect(tid(page, 'workout-page')).toBeVisible();
  const mine = idOf(page);
  expect(mine).not.toBe(pastId);
  // AC-002: today's training without a tick is not „geplant“.
  await expect(tid(page, 'workout-page-header-subtitle')).toHaveText(
    /^Enrico \(Test\) · mit Nadja/,
  );
  await expect(tid(page, 'workout-page-header-subtitle')).not.toContainText('geplant');
  await expect(tid(page, 'workout-page-day')).toContainText('heute ·');
  await expect(tid(page, 'workout-page-sync')).toHaveCount(0, { timeout: 30_000 });
  const hers = sql(
    `select id || '|' || coalesce(copied_from_id::text, '-') || '|' ||
       (exercises -> 0 -> 'sets' -> 0 ->> 'reps') || '|' || (exercises -> 0 -> 'sets' -> 0 ->> 'weightKg')
     from public.workouts
     where member_id = '${NADJA_ID}' and group_id = '${mine}';`,
  );
  const [hersId, origin, reps, weight] = hers.split('|');
  expect(hersId).toMatch(/[0-9a-f-]{36}/);
  expect(hersId).not.toBe(hersBefore);
  expect(origin).toBe('-');
  expect([reps, weight]).toEqual(['10', '30']);

  // AC-006, AC-010: on Heute the group is one row on top with „Los“, after a tick „Weiter“.
  await page.goto(`${SPORT}/sport`);
  const now = tid(page, 'sport-today-now');
  await expect(now).toContainText(push);
  await expect(now).toContainText('Enrico (Test) + Nadja (Test)');
  await expect(now.locator(`[data-testid="workout-${mine}"]`)).toHaveCount(1);
  await expect(now.locator(`[data-testid="workout-${hersId}"]`)).toHaveCount(0);
  await expect(tid(page, `sport-today-open-${mine}`)).toContainText('Los');
  await tid(page, `sport-today-open-${mine}`).click();
  await expect(tid(page, 'workout-page')).toBeVisible();
  const ownRow = page.locator(`[data-testid^="group-row-${mine}-"]`).first();
  // Spec 0159: a long press opens the sheet of the first cell; a saved value makes the set done.
  const ownCell = ownRow.getByRole('button', { name: /Satz \d+, / }).first();
  await ownCell.click({ delay: 600 });
  await tid(page, 'set-sheet-reps').fill('8');
  await tid(page, 'set-sheet-save').click();
  await expect(tid(page, 'set-sheet')).toHaveCount(0);
  await expect(ownCell).toHaveAccessibleName(/, gemacht/);
  await page.goto(`${SPORT}/sport`);
  await expect(tid(page, `sport-today-open-${mine}`)).toContainText('Weiter');
  await expect(
    tid(page, 'sport-recent').filter({ hasText: 'Enrico (Test) + Nadja (Test)' }),
  ).toHaveCount(0);

  // AC-010: „Trainings“ shows the group once.
  await page.goto(`${SPORT}/sport/trainings`);
  await expect(
    tid(page, 'sport-trainings')
      .locator('[data-testid^="workout-"]')
      .filter({ hasText: 'Enrico (Test) + Nadja (Test)' }),
  ).toHaveCount(1);
  await expect(tid(page, `workout-${hersId}`)).toHaveCount(0);

  // AC-011: Nadja with „Nur ich“ sees „mit Enrico“ at hers.
  await nadja.page.goto(`${SPORT}/sport`);
  await choosePerson(nadja.page, NADJA_ID);
  await expect(tid(nadja.page, 'sport-today-now')).toContainText(
    'Nadja (Test) · mit Enrico (Test)',
    {
      timeout: 30_000,
    },
  );
  await choosePerson(nadja.page, 'all');

  // AC-021, AC-022: „Nächstes Mal planen“ stands at the end of the done page, not in ⋯; the plan
  // takes the one ticked set. Spec 0201, AC-020: Nadja gets her own plan, with her two sets.
  await page.goto(`${SPORT}/sport/trainings/${mine}`);
  await tid(page, 'workout-page-more').click();
  // The menu fades in: first wait for it, so neither check below passes before it is there.
  await expect(tid(page, 'workout-page-more-delete')).toBeVisible();
  await expect(tid(page, 'workout-page-more-next')).toHaveCount(0);
  await expect(async () => {
    await page.keyboard.press('Escape');
    await expect(tid(page, 'workout-page-more-delete')).toHaveCount(0, { timeout: 1_000 });
  }).toPass({ timeout: 10_000 });
  await tid(page, 'workout-page-next-time').click();
  await expect(tid(page, 'next-time-sheet')).toBeVisible();
  await tid(page, `next-time-day-${day(1)}`).click();
  // Spec 0158: a Termin of its own, so tomorrow's „Bouldern“ (AC-018 below) has no training of mine.
  await tid(page, 'next-time-entry-new').click();
  await nameNewActivity(page, 'next-time', `${PREFIX} Studio`);
  await tid(page, 'next-time-plan').click();
  await expect(page).not.toHaveURL(new RegExp(mine));
  await expect(tid(page, 'workout-page-header-subtitle')).toHaveText(
    'Enrico (Test) · mit Nadja · geplant',
  );
  const plannedSets = tid(page, 'workout-page').getByRole('button', { name: /Satz \d+, / });
  await expect(plannedSets).toHaveCount(3);
  await expect(
    page
      .locator(`[data-testid^="group-row-${idOf(page)}-"]`)
      .first()
      .getByRole('button', {
        name: /Satz \d+, /,
      }),
  ).toHaveCount(1);
  // A plan's ⋯ keeps it, the page has no button.
  await expect(tid(page, 'workout-page-next-time')).toHaveCount(0);

  // AC-018: the Termin „Bouldern“ without a Sportart preselects Bouldern.
  await page.goto(`${SPORT}/sport/kalender?tag=${day(1)}&eintrag=${ENTRY}`);
  await expect(
    page.locator('[data-testid="entry-sheet"], [data-testid="occurrence-sheet"]'),
  ).toContainText(`${PREFIX} Bouldern`, {
    timeout: 30_000,
  });
  await tid(page, 'sport-entry-action').click();
  await expect(tid(page, 'training-start-sheet')).toContainText('Training planen');
  await expect(tid(page, 'training-start-sport-bouldering')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // Closed first: its step back in the history would take the next page's place (spec 0190).
  await page.keyboard.press('Escape');
  await expect(tid(page, 'training-start-sheet')).toHaveCount(0);

  await removeLeftovers(page);
  await nadja.context.close();
});
