import { randomUUID } from 'node:crypto';

import type { AgentCard, AgentExtra, AgentStreamEvent } from '@housekeeping/core';
import type { Page } from '@playwright/test';

import { endStream, fakeAgent, pushEvents } from './agent-fake';
import {
  accessToken,
  createTestHousehold,
  deleteTestHousehold,
  expect,
  openInHousehold,
  rpc,
  test,
  tid,
  toastMessage,
  unique,
} from './helpers';

// Spec 0069, REQ-024 and REQ-014: the result cards in the chat do what the app's lists do, show as
// cards or as a calm list, places from the web come with website and Google Maps, proposals can be
// declined. A household of its own; the answer is written by the test (agent-fake.ts).

const DESKTOP = { width: 1440, height: 900 };
const suffix = unique();
const household = { id: '', name: `E2E Karten ${suffix}` };
const soup = randomUUID();
const mario = randomUUID();
const zoo = randomUUID();
const CHAT = randomUUID();

test.beforeAll(async () => {
  household.id = await createTestHousehold(household.name);
  await rpc(await accessToken('enrico'), 'apply_changes', {
    p_household_id: household.id,
    p_ops: [
      {
        kind: 'insert',
        table: 'recipes',
        row: { id: soup, title: 'Linsensuppe E2E', kind: 'recipe', servings: 2 },
      },
      {
        kind: 'insert',
        table: 'restaurants',
        row: {
          id: mario,
          name: 'Mario E2E',
          tags: [],
          cuisine: 'Italienisch',
          maps_url: 'https://www.google.com/maps?cid=1',
          website_url: 'https://mario.example.com/',
        },
      },
      {
        kind: 'insert',
        table: 'activities',
        row: { id: zoo, name: 'Tierpark E2E', name_key: 'tierpark e2e' },
      },
    ],
  });
});
test.afterAll(async () => {
  if (household.id) await deleteTestHousehold(household.id);
});

const entities: AgentExtra = {
  kind: 'entities',
  id: 'call_e',
  title: 'Für heute',
  items: [
    { kind: 'recipe', id: soup },
    { kind: 'restaurant', id: mario },
    { kind: 'activity', id: zoo },
  ],
};
const place = (index: number, card: Partial<AgentCard>): AgentCard => ({
  index,
  kind: 'restaurant',
  name: `Ort ${index}`,
  why: 'Ruhig, gute Pasta und ein Tisch am Fenster.',
  tags: [],
  ...card,
});
const places: AgentCard[] = [
  place(0, {
    name: `Trattoria Lucia ${suffix}`,
    category: 'Italienisch',
    rating: 4.5,
    priceLevel: 2,
    mapsUrl: 'https://www.google.com/maps?cid=42',
    websiteUrl: 'https://lucia.example.com/',
  }),
  place(1, { name: `Kletterwald ${suffix}`, kind: 'activity' }),
];

async function answer(page: Page, ...events: AgentStreamEvent[]): Promise<void> {
  await tid(page, 'agent-input').fill('Was machen wir?');
  await tid(page, 'agent-send').click();
  await pushEvents(page, 0, [
    { type: 'chat', chatId: CHAT, title: 'Heute' },
    { type: 'text', delta: 'Drei Ideen:' },
    ...events,
    { type: 'done' },
  ]);
  await endStream(page, 0);
}

async function openAgent(page: Page): Promise<void> {
  await fakeAgent(page);
  await openInHousehold(page, household);
  await page.goto('/ki-agent');
  await expect(tid(page, 'agent-input')).toBeVisible();
}

const ROW = 'agent-turn-1-extra-0';

/** Escape once the ⋯ that opened the window has faded out; until then the menu's layer takes it. */
async function escape(page: Page, window: string): Promise<void> {
  await expect(async () => {
    await page.keyboard.press('Escape');
    await expect(page.getByTestId(window)).toHaveCount(0, { timeout: 1_000 });
  }).toPass();
}

/** Records what `window.open` got instead of opening it. */
async function catchWindows(page: Page): Promise<() => Promise<string[]>> {
  await page.evaluate(() => {
    const own = window as unknown as { opened: string[] };
    own.opened = [];
    window.open = (url) => {
      own.opened.push(String(url));
      return null;
    };
  });
  return () => page.evaluate(() => (window as unknown as { opened: string[] }).opened);
}

test('AC-070: cards or list, the choice stays on the device; the list keeps every function', async ({
  page,
}) => {
  await openAgent(page);
  await answer(page, { type: 'extra', extra: entities });
  await expect(tid(page, `${ROW}-heading`)).toHaveText('Für heute');
  await expect(tid(page, `${ROW}-row`)).toBeVisible();
  await tid(page, `${ROW}-view-list`).click();
  await expect(tid(page, `${ROW}-list`)).toBeVisible();
  await expect(tid(page, `${ROW}-row`)).toHaveCount(0);

  // The three rows share their columns: ⋯ stands at the same edge, 44 pt to tap.
  const menus = await Promise.all(
    [0, 1, 2].map((index) => tid(page, `${ROW}-${index}-more`).boundingBox()),
  );
  for (const box of menus) {
    expect(box?.x).toBe(menus[0]?.x);
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
  }
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);

  // A row has the bookmark in ⋯.
  await tid(page, `${ROW}-2-more`).click();
  await expect(tid(page, `${ROW}-2-more-remember`)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(tid(page, `${ROW}-2-more-remember`)).toHaveCount(0);

  await page.reload();
  await answer(page, { type: 'extra', extra: entities });
  await expect(tid(page, `${ROW}-list`)).toBeVisible();
});

test('AC-071: an entry of the household is opened, planned, marked and shared from its card', async ({
  page,
}) => {
  await page.setViewportSize(DESKTOP);
  await openAgent(page);
  await answer(page, { type: 'extra', extra: entities });

  // Favourite: the same toggle as in the list, without opening the entry.
  const heart = tid(page, `restaurant-${mario}-favorite`);
  await heart.click();
  await expect(heart).toHaveAttribute('aria-pressed', 'true');
  await expect(tid(page, 'agent-open-panel')).toHaveCount(0);

  // ⋯: plan, route, website, share, selection.
  const opened = await catchWindows(page);
  await tid(page, `${ROW}-1-more`).click();
  for (const action of ['plan', 'route', 'website', 'share', 'selection'])
    await expect(tid(page, `${ROW}-1-more-${action}`)).toBeVisible();
  await tid(page, `${ROW}-1-more-website`).click();
  expect(await opened()).toEqual(['https://mario.example.com/']);
  await tid(page, `${ROW}-1-more`).click();
  await tid(page, `${ROW}-1-more-route`).click();
  await expect(tid(page, 'route-google')).toBeVisible();
  await escape(page, 'route-google');
  await tid(page, `${ROW}-1-more`).click();
  await tid(page, `${ROW}-1-more-selection`).click();
  await expect(tid(page, `restaurant-${mario}-selection`)).toHaveAttribute('aria-pressed', 'true');

  // The recipe has neither route nor website; planning uses the app's window.
  await tid(page, `${ROW}-0-more`).click();
  await expect(tid(page, `${ROW}-0-more-route`)).toHaveCount(0);
  await tid(page, `${ROW}-0-more-plan`).click();
  await expect(tid(page, 'plan-recipe-sheet')).toBeVisible();
  await escape(page, 'plan-recipe-sheet');

  // Opened beside the chat, the card is marked.
  await tid(page, `recipe-card-${soup}`).click();
  await expect(tid(page, 'agent-open-panel')).toBeVisible();
  await expect(tid(page, `recipe-card-${soup}`)).toHaveAttribute('aria-current', 'true');
});

test('AC-072: a place from the web has website and Google Maps, is saved and planned in one go', async ({
  page,
}) => {
  await openAgent(page);
  await answer(page, { type: 'cards', cards: places, followUps: [] });
  const card = 'agent-turn-1-card-0';
  await expect(tid(page, 'agent-turn-1-cards-heading')).toHaveText('2 Vorschläge');
  const opened = await catchWindows(page);
  await tid(page, `${card}-website`).click();
  await tid(page, `${card}-maps`).click();
  expect(await opened()).toEqual([
    'https://lucia.example.com/',
    'https://www.google.com/maps?cid=42',
  ]);
  // Nothing known, nothing offered.
  await expect(tid(page, 'agent-turn-1-card-1-website')).toHaveCount(0);
  await expect(tid(page, 'agent-turn-1-card-1-maps')).toHaveCount(0);

  await tid(page, `${card}-more`).click();
  await tid(page, `${card}-more-plan`).click();
  await expect(tid(page, 'plan-recipe-sheet')).toBeVisible();
  await escape(page, 'plan-recipe-sheet');
  // Saved: the card is the household's entry now, with its heart and its ⋯.
  await expect(tid(page, `${card}-saved`)).toBeVisible();
  await tid(page, `${card}-more`).click();
  await expect(tid(page, `${card}-more-share`)).toBeVisible();
  await page.keyboard.press('Escape');

  // As a list the same place keeps its buttons.
  await tid(page, 'agent-turn-1-cards-view-list').click();
  await expect(tid(page, `${card}-saved`)).toBeVisible();
  await expect(tid(page, `${card}-maps`)).toBeVisible();
});

test('AC-072: in the installed iPhone app Google Maps opens by its scheme, no window', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { value: true });
    Object.defineProperty(navigator, 'userAgent', {
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15',
    });
  });
  await openAgent(page);
  await answer(page, { type: 'cards', cards: places, followUps: [] });
  const opened = await catchWindows(page);
  // The scheme itself is core's `mapsOpening`; headless Chromium tells nobody that it dropped it.
  await tid(page, 'agent-turn-1-card-0-maps').click();
  expect(await opened()).toEqual([]);
  await expect(tid(page, 'agent-screen')).toBeVisible();
});

test('AC-073: a proposal is declined and brought back, nothing is written', async ({ page }) => {
  await openAgent(page);
  await answer(page, {
    type: 'extra',
    extra: {
      kind: 'proposal',
      proposal: {
        id: 'call_p',
        title: 'Für die Liste',
        actions: [{ kind: 'add_to_list', name: `Hafer ${suffix}` }],
      },
    },
  });
  await tid(page, `${ROW}-decline`).click();
  await expect(tid(page, `${ROW}-declined`)).toContainText(
    `Hafer ${suffix} · Auf die Liste · Abgelehnt`,
  );
  await expect(tid(page, `${ROW}-apply`)).toHaveCount(0);
  await tid(page, `${ROW}-undecline`).click();
  await tid(page, `${ROW}-apply`).click();
  await expect(tid(page, `${ROW}-entry-0-status`)).toContainText('Übernommen');
  await expect(tid(page, `${ROW}-decline`)).toHaveCount(0);
  await expect(toastMessage(page)).toHaveCount(0);
});
