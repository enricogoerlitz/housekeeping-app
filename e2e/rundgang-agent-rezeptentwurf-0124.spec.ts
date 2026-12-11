import type { AgentStreamEvent } from '@housekeeping/core';

import { fakeAgent, pushEvents } from './agent-fake';
import { accessToken, expect, open, rpc, supabaseFetch, test, tid, TODAY, unique } from './helpers';

// Spec 0124, REQ-005 (AC-012): a recipe draft the agent made from the agreed state of the chat –
// a base, a topping, the household's olive salad as its own group and a variant – opens with
// „Prüfen und anlegen“ in the edit mode of the recipe page. Nothing is in the database before
// „Speichern“, exactly one recipe after it. The answer is written by the test (agent-fake.ts).

const CARD = 'agent-turn-1-extra-0';

async function recipesTitled(title: string): Promise<{ id: string; photo_path: string | null }[]> {
  const token = await accessToken('enrico');
  const response = await supabaseFetch(
    `/rest/v1/recipes?title=eq.${encodeURIComponent(title)}&select=id,photo_path`,
    { token },
  );
  return (await response.json()) as { id: string; photo_path: string | null }[];
}

test('AC-012: ein Entwurf mit Bestandteilen und Variante öffnet im Bearbeitungsmodus, erst „Speichern“ legt an', async ({
  page,
}) => {
  const title = `Agent Focaccia mediterran ${unique()}`;
  await fakeAgent(page);
  await open(page, '/ki-agent');
  await tid(page, 'agent-input').fill('Erstelle jetzt das Rezept');
  await tid(page, 'agent-send').click();
  const draft: AgentStreamEvent = {
    type: 'extra',
    extra: {
      kind: 'recipe_draft',
      id: 'call_d',
      reply: {
        draft: {
          title,
          description: 'Schlichte Focaccia mit mediterranem Belag, dazu Olivensalat.',
          servings: 4,
          totalMinutes: 60,
          course: 'main',
          tags: [],
          variants: [{ name: 'Klassisch' }, { name: 'Mit Prosciutto' }],
          ingredients: [
            { name: 'Mehl', amount: '500 g', group: 'Für den Teig' },
            { name: 'Feta', amount: '200 g', group: 'Für den Belag' },
            { name: 'Oliven', amount: '200 g', group: 'Olivensalat' },
            {
              name: 'Prosciutto',
              amount: '100 g',
              group: 'Zum Servieren',
              variant: 'Mit Prosciutto',
            },
          ],
          steps: [
            { text: 'Teig kneten und gehen lassen.' },
            { text: 'Belegen und backen.' },
            { text: 'Mit Prosciutto belegen.', variant: 'Mit Prosciutto' },
          ],
        },
        sources: [],
      },
    },
  };
  await pushEvents(page, 0, [
    { type: 'chat', chatId: 'cccccccc-0000-4000-8000-000000000124', title: 'Focaccia' },
    { type: 'text', delta: 'Hier ist der Entwurf mit allem, was wir vereinbart haben.' },
    draft,
    { type: 'text', delta: 'Angenommen: Mengen des Belags geschätzt.' },
    { type: 'done' },
  ]);
  await expect(tid(page, `${CARD}-title`)).toHaveText(title);

  await tid(page, `${CARD}-check`).click();
  await expect(tid(page, 'recipe-head-title')).toHaveValue(title);
  for (const group of ['Für den Teig', 'Für den Belag', 'Olivensalat'])
    await expect(page.getByText(group, { exact: true }).first()).toBeVisible();
  await expect(tid(page, 'recipe-edit-variants')).toContainText('Mit Prosciutto');
  expect(await recipesTitled(title)).toEqual([]);

  await tid(page, 'recipe-edit-save').click();
  await expect(tid(page, 'recipe-title')).toHaveText(title);
  await expect.poll(async () => (await recipesTitled(title)).length).toBe(1);

  // Test data: the recipe goes again.
  const token = await accessToken('enrico');
  for (const recipe of await recipesTitled(title)) {
    await rpc(token, 'delete_recipe', { recipe_id: recipe.id, today: TODAY });
    if (recipe.photo_path)
      await supabaseFetch('/storage/v1/object/household-media', {
        method: 'DELETE',
        token,
        body: { prefixes: [recipe.photo_path] },
      });
  }
  expect(await recipesTitled(title)).toEqual([]);
});
