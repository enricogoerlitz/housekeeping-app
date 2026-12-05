import { randomUUID } from 'node:crypto';

import type { Page } from '@playwright/test';

import {
  accessToken,
  createTestHousehold,
  deleteTestHousehold,
  expect,
  openInHousehold,
  rpc,
  test,
  tid,
  unique,
} from './helpers';

// Spec 0084 — the Termine of a series in month and year, as in the week: the markers of the days
// and the day window of the chosen day. Everything in a household of its own, on fixed days in
// February 2027 (the household is empty, so "today" does not matter).

const SYNC = { timeout: 30_000 };

interface Setup {
  household: { id: string; name: string };
  series: string;
  single: string;
}

/**
 * "Sport" Mondays and Thursdays from 04.01.2027 (before February) to 18.02.2027 (inside it); the
 * Monday 08.02. cancelled, the Thursday 11.02. moved to Saturday 13.02.; a single "Sport" on the
 * series' Thursday 04.02.
 */
async function setUp(): Promise<Setup> {
  const household = { id: '', name: `Serie-Monat ${unique()}` };
  household.id = await createTestHousehold(household.name);
  const token = await accessToken('enrico');
  const [sport, series, single] = [randomUUID(), randomUUID(), randomUUID()];
  const pulled = await rpc<{
    small: { households: { id: string; meal_slots: { id: string }[] }[] };
  }>(token, 'sync_pull', { p_request: { households: {} } });
  const slots = pulled.small.households.find((row) => row.id === household.id)?.meal_slots ?? [];
  await rpc(token, 'apply_changes', {
    p_household_id: household.id,
    p_ops: [
      { kind: 'insert', table: 'activities', row: { id: sport, name: 'Sport', name_key: 'sport' } },
      {
        kind: 'insert',
        table: 'activity_series',
        row: {
          id: series,
          activity_id: sport,
          rule: { type: 'weekly', every: 1, weekdays: [1, 4] },
          starts_on: '2027-01-04',
          ends_on: '2027-02-18',
          slot_id: slots.at(-1)?.id,
          note: 'Halle',
          eater_ids: [],
          guests: 0,
        },
      },
      {
        kind: 'insert',
        table: 'activity_series_exceptions',
        row: { id: randomUUID(), series_id: series, on_date: '2027-02-08' },
      },
      {
        kind: 'insert',
        table: 'activity_series_exceptions',
        row: { id: randomUUID(), series_id: series, on_date: '2027-02-11', moved_to: '2027-02-13' },
      },
      {
        kind: 'insert',
        table: 'meal_plan_entries',
        row: {
          id: single,
          date: '2027-02-04',
          slot_id: slots[0]?.id,
          kind: 'activity',
          activity_id: sport,
          note: 'Lauf',
          eater_ids: [],
          sort: 0,
        },
      },
    ],
  });
  return { household, series, single };
}

/** Signs in, makes the household active and opens `path` of the calendar. */
async function openCalendar(page: Page, setup: Setup, path: string) {
  await openInHousehold(page, setup.household);
  await page.goto(path);
}

/** The day window shows the day `title` with these entries, or empty without any. */
async function panelShows(page: Page, title: string, ids: string[]) {
  const panel = tid(page, 'day-panel');
  await expect(tid(page, 'day-panel-title')).toContainText(title);
  for (const id of ids) await expect(panel.getByTestId(`entry-${id}`)).toBeVisible(SYNC);
  if (ids.length === 0) await expect(tid(page, 'day-panel-empty')).toBeVisible();
  else await expect(tid(page, 'day-panel-empty')).toBeHidden();
}

test.describe('phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test('AC-001, AC-003, AC-004, AC-005, AC-006: the month marks the Termine and the day window shows the chosen day', async ({
    page,
  }) => {
    test.skip(test.info().project.name !== 'phone', 'runs in the phone project');
    test.setTimeout(120_000);
    const setup = await setUp();
    const termin = (on: string) => `${setup.series}:${on}`;
    try {
      await openCalendar(page, setup, '/kalender?ansicht=monat&tag=2027-02-01');
      // AC-001: the days of the series carry the activity; the cancelled one and those after the
      // end do not; the moved one stands on its new day.
      await expect(tid(page, 'month-day-2027-02-15')).toHaveAttribute(
        'aria-label',
        /Aktivität/,
        SYNC,
      );
      await expect(tid(page, 'month-day-2027-02-01')).toHaveAttribute('aria-label', /Aktivität/);
      await expect(tid(page, 'month-day-2027-02-13')).toHaveAttribute('aria-label', /Aktivität/);
      for (const date of ['2027-02-08', '2027-02-11', '2027-02-22'])
        await expect(tid(page, `month-day-${date}`)).not.toHaveAttribute('aria-label', /Aktivität/);
      await expect(tid(page, 'month-day-2027-02-04')).toHaveAttribute(
        'aria-label',
        /2 Aktivitäten/,
      );

      // AC-003: a tap on a day of the series shows that day with its Termin.
      await tid(page, 'month-day-2027-02-15').click();
      await panelShows(page, '15. Februar', [termin('2027-02-15')]);
      // AC-006: single entry and Termin on one day, both.
      await tid(page, 'month-day-2027-02-04').click();
      await panelShows(page, '4. Februar', [setup.single, termin('2027-02-04')]);
      // AC-005: the moved Termin on its new day, nothing on its old day or the cancelled one.
      await tid(page, 'month-day-2027-02-13').click();
      await panelShows(page, '13. Februar', [termin('2027-02-11')]);
      await tid(page, 'month-day-2027-02-11').click();
      await panelShows(page, '11. Februar', []);
      await tid(page, 'month-day-2027-02-08').click();
      await panelShows(page, '8. Februar', []);
      // AC-004: after the end of the series nothing.
      await tid(page, 'month-day-2027-02-22').click();
      await panelShows(page, '22. Februar', []);

      // AC-002 on the phone: the year marks the same days.
      await page.goto('/kalender?ansicht=jahr&tag=2027-02-01');
      await expect(tid(page, 'year-planned-2027-02-15')).toBeVisible(SYNC);
      await expect(tid(page, 'year-planned-2027-01-04')).toBeVisible();
      await expect(tid(page, 'year-planned-2027-02-08')).toHaveCount(0);
    } finally {
      await deleteTestHousehold(setup.household.id);
    }
  });
});

test.describe('desktop', () => {
  test('AC-002, AC-003, AC-004, AC-005: the year marks the Termine and the day window shows the chosen day', async ({
    page,
  }) => {
    test.skip(test.info().project.name !== 'desktop', 'runs in the desktop project');
    test.setTimeout(120_000);
    const setup = await setUp();
    const termin = (on: string) => `${setup.series}:${on}`;
    try {
      await openCalendar(page, setup, '/kalender?ansicht=jahr&tag=2027-02-01');
      // AC-002: a dot on every day of the series, from January (start before February) to its end.
      for (const date of ['2027-01-04', '2027-01-07', '2027-02-01', '2027-02-13', '2027-02-18'])
        await expect(tid(page, `year-planned-${date}`)).toBeVisible(SYNC);
      // AC-004, AC-005: none after the end, on the cancelled day or the moved Termin's old day.
      for (const date of ['2027-02-08', '2027-02-11', '2027-02-22', '2027-02-25'])
        await expect(tid(page, `year-planned-${date}`)).toHaveCount(0);

      // AC-003: a click on a day of the series shows that day with its Termin.
      await tid(page, 'year-day-2027-02-15').click();
      await panelShows(page, '15. Februar', [termin('2027-02-15')]);
      await tid(page, 'year-day-2027-02-13').click();
      await panelShows(page, '13. Februar', [termin('2027-02-11')]);
      await tid(page, 'year-day-2027-02-22').click();
      await panelShows(page, '22. Februar', []);

      // AC-001 at desktop width: the month shows the Termin in the day's tile.
      await page.goto('/kalender?ansicht=monat&tag=2027-02-01');
      await expect(
        tid(page, 'month-cell-2027-02-15').getByTestId(`entry-${termin('2027-02-15')}`),
      ).toBeVisible(SYNC);
    } finally {
      await deleteTestHousehold(setup.household.id);
    }
  });
});
