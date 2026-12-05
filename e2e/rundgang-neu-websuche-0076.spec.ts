import type { Page, Route } from '@playwright/test';

import type { AgentStreamEvent, WebSearchReply } from '@housekeeping/core';

import {
  createTestHousehold,
  deleteTestHousehold,
  expect,
  goOffline,
  settle,
  openInHousehold,
  openSettings,
  test,
  tid,
  toastMessage,
  unique,
} from './helpers';

// Spec 0076, REQ-001, REQ-007 and REQ-008: "Neu" on the Übersicht, the web search from an empty
// search and "Gibt es das schon?". Runs in a household of its own, deleted afterwards; the web
// search and the recipe page are stubbed (no paid call).

const household = { id: '', name: `Neu ${unique()}` };

test.beforeAll(async () => {
  household.id = await createTestHousehold(household.name);
});
test.afterAll(async () => {
  if (household.id) await deleteTestHousehold(household.id);
});

const start = (page: Page) => openInHousehold(page, household);

async function choose(page: Page, item: string): Promise<void> {
  await tid(page, 'today-new').click();
  await tid(page, `today-new-${item}`).click();
}

const CARD = 'https://beef64.example.com/';

async function stubSearch(page: Page, query: string): Promise<string[]> {
  const queries: string[] = [];
  const reply: WebSearchReply = {
    provider: 'serper',
    query,
    results: [{ url: CARD, title: query, source: 'beef64.example.com' }],
  };
  await page.route('**/functions/v1/web-search', async (route: Route) => {
    const body = route.request().postDataJSON() as { query?: string; mode?: string };
    if (body.mode === 'place') {
      await route.fulfill({ json: {} });
      return;
    }
    queries.push(body.query ?? '');
    await route.fulfill({ json: reply });
  });
  return queries;
}

async function createRestaurant(page: Page, name: string, website?: string): Promise<void> {
  await choose(page, 'neu-restaurant');
  await tid(page, 'restaurant-name').fill(name);
  if (website) await tid(page, 'restaurant-website').fill(website);
  await tid(page, 'restaurant-save').click();
}

test('AC-001, AC-014: "Neu → Restaurant" creates over the Übersicht, "Öffnen" leads there', async ({
  page,
}) => {
  const name = `Wirtshaus ${unique()}`;
  await start(page);
  await choose(page, 'neu-restaurant');
  await expect(tid(page, 'restaurant-sheet')).toBeVisible();
  await tid(page, 'restaurant-sheet-close').click();
  await expect(tid(page, 'restaurant-sheet')).toBeHidden();
  await expect(tid(page, 'today-screen')).toBeVisible();

  await createRestaurant(page, name);
  await expect(tid(page, 'known-entries')).toHaveCount(0);
  await expect(toastMessage(page)).toHaveText('Restaurant angelegt');
  await expect(tid(page, 'today-screen')).toBeVisible();
  await page.getByRole('button', { name: 'Öffnen', exact: true }).click();
  await expect(page.getByText(name).first()).toBeVisible();
  await expect(page).toHaveURL(/restaurant/);
});

test('AC-002: each of the eleven opens the window of its area', async ({ page }) => {
  await start(page);
  const windows: [string, string][] = [
    ['neu-rezept', 'new-recipe-sheet'],
    ['neu-restaurant', 'restaurant-sheet'],
    ['neu-aktivitaet', 'activity-sheet'],
    ['neu-eintrag', 'add-entry-sheet'],
    ['rezeptzutaten', 'pantry-check-sheet'],
    ['aus-kalender', 'pantry-check-sheet'],
    ['neu-dauerposten', 'recurring-sheet'],
    ['neu-reise', 'trip-sheet'],
    ['neu-reisetasche', 'bag-new-sheet'],
    ['neu-artikel', 'new-article-sheet'],
  ];
  for (const [item, sheet] of windows) {
    await choose(page, item);
    await expect(tid(page, sheet), item).toBeVisible();
    await settle(page);
    await page.keyboard.press('Escape');
    await expect(tid(page, sheet), item).toBeHidden();
    await expect(tid(page, 'today-screen')).toBeVisible();
  }
  // No window of its own: the list with the cursor in "Was fehlt?".
  await choose(page, 'neu-posten');
  await expect(tid(page, 'smart-input')).toBeFocused();
  await expect(page).toHaveURL(/\/liste$/);
});

test('AC-003: offline "Neu" itself is greyed out and says why', async ({ page }) => {
  await start(page);
  await goOffline(page);
  const neu = tid(page, 'today-new');
  await expect(neu).toHaveAttribute('aria-disabled', 'true');
  await expect(neu).toHaveAttribute(
    'aria-description',
    'Offline – zum Bearbeiten brauchst du Netz',
  );
  await neu.click({ force: true });
  await expect(tid(page, 'today-new-menu')).toHaveCount(0);
  await expect(tid(page, 'today-new-neu-rezept')).toHaveCount(0);
});

test('AC-010: an empty search looks on the web at once: restaurants, activities, recipes', async ({
  page,
}) => {
  const query = `Beef ${unique()} House`;
  const queries = await stubSearch(page, query);
  await start(page);
  // The search shows once there is something to search.
  await createRestaurant(page, `Gasthof ${unique()}`);
  await expect(toastMessage(page)).toHaveText('Restaurant angelegt');
  await choose(page, 'neu-aktivitaet');
  await tid(page, 'activity-name').fill(`Wandern ${unique()}`);
  await tid(page, 'activity-save').click();
  await expect(toastMessage(page)).toHaveText('Aktivität angelegt');
  await choose(page, 'neu-rezept');
  await tid(page, 'new-recipe-title').fill(`Gulasch ${unique()}`);
  await tid(page, 'new-recipe-save').click();
  await expect(toastMessage(page)).toHaveText('Rezept angelegt');

  await page.goto('/erleben?ansicht=restaurants');
  await tid(page, 'restaurant-search').fill(query);
  await tid(page, 'empty-search-web').click();
  await expect(tid(page, 'restaurant-web-sheet')).toBeVisible();
  await expect.poll(() => queries).toEqual([query]);
  await expect(tid(page, 'restaurant-web-sheet')).toContainText('beef64.example.com');
  await tid(page, 'restaurant-web-cancel').click();
  await expect(tid(page, 'restaurant-name')).toHaveValue(query);
  await tid(page, 'restaurant-sheet-close').click();
  // ✕ goes back in the history (url-state.ts); a goto before that Back landed was aborted by it
  // (net::ERR_ABORTED in CI).
  await expect(tid(page, 'restaurant-sheet')).toBeHidden();

  await page.goto('/erleben?ansicht=aktivitaeten');
  await tid(page, 'activity-search').fill(query);
  await tid(page, 'empty-search-web').click();
  await expect(tid(page, 'activity-web-sheet')).toContainText('beef64.example.com');
  await tid(page, 'activity-web-cancel').click();
  await expect(tid(page, 'activity-name')).toHaveValue(query);
  await tid(page, 'activity-sheet-close').click();
  await expect(tid(page, 'activity-sheet')).toBeHidden();

  await page.goto('/erleben');
  await tid(page, 'recipe-search').fill(query);
  await tid(page, 'empty-search-web').click();
  await expect(tid(page, 'new-recipe-title')).toHaveValue(query);
  await expect(tid(page, 'new-recipe-sheet')).toContainText('beef64.example.com');
  expect(queries).toEqual([query, query, query]);
});

test('AC-011: offline "Im Web suchen" is greyed out', async ({ page }) => {
  await start(page);
  await createRestaurant(page, `Taverne ${unique()}`);
  await expect(toastMessage(page)).toHaveText('Restaurant angelegt');
  await page.goto('/erleben?ansicht=restaurants');
  await tid(page, 'restaurant-search').fill(`Nirgends ${unique()}`);
  await expect(tid(page, 'empty-search-web')).toBeEnabled();
  await goOffline(page);
  await expect(tid(page, 'empty-search-web')).toHaveAttribute('aria-disabled', 'true');
});

test('AC-012: "Gemüse-Lasagne" next to "Gemüselasagne" asks, and creates only after "Trotzdem anlegen"', async ({
  page,
}) => {
  await start(page);
  const create = async (title: string) => {
    await choose(page, 'neu-rezept');
    await tid(page, 'new-recipe-title').fill(title);
    await tid(page, 'new-recipe-save').click();
  };
  await create('Gemüselasagne');
  await expect(toastMessage(page)).toHaveText('Rezept angelegt');

  await create('Gemüse-Lasagne');
  await expect(tid(page, 'known-entries')).toContainText('Gemüselasagne');
  await expect(tid(page, 'known-entries')).toContainText('gleicher Name');
  await tid(page, 'known-entries-cancel').click();
  await expect(tid(page, 'known-entries')).toBeHidden();
  await expect(tid(page, 'new-recipe-title')).toHaveValue('Gemüse-Lasagne');

  await tid(page, 'new-recipe-save').click();
  await tid(page, 'known-entries-create').click();
  await expect(tid(page, 'new-recipe-sheet')).toBeHidden();
  await page.goto('/erleben?suche=lasagne');
  await expect(tid(page, 'recipe-count')).toContainText('2');

  // "Öffnen" goes to the one there is; nothing new is created.
  await page.goto('/');
  await create('gemüselasagne');
  await tid(page, 'known-entries')
    .getByRole('button', { name: /: Öffnen$/ })
    .first()
    .click();
  await expect(tid(page, 'recipe-title')).toHaveText(/Gemüse-?lasagne/i);
});

test('release security check: signing out in another tab closes "Gibt es das schon?"', async ({
  page,
  context,
}) => {
  await start(page);
  const title = `Brotsuppe ${unique()}`;
  await choose(page, 'neu-rezept');
  await tid(page, 'new-recipe-title').fill(title);
  await tid(page, 'new-recipe-save').click();
  await expect(toastMessage(page)).toHaveText('Rezept angelegt');
  await choose(page, 'neu-rezept');
  await tid(page, 'new-recipe-title').fill(title);
  await tid(page, 'new-recipe-save').click();
  await expect(tid(page, 'known-entries')).toContainText(title);

  const other = await context.newPage();
  await other.goto('/');
  await openSettings(other);
  await tid(other, 'settings-sign-out').click();
  await expect(tid(other, 'login-screen')).toBeVisible();
  await page.bringToFront();
  await expect(tid(page, 'login-screen')).toBeVisible();
  await expect(tid(page, 'known-entries')).toHaveCount(0);
});

test('AC-013: the same website of a chain is named and allowed', async ({ page }) => {
  await start(page);
  await createRestaurant(page, 'Peter Pane Mitte', 'peterpane.de');
  await expect(toastMessage(page)).toHaveText('Restaurant angelegt');
  await createRestaurant(page, 'Peter Pane Steglitz', 'https://www.peterpane.de/steglitz');
  await expect(tid(page, 'known-entries')).toContainText('Peter Pane Mitte');
  await expect(tid(page, 'known-entries')).toContainText('gleiche Website');
  await tid(page, 'known-entries-create').click();
  await expect(tid(page, 'restaurant-sheet')).toBeHidden();
  await page.goto('/erleben?ansicht=restaurants&suche=peter');
  await expect(tid(page, 'restaurant-count')).toContainText('2');
});

test('AC-012: "Speichern" at a card of the agent asks too', async ({ page }) => {
  const name = `Crackers ${unique()}`;
  const events: AgentStreamEvent[] = [
    { type: 'chat', chatId: crypto.randomUUID(), title: 'Mitte' },
    { type: 'text', delta: 'Ein Haus in Mitte.' },
    {
      type: 'cards',
      title: 'Mitte',
      followUps: [],
      cards: [{ index: 0, kind: 'restaurant', name: `${name} Mitte`, why: 'Schön.', tags: [] }],
    },
    { type: 'done' },
  ];
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
    'access-control-allow-methods': 'POST, OPTIONS',
  };
  await page.route('**/functions/v1/ai-agent', (route) =>
    route.request().method() === 'OPTIONS'
      ? route.fulfill({ status: 204, headers: cors })
      : route.fulfill({
          headers: { ...cors, 'content-type': 'text/event-stream' },
          body: events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''),
        }),
  );
  await start(page);
  await createRestaurant(page, name);
  await expect(toastMessage(page)).toHaveText('Restaurant angelegt');
  await page.goto('/ki-agent');
  await tid(page, 'agent-input').fill('Mitte');
  await tid(page, 'agent-send').click();
  await tid(page, 'agent-turn-1-card-0-save').click();
  await expect(tid(page, 'known-entries')).toContainText(name);
  await tid(page, 'known-entries-cancel').click();
  await expect(tid(page, 'agent-turn-1-card-0-save')).toBeVisible();
  await tid(page, 'agent-turn-1-card-0-save').click();
  await tid(page, 'known-entries-create').click();
  await expect(tid(page, 'agent-turn-1-card-0-saved')).toBeVisible();
});

test('AC-015: "Foto" of a new restaurant opens the photo window from the Übersicht and the calendar', async ({
  page,
}) => {
  await start(page);
  await choose(page, 'neu-restaurant');
  await tid(page, 'restaurant-form-photo').click();
  await expect(tid(page, 'restaurant-form-photo-window')).toBeVisible();
  await tid(page, 'restaurant-form-photo-window-cancel').click();
  await expect(tid(page, 'restaurant-form-photo-window')).toBeHidden();
  await tid(page, 'restaurant-sheet-close').click();

  await choose(page, 'neu-eintrag');
  await tid(page, 'add-entry-tab-restaurants').click();
  await tid(page, 'add-entry-new-restaurant').click();
  await tid(page, 'restaurant-form-photo').click();
  await expect(tid(page, 'restaurant-form-photo-window')).toBeVisible();
});
