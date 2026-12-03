import { randomUUID } from 'node:crypto';

import {
  accessToken,
  ACTIVE,
  createTestHousehold,
  day,
  deleteTestHousehold,
  expect,
  goOffline,
  openInHousehold,
  rpc,
  test,
  tid,
  toastMessage,
  unique,
} from './helpers';
import { seedIds } from './seed-ids';

// Spec 0079 "Jeden Besuch bewerten": "Wie war's?" rates each time, the first rating also stands at
// the restaurant, the average counts every rating once, "Besuche" sets and deletes the own stars.
// Everything happens in a household of its own.

const SYNC = { timeout: 30_000 };

test('AC-001 to AC-011: two visits of "Mario", rated on the overview and in "Besuche"', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const household = { id: '', name: `Besuche ${unique()}` };
  household.id = await createTestHousehold(household.name, { withNadja: true });
  const token = await accessToken('enrico');
  const [mario, first, second, hers] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  try {
    const created = await rpc<{ households: Record<string, unknown> }>(token, 'sync_pull', {
      p_request: { households: { [household.id]: { full: true } } },
    });
    const rows = (created as unknown as { small: { households: Record<string, unknown>[] } }).small
      .households;
    const slots = rows.find((row) => row.id === household.id)?.meal_slots as { id: string }[];
    const visit = (id: string, offset: number, eaters: string[] = []) => ({
      kind: 'insert',
      table: 'meal_plan_entries',
      row: {
        id,
        date: day(offset),
        slot_id: slots.at(-1)?.id,
        kind: 'restaurant',
        restaurant_id: mario,
        eater_ids: eaters,
        sort: 0,
      },
    });
    await rpc(token, 'apply_changes', {
      p_household_id: household.id,
      p_ops: [
        { kind: 'insert', table: 'restaurants', row: { id: mario, name: 'Mario', tags: [] } },
        visit(first, -2),
        visit(second, -1),
        visit(hers, -3, [seedIds['m-nadja']]),
      ],
    });
    await openInHousehold(page, household);

    // AC-002: both times are asked, the younger first; Nadja's own one is not (AC-009).
    await expect(tid(page, 'today-recap-position')).toHaveText('1 von 2', SYNC);
    await tid(page, `recap-${second}-stars-4`).click();
    await expect(tid(page, `recap-${first}`)).toBeVisible(SYNC);
    await expect(tid(page, `recap-${first}-earlier`)).toHaveCount(0);

    // AC-003: the first rating stands at the restaurant too and counts once.
    await page.goto(`/restaurant/${mario}`);
    await expect(tid(page, 'restaurant-average')).toHaveText('4,0', SYNC);
    await expect(tid(page, 'restaurant-stars')).toHaveAttribute('aria-valuenow', '4');
    await expect(tid(page, 'restaurant-history-0-stars')).toHaveAttribute('aria-valuenow', '4');

    // AC-008, AC-005: rating the open time changes the average at once: 4 and 2 give 3,0.
    await tid(page, 'restaurant-history-1-stars-2').click();
    await expect(tid(page, 'restaurant-average')).toHaveText('3,0');
    // AC-009: Enrico was not there three days ago.
    await expect(tid(page, 'restaurant-history-2')).toBeVisible();
    await expect(tid(page, 'restaurant-history-2-stars')).toHaveCount(0);

    // REQ-005: the own stars of a time can be deleted again.
    await tid(page, 'restaurant-history-1-clear').click();
    await expect(tid(page, 'restaurant-average')).toHaveText('4,0');
    await expect(tid(page, 'restaurant-history-1-clear')).toHaveCount(0);

    // REQ-003: the list shows the average.
    await page.goto('/erleben?ansicht=restaurants');
    await expect(tid(page, `restaurant-${mario}-stars`)).toHaveText('4,0', SYNC);

    // AC-010, AC-011: the entry goes, "Du 4" stays; "Rückgängig" brings the stars back.
    await page.goto(`/kalender?tag=${day(-1)}`);
    await tid(page, `entry-${second}`).click();
    await tid(page, 'entry-remove').click();
    await expect(toastMessage(page)).toBeVisible();
    await page.getByRole('button', { name: 'Rückgängig' }).click();
    await expect(tid(page, `entry-${second}`)).toBeVisible(SYNC);
    await page.goto(`/restaurant/${mario}`);
    await expect(tid(page, 'restaurant-history-0-stars')).toHaveAttribute(
      'aria-valuenow',
      '4',
      SYNC,
    );
    await expect(tid(page, 'restaurant-average')).toHaveText('4,0');

    // Offline: to read, not to change.
    await goOffline(page);
    await expect(tid(page, 'restaurant-history-0-stars')).toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator(`[data-testid="restaurant-average"]${ACTIVE}`)).toHaveText('4,0');
  } finally {
    await page.context().setOffline(false);
    await deleteTestHousehold(household.id);
  }
});
