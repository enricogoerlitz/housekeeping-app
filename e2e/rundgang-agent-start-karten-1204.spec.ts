import { randomUUID } from 'node:crypto';

import type { AgentCard } from '@housekeeping/core';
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
  unique,
} from './helpers';

// Spec 0075, Nachtrag (04.12.2026), REQ-027 and REQ-028: Enrico on his iPhone — the empty chat
// offers the three searches with one tap right above the field, and a saved place in the
// "Auswahlmodus" keeps its ⋯ inside the card. A household of its own; the agent is faked.

const PHONE = {
  viewport: { width: 390, height: 844 },
  screen: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
};
const DESKTOP = { width: 1440, height: 900 };
const suffix = unique();
const household = { id: '', name: `E2E Start ${suffix}` };
const lucia = randomUUID();
const CHAT = randomUUID();
const MAPS = `https://www.google.com/maps?cid=${suffix.replace(/\D/g, '') || '7'}`;

test.beforeAll(async () => {
  household.id = await createTestHousehold(household.name);
  await rpc(await accessToken('enrico'), 'apply_changes', {
    p_household_id: household.id,
    p_ops: [
      {
        kind: 'insert',
        table: 'restaurants',
        row: {
          id: lucia,
          name: `Trattoria Lucia ${suffix}`,
          tags: [],
          cuisine: 'Italienisch',
          maps_url: MAPS,
          website_url: 'https://lucia.example.com/',
        },
      },
    ],
  });
});
test.afterAll(async () => {
  if (household.id) await deleteTestHousehold(household.id);
});

async function openAgent(page: Page): Promise<void> {
  await fakeAgent(page);
  await openInHousehold(page, household);
  await page.goto('/ki-agent');
  await expect(tid(page, 'agent-input')).toBeVisible();
}

const SEARCHES = ['restaurant-suche', 'aktivitaet-suche', 'rezept-suche'] as const;

test.describe('REQ-027: the searches with one tap', () => {
  for (const [name, size] of [
    ['phone', PHONE],
    ['desktop', { viewport: DESKTOP }],
  ] as const) {
    test.describe(name, () => {
      test.use(size);

      test('AC-086: a new chat offers two topics at the top and the three searches right above the field', async ({
        page,
      }) => {
        await openAgent(page);
        await expect(tid(page, 'agent-greeting')).toBeVisible();
        const chips = page.locator('[data-testid^="agent-start-search-"]');
        // Enrico 04.12.: the places first, recipes last.
        await expect(chips).toHaveText(['/restaurant-suche', '/aktivität-suche', '/rezept-suche']);
        // At the top beside the greeting the topics of the places and the recipes (spec 0067, AC-005).
        await expect(page.locator('[data-testid^="agent-ability-"]')).toHaveText([
          'Ausgehen',
          'Rezepte',
        ]);
        // In one row, directly above the field: in reach of the thumb.
        const field = await tid(page, 'agent-composer-field').boundingBox();
        const boxes = await Promise.all(
          SEARCHES.map((slug) => tid(page, `agent-start-search-${slug}`).boundingBox()),
        );
        for (const box of boxes) {
          expect(box?.y).toBe(boxes[0]?.y);
          expect(box?.height).toBeGreaterThanOrEqual(32);
        }
        const input = await tid(page, 'agent-input').boundingBox();
        const bottom = (boxes[0]?.y ?? 0) + (boxes[0]?.height ?? 0);
        expect(bottom).toBeGreaterThanOrEqual(field?.y ?? 0);
        expect((input?.y ?? 0) - bottom).toBeLessThanOrEqual(24);
        const width = await page.evaluate(() => document.documentElement.scrollWidth);
        expect(width).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
      });

      test('AC-087: a tap sets the search in the field and puts the cursor behind it', async ({
        page,
      }) => {
        await openAgent(page);
        await tid(page, 'agent-start-search-restaurant-suche').click();
        await expect(tid(page, 'agent-search-command')).toHaveText('/restaurant-suche');
        await expect(tid(page, 'agent-input')).toBeFocused();
        await expect(tid(page, 'agent-input')).toHaveAttribute(
          'placeholder',
          'Welches Restaurant?',
        );
        await expect(tid(page, 'agent-send')).toHaveAccessibleName('Suchen');
        // The chosen search stands in the field; the row is gone, nothing stands twice.
        await expect(page.locator('[data-testid^="agent-start-search-"]')).toHaveCount(0);
        await tid(page, 'agent-search-command').click();
        await expect(tid(page, 'agent-search-command')).toHaveCount(0);
        await expect(page.locator('[data-testid^="agent-start-search-"]')).toHaveCount(3);
      });
    });
  }
});

test.describe('REQ-027: the keyboard stays', () => {
  test.use(PHONE);

  test('AC-090: with the cursor in the field, a tap on a topic or a search never takes it out', async ({
    page,
  }) => {
    await openAgent(page);
    const input = tid(page, 'agent-input');
    await input.tap();
    await expect(input).toBeFocused();
    const blurs = await input.evaluateHandle((node) => {
      const seen = { count: 0 };
      node.addEventListener('blur', () => (seen.count += 1));
      return seen;
    });
    await tid(page, 'agent-ability-ausgehen').tap();
    await expect(tid(page, 'agent-badge-ausgehen')).toBeVisible();
    await tid(page, 'agent-badge-ausgehen').tap();
    await expect(tid(page, 'agent-badge-ausgehen')).toHaveCount(0);
    await tid(page, 'agent-start-search-restaurant-suche').tap();
    await expect(tid(page, 'agent-search-command')).toBeVisible();
    expect(await blurs.evaluate((seen) => seen.count)).toBe(0);
    await expect(input).toBeFocused();
  });
});

test.describe('REQ-029: "+" on the phone keeps the keyboard', () => {
  test.use(PHONE);

  test('AC-091: "+" opens a small menu of the app; the cursor stays until a choice', async ({
    page,
  }) => {
    await openAgent(page);
    const input = tid(page, 'agent-input');
    await input.tap();
    await tid(page, 'agent-attach').tap();
    await expect(tid(page, 'agent-attach-menu')).toBeVisible();
    await expect(input).toBeFocused();
    await expect(tid(page, 'agent-attach-camera')).toHaveText('Foto aufnehmen');
    await expect(tid(page, 'agent-attach-files')).toHaveText('Foto oder Datei wählen');
    // A tap beside it closes it (in the chat it sends the keyboard away, AC-013).
    await tid(page, 'agent-greeting').tap();
    await expect(tid(page, 'agent-attach-menu')).toHaveCount(0);
    await input.tap();
    const blurs = await input.evaluateHandle((node) => {
      const seen = { count: 0 };
      node.addEventListener('blur', () => (seen.count += 1));
      return seen;
    });
    // "Foto aufnehmen" opens the camera directly, without iOS's menu.
    await tid(page, 'agent-attach').tap();
    const chooser = page.waitForEvent('filechooser');
    await tid(page, 'agent-attach-camera').tap();
    const picker = await chooser;
    expect(
      await picker.element().evaluate((node) => (node as HTMLInputElement).getAttribute('capture')),
    ).toBe('environment');
    await picker.setFiles({
      name: 'a.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4'),
    });
    await expect(page.locator('[data-testid^="agent-attachment-"]').first()).toBeVisible();
    await expect(tid(page, 'agent-attach-menu')).toHaveCount(0);
    await expect(input).toBeFocused();
    expect(await blurs.evaluate((seen) => seen.count)).toBe(0);
  });
});

const card: AgentCard = {
  index: 0,
  kind: 'restaurant',
  name: `Trattoria Lucia ${suffix}`,
  why: 'Ruhig, gute Pasta und ein Tisch am Fenster.',
  tags: [],
  category: 'Italienisch',
  rating: 4.5,
  priceLevel: 2,
  mapsUrl: MAPS,
  websiteUrl: 'https://lucia.example.com/',
};
const CARD = 'agent-turn-1-card-0';

async function answerWithCard(page: Page): Promise<void> {
  await tid(page, 'agent-input').fill('Wo essen wir?');
  await tid(page, 'agent-send').click();
  await pushEvents(page, 0, [
    { type: 'chat', chatId: CHAT, title: 'Essen' },
    { type: 'text', delta: 'Eine Idee:' },
    // Two, so the answer can switch to the list.
    {
      type: 'cards',
      cards: [
        card,
        { index: 1, kind: 'activity', name: `Kletterwald ${suffix}`, why: 'Draußen.', tags: [] },
      ],
      followUps: [],
    },
    { type: 'done' },
  ]);
  await endStream(page, 0);
  await expect(tid(page, `${CARD}-saved`)).toBeVisible();
}

/** The "Auswahlmodus" on, through the card's ⋯ (spec 0070, AC-042). */
async function selectionMode(page: Page): Promise<void> {
  await tid(page, `${CARD}-more`).click();
  await tid(page, `${CARD}-more-selection`).click();
  await expect(tid(page, `restaurant-${lucia}-selection`).first()).toBeVisible();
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

test.describe('REQ-028: a saved place keeps its ⋯ inside the card', () => {
  test.use(PHONE);

  test('AC-088: when the buttons do not fit, the website moves into ⋯', async ({ page }) => {
    await openAgent(page);
    await answerWithCard(page);
    await tid(page, 'agent-turn-1-cards-view-list').click();
    await selectionMode(page);
    // The row measures itself once "Auswahl" stands in it.
    await expect(tid(page, `${CARD}-website`)).toHaveCount(0);
    const more = await tid(page, `${CARD}-more`).boundingBox();
    const row = await tid(page, CARD).boundingBox();
    expect((more?.x ?? 0) + (more?.width ?? 0)).toBeLessThanOrEqual(
      (row?.x ?? 0) + (row?.width ?? 0) + 0.5,
    );
    expect(more?.width).toBeGreaterThanOrEqual(44);
    await expect(tid(page, `${CARD}-maps`)).toBeVisible();
    const opened = await catchWindows(page);
    await tid(page, `${CARD}-more`).click();
    await tid(page, `${CARD}-more-website`).click();
    expect(await opened()).toEqual(['https://lucia.example.com/']);
  });

  test('AC-089: when they fit, the website stays a button of its own', async ({ page }) => {
    await openAgent(page);
    await answerWithCard(page);
    await tid(page, 'agent-turn-1-cards-view-list').click();
    // Without the "Auswahlmodus" the row has room.
    await expect(tid(page, `${CARD}-website`)).toBeVisible();
    await tid(page, `${CARD}-more`).click();
    await expect(tid(page, `${CARD}-more-share`)).toBeVisible();
    await expect(tid(page, `${CARD}-more-website`)).toHaveCount(0);
  });

  test('AC-089: on the desktop the row has room in the "Auswahlmodus" too', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await openAgent(page);
    await answerWithCard(page);
    await tid(page, 'agent-turn-1-cards-view-list').click();
    await selectionMode(page);
    await expect(tid(page, `${CARD}-website`)).toBeVisible();
  });
});
