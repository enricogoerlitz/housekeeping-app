import type { AgentStreamEvent } from '@housekeeping/core';
import type { Page } from '@playwright/test';

import { callsOf, fakeAgent, pushEvents } from './agent-fake';
import { accessToken, expect, open, supabaseFetch, test, tid, unique } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0103: a proposal of the agent with wrong or missing values opens to fix ("Angaben
// korrigieren") instead of ending as a dead error; a change with one wrong value applies the rest
// and keeps that value to fix. The answer is written by the test (agent-fake.ts).

const CHAT = 'cccccccc-0000-4000-8000-000000000103';
/** The card: the first extra of the answer (turn 1). */
const ROW = 'agent-turn-1-extra-0';

async function answer(page: Page, extras: AgentStreamEvent[]): Promise<void> {
  await fakeAgent(page);
  await open(page, '/ki-agent');
  await tid(page, 'agent-input').fill('Leg die Reise aus der Fahrkarte an');
  await tid(page, 'agent-send').click();
  await pushEvents(page, 0, [
    { type: 'chat', chatId: CHAT, title: 'Reise' },
    { type: 'text', delta: 'Hier zum Übernehmen.' },
    ...extras,
    { type: 'done' },
  ]);
}

const proposal = (actions: unknown[]): AgentStreamEvent =>
  ({
    type: 'extra',
    extra: { kind: 'proposal', proposal: { id: 'call_0103', title: 'Vorschlag', actions } },
  }) as AgentStreamEvent;

test('AC-001 – AC-004, AC-006: eine Reise mit falschem Datum und ohne Personen wird korrigiert und angelegt', async ({
  page,
}) => {
  const place = `München ${unique()}`;
  await answer(page, [
    proposal([
      {
        kind: 'create_entry',
        entity: 'trip',
        name: place,
        fields: [
          { field: 'kind', value: 'Bahnreise', problem: 'Eins von: Reise, Urlaub' },
          {
            field: 'from_on',
            value: '12. Juni',
            problem: 'Ein Tag wie 24.12.2026',
          },
          { field: 'to_on', value: '2027-06-14' },
        ],
      },
    ]),
  ]);
  const row = tid(page, `${ROW}-entry-0`);
  await expect(row).toContainText('3 Angaben passen nicht');
  await expect(tid(page, `${ROW}-apply`)).toHaveCount(0);
  expect((await callsOf(page, 'send'))[0]).toMatchObject({ full: true, edits: true });

  await tid(page, `${ROW}-entry-0-edit`).click();
  const sheet = tid(page, 'agent-change-edit-sheet');
  await expect(sheet).toContainText('Eins von: Reise, Urlaub');
  await expect(sheet).toContainText('Ein Tag wie 24.12.2026');
  await expect(sheet).toContainText('Fehlt');
  // AC-004: a person the household does not have keeps the window open.
  await tid(page, 'agent-change-edit-0-choice-0').click();
  await tid(page, 'agent-change-edit-1-value').fill('12.06.2027');
  await tid(page, 'agent-change-edit-3-value').fill('Oma');
  await tid(page, 'agent-change-edit-done').click();
  await expect(sheet).toContainText('Person „Oma“ gibt es nicht');
  await tid(page, 'agent-change-edit-3-value').fill('');
  await tid(page, 'agent-change-edit-3-choice-0').click();
  await tid(page, 'agent-change-edit-done').click();
  await expect(sheet).toBeHidden();

  await expect(row).toContainText('Neu anlegen');
  await tid(page, `${ROW}-apply`).click();
  const stored = async () =>
    (await (
      await supabaseFetch(
        `/rest/v1/trips?household_id=eq.${seedIds['hh-demo']}&note=eq.${encodeURIComponent(place)}&select=id,from_on,to_on,trip_members(member_id)`,
        { token: await accessToken('enrico') },
      )
    ).json()) as { from_on: string; to_on: string; trip_members: unknown[] }[];
  await expect.poll(stored).toMatchObject([{ from_on: '2027-06-12', to_on: '2027-06-14' }]);
  expect((await stored())[0]?.trip_members).toHaveLength(1);
  await tid(page, `${ROW}-undo`).click();
  await expect.poll(stored).toEqual([]);
});

// Spec 0128, AC-022: the rest to fix opens the recipe's page in its edit mode instead of "Angaben
// korrigieren"; a card of one change opens it with "Prüfen und ändern", so a second line is added.
test('AC-008, AC-013: eine Rezeptänderung mit unbekannter Zutat übernimmt den Rest, die Zutat bleibt zum Korrigieren', async ({
  page,
}) => {
  const token = await accessToken('enrico');
  const recipes = (await (
    await supabaseFetch(
      `/rest/v1/recipes?household_id=eq.${seedIds['hh-demo']}&kind=eq.recipe&select=id,title,servings,variants,ingredients&order=title&limit=40`,
      { token },
    )
  ).json()) as {
    id: string;
    title: string;
    servings: number;
    variants: unknown[];
    ingredients: { id: string; amount?: { text?: string } }[];
  }[];
  const recipe = recipes.find((row) => row.variants.length === 0 && row.ingredients.length > 1);
  const other = recipes.find((row) => row !== recipe && row.servings < 90);
  if (!recipe || !other) throw new Error('seed recipe missing');
  const servings = recipe.servings === 9 ? 8 : 9;
  await answer(page, [
    proposal([
      {
        kind: 'change_entry',
        entity: 'recipe',
        id: recipe.id,
        name: recipe.title,
        fields: [
          { field: 'servings', value: String(servings) },
          { field: 'ingredient_amount', value: 'Kadayif = 30 g' },
        ],
      },
      {
        kind: 'change_entry',
        entity: 'recipe',
        id: other.id,
        name: other.title,
        fields: [{ field: 'servings', value: String(other.servings + 1) }],
      },
    ]),
  ]);
  await tid(page, `${ROW}-entry-1`).click();
  const row = tid(page, `${ROW}-entry-0`);
  await expect(row).toContainText(`Portionen: ${servings}`);
  await expect(row).toContainText('1 Angabe passt nicht: „Kadayif“ ist keine Zutat dieses Rezepts');
  await tid(page, `${ROW}-apply`).click();
  const now = async () =>
    (
      (await (
        await supabaseFetch(`/rest/v1/recipes?id=eq.${recipe.id}&select=servings,ingredients`, {
          token,
        })
      ).json()) as { servings: number; ingredients: { amount?: { text?: string } }[] }[]
    )[0];
  await expect.poll(async () => (await now())?.servings).toBe(servings);
  await expect(row).toContainText('Übernommen · 1 offen');
  await expect(tid(page, `${ROW}-entry-0-edit`)).toBeVisible();

  await tid(page, `${ROW}-undo`).click();
  await expect.poll(async () => (await now())?.servings).toBe(recipe.servings);
});
