import { randomUUID } from 'node:crypto';

import type { Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import {
  accessToken,
  day,
  expect,
  isPhone,
  rpc,
  setNetwork,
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
  const reps = sets.locator('[data-testid^="set-"][data-testid$="-reps"]').first();
  // „+ Satz“ may take the last time's value over; an unchanged value ticks nothing (AC-032).
  await reps.fill((await reps.inputValue()) === '8' ? '9' : '8');
  await reps.blur();
  await expect(sets.locator('[data-testid^="set-check-"]').first()).toHaveAttribute(
    'aria-checked',
    'true',
  );
}

test("AC-011 to AC-014, AC-016, AC-018, AC-021, AC-022, AC-026: Sport's calendar and my training at the Termin", async ({
  page,
}) => {
  await signIn(page, SPORT, 'sport-today');
  await page.goto(`${SPORT}/sport/kalender`);
  // Spec 0150: Sport's calendar is its own page (`sport-calendar`), not Zuhause's calendar.
  await expect(tid(page, 'sport-calendar')).toBeVisible({ timeout: 60_000 });
  const mcfit = tid(page, `sport-calendar-entry-${SERIES}:${TODAY}`).first();
  // AC-011: only sport.
  await expect(mcfit).toBeVisible();
  await expect(tid(page, `sport-calendar-entry-${KINO_ENTRY}`)).toHaveCount(0);
  // AC-013: nothing of Zuhause.
  await expect(page.locator('[data-testid^="add-"]')).toHaveCount(0);
  await expect(tid(page, 'household-row')).toHaveCount(0);
  await expect(tid(page, 'plan-to-list')).toHaveCount(0);
  await expect(tid(page, 'planned-later')).toHaveCount(0);
  // Spec 0150: no „Nur Sport“ switch any more; an entry without a Sportart is not in Sport's
  // calendar, its address still opens the window with only „In Zuhause bearbeiten“.
  await expect(tid(page, 'sport-calendar-only-sport')).toHaveCount(0);
  await page.goto(`${SPORT}/sport/kalender?tag=${TODAY}&eintrag=${KINO_ENTRY}`);
  await expect(tid(page, 'sport-entry-sheet')).toBeVisible();
  await expect(tid(page, 'sport-entry-home')).toBeVisible();
  await expect(tid(page, 'sport-entry-trainings-empty')).toHaveCount(0);
  await expect(tid(page, 'sport-entry-action')).toHaveCount(0);

  // AC-018, AC-021: start at today's Termin.
  await page.goto(termin(TODAY));
  // Spec 0150: a shared database may hold another agent's plan of today (it hangs at the Termin),
  // so only this walk-through's own trainings are asserted absent.
  await expect(tid(page, 'sport-entry-sheet')).toBeVisible();
  await expect(
    page.locator('[data-testid^="entry-training-"]').filter({ hasText: PREFIX }),
  ).toHaveCount(0);
  await expect(tid(page, 'sport-entry-action')).toHaveText(/Mein Training starten/);
  // AC-019: the address Zuhause's „Mein Training starten“ opens (`starten=1`) shows the sheet.
  await page.goto(`${termin(TODAY)}&tag=${TODAY}&starten=1`);
  await expect(tid(page, 'training-start-sheet')).toBeVisible();
  // Spec 0150: „Womit“ preselects the day's plan (no Name field then); „Leer“ starts blank.
  // Spec 0150: „Leer“ stands under „Womit“ only when there is something else to choose.
  if (await tid(page, 'training-start-empty').isVisible())
    await tid(page, 'training-start-empty').click();
  await tid(page, 'training-start-name').fill(`${PREFIX} Termin`);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'workout-page')).toBeVisible();

  // AC-016: the training stands at the Termin; AC-014: the dumbbell.
  await page.goto(termin(TODAY));
  // Spec 0155, REQ-001: today without a tick it is „heute“, not „geplant“.
  await expect(tid(page, 'sport-entry-trainings')).toContainText(
    `Enrico (Test) · ${PREFIX} Termin · heute`,
  );
  // Nothing ticked yet: the action is labelled as starting my training.
  await expect(tid(page, 'sport-entry-action')).toHaveText(/Mein Training starten/);
  await page.goto(`${SPORT}/sport/kalender`);
  // Spec 0150: the calendar lists trainings by their own id, beside the Termin.
  await expect(
    page
      .locator('[data-testid^="sport-calendar-training-"]')
      .filter({ hasText: `${PREFIX} Termin` })
      .first(),
  ).toBeVisible();

  // AC-022: done by content, then „Noch ein Training“; a Termin's training asks nothing.
  await page.goto(termin(TODAY));
  await tid(page, 'sport-entry-action').click();
  await expect(tid(page, 'workout-page')).toBeVisible();
  await makeDone(page);
  await expect(tid(page, 'workout-calendar')).toContainText(`Kalender: ${PREFIX} McFit`);
  await expect(tid(page, 'workout-calendar-sheet')).toHaveCount(0);
  await page.goto(termin(TODAY));
  await expect(tid(page, 'sport-entry-trainings')).toContainText(`${PREFIX} Termin · fertig`);
  await expect(tid(page, 'sport-entry-another')).toBeVisible();

  // AC-026: a training without a Termin is hung at the Termin of its day with „Im Kalender eintragen“.
  await page.goto(`${SPORT}/sport`);
  await expect(tid(page, 'sport-today')).toBeVisible();
  await page.goto(`${SPORT}/sport/trainings`);
  await expect(tid(page, 'sport-trainings')).toBeVisible();
  await tid(page, isPhone(page) ? 'tab-starten' : 'sport-trainings-add').click();
  await tid(page, 'training-start-sport-strength').click();
  // Spec 0150: „Leer“ stands under „Womit“ only when there is something else to choose.
  if (await tid(page, 'training-start-empty').isVisible())
    await tid(page, 'training-start-empty').click();
  // Spec 0150 (REQ-004): today's McFit is preselected for Krafttraining; „Ohne Termin“ keeps it free.
  await tid(page, 'training-start-entry-none').click();
  await tid(page, 'training-start-name').fill(`${PREFIX} Frei`);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'workout-page')).toBeVisible();
  await makeDone(page);
  await tid(page, 'workout-calendar-add').click();
  await expect(tid(page, 'workout-calendar-sheet')).toBeVisible();
  await tid(page, `workout-calendar-attach-${SERIES}:${TODAY}`).click();
  await expect(tid(page, 'workout-calendar')).toContainText(`Kalender: ${PREFIX} McFit`);
});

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
  await expect(tid(page, 'sport-entry-sheet')).toBeVisible();
  await expect(tid(page, 'sport-entry-action')).toHaveText(/Training planen/);
});

test('AC-019, AC-020, AC-030, AC-031: „Training“ and „Trainings hier“ in Zuhause', async ({
  page,
}) => {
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
  // AC-030: newest first.
  await page.goto(`/aktivitaet/${MCFIT}`);
  const rows = tid(page, 'activity-trainings').locator('[data-testid^="workout-"]');
  await expect(rows.first()).toContainText(`${PREFIX} Frei`);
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
  // AC-017: a Termin of a series that does not exist closes with a word.
  await page.goto(`${SPORT}/sport/kalender?serie=${randomUUID()}&termin=${TODAY}`);
  await expect(page.getByText('Diesen Eintrag gibt es nicht mehr')).toBeVisible();
  await expect(tid(page, 'sport-entry-sheet')).toHaveCount(0);
  // `starten=1` ahead of time plans there (spec 0140, Entscheidung 11), it starts nothing.
  // Spec 0150: that is the start sheet on the future day, its head button reads „Planen“.
  await page.goto(`${SPORT}/sport/kalender?serie=${SERIES}&termin=${day(7)}&starten=1`);
  await expect(tid(page, 'training-start-sheet')).toBeVisible();
  await expect(tid(page, 'training-start')).toContainText('Planen');
  // At an entry without a Sportart it opens only the window.
  await page.goto(`${SPORT}/sport/kalender?tag=${TODAY}&eintrag=${KINO_ENTRY}&starten=1`);
  await expect(tid(page, 'sport-entry-sheet')).toBeVisible();
  await expect(tid(page, 'training-start-sheet')).toHaveCount(0);
});

test('AC-028: offline the question offers only hanging it at a Termin', async ({
  page,
  context,
}) => {
  const id = randomUUID();
  await rpc(await accessToken('enrico'), 'save_workout', {
    p_household_id: HOUSEHOLD,
    p_workout: {
      id,
      household_id: HOUSEHOLD,
      member_id: seedIds['m-enrico'],
      sport_key: 'strength',
      name: `${PREFIX} Offline`,
      date: TODAY,
      status: 'done',
      duration_s: 1800,
      note: null,
      capture: null,
      exercises: [],
      edited_at: new Date().toISOString(),
    },
    p_restore: false,
  });
  await signIn(page, SPORT, 'sport-today');
  await page.goto(`${SPORT}/sport/trainings/${id}`);
  await expect(tid(page, 'workout-calendar-add')).toBeVisible({ timeout: 30_000 });
  await setNetwork(context, false);
  await tid(page, 'workout-calendar-add').click();
  await expect(tid(page, 'workout-calendar-offline')).toHaveText(
    'Offline – zum Eintragen brauchst du Netz',
  );
  await expect(tid(page, `workout-calendar-new-${MCFIT}`)).toBeDisabled();
  await expect(tid(page, `workout-calendar-attach-${SERIES}:${TODAY}`)).toBeEnabled();
  await setNetwork(context, true);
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
  await page.goto(`${SPORT}/sport/kalender`);
  await expectPeople(page, me, 'Nur ich');
  await choosePeople(page, 'all');
  await expectPeople(page, 'all', 'Alle');
});
