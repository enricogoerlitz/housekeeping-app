import { randomUUID } from 'node:crypto';

import type { Locator } from '@playwright/test';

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
  unique,
} from './helpers';

// Spec 0085, AC-008: within one Tageszeit, entries with a time stand by that time, in the
// calendar and in the overview. Everything in a household of its own.

const SYNC = { timeout: 30_000 };

let household: { id: string; name: string };
/** Added first but at 19:30 / added second but at 18:00 / without a time, in one Tageszeit. */
let late: string;
let early: string;
let untimed: string;

test.beforeEach(async () => {
  household = { id: '', name: `Zeitsortierung ${unique()}` };
  household.id = await createTestHousehold(household.name);
  const token = await accessToken('enrico');
  const pulled = await rpc<{
    small: { households: { id: string; meal_slots: { id: string }[] }[] };
  }>(token, 'sync_pull', { p_request: { households: {} } });
  const slot = pulled.small.households.find((row) => row.id === household.id)?.meal_slots[0]?.id;
  const [sport, yoga, bouldern] = [randomUUID(), randomUUID(), randomUUID()];
  [late, early, untimed] = [randomUUID(), randomUUID(), randomUUID()];
  const activity = (id: string, name: string) => ({
    kind: 'insert',
    table: 'activities',
    row: { id, name, name_key: name.toLowerCase() },
  });
  const entry = (id: string, activityId: string, sort: number, startsAt?: string) => ({
    kind: 'insert',
    table: 'meal_plan_entries',
    row: {
      id,
      date: day(0),
      slot_id: slot,
      kind: 'activity',
      activity_id: activityId,
      eater_ids: [],
      sort,
      ...(startsAt ? { starts_at: startsAt } : {}),
    },
  });
  await rpc(token, 'apply_changes', {
    p_household_id: household.id,
    p_ops: [
      activity(sport, 'Sport'),
      activity(yoga, 'Yoga'),
      activity(bouldern, 'Bouldern'),
      entry(untimed, bouldern, 0),
      entry(late, sport, 1, '19:30'),
      entry(early, yoga, 2, '18:00'),
    ],
  });
});
test.afterEach(() => deleteTestHousehold(household.id));

/** True when `first` comes before `second` in the document. */
async function before(first: Locator, second: Locator): Promise<boolean> {
  const handle = await second.elementHandle();
  return first.evaluate(
    (node, other) => Boolean(node.compareDocumentPosition(other as Node) & 4),
    handle,
  );
}

test('AC-008: calendar and overview list the entries of a Tageszeit by their time', async ({
  page,
}) => {
  await openInHousehold(page, household);

  await page.goto(`/kalender?tag=${day(0)}`);
  await expect(tid(page, `entry-${early}`)).toBeVisible(SYNC);
  expect(await before(tid(page, `entry-${early}`), tid(page, `entry-${late}`))).toBe(true);
  expect(await before(tid(page, `entry-${late}`), tid(page, `entry-${untimed}`))).toBe(true);

  await page.goto('/');
  await expect(tid(page, `today-entry-${early}`)).toBeVisible(SYNC);
  expect(await before(tid(page, `today-entry-${early}`), tid(page, `today-entry-${late}`))).toBe(
    true,
  );
  expect(await before(tid(page, `today-entry-${late}`), tid(page, `today-entry-${untimed}`))).toBe(
    true,
  );
});
