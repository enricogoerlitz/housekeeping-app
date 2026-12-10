import { randomUUID } from 'node:crypto';

import type { Page } from '@playwright/test';
import { normalizeText } from '@housekeeping/core';

import {
  accessToken,
  chooseTime,
  createTestHousehold,
  day,
  deleteTestHousehold,
  expect,
  only,
  openInHousehold,
  rpc,
  supabaseFetch,
  test,
  tid,
  toastMessage,
  unique,
} from './helpers';
import { seedIds } from './seed-ids';

// Spec 0119 "Runde 5": "Fertig" names what it tidies away (REQ-001), a Rhythmus keeps the Notiz
// (REQ-002), "Fertig" saves the typed comment (REQ-003), × at the stars with "Rückgängig"
// (REQ-004), the Tageszeit follows the time (REQ-005) and calm time fields where "bis" starts an
// hour later (REQ-007). Everything in a household of its own, deleted afterwards.

only('phone');

const SYNC = { timeout: 30_000 };
const ENRICO = seedIds['m-enrico'];
const household = { id: '', name: `Runde5 ${unique()}` };
const slots: { id: string; name: string }[] = [];
const slotNamed = (name: string) => slots.find((slot) => slot.name === name)?.id ?? '';

test.beforeAll(async () => {
  household.id = await createTestHousehold(household.name);
  const pulled = await rpc<{
    small: { households: { id: string; meal_slots: { id: string; name: string }[] }[] };
  }>(await accessToken('enrico'), 'sync_pull', { p_request: { households: {} } });
  slots.push(...(pulled.small.households.find((row) => row.id === household.id)?.meal_slots ?? []));
});
test.afterAll(async () => {
  if (household.id) await deleteTestHousehold(household.id);
});

async function apply(ops: unknown[]): Promise<void> {
  await rpc(await accessToken('enrico'), 'apply_changes', {
    p_household_id: household.id,
    p_ops: ops,
  });
}

/** A plan entry of the test household; returns its id. */
async function planned(row: Record<string, unknown>): Promise<string> {
  const id = randomUUID();
  await apply([
    {
      kind: 'insert',
      table: 'meal_plan_entries',
      row: { id, eater_ids: [ENRICO], sort: 0, ...row },
    },
  ]);
  return id;
}

async function activity(name: string): Promise<string> {
  const id = randomUUID();
  await apply([
    { kind: 'insert', table: 'activities', row: { id, name, name_key: normalizeText(name) } },
  ]);
  return id;
}

async function openEntry(page: Page, id: string, date: string): Promise<void> {
  await page.goto(`/kalender?tag=${date}&eintrag=${id}`);
  await expect(tid(page, 'entry-sheet')).toBeVisible(SYNC);
}

const rowOf = async (table: string, id: string, select: string) => {
  const response = await supabaseFetch(`/rest/v1/${table}?id=eq.${id}&select=${select}`, {
    token: await accessToken('enrico'),
  });
  return ((await response.json()) as Record<string, unknown>[])[0];
};

test('spec 0119 AC-001, AC-006: "Fertig" without a purchase names the older ones it tidies away', async ({
  page,
}) => {
  const token = await accessToken('enrico');
  const entry = (name: string) => ({
    client_item_id: randomUUID(),
    client_article_id: randomUUID(),
    article_name: name,
    name_key: normalizeText(name),
    contributions: [
      { id: randomUUID(), source: { kind: 'manual' }, count: 1, qty: null, unit: null, note: null },
    ],
  });
  const entries = [entry('Runde5 Brot'), entry('Runde5 Joghurt'), entry('Runde5 Milch')];
  await rpc(token, 'add_shopping_contributions', {
    p_household_id: household.id,
    p_entries: entries,
  });
  // Brot and Joghurt were checked before this Einkaufsgang began.
  for (const item of entries.slice(0, 2)) {
    await rpc(token, 'set_shopping_item_checked', {
      p_item_id: item.client_item_id,
      p_checked: true,
      p_seen_check_seq: 0,
    });
  }
  await openInHousehold(page, household);
  await page.goto('/liste');
  await expect(tid(page, 'done-toggle')).toContainText('Erledigt (2)', SYNC);
  await tid(page, 'start-shopping').click();
  await expect(tid(page, 'shopping-progress')).toHaveText('0/1', SYNC);
  await tid(page, 'shopping-close').click();
  await expect(toastMessage(page)).toHaveText('2 aus „Erledigt“ aufgeräumt · 1 bleiben');
  await expect(tid(page, 'done-toggle')).toHaveCount(0);
  await tid(page, 'toast-action').click();
  await expect(tid(page, 'done-toggle')).toContainText('Erledigt (2)', SYNC);
});

test('spec 0119 AC-007: a Rhythmus keeps the Notiz on every Termin', async ({ page }) => {
  const id = await planned({
    kind: 'activity',
    activity_id: await activity('Runde5 Eislaufen'),
    date: day(1),
    slot_id: slotNamed('Vormittag'),
    notes: 'Schlittschuhe **schleifen**',
  });
  await openInHousehold(page, household);
  await openEntry(page, id, day(1));
  await tid(page, 'repeat-kind-weekly').click();
  await tid(page, 'entry-done').click();
  await expect(toastMessage(page)).toContainText('wöchentlich');
  await page.goto(`/kalender?tag=${day(8)}`);
  const termin = page
    .locator(`[data-testid^="entry-"][data-testid$=":${day(8)}"]`)
    .filter({ hasText: 'Runde5 Eislaufen' })
    .first();
  await termin.click(SYNC);
  await expect(tid(page, 'occurrence-notes-text')).toContainText('Schlittschuhe schleifen');
});

test('spec 0119 AC-011, AC-014: "Fertig" saves the typed comment; × with "Rückgängig" brings stars and comment back', async ({
  page,
}) => {
  const place = randomUUID();
  await apply([
    { kind: 'insert', table: 'restaurants', row: { id: place, name: 'Runde5 Roma', tags: [] } },
  ]);
  const id = await planned({
    kind: 'restaurant',
    restaurant_id: place,
    date: day(-1),
    slot_id: slotNamed('Abend'),
  });
  await openInHousehold(page, household);
  await openEntry(page, id, day(-1));
  await tid(page, 'entry-visit-stars-4').click();
  await tid(page, 'entry-visit-comment').click();
  await tid(page, 'entry-visit-comment-field-input').fill('Sehr lecker');
  await tid(page, 'entry-done').click();
  await expect(tid(page, 'entry-sheet')).toBeHidden();
  await expect
    .poll(async () => {
      const response = await supabaseFetch(
        `/rest/v1/visit_ratings?entry_id=eq.${id}&select=stars,comment`,
        { token: await accessToken('enrico') },
      );
      return response.json();
    }, SYNC)
    .toEqual([{ stars: 4, comment: 'Sehr lecker' }]);

  await openEntry(page, id, day(-1));
  await expect(tid(page, `entry-visit-comment-${ENRICO}`)).toContainText('Sehr lecker');
  await tid(page, 'entry-visit-clear').click();
  await expect(toastMessage(page)).toHaveText('Bewertung gelöscht');
  await expect(tid(page, `entry-visit-comment-${ENRICO}`)).toHaveCount(0);
  await tid(page, 'toast-action').click();
  await expect(tid(page, `entry-visit-comment-${ENRICO}`)).toContainText('Sehr lecker', SYNC);
  await expect(tid(page, 'entry-visit-clear')).toBeVisible();
});

test('spec 0119 AC-017, AC-021, AC-022: 10:00 moves to "Vormittag"; nothing jumps; "bis" starts at 11:00', async ({
  page,
}) => {
  const id = await planned({
    kind: 'activity',
    activity_id: await activity('Runde5 Bouldern'),
    date: day(2),
    slot_id: slotNamed('Abend'),
  });
  await openInHousehold(page, household);
  await openEntry(page, id, day(2));
  const until = tid(page, 'entry-time-until-hour');
  // Where "bis" stands against the hour of the time: choosing may scroll the window, but the row
  // must not change (AC-021).
  // Both read in the same frame, so the window sliding in does not count.
  const offset = () =>
    page.evaluate(() => {
      const rect = (id: string) =>
        [...document.querySelectorAll(`[data-testid="${id}"]`)]
          .find((node) => !node.closest('[inert]'))
          ?.getBoundingClientRect();
      const [from, to] = [rect('entry-time-hour'), rect('entry-time-until-hour')];
      return from && to ? { x: to.x - from.x, y: to.y - from.y } : undefined;
    });
  const before = await offset();
  await chooseTime(page, 'entry-time', '10:00');
  expect(await offset()).toEqual(before);
  await expect
    .poll(async () => (await rowOf('meal_plan_entries', id, 'slot_id'))?.slot_id, SYNC)
    .toBe(slotNamed('Vormittag'));

  await until.dispatchEvent('pointerdown');
  await expect(until).toHaveValue('11');
  await expect(tid(page, 'entry-time-until-minute')).toHaveValue('00');
  await tid(page, 'entry-done').click();
  await expect(tid(page, 'entry-sheet')).toBeHidden();
  await expect
    .poll(async () => rowOf('meal_plan_entries', id, 'starts_at,ends_at,slot_id'), SYNC)
    .toEqual({ starts_at: '10:00:00', ends_at: '11:00:00', slot_id: slotNamed('Vormittag') });
});
