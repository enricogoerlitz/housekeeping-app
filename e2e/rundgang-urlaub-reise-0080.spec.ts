import { randomUUID } from 'node:crypto';

import { choreDayLabel } from '@housekeeping/core';
import type { Page } from '@playwright/test';

import {
  accessToken,
  createTestHousehold,
  day,
  deleteTestHousehold,
  expect,
  openInHousehold,
  rpc,
  test,
  tid,
  toastMessage,
  TODAY,
} from './helpers';
import { seedIds } from './seed-ids';

// Spec 0080 — "Urlaub & Reisen": an entry is a "Reise" or an "Urlaub"; only a Reise moves chores,
// and a moved chore says why. In a household of its own, so the demo data stays untouched.

const ENRICO_ID = seedIds['m-enrico'];
const DUE = day(3);
const choreId = randomUUID();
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
    ],
  });
});
test.afterAll(async () => {
  if (household) await deleteTestHousehold(household);
});

async function pick(page: Page, field: 'from' | 'to', date: string): Promise<void> {
  if (field === 'from') await tid(page, 'trip-from').click();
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
  await expect(toastMessage(page)).toHaveText('Urlaub eingetragen');

  await page.goto(chore);
  await expect(tid(page, 'chore-next')).toContainText(choreDayLabel(DUE, TODAY));
  await expect(tid(page, 'chore-reason-trip')).toHaveCount(0);

  await page.goto('/reisen');
  await page.getByText('Urlaub', { exact: true }).first().click();
  await expect(tid(page, 'trip-window')).not.toContainText('Packliste');
  await tid(page, 'trip-kind-trip').click();
  await tid(page, 'trip-save').click();
  await expect(toastMessage(page)).toHaveText('Reise geändert · 1 Aufgabe verschiebt sich');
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
