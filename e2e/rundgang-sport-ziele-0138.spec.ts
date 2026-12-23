import { randomUUID } from 'node:crypto';

import { addDays, formatShortDate } from '@housekeeping/core';
import type { Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import { expect, isPhone, setNetwork, sql, test, tid, TODAY } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0138 „Ziele“ on the Sport build. The demo household starts without goals; this file sets
// them through the app and removes all of the household's goals, its exercise „Sport0138 …“ and
// its trainings „Sport0138 …“ again, so it runs on a shared local database too. E2E_SPORT_URL
// points it at another Sport server (the self-test of the spec).

const SPORT = process.env.E2E_SPORT_URL ?? `http://127.0.0.1:${E2E_SPORT_PORT}`;
const PREFIX = 'Sport0138';
const ENRICO = seedIds['m-enrico'];
const NADJA = seedIds['m-nadja'];
const HOUSEHOLD = seedIds['hh-demo'];
const BENCH = `${PREFIX} Bankdrücken`;
const BENCH_ID = randomUUID();
const OFFLINE = 'Offline – zum Bearbeiten brauchst du Netz';
/** A goal card, not one of its parts (`goal-<uuid>-title` …). */
const CARD = /^goal-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function training(member: string, date: string, index: number, kg?: number): string {
  const exercises = kg
    ? [
        {
          id: randomUUID(),
          exerciseId: BENCH_ID,
          name: BENCH,
          logType: 'weight_reps',
          sets: [{ id: randomUUID(), reps: 5, weightKg: kg, doneAt: `${date}T08:00:00.000Z` }],
        },
      ]
    : [];
  return `('${HOUSEHOLD}', '${member}', 'strength', '${PREFIX} ${index}', '${date}', 2700,
    '${JSON.stringify(exercises)}'::jsonb, '${date}T10:00:00Z')`;
}

function removeData(): void {
  sql(
    `delete from public.sport_goals where household_id = '${HOUSEHOLD}';
     delete from public.workouts where household_id = '${HOUSEHOLD}' and name like '${PREFIX}%';
     delete from public.exercises where household_id = '${HOUSEHOLD}' and name like '${PREFIX}%';`,
  );
}

/** Enrico's bench press from 70 to 80 kg in eight weeks; a training of Nadja's today. */
function insertData(): void {
  sql(
    `insert into public.exercises (id, household_id, name, name_key, log_type)
       values ('${BENCH_ID}', '${HOUSEHOLD}', '${BENCH}', '${BENCH.toLowerCase()}', 'weight_reps');
     insert into public.workouts
       (household_id, member_id, sport_key, name, date, duration_s, exercises, edited_at)
     values ${[
       training(ENRICO, addDays(TODAY, -56), 1, 70),
       training(ENRICO, addDays(TODAY, -28), 2, 75),
       training(ENRICO, addDays(TODAY, -1), 3, 80),
       training(NADJA, TODAY, 4),
     ].join(',\n')};`,
  );
}

async function signIn(page: Page, who: 'enrico' | 'nadja' = 'enrico'): Promise<void> {
  await page.goto(`${SPORT}/`);
  await tid(page, `login-dev-${who}`).click();
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
}

async function openGoals(page: Page): Promise<void> {
  // Spec 0152, REQ-002: „Ziele“ is a tab of „Fortschritt“.
  await page.goto(`${SPORT}/sport/fortschritt?reiter=ziele`);
  await expect(tid(page, 'sport-goals')).toBeVisible({ timeout: 30_000 });
}

function card(page: Page, text: string) {
  return page.getByTestId(CARD).filter({ hasText: text }).first();
}

/** „Ziel setzen“: only in the header (spec 0152, REQ-002), a „+“ on phones. */
function addButton(page: Page) {
  return tid(page, 'goals-add');
}

async function save(page: Page): Promise<void> {
  await tid(page, 'goal-save').click();
  await expect(tid(page, 'goal-sheet')).toHaveCount(0);
}

test.describe.configure({ mode: 'serial' });
test.beforeAll(() => {
  removeData();
  insertData();
});
test.afterAll(removeData);

test('AC-019, AC-034: empty, and the way to „Ziele“', async ({ page }) => {
  await signIn(page);
  // Spec 0150, REQ-010: without goals „Heute“ shows no „Ziele“ card (no „Noch keine Ziele“, no
  // „Ziel setzen“ there), so AC-033 and AC-035 on „Heute“ are gone.
  await expect(tid(page, 'sport-today-goals')).toHaveCount(0);
  // Spec 0152, REQ-002: „Ziele“ is a tab of „Fortschritt“.
  await tid(page, isPhone(page) ? 'tab-fortschritt' : 'nav-fortschritt').click();
  await tid(page, 'sport-progress-tab-ziele').click();
  await expect(tid(page, 'sport-goals')).toBeVisible();
  await expect(tid(page, 'sport-progress-tab-ziele')).toHaveAttribute('aria-selected', 'true');
  if (isPhone(page)) {
    await expect(tid(page, 'tab-fortschritt')).toHaveAttribute('aria-current', 'page');
  } else {
    // AC-034 (spec 0152, AC-001): „Fortschritt“ in the sidebar, „Ziele“ its tab.
    await expect(tid(page, 'nav-fortschritt')).toHaveAttribute('aria-current', 'page');
  }
  // AC-019
  await expect(tid(page, 'goals-empty')).toContainText('Noch keine Ziele');
  await expect(tid(page, 'goals-closed')).toHaveCount(0);
});

test('AC-001, AC-012, AC-018, AC-013, AC-031: a Häufigkeitsziel set, changed, archived, deleted', async ({
  page,
}) => {
  await signIn(page);
  await openGoals(page);
  // Spec 0152, AC-006: the one „Ziel setzen“ is in the head.
  await expect(tid(page, 'goals-empty-add')).toHaveCount(0);
  await addButton(page).click();
  await tid(page, 'goal-kind-frequency').click();
  await expect(tid(page, 'goal-save')).toBeDisabled();
  // AC-002 in the sheet
  await tid(page, 'goal-target').fill('15');
  await expect(tid(page, 'goal-sheet')).toContainText('Zwischen 1 und 14');
  await expect(tid(page, 'goal-save')).toBeDisabled();
  await tid(page, 'goal-target').fill('3');
  await tid(page, 'goal-period-week').click();
  await save(page);
  await expect(tid(page, 'toast-message')).toContainText('Ziel gesetzt');
  const goal = card(page, '3 × pro Woche');
  await expect(tid(page, 'goals-active')).toContainText('3 × pro Woche');
  await expect(goal).toContainText(/\d von 3/);

  // AC-031: on „Heute“, with „Nur ich“ too.
  await page.goto(`${SPORT}/sport`);
  await expect(tid(page, 'sport-today-goals')).toContainText('3 × pro Woche');

  // AC-012
  await openGoals(page);
  await card(page, '3 × pro Woche').click();
  await tid(page, 'goal-target').fill('4');
  await save(page);
  await expect(card(page, '4 × pro Woche')).toBeVisible();

  // AC-018
  await card(page, '4 × pro Woche').click();
  await tid(page, 'goal-archive').click();
  await expect(tid(page, 'toast-message')).toContainText('Ziel archiviert');
  await expect(tid(page, 'goals-closed')).toContainText(`Archiviert am ${formatShortDate(TODAY)}`);
  await tid(page, 'goals-closed').getByTestId(CARD).first().click();
  await tid(page, 'goal-archive').click();
  await expect(tid(page, 'goals-active')).toContainText('4 × pro Woche');
  await expect(tid(page, 'goals-closed')).toHaveCount(0);

  // AC-013
  await card(page, '4 × pro Woche').click();
  await tid(page, 'goal-delete').click();
  await expect(tid(page, 'toast-message')).toContainText('Ziel gelöscht');
  await expect(tid(page, 'goals-empty')).toBeVisible();
  await page.getByText('Rückgängig').click();
  await expect(card(page, '4 × pro Woche')).toBeVisible();
});

test('AC-014, AC-001: Nadja sees Enrico’s goal and may not change it', async ({ page }) => {
  await signIn(page, 'nadja');
  await openGoals(page);
  const goal = card(page, '4 × pro Woche');
  await expect(goal).toContainText('Enrico');
  await goal.click();
  await expect(tid(page, 'goal-read-only')).toHaveText(
    'Nur Enrico (Test) kann dieses Ziel ändern.',
  );
  await expect(tid(page, 'goal-save')).toHaveCount(0);
  await expect(tid(page, 'goal-delete')).toHaveCount(0);
});

test('AC-004, AC-010, AC-030: a gemeinsames Mengenziel with a part per person', async ({
  page,
}) => {
  await signIn(page);
  await openGoals(page);
  await addButton(page).click();
  await tid(page, 'goal-kind-amount').click();
  await tid(page, 'goal-for-shared').click();
  await tid(page, 'goal-metric-km').click();
  await expect(tid(page, 'goal-km-hint')).toHaveText(
    'Zählt die Strecke der Trainings, z. B. Läufe und Radfahrten, und gemachte Sätze an Laufband oder Rudergerät.',
  );
  await tid(page, 'goal-metric-hours').click();
  await tid(page, 'goal-target').fill('20');
  await tid(page, 'goal-period-month').click();
  await save(page);
  const goal = card(page, 'Gemeinsam 20 Stunden im Monat');
  await expect(goal).toBeVisible();
  // Trainings of both this month: a part in each person's colour.
  const id = (await goal.getAttribute('data-testid')) ?? '';
  await expect(tid(page, `${id}-bar-${ENRICO}`)).toBeVisible();
  await expect(tid(page, `${id}-bar-${NADJA}`)).toBeVisible();
});

test('AC-006, AC-036: a Leistungsziel and its line under „Fortschritt“', async ({ page }) => {
  await signIn(page);
  await openGoals(page);
  await addButton(page).click();
  await tid(page, 'goal-kind-performance').click();
  await expect(tid(page, 'goal-for')).toHaveCount(0);
  await tid(page, 'goal-exercise').click();
  await tid(page, 'goal-exercise-search-input').fill(PREFIX);
  await tid(page, `goal-exercise-search-hit-${BENCH_ID}`).click();
  await tid(page, 'goal-target').fill('90');
  await tid(page, 'goal-until-12').click();
  await save(page);
  const until = formatShortDate(addDays(TODAY, 84));
  await expect(card(page, `${BENCH} 90 kg bis ${until}`)).toContainText('80 kg');
  const [goalId = ''] = sql(
    `select id from public.sport_goals where household_id = '${HOUSEHOLD}' and kind = 'performance';`,
  ).split('\n');

  // Spec 0233, REQ-011: the exercises stand under their Sportart.
  await page.goto(`${SPORT}/sport/fortschritt`);
  await expect(tid(page, 'sport-progress')).toBeVisible({ timeout: 30_000 });
  await tid(page, 'progress-sport-strength').click();
  await tid(page, 'progress-exercise').getByRole('radio', { name: BENCH }).click();
  await expect(tid(page, `progress-goal-${goalId}`)).toHaveText(
    new RegExp(`^Ziel 90 kg bis ${until.replace('.', '\\.')} · Trend reicht`),
  );
  await expect(tid(page, 'progress-chart')).toHaveAttribute('aria-label', /; Ziel 90 kg$/);
  // AC-037
  await tid(page, 'progress-metric-volume').click();
  await expect(tid(page, `progress-goal-${goalId}`)).toHaveCount(0);
});

test('AC-015: offline the goals stay readable, changing is off', async ({ page, context }) => {
  await signIn(page);
  await openGoals(page);
  await expect(card(page, '4 × pro Woche')).toBeVisible();
  await setNetwork(context, false);
  await expect(tid(page, 'goals-offline')).toHaveText(OFFLINE);
  await expect(addButton(page)).toBeDisabled();
  await card(page, '4 × pro Woche').click();
  await expect(tid(page, 'goal-save')).toBeDisabled();
  await expect(tid(page, 'goal-delete')).toBeDisabled();
  await expect(tid(page, 'goal-archive')).toBeDisabled();
  await setNetwork(context, true);
});
