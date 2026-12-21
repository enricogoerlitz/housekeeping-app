import type { Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import { day, expect, isPhone, setNetwork, sql, test, tid } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0133 „Körperdaten und Gewicht“ on the Sport build, and „Gewicht nachtragen?“ behind the bell
// of Sport (spec 0141). The demo household has no body data; this file creates Enrico's and removes all of the
// household's again, so it runs on a shared local database too. E2E_SPORT_URL points it at another
// Sport server (the self-test of the spec).

const SPORT = process.env.E2E_SPORT_URL ?? `http://127.0.0.1:${E2E_SPORT_PORT}`;
const ENRICO = seedIds['m-enrico'];
const HOUSEHOLD = seedIds['hh-demo'];
const OFFLINE = 'Offline – zum Bearbeiten brauchst du Netz';

function removeBodyData(): void {
  sql(
    `delete from public.weight_entries where household_id = '${HOUSEHOLD}';
     delete from public.body_profiles where household_id = '${HOUSEHOLD}';`,
  );
}

async function signIn(page: Page, who: 'enrico' | 'nadja'): Promise<void> {
  await page.goto(`${SPORT}/`);
  await tid(page, `login-dev-${who}`).click();
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 30_000 });
}

async function openBody(page: Page): Promise<void> {
  // Spec 0152, REQ-002: „Körper“ is a tab of „Fortschritt“.
  await page.goto(`${SPORT}/sport/fortschritt?reiter=koerper`);
  await expect(tid(page, 'sport-body')).toBeVisible({ timeout: 30_000 });
}

/** „Gewicht eintragen“: only in the header (spec 0152, REQ-002), a „+“ on phones. */
function addButton(page: Page) {
  return tid(page, 'body-add-weight');
}

function entryRow(page: Page, text: string) {
  return tid(page, 'sport-body')
    .getByTestId(/^body-weight-[0-9a-f]{8}-/)
    .filter({ hasText: text })
    .first();
}

test.describe.configure({ mode: 'serial' });
test.beforeAll(removeBodyData);
test.afterAll(removeBodyData);

test('AC-021, AC-022: „Gewicht nachtragen?“ behind the bell opens the input', async ({ page }) => {
  // The last entry 40 days ago: last month and more than 28 days back.
  sql(
    `insert into public.weight_entries (household_id, member_id, measured_on, weight_kg)
     values ('${HOUSEHOLD}', '${ENRICO}', '${day(-40)}', 80);`,
  );
  await signIn(page, 'enrico');
  await tid(page, 'notices-bell').click();
  const notice = tid(page, 'notices-sheet').getByText('Gewicht nachtragen?');
  await expect(notice).toBeVisible();
  await expect(tid(page, 'notices-sheet')).toContainText('Zuletzt 80 kg');
  await notice.click();
  await expect(tid(page, 'notice-weight-sheet')).toBeVisible();
  await tid(page, 'weight-kg').fill('79,5');
  await tid(page, 'weight-save').click();
  await expect(tid(page, 'notice-weight-sheet')).toHaveCount(0);
  // AC-022: weighed this month, the bell is quiet about it.
  if (await tid(page, 'notices-bell').isVisible()) {
    await tid(page, 'notices-bell').click();
    await expect(tid(page, 'notices-sheet')).not.toContainText('Gewicht nachtragen?');
  }
});

test('AC-009 to AC-012, AC-015: weight on „Körper“, changed and deleted with „Rückgängig“', async ({
  page,
}) => {
  await signIn(page, 'enrico');
  await openBody(page);
  await expect(tid(page, 'body-weight-last')).toHaveText('79,5 kg');
  await expect(tid(page, 'body-weight-change')).toHaveText(/^heute · −0,5 kg seit /);
  await expect(tid(page, 'body-weight-line')).toBeVisible();

  // AC-012: out of range → the field says what is allowed, no saving.
  await addButton(page).click();
  await expect(tid(page, 'weight-sheet')).toBeVisible();
  await expect(tid(page, 'weight-save')).toBeDisabled();
  await tid(page, 'weight-kg').fill('301');
  await expect(tid(page, 'weight-sheet')).toContainText('Zwischen 20 und 300 kg');
  await expect(tid(page, 'weight-save')).toBeDisabled();
  await tid(page, 'weight-kg').fill('82,45');
  await expect(tid(page, 'weight-sheet')).toContainText('Höchstens eine Nachkommastelle');
  await tid(page, 'weight-kg').fill('78,9');
  await tid(page, 'weight-fat').fill('70');
  await expect(tid(page, 'weight-sheet')).toContainText('Zwischen 3 und 60 %');
  await expect(tid(page, 'weight-save')).toBeDisabled();
  // AC-009
  await tid(page, 'weight-fat').fill('18');
  await tid(page, 'weight-save').click();
  await expect(tid(page, 'weight-sheet')).toHaveCount(0);
  await expect(tid(page, 'body-weight-last')).toHaveText('78,9 kg');
  await expect(entryRow(page, '78,9 kg · 18 % Körperfett')).toBeVisible();

  // AC-010
  await entryRow(page, '78,9 kg').click();
  await tid(page, 'weight-kg').fill('78,4');
  await tid(page, 'weight-save').click();
  await expect(tid(page, 'weight-sheet')).toHaveCount(0);
  await expect(tid(page, 'body-weight-last')).toHaveText('78,4 kg');
  // Spec 0170, AC-016: the toast comes once the window is gone; wait for it, or it would replace
  // the one of the deletion below.
  await expect(tid(page, 'toast-message')).toContainText('Gewicht gespeichert');

  // AC-011
  await entryRow(page, '78,4 kg').click();
  await tid(page, 'weight-delete').click();
  await expect(tid(page, 'body-weight-last')).toHaveText('79,5 kg');
  await expect(tid(page, 'toast-message')).toContainText('Gewicht gelöscht');
  await page.getByText('Rückgängig').click();
  await expect(tid(page, 'body-weight-last')).toHaveText('78,4 kg');
});

test('AC-001, AC-004, AC-006: the own Körperdaten with an estimated max pulse', async ({
  page,
}) => {
  await signIn(page, 'enrico');
  await openBody(page);
  await expect(tid(page, 'body-profile')).toContainText('Noch keine Körperdaten');
  await tid(page, 'body-profile-edit').click();
  await expect(tid(page, 'body-profile-sheet')).toBeVisible();
  await tid(page, 'body-height').fill('90');
  await expect(tid(page, 'body-profile-sheet')).toContainText('Zwischen 100 und 250 cm');
  await expect(tid(page, 'body-profile-save')).toBeDisabled();
  await tid(page, 'body-height').fill('181,5');
  await tid(page, 'body-birth-year').fill('1993');
  await tid(page, 'body-sex-male').click();
  await tid(page, 'body-experience-intermediate').click();
  await tid(page, 'body-profile-save').click();
  await expect(tid(page, 'body-profile-sheet')).toHaveCount(0);
  await expect(tid(page, 'body-profile')).toContainText(
    '181,5 cm · Jahrgang 1993 · männlich · Fortgeschritten',
  );
  await expect(tid(page, 'body-profile')).toContainText(/Maximalpuls ≈ \d+ \(geschätzt\)/);
});

test('AC-017, AC-018, AC-013: Nadja sees Enrico read-only and her own empty page', async ({
  page,
}) => {
  await signIn(page, 'nadja');
  await openBody(page);
  // AC-017: Nadja has no weight yet.
  await expect(tid(page, 'body-weight-empty')).toContainText('Noch kein Gewicht');
  // Spec 0152, AC-006: one „Gewicht eintragen“, in the head, not again in the empty state.
  await expect(tid(page, 'body-add-weight')).toHaveCount(1);
  await expect(tid(page, 'body-add-weight-inline')).toHaveCount(0);

  // AC-018
  await tid(page, `body-person-${ENRICO}`).click();
  await expect(tid(page, 'body-weight-last')).toHaveText('78,4 kg');
  await expect(tid(page, 'body-profile')).toContainText('181,5 cm');
  await expect(tid(page, 'body-profile-edit')).toHaveCount(0);
  await expect(tid(page, 'body-add-weight')).toHaveCount(0);
  await expect(tid(page, 'body-add-weight-inline')).toHaveCount(0);

  // AC-013
  await entryRow(page, '78,4 kg').click();
  await expect(tid(page, 'weight-read-only')).toBeVisible();
  await expect(tid(page, 'weight-save')).toHaveCount(0);
  await expect(tid(page, 'weight-delete')).toHaveCount(0);
});

test('AC-005, AC-014, AC-028: offline everything reads, nothing writes', async ({
  page,
  context,
}) => {
  await signIn(page, 'enrico');
  await openBody(page);
  await setNetwork(context, false);
  await expect(tid(page, 'body-offline')).toHaveText(OFFLINE);
  await expect(tid(page, 'body-weight-last')).toHaveText('78,4 kg');
  await expect(tid(page, 'body-profile')).toContainText('181,5 cm');
  await expect(addButton(page)).toBeDisabled();
  await expect(tid(page, 'body-profile-edit')).toBeDisabled();
  await setNetwork(context, true);
});

test('AC-027, AC-028, AC-020: the reminder switch and the way to „Körper“ on phones', async ({
  page,
  context,
}) => {
  await signIn(page, 'enrico');
  await tid(page, 'profile-button').click();
  await expect(page).toHaveURL(new RegExp('/sport/einstellungen'));
  if (!isPhone(page)) {
    // Spec 0152, REQ-006: the section „Erinnerung“.
    await tid(page, 'settings-nav-reminder').click();
  }
  const reminder = tid(page, 'settings-weight-reminder');
  await expect(reminder).toBeVisible();

  // AC-028
  await setNetwork(context, false);
  await expect(tid(page, 'settings-weight-reminder-offline')).toHaveText(OFFLINE);
  await setNetwork(context, true);
  await expect(tid(page, 'settings-weight-reminder-offline')).toHaveCount(0);

  // AC-027
  const stored = () =>
    sql(`select weight_reminder from public.body_profiles where member_id = '${ENRICO}';`);
  await reminder.click();
  await expect.poll(stored).toBe('f');
  await reminder.click();
  await expect.poll(stored).toBe('t');

  // Spec 0152, REQ-006 (replaces AC-020): no way to „Körper“ in the settings any more.
  await expect(tid(page, 'settings-sport-koerper')).toHaveCount(0);
});

// Spec 0152, REQ-002 (replaces AC-019): „Körper“ is a tab of „Fortschritt“, marked there.
test('0152 AC-005: „Körper“ as a tab of „Fortschritt“', async ({ page }) => {
  await signIn(page, 'enrico');
  await page.goto(`${SPORT}/sport/fortschritt`);
  await tid(page, 'sport-progress-tab-koerper').click();
  await expect(tid(page, 'sport-body')).toBeVisible();
  await expect(tid(page, 'sport-progress-tab-koerper')).toHaveAttribute('aria-selected', 'true');
});
