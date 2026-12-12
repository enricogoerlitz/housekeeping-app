import { randomUUID } from 'node:crypto';

import type { Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import {
  accessToken,
  day,
  expect,
  isPhone,
  rpc,
  SLOT_DINNER,
  supabaseFetch,
  test,
  tid,
  TODAY,
} from './helpers';
import { seedIds } from './seed-ids';

// Spec 0136 on both builds: Sport's calendar with „Nur Sport“, my training at a Termin, „Training
// eintragen“ afterwards, „Im Kalender eintragen“ on the page (since spec 0148 there is no „Fertig“
// that asks, and a training is „geplant“ or „fertig“, never „läuft“), the section „Training“ and
// „Trainings hier“ in Zuhause, and „Alle · Nur ich“. The activities, the series and the entry are
// named „Sport0136 …“ and created through the API; everything is deleted at the end, so the
// walk-through runs on a shared local database too.

const SPORT = process.env.E2E_SPORT_URL ?? `http://127.0.0.1:${E2E_SPORT_PORT}`;
const HOUSEHOLD = seedIds['hh-demo'];
const PREFIX = 'Sport0136';
const MCFIT = randomUUID();
const KINO = randomUUID();
const SERIES = randomUUID();
const KINO_ENTRY = randomUUID();
const YESTERDAY = day(-1);

/** ISO weekday, 1 = Monday. */
function isoWeekday(date: string): number {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

async function insert(token: string, table: string, row: Record<string, unknown>): Promise<void> {
  const response = await supabaseFetch(`/rest/v1/${table}`, { method: 'POST', token, body: row });
  if (!response.ok) throw new Error(`insert ${table}: ${response.status} ${await response.text()}`);
}

async function removeAll(): Promise<void> {
  const token = await accessToken('enrico');
  const filter = `or=(name.like.${PREFIX}*,series_id.eq.${SERIES})`;
  const response = await supabaseFetch(
    `/rest/v1/workouts?select=id&household_id=eq.${HOUSEHOLD}&${filter}`,
    { token },
  );
  const rows = (await response.json()) as { id: string }[];
  for (const row of rows) {
    await rpc(token, 'delete_workout', {
      p_household_id: HOUSEHOLD,
      p_id: row.id,
      p_edited_at: new Date().toISOString(),
    });
  }
  await supabaseFetch(`/rest/v1/meal_plan_entries?id=eq.${KINO_ENTRY}`, {
    method: 'DELETE',
    token,
  });
  await supabaseFetch(`/rest/v1/activity_series?id=eq.${SERIES}`, { method: 'DELETE', token });
  // Activities are deleted only through delete_activity (spec 0024).
  for (const id of [MCFIT, KINO])
    await rpc(token, 'delete_activity', { activity_id: id, today: TODAY });
}

test.beforeAll(async () => {
  const token = await accessToken('enrico');
  await insert(token, 'activities', {
    id: MCFIT,
    household_id: HOUSEHOLD,
    name: `${PREFIX} McFit`,
    name_key: 'sport0136 mcfit',
    remembered: true,
    sport_keys: ['strength'],
  });
  await insert(token, 'activities', {
    id: KINO,
    household_id: HOUSEHOLD,
    name: `${PREFIX} Kino`,
    name_key: 'sport0136 kino',
    remembered: true,
  });
  // A Termin today and yesterday, at 18:00.
  await insert(token, 'activity_series', {
    id: SERIES,
    household_id: HOUSEHOLD,
    activity_id: MCFIT,
    rule: { type: 'weekly', every: 1, weekdays: [isoWeekday(YESTERDAY), isoWeekday(TODAY)] },
    starts_on: day(-14),
    slot_id: SLOT_DINNER,
    starts_at: '18:00',
  });
  await insert(token, 'meal_plan_entries', {
    id: KINO_ENTRY,
    household_id: HOUSEHOLD,
    date: TODAY,
    slot_id: SLOT_DINNER,
    kind: 'activity',
    activity_id: KINO,
    starts_at: '20:00',
  });
});

test.afterAll(removeAll);

async function signIn(page: Page, origin: string, start: string): Promise<void> {
  await page.goto(`${origin}/`);
  await tid(page, 'login-dev-enrico').click();
  await expect(tid(page, start)).toBeVisible({ timeout: 60_000 });
}

const termin = (on: string) => `${SPORT}/sport/kalender?serie=${SERIES}&termin=${on}`;

/** Spec 0148: a training is done by content; a typed set (today) ticks itself. */
async function makeDone(page: Page): Promise<void> {
  await tid(page, 'training-add-exercise').click();
  await tid(page, 'exercise-picker-search-input').fill('Bankdrücken');
  await tid(page, 'exercise-picker').getByText('Bankdrücken', { exact: true }).first().click();
  await tid(page, 'exercise-picker-add').click();
  const sets = page.locator('[data-testid^="sets-"]:visible').first();
  await sets.locator('[data-testid^="set-add-"]').click();
  // Spec 0159: „+“ opens the sheet; saving a set of today makes it done, its name says „gemacht“.
  await tid(page, 'set-sheet-reps').fill('8');
  await tid(page, 'set-sheet-save').click();
  await expect(tid(page, 'set-sheet')).toHaveCount(0);
  await expect(sets.getByRole('button', { name: /Satz \d+, gemacht/ }).first()).toBeVisible();
}

// AC-011 to AC-014, AC-016, AC-018, AC-021, AC-022, AC-026 and AC-028 (Sport's own calendar, its
// window, „Im Kalender eintragen“): replaced by spec 0158, see rundgang-sport-0158.spec.ts.
test("AC-023, AC-024: „Training eintragen“ at yesterday's Termin, nothing ahead", async ({
  page,
}) => {
  await signIn(page, SPORT, 'sport-today');
  await page.goto(termin(YESTERDAY));
  await expect(tid(page, 'sport-entry-action')).toHaveText(/Training eintragen/);
  await tid(page, 'sport-entry-action').click();
  // Spec 0150: the action opens the start sheet on that day (head button „Eintragen“), then the
  // training page; there is no create form with Dauer any more.
  await expect(tid(page, 'training-start-sheet')).toBeVisible();
  // Spec 0150: „Leer“ stands under „Womit“ only when there is something else to choose (a training
  // of yesterday from another walk-through on a shared database would be opened).
  if (await tid(page, 'training-start-empty').isVisible())
    await tid(page, 'training-start-empty').click();
  await expect(tid(page, 'training-start')).toContainText('Eintragen');
  await tid(page, 'training-start-name').fill(`${PREFIX} Gestern`);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'workout-page')).toBeVisible();
  await makeDone(page);
  await page.goto(termin(YESTERDAY));
  await expect(tid(page, 'sport-entry-trainings')).toContainText(`${PREFIX} Gestern · fertig`);
  // AC-024: next week's Termin has neither; since spec 0140 (Entscheidung 11) it plans.
  await page.goto(termin(day(7)));
  await expect(
    page.locator('[data-testid="entry-sheet"], [data-testid="occurrence-sheet"]'),
  ).toBeVisible();
  await expect(tid(page, 'sport-entry-action')).toHaveText(/Training planen/);
});

test('AC-019, AC-020, AC-030, AC-031: „Training“ and „Trainings hier“ in Zuhause', async ({
  page,
}) => {
  // My done training at today's Termin, started in Sport from the Termin's window (spec 0158,
  // REQ-004; it was made by the walk-through of Sport's own calendar, gone with spec 0158).
  await signIn(page, SPORT, 'sport-today');
  await page.goto(termin(TODAY));
  await expect(tid(page, 'sport-entry-action')).toHaveText(/Mein Training starten/);
  await tid(page, 'sport-entry-action').click();
  await expect(tid(page, 'training-start-sheet')).toBeVisible();
  if (await tid(page, 'training-start-empty').isVisible())
    await tid(page, 'training-start-empty').click();
  await tid(page, 'training-start-name').fill(`${PREFIX} Termin`);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'workout-page')).toBeVisible();
  await makeDone(page);
  await expect(tid(page, 'workout-page-sync')).toHaveCount(0, { timeout: 30_000 });

  await signIn(page, '', 'today-screen');
  await page.goto(`/kalender?serie=${SERIES}&termin=${TODAY}`);
  await expect(tid(page, 'occurrence-sheet')).toBeVisible();
  await expect(tid(page, 'entry-training-action')).toHaveText(/Mein Training öffnen/);
  await expect(tid(page, 'entry-trainings')).toContainText(`${PREFIX} Termin · fertig`);
  // AC-020: no Sportart, no section.
  await page.goto(`/kalender?eintrag=${KINO_ENTRY}`);
  await expect(tid(page, 'entry-sheet')).toBeVisible();
  await expect(tid(page, 'entry-training-action')).toHaveCount(0);
  await expect(tid(page, 'entry-trainings')).toHaveCount(0);
  await expect(tid(page, 'entry-trainings-empty')).toHaveCount(0);
  // AC-030: newest first (today's before yesterday's).
  await page.goto(`/aktivitaet/${MCFIT}`);
  const rows = tid(page, 'activity-trainings').locator('[data-testid^="workout-"]');
  await expect(rows.first()).toContainText(`${PREFIX} Termin`);
  await expect(tid(page, 'activity-trainings')).toContainText(`${PREFIX} Gestern`);
  // AC-031: without a Sportart there is no „Trainings hier“.
  await page.goto(`/aktivitaet/${KINO}`);
  await expect(page.getByText(`${PREFIX} Kino`).first()).toBeVisible();
  await expect(tid(page, 'activity-trainings')).toHaveCount(0);
});

test('AC-017, AC-024: a gone Termin, „starten“ plans ahead and does nothing without a Sportart', async ({
  page,
}) => {
  await signIn(page, SPORT, 'sport-today');
  // AC-017: an entry that does not exist closes with a word (spec 0158: Zuhause's calendar, which
  // says so for an unknown `eintrag`).
  await page.goto(`${SPORT}/sport/kalender?eintrag=${randomUUID()}`);
  await expect(page.getByText('Diesen Eintrag gibt es nicht mehr')).toBeVisible();
  await expect(
    page.locator('[data-testid="entry-sheet"], [data-testid="occurrence-sheet"]'),
  ).toHaveCount(0);
  // `starten=1` ahead of time plans there (spec 0140, Entscheidung 11), it starts nothing.
  // Spec 0150: that is the start sheet on the future day, its head button reads „Planen“.
  await page.goto(`${SPORT}/sport/kalender?serie=${SERIES}&termin=${day(7)}&starten=1`);
  await expect(tid(page, 'training-start-sheet')).toBeVisible();
  await expect(tid(page, 'training-start')).toContainText('Planen');
  // At an entry without a Sportart it opens only the window.
  await page.goto(`${SPORT}/sport/kalender?tag=${TODAY}&eintrag=${KINO_ENTRY}&starten=1`);
  await expect(
    page.locator('[data-testid="entry-sheet"], [data-testid="occurrence-sheet"]'),
  ).toBeVisible();
  await expect(tid(page, 'training-start-sheet')).toHaveCount(0);
});

/** The person filter: the menu „Alle ▾“ on phones, the chips on wider screens (spec 0137). */
async function choosePeople(page: Page, value: string): Promise<void> {
  if (isPhone(page)) await tid(page, 'sport-person-filter').click();
  await tid(page, `sport-person-filter-${value}`).click();
}

async function expectPeople(page: Page, value: string, label: string): Promise<void> {
  if (isPhone(page)) {
    await expect(tid(page, 'sport-person-filter')).toContainText(label);
  } else {
    await expect(tid(page, `sport-person-filter-${value}`)).toHaveAttribute('aria-checked', 'true');
  }
}

test('AC-032: „Nur ich“ (the filter of spec 0137) stays after reloading', async ({ page }) => {
  const me = seedIds['m-enrico'];
  await signIn(page, SPORT, 'sport-today');
  await page.goto(`${SPORT}/sport/trainings`);
  await choosePeople(page, me);
  await expectPeople(page, me, 'Nur ich');
  // Spec 0155, AC-011: my half of a shared training says „mit Nadja (Test)“; no row is hers.
  await expect(tid(page, 'sport-trainings')).not.toContainText(/(?<!mit )Nadja \(Test\) ·/);
  await page.reload();
  await expectPeople(page, me, 'Nur ich');
  // Spec 0158, Entscheidung 4: the calendar has no person filter; the activity keeps it.
  await page.goto(`${SPORT}/sport/kalender`);
  await expect(tid(page, 'calendar-screen')).toBeVisible({ timeout: 60_000 });
  await expect(tid(page, 'sport-person-filter')).toHaveCount(0);
  await page.goto(`${SPORT}/sport/kalender/aktivitaet/${MCFIT}`);
  await expectPeople(page, me, 'Nur ich');
  await choosePeople(page, 'all');
  await expectPeople(page, 'all', 'Alle');
});
