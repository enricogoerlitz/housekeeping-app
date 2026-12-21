import { randomUUID } from 'node:crypto';

import type { AgentStreamEvent } from '@housekeeping/core';
import type { Page } from '@playwright/test';

import { endStream, fakeAgent, pushEvents } from './agent-fake';
import {
  accessToken,
  createTestHousehold,
  deleteTestHousehold,
  expect,
  openInHousehold,
  rpc,
  supabaseFetch,
  test,
  tid,
  unique,
} from './helpers';

// Spec 0165: the agent proposes changes of a collection; the card names the collection and lists
// its changes, „1 übernehmen“ writes them in one call, „Rückgängig“ takes them back, deleting a
// collection is its own confirmed line and keeps its recipes. A household of its own; the answer
// is written by the test (agent-fake.ts).

const suffix = unique();
const household = { id: '', name: `Agent Sammlungen ${suffix}` };
const silvester = randomUUID();
const fondue = randomUUID();
const waffeln = randomUUID();
const ROW = 'agent-turn-1-extra-0';

const read = async <T>(path: string): Promise<T> =>
  (await (await supabaseFetch(path, { token: await accessToken('enrico') })).json()) as T;

const contents = async () =>
  (
    await read<{ recipe_id: string }[]>(
      `/rest/v1/collection_recipes?collection_id=eq.${silvester}&select=recipe_id&order=sort`,
    )
  ).map((row) => row.recipe_id);

test.beforeAll(async () => {
  household.id = await createTestHousehold(household.name);
  const recipe = (id: string, title: string) => ({
    kind: 'insert',
    table: 'recipes',
    row: { id, title, servings: 4, course: 'main' },
  });
  await rpc(await accessToken('enrico'), 'apply_changes', {
    p_household_id: household.id,
    p_ops: [
      {
        kind: 'insert',
        table: 'recipes',
        row: {
          id: silvester,
          kind: 'collection',
          title: `Silvester ${suffix}`,
          servings: 4,
          course: null,
        },
      },
      recipe(fondue, `Fondue ${suffix}`),
      recipe(waffeln, `Raclette-Waffeln ${suffix}`),
      {
        kind: 'insert',
        table: 'collection_recipes',
        row: { id: randomUUID(), collection_id: silvester, recipe_id: fondue, sort: 0 },
      },
    ],
  });
});
test.afterAll(async () => {
  if (household.id) await deleteTestHousehold(household.id);
});

async function answer(page: Page, message: string, actions: unknown[]): Promise<void> {
  await fakeAgent(page);
  await openInHousehold(page, household);
  await page.goto('/ki-agent');
  await expect(tid(page, 'agent-input')).toBeVisible();
  await tid(page, 'agent-input').fill(message);
  await tid(page, 'agent-send').click();
  const events: AgentStreamEvent[] = [
    { type: 'chat', chatId: randomUUID(), title: 'Sammlung' },
    { type: 'text', delta: 'Hier zum Übernehmen:' },
    {
      type: 'extra',
      extra: { kind: 'proposal', proposal: { id: 'call_s', title: 'Silvester', actions } },
    } as AgentStreamEvent,
    { type: 'done' },
  ];
  await pushEvents(page, 0, events);
  await endStream(page, 0);
}

test('AC-005, AC-007, AC-018, AC-019: the card lists the changes; „1 übernehmen“ puts the recipe in, „Rückgängig“ takes it back', async ({
  page,
}) => {
  await answer(page, `Leg die Raclette-Waffeln statt Fondue in Silvester ${suffix}`, [
    {
      kind: 'change_entry',
      entity: 'collection',
      id: silvester,
      name: `Silvester ${suffix}`,
      fields: [
        { field: 'add_recipe', value: `Raclette-Waffeln ${suffix}` },
        { field: 'remove_recipe', value: `Fondue ${suffix}` },
      ],
    },
  ]);
  const row = tid(page, `${ROW}-entry-0`);
  await expect(row).toContainText(`Silvester ${suffix}`);
  await expect(row).toContainText(`+ Raclette-Waffeln ${suffix}`);
  await expect(row).toContainText(`– Fondue ${suffix}`);
  // A collection has no dialog: „1 übernehmen“, not „Prüfen und ändern“.
  await expect(tid(page, `${ROW}-review`)).toHaveCount(0);
  expect(await contents()).toEqual([fondue]);
  // It takes a recipe out: not ticked at first, the person ticks it herself.
  await expect(row).toContainText('Nimmt Rezepte aus der Sammlung – prüf es');
  await expect(tid(page, `${ROW}-apply`)).toHaveCount(0);
  await row.click();
  await tid(page, `${ROW}-apply`).click();
  await expect.poll(contents).toEqual([waffeln]);
  await expect(tid(page, `${ROW}-made`)).toBeVisible();
  // Both recipes are still there.
  expect(
    await read<{ id: string }[]>(`/rest/v1/recipes?id=in.(${fondue},${waffeln})&select=id`),
  ).toHaveLength(2);

  await tid(page, `${ROW}-undo`).click();
  await expect.poll(contents).toEqual([fondue]);
});

test('AC-020: deleting the collection is its own confirmed line; its recipes stay', async ({
  page,
}) => {
  await answer(page, `Lösche die Sammlung Silvester ${suffix}`, [
    { kind: 'delete_collection', id: silvester, name: `Silvester ${suffix}` },
  ]);
  await expect(tid(page, `${ROW}-entry-0`)).toContainText('Sammlung löschen · Rezepte bleiben');
  await expect(tid(page, `${ROW}-apply`)).toHaveCount(0);
  await tid(page, `${ROW}-entry-0-delete`).click();
  await tid(page, `${ROW}-confirm-confirm`).click();
  await expect
    .poll(async () => read<{ id: string }[]>(`/rest/v1/recipes?id=eq.${silvester}&select=id`))
    .toEqual([]);
  expect(
    await read<{ id: string }[]>(`/rest/v1/recipes?id=in.(${fondue},${waffeln})&select=id`),
  ).toHaveLength(2);
});
