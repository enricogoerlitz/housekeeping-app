import { randomUUID } from 'node:crypto';

import { addDays, formatShortDate } from '@housekeeping/core';
import type { Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import { expect, isPhone, setNetwork, sql, test, tid, TODAY } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0141 „Sport: eigene Glocke“ on the Sport build and Zuhause. The rows of this file carry the
// prefix „Sport0141“ or their own ids and go again afterwards, acknowledgements of its goals too, so
// it runs on a shared local database. E2E_SPORT_URL points it at another Sport server (self-test).

const SPORT = process.env.E2E_SPORT_URL ?? `http://127.0.0.1:${E2E_SPORT_PORT}`;
const PREFIX = 'Sport0141';
const ENRICO = seedIds['m-enrico'];
const HOUSEHOLD = seedIds['hh-demo'];
const WEIGHT_ID = randomUUID();
const BENCH_ID = randomUUID();
const REACHED_ID = randomUUID();
const ENDING_ID = randomUUID();
const ENDS_ON = addDays(TODAY, 3);
const OFFLINE = 'Offline – zum Bearbeiten brauchst du Netz';

function removeData(): void {
  sql(
    `delete from public.sport_goals where id in ('${REACHED_ID}', '${ENDING_ID}');
     delete from public.workouts where household_id = '${HOUSEHOLD}' and name like '${PREFIX}%';
     delete from public.weight_entries where id = '${WEIGHT_ID}'
       or (household_id = '${HOUSEHOLD}' and member_id = '${ENRICO}' and measured_on = '${TODAY}'
           and weight_kg = 79.5);
     update public.notification_settings
       set acknowledged_notices = array(
         select k from unnest(acknowledged_notices) k
         where k not like '%${REACHED_ID}%' and k not like '%${ENDING_ID}%'
           and k <> 'weight:${TODAY.slice(0, 7)}:' || to_char(
             (date_trunc('month', date '${TODAY}') + interval '1 month - 1 day')::date, 'YYYY-MM-DD'))
       where member_id = '${ENRICO}';`,
  );
}

/**
 * Enrico weighed 40 days ago; he reached „Sport0141 Bankdrücken 90 kg“ yesterday; „Sport0141
 * Kniebeuge 100 kg“ ends in three days.
 */
function insertData(): void {
  const exercises = [
    {
      id: randomUUID(),
      exerciseId: BENCH_ID,
      name: `${PREFIX} Bankdrücken`,
      logType: 'weight_reps',
      sets: [{ id: randomUUID(), reps: 3, weightKg: 90, doneAt: `${TODAY}T08:00:00.000Z` }],
    },
  ];
  sql(
    `insert into public.weight_entries (id, household_id, member_id, measured_on, weight_kg)
       values ('${WEIGHT_ID}', '${HOUSEHOLD}', '${ENRICO}', '${addDays(TODAY, -40)}', 80);
     insert into public.workouts
       (household_id, member_id, sport_key, name, date, duration_s, exercises, edited_at)
       values ('${HOUSEHOLD}', '${ENRICO}', 'strength', '${PREFIX} 1', '${addDays(TODAY, -1)}', 2700,
         '${JSON.stringify(exercises)}'::jsonb, '${addDays(TODAY, -1)}T10:00:00Z');
     insert into public.sport_goals
       (id, household_id, member_id, kind, metric, exercise_id, exercise_name, target, starts_on, ends_on)
     values
       ('${REACHED_ID}', '${HOUSEHOLD}', '${ENRICO}', 'performance', 'weight', '${BENCH_ID}',
        '${PREFIX} Bankdrücken', 90, '${addDays(TODAY, -10)}', '${addDays(TODAY, 60)}'),
       ('${ENDING_ID}', '${HOUSEHOLD}', '${ENRICO}', 'performance', 'weight', '${randomUUID()}',
        '${PREFIX} Kniebeuge', 100, '${addDays(TODAY, -40)}', '${ENDS_ON}');`,
  );
}

async function signIn(page: Page): Promise<void> {
  await page.goto(`${SPORT}/`);
  await tid(page, 'login-dev-enrico').click();
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 30_000 });
}

async function openBell(page: Page): Promise<void> {
  await tid(page, 'notices-bell').click();
  await expect(tid(page, 'notices-sheet')).toBeVisible();
}

const sheet = (page: Page) => tid(page, 'notices-sheet');

test.describe.configure({ mode: 'serial' });
test.beforeAll(removeData);
test.afterAll(removeData);

test('AC-001, AC-002: without anything due, the bell is quiet', async ({ page }) => {
  await signIn(page);
  if (isPhone(page)) {
    // AC-002: on phones only the avatar.
    await expect(tid(page, 'sport-today').getByTestId('profile-button')).toBeVisible();
    await expect(tid(page, 'notices-bell')).toHaveCount(0);
    return;
  }
  // AC-001: on wider screens the bell beside the person, with nothing in it.
  await expect(tid(page, 'notices-badge')).toHaveCount(0);
  await openBell(page);
  await expect(tid(page, 'notices-empty')).toContainText('Gerade steht nichts an.');
});

test('AC-003, AC-006, AC-009, AC-014: Sport’s notices at its bell', async ({ page }) => {
  insertData();
  await signIn(page);
  await expect(tid(page, 'notices-badge')).toHaveText('3');
  await expect(tid(page, 'notices-bell')).toHaveAccessibleName('Mitteilungen, 3 offen');
  await openBell(page);
  await expect(tid(page, 'notice-weight')).toContainText('Gewicht nachtragen?');
  await expect(tid(page, 'notice-weight')).toContainText('Zuletzt 80 kg');
  await expect(tid(page, 'notice-goalReached')).toContainText(
    `${PREFIX} Bankdrücken 90 kg bis ${formatShortDate(addDays(TODAY, 60))}`,
  );
  await expect(tid(page, 'notice-goalReached')).toContainText(
    `Erreicht am ${formatShortDate(addDays(TODAY, -1))}`,
  );
  await expect(tid(page, 'notice-goalEnding')).toContainText(
    `Läuft bald ab · noch kein Wert · bis ${formatShortDate(ENDS_ON)}`,
  );
});

test('AC-007: Zuhause’s bell has no weight', async ({ page }) => {
  await page.goto('/');
  await tid(page, 'login-dev-enrico').click();
  await expect(tid(page, 'today-screen')).toBeVisible({ timeout: 30_000 });
  if (await tid(page, 'notices-bell').isVisible()) {
    await tid(page, 'notices-bell').click();
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page)).not.toContainText('Gewicht nachtragen?');
    await expect(sheet(page)).not.toContainText(PREFIX);
  }
});

test('AC-020: offline the notices stay, acknowledging waits for the network', async ({
  page,
  context,
}) => {
  await signIn(page);
  await setNetwork(context, false);
  await openBell(page);
  await expect(tid(page, 'notice-weight')).toBeVisible();
  await expect(tid(page, 'notices-offline-hint')).toContainText(OFFLINE);
  await expect(tid(page, 'notices-ack-all')).toBeDisabled();
  await expect(
    tid(page, 'notice-weight').getByRole('button', { name: /^Bestätigen/ }),
  ).toBeDisabled();
  await setNetwork(context, true);
});

test('AC-017: acknowledged in Sport, it stays away', async ({ page }) => {
  await signIn(page);
  await openBell(page);
  await tid(page, 'notice-goalEnding')
    .getByRole('button', { name: /^Bestätigen/ })
    .click();
  await expect(tid(page, 'notice-goalEnding')).toHaveCount(0);
  await page.reload();
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 30_000 });
  await expect(tid(page, 'notices-badge')).toHaveText('2');
  await openBell(page);
  await expect(tid(page, 'notice-weight')).toBeVisible();
  await expect(tid(page, 'notice-goalEnding')).toHaveCount(0);
});

test('AC-013: a goal notice opens „Ziele“', async ({ page }) => {
  await signIn(page);
  await openBell(page);
  await tid(page, 'notice-goalReached').getByRole('button').first().click();
  await expect(tid(page, 'sport-goals')).toBeVisible();
  await expect(sheet(page)).toHaveCount(0);
});

test('AC-008: „Gewicht nachtragen?“ opens the input and goes once weighed', async ({ page }) => {
  await signIn(page);
  await openBell(page);
  await tid(page, 'notice-weight').getByRole('button').first().click();
  await expect(tid(page, 'notice-weight-sheet')).toBeVisible();
  await tid(page, 'weight-kg').fill('79,5');
  await tid(page, 'weight-save').click();
  await expect(tid(page, 'notice-weight-sheet')).toHaveCount(0);
  await expect(tid(page, 'notices-badge')).toHaveText('1');
  await openBell(page);
  await expect(tid(page, 'notice-weight')).toHaveCount(0);
});
