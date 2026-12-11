import { randomUUID } from 'node:crypto';

import { isoWeekday } from '@housekeeping/core';

import {
  accessToken,
  createTestHousehold,
  day,
  deleteTestHousehold,
  expect,
  isPhone,
  openInHousehold,
  rpc,
  setNetwork,
  test,
  tid,
  toastMessage,
  unique,
} from './helpers';

// Spec 0125: a "Geplant" row opens the calendar's window of its entry (or series Termin) over the
// page of the recipe, restaurant or activity, phone and desktop alike. A household of its own.

const SYNC = { timeout: 30_000 };
const household = { id: '', name: `Dialog ${unique()}` };
const [mondo, bouldern, lasagne, pastaabend, series] = [
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
];
const [soon, later, withCollection, ownLasagne] = [
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
];
let token = '';
let slot = '';

test.beforeAll(async () => {
  household.id = await createTestHousehold(household.name);
  token = await accessToken('enrico');
  const pulled = await rpc<{
    small: { households: { id: string; meal_slots: { id: string }[] }[] };
  }>(token, 'sync_pull', { p_request: { households: {} } });
  slot =
    pulled.small.households.find((row) => row.id === household.id)?.meal_slots.at(-1)?.id ?? '';
  const entry = (id: string, offset: number, target: Record<string, unknown>) => ({
    kind: 'insert',
    table: 'meal_plan_entries',
    row: { id, date: day(offset), slot_id: slot, eater_ids: [], sort: 0, ...target },
  });
  await rpc(token, 'apply_changes', {
    p_household_id: household.id,
    p_ops: [
      {
        kind: 'insert',
        table: 'restaurants',
        row: { id: mondo, name: 'Dialog Mondo', tags: [] },
      },
      {
        kind: 'insert',
        table: 'activities',
        row: { id: bouldern, name: 'Dialog Bouldern', name_key: 'dialog bouldern' },
      },
      {
        kind: 'insert',
        table: 'recipes',
        row: { id: lasagne, title: 'Dialog Lasagne', kind: 'recipe', servings: 2 },
      },
      {
        kind: 'insert',
        table: 'recipes',
        row: {
          id: pastaabend,
          title: 'Dialog Pastaabend',
          kind: 'collection',
          course: null,
          servings: 2,
        },
      },
      {
        kind: 'insert',
        table: 'collection_recipes',
        row: { id: randomUUID(), collection_id: pastaabend, recipe_id: lasagne, sort: 0 },
      },
      entry(soon, 2, { kind: 'restaurant', restaurant_id: mondo, starts_at: '19:30' }),
      entry(later, 14, { kind: 'restaurant', restaurant_id: mondo }),
      entry(withCollection, 1, { kind: 'recipe', recipe_id: pastaabend, portions: 2 }),
      entry(ownLasagne, 3, { kind: 'recipe', recipe_id: lasagne, portions: 2 }),
      {
        kind: 'insert',
        table: 'activity_series',
        row: {
          id: series,
          activity_id: bouldern,
          rule: { type: 'weekly', every: 1, weekdays: [isoWeekday(day(5))] },
          starts_on: day(-14),
          slot_id: slot,
          eater_ids: [],
          guests: 0,
        },
      },
    ],
  });
});

test.afterAll(async () => {
  if (household.id) await deleteTestHousehold(household.id);
});

test('AC-001, AC-002, AC-004, AC-007, AC-009, AC-010: an entry opens over the restaurant', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await openInHousehold(page, household);
  await page.goto(`/restaurant/${mondo}`);
  const row = tid(page, 'restaurant-history-planned-0');
  await expect(row).toBeVisible(SYNC);

  // AC-001: the window over the page, the address the page's with the window added.
  await row.click();
  const sheet = tid(page, 'entry-sheet');
  await expect(sheet).toBeVisible();
  await expect(tid(page, 'entry-sheet-title')).toHaveText('Dialog Mondo');
  await expect(page).toHaveURL(new RegExp(`/restaurant/${mondo}\\?.*eintrag=${soon}`));
  await expect(tid(page, 'restaurant-screen')).toBeAttached();
  // AC-007: no button to the page it stands over.
  await expect(tid(page, 'entry-open-restaurant')).toHaveCount(0);

  // AC-002: Back closes the window, the page stays.
  await page.goBack();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/restaurant/${mondo}$`));
  await expect(row).toBeVisible();

  // AC-004: offline the window opens from the cache, its fields greyed out with the hint.
  await setNetwork(page.context(), false);
  await row.click();
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText('Offline – zum Bearbeiten brauchst du Netz');
  await expect(tid(page, 'entry-note-input')).not.toBeEditable();
  await tid(page, 'entry-done').click();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/restaurant/${mondo}$`));
  await setNetwork(page.context(), true);

  // AC-009: "Entfernen" closes the window and the row leaves "Geplant"; the page stays.
  await tid(page, 'restaurant-history-planned-1').click();
  await expect(page).toHaveURL(new RegExp(`eintrag=${later}`));
  await tid(page, 'entry-remove').click();
  await tid(page, 'confirm-remove-entry-confirm').click();
  await expect(sheet).toBeHidden();
  await expect(tid(page, 'restaurant-history-planned-1')).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/restaurant/${mondo}$`));

  // AC-010: removed on another device while open: the window closes, the row goes.
  await row.click();
  await expect(sheet).toBeVisible();
  await rpc(token, 'apply_changes', {
    p_household_id: household.id,
    p_ops: [{ kind: 'delete', table: 'meal_plan_entries', id: soon }],
  });
  await expect(sheet).toBeHidden(SYNC);
  await expect(tid(page, 'restaurant-history-planned')).toHaveCount(0);
  await expect(tid(page, 'restaurant-screen')).toBeVisible();
});

test('AC-003, AC-005: a series Termin opens over the activity; an unknown entry gives a hint', async ({
  page,
}) => {
  await openInHousehold(page, household);
  await page.goto(`/aktivitaet/${bouldern}`);
  const row = tid(page, 'activity-history-planned-0');
  await expect(row).toBeVisible(SYNC);
  await row.click();
  await expect(tid(page, 'occurrence-sheet')).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/aktivitaet/${bouldern}\\?.*serie=${series}`));
  await expect(page).toHaveURL(new RegExp(`termin=${day(5)}`));
  await expect(tid(page, 'occurrence-open-activity')).toHaveCount(0);
  await page.goBack();
  await expect(tid(page, 'occurrence-sheet')).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/aktivitaet/${bouldern}$`));

  // AC-005: an entry that is gone: the page without a window, and a hint.
  await page.goto(`/aktivitaet/${bouldern}?eintrag=${randomUUID()}`);
  await expect(toastMessage(page)).toHaveText('Diesen Eintrag gibt es nicht mehr', SYNC);
  await expect(tid(page, 'entry-sheet')).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/aktivitaet/${bouldern}$`));
});

test('AC-008: a collection keeps "Sammlung öffnen", the own recipe has no "Rezept öffnen"', async ({
  page,
}) => {
  await openInHousehold(page, household);
  await page.goto(`/rezept/${lasagne}`);
  await expect(tid(page, 'recipe-history-planned-1')).toBeVisible(SYNC);
  await tid(page, 'recipe-history-planned-0').click();
  await expect(tid(page, 'entry-sheet')).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/rezept/${lasagne}\\?.*eintrag=${withCollection}`));
  await expect(tid(page, 'entry-open-recipe')).toHaveText('Sammlung öffnen');
  await tid(page, 'entry-done').click();
  await expect(tid(page, 'entry-sheet')).toBeHidden();
  await tid(page, 'recipe-history-planned-1').click();
  await expect(tid(page, 'entry-sheet')).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`eintrag=${ownLasagne}`));
  await expect(tid(page, 'entry-open-recipe')).toHaveCount(0);
});

test('AC-006: beside the list in "Erleben" the window opens over it', async ({ page }) => {
  test.skip(isPhone(page), 'the list and the restaurant stand side by side only on wide screens');
  await openInHousehold(page, household);
  await page.goto(`/erleben?ansicht=restaurants&restaurant=${mondo}`);
  const split = tid(page, 'restaurants-split');
  await expect(split).toBeVisible(SYNC);
  // Tomorrow: the first row, whatever the other tests left of Mondo.
  const again = randomUUID();
  await rpc(token, 'apply_changes', {
    p_household_id: household.id,
    p_ops: [
      {
        kind: 'insert',
        table: 'meal_plan_entries',
        row: {
          id: again,
          date: day(1),
          slot_id: slot,
          kind: 'restaurant',
          restaurant_id: mondo,
          eater_ids: [],
          sort: 0,
        },
      },
    ],
  });
  await split.getByTestId('restaurant-history-planned-0').click(SYNC);
  await expect(tid(page, 'entry-sheet')).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/erleben\\?.*eintrag=${again}`));
  await expect(page).toHaveURL(new RegExp(`restaurant=${mondo}`));
  await page.goBack();
  await expect(tid(page, 'entry-sheet')).toBeHidden();
  await expect(split).toBeVisible();
});
