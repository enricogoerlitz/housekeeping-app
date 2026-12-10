import { randomUUID } from 'node:crypto';

import { formatLongDate, isoWeekday, seriesRuleLabel } from '@housekeeping/core';

import {
  accessToken,
  createTestHousehold,
  day,
  deleteTestHousehold,
  expect,
  openInHousehold,
  rpc,
  setNetwork,
  test,
  tid,
  unique,
} from './helpers';

// Spec 0122 "Geplant": the coming times above "Besuche", every single entry and only the next
// Termin of a series; a row opens that entry's window in the calendar. A household of its own.

const SYNC = { timeout: 30_000 };

test('AC-001, AC-002, AC-005, AC-006, AC-011 to AC-013: "Geplant" on a restaurant and an activity', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const household = { id: '', name: `Vorschau Geplant ${unique()}` };
  household.id = await createTestHousehold(household.name);
  const token = await accessToken('enrico');
  const [mondo, bouldern, yoga, series] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  const [soon, later, past, now] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  // Weekly on the weekday five days ahead: its next Termin is in five days.
  const weekday = isoWeekday(day(5));
  try {
    const pulled = await rpc<{
      small: { households: { id: string; meal_slots: { id: string }[] }[] };
    }>(token, 'sync_pull', { p_request: { households: {} } });
    const slot = pulled.small.households
      .find((row) => row.id === household.id)
      ?.meal_slots.at(-1)?.id;
    const atMondo = (id: string, offset: number, startsAt?: string) => ({
      kind: 'insert',
      table: 'meal_plan_entries',
      row: {
        id,
        date: day(offset),
        slot_id: slot,
        kind: 'restaurant',
        restaurant_id: mondo,
        eater_ids: [],
        sort: 0,
        ...(startsAt ? { starts_at: startsAt } : {}),
      },
    });
    await rpc(token, 'apply_changes', {
      p_household_id: household.id,
      p_ops: [
        { kind: 'insert', table: 'restaurants', row: { id: mondo, name: 'Mondo', tags: [] } },
        {
          kind: 'insert',
          table: 'activities',
          row: { id: bouldern, name: 'Bouldern', name_key: 'bouldern' },
        },
        { kind: 'insert', table: 'activities', row: { id: yoga, name: 'Yoga', name_key: 'yoga' } },
        atMondo(later, 14),
        atMondo(soon, 2, '19:30'),
        atMondo(past, -7),
        atMondo(now, 0),
        {
          kind: 'insert',
          table: 'activity_series',
          row: {
            id: series,
            activity_id: bouldern,
            rule: { type: 'weekly', every: 1, weekdays: [weekday] },
            starts_on: day(-14),
            slot_id: slot,
            eater_ids: [],
            guests: 0,
          },
        },
      ],
    });
    await openInHousehold(page, household);

    // AC-001: the two coming times by day; today's and the past one stay under "Besuche" (AC-002).
    await page.goto(`/restaurant/${mondo}`);
    const planned = tid(page, 'restaurant-history-planned');
    await expect(planned).toBeVisible(SYNC);
    await expect(tid(page, 'restaurant-history-planned-0')).toContainText(formatLongDate(day(2)));
    await expect(tid(page, 'restaurant-history-planned-0')).toContainText('in 2 Tagen · 19:30');
    await expect(tid(page, 'restaurant-history-planned-1')).toContainText(formatLongDate(day(14)));
    await expect(tid(page, 'restaurant-history-planned-1')).toContainText('in 14 Tagen');
    await expect(tid(page, 'restaurant-history-planned-2')).toHaveCount(0);
    await expect(tid(page, 'restaurant-history-0')).toContainText('heute');
    await expect(tid(page, 'restaurant-history-1')).toContainText('vor 7 Tagen');
    await expect(tid(page, 'restaurant-history-2')).toHaveCount(0);

    // AC-005, AC-011: without network the row still opens the calendar in its week with the
    // entry's window, all from the cache.
    await setNetwork(page.context(), false);
    await expect(planned).toBeVisible();
    await tid(page, 'restaurant-history-planned-0').click();
    await expect(page).toHaveURL(new RegExp(`/kalender\\?.*eintrag=${soon}`));
    await expect(page).toHaveURL(new RegExp(`tag=${day(2)}`));
    await expect(tid(page, 'entry-sheet')).toBeVisible(SYNC);
    await setNetwork(page.context(), true);

    // AC-006: the series only with its next Termin, marked as series.
    await page.goto(`/aktivitaet/${bouldern}`);
    await expect(tid(page, 'activity-history-planned')).toBeVisible(SYNC);
    const row = tid(page, 'activity-history-planned-0');
    await expect(row).toContainText(formatLongDate(day(5)));
    const rhythm = seriesRuleLabel({ type: 'weekly', every: 1, weekdays: [weekday] }, day(-14));
    await expect(row).toContainText(`in 5 Tagen · Serie, ${rhythm}`);
    await expect(tid(page, 'activity-history-planned-1')).toHaveCount(0);

    // AC-012: the row opens the window of that Termin.
    await row.click();
    await expect(page).toHaveURL(new RegExp(`serie=${series}`));
    await expect(page).toHaveURL(new RegExp(`termin=${day(5)}`));
    await expect(tid(page, 'occurrence-sheet')).toBeVisible(SYNC);

    // Entscheidung 2: nothing planned, no section.
    await page.goto(`/aktivitaet/${yoga}`);
    await expect(tid(page, 'activity-history')).toBeVisible(SYNC);
    await expect(tid(page, 'activity-history-planned')).toHaveCount(0);

    // AC-013: an entry removed on another device leaves "Geplant" after the sync.
    await page.goto(`/restaurant/${mondo}`);
    await expect(tid(page, 'restaurant-history-planned-1')).toBeVisible(SYNC);
    await rpc(token, 'apply_changes', {
      p_household_id: household.id,
      p_ops: [{ kind: 'delete', table: 'meal_plan_entries', id: later }],
    });
    await expect(tid(page, 'restaurant-history-planned-1')).toHaveCount(0, SYNC);
    await expect(tid(page, 'restaurant-history-planned-0')).toBeVisible();
  } finally {
    await deleteTestHousehold(household.id);
  }
});
