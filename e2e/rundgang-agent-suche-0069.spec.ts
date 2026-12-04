import type {
  AgentStreamEvent,
  RecipeDraftReply,
  WebResult,
  WebSearchReply,
} from '@housekeeping/core';
import type { Page, Route } from '@playwright/test';

import { callsOf, endStream, fakeAgent, pushEvents } from './agent-fake';
import {
  createTestHousehold,
  deleteTestHousehold,
  expect,
  goOffline,
  openInHousehold,
  test,
  tid,
  toastMessage,
  unique,
} from './helpers';

// Spec 0069, REQ-005 (AC-008, AC-009, AC-029): /rezept-suche, /restaurant-suche and
// /aktivität-suche search the web from the chat without a model run; a hit is taken over as in the
// app's search windows, and the agent hears of it with the next message. In a household of its own;
// the web search, the recipe page and the agent are stubbed.

const household = { id: '', name: `Suche ${unique()}` };

test.beforeAll(async () => {
  household.id = await createTestHousehold(household.name);
});
test.afterAll(async () => {
  if (household.id) await deleteTestHousehold(household.id);
});

const PAGE = 'https://www.chefkoch.de/rezepte/1/lasagne.html';

async function stubSearch(
  page: Page,
  results: WebResult[],
): Promise<{ kind: string; query: string }[]> {
  const asked: { kind: string; query: string }[] = [];
  await page.route('**/functions/v1/web-search', async (route: Route) => {
    const body = route.request().postDataJSON() as { mode: string; kind: string; query: string };
    if (body.mode === 'place') {
      await route.fulfill({ json: { proposal: {} } });
      return;
    }
    asked.push({ kind: body.kind, query: body.query });
    const reply: WebSearchReply = { provider: 'serper', query: body.query, results };
    await route.fulfill({ json: reply });
  });
  return asked;
}

async function stubRecipe(page: Page, title: string): Promise<void> {
  const reply: RecipeDraftReply = {
    draft: {
      title,
      description: 'Klassisch.',
      servings: 4,
      course: 'main',
      tags: [],
      variants: [],
      ingredients: [{ name: 'Lasagneplatten', amount: '250 g' }],
      steps: [{ text: 'Schichten und backen' }],
    },
    sources: [{ url: PAGE, kind: 'page', read: true }],
  };
  await page.route('**/functions/v1/ai-recipe-draft', (route) => route.fulfill({ json: reply }));
}

/** Hits without a photo: the three suggestions of the AI are not made here (503). */
test.beforeEach(({ allowConsoleError }) => allowConsoleError(/503/));

async function openAgent(page: Page): Promise<void> {
  await fakeAgent(page);
  await openInHousehold(page, household);
  await page.goto('/ki-agent');
  await expect(tid(page, 'agent-input')).toBeVisible();
}

const answer: AgentStreamEvent[] = [{ type: 'text', delta: 'Gern.' }, { type: 'done' }];

for (const viewport of [undefined, { width: 1440, height: 900 }]) {
  test.describe(viewport ? 'desktop' : 'phone', () => {
    if (viewport) test.use({ viewport });

    test('AC-008, AC-009: "/rezept-suche Lasagne" shows hits without a model run; a recipe made from one reaches the agent', async ({
      page,
    }) => {
      const title = `Lasagne ${unique()}`;
      const asked = await stubSearch(page, [
        { url: PAGE, title, source: 'chefkoch.de' },
        { url: `${PAGE}?2`, title: 'Blitz-Lasagne', source: 'chefkoch.de' },
      ]);
      await stubRecipe(page, title);
      await openAgent(page);
      const input = tid(page, 'agent-input');
      await input.pressSequentially('/rezept-suche Lasagne');
      await expect(tid(page, 'agent-search-command')).toHaveText('/rezept-suche');
      await expect(input).toHaveValue('Lasagne');
      await input.press('Enter');
      await expect(tid(page, 'agent-search-0-query')).toHaveText('Lasagne');
      await expect(tid(page, 'agent-search-0-card-0')).toContainText(title);
      await expect(tid(page, 'agent-search-0-card-1')).toContainText('Blitz-Lasagne');
      expect(asked).toEqual([{ kind: 'recipe', query: 'Lasagne' }]);
      // The command went with its search; nothing was asked of the agent.
      await expect(tid(page, 'agent-search-command')).toHaveCount(0);
      expect(await callsOf(page, 'send')).toHaveLength(0);

      // Open and take over as in the search window; saved in the recipe editor.
      await tid(page, 'agent-search-0-card-0').click();
      await expect(tid(page, 'agent-search-0-preview-ingredients')).toContainText('Lasagneplatten');
      await tid(page, 'agent-search-0-take').click();
      await expect(tid(page, 'recipe-head-title')).toHaveValue(title);
      await tid(page, 'recipe-edit-save').click();
      await expect(tid(page, 'recipe-title')).toHaveText(title);
      await page.goBack();
      await expect(tid(page, 'agent-search-0-created')).toContainText(title);

      await input.fill('Mach daraus eine vegane Variante');
      await tid(page, 'agent-send').click();
      await pushEvents(page, 0, answer);
      await endStream(page, 0);
      const [first] = await callsOf(page, 'send');
      expect(first).toMatchObject({
        message: 'Mach daraus eine vegane Variante',
        searches: [
          {
            kind: 'recipe',
            query: 'Lasagne',
            found: [{ title, url: PAGE }, { title: 'Blitz-Lasagne' }],
            created: [{ kind: 'recipe', name: title }],
          },
        ],
      });
      // The hits stay above the question; the agent knows them now.
      await expect(tid(page, 'agent-turn-1-text')).toHaveText('Gern.');
      const hits = await tid(page, 'agent-search-0').boundingBox();
      const question = await tid(page, 'agent-turn-0').boundingBox();
      expect(hits!.y).toBeLessThan(question!.y);
      expect(asked).toHaveLength(1);
      await input.fill('Und für 6?');
      await tid(page, 'agent-send').click();
      await expect.poll(async () => (await callsOf(page, 'send')).length).toBe(2);
      expect((await callsOf(page, 'send'))[1]).toMatchObject({ searches: [] });
    });
  });
}

test('AC-008: a restaurant found in the chat fills its form, "Gibt es das schon?" asks the second time', async ({
  page,
}) => {
  const name = `Crackers ${unique()}`;
  const asked = await stubSearch(page, [
    {
      url: 'https://www.google.com/maps/place/?q=1',
      title: name,
      source: 'Google Maps',
      address: 'Friedrichstraße 158, Berlin',
      mapsUrl: 'https://www.google.com/maps/place/?q=1',
      websiteUrl: 'https://crackers.example.com/',
    },
  ]);
  await openAgent(page);
  const input = tid(page, 'agent-input');
  for (const round of [0, 1]) {
    await input.pressSequentially('/rest');
    await expect(page.getByRole('group', { name: 'Nur suchen, ohne Agent' })).toBeVisible();
    await tid(page, 'agent-slash-restaurant-suche').click();
    await input.pressSequentially('Crackers Mitte');
    await tid(page, 'agent-send').click();
    await tid(page, `agent-search-${round}-card-0`).click();
    await tid(page, `agent-search-${round}-take`).click();
    await expect(tid(page, 'restaurant-name')).toHaveValue(name);
    await tid(page, 'restaurant-save').click();
    if (round === 0) {
      await expect(toastMessage(page)).toHaveText('Restaurant angelegt');
      await expect(tid(page, 'agent-search-0-created')).toContainText(name);
    }
  }
  await expect(tid(page, 'known-entries')).toContainText(name);
  await tid(page, 'known-entries-cancel').click();
  expect(asked.map((entry) => entry.kind)).toEqual(['restaurant', 'restaurant']);
  expect(await callsOf(page, 'send')).toHaveLength(0);
});

test('AC-008: an activity found in the chat fills its form', async ({ page }) => {
  const name = `Kletterhalle ${unique()}`;
  const asked = await stubSearch(page, [
    { url: 'https://kletter.example.com/', title: name, source: 'kletter.example.com' },
  ]);
  await openAgent(page);
  await tid(page, 'agent-input').fill('/aktivität-suche Kletterhalle');
  await tid(page, 'agent-send').click();
  await tid(page, 'agent-search-0-card-0').click();
  await tid(page, 'agent-search-0-take').click();
  await expect(tid(page, 'activity-name')).toHaveValue(name);
  await tid(page, 'activity-save').click();
  await expect(tid(page, 'agent-search-0-created')).toContainText(name);
  expect(asked).toEqual([{ kind: 'activity', query: 'Kletterhalle' }]);
});

test('AC-029: ✕ at "/rezept-suche" and backspace leave the cursor in the field', async ({
  page,
}) => {
  await openAgent(page);
  const input = tid(page, 'agent-input');
  await input.pressSequentially('/rezept');
  await tid(page, 'agent-slash-rezept-suche').click();
  await expect(tid(page, 'agent-search-command')).toBeVisible();
  await input.pressSequentially('Las');
  await tid(page, 'agent-search-command').click();
  await expect(tid(page, 'agent-search-command')).toHaveCount(0);
  await expect(input).toBeFocused();
  await page.keyboard.type('agne');
  await expect(input).toHaveValue('Lasagne');

  await input.fill('');
  await input.pressSequentially('/rezept-suche ');
  await expect(tid(page, 'agent-search-command')).toBeVisible();
  await page.keyboard.press('Backspace');
  await expect(tid(page, 'agent-search-command')).toHaveCount(0);
  await expect(input).toBeFocused();
});

test('REQ-005: a search that fails can be tried again; "Neuer Chat" takes the hits away; offline it is off', async ({
  page,
}) => {
  let fail = true;
  await page.route('**/functions/v1/web-search', async (route: Route) => {
    if (fail) {
      await route.fulfill({ status: 503, json: { error: 'ai_unavailable' } });
      return;
    }
    await route.fulfill({ json: { provider: 'serper', query: 'x', results: [] } });
  });
  await openAgent(page);
  await tid(page, 'agent-input').fill('/rezept-suche Nichts');
  await tid(page, 'agent-send').click();
  await expect(tid(page, 'agent-search-0-error')).toBeVisible();
  fail = false;
  await tid(page, 'agent-search-0-again').click();
  await expect(tid(page, 'agent-search-0-empty')).toBeVisible();
  await tid(page, 'agent-new').click();
  await expect(tid(page, 'agent-search-0')).toHaveCount(0);
  await expect(tid(page, 'agent-start')).toBeVisible();

  await tid(page, 'agent-input').fill('/rezept-suche Lasagne');
  await goOffline(page);
  await expect(tid(page, 'agent-send')).toHaveAttribute('aria-disabled', 'true');
});
