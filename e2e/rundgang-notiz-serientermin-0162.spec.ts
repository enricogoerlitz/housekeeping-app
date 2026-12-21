import { randomUUID } from 'node:crypto';

import { isoWeekday } from '@housekeeping/core';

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

// Spec 0162, REQ-001, REQ-003, REQ-005: each Termin of a series has its own Notiz; it is saved from
// the Notiz of the Übersicht and from the Termin's window, read in the size of the text. A
// household of its own.

const SYNC = { timeout: 30_000 };
const household = { id: '', name: `Serientermin ${unique()}` };
const [plan, series] = [randomUUID(), randomUUID()];
const TITLE = 'Notiz Jahr planen';

async function serverNotes(): Promise<{ on_date: string; notes: string }[]> {
  const token = await accessToken('enrico');
  const pulled = await rpc<{
    households: Record<
      string,
      { rows: { activity_series_notes?: { on_date: string; notes: string }[] } }
    >;
  }>(token, 'sync_pull', { p_request: { households: { [household.id]: {} } } });
  return pulled.households[household.id]?.rows.activity_series_notes ?? [];
}

test.beforeAll(async () => {
  household.id = await createTestHousehold(household.name);
  const token = await accessToken('enrico');
  const pulled = await rpc<{
    small: { households: { id: string; meal_slots: { id: string }[] }[] };
  }>(token, 'sync_pull', { p_request: { households: {} } });
  const slot = pulled.small.households
    .find((row) => row.id === household.id)
    ?.meal_slots.at(-1)?.id;
  await rpc(token, 'apply_changes', {
    p_household_id: household.id,
    p_ops: [
      {
        kind: 'insert',
        table: 'activities',
        row: { id: plan, name: TITLE, name_key: TITLE.toLowerCase() },
      },
      {
        kind: 'insert',
        table: 'activity_series',
        row: {
          id: series,
          activity_id: plan,
          rule: { type: 'weekly', every: 1, weekdays: [isoWeekday(day(0))] },
          starts_on: day(-7),
          slot_id: slot,
          eater_ids: [],
          guests: 0,
        },
      },
      {
        kind: 'insert',
        table: 'activity_series_notes',
        row: { series_id: series, on_date: day(0), notes: 'Vorsätze **2027**' },
      },
    ],
  });
});

test.afterAll(async () => {
  if (household.id) await deleteTestHousehold(household.id);
});

test('AC-011: the Notiz of a Termin on the Übersicht is changed and saved without an error', async ({
  page,
}) => {
  await openInHousehold(page, household);
  const id = `${series}:${day(0)}`;
  await tid(page, `today-note-${id}`).click(SYNC);
  await expect(tid(page, 'today-note-sheet-text')).toHaveText('Vorsätze 2027');
  await tid(page, 'today-note-sheet-edit').click();
  await tid(page, 'today-note-sheet-input').fill('Vorsätze 2027\n- mehr Sport');
  await tid(page, 'today-note-sheet-save').click();
  await expect(tid(page, 'today-note-sheet-input')).toHaveCount(0, SYNC);
  await expect(tid(page, 'today-note-sheet-text')).toContainText('mehr Sport');
  await expect(tid(page, 'today-note-sheet')).not.toContainText('gibt es nicht mehr');
  await expect
    .poll(async () => (await serverNotes()).map((row) => [row.on_date, row.notes]), SYNC)
    .toEqual([[day(0), 'Vorsätze 2027\n- mehr Sport']]);
});

test('AC-001, AC-016: the Termin window shows its own Notiz in the size of the text and changes it', async ({
  page,
}) => {
  await openInHousehold(page, household);
  const termin = (on: string) =>
    page
      .locator(`[data-testid^="entry-"][data-testid$=":${on}"]`)
      .filter({ hasText: TITLE })
      .first();
  await page.goto(`/kalender?tag=${day(0)}`);
  await termin(day(0)).click(SYNC);
  const text = tid(page, 'occurrence-notes-text');
  await expect(text).toContainText('Vorsätze 2027');
  // AC-016: not in the small type of the rhythm line.
  const size = async (id: string) =>
    tid(page, id).evaluate((node) => {
      // The first element that holds text itself.
      const holder = [node, ...Array.from(node.querySelectorAll('*'))].find((element) =>
        Array.from(element.childNodes).some(
          (child) => child.nodeType === Node.TEXT_NODE && child.textContent?.trim(),
        ),
      );
      return parseFloat(getComputedStyle(holder ?? node).fontSize);
    });
  expect(await size('occurrence-notes-text')).toBeGreaterThan(await size('occurrence-rhythm'));

  await tid(page, 'occurrence-notes-edit').click();
  await tid(page, 'occurrence-notes-input').fill('Nur für heute');
  await tid(page, 'occurrence-notes-save').click();
  await expect(text).toHaveText('Nur für heute', SYNC);
  await tid(page, 'occurrence-sheet-close').click();
  // Closing changes the address; a goto during that is aborted (e2e run 50773923591).
  await expect(tid(page, 'occurrence-sheet')).toBeHidden();

  // The next Termin has none (AC-001).
  await page.goto(`/kalender?tag=${day(7)}`);
  await termin(day(7)).click(SYNC);
  await expect(tid(page, 'occurrence-notes-add')).toBeVisible();
  await expect(tid(page, 'occurrence-notes-text')).toHaveCount(0);
});
