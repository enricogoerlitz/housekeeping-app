import { randomUUID } from 'node:crypto';

import type { Page } from '@playwright/test';
import { normalizeText } from '@housekeeping/core';

import {
  accessToken,
  chooseTime,
  createTestHousehold,
  day,
  deleteTestHousehold,
  endShoppingRuns,
  expect,
  only,
  openInHousehold,
  rpc,
  setNetwork,
  supabaseFetch,
  test,
  tid,
  toastMessage,
  unique,
} from './helpers';
import { seedIds } from './seed-ids';

// Spec 0119 "Runde 5": "Fertig" only closes, "Einkauf beenden" names what it tidies away and
// "Einkaufen" is a round button on the phone (REQ-001, REQ-009–REQ-011), a Rhythmus keeps the Notiz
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

/** Items of the test household's list; returns their ids by name. */
async function listItems(...names: string[]): Promise<Record<string, string>> {
  const entries = names.map((name) => ({
    client_item_id: randomUUID(),
    client_article_id: randomUUID(),
    article_name: name,
    name_key: normalizeText(name),
    contributions: [
      { id: randomUUID(), source: { kind: 'manual' }, count: 1, qty: null, unit: null, note: null },
    ],
  }));
  await rpc(await accessToken('enrico'), 'add_shopping_contributions', {
    p_household_id: household.id,
    p_entries: entries,
  });
  return Object.fromEntries(entries.map((entry) => [entry.article_name, entry.client_item_id]));
}

/** A fresh list: the earlier test's items gone, no Einkaufsgang running. */
async function emptyList(): Promise<void> {
  await endShoppingRuns(household.id);
  await rpc(await accessToken('enrico'), 'clear_shopping_list', { p_household_id: household.id });
}

async function serverRuns(): Promise<number> {
  const response = await supabaseFetch(
    `/rest/v1/shopping_runs?select=id&household_id=eq.${household.id}`,
    { token: await accessToken('enrico') },
  );
  return ((await response.json()) as unknown[]).length;
}

test('spec 0119 AC-025, AC-026, AC-030, AC-033, AC-001, AC-006: "Fertig" closes, "Beenden" names what it tidies away', async ({
  page,
}) => {
  await emptyList();
  const ids = await listItems('Runde5 Brot', 'Runde5 Joghurt', 'Runde5 Milch', 'Runde5 Eier');
  // Brot and Joghurt were checked before this Einkaufsgang began.
  for (const name of ['Runde5 Brot', 'Runde5 Joghurt']) {
    await rpc(await accessToken('enrico'), 'set_shopping_item_checked', {
      p_item_id: ids[name],
      p_checked: true,
      p_seen_check_seq: 0,
    });
  }
  await openInHousehold(page, household);
  await page.goto('/liste');
  await expect(tid(page, 'done-toggle')).toContainText('Erledigt (2)', SYNC);
  // AC-033: on the phone "Einkaufen" is the round button, there is no button row.
  await expect(tid(page, 'start-shopping')).toHaveAccessibleName('Einkaufen');
  await expect(tid(page, 'list-from-plan')).toHaveCount(0);
  await expect(tid(page, 'list-run')).toHaveCount(0);
  await tid(page, 'start-shopping').click();
  await expect(tid(page, 'shopping-progress')).toHaveText('0/2', SYNC);
  await tid(page, `sm-item-${ids['Runde5 Milch']}-check`).click();
  await expect(tid(page, 'shopping-progress')).toHaveText('1/2');

  // AC-025: "Fertig" only closes: no message, nothing tidied, the gang goes on.
  await tid(page, 'shopping-close').click();
  await expect(tid(page, 'list-run')).toHaveText(/Einkauf läuft · 1 im Wagen, 1 offen/);
  await expect(toastMessage(page)).toHaveCount(0);
  await expect(tid(page, 'done-toggle')).toContainText('Erledigt (3)');
  await expect.poll(serverRuns, SYNC).toBe(1);
  // AC-026: back in, the same gang.
  await tid(page, 'start-shopping').click();
  await expect(tid(page, 'shopping-progress')).toHaveText('1/2');
  await tid(page, 'shopping-close').click();

  // AC-001 / AC-006: "Beenden" asks first and names what goes; "Abbrechen" leaves everything.
  await tid(page, 'list-end-run').click();
  await expect(tid(page, 'confirm-end-run-message')).toHaveText(
    'Von der Liste gehen: 1 gekauft, 2 aus „Erledigt“. 1 Posten bleibt. Der Einkauf endet für alle.',
  );
  await tid(page, 'confirm-end-run-cancel').click();
  await expect(tid(page, 'done-toggle')).toContainText('Erledigt (3)');
  await expect(tid(page, 'list-run')).toBeVisible();
  await tid(page, 'list-end-run').click();
  await tid(page, 'confirm-end-run-confirm').click();
  await expect(tid(page, 'done-toggle')).toHaveCount(0, SYNC);
  await expect(tid(page, 'list-run')).toHaveCount(0);
  await expect.poll(serverRuns, SYNC).toBe(0);
  await expect(toastMessage(page)).toHaveCount(0);
});

test('spec 0119 AC-027, AC-028, AC-032, AC-034: "Fertig" ends only when nothing is left; "Beenden" ends in "Einkaufen"', async ({
  page,
}) => {
  await emptyList();
  const ids = await listItems('Runde5 Salz', 'Runde5 Mehl');
  await openInHousehold(page, household);
  await page.goto('/liste');
  await tid(page, 'start-shopping').click();
  await expect(tid(page, 'shopping-progress')).toHaveText('0/2', SYNC);
  // AC-028: "Mehl" is "nicht da": still open, "Fertig" keeps the gang.
  await tid(page, `sm-item-${ids['Runde5 Salz']}-check`).click();
  await tid(page, `sm-not-here-${ids['Runde5 Mehl']}`).click();
  await tid(page, 'shopping-close').click();
  await expect(tid(page, 'list-run')).toBeVisible();
  // AC-027: everything checked → "Fertig" ends it and tidies away, without a message.
  await tid(page, 'start-shopping').click();
  await tid(page, `sm-item-${ids['Runde5 Mehl']}-check`).click();
  await expect(tid(page, 'shopping-progress')).toHaveText('2/2');
  await tid(page, 'shopping-close').click();
  await expect(tid(page, 'list-run')).toHaveCount(0, SYNC);
  await expect(tid(page, 'list-empty')).toBeVisible(SYNC);
  await expect(toastMessage(page)).toHaveCount(0);
  await expect.poll(serverRuns, SYNC).toBe(0);
  // AC-035: nothing open, no round button; AC-034: "Aus Kalender …" in the empty state.
  await expect(tid(page, 'start-shopping')).toHaveCount(0);
  await expect(tid(page, 'list-from-plan')).toBeVisible();

  // AC-032 (spec 0196): "Beenden" in "Einkaufen" ends it and goes back to the list.
  await listItems('Runde5 Zucker');
  await tid(page, 'start-shopping').click();
  await expect(tid(page, 'shopping-progress')).toHaveText('0/1', SYNC);
  await expect.poll(serverRuns, SYNC).toBe(1);
  await tid(page, 'shopping-end-run').click();
  await expect(tid(page, 'confirm-end-run-message')).toHaveText(
    'Abgehakt ist nichts. 1 Posten bleibt. Der Einkauf endet für alle.',
  );
  await tid(page, 'confirm-end-run-confirm').click();
  await expect(tid(page, 'screen-title')).toHaveText('Einkaufsliste');
  await expect.poll(serverRuns, SYNC).toBe(0);
  // AC-034: on the phone "Aus Kalender …" is in ⋯.
  await tid(page, 'list-more').click();
  await tid(page, 'list-more-from-plan').click();
  await expect(tid(page, 'pantry-check-sheet')).toBeVisible();
});

test('spec 0119 AC-005, AC-029: offline, ending only ends the gang; the checked ones stay', async ({
  page,
}) => {
  await emptyList();
  const ids = await listItems('Runde5 Kaffee', 'Runde5 Tee');
  await openInHousehold(page, household);
  await page.goto('/liste');
  await tid(page, 'start-shopping').click();
  await expect(tid(page, 'shopping-progress')).toHaveText('0/2', SYNC);
  await expect.poll(serverRuns, SYNC).toBe(1);
  await setNetwork(page.context(), false);
  await tid(page, `sm-item-${ids['Runde5 Kaffee']}-check`).click();
  await tid(page, 'shopping-close').click();
  // AC-005: the question says what happens without network.
  await tid(page, 'list-end-run').click();
  await expect(tid(page, 'confirm-end-run-message')).toHaveText(
    'Ohne Netz bleiben die Abgehakten unter „Erledigt“. Der Einkauf endet für alle.',
  );
  await tid(page, 'confirm-end-run-confirm').click();
  await expect(tid(page, 'list-run')).toHaveCount(0);
  await expect(tid(page, 'done-toggle')).toContainText('Erledigt (1)');
  // With network the end reaches the server; nothing was cleared.
  await setNetwork(page.context(), true);
  await expect.poll(serverRuns, SYNC).toBe(0);
  await expect(tid(page, 'done-toggle')).toContainText('Erledigt (1)');

  // AC-029: offline, everything checked → "Fertig" ends the gang, nothing is cleared.
  await tid(page, 'start-shopping').click();
  await expect(tid(page, 'shopping-progress')).toHaveText('0/1', SYNC);
  await expect.poll(serverRuns, SYNC).toBe(1);
  await setNetwork(page.context(), false);
  await tid(page, `sm-item-${ids['Runde5 Tee']}-check`).click();
  await tid(page, 'shopping-close').click();
  await expect(tid(page, 'list-run')).toHaveCount(0);
  await setNetwork(page.context(), true);
  await expect.poll(serverRuns, SYNC).toBe(0);
  await expect(tid(page, 'done-toggle')).toContainText('Erledigt (2)', SYNC);
});

test('spec 0119 AC-007, spec 0162 REQ-001: a Rhythmus keeps the Notiz on the first Termin', async ({
  page,
}) => {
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
  // Spec 0172, REQ-001: the series comes without a hint.
  await expect(tid(page, 'entry-sheet')).toBeHidden();
  const termin = (on: string) =>
    page
      .locator(`[data-testid^="entry-"][data-testid$=":${on}"]`)
      .filter({ hasText: 'Runde5 Eislaufen' })
      .first();
  await page.goto(`/kalender?tag=${day(1)}`);
  await termin(day(1)).click(SYNC);
  await expect(tid(page, 'occurrence-notes-text')).toContainText('Schlittschuhe schleifen');
  // Spec 0162, AC-001: only that Termin; the next one has none.
  await page.goto(`/kalender?tag=${day(8)}`);
  await termin(day(8)).click(SYNC);
  await expect(tid(page, 'occurrence-notes-add')).toBeVisible();
  await expect(tid(page, 'occurrence-notes-text')).toHaveCount(0);
});

test('spec 0119 AC-011: "Fertig" saves the typed comment; spec 0146: no × beside the stars', async ({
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
  // Spec 0146, REQ-001 (replaces spec 0119, AC-014): the stars are never deleted here.
  await expect(tid(page, 'entry-visit-clear')).toHaveCount(0);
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
      // Whole pixels: a scrolled window leaves a rest of 0.00003.
      return from && to
        ? { x: Math.round(to.x - from.x), y: Math.round(to.y - from.y) }
        : undefined;
    });
  const before = await offset();
  await chooseTime(page, 'entry-time', '10:00');
  expect(await offset()).toEqual(before);
  await expect
    .poll(async () => (await rowOf('meal_plan_entries', id, 'slot_id'))?.slot_id, SYNC)
    .toBe(slotNamed('Vormittag'));

  await until.click();
  await expect(until).toHaveValue('11');
  await expect(tid(page, 'entry-time-until-minute')).toHaveValue('00');
  await tid(page, 'entry-done').click();
  await expect(tid(page, 'entry-sheet')).toBeHidden();
  await expect
    .poll(async () => rowOf('meal_plan_entries', id, 'starts_at,ends_at,slot_id'), SYNC)
    .toEqual({ starts_at: '10:00:00', ends_at: '11:00:00', slot_id: slotNamed('Vormittag') });
});
