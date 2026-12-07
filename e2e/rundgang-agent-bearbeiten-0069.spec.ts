import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { AgentStreamEvent } from '@housekeeping/core';
import type { Page } from '@playwright/test';

import { callsOf, fakeAgent, pushEvents } from './agent-fake';
import { accessToken, expect, open, rpc, supabaseFetch, test, TODAY, tid, unique } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0069, REQ-006 and REQ-008: a proposal may change any field, long cards and card rows open
// with their first entries. The answer is written by the test (agent-fake.ts).

const CHAT = 'cccccccc-0000-4000-8000-0000000000b6';

async function answer(page: Page, extras: AgentStreamEvent[]): Promise<void> {
  await fakeAgent(page);
  await open(page, '/ki-agent');
  await tid(page, 'agent-input').fill('Los');
  await tid(page, 'agent-send').click();
  await pushEvents(page, 0, [
    { type: 'chat', chatId: CHAT, title: 'Los' },
    { type: 'text', delta: 'Hier zum Übernehmen.' },
    ...extras,
    { type: 'done' },
  ]);
}

test('AC-010: eine neue Aktivität mit Art und Adresse wird übernommen', async ({ page }) => {
  const name = `Museum ${unique()}`;
  await answer(page, [
    {
      type: 'extra',
      extra: {
        kind: 'proposal',
        proposal: {
          id: 'call_1',
          title: 'Neue Aktivität',
          actions: [
            {
              kind: 'create_entry',
              entity: 'activity',
              name,
              fields: [
                { field: 'kind', value: 'Kultur' },
                { field: 'address', value: 'Trebbiner Straße 9, Berlin' },
              ],
            },
            {
              kind: 'change_entry',
              entity: 'recipe',
              id: CHAT,
              name: 'Rezept eines anderen Haushalts',
              fields: [{ field: 'servings', value: '9' }],
            },
          ],
        },
      },
    },
  ]);
  await expect(page.getByText('Neu anlegen · Art: Kultur · Adresse: Trebbiner')).toBeVisible();
  // Another household's entry is no row of hers: named with the reason, not to tick.
  await expect(page.getByText('Das Rezept gibt es nicht')).toBeVisible();
  await page.getByText('1 übernehmen').click();
  await expect(page.getByText(name).first()).toBeVisible();
  const stored = async () =>
    (await (
      await supabaseFetch(
        `/rest/v1/activities?name=eq.${encodeURIComponent(name)}&select=id,address,kind_id`,
        { token: await accessToken('enrico') },
      )
    ).json()) as { id: string; address: string; kind_id: string | null }[];
  await expect.poll(stored).toMatchObject([{ address: 'Trebbiner Straße 9, Berlin' }]);
  expect((await stored())[0]?.kind_id).toBeTruthy();
  // "Rückgängig" never deletes a place: the card says so instead of "Zurückgenommen".
  await page.getByText('Rückgängig').click();
  await expect(page.getByText('Bleibt angelegt', { exact: false })).toBeVisible();
  expect((await callsOf(page, 'send'))[0]).toMatchObject({ action: 'send', full: true });
  const [own] = await stored();
  await rpc(await accessToken('enrico'), 'delete_activity', {
    activity_id: own!.id,
    today: TODAY,
  });
  expect(await stored()).toEqual([]);
});

test('AC-012, AC-028: lange Kartenreihe und lange Sammelkarte zeigen den Rest auf Tippen', async ({
  page,
}) => {
  const token = await accessToken('enrico');
  const recipes = (await (
    await supabaseFetch(
      `/rest/v1/recipes?household_id=eq.${seedIds['hh-demo']}&kind=eq.recipe&select=id,title&order=title&limit=17`,
      { token },
    )
  ).json()) as { id: string; title: string }[];
  await answer(page, [
    {
      type: 'extra',
      extra: {
        kind: 'entities',
        id: 'call_2',
        title: 'Alle 17',
        items: recipes.map((recipe) => ({ kind: 'recipe' as const, id: recipe.id })),
      },
    },
    {
      type: 'extra',
      extra: {
        kind: 'proposal',
        proposal: {
          id: 'call_3',
          actions: recipes.map((recipe) => ({
            kind: 'change_entry' as const,
            entity: 'recipe' as const,
            id: recipe.id,
            name: recipe.title,
            fields: [{ field: 'add_tags', value: 'nur Vorschau' }],
          })),
        },
      },
    },
  ]);
  const more = page.getByText('Mehr zeigen (5)');
  await more.click();
  await expect(more).toBeHidden();
  // Security check G3: only the rows on screen are ticked, "Alle 17 zeigen" ticks the rest.
  await expect(page.getByText('12 übernehmen')).toBeVisible();
  const tags = page.getByText('Schlagworte dazu: nur Vorschau');
  await expect(tags).toHaveCount(12);
  await page.getByText('Alle 17 zeigen').click();
  await expect(tags).toHaveCount(17);
  await expect(page.getByText('17 übernehmen')).toBeVisible();
});

test('security check G3: emptying a field or a link to another host starts unticked, with a hint', async ({
  page,
}) => {
  const token = await accessToken('enrico');
  const [recipe] = (await (
    await supabaseFetch(
      `/rest/v1/recipes?household_id=eq.${seedIds['hh-demo']}&kind=eq.recipe&description=neq.&select=id,title&order=title&limit=1`,
      { token },
    )
  ).json()) as { id: string; title: string }[];
  const change = (field: string, value: string) => ({
    kind: 'change_entry' as const,
    entity: 'recipe' as const,
    id: recipe!.id,
    name: recipe!.title,
    fields: [{ field, value }],
  });
  await answer(page, [
    {
      type: 'extra',
      extra: {
        kind: 'proposal',
        proposal: {
          id: 'call_4',
          actions: [
            change('add_tags', 'nur Vorschau'),
            change('description', ''),
            change('add_link', 'http://rezepte.example/a'),
          ],
        },
      },
    },
  ]);
  await expect(page.getByText('1 übernehmen')).toBeVisible();
  await expect(page.getByText('Leert ein Feld oder ändert einen Link – prüf es')).toHaveCount(2);
});

test('AC-016 (REQ-011): what already holds is offered as "Ist schon so", only the rest to take over', async ({
  page,
}) => {
  const token = await accessToken('enrico');
  const recipes = (await (
    await supabaseFetch(
      `/rest/v1/recipes?household_id=eq.${seedIds['hh-demo']}&kind=eq.recipe&servings=lt.90&select=id,title,servings&order=title&limit=3`,
      { token },
    )
  ).json()) as { id: string; title: string; servings: number }[];
  expect(recipes).toHaveLength(3);
  // Shown only, never taken over: the seed stays as it is.
  await answer(page, [
    {
      type: 'extra',
      extra: {
        kind: 'proposal',
        proposal: {
          id: 'call_5',
          actions: recipes.map((recipe, at) => ({
            kind: 'change_entry' as const,
            entity: 'recipe' as const,
            id: recipe.id,
            name: recipe.title,
            fields: [{ field: 'servings', value: String(recipe.servings + (at === 0 ? 0 : 7)) }],
          })),
        },
      },
    },
  ]);
  await expect(page.getByText('Ist schon so')).toHaveCount(1);
  await expect(page.getByText('2 übernehmen')).toBeVisible();
});

const PHOTO = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures/eislaufen-gps.jpg');

/** A draft of a cookbook page as `draft_recipe` hands it over. */
const draftOf = (id: string, title: string, image?: number): AgentStreamEvent => ({
  type: 'extra',
  extra: {
    kind: 'recipe_draft',
    id,
    reply: {
      draft: {
        title,
        description: 'Aus dem Kochbuch.',
        servings: 2,
        totalMinutes: 20,
        course: 'main',
        tags: [],
        variants: [],
        ingredients: [{ name: 'Mehl', amount: '100 g' }],
        steps: [{ text: 'Braten.' }],
        imagePrompt: 'Fried food on a plate',
      },
      sources: [],
    },
    ...(image === undefined ? {} : { image }),
  },
});

test('spec 0075 AC-033, AC-035: nur der Entwurf mit Bildwunsch erzeugt eins, aus dem geschickten Foto', async ({
  page,
}) => {
  const asked: { image?: string; prompt: string }[] = [];
  const jpeg = (await readFile(PHOTO)).toString('base64');
  await page.route('**/functions/v1/ai-image*', async (route) => {
    asked.push(route.request().postDataJSON() as { prompt: string });
    await route.fulfill({ json: { images: [jpeg], failed: 0 } });
  });
  await fakeAgent(page);
  await open(page, '/ki-agent');
  const chooser = page.waitForEvent('filechooser');
  await tid(page, 'agent-attach').click();
  // Spec 0101, REQ-001: "+" opens a menu; its first line is the picker.
  await tid(page, 'agent-attach-files').click();
  await (await chooser).setFiles(PHOTO);
  await expect(tid(page, 'agent-send')).toBeEnabled();
  await tid(page, 'agent-input').fill('Nach der Vorlage');
  await tid(page, 'agent-send').click();
  const plain = `Ohne Bild ${unique()}`;
  const withImage = `Mit Bild ${unique()}`;
  await pushEvents(page, 0, [
    { type: 'chat', chatId: CHAT, title: 'Rezepte' },
    draftOf('call_a', plain),
    draftOf('call_b', withImage, 1),
    { type: 'done' },
  ]);
  await expect(tid(page, 'agent-turn-1-extra-1').getByAltText('Foto zum Entwurf')).toBeVisible();
  await expect(tid(page, 'agent-turn-1-extra-0').getByAltText('Foto zum Entwurf')).toHaveCount(0);
  expect(asked).toHaveLength(1);
  expect(asked[0]?.image).toMatch(/^data:image\/jpeg;base64,/);
  expect(asked[0]?.prompt).toContain('Only the dish shown in the photo');
  // Security check G3: in an answer with an image wish another draft makes its image on a tap.
  await tid(page, 'agent-turn-1-extra-0-make-image').click();
  await expect(tid(page, 'agent-turn-1-extra-0').getByAltText('Foto zum Entwurf')).toBeVisible();
  expect(asked).toHaveLength(2);
});

test('spec 0075 AC-031, AC-032: ten recipes from the photos are ten proposals of their own, without images unasked', async ({
  page,
}) => {
  const asked: string[] = [];
  await page.route('**/functions/v1/ai-image*', async (route) => {
    asked.push(route.request().url());
    await route.abort();
  });
  const titles = Array.from({ length: 10 }, (_, n) => `Seite ${n + 1} (Henssler) ${unique()}`);
  await answer(page, [...titles.map((title, n) => draftOf(`call_s${n}`, title))]);
  for (const [n, title] of titles.entries())
    await expect(tid(page, `agent-turn-1-extra-${n}`)).toContainText(title);
  await expect(page.getByText('Prüfen und anlegen')).toHaveCount(10);
  expect(asked).toEqual([]);
});
