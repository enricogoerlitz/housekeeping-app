import { randomUUID } from 'node:crypto';

import type { AgentCard, AgentMessage, AgentStreamEvent, AgentSurvey } from '@housekeeping/core';
import type { Page } from '@playwright/test';

import { callsOf, endStream, fakeAgent, message, pushEvents } from './agent-fake';
import {
  createTestHousehold,
  deleteAiChatRow,
  deleteTestHousehold,
  expect,
  forgetAiChatDeletions,
  goOffline,
  insertAiChat,
  openInHousehold,
  test,
  tid,
  toastMessage,
  unique,
} from './helpers';

// Behaviour review of 03.12.2026 (spec 0075, Nachtrag "Verhaltens-Review"): the chat of the AI Agent
// after the walk-through. A household of its own; the answers are written by the test
// (agent-fake.ts).

const PHONE = {
  viewport: { width: 390, height: 844 },
  screen: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
};
const DESKTOP = { viewport: { width: 1440, height: 900 } };

const suffix = unique();
const household = { id: '', name: `E2E Verhalten ${suffix}` };
const rows: string[] = [];

test.beforeAll(async () => {
  household.id = await createTestHousehold(household.name);
});
test.afterEach(() => {
  for (const id of rows.splice(0)) deleteAiChatRow(id);
});
test.afterAll(async () => {
  if (!household.id) return;
  forgetAiChatDeletions(household.id);
  await deleteTestHousehold(household.id);
});

function chatRow(title: string): string {
  const id = insertAiChat({ householdId: household.id, title });
  rows.push(id);
  return id;
}

async function openAgent(page: Page, query = ''): Promise<void> {
  await fakeAgent(page);
  await openInHousehold(page, household);
  await page.goto(`/ki-agent${query}`);
  await expect(tid(page, 'agent-input')).toBeVisible();
}

/** A chat as `load` answers it, opened from its address. */
async function openStored(
  page: Page,
  id: string,
  messages: readonly AgentMessage[],
): Promise<void> {
  await fakeAgent(page);
  // The fake starts empty with the page: what is stored has to be there before the chat loads.
  await page.addInitScript(
    ({ chatId, value }) => {
      const own = window as unknown as { agentFake: { chats: Record<string, unknown> } };
      own.agentFake.chats[chatId] = value;
    },
    { chatId: id, value: messages },
  );
  await openInHousehold(page, household);
  await page.goto(`/ki-agent?chat=${id}`);
  await expect(tid(page, 'agent-input')).toBeVisible();
}

async function ask(page: Page, events: readonly AgentStreamEvent[], end = true): Promise<void> {
  await tid(page, 'agent-input').fill('Was machen wir heute Abend?');
  await tid(page, 'agent-send').click();
  await pushEvents(page, 0, events);
  if (end) await endStream(page, 0);
}

const place = (index: number, card: Partial<AgentCard>): AgentCard => ({
  index,
  kind: 'restaurant',
  name: `Ort ${index} ${suffix}`,
  why: 'Ruhig, gute Pasta und ein Tisch am Fenster.',
  tags: [],
  ...card,
});
const PLACES: AgentCard[] = [
  place(0, {
    name: `Trattoria Lucia ${suffix}`,
    category: 'Italienisch',
    rating: 4.5,
    priceLevel: 2,
    openStatus: 'Geöffnet bis 23:00',
    mapsUrl: 'https://www.google.com/maps?cid=42',
    websiteUrl: 'https://lucia.example.com/',
  }),
  place(1, { name: `Kletterwald ${suffix}`, kind: 'activity', category: 'Klettern' }),
  place(2, { name: `Café Kranzler ${suffix}`, category: 'Café', rating: 4.1, priceLevel: 3 }),
];
const CHAT = randomUUID();
const withCards: AgentStreamEvent[] = [
  { type: 'chat', chatId: CHAT, title: 'Abend' },
  { type: 'text', delta: 'Drei Ideen:' },
  { type: 'cards', cards: PLACES, followUps: ['Nur vegetarisch'] },
  { type: 'done' },
];
const CARDS = 'agent-turn-1-cards';
const CARD = (index: number) => `agent-turn-1-card-${index}`;

async function showAsList(page: Page): Promise<void> {
  await tid(page, `${CARDS}-view-list`).click();
  await expect(tid(page, `${CARDS}-list`)).toBeVisible();
}

for (const [where, use] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const) {
  test.describe(where, () => {
    test.use(use);

    test('AC-066: a chat of 36 messages says "Langer Chat", though only 20 are loaded', async ({
      page,
    }) => {
      const id = chatRow('Lang 1203');
      const messages: AgentMessage[] = Array.from({ length: 18 }, (_, n) => [
        { ...message('user', `Frage ${n + 1}?`), id: `msg_u${n}` },
        message('assistant', `Antwort ${n + 1}.`),
      ]).flat();
      await openStored(page, id, messages);
      await expect(page.getByText('Antwort 18.')).toBeVisible();
      await expect(tid(page, 'agent-older')).toBeVisible();
      await expect(tid(page, 'agent-turn-20')).toHaveCount(0);
      await expect(tid(page, 'agent-long-hint')).toHaveText('Langer Chat');
    });

    test('AC-053: stopping is a quiet ■ "Antwort anhalten", not the accent', async ({ page }) => {
      await openAgent(page);
      await tid(page, 'agent-input').fill('Etwas mehr');
      // The round face is the symbol's parent; the pressable around it is a larger frame.
      const face = (id: string) =>
        tid(page, id)
          .locator('svg')
          .evaluate((glyph) => getComputedStyle(glyph.parentElement!).backgroundColor);
      const send = await face('agent-send');
      await tid(page, 'agent-send').click();
      const stop = tid(page, 'agent-stop');
      await expect(stop).toHaveAttribute('aria-label', 'Antwort anhalten');
      expect(await face('agent-stop')).not.toBe(send);
      expect(await stop.locator('svg').getAttribute('fill')).not.toBe('none');
    });

    test('AC-054: a search without the agent replaces the hints, a hint the search', async ({
      page,
    }) => {
      await openAgent(page);
      const input = tid(page, 'agent-input');
      await input.pressSequentially('/aus');
      await tid(page, 'agent-slash-ausgehen').click();
      await expect(tid(page, 'agent-badge-ausgehen')).toBeVisible();
      await input.pressSequentially('/rest');
      await expect(page.getByRole('group', { name: 'Nur suchen, ohne Agent' })).toBeVisible();
      await expect(tid(page, 'agent-slash-restaurant-suche')).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await tid(page, 'agent-slash-restaurant-suche').click();
      await expect(tid(page, 'agent-search-command')).toBeVisible();
      await expect(tid(page, 'agent-badge-ausgehen')).toHaveCount(0);
      await input.pressSequentially('/rez');
      await tid(page, 'agent-slash-rezepte').click();
      await expect(tid(page, 'agent-badge-rezepte')).toBeVisible();
      await expect(tid(page, 'agent-search-command')).toHaveCount(0);
    });

    test('AC-065: "/rest" with no hint set marks the search, "Ausgehen" stands under its group', async ({
      page,
    }) => {
      await openAgent(page);
      await tid(page, 'agent-input').pressSequentially('/rest');
      await expect(page.getByRole('group', { name: 'Thema für den Agent' })).toContainText(
        '/Ausgehen',
      );
      await expect(tid(page, 'agent-slash-ausgehen')).toHaveAttribute('aria-selected', 'false');
      await expect(tid(page, 'agent-slash-restaurant-suche')).toHaveAttribute(
        'aria-selected',
        'true',
      );
      // Final walk-through 04.12.: Return takes the marked command on the phone too, where Return
      // otherwise makes a new line (spec 0069, AC-022).
      await page.keyboard.press('Enter');
      await expect(tid(page, 'agent-search-command')).toBeVisible();
      await expect(tid(page, 'agent-input')).toHaveValue('');
    });

    test('AC-056: "Verlauf" says "Chats", deletes through ⋯, no bin in the row', async ({
      page,
    }) => {
      await openAgent(page);
      await tid(page, 'agent-history-open').click();
      await expect(tid(page, 'agent-history-empty')).toContainText('Noch keine Chats');
      await expect(tid(page, 'agent-history-empty')).toContainText('AI Agent');
      await page.keyboard.press('Escape');
      const id = chatRow(`Brunch ${suffix}`);
      await page.reload();
      await tid(page, 'agent-history-open').click();
      await expect(tid(page, `agent-history-${id}`)).toBeVisible();
      await expect(tid(page, `agent-history-${id}-delete`)).toHaveCount(0);
      await expect(tid(page, 'agent-history')).toContainText('Die Chats gehören dem Haushalt');
      await tid(page, `agent-history-${id}-more`).click();
      await tid(page, `agent-history-${id}-more-delete`).click();
      await expect(tid(page, 'agent-history-confirm')).toBeVisible();
      await tid(page, 'agent-history-confirm-cancel').click();
    });

    test('AC-057: the ⋯ of a place has no "Route" beside the map button', async ({ page }) => {
      await openAgent(page);
      await ask(page, withCards);
      await expect(tid(page, `${CARD(0)}-maps`)).toBeVisible();
      await tid(page, `${CARD(0)}-more`).click();
      await expect(page.getByRole('menuitem')).toHaveText(['Speichern und einplanen']);
      await page.keyboard.press('Escape');
    });

    test('AC-058: "Nachricht bearbeiten" says the answers after it are replaced; "Kopiert" is short', async ({
      page,
    }) => {
      await openAgent(page);
      await ask(page, [
        { type: 'chat', chatId: CHAT, title: 'Frage' },
        { type: 'text', delta: 'Antwort.' },
        { type: 'done' },
      ]);
      await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
      await tid(page, 'agent-turn-1-copy').click();
      await expect(toastMessage(page)).toHaveText('Kopiert');
      await expect(toastMessage(page)).toHaveCount(0, { timeout: 2_500 });
      await tid(page, 'agent-turn-0-edit').click();
      await expect(tid(page, 'agent-editing')).toHaveText(
        'Nachricht bearbeiten – die Antworten danach werden ersetzt',
      );
    });

    test('AC-063: offline the agent has one note, its header stays where it was', async ({
      page,
    }) => {
      await openAgent(page);
      const before = await tid(page, 'agent-title').boundingBox();
      await goOffline(page);
      await expect(tid(page, 'agent-offline-hint')).toBeVisible();
      await expect(tid(page, 'offline-banner')).toHaveCount(0);
      expect((await tid(page, 'agent-title').boundingBox())?.y).toBe(before?.y);
    });
  });
}

test.describe('phone', () => {
  test.use(PHONE);

  test('AC-060: in the list the open status has a line of its own', async ({ page }) => {
    await openAgent(page);
    await ask(page, withCards);
    await showAsList(page);
    const meta = await tid(page, `${CARD(0)}-meta`).boundingBox();
    const open = await tid(page, `${CARD(0)}-open`).boundingBox();
    await expect(tid(page, `${CARD(0)}-open`)).toHaveText('Geöffnet bis 23:00');
    expect(open?.y ?? 0).toBeGreaterThanOrEqual((meta?.y ?? 0) + (meta?.height ?? 0) - 1);
  });
});

test.describe('desktop', () => {
  test.use(DESKTOP);

  test('AC-060: after "Speichern" the row keeps its buttons and its text in place', async ({
    page,
  }) => {
    await openAgent(page);
    await ask(page, withCards);
    await showAsList(page);
    // The column of name, meta line and why: it would narrow and wrap anew.
    const column = tid(page, `${CARD(0)}-meta`).locator('xpath=ancestor::div[3]');
    const maps = await tid(page, `${CARD(0)}-maps`).boundingBox();
    const text = await column.boundingBox();
    await tid(page, `${CARD(0)}-save`).click();
    await expect(tid(page, `${CARD(0)}-saved`)).toBeVisible();
    // Within a pixel: "Öffnen" in the room of "Speichern" rounds it.
    const same = (a: typeof maps, b: typeof maps) =>
      expect(
        Math.max(
          ...(['x', 'y', 'width', 'height'] as const).map((key) =>
            Math.abs((a?.[key] ?? 0) - (b?.[key] ?? -9)),
          ),
        ),
      ).toBeLessThan(1);
    same(await tid(page, `${CARD(0)}-maps`).boundingBox(), maps);
    same(await column.boundingBox(), text);
  });

  test('AC-061: cards cut at the edge get an arrow for the mouse', async ({ page }) => {
    await openAgent(page);
    await ask(page, withCards);
    await expect(tid(page, `${CARDS}-row-previous`)).toHaveCount(0);
    await tid(page, `${CARDS}-row-next`).click();
    await expect(tid(page, `${CARDS}-row-previous`)).toBeVisible();
    await expect(tid(page, `${CARDS}-row-next`)).toHaveCount(0);
  });

  test('AC-059: "Nach unten" steps aside over the switch of a card set', async ({ page }) => {
    await openAgent(page);
    // Text above the cards and below them, so the switch can scroll to any height.
    await ask(page, [
      { type: 'chat', chatId: CHAT, title: 'Abend' },
      { type: 'text', delta: 'Vorweg.\n\n'.repeat(30) },
      { type: 'cards', cards: PLACES, followUps: [] },
      { type: 'text', delta: 'Mehr dazu.\n\n'.repeat(30) },
      { type: 'done' },
    ]);
    await tid(page, 'agent-messages').hover();
    await page.mouse.wheel(0, -8000);
    await expect(tid(page, 'agent-to-bottom')).toBeVisible();
    const down = await tid(page, 'agent-to-bottom').boundingBox();
    const view = await tid(page, `${CARDS}-view`).boundingBox();
    // Scroll so the switch stands where the button is.
    await page.mouse.wheel(0, (view?.y ?? 0) - (down?.y ?? 0));
    await expect(tid(page, 'agent-to-bottom-aside')).toHaveCount(1);
    await page.mouse.wheel(0, -200);
    await expect(tid(page, 'agent-to-bottom-aside')).toHaveCount(0);
    await expect(tid(page, 'agent-to-bottom')).toBeVisible();
  });
});

const survey: AgentSurvey = {
  id: 'call_s',
  title: 'Abendessen am Freitag',
  questions: [
    { text: 'Wie viele?', multiple: false, options: ['2', '4', '6'], freeText: true },
    {
      text: 'Ernährung?',
      multiple: true,
      options: ['vegetarisch', 'vegan', 'ohne Nüsse'],
      freeText: false,
    },
  ],
};

test('AC-055, AC-062: an open survey hides the follow-ups; the answer shows short in the bubble', async ({
  page,
}) => {
  const id = chatRow(`Abendessen ${suffix}`);
  await openStored(page, id, [
    { ...message('user', 'plan mir ein Abendessen für Freitag'), id: 'msg_u0' },
    {
      ...message('assistant', 'Gern, zwei Fragen:'),
      extras: [{ kind: 'survey' as const, survey }],
      blocks: [
        { type: 'text' as const, text: 'Gern, zwei Fragen:' },
        { type: 'extra' as const, index: 0 },
      ],
      followUps: ['Nur vegetarisch', 'Für Kinder'],
    },
  ]);
  const form = 'agent-turn-1-extra-0';
  await expect(tid(page, form)).toContainText('Abendessen am Freitag');
  await expect(tid(page, 'agent-turn-1-follow-ups')).toHaveCount(0);
  await tid(page, `${form}-question-0-1`).click();
  await tid(page, `${form}-question-1-0`).click();
  await tid(page, `${form}-question-1-2`).click();
  await tid(page, `${form}-send`).click();
  await expect
    .poll(async () => (await callsOf(page, 'send'))[0]?.message)
    .toBe('Wie viele?\n- 4\nErnährung?\n- vegetarisch\n- ohne Nüsse');
  await expect(tid(page, 'agent-turn-2')).toHaveText('4 · vegetarisch, ohne Nüsse');
});
