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
  TODAY,
  tripRow,
} from './helpers';
import { seedIds } from './seed-ids';

// Spec 0100 — "Reisen": the filter "Zeitraum" as a tree of years and months with several choices.
// In a household of its own with one trip last year and two this year, so the demo data stays
// untouched. Runs at both widths: a panel at the button on the desktop, a small window on phones.

const ENRICO_ID = seedIds['m-enrico'];
const YEAR = TODAY.slice(0, 4);
const LAST_YEAR = String(Number(YEAR) - 1);
const MARCH = `${YEAR}-03`;
const TRIPS = [
  { note: 'Toskana', from: `${LAST_YEAR}-07-10`, to: `${LAST_YEAR}-07-20` },
  { note: 'Ostsee', from: `${YEAR}-03-05`, to: `${YEAR}-03-08` },
  { note: 'Schweden', from: `${YEAR}-08-01`, to: `${YEAR}-08-14` },
];
const name = `Zeitraum ${randomUUID().slice(0, 8)}`;
let household = '';

test.beforeAll(async () => {
  household = await createTestHousehold(name);
  await rpc(await accessToken('enrico'), 'apply_changes', {
    p_household_id: household,
    p_ops: TRIPS.flatMap((trip) => {
      const id = randomUUID();
      return [
        {
          kind: 'insert',
          table: 'trips',
          row: { id, from_on: trip.from, to_on: trip.to, note: trip.note },
        },
        {
          kind: 'insert',
          table: 'trip_members',
          row: { id: randomUUID(), trip_id: id, member_id: ENRICO_ID },
        },
      ];
    }),
  });
});
test.afterAll(async () => {
  if (household) await deleteTestHousehold(household);
});

async function openTrips(page: Page, query = ''): Promise<void> {
  await openInHousehold(page, { id: household, name });
  await page.goto(`/reisen${query}`);
  await expect(tid(page, 'trips-period')).toBeVisible();
}

/** "Fertig" of the panel, on phones ✕ of the window (spec 0187, AC-012). */
async function closePeriod(page: Page): Promise<void> {
  await tid(page, 'trips-period-done').or(tid(page, 'trips-period-panel-close')).click();
}

async function expectTrips(page: Page, shown: string[]): Promise<void> {
  for (const trip of TRIPS) {
    if (shown.includes(trip.note)) await expect(tripRow(page, trip.note)).toBeVisible();
    else await expect(tripRow(page, trip.note)).toHaveCount(0);
  }
}

/** The address holds the list as `a,b`, the comma possibly encoded. */
const zeitraum = (...periods: string[]) => new RegExp(`zeitraum=${periods.join('(,|%2C)')}$`);

test('AC-001: "Zeitraum" lists the years with trips, newest first and folded', async ({ page }) => {
  await openTrips(page);
  await expect(tid(page, 'trips-period')).toHaveText(/Alle Zeiträume/);
  await tid(page, 'trips-period').click();
  const year = tid(page, `trips-period-year-${YEAR}`);
  const lastYear = tid(page, `trips-period-year-${LAST_YEAR}`);
  await expect(year).toBeVisible();
  await expect(lastYear).toBeVisible();
  // The window is still sliding in: a trial click waits until a row stands still.
  await year.click({ trial: true });
  await lastYear.click({ trial: true });
  const yearBox = await year.boundingBox();
  const lastYearBox = await lastYear.boundingBox();
  expect(yearBox && lastYearBox && yearBox.y < lastYearBox.y).toBe(true);
  await expect(tid(page, `trips-period-month-${MARCH}`)).toHaveCount(0);
  await expect(tid(page, 'trips-period-alle')).toHaveAttribute('aria-checked', 'true');
});

test('AC-002: two years show the trips of both; the choice stays on reload', async ({ page }) => {
  await openTrips(page);
  await tid(page, 'trips-period').click();
  await tid(page, `trips-period-year-${LAST_YEAR}-open`).click();
  await expect(page).toHaveURL(zeitraum(LAST_YEAR));
  await tid(page, `trips-period-year-${YEAR}-open`).click();
  await expect(page).toHaveURL(zeitraum(LAST_YEAR, YEAR));
  await expect(tid(page, `trips-period-year-${YEAR}-open`)).toHaveAttribute('aria-checked', 'true');
  await closePeriod(page);
  await expect(tid(page, 'trips-period')).toHaveText(new RegExp(`${LAST_YEAR}, ${YEAR}`));
  await expectTrips(page, ['Toskana', 'Ostsee', 'Schweden']);
  await page.reload();
  await expect(tid(page, 'trips-period')).toHaveText(new RegExp(`${LAST_YEAR}, ${YEAR}`));
});

test('AC-003: a month of an unfolded year shows only the trips starting in it', async ({
  page,
}) => {
  await openTrips(page);
  await tid(page, 'trips-period').click();
  await tid(page, `trips-period-year-${YEAR}-toggle`).click();
  await expect(tid(page, `trips-period-month-${YEAR}-08`)).toBeVisible();
  await expect(tid(page, `trips-period-month-${LAST_YEAR}-07`)).toHaveCount(0);
  await tid(page, `trips-period-month-${MARCH}`).click();
  await expect(page).toHaveURL(zeitraum(MARCH));
  await closePeriod(page);
  await expect(tid(page, 'trips-period')).toHaveText(new RegExp(`März ${YEAR}`));
  await expectTrips(page, ['Ostsee']);
});

test('AC-004: a month tapped in a chosen year becomes the only choice', async ({ page }) => {
  await openTrips(page, `?zeitraum=${YEAR}`);
  await tid(page, 'trips-period').click();
  await expect(tid(page, `trips-period-year-${YEAR}-open`)).toHaveAttribute('aria-checked', 'true');
  await tid(page, `trips-period-year-${YEAR}-toggle`).click();
  const march = tid(page, `trips-period-month-${MARCH}`);
  await expect(march).toHaveAttribute('aria-checked', 'true');
  await march.click();
  await expect(page).toHaveURL(zeitraum(MARCH));
  await expect(tid(page, `trips-period-year-${YEAR}-open`)).toHaveAttribute(
    'aria-checked',
    'false',
  );
  await expect(march).toHaveAttribute('aria-checked', 'true');
  await expect(tid(page, `trips-period-month-${YEAR}-08`)).toHaveAttribute('aria-checked', 'false');
  await closePeriod(page);
  await expect(tid(page, 'trips-period')).toHaveText(new RegExp(`März ${YEAR}`));
});

test('AC-007: all months of a year tick the year; tapping it then chooses none of it', async ({
  page,
}) => {
  await openTrips(page, `?zeitraum=${MARCH}`);
  await tid(page, 'trips-period').click();
  const year = tid(page, `trips-period-year-${YEAR}-open`);
  await expect(year).toHaveAttribute('aria-checked', 'false');
  await tid(page, `trips-period-month-${YEAR}-08`).click();
  await expect(year).toHaveAttribute('aria-checked', 'true');
  await year.click();
  await expect(year).toHaveAttribute('aria-checked', 'false');
  await expect(tid(page, `trips-period-month-${MARCH}`)).toHaveAttribute('aria-checked', 'false');
  await expect(tid(page, 'trips-period-alle')).toHaveAttribute('aria-checked', 'true');
});

test('AC-006: a choice without trips says so and offers "Alle Zeiträume"', async ({ page }) => {
  await openTrips(page, '?zeitraum=2001');
  await expect(tid(page, 'trips-period-empty')).toContainText('Nichts in diesem Zeitraum.');
  await tid(page, 'trips-period-all').click();
  await expect(page).not.toHaveURL(/zeitraum=/);
  await expectTrips(page, ['Toskana', 'Ostsee', 'Schweden']);
});
