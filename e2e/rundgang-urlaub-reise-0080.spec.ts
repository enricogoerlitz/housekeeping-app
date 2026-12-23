import { randomUUID } from 'node:crypto';

import { choreDayLabel } from '@housekeeping/core';
import type { Page } from '@playwright/test';

import {
  accessToken,
  createTestHousehold,
  day,
  deleteTestHousehold,
  ENRICO,
  expect,
  openInHousehold,
  rpc,
  test,
  tid,
  tidPrefix,
  toastMessage,
  TODAY,
  tripRow,
} from './helpers';
import { seedIds } from './seed-ids';

// Spec 0080 — "Urlaub & Reisen": an entry is a "Reise" or an "Urlaub"; only a Reise moves chores,
// and a moved chore says why. In a household of its own, so the demo data stays untouched.

const ENRICO_ID = seedIds['m-enrico'];
const DUE = day(3);
const choreId = randomUUID();
/** Due today and over before the trip starts, so only a hand moves it. */
const binId = randomUUID();
const name = `Urlaub ${randomUUID().slice(0, 8)}`;
let household = '';

test.beforeAll(async () => {
  household = await createTestHousehold(name);
  await rpc(await accessToken('enrico'), 'apply_changes', {
    p_household_id: household,
    p_ops: [
      {
        kind: 'insert',
        table: 'chores',
        row: {
          id: choreId,
          title: 'Bad putzen',
          recurrence: { type: 'everyMonths', every: 1 },
          assignment: { type: 'fixed', memberId: ENRICO_ID },
          effort: 1,
          next_due_on: DUE,
          next_assignee_id: ENRICO_ID,
        },
      },
      {
        kind: 'insert',
        table: 'chores',
        row: {
          id: binId,
          title: 'Müll rausbringen',
          recurrence: { type: 'everyMonths', every: 1 },
          assignment: { type: 'fixed', memberId: ENRICO_ID },
          effort: 1,
          next_due_on: TODAY,
          next_assignee_id: ENRICO_ID,
        },
      },
    ],
  });
});
test.afterAll(async () => {
  if (household) await deleteTestHousehold(household);
});

async function pick(page: Page, field: 'from' | 'to', date: string): Promise<void> {
  if (field === 'from') await tid(page, 'trip-from').click();
  // `isVisible` does not wait: the calendar must be drawn before it decides to page on.
  await expect(tidPrefix(page, 'range-day-').first()).toBeVisible();
  if (!(await tid(page, `range-day-${date}`).isVisible())) await tid(page, 'range-next').click();
  await tid(page, `range-day-${date}`).click();
}

test('AC-001, AC-003, AC-004, AC-006: a holiday leaves the chore, as a trip it moves and says why', async ({
  page,
}) => {
  const chore = `/haushalt?ansicht=alle&aufgabe=${choreId}`;
  await openInHousehold(page, { id: household, name });
  await page.goto('/reisen');
  await tid(page, 'trips-new').click();
  await expect(tid(page, 'trip-kind-trip')).toHaveAttribute('aria-checked', 'true');
  await tid(page, 'trip-kind-holiday').click();
  await expect(tid(page, 'trip-sheet')).toContainText('Urlaub eintragen');
  await pick(page, 'from', day(2));
  await pick(page, 'to', day(5));
  await tid(page, 'trip-save').click();
  await expect(tid(page, 'trip-sheet')).toHaveCount(0);

  await page.goto(chore);
  await expect(tid(page, 'chore-next')).toContainText(choreDayLabel(DUE, TODAY));
  await expect(tid(page, 'chore-reason-trip')).toHaveCount(0);

  await page.goto('/reisen');
  await page.getByText('Urlaub', { exact: true }).first().click();
  await expect(tid(page, 'trip-window')).not.toContainText('Packliste');
  await tid(page, 'trip-kind-trip').click();
  await tid(page, 'trip-save').click();
  // Spec 0172, REQ-001: only the chore that moves is said, not the saving.
  // Spec 0205, REQ-015: with its name.
  await expect(toastMessage(page)).toContainText('1 Aufgabe verschiebt sich: ');
  await expect(tid(page, 'trip-window')).toContainText('Noch keine Packliste');

  await page.goto(chore);
  await expect(tid(page, 'chore-next')).toContainText(choreDayLabel(day(6), TODAY));
  await expect(tid(page, 'chore-reason-trip')).toContainText(
    `Verschoben von ${choreDayLabel(DUE, TODAY)}: `,
  );
  await expect(tid(page, 'chore-reason-trip')).toContainText(
    `ist auf Reise bis ${choreDayLabel(day(5), TODAY)}`,
  );
  await tid(page, 'chore-reason-trip-trip').click();
  await expect(tid(page, 'trip-window')).toBeVisible();
});

test('AC-007, AC-008: "Später" → "Morgen" says from when, by whom and when; done, the reason is gone', async ({
  page,
}) => {
  await openInHousehold(page, { id: household, name });
  await page.goto(`/haushalt?ansicht=alle&aufgabe=${binId}`);
  await expect(tid(page, 'chore-next')).toBeVisible();
  await expect(tid(page, 'chore-reason-hand')).toHaveCount(0);
  await tid(page, 'chore-postpone').click();
  await tid(page, 'chore-postpone-plus1').click();
  const today = choreDayLabel(TODAY, TODAY);
  await expect(toastMessage(page)).toContainText(`Verschoben auf ${choreDayLabel(day(1), TODAY)}`);
  await page.goto(`/haushalt?ansicht=alle&aufgabe=${binId}`);
  await expect(tid(page, 'chore-reason-hand')).toHaveText(
    `Verschoben von ${today} (${ENRICO}, heute)`,
  );
  // Review 03.12., finding 4: the row in the list says the new day first.
  await expect(tid(page, `chore-${binId}-reason-hand`)).toHaveText(
    `${choreDayLabel(day(1), TODAY)} · verschoben von ${today} (${ENRICO}, heute)`,
  );
  await tid(page, 'chore-done').click();
  await expect(tid(page, 'chore-reason-hand')).toHaveCount(0);
});

test('AC-009: a trip’s packing list is hidden as "Urlaub" and back unchanged as "Reise"', async ({
  page,
}) => {
  await openInHousehold(page, { id: household, name });
  await page.goto('/reisen');
  await tid(page, 'trips-new').click();
  await tid(page, 'trip-bag-new').click();
  await tid(page, 'trip-bag-new-name').fill('Zelt');
  await tid(page, 'trip-bag-new-save').click();
  await pick(page, 'from', day(8));
  await pick(page, 'to', day(9));
  await tid(page, 'trip-note').fill('Camping');
  await tid(page, 'trip-save').click();
  await expect(tid(page, 'trip-sheet')).toBeHidden();
  await tripRow(page, 'Camping').click();
  const tent = tidPrefix(page, 'trip-bag-').filter({ hasText: 'Zelt' }).first();
  await expect(tent).toBeVisible();

  const turnInto = async (kind: 'trip' | 'holiday') => {
    await tid(page, `trip-kind-${kind}`).click();
    await tid(page, 'trip-save').click();
    // "Speichern" is there only while something is unsaved.
    await expect(tid(page, 'trip-save')).toHaveCount(0);
  };
  await turnInto('holiday');
  await expect(tid(page, 'trip-window')).not.toContainText('Zelt');
  await turnInto('trip');
  await expect(tent).toBeVisible();
});
