import type { Browser, Locator, Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import { expect, sql, test, tid, TODAY } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0143 on the Sport build: „Für mich kopieren“, „Auch für Nadja“ with the plan that follows and
// the bell, and „Gemeinsam trainieren“ with one row per person, rests per person and ending both.
// Runs in a household of its own („Sport0143 Zuhause“ with Enrico and Nadja, a McFit Termin today),
// made before and deleted after the file, so it runs on a shared local database too.

const SPORT = process.env.E2E_SPORT_URL ?? `http://127.0.0.1:${E2E_SPORT_PORT}`;
const PREFIX = 'Sport0143';
const HOUSEHOLD = '01430143-0000-4000-8000-000000000001';
const ACTIVITY = '01430143-0000-4000-8000-000000000002';
const ENTRY = '01430143-0000-4000-8000-000000000003';
const ENRICO_ID = seedIds['m-enrico'];
const NADJA_ID = seedIds['m-nadja'];

/**
 * The household with both of them (joined after the demo household, so a fresh sign-in stays
 * there) and a sport activity with a Termin today at 18:00 in the demo's third slot.
 */
function createHousehold(): void {
  sql(
    `insert into public.households (id, name, meal_slots)
       select '${HOUSEHOLD}', '${PREFIX} Zuhause', meal_slots from public.households
       where id = '${seedIds['hh-demo']}'
       on conflict (id) do nothing;
     insert into public.household_members (household_id, profile_id)
       values ('${HOUSEHOLD}', '${ENRICO_ID}'), ('${HOUSEHOLD}', '${NADJA_ID}')
       on conflict do nothing;
     insert into public.activities (id, household_id, name, name_key, sport_keys)
       values ('${ACTIVITY}', '${HOUSEHOLD}', '${PREFIX} McFit', 'sport0143 mcfit', array['strength'])
       on conflict (id) do nothing;
     insert into public.meal_plan_entries
       (id, household_id, date, slot_id, kind, activity_id, eater_ids, starts_at)
       select '${ENTRY}', id, '${TODAY}', (meal_slots -> 2 ->> 'id')::uuid, 'activity',
         '${ACTIVITY}', array['${ENRICO_ID}', '${NADJA_ID}']::uuid[], '18:00'
       from public.households where id = '${HOUSEHOLD}'
       on conflict (id) do update set date = excluded.date;`,
  );
}

test.beforeAll(() => createHousehold());
test.afterAll(() => {
  sql(`delete from public.households where id = '${HOUSEHOLD}';`);
});

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 700;
const termin = `${SPORT}/sport/kalender?tag=${TODAY}&eintrag=${ENTRY}`;

/** Signs in and makes the walk-through's household the active one for good. */
async function signIn(page: Page, who: 'enrico' | 'nadja'): Promise<void> {
  await page.goto(`${SPORT}/`);
  await tid(page, `login-dev-${who}`).click();
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
  await expect(async () => {
    await page.goto(`${SPORT}/sport?haushalt=${HOUSEHOLD}`);
    await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 30_000 });
    await page.goto(termin);
    await expect(tid(page, 'sport-entry-sheet')).toContainText('Sport0143 McFit', {
      timeout: 5_000,
    });
  }).toPass({ timeout: 90_000 });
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

/** Deletes the walk-through's trainings, planned and running ones included. */
async function removeLeftovers(page: Page): Promise<void> {
  await page.goto(`${SPORT}/sport/trainings`);
  await expect(tid(page, 'sport-trainings')).toBeVisible({ timeout: 60_000 });
  const leftovers = tid(page, 'sport-trainings')
    .locator('[data-testid^="workout-"]')
    .filter({ hasText: PREFIX });
  for (let round = 0; round < 20 && (await leftovers.count()) > 0; round += 1) {
    await leftovers.first().click();
    await tid(page, 'workout-page-delete').click();
    await expect(tid(page, 'sport-trainings')).toBeVisible();
  }
  await expect(leftovers).toHaveCount(0, { timeout: 30_000 });
}

/** The visible card of an exercise, alone or in the group view. */
const card = (page: Page, name: string) =>
  page
    .locator('[data-testid^="exercise-"]:visible, [data-testid^="group-exercise-"]:visible')
    .filter({ hasText: name })
    .first();
/** One person's row of an exercise in the group view, by the person's training. */
const row = (page: Page, name: string, workoutId: string): Locator =>
  card(page, name).locator(`[data-testid^="group-row-${workoutId}-"]`);
const tiles = (scope: Locator) =>
  scope.locator('[data-testid^="set-"]:not([data-testid^="set-add"])');

async function addExercise(page: Page, name: string): Promise<void> {
  await tid(page, 'training-add-exercise').click();
  await tid(page, 'exercise-picker-search-input').fill(name);
  const existing = tid(page, 'exercise-picker').getByText(name, { exact: true });
  if (await existing.count()) await existing.first().click();
  else {
    await tid(page, 'exercise-picker-search-create-new').click();
    await tid(page, 'exercise-picker-log-type-weight_reps').click();
    await tid(page, 'exercise-picker-create').click();
  }
  await expect(card(page, name)).toBeVisible();
}

async function fillSet(page: Page, values: Record<string, string>): Promise<void> {
  await expect(tid(page, 'set-editor')).toBeVisible();
  for (const [field, value] of Object.entries(values)) {
    await tid(page, `set-field-${field}`).fill(value);
  }
  await tid(page, 'set-save').click();
  await expect(tid(page, 'set-editor')).toHaveCount(0);
}

/** The id of the training the page shows, from its address. */
function idOf(page: Page): string {
  const url = new URL(page.url());
  return url.searchParams.get('id') ?? url.pathname.split('/').pop() ?? '';
}

test.afterEach(async ({ page }) => {
  await removeLeftovers(page);
});

test('AC-012, AC-020, AC-023 to AC-025, AC-029, AC-030, AC-032, AC-033: gemeinsam trainieren am Termin', async ({
  page,
  browser,
}) => {
  test.setTimeout(400_000);
  await signIn(page, 'enrico');
  await removeLeftovers(page);
  const nadja = await asNadja(browser, page);

  // Nadja starts her „Beine“ at today's McFit Termin with Kniebeuge, two sets.
  const legs = `${PREFIX} Beine`;
  const squat = `${PREFIX} Kniebeuge`;
  await nadja.page.goto(termin);
  await tid(nadja.page, 'sport-entry-action').click();
  await tid(nadja.page, 'training-start-sport-strength').click();
  await tid(nadja.page, 'training-start-name').fill(legs);
  await tid(nadja.page, 'training-start').click();
  await expect(tid(nadja.page, 'training')).toBeVisible();
  const hers = idOf(nadja.page);
  await addExercise(nadja.page, squat);
  await card(nadja.page, squat).locator('[data-testid^="set-add-"]').click();
  await fillSet(nadja.page, { reps: '10', weightKg: '40' });
  await card(nadja.page, squat).locator('[data-testid^="set-add-"]').click();
  await expect(tiles(card(nadja.page, squat))).toHaveCount(2);

  // Her sets have reached Enrico's device (the copy is made from what it holds).
  await page.goto(`${SPORT}/sport/trainings/${hers}`);
  await expect(tiles(card(page, squat))).toHaveCount(2, { timeout: 30_000 });

  // AC-032: at the Termin Enrico sees her training with „Für mich kopieren“ and „Gemeinsam
  // trainieren“.
  await page.goto(termin);
  const entry = tid(page, `entry-training-${hers}`);
  await expect(entry).toContainText(`${legs} · läuft`, { timeout: 30_000 });
  await expect(tid(page, `sport-entry-${hers}-copy`)).toBeVisible();
  await expect(tid(page, `sport-entry-${hers}-together`)).toBeVisible();

  // AC-020: „Gemeinsam trainieren“: my running copy with her exercises, both in the view.
  await tid(page, `sport-entry-${hers}-together`).click();
  await expect(tid(page, 'training')).toBeVisible();
  await expect(tid(page, 'training-title')).toHaveText(`${legs} · gemeinsam`);
  const mine = idOf(page);
  await expect(tid(page, `training-person-${ENRICO_ID}`)).toBeVisible();
  await expect(tid(page, `training-person-${NADJA_ID}`)).toBeVisible();
  await expect(row(page, squat, mine)).toBeVisible();
  await expect(row(page, squat, hers)).toBeVisible();
  await expect(tiles(row(page, squat, mine))).toHaveCount(2);

  // AC-023: an exercise Nadja adds on her own page (only to her training) arrives on Enrico's
  // phone with „nur Nadja“ (AC-025: through the sync).
  const calves = `${PREFIX} Wadenheben`;
  await expect(tid(nadja.page, 'training-title')).toHaveText(`${legs} · gemeinsam`, {
    timeout: 30_000,
  });
  await nadja.page.goto(`${SPORT}/sport/trainings/${hers}`);
  await expect(tid(nadja.page, 'workout-page')).toBeVisible();
  await addExercise(nadja.page, calves);
  await expect(card(page, calves)).toBeVisible({ timeout: 30_000 });
  await expect(card(page, calves).locator('[data-testid^="group-only-"]')).toHaveText('nur Nadja');
  await expect(card(page, calves).locator('[data-testid^="group-row-"]')).toHaveCount(1);
  await nadja.page.goto(`${SPORT}/sport/training?id=${hers}`);
  await expect(tid(nadja.page, 'training-title')).toHaveText(`${legs} · gemeinsam`);

  // AC-025: Nadja ticks her first set on her phone, Enrico sees it.
  await tiles(row(nadja.page, squat, hers))
    .first()
    .click();
  await expect(tiles(row(page, squat, hers)).first()).toHaveAttribute('aria-checked', 'true', {
    timeout: 30_000,
  });

  // AC-029: Enrico ticks his own first set: his rest runs (the timer of this device).
  await tiles(row(page, squat, mine))
    .first()
    .click();
  await expect(tid(page, 'training-rest')).toBeVisible();

  // AC-024, AC-029: Enrico ticks her second set: it is ticked in her training, his second stays
  // open, her rest runs beside his, which stays.
  await tiles(row(page, squat, hers))
    .nth(1)
    .click();
  await expect(tiles(row(page, squat, hers)).nth(1)).toHaveAttribute('aria-checked', 'true');
  await expect(tiles(row(page, squat, mine)).nth(1)).toHaveAttribute('aria-checked', 'false');
  await expect(tid(page, 'training-rest')).toBeVisible();
  await expect(tid(page, `training-rest-${NADJA_ID}`)).toContainText('Pause Nadja');
  // Both rest, so neither says who is next (that is for one rest of two, AC-028).
  await expect(tid(page, `training-rest-${NADJA_ID}`)).not.toContainText('dann ist');
  await expect(tid(page, 'training-rest')).toContainText('Pause Enrico');
  await expect(tiles(row(nadja.page, squat, hers)).nth(1)).toHaveAttribute('aria-checked', 'true', {
    timeout: 30_000,
  });

  await expect(tid(page, 'training-sync')).toHaveCount(0, { timeout: 30_000 });

  // AC-030: „Fertig“: I captured for her last, so „Nadjas Training auch beenden“ is on.
  await tid(page, 'training-finish').click();
  const partner = tid(page, `training-finish-partner-${hers}`);
  await expect(page.getByText('Nadjas Training auch beenden')).toBeVisible();
  await expect(partner.locator('input')).toBeChecked();
  await tid(page, 'training-finish-save').click();
  await expect(tid(page, 'workout-page')).toBeVisible();

  // AC-033: „Gemeinsam mit Nadja“ on my page; AC-012: no „Für mich kopieren“ at my own.
  await expect(tid(page, `workout-page-partner-${hers}`)).toContainText('Gemeinsam mit Nadja');
  await expect(tid(page, 'workout-page-copy')).toHaveCount(0);
  await page.goto(termin);
  await expect(tid(page, `entry-training-${mine}`)).toContainText('fertig · gemeinsam', {
    timeout: 30_000,
  });
  await expect(tid(page, `entry-training-${hers}`)).toContainText('fertig · gemeinsam', {
    timeout: 30_000,
  });
  await nadja.context.close();
});

test('AC-010, AC-011, AC-014 to AC-017, AC-034: auch für Nadja planen, Glocke und Für mich kopieren', async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000);
  await signIn(page, 'enrico');
  await removeLeftovers(page);

  // AC-014, AC-016: „Training planen“ with „Auch für Nadja“; for Nadja it says „Auch für Enrico“.
  const upper = `${PREFIX} Oberkörper`;
  const bench = `${PREFIX} Bankdrücken`;
  await page.goto(`${SPORT}/sport`);
  await tid(page, isPhone(page) ? 'tab-starten' : 'sport-add').click();
  await tid(page, 'training-start-sport-strength').click();
  await tid(page, 'training-start-plan').click();
  await expect(tid(page, 'workout-sheet')).toContainText('Training planen');
  await tid(page, `workout-member-${NADJA_ID}`).click();
  await expect(tid(page, `workout-also-for-${ENRICO_ID}`)).toContainText('Auch für Enrico');
  await tid(page, `workout-member-${ENRICO_ID}`).click();
  await tid(page, `workout-also-for-${NADJA_ID}`).click();
  await tid(page, 'workout-name').fill(upper);
  await tid(page, 'workout-save').click();
  await expect(tid(page, 'workout-page')).toBeVisible();
  const plan = idOf(page);
  await expect(tid(page, 'workout-page-group')).toContainText('Gemeinsam mit Nadja');

  // AC-017: Bankdrücken with Soll 8 × 75 in my plan; Nadja's plan follows with Soll 8.
  await addExercise(page, bench);
  await card(page, bench).locator('[data-testid^="set-add-"]').click();
  await fillSet(page, { reps: '8', weightKg: '75' });
  await expect(tiles(card(page, bench))).toHaveCount(1);

  // AC-034: Nadja's bell says Enrico planned for her; a tap opens her plan.
  const nadja = await asNadja(browser, page);
  await nadja.page.goto(`${SPORT}/sport`);
  await tid(nadja.page, 'notices-bell').click();
  await expect(tid(nadja.page, 'notice-plannedForMe')).toContainText('hat für dich geplant', {
    timeout: 30_000,
  });
  await tid(nadja.page, 'notice-plannedForMe').click();
  await expect(tid(nadja.page, 'workout-page')).toBeVisible();
  await expect(card(nadja.page, bench)).toBeVisible({ timeout: 30_000 });
  await expect(tiles(card(nadja.page, bench)).first()).toContainText('8');
  await expect(tid(nadja.page, 'workout-page-group')).toContainText('Gemeinsam mit Enrico');

  // AC-010, AC-011: Nadja copies Enrico's plan for herself: today preselected, „Nur planen“.
  await nadja.page.goto(`${SPORT}/sport/trainings/${plan}`);
  await tid(nadja.page, 'workout-page-copy').click();
  await expect(tid(nadja.page, 'copy-sheet')).toBeVisible();
  await expect(tid(nadja.page, 'copy-summary')).toHaveText('1 Übung · Gewichte aus deinem Verlauf');
  await expect(tid(nadja.page, 'copy-start')).toBeVisible();
  await tid(nadja.page, 'copy-sheet').getByRole('button', { name: 'Nur planen' }).click();
  await expect(tid(nadja.page, 'workout-page')).toBeVisible();
  expect(idOf(nadja.page)).not.toBe(plan);
  await expect(tid(nadja.page, 'workout-page-header')).toContainText(upper);
  await expect(card(nadja.page, bench)).toBeVisible();

  // Enrico's plan is unchanged: still one set.
  await page.reload();
  await expect(tiles(card(page, bench))).toHaveCount(1, { timeout: 30_000 });
  await nadja.context.close();
});
