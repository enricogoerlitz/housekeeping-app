import { randomUUID } from 'node:crypto';

import type { AgentStreamEvent } from '@housekeeping/core';
import type { Page } from '@playwright/test';

import { endStream, fakeAgent, pushEvents } from './agent-fake';
import {
  accessToken,
  createTestHousehold,
  day,
  deleteTestHousehold,
  expect,
  openInHousehold,
  rpc,
  supabaseFetch,
  test,
  tid,
  unique,
} from './helpers';

// Spec 0123 (replaces the plan sheet of spec 0069, AC-088): the agent's calendar entry drafts as a
// card. Several rows are taken over like "Einplanen" of the window, a new activity once; one row
// opens the real window "Hinzufügen" with the draft. A household of its own; the answer is
// written by the test.

const suffix = unique();
const household = { id: '', name: `Agent Entwurf ${suffix}` };
const bouldern = randomUUID();
const ROW = 'agent-turn-1-extra-0';

test.beforeAll(async () => {
  household.id = await createTestHousehold(household.name, { withNadja: true });
  await rpc(await accessToken('enrico'), 'apply_changes', {
    p_household_id: household.id,
    p_ops: [
      {
        kind: 'insert',
        table: 'activities',
        row: { id: bouldern, name: `Bouldern ${suffix}`, name_key: `bouldern ${suffix}` },
      },
    ],
  });
});
test.afterAll(async () => {
  if (!household.id) return;
  // Only the last member deletes a household: Nadja goes first.
  const nadja = (await (
    await supabaseFetch('/auth/v1/user', { token: await accessToken('nadja') })
  ).json()) as { id: string };
  await rpc(await accessToken('enrico'), 'remove_member', {
    household_id: household.id,
    profile_id: nadja.id,
  });
  await deleteTestHousehold(household.id);
});

const entry = (line: number, target: Record<string, unknown>, fields: Record<string, unknown>) => ({
  form: 'calendar_entry',
  line,
  problems: [],
  assumed: [],
  entry: { target, people: [], ...fields },
});

async function answer(page: Page, drafts: unknown[]): Promise<void> {
  await fakeAgent(page);
  await openInHousehold(page, household);
  await page.goto('/ki-agent');
  await expect(tid(page, 'agent-input')).toBeVisible();
  await tid(page, 'agent-input').fill('Plan das ein');
  await tid(page, 'agent-send').click();
  const events: AgentStreamEvent[] = [
    { type: 'chat', chatId: randomUUID(), title: 'Termine' },
    { type: 'text', delta: 'Hier zum Prüfen:' },
    { type: 'extra', extra: { kind: 'drafts', id: 'call_d', drafts } as never },
    { type: 'done' },
  ];
  await pushEvents(page, 0, events);
  await endStream(page, 0);
}

const read = async <T>(path: string): Promise<T> =>
  (await (await supabaseFetch(path, { token: await accessToken('enrico') })).json()) as T;

type EntryRow = {
  activity_id: string | null;
  date: string;
  starts_at: string | null;
  ends_at: string | null;
  note: string | null;
  notes: string | null;
  eater_ids: string[];
};
const entriesOf = () =>
  read<EntryRow[]>(
    `/rest/v1/meal_plan_entries?household_id=eq.${household.id}&select=activity_id,date,starts_at,ends_at,note,notes,eater_ids&order=date`,
  );

test('AC-015, AC-016, AC-026: two ready rows go in at once, the new activity once; "Rückgängig" takes them back', async ({
  page,
}) => {
  const name = `DB Fahrt ${suffix}`;
  const onRef = { kind: 'activity', ref: 'a1' };
  await answer(page, [
    {
      form: 'activity',
      line: 1,
      ref: 'a1',
      problems: [],
      assumed: [],
      activity: { name, address: 'Berlin Hbf' },
    },
    entry(2, onRef, {
      date: day(3),
      starts_at: '07:10',
      ends_at: '11:40',
      note: 'ICE 845',
      notes: 'ab 07:12 Gleis 7',
    }),
    entry(3, onRef, { date: day(5), starts_at: '17:05', ends_at: '21:30', note: 'ICE 846' }),
    {
      ...entry(4, onRef, { date: day(6), starts_at: '09:00' }),
      problems: [
        {
          field: 'note',
          value: '330 Zeichen',
          problem: 'zu lang: 330 Zeichen, höchstens 120',
          fix: 'Kurzes in note, Einzelheiten in notes (höchstens 1000 Zeichen)',
        },
      ],
    },
  ]);
  await expect(tid(page, `${ROW}-row-0`)).toContainText(name);
  await expect(tid(page, `${ROW}-row-0`)).toContainText('07:10–11:40 · neu');
  // AC-026: what "übernehmen" saves is in the row.
  await expect(tid(page, `${ROW}-row-0`)).toContainText(
    'Zusatz „ICE 845“ · Notiz „ab 07:12 Gleis 7“ · Adresse „Berlin Hbf“',
  );
  // AC-016: the row with a problem is not ticked and says why.
  await expect(tid(page, `${ROW}-row-2-problem-0`)).toHaveText(
    'Zusatz zu lang: 330 Zeichen, höchstens 120',
  );
  await expect(tid(page, `${ROW}-row-2-edit`)).toBeVisible();
  await expect(tid(page, `${ROW}-apply`)).toHaveText('2 übernehmen');
  await tid(page, `${ROW}-apply`).click();
  await expect(tid(page, `${ROW}-row-0-status`)).toContainText('Eingeplant');
  await expect(tid(page, `${ROW}-row-1-status`)).toContainText('Eingeplant');

  await expect
    .poll(
      async () =>
        (
          await read<{ id: string }[]>(
            `/rest/v1/activities?household_id=eq.${household.id}&name=eq.${encodeURIComponent(name)}&select=id`,
          )
        ).length,
    )
    .toBe(1);
  await expect.poll(async () => (await entriesOf()).length).toBe(2);
  const [first, second] = await entriesOf();
  expect(first).toMatchObject({
    date: day(3),
    starts_at: '07:10:00',
    ends_at: '11:40:00',
    note: 'ICE 845',
    notes: 'ab 07:12 Gleis 7',
  });
  expect(second).toMatchObject({ date: day(5), starts_at: '17:05:00', note: 'ICE 846' });

  await tid(page, `${ROW}-undo`).click();
  await expect(tid(page, `${ROW}-row-0-status`)).toContainText('Zurückgenommen');
  await expect.poll(async () => (await entriesOf()).length).toBe(0);
});

test('AC-019: one draft opens "Vorschlag prüfen" with its values; "Einplanen" adds exactly it', async ({
  page,
}) => {
  await answer(page, [
    entry(
      1,
      { kind: 'activity', name: `bouldern ${suffix}` },
      {
        date: day(4),
        starts_at: '18:00',
        ends_at: '20:00',
        notes: 'Wagen 12, Platz 15',
        people: ['Nadja'],
      },
    ),
  ]);
  await expect(tid(page, `${ROW}-row-0`)).toContainText('18:00–20:00 · verknüpft');
  await tid(page, `${ROW}-open`).click();
  await expect(tid(page, 'add-entry-sheet')).toContainText('Vorschlag prüfen');
  await expect(tid(page, 'add-entry-notes')).toHaveValue('Wagen 12, Platz 15');
  await tid(page, 'add-entry-save').click();
  await expect(tid(page, 'add-entry-sheet')).toHaveCount(0);
  await expect(tid(page, `${ROW}-row-0-status`)).toContainText('Eingeplant');
  const rows = await entriesOf();
  const nadja = rows.find((row) => row.date === day(4));
  expect(nadja).toMatchObject({
    activity_id: bouldern,
    starts_at: '18:00:00',
    ends_at: '20:00:00',
    notes: 'Wagen 12, Platz 15',
  });
  expect(nadja?.eater_ids).toHaveLength(1);
});

test('AC-020: a new activity starts as "Neu" with name and address, then the draft’s values', async ({
  page,
}) => {
  const name = `Zugfahrt ${suffix}`;
  await answer(page, [
    {
      form: 'activity',
      line: 1,
      ref: 'a1',
      problems: [],
      assumed: [],
      activity: { name, address: 'Köln Hbf' },
    },
    entry(
      2,
      { kind: 'activity', ref: 'a1' },
      { date: day(8), starts_at: '06:30', notes: 'Gleis 3' },
    ),
  ]);
  await expect(tid(page, `${ROW}-open`)).toHaveText('Prüfen und anlegen');
  await tid(page, `${ROW}-open`).click();
  await expect(tid(page, 'activity-name')).toHaveValue(name);
  await expect(page.locator('input[value="Köln Hbf"]')).toBeVisible();
  await tid(page, 'add-entry-new-activity-save').click();
  await expect(tid(page, 'add-entry-activity-chosen')).toBeVisible();
  await expect(tid(page, 'add-entry-notes')).toHaveValue('Gleis 3');
  await tid(page, 'add-entry-save').click();
  await expect(tid(page, `${ROW}-row-0-status`)).toContainText('Eingeplant');
  await expect
    .poll(async () =>
      (await entriesOf()).some((row) => row.date === day(8) && row.notes === 'Gleis 3'),
    )
    .toBe(true);
});
