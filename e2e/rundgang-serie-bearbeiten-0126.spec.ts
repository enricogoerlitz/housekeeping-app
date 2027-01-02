import { randomUUID } from 'node:crypto';

import { isoWeekday } from '@housekeeping/core';

import {
  accessToken,
  createTestHousehold,
  day,
  deleteTestHousehold,
  expect,
  isPhone,
  openInHousehold,
  rpc,
  test,
  tid,
  toastMessage,
  unique,
} from './helpers';

// Spec 0126: "Serie bearbeiten" in the order and spacing of an entry's window, its buttons in the
// window's head, saved only with "Speichern". A household of its own.

const SYNC = { timeout: 30_000 };
const household = { id: '', name: `Dialog ${unique()}` };
const [bouldern, series, klettern, yoga] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];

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
        row: { id: bouldern, name: 'Dialog Bouldern', name_key: 'dialog bouldern' },
      },
      {
        kind: 'insert',
        table: 'activities',
        row: { id: klettern, name: 'Dialog Klettern', name_key: 'dialog klettern' },
      },
      {
        kind: 'insert',
        table: 'activities',
        row: { id: yoga, name: 'Dialog Yoga', name_key: 'dialog yoga' },
      },
      {
        kind: 'insert',
        table: 'activity_series',
        row: {
          id: randomUUID(),
          activity_id: yoga,
          rule: { type: 'weekly', every: 1, weekdays: [isoWeekday(day(5))] },
          starts_on: day(-14),
          slot_id: slot,
          eater_ids: [],
          guests: 0,
        },
      },
      {
        kind: 'insert',
        table: 'activity_series',
        row: {
          id: series,
          activity_id: bouldern,
          rule: { type: 'weekly', every: 1, weekdays: [isoWeekday(day(5))] },
          starts_on: day(-14),
          slot_id: slot,
          eater_ids: [],
          guests: 0,
        },
      },
    ],
  });
});

test.afterAll(async () => {
  if (household.id) await deleteTestHousehold(household.id);
});

test('AC-001 to AC-006: "Serie bearbeiten" like an entry\'s window, with "Speichern"', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openInHousehold(page, household);
  await page.goto(`/aktivitaet/${bouldern}`);
  await tid(page, 'activity-history-planned-0').click(SYNC);
  const sheet = tid(page, 'occurrence-sheet');
  await expect(sheet).toBeVisible();
  await tid(page, 'series-edit').click();
  await expect(tid(page, 'occurrence-sheet-title')).toHaveText('Serie bearbeiten');

  // AC-001: the order of the entry's window.
  const fields = [
    sheet.getByText('Wer ist dabei?', { exact: true }),
    tid(page, 'series-edit-time'),
    tid(page, 'series-edit-note'),
    tid(page, 'series-edit-reminder'),
    tid(page, 'repeat-kind'),
    tid(page, 'series-edit-slot'),
  ];
  // Measured without scrolling in between, so all tops share one origin.
  const tops: number[] = [];
  for (const field of fields) {
    tops.push(await field.evaluate((node) => node.getBoundingClientRect().top));
  }
  expect([...tops].sort((a, b) => a - b)).toEqual(tops);

  // Spec 0162, REQ-001: no Notiz in "Serie bearbeiten"; it belongs to each Termin.
  await expect(tid(page, 'series-edit-notes')).toHaveCount(0);

  // AC-003: "Zurück" and "Speichern" in the head (phone) or below (wider), never in the fields.
  const content = tid(page, 'occurrence-sheet-content');
  await expect(content.getByTestId('series-edit-save')).toHaveCount(0);
  await expect(content.getByTestId('series-edit-back')).toHaveCount(0);
  await expect(tid(page, 'series-edit-save')).toHaveText('Speichern');
  if (isPhone(page)) {
    const save = await tid(page, 'series-edit-save').boundingBox();
    const middle = await content.boundingBox();
    expect(save!.y).toBeLessThan(middle!.y);
  } else {
    await expect(
      tid(page, 'occurrence-sheet-footer').getByTestId('series-edit-save'),
    ).toBeVisible();
  }

  // AC-005: "Zurück" drops the change, since spec 0171 (AC-009) after "Änderungen verwerfen?".
  await tid(page, 'series-edit-note').fill('Halle A');
  await tid(page, 'series-edit-back').click();
  await tid(page, 'confirm-discard-confirm').click();
  await expect(tid(page, 'occurrence-sheet-title')).toHaveText('Dialog Bouldern');
  await tid(page, 'series-edit').click();
  await expect(tid(page, 'series-edit-note')).toHaveValue('');

  // AC-004: "Speichern" saves for every Termin.
  await tid(page, 'series-edit-note').fill('Halle B');
  await tid(page, 'series-edit-save').click();
  await expect(toastMessage(page)).toHaveText('Serie ab heute geändert');
  await tid(page, 'activity-history-planned-0').click();
  await expect(tid(page, 'occurrence-sheet-title')).toHaveText('Dialog Bouldern (Halle B)', SYNC);
});

test('0239 AC-001, AC-006, AC-007: another activity from a later Termin on, deleted from today', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const at = (offset: number) => `/kalender?ansicht=tag&tag=${day(offset)}`;
  const termin = (name: string) => page.getByText(name).first();
  await openInHousehold(page, household);

  // The Termin in the third week: "Ab diesem Termin" is chosen, another activity picked.
  await page.goto(at(19));
  await termin('Dialog Yoga').click(SYNC);
  await tid(page, 'series-edit').click();
  await expect(tid(page, 'series-edit-scope')).toContainText('frühere bleiben, wie sie sind');
  await tid(page, 'series-edit-target-change').click();
  await tid(page, 'series-edit-target-search-input').fill('klett');
  await tid(page, `series-edit-target-search-hit-${klettern}`).click();
  await expect(tid(page, 'series-edit-target')).toHaveText('Dialog Klettern');
  await tid(page, 'series-edit-save').click();
  await expect(toastMessage(page)).toContainText('geändert');
  await page.goto(at(19));
  await expect(termin('Dialog Klettern')).toBeVisible(SYNC);
  await page.goto(at(12));
  await expect(termin('Dialog Yoga')).toBeVisible(SYNC);

  // "Serie löschen": from today on nothing, the past stays.
  await termin('Dialog Yoga').click();
  await tid(page, 'series-delete').click();
  await expect(page.getByText('Vergangene bleiben.')).toBeVisible();
  await tid(page, 'series-delete-confirm-confirm').click();
  await expect(toastMessage(page)).toHaveText('Serie ab heute gelöscht');
  await expect(page.getByText('Dialog Yoga')).toHaveCount(0);
  await page.goto(at(-2));
  await expect(termin('Dialog Yoga')).toBeVisible(SYNC);
});
