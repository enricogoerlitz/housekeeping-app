import { randomUUID } from 'node:crypto';

import { addDays } from '@housekeeping/core';
import type { Browser, Locator, Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import { expect, sql, test, tid, TODAY } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0151 on the Sport build: a shared training on two devices. Enrico takes Nadja in, both see
// „Alle“ with a table per person, Nadja starts an exercise of her own, Enrico joins it with his
// values of last time, edits Nadja's set, the filter shows one person, and the Mitschrift writes for
// the person in the filter and for „Nadja: …“. Every change has to arrive live on the other device.
// Runs in the demo household with trainings and exercises named „Sport2-0151 …“, deleted before
// and after the file (Sport has no household switch by address).

const SPORT = process.env.E2E_SPORT_URL ?? `http://127.0.0.1:${E2E_SPORT_PORT}`;
const PREFIX = 'Sport2-0151';
const HOUSEHOLD = seedIds['hh-demo'];
const MINE = '01510151-0000-4000-8000-000000000002';
const ENRICO = seedIds['m-enrico'];
const NADJA = seedIds['m-nadja'];
const BENCH = `${PREFIX} Bankdrücken`;
const LEGS = `${PREFIX} Beinpresse`;

const exercise = (name: string, sets: object[]) => ({
  id: randomUUID(),
  exerciseId: null,
  name,
  logType: 'weight_reps',
  sets: sets.map((set) => ({ id: randomUUID(), ...set })),
});
const ticked = (reps: number, weightKg: number, date: string) => ({
  reps,
  weightKg,
  doneAt: `${date}T17:00:00.000Z`,
});

/**
 * Nadja's Bankdrücken 10 × 30 yesterday, Enrico's Beinpresse 10 × 80,
 * 8 × 90 two days ago, and Enrico's „Push“ today with Bankdrücken 8 × 75 open.
 */
function createData(): void {
  const yesterday = addDays(TODAY, -1);
  const before = addDays(TODAY, -2);
  const row = (
    id: string,
    member: string,
    name: string,
    date: string,
    status: string,
    exercises: object[],
  ) =>
    `('${id}', '${HOUSEHOLD}', '${member}', 'strength', '${name}', '${date}', '${status}',
      '${JSON.stringify(exercises)}'::jsonb, '${date}T10:00:00Z')`;
  sql(
    `insert into public.workouts
       (id, household_id, member_id, sport_key, name, date, status, exercises, edited_at)
     values
       ${row(randomUUID(), NADJA, `${PREFIX} Früher`, yesterday, 'done', [
         exercise(BENCH, [ticked(10, 30, yesterday)]),
       ])},
       ${row(randomUUID(), ENRICO, `${PREFIX} Beine`, before, 'done', [
         exercise(LEGS, [ticked(10, 80, before), ticked(8, 90, before)]),
       ])},
       ${row(MINE, ENRICO, `${PREFIX} Push`, TODAY, 'planned', [
         exercise(BENCH, [{ reps: 8, weightKg: 75 }]),
       ])};`,
  );
}

function removeData(): void {
  sql(
    `delete from public.workouts where household_id = '${HOUSEHOLD}' and name like '${PREFIX}%';
     delete from public.exercises where household_id = '${HOUSEHOLD}' and name like '${PREFIX}%';`,
  );
}

test.beforeAll(() => {
  removeData();
  createData();
});
test.afterAll(() => removeData());

const page0151 = (id: string) => `${SPORT}/sport/trainings/${id}`;

/** Signs in (the demo household) and opens `id`. */
async function signIn(page: Page, who: 'enrico' | 'nadja', id: string): Promise<void> {
  await page.goto(`${SPORT}/`);
  await tid(page, `login-dev-${who}`).click();
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
  await expect(async () => {
    await page.goto(page0151(id));
    await expect(tid(page, 'workout-page-header')).toContainText(`${PREFIX} Push`, {
      timeout: 5_000,
    });
  }).toPass({ timeout: 90_000 });
}

async function asNadja(browser: Browser, page: Page, id: string) {
  const context = await browser.newContext({
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    serviceWorkers: 'block',
    viewport: page.viewportSize() ?? { width: 390, height: 844 },
  });
  const other = await context.newPage();
  await signIn(other, 'nadja', id);
  return { context, page: other };
}

const nadjasTraining = () =>
  sql(
    `select id from public.workouts where household_id = '${HOUSEHOLD}' and member_id = '${NADJA}'
       and date = '${TODAY}' and name like '${PREFIX}%' order by edited_at desc limit 1;`,
  );

/** The card of an exercise in „Alle“. */
const card = (page: Page, name: string) =>
  page.locator('[data-testid^="group-exercise-"]:visible').filter({ hasText: name }).first();
/** One person's table of an exercise in „Alle“, by the person's training. */
const row = (page: Page, name: string, workoutId: string): Locator =>
  card(page, name).locator(`[data-testid^="group-row-${workoutId}-"]`);
const field = (scope: Locator, key: 'reps' | 'weightKg', index = 0) =>
  scope.locator(`[data-testid^="set-"][data-testid$="-${key}"]`).nth(index);
// Spec 0154, REQ-017 (R-42): no ✓; a set's number tells „gemacht“ or „offen“, and an open set of
// today shows its plan as the placeholder (spec 0157: no placeholder any more, the fields stay empty).
const states = (scope: Locator) => scope.locator('[data-testid^="set-state-"]');

/** Milliseconds until `check` passes. */
async function timed(check: () => Promise<void>): Promise<number> {
  const started = Date.now();
  await check();
  return Date.now() - started;
}

test('AC-001, AC-006 to AC-009, AC-012, AC-015 to AC-019: gemeinsam auf zwei Geräten, live', async ({
  page,
  browser,
}) => {
  test.setTimeout(400_000);
  const latency: Record<string, number> = {};
  await signIn(page, 'enrico', MINE);

  // AC-008: alone, no filter.
  await expect(tid(page, 'workout-page-people')).toHaveCount(0);

  // AC-001: ⋯ › „Nadja dazunehmen“: Nadja has Bankdrücken with her 10 × 30, open.
  await tid(page, 'workout-page-more').click();
  await tid(page, `workout-page-more-join:${NADJA}`).click();
  await expect(tid(page, 'workout-page-people')).toBeVisible();
  const hers = nadjasTraining();
  expect(hers).not.toBe('');
  await expect(page.getByText(/ · mit Nadja/).first()).toBeVisible();

  // AC-006: „Alle“ chosen, a table „Enrico“ and one „Nadja“ under Bankdrücken.
  await expect(tid(page, 'workout-page-people-all')).toHaveAttribute('aria-checked', 'true');
  await expect(row(page, BENCH, MINE)).toContainText('Enrico');
  await expect(row(page, BENCH, hers)).toContainText('Nadja');
  await expect(field(row(page, BENCH, hers), 'reps')).toHaveValue('');
  await expect(field(row(page, BENCH, hers), 'reps')).not.toHaveAttribute('placeholder', '10');
  await expect(field(row(page, BENCH, hers), 'weightKg')).toHaveValue('');
  await expect(field(row(page, BENCH, hers), 'weightKg')).not.toHaveAttribute('placeholder', '30');
  await expect(states(row(page, BENCH, hers)).first()).toHaveAccessibleName(/, offen$/);

  // Nadja opens her training: the same view on her phone.
  const nadja = await asNadja(browser, page, hers);
  await expect(row(nadja.page, BENCH, MINE)).toBeVisible();
  await expect(row(nadja.page, BENCH, hers)).toBeVisible();

  // AC-009 from her side: „Übung hinzufügen“ in „Alle“ is hers alone; Enrico gets „Mitmachen“,
  // live.
  await tid(nadja.page, 'training-add-exercise').click();
  await tid(nadja.page, 'exercise-picker-search-input').fill(LEGS);
  const existing = tid(nadja.page, 'exercise-picker').getByText(LEGS, { exact: true });
  if (await existing.count()) await existing.first().click();
  else {
    await tid(nadja.page, 'exercise-picker-search-create-new').click();
    await tid(nadja.page, 'exercise-picker-log-type-weight_reps').click();
    await tid(nadja.page, 'exercise-picker-create').click();
  }
  await tid(nadja.page, 'exercise-picker-add').click();
  await expect(row(nadja.page, LEGS, hers)).toBeVisible();
  latency.exercise = await timed(() =>
    expect(card(page, LEGS).locator(`[data-testid^="group-join-${MINE}-"]`)).toBeVisible({
      timeout: 30_000,
    }),
  );

  // AC-012: „Mitmachen“ gives me Beinpresse with my 10 × 80, 8 × 90, open.
  await card(page, LEGS).locator(`[data-testid^="group-join-${MINE}-"]`).click();
  await expect(field(row(page, LEGS, MINE), 'weightKg', 0)).toHaveValue('');
  await expect(field(row(page, LEGS, MINE), 'weightKg', 0)).not.toHaveAttribute(
    'placeholder',
    '80',
  );
  await expect(field(row(page, LEGS, MINE), 'weightKg', 1)).toHaveValue('');
  await expect(field(row(page, LEGS, MINE), 'weightKg', 1)).not.toHaveAttribute(
    'placeholder',
    '90',
  );
  await expect(field(row(page, LEGS, MINE), 'reps', 1)).toHaveValue('');
  await expect(field(row(page, LEGS, MINE), 'reps', 1)).not.toHaveAttribute('placeholder', '8');
  latency.join = await timed(() =>
    expect(row(nadja.page, LEGS, MINE)).toBeVisible({ timeout: 30_000 }),
  );

  // AC-015: Enrico types 32,5 into Nadja's set: on her phone without reload, ticked.
  const herWeight = field(row(page, BENCH, hers), 'weightKg');
  await herWeight.fill('32,5');
  await herWeight.blur();
  latency.edit = await timed(() =>
    expect(field(row(nadja.page, BENCH, hers), 'weightKg')).toHaveValue('32,5', {
      timeout: 30_000,
    }),
  );
  await expect(states(row(nadja.page, BENCH, hers)).first()).toHaveAccessibleName(/, gemacht$/);
  await expect(tid(nadja.page, 'workout-page-editor')).toContainText('Zuletzt geändert von Enrico');

  // AC-016: at the same moment Nadja types her Beinpresse and Enrico his: both stay.
  await row(nadja.page, LEGS, hers).locator('[data-testid^="set-add-"]').click();
  await expect(row(page, LEGS, hers).locator('[data-testid$="-reps"]')).toHaveCount(1, {
    timeout: 30_000,
  });
  const herReps = field(row(nadja.page, LEGS, hers), 'reps');
  const myReps = field(row(page, LEGS, MINE), 'reps');
  await herReps.fill('15');
  await myReps.fill('12');
  await Promise.all([herReps.blur(), myReps.blur()]);
  await expect(field(row(page, LEGS, hers), 'reps')).toHaveValue('15', { timeout: 30_000 });
  await expect(field(row(nadja.page, LEGS, MINE), 'reps')).toHaveValue('12', { timeout: 30_000 });
  await expect(field(row(page, LEGS, MINE), 'reps')).toHaveValue('12');
  await expect(field(row(nadja.page, LEGS, hers), 'reps')).toHaveValue('15');

  // AC-007: filter „Nadja“: her exercises alone, as a training of its own with „Nach oben“.
  await tid(page, `workout-page-people-${NADJA}`).click();
  await expect(page.locator('[data-testid^="group-exercise-"]:visible')).toHaveCount(0);
  const herCards = page
    .locator('[data-testid^="exercise-"]:visible')
    .filter({ has: page.locator(`[data-testid^="sets-${hers}-"]`) });
  await expect(herCards.filter({ hasText: BENCH })).toHaveCount(1);
  await expect(herCards.filter({ hasText: LEGS })).toHaveCount(1);
  await herCards.filter({ hasText: LEGS }).locator('[data-testid^="exercise-more-"]').click();
  await expect(page.getByRole('menuitem', { name: 'Nach oben' })).toBeVisible();
  await page.keyboard.press('Escape');

  // AC-018: the Mitschrift writes for Nadja (spec 0157: in the capture sheet).
  const capture = tid(page, 'capture-sheet-text');
  await tid(page, 'workout-page-capture-open').click();
  await expect(capture).toHaveAttribute('placeholder', /^Für Nadja: /);
  await capture.fill(`${BENCH} 1x10 35`);
  await tid(page, 'capture-sheet-submit').click();
  await expect(tid(page, 'capture-sheet')).toHaveCount(0);
  await expect(
    herCards.filter({ hasText: BENCH }).locator('[data-testid$="-weightKg"]'),
  ).toHaveCount(2);
  await expect(
    herCards.filter({ hasText: BENCH }).locator('[data-testid$="-weightKg"]').nth(1),
  ).toHaveValue('35');

  // AC-017, AC-019: „Alle“: my line for me, „Nadja: …“ for her, the toast names both.
  await tid(page, 'workout-page-people-all').click();
  await tid(page, 'workout-page-capture-open').click();
  await expect(capture).toHaveAttribute('placeholder', /^z\. B\./);
  await capture.fill(`${BENCH} 1x8 80\nNadja: ${BENCH} 1x8 37,5`);
  await tid(page, 'capture-sheet-submit').click();
  await expect(
    page.getByText(/Enrico: 1 Satz eingetragen · Nadja: 1 Satz eingetragen/),
  ).toBeVisible();
  await expect(field(row(page, BENCH, MINE), 'weightKg', 0)).toHaveValue('80');
  await expect(field(row(page, BENCH, hers), 'weightKg', 2)).toHaveValue('37,5');
  latency.capture = await timed(() =>
    expect(field(row(nadja.page, BENCH, hers), 'weightKg', 2)).toHaveValue('37,5', {
      timeout: 30_000,
    }),
  );

  console.log(`0151 live latency (ms): ${JSON.stringify(latency)}`);
  await nadja.context.close();
});
