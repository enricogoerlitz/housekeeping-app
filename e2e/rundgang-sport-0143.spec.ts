import type { Browser, Locator, Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import { chooseTermin, day, expect, sql, test, tid, TODAY } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0143 on the Sport build: „Für mich kopieren“, planning together (spec 0155: no plan follows) and
// the bell, and „Gemeinsam trainieren“ with one row per person. Since spec 0148 nothing runs: no
// rests per person, no „Fertig“ for both, no „Jetzt starten“ in the copy sheet; the copy sits in ⋯
// on the page of a training.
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
    await expect(
      page.locator('[data-testid="entry-sheet"], [data-testid="occurrence-sheet"]'),
    ).toContainText('Sport0143 McFit', {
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
    await tid(page, 'workout-page-more').click();
    await tid(page, 'workout-page-more-delete').click();
    await tid(page, 'workout-delete-confirm').click();
    await expect(tid(page, 'sport-trainings')).toBeVisible();
  }
  await expect(leftovers).toHaveCount(0, { timeout: 30_000 });
}

/** The visible card of an exercise, alone or in the group view. */
const card = (page: Page, name: string) =>
  page
    .locator('[data-testid^="exercise-"]:visible, [data-testid^="group-exercise-"]:visible')
    .filter({ has: page.locator('[data-testid^="sets-"]') })
    .filter({ hasText: name })
    .first();
/** One person's row of an exercise in the group view, by the person's training. */
const row = (page: Page, name: string, workoutId: string): Locator =>
  card(page, name).locator(`[data-testid^="group-row-${workoutId}-"]`);
/** The set cells of a scope (spec 0159); their accessible name tells „gemacht“ or „offen“. */
const sets = (scope: Locator) => scope.getByRole('button', { name: /Satz \d+, / });
const states = sets;
/** A long press opens the sheet „Satz N“ of any cell; reps (and weight) saved make a set done. */
async function makeDone(scope: Locator, index: number): Promise<void> {
  const page = scope.page();
  await sets(scope).nth(index).click({ delay: 600 });
  await tid(page, 'set-sheet-reps').fill('5');
  await tid(page, 'set-sheet-save').click();
  await expect(tid(page, 'set-sheet')).toHaveCount(0);
}

async function addExercise(page: Page, name: string): Promise<void> {
  await tid(page, 'training-add-exercise').click();
  await tid(page, 'exercise-picker-search-input').fill(name);
  const existing = tid(page, 'exercise-picker').getByText(name, { exact: true });
  if (await existing.count()) {
    await existing.first().click();
  } else {
    await tid(page, 'exercise-picker-search-create-new').click();
    await tid(page, 'exercise-picker-log-type-weight_reps').click();
    await tid(page, 'exercise-picker-create').click();
  }
  // A new exercise comes selected (spec 0148, REQ-009); „1 hinzufügen“ puts it in.
  await tid(page, 'exercise-picker-add').click();
  await expect(card(page, name)).toBeVisible();
}

/** In a plan (a training after today) the sheet holds the plan: 8 × 75 for the first set. */
async function planFirstSet(scope: Locator): Promise<void> {
  const page = scope.page();
  await sets(scope).first().click();
  await tid(page, 'set-sheet-reps').fill('8');
  await tid(page, 'set-sheet-weightKg').fill('75');
  await tid(page, 'set-sheet-save').click();
  await expect(tid(page, 'set-sheet')).toHaveCount(0);
}

/** The id of the training the page shows, from its address. */
function idOf(page: Page): string {
  const url = new URL(page.url());
  return url.searchParams.get('id') ?? url.pathname.split('/').pop() ?? '';
}

test.afterEach(async ({ page }) => {
  await removeLeftovers(page);
});

test('AC-012, AC-020, AC-023 to AC-025, AC-029, AC-032, AC-033: gemeinsam trainieren am Termin', async ({
  page,
  browser,
}) => {
  test.setTimeout(400_000);
  await signIn(page, 'enrico');
  await removeLeftovers(page);
  const nadja = await asNadja(browser, page);

  // Nadja starts her „Beine“ at today's McFit Termin with Kniebeuge, two empty sets. Nothing is
  // ticked, so it stays „geplant“: „Gemeinsam trainieren“ is offered only at an unfinished one.
  const legs = `${PREFIX} Beine`;
  const squat = `${PREFIX} Kniebeuge`;
  await nadja.page.goto(termin);
  await tid(nadja.page, 'sport-entry-action').click();
  await tid(nadja.page, 'training-start-sport-strength').click();
  // Spec 0150: „Leer“ starts blank (a preselected plan would hide the Name field).
  if (await tid(nadja.page, 'training-start-empty').isVisible())
    await tid(nadja.page, 'training-start-empty').click();
  await tid(nadja.page, 'training-start-name').fill(legs);
  await tid(nadja.page, 'training-start').click();
  await expect(tid(nadja.page, 'workout-page')).toBeVisible();
  const hers = idOf(nadja.page);
  await addExercise(nadja.page, squat);
  // Spec 0154, REQ-003: a new exercise comes with one empty open set.
  // Spec 0159: a second open set is planned with „Plan ändern“; „+“ in a training makes a set done.
  const squatMore = card(nadja.page, squat).locator('[data-testid^="exercise-more-"]').first();
  const squatMenu = await squatMore.getAttribute('data-testid');
  await squatMore.click();
  await tid(nadja.page, `${squatMenu}-editPlan`).click();
  await card(nadja.page, squat).locator('[data-testid^="set-add-"]').click();
  await tid(nadja.page, 'set-sheet-reps').fill('5');
  await tid(nadja.page, 'set-sheet-save').click();
  await expect(tid(nadja.page, 'set-sheet')).toHaveCount(0);
  await card(nadja.page, squat).locator('[data-testid^="set-plan-done-"]').click();
  await expect(sets(card(nadja.page, squat))).toHaveCount(2);

  // Her sets have reached Enrico's device (the copy is made from what it holds).
  await page.goto(`${SPORT}/sport/trainings/${hers}`);
  await expect(sets(card(page, squat))).toHaveCount(2, { timeout: 30_000 });

  // AC-032: at the Termin Enrico sees her training with „Für mich kopieren“ and „Gemeinsam
  // trainieren“.
  await page.goto(termin);
  const entry = tid(page, `entry-training-${hers}`);
  // Spec 0155, REQ-001: a training of today without a tick is „heute“, not „geplant“.
  await expect(entry).toContainText(`${legs} · heute`, { timeout: 30_000 });
  await expect(tid(page, `sport-entry-${hers}-copy`)).toBeVisible();
  await expect(tid(page, `sport-entry-${hers}-together`)).toBeVisible();

  // AC-020: „Gemeinsam trainieren“: my copy with her exercises opens, both in the view.
  await tid(page, `sport-entry-${hers}-together`).click();
  await expect(tid(page, 'workout-page')).toBeVisible();
  await expect(tid(page, 'workout-page-header')).toContainText(legs);
  const mine = idOf(page);
  expect(mine).not.toBe(hers);
  await expect(row(page, squat, mine)).toBeVisible();
  await expect(row(page, squat, hers)).toBeVisible();
  await expect(sets(row(page, squat, mine))).toHaveCount(2);

  // AC-023, AC-025: an exercise Nadja adds on her page is hers (spec 0151, Entscheidung 5) and
  // arrives on Enrico's phone through the sync, once, with „Mitmachen“ for him.
  const calves = `${PREFIX} Wadenheben`;
  await nadja.page.goto(`${SPORT}/sport/trainings/${hers}`);
  await expect(tid(nadja.page, 'workout-page')).toBeVisible();
  await expect(tid(nadja.page, 'workout-page-people')).toBeVisible({ timeout: 30_000 });
  await addExercise(nadja.page, calves);
  await expect(card(page, calves)).toBeVisible({ timeout: 30_000 });
  await expect(
    page.locator('[data-testid^="group-exercise-"]').filter({ hasText: calves }),
  ).toHaveCount(1);
  await expect(card(page, calves).locator('[data-testid^="group-row-"]')).toHaveCount(1);
  await expect(card(page, calves).locator(`[data-testid^="group-join-${mine}-"]`)).toBeVisible();

  // AC-025: Nadja does her first set on her phone, Enrico sees it.
  await makeDone(row(nadja.page, squat, hers), 0);
  await expect(states(row(page, squat, hers)).first()).toHaveAccessibleName(/, gemacht/, {
    timeout: 30_000,
  });

  // AC-029, AC-024: Enrico does his own first set, and her second one: it is done in her
  // training, his second stays open. No rest starts for either.
  await makeDone(row(page, squat, mine), 0);
  await expect(states(row(page, squat, mine)).first()).toHaveAccessibleName(/, gemacht/);
  await makeDone(row(page, squat, hers), 1);
  await expect(states(row(page, squat, hers)).nth(1)).toHaveAccessibleName(/, gemacht/);
  await expect(states(row(page, squat, mine)).nth(1)).toHaveAccessibleName(/, offen/);
  await expect(tid(page, 'sport-timer-bar')).toHaveCount(0);
  await expect(states(row(nadja.page, squat, hers)).nth(1)).toHaveAccessibleName(/, gemacht/, {
    timeout: 30_000,
  });
  await expect(tid(page, 'workout-page-sync')).toHaveCount(0, { timeout: 30_000 });

  // AC-033 (spec 0151, Entscheidung 10): „mit Nadja“ and the filter on my page; AC-012: no „Für
  // mich kopieren“ at my own. Spec 0170, AC-015: no „Für Nadja kopieren“ either, she is along.
  await expect(page.getByText(/ · mit Nadja/).first()).toBeVisible();
  await expect(tid(page, `workout-page-people-${NADJA_ID}`)).toBeVisible();
  await tid(page, 'workout-page-more').click();
  await expect(tid(page, 'workout-page-more-delete')).toBeVisible();
  await expect(tid(page, `workout-page-more-copy:${ENRICO_ID}`)).toHaveCount(0);
  await expect(tid(page, `workout-page-more-copy:${NADJA_ID}`)).toHaveCount(0);
  // Closed first: its step back in the history would take the next page's place (spec 0190).
  await page.keyboard.press('Escape');
  await expect(tid(page, 'workout-page-more-delete')).toHaveCount(0);
  await page.goto(termin);
  // Spec 0201, REQ-008: one row for both.
  await expect(tid(page, `entry-training-${mine}`)).toContainText(/^Enrico.* \+ Nadja.* · heute$/, {
    timeout: 30_000,
  });
  await expect(tid(page, `entry-training-${hers}`)).toHaveCount(0);
  await nadja.context.close();
});

test('AC-010, AC-011, AC-014, AC-016, AC-034: gemeinsam planen, Glocke und Für mich kopieren', async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000);
  await signIn(page, 'enrico');
  await removeLeftovers(page);

  // AC-014, AC-016: „Gemeinsam“ in the start sheet plans for both (spec 0150, REQ-003; since spec
  // 0155, REQ-005 Nadja joins with her own values, no plan follows), on a future day („Planen“).
  const upper = `${PREFIX} Oberkörper`;
  const bench = `${PREFIX} Bankdrücken`;
  await page.goto(`${SPORT}/sport`);
  await tid(page, isPhone(page) ? 'tab-starten' : 'sport-add').click();
  await expect(tid(page, 'training-start-sheet')).toBeVisible();
  await tid(page, 'training-start-for-together').click();
  // Tomorrow: typing into a plan of today would tick it and make it a done training (spec 0148).
  // Berlin's tomorrow, as the app counts it: the machine's date is a day behind around midnight.
  await tid(page, `training-start-day-${day(1)}`).click();
  await tid(page, 'training-start-sport-strength').click();
  // Spec 0150: „Leer“ stands under „Womit“ only when there is something else to choose.
  if (await tid(page, 'training-start-empty').isVisible())
    await tid(page, 'training-start-empty').click();
  await expect(tid(page, 'training-start')).toContainText('Planen');
  await tid(page, 'training-start-name').fill(upper);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'workout-page')).toBeVisible();
  const plan = idOf(page);
  await expect(tid(page, `workout-page-people-${NADJA_ID}`)).toBeVisible();

  // Bankdrücken with 8 × 75 in my plan. Spec 0155 (replaces AC-017): Nadja's plan does not follow,
  // she gets „Mitmachen“ for it.
  await addExercise(page, bench);
  const mineRow = row(page, bench, plan);
  // Spec 0154, REQ-003: a new exercise comes with one empty open set.
  await planFirstSet(mineRow);
  await expect(sets(mineRow)).toHaveCount(1);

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
  const herPlan = idOf(nadja.page);
  expect(herPlan).not.toBe(plan);
  await expect(
    card(nadja.page, bench).locator(`[data-testid^="group-join-${herPlan}-"]`),
  ).toBeVisible();
  await expect(tid(nadja.page, `workout-page-people-${ENRICO_ID}`)).toBeVisible();

  // Spec 0170, AC-015: she is along in his plan, so it offers her no copy.
  await nadja.page.goto(`${SPORT}/sport/trainings/${plan}`);
  await expect(card(nadja.page, bench)).toBeVisible({ timeout: 30_000 });
  await tid(nadja.page, 'workout-page-more').click();
  await expect(tid(nadja.page, `workout-page-more-copy:${NADJA_ID}`)).toHaveCount(0);
  await nadja.page.keyboard.press('Escape');

  // A plan of his own, without her, tomorrow too.
  const solo = `${PREFIX} Allein`;
  await page.bringToFront();
  await page.goto(`${SPORT}/sport`);
  await tid(page, isPhone(page) ? 'tab-starten' : 'sport-add').click();
  await expect(tid(page, 'training-start-sheet')).toBeVisible();
  await tid(page, `training-start-day-${day(1)}`).click();
  await tid(page, 'training-start-sport-strength').click();
  if (await tid(page, 'training-start-empty').isVisible())
    await tid(page, 'training-start-empty').click();
  await tid(page, 'training-start-name').fill(solo);
  await chooseTermin(page);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'workout-page')).toBeVisible();
  const own = idOf(page);
  await addExercise(page, bench);
  await planFirstSet(card(page, bench));
  await expect(sets(card(page, bench))).toHaveCount(1);

  // AC-010, AC-011: Nadja copies that plan for herself (⋯ › „Für mich kopieren“): today
  // preselected; „Kopieren“ opens the copy and starts nothing.
  await nadja.page.bringToFront();
  await nadja.page.goto(`${SPORT}/sport/trainings/${own}`);
  await expect(card(nadja.page, bench)).toBeVisible({ timeout: 30_000 });
  await tid(nadja.page, 'workout-page-more').click();
  await tid(nadja.page, `workout-page-more-copy:${NADJA_ID}`).click();
  await expect(tid(nadja.page, 'copy-sheet')).toBeVisible();
  await expect(tid(nadja.page, 'copy-summary')).toHaveText('1 Übung · Gewichte aus deinem Verlauf');
  await expect(tid(nadja.page, 'copy-start')).toHaveCount(0);
  await tid(nadja.page, 'copy-plan').click();
  await expect(tid(nadja.page, 'workout-page')).toBeVisible();
  expect(idOf(nadja.page)).not.toBe(own);
  await expect(tid(nadja.page, 'workout-page-header')).toContainText(solo);
  await expect(card(nadja.page, bench)).toBeVisible();

  // Enrico's plan is unchanged: still one set.
  await page.bringToFront();
  await page.reload();
  await expect(sets(card(page, bench))).toHaveCount(1, { timeout: 30_000 });
  await nadja.context.close();
});
