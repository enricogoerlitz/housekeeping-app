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

// Spec 0069, REQ-030 (Enrico 04.12.): a plan line of the agent with a Tageszeit the household does
// not have is no dead end. "Ändern" picks the day and the Tageszeit in place; "n übernehmen" plans
// it through the same checked path. A household of its own; the answer is written by the test.

const suffix = unique();
const household = { id: '', name: `E2E Tageszeit ${suffix}` };
const soup = randomUUID();
const salad = randomUUID();
const CHAT = randomUUID();
const ROW = 'agent-turn-1-extra-0';

test.beforeAll(async () => {
  household.id = await createTestHousehold(household.name);
  await rpc(await accessToken('enrico'), 'apply_changes', {
    p_household_id: household.id,
    p_ops: [
      {
        kind: 'insert',
        table: 'recipes',
        row: { id: soup, title: `Suppe ${suffix}`, kind: 'recipe', servings: 2 },
      },
      {
        kind: 'insert',
        table: 'recipes',
        row: { id: salad, title: `Salat ${suffix}`, kind: 'recipe', servings: 2 },
      },
    ],
  });
});
test.afterAll(async () => {
  if (household.id) await deleteTestHousehold(household.id);
});

async function answer(page: Page, ...events: AgentStreamEvent[]): Promise<void> {
  await tid(page, 'agent-input').fill('Plan uns Mittagessen');
  await tid(page, 'agent-send').click();
  await pushEvents(page, 0, [
    { type: 'chat', chatId: CHAT, title: 'Mittag' },
    { type: 'text', delta: 'Hier zum Übernehmen:' },
    ...events,
    { type: 'done' },
  ]);
  await endStream(page, 0);
}

test('AC-088: a line with an unknown Tageszeit is changed in the card and planned', async ({
  page,
}) => {
  await fakeAgent(page);
  await openInHousehold(page, household);
  await page.goto('/ki-agent');
  await expect(tid(page, 'agent-input')).toBeVisible();
  await answer(page, {
    type: 'extra',
    extra: {
      kind: 'proposal',
      proposal: {
        id: 'call_p',
        title: 'Mittagsmenüs planen',
        actions: [
          { kind: 'plan', target: 'recipe', name: `Suppe ${suffix}`, date: day(1), slot: 'Brunch' },
          { kind: 'plan', target: 'recipe', name: `Salat ${suffix}`, date: day(2), slot: 'Abend' },
        ],
      },
    },
  });
  const first = `${ROW}-entry-0`;
  const second = `${ROW}-entry-1`;
  await expect(tid(page, `${first}-reason`)).toHaveText('Diese Tageszeit gibt es nicht');
  // Only the line that can go is counted.
  await expect(tid(page, `${ROW}-apply`)).toHaveText('1 übernehmen');

  await tid(page, `${first}-edit`).click();
  await expect(tid(page, 'agent-plan-edit-sheet')).toBeVisible();
  await expect(tid(page, `agent-plan-edit-day-${day(1)}`)).toHaveAttribute('aria-checked', 'true');
  await tid(page, 'agent-plan-edit-slot-Mittag').click();
  await tid(page, 'agent-plan-edit-done').click();
  await expect(tid(page, 'agent-plan-edit-sheet')).toHaveCount(0);
  await expect(tid(page, `${first}-reason`)).toHaveCount(0);
  await expect(tid(page, first)).toContainText('· Mittag');

  // A right Tageszeit on the wrong day: "Ohne Tag vormerken".
  await tid(page, `${second}-edit`).click();
  await tid(page, 'agent-plan-edit-later').click();
  await tid(page, 'agent-plan-edit-done').click();
  await expect(tid(page, second)).toContainText('vorgemerkt · Abend');

  await expect(tid(page, `${ROW}-apply`)).toHaveText('2 übernehmen');
  await tid(page, `${ROW}-apply`).click();
  await expect(tid(page, `${first}-status`)).toContainText('Übernommen');
  await expect(tid(page, `${second}-status`)).toContainText('Übernommen');

  const token = await accessToken('enrico');
  const read = async <T>(path: string): Promise<T> =>
    (await (await supabaseFetch(path, { token })).json()) as T;
  const [row] = await read<{ meal_slots: { id: string; name: string }[] }[]>(
    `/rest/v1/households?id=eq.${household.id}&select=meal_slots`,
  );
  const slotId = (name: string) => row?.meal_slots.find((slot) => slot.name === name)?.id;
  const entries = await read<{ recipe_id: string; date: string | null; slot_id: string }[]>(
    `/rest/v1/meal_plan_entries?household_id=eq.${household.id}&select=recipe_id,date,slot_id`,
  );
  expect(entries).toEqual(
    expect.arrayContaining([
      { recipe_id: soup, date: day(1), slot_id: slotId('Mittag') },
      { recipe_id: salad, date: null, slot_id: slotId('Abend') },
    ]),
  );
  expect(entries).toHaveLength(2);
});
