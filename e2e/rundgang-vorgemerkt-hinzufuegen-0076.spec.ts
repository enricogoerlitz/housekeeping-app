import { randomUUID } from 'node:crypto';

import type { Page } from '@playwright/test';

import {
  accessToken,
  createTestHousehold,
  deleteTestHousehold,
  expect,
  setNetwork,
  nextWeekDay,
  openInHousehold,
  rpc,
  test,
  tid,
  tidPrefix,
  toastMessage,
  unique,
} from './helpers';

// Spec 0076, REQ-015 (Nachtrag 04.12.2026): "Vorgemerkt" in "Hinzufügen" of the calendar, under
// "Aus der Auswahl"; a tap moves the entry onto the day, as dragging it from "Vorgemerkt" does.
// Runs in a household of its own, deleted afterwards.

const SYNC = { timeout: 30_000 };
const FRIDAY = nextWeekDay(5);

/** "Hinzufügen" of a day: phones have one button per day, the desktop grid one per Tageszeit. */
async function openAdd(page: Page, date: string): Promise<void> {
  await page.goto(`/kalender?tag=${date}`);
  await expect(tid(page, 'calendar-screen')).toBeVisible();
  await tidPrefix(page, `add-${date}`).first().click();
  await expect(tid(page, 'add-entry-sheet')).toBeVisible();
}

test('AC-054 to AC-056: a tap under "Vorgemerkt" moves the entry onto the day', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const household = { id: '', name: `Vorgemerkt ${unique()}` };
  household.id = await createTestHousehold(household.name);
  const token = await accessToken('enrico');
  const [mario, luigi, parked] = [randomUUID(), randomUUID(), randomUUID()];
  try {
    const pulled = await rpc<{
      small: { households: { id: string; meal_slots: { id: string }[] }[] };
    }>(token, 'sync_pull', { p_request: { households: {} } });
    const slots = pulled.small.households.find((row) => row.id === household.id)?.meal_slots ?? [];
    await rpc(token, 'apply_changes', {
      p_household_id: household.id,
      p_ops: [
        { kind: 'insert', table: 'restaurants', row: { id: mario, name: 'Mario', tags: [] } },
        { kind: 'insert', table: 'restaurants', row: { id: luigi, name: 'Luigi', tags: [] } },
        {
          kind: 'insert',
          table: 'meal_plan_entries',
          row: {
            id: parked,
            date: null,
            slot_id: slots.at(-1)?.id,
            kind: 'restaurant',
            restaurant_id: mario,
            eater_ids: [],
            sort: 0,
          },
        },
        {
          kind: 'insert',
          table: 'selection_items',
          row: { id: randomUUID(), kind: 'restaurant', item_id: luigi },
        },
      ],
    });
    await openInHousehold(page, household);

    // AC-054: under "Aus der Auswahl".
    await openAdd(page, FRIDAY);
    const section = tid(page, 'add-entry-parked');
    await expect(section).toBeVisible(SYNC);
    const selection = await tid(page, 'add-entry-selection').boundingBox();
    const own = await section.boundingBox();
    expect(selection && own && own.y > selection.y).toBe(true);

    // AC-055: only in "Alle" and not while searching.
    await tid(page, 'add-entry-tab-restaurants').click();
    await expect(section).toHaveCount(0);
    await tid(page, 'add-entry-tab-all').click();
    await expect(section).toBeVisible();
    await tid(page, 'add-entry-search').fill('Mar');
    await expect(section).toHaveCount(0);
    await tid(page, 'add-entry-search').fill('');

    // AC-056: offline greyed out.
    await setNetwork(page.context(), false);
    await expect(tid(page, `add-entry-parked-${parked}`)).toHaveAttribute('aria-disabled', 'true');
    await page.context().setOffline(false);
    await expect(tid(page, `add-entry-parked-${parked}`)).not.toHaveAttribute(
      'aria-disabled',
      'true',
      SYNC,
    );

    // AC-054: a tap moves it onto Friday; it is no longer "vorgemerkt", no second entry.
    await tid(page, `add-entry-parked-${parked}`).click();
    await expect(tid(page, 'add-entry-sheet')).toBeHidden();
    await expect(toastMessage(page)).toContainText('Mario →');
    await expect(tid(page, `entry-${parked}`)).toBeVisible();
    await expect(tid(page, `entry-${parked}`)).toHaveCount(1);

    // AC-055: nothing left, no section; "Aus der Auswahl" now stands alone.
    await openAdd(page, FRIDAY);
    await expect(tid(page, 'add-entry-selection')).toBeVisible();
    await expect(section).toHaveCount(0);
  } finally {
    await page.context().setOffline(false);
    await deleteTestHousehold(household.id);
  }
});
