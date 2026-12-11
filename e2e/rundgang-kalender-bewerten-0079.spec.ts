import { randomUUID } from 'node:crypto';

import {
  accessToken,
  createTestHousehold,
  day,
  deleteTestHousehold,
  expect,
  setNetwork,
  openInHousehold,
  rpc,
  supabaseFetch,
  test,
  tid,
  toastMessage,
  unique,
} from './helpers';
import { seedIds } from './seed-ids';

// Spec 0079, REQ-007 (Nachtrag 04.12.2026): the stars of a visit in the calendar. The line shows
// them, the entry window sets, changes and deletes the own ones with the stars of "Besuche", a
// Termin of a series is rated in its window. Everything happens in a household of its own. Spec
// 0146: the own stars are no longer deleted (no ×).

const SYNC = { timeout: 30_000 };

/** 1 = Monday … 7 = Sunday, as the series rule counts. */
function isoWeekday(date: string): number {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

test('AC-012 to AC-015: the stars of "Wie war\'s?" at the entry in the calendar, changed there', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const household = { id: '', name: `Kalender-Sterne ${unique()}` };
  household.id = await createTestHousehold(household.name);
  const token = await accessToken('enrico');
  const [mario, zoo, visit, later, series] = [
    randomUUID(),
    randomUUID(),
    randomUUID(),
    randomUUID(),
    randomUUID(),
  ];
  const termin = day(-2);
  try {
    const pulled = await rpc<{
      small: { households: { id: string; meal_slots: { id: string }[] }[] };
    }>(token, 'sync_pull', { p_request: { households: {} } });
    const slots = pulled.small.households.find((row) => row.id === household.id)?.meal_slots ?? [];
    const slotId = slots.at(-1)?.id;
    const entry = (id: string, offset: number) => ({
      kind: 'insert',
      table: 'meal_plan_entries',
      row: {
        id,
        date: day(offset),
        slot_id: slotId,
        kind: 'restaurant',
        restaurant_id: mario,
        eater_ids: [],
        sort: 0,
      },
    });
    await rpc(token, 'apply_changes', {
      p_household_id: household.id,
      p_ops: [
        { kind: 'insert', table: 'restaurants', row: { id: mario, name: 'Mario', tags: [] } },
        {
          kind: 'insert',
          table: 'activities',
          row: { id: zoo, name: 'Tierpark', name_key: 'tierpark' },
        },
        entry(visit, -1),
        entry(later, 1),
        {
          kind: 'insert',
          table: 'activity_series',
          row: {
            id: series,
            activity_id: zoo,
            rule: { type: 'weekly', every: 1, weekdays: [isoWeekday(termin)] },
            starts_on: termin,
            ends_on: termin,
            slot_id: slotId,
            eater_ids: [],
            guests: 0,
          },
        },
      ],
    });
    await openInHousehold(page, household);

    // Rated in "Wie war's?" on the overview …
    await expect(tid(page, 'today-recap-position')).toHaveText('1 von 2', SYNC);
    await tid(page, `recap-${visit}-stars-4`).click();
    await expect(toastMessage(page)).toHaveText('★ 4 für Mario', SYNC);

    // AC-012: … the line of the visit in the calendar shows it.
    await page.goto(`/kalender?tag=${day(-1)}`);
    await expect(tid(page, `entry-stars-${visit}`)).toHaveText('4,0', SYNC);
    await expect(tid(page, `entry-stars-${later}`)).toHaveCount(0);

    // AC-013: the entry window has the same stars and changes them.
    await tid(page, `entry-${visit}`).click();
    await expect(tid(page, 'entry-visit-stars')).toHaveAttribute('aria-valuenow', '4');
    await tid(page, 'entry-visit-stars-3').click();
    await expect(tid(page, 'entry-visit-stars')).toHaveAttribute('aria-valuenow', '3');
    await tid(page, 'entry-done').click();
    await expect(tid(page, 'entry-sheet')).toBeHidden();
    await expect(tid(page, `entry-stars-${visit}`)).toHaveText('3,0');
    // The same visit in "Besuche" of the restaurant.
    await page.goto(`/restaurant/${mario}`);
    await expect(tid(page, 'restaurant-history-0-stars')).toHaveAttribute(
      'aria-valuenow',
      '3',
      SYNC,
    );

    // Offline the window shows the stars, but does not change them.
    await page.goto(`/kalender?tag=${day(-1)}`);
    await tid(page, `entry-${visit}`).click();
    await expect(tid(page, 'entry-visit-stars')).toBeVisible(SYNC);
    await setNetwork(page.context(), false);
    await expect(tid(page, 'entry-visit-stars')).toHaveAttribute('aria-disabled', 'true');
    await page.context().setOffline(false);
    await expect(tid(page, 'entry-visit-stars')).not.toHaveAttribute('aria-disabled', 'true', SYNC);

    // Spec 0146, REQ-001: no × beside the own stars; the rating stays.
    await expect(tid(page, 'entry-visit-clear')).toHaveCount(0);
    await tid(page, 'entry-done').click();
    await expect(tid(page, `entry-stars-${visit}`)).toHaveText('3,0');

    // AC-014: a visit still ahead cannot be rated.
    await page.goto(`/kalender?tag=${day(1)}`);
    await tid(page, `entry-${later}`).click();
    await expect(tid(page, 'entry-sheet')).toBeVisible();
    await expect(tid(page, 'entry-visit')).toHaveCount(0);
    await tid(page, 'entry-done').click();

    // AC-015: a Termin of a series is rated in its window and becomes an entry with the stars.
    await page.goto(`/kalender?tag=${termin}`);
    await tid(page, `entry-${series}:${termin}`).click();
    await expect(tid(page, 'occurrence-sheet')).toBeVisible();
    await tid(page, 'occurrence-visit-stars-5').click();
    await expect(tid(page, 'occurrence-sheet')).toBeHidden();
    await expect(toastMessage(page)).toHaveText('★ 5 für Tierpark');
    await expect(tid(page, `entry-${series}:${termin}`)).toHaveCount(0);
    await expect(
      page.locator('[data-testid^="entry-stars-"]').filter({ hasText: '5,0' }),
    ).toHaveCount(1, SYNC);
  } finally {
    await page.context().setOffline(false);
    await deleteTestHousehold(household.id);
  }
});

test('AC-016: a recipe and an activity are rated in the calendar like a restaurant', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const household = { id: '', name: `Kalender-Arten ${unique()}` };
  household.id = await createTestHousehold(household.name, { withNadja: true });
  const token = await accessToken('enrico');
  const [soup, zoo, cooked, outing] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  const both = [seedIds['m-enrico'], seedIds['m-nadja']];
  try {
    const pulled = await rpc<{
      small: { households: { id: string; meal_slots: { id: string }[] }[] };
    }>(token, 'sync_pull', { p_request: { households: {} } });
    const slots = pulled.small.households.find((row) => row.id === household.id)?.meal_slots ?? [];
    await rpc(token, 'apply_changes', {
      p_household_id: household.id,
      p_ops: [
        {
          kind: 'insert',
          table: 'recipes',
          row: { id: soup, title: 'Linsensuppe', kind: 'recipe', servings: 2 },
        },
        {
          kind: 'insert',
          table: 'activities',
          row: { id: zoo, name: 'Tierpark', name_key: 'tierpark' },
        },
        {
          kind: 'insert',
          table: 'meal_plan_entries',
          row: {
            id: cooked,
            date: day(-1),
            slot_id: slots.at(-1)?.id,
            kind: 'recipe',
            recipe_id: soup,
            eater_ids: both,
            portions: 2,
            sort: 0,
          },
        },
        {
          kind: 'insert',
          table: 'meal_plan_entries',
          row: {
            id: outing,
            date: day(-1),
            slot_id: slots.at(0)?.id,
            kind: 'activity',
            activity_id: zoo,
            eater_ids: both,
            sort: 0,
          },
        },
      ],
    });
    await openInHousehold(page, household);
    await page.goto(`/kalender?tag=${day(-1)}`);
    for (const [id, stars] of [
      [cooked, 4],
      [outing, 5],
    ] as const) {
      await tid(page, `entry-${id}`).click();
      await expect(tid(page, 'entry-visit-stars')).toBeVisible(SYNC);
      await tid(page, `entry-visit-stars-${stars}`).click();
      await expect(tid(page, 'entry-visit-stars')).toHaveAttribute('aria-valuenow', String(stars));
      await tid(page, 'entry-done').click();
      await expect(tid(page, 'entry-sheet')).toBeHidden();
      await expect(tid(page, `entry-stars-${id}`)).toHaveText(`${stars},0`);
    }

    // AC-017: not among the eaters (the demo data of the preview): the section stays and says why.
    await rpc(token, 'apply_changes', {
      p_household_id: household.id,
      p_ops: [cooked, outing].map((id) => ({
        kind: 'patch',
        table: 'meal_plan_entries',
        id,
        changes: { eater_ids: [seedIds['m-nadja']] },
      })),
    });
    for (const [id, hint] of [
      [cooked, 'Wer isst mit?'],
      [outing, 'Wer ist dabei?'],
    ] as const) {
      await expect(tid(page, `entry-stars-${id}`)).toHaveCount(0, SYNC);
      await tid(page, `entry-${id}`).click();
      await expect(tid(page, 'entry-visit')).toBeVisible();
      await expect(tid(page, 'entry-visit-hint')).toContainText(hint);
      await expect(tid(page, 'entry-visit-stars')).toHaveCount(0);
      await tid(page, 'entry-done').click();
      await expect(tid(page, 'entry-sheet')).toBeHidden();
    }
  } finally {
    await supabaseFetch('/rest/v1/rpc/remove_member', {
      method: 'POST',
      token,
      body: { household_id: household.id, profile_id: seedIds['m-nadja'] },
    });
    await deleteTestHousehold(household.id);
  }
});
