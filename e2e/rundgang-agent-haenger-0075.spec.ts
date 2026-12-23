import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { AgentStreamEvent, RecipeDraftReply } from '@housekeeping/core';
import type { Page } from '@playwright/test';

import {
  callsOf,
  endStream,
  fakeAgent,
  holdLoads,
  message,
  pushEvents,
  releaseLoads,
  setAnswering,
  storeChat,
} from './agent-fake';
import {
  deleteAiChatRow,
  expect,
  insertAiChat,
  open,
  openManaged,
  test,
  tid,
  unique,
} from './helpers';
import { seedIds } from './seed-ids';

// Spec 0075, REQ-001 to REQ-004 and spec 0069, REQ-019: the chat never hangs — every chat of
// "Verlauf" loads, a new chat does not wait for the old one, the page stays usable after "Prüfen
// und anlegen", a lost connection ends and the answer is fetched, the windows beside an open
// recipe stay, attachments go one by one. The answer is written by the test (agent-fake.ts).

const here = path.dirname(fileURLToPath(import.meta.url));
const PHOTO = path.join(here, 'fixtures/eislaufen-gps.jpg');
const LASAGNE = seedIds['rec-lasagne'];
const DESKTOP = { width: 1440, height: 900 };

const rows: string[] = [];
test.afterEach(() => {
  for (const id of rows.splice(0)) deleteAiChatRow(id);
});

/** A chat of the household in "Verlauf". */
function chatRow(title: string): string {
  const id = insertAiChat({
    householdId: seedIds['hh-demo'],
    title,
    createdBy: seedIds['m-enrico'],
  });
  rows.push(id);
  return id;
}

async function openAgent(page: Page): Promise<void> {
  await fakeAgent(page);
  await open(page, '/ki-agent');
  await expect(tid(page, 'agent-input')).toBeVisible();
}

async function ask(page: Page, text: string): Promise<void> {
  await tid(page, 'agent-input').fill(text);
  await tid(page, 'agent-send').click();
}

const answerIn = (chatId: string, title: string, text: string): AgentStreamEvent[] => [
  { type: 'chat', chatId, title },
  { type: 'text', delta: text },
  { type: 'done' },
];

/** Asks in a new chat that becomes `chatId`, and lets the answer end. */
async function askNewChat(page: Page, at: number, chatId: string, text: string): Promise<void> {
  await ask(page, text);
  await pushEvents(page, at, answerIn(chatId, text, `Antwort auf ${text}`));
  await endStream(page, at);
  await expect(tid(page, 'agent-turn-1-text')).toHaveText(`Antwort auf ${text}`);
  await expect(page).toHaveURL(new RegExp(`chat=${chatId}`));
  await storeChat(page, chatId, [
    message('user', text),
    message('assistant', `Antwort auf ${text}`),
  ]);
}

async function openFromHistory(page: Page, chatId: string): Promise<void> {
  await tid(page, 'agent-history-open').click();
  await tid(page, `agent-history-${chatId}-open`).click();
  await expect(tid(page, 'agent-history')).toHaveCount(0);
}

for (const viewport of [undefined, DESKTOP]) {
  const where = viewport ? 'desktop' : 'phone';
  test.describe(where, () => {
    if (viewport) test.use({ viewport });

    test('AC-001: a chat made in this session opens from "Verlauf" after "Neuer Chat" with one load', async ({
      page,
    }) => {
      const a = chatRow('Chat A 0075');
      await openAgent(page);
      await askNewChat(page, 0, a, 'Frage A');
      await tid(page, 'agent-new').click();
      await expect(tid(page, 'agent-start')).toBeVisible();
      await openFromHistory(page, a);
      await expect(tid(page, 'agent-turn-0')).toHaveText('Frage A');
      await expect(tid(page, 'agent-loading')).toHaveCount(0);
      expect(await callsOf(page, 'load')).toHaveLength(1);
    });
  });
}

test('AC-002: A, B, A, B made in one session load every time', async ({ page }) => {
  const a = chatRow('Chat A 0075');
  const b = chatRow('Chat B 0075');
  await openAgent(page);
  await askNewChat(page, 0, a, 'Frage A');
  await tid(page, 'agent-new').click();
  await askNewChat(page, 1, b, 'Frage B');
  for (const [chatId, text] of [
    [a, 'Frage A'],
    [b, 'Frage B'],
    [a, 'Frage A'],
    [b, 'Frage B'],
  ] as const) {
    await openFromHistory(page, chatId);
    await expect(tid(page, 'agent-turn-0')).toHaveText(text);
  }
  expect(await callsOf(page, 'load')).toHaveLength(4);
});

test('AC-003: while A still answers a new chat sends, and the end of A changes nothing there', async ({
  page,
}) => {
  const a = chatRow('Chat A 0075');
  const b = chatRow('Chat B 0075');
  await openAgent(page);
  await ask(page, 'Frage A');
  await pushEvents(page, 0, [
    { type: 'chat', chatId: a, title: 'Frage A' },
    { type: 'text', delta: 'Moment' },
  ]);
  await expect(page).toHaveURL(new RegExp(`chat=${a}`));
  await tid(page, 'agent-new').click();
  await ask(page, 'Frage B');
  await expect.poll(() => callsOf(page, 'send')).toHaveLength(2);
  expect((await callsOf(page, 'send'))[1]).not.toHaveProperty('chatId');
  await pushEvents(page, 1, [
    { type: 'chat', chatId: b, title: 'Frage B' },
    { type: 'text', delta: 'B läuft' },
  ]);
  await expect(page).toHaveURL(new RegExp(`chat=${b}`));
  // A was left, not stopped: the server finishes it (spec 0069, REQ-019).
  expect(await callsOf(page, 'stop')).toHaveLength(0);
  await endStream(page, 0, 'torn').catch(() => undefined);
  await expect(tid(page, 'agent-stop')).toBeVisible();
  await expect(tid(page, 'agent-turn-1-text')).toHaveText('B läuft');
  await expect(tid(page, 'agent-turn-1-error')).toHaveCount(0);
  await pushEvents(page, 1, [{ type: 'done' }]);
  await expect(tid(page, 'agent-send')).toBeVisible();
});

test('AC-003, spec 0190 AC-014: ⊞ → "KI-Agent" while A answers opens A again; "Neuer Chat" can send', async ({
  page,
}) => {
  const a = chatRow('Chat A 0075');
  await openAgent(page);
  await ask(page, 'Frage A');
  await pushEvents(page, 0, [
    { type: 'chat', chatId: a, title: 'Frage A' },
    { type: 'text', delta: 'Moment' },
  ]);
  await expect(page).toHaveURL(new RegExp(`chat=${a}`));
  await tid(page, 'agent-close').click();
  await openManaged(page, 'agent');
  await expect(page).toHaveURL(new RegExp(`chat=${a}`));
  await expect(tid(page, 'agent-turn-1-text')).toHaveText('Moment');
  await tid(page, 'agent-new').click();
  await expect(tid(page, 'agent-start')).toBeVisible();
  await expect(tid(page, 'agent-stop')).toHaveCount(0);
  await ask(page, 'Frage B');
  await expect.poll(() => callsOf(page, 'send')).toHaveLength(2);
});

const draft = (title: string): RecipeDraftReply => ({
  draft: {
    title,
    description: 'Bunt.',
    servings: 2,
    totalMinutes: 40,
    course: 'main',
    tags: [],
    variants: [],
    ingredients: [
      { name: 'Karotte', amount: '3' },
      { name: 'Zwiebeln', amount: '2' },
    ],
    steps: [{ text: 'Alles schneiden.' }],
  },
  sources: [],
});

test('AC-004: saved and straight back, with a slow sync: typing, scrolling and sending work at once, the card says "Öffnen"', async ({
  page,
}) => {
  const a = chatRow('Chat A 0075');
  const title = `Hänger ${unique()}`;
  await openAgent(page);
  await ask(page, 'Leg ein Rezept an');
  await pushEvents(page, 0, [
    { type: 'chat', chatId: a, title: 'Rezept' },
    { type: 'extra', extra: { kind: 'recipe_draft', id: 'call_d', reply: draft(title) } },
    { type: 'text', delta: 'Der Entwurf steht. '.repeat(60) },
    { type: 'done' },
  ]);
  await endStream(page, 0);
  // Slow answers of the server: the pull after the stream, the save and its pull.
  await page.route('**/rest/v1/rpc/**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2500));
    await route.continue().catch(() => undefined);
  });
  const card = 'agent-turn-1-extra-0';
  await tid(page, `${card}-check`).click();
  await tid(page, 'recipe-head-title').fill(`${title} neu`);
  // Save and back within 50 ms, faster than any finger.
  await tid(page, 'recipe-edit-save').evaluate((button: HTMLElement) => {
    button.click();
    setTimeout(() => window.history.back(), 50);
  });
  // Renamed while checking: still this draft's recipe.
  await expect(tid(page, `${card}-open`)).toBeVisible();
  const started = Date.now();
  await tid(page, 'agent-input').fill('Und eine Beilage?');
  // The chat scrolls at once. Spec 0172, REQ-001: saving shows no "Gespeichert" any more, so the
  // finger starts in the middle of the chat.
  const viewport = page.viewportSize();
  await page.mouse.move((viewport?.width ?? 390) / 2, (viewport?.height ?? 844) / 2);
  const before = await tid(page, 'agent-turn-0').boundingBox();
  await page.mouse.wheel(0, 200);
  await expect
    .poll(async () => (await page.getByTestId('agent-turn-0').boundingBox())?.y ?? 0)
    .toBeLessThan((before?.y ?? 0) - 50);
  await tid(page, 'agent-send').click({ timeout: 1500 });
  await expect.poll(() => callsOf(page, 'send')).toHaveLength(2);
  expect(Date.now() - started).toBeLessThan(4000);
  // Cleaning up: the recipe goes again.
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('AC-004, spec 0069 AC-014: the recipe opened from the card scrolls, and "Kochen" shows the cooking mode instead of staying under it', async ({
  page,
}) => {
  const a = chatRow('Chat A 0075');
  await openAgent(page);
  await ask(page, 'Zeig mir die Lasagne');
  await pushEvents(page, 0, [
    { type: 'chat', chatId: a, title: 'Lasagne' },
    {
      type: 'extra',
      extra: { kind: 'entities', id: 'call_e', items: [{ kind: 'recipe', id: LASAGNE }] },
    },
    { type: 'done' },
  ]);
  await endStream(page, 0);
  await tid(page, 'agent-turn-1-extra-0-0').click();
  const recipe = tid(page, 'recipe-title');
  await expect(recipe).toHaveText('Lasagne');
  // The wheel also moves what a finger on the iPhone cannot: the window has its own scroll area.
  expect(
    await recipe.evaluate((node) => {
      for (let at = node.parentElement; at; at = at.parentElement) {
        const scrolls = /auto|scroll/.test(getComputedStyle(at).overflowY);
        if (scrolls && at.scrollHeight > at.clientHeight)
          return at.closest('[data-testid="agent-open-window"]') !== null;
      }
      return false;
    }),
  ).toBe(true);
  const before = (await recipe.boundingBox())?.y ?? 0;
  await recipe.hover();
  await page.mouse.wheel(0, 300);
  await expect.poll(async () => (await recipe.boundingBox())?.y ?? 0).toBeLessThan(before - 100);
  // REQ-002: ✕ stays in reach, whatever is scrolled (the window's own since spec 0167).
  await expect(tid(page, 'agent-open-window-close')).toBeInViewport({ ratio: 1 });
  await page.mouse.wheel(0, -2000);
  await tid(page, 'start-cooking').click();
  await expect(tid(page, 'cooking-screen')).toBeVisible();
  await expect(tid(page, 'agent-open-window')).toHaveCount(0);
});

test('AC-005: a silent stream ends after 60 s: "Senden" stands there, "Nochmal senden" repeats', async ({
  page,
}) => {
  const a = chatRow('Chat A 0075');
  await page.clock.install();
  await openAgent(page);
  await ask(page, 'Frage A');
  await pushEvents(page, 0, [
    { type: 'chat', chatId: a, title: 'Frage A' },
    { type: 'text', delta: 'Moment' },
  ]);
  await expect(tid(page, 'agent-turn-1-text')).toHaveText('Moment');
  await page.clock.runFor(45_000);
  await expect(tid(page, 'agent-stop')).toBeVisible();
  await page.clock.runFor(25_000);
  await expect(tid(page, 'agent-send')).toBeVisible();
  await expect(tid(page, 'agent-turn-1-interrupted')).toHaveText('Antwort unterbrochen');
});

test('spec 0069, AC-023: the connection goes while the agent answers: the full answer is fetched, no error', async ({
  page,
}) => {
  const a = chatRow('Chat A 0075');
  await openAgent(page);
  await ask(page, 'Frage A');
  await pushEvents(page, 0, [
    { type: 'chat', chatId: a, title: 'Frage A' },
    { type: 'text', delta: 'Die halbe' },
  ]);
  await expect(tid(page, 'agent-turn-1-text')).toHaveText('Die halbe');
  await setAnswering(page, [true]);
  await endStream(page, 0, 'torn');
  await expect(tid(page, 'agent-turn-1-resuming')).toBeVisible();
  await storeChat(page, a, [message('user', 'Frage A'), message('assistant', 'Die ganze Antwort')]);
  await expect(tid(page, 'agent-turn-1-text')).toHaveText('Die ganze Antwort');
  await expect(tid(page, 'agent-turn-1-error')).toHaveCount(0);
  await expect(tid(page, 'agent-send')).toBeVisible();
});

test('spec 0069, AC-024: an answer the server could not finish says "Antwort unterbrochen"; "Nochmal senden" sends the same message', async ({
  page,
}) => {
  const a = chatRow('Chat A 0075');
  await openAgent(page);
  await tid(page, 'agent-ability-rezepte').click();
  await ask(page, 'Frage A');
  await pushEvents(page, 0, [
    { type: 'chat', chatId: a, title: 'Frage A' },
    { type: 'text', delta: 'Die halbe' },
  ]);
  await expect(page).toHaveURL(new RegExp(`chat=${a}`));
  await endStream(page, 0, 'torn');
  await expect(tid(page, 'agent-turn-1-interrupted')).toHaveText('Antwort unterbrochen');
  // What was already there stays to be read.
  await expect(tid(page, 'agent-turn-1-text')).toHaveText('Die halbe');
  await tid(page, 'agent-turn-1-retry').click();
  await expect.poll(() => callsOf(page, 'send')).toHaveLength(2);
  expect((await callsOf(page, 'send'))[1]).toMatchObject({
    chatId: a,
    message: 'Frage A',
    badges: ['rezepte'],
    editFrom: 0,
  });
  await pushEvents(page, 1, [{ type: 'text', delta: 'Jetzt' }, { type: 'done' }]);
  await expect(tid(page, 'agent-turn-1-text')).toHaveText('Jetzt');
  await expect(tid(page, 'agent-turn-2')).toHaveCount(0);
});

test('spec 0069, AC-023: a chat opened while its answer still runs shows it once it is there', async ({
  page,
}) => {
  const a = chatRow('Chat A 0075');
  await openAgent(page);
  await setAnswering(page, [true]);
  await openFromHistory(page, a);
  await expect(tid(page, 'agent-turn-0-resuming')).toBeVisible();
  await storeChat(page, a, [message('user', 'Frage A'), message('assistant', 'Fertig')]);
  await expect(tid(page, 'agent-turn-1-text')).toHaveText('Fertig');
});

test('spec 0069, REQ-019: "Antwort anhalten" stops the answer on the server too, then the next one goes', async ({
  page,
}) => {
  const a = chatRow('Chat A 0075');
  await openAgent(page);
  await ask(page, 'Frage A');
  await pushEvents(page, 0, [
    { type: 'chat', chatId: a, title: 'Frage A' },
    { type: 'text', delta: 'Moment' },
  ]);
  await expect(page).toHaveURL(new RegExp(`chat=${a}`));
  await tid(page, 'agent-stop').click();
  await expect(tid(page, 'agent-turn-1-stopped')).toBeVisible();
  const sent = (await callsOf(page, 'send'))[0];
  expect(await callsOf(page, 'stop')).toEqual([
    { action: 'stop', householdId: seedIds['hh-demo'], chatId: a, answerId: sent?.answerId },
  ]);
  await ask(page, 'Noch eine');
  await expect.poll(() => callsOf(page, 'send')).toHaveLength(2);
});

test.describe('beside an open recipe on the desktop', () => {
  test.use({ viewport: DESKTOP });

  test('AC-006, AC-007: "Verlauf" of the chat and "Einplanen" of the recipe stay open', async ({
    page,
  }) => {
    const a = chatRow('Chat A 0075');
    await openAgent(page);
    await ask(page, 'Zeig mir die Lasagne');
    await pushEvents(page, 0, [
      { type: 'chat', chatId: a, title: 'Lasagne' },
      {
        type: 'extra',
        extra: { kind: 'entities', id: 'call_e', items: [{ kind: 'recipe', id: LASAGNE }] },
      },
      { type: 'done' },
    ]);
    await tid(page, 'agent-turn-1-extra-0-0').click();
    await expect(tid(page, 'agent-open-panel')).toBeVisible();
    await tid(page, 'agent-history-open').click();
    await expect(tid(page, 'agent-history')).toBeVisible();
    await page.waitForTimeout(800);
    await expect(tid(page, 'agent-history')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(tid(page, 'agent-history')).toHaveCount(0);

    await tid(page, 'agent-open-panel').getByTestId('recipe-plan').click();
    const plan = page.getByRole('dialog').first();
    await expect(plan).toBeVisible();
    await page.waitForTimeout(800);
    await expect(plan).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(tid(page, 'agent-open-panel')).toBeVisible();
  });
});

const chips = (page: Page) =>
  tid(page, 'agent-input-files').locator(
    '[data-testid^="agent-attachment-"]:not([data-testid$="-open"]):not([data-testid$="-remove"])',
  );

async function paste(page: Page, names: string[]): Promise<void> {
  const base64 = (await readFile(PHOTO)).toString('base64');
  await tid(page, 'agent-input').focus();
  await page.evaluate(
    ({ names, base64 }) => {
      const data = new DataTransfer();
      for (const name of names)
        data.items.add(
          new File([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], name, {
            type: 'image/jpeg',
          }),
        );
      document.activeElement?.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
      );
    },
    { names, base64 },
  );
}

test('AC-008: of three photos pasted at once ✕ on the second leaves the first and the third', async ({
  page,
}) => {
  await openAgent(page);
  await paste(page, ['1.jpg', '2.jpg', '3.jpg']);
  await expect(chips(page)).toHaveCount(3);
  const keys = await chips(page).evaluateAll((list) => list.map((chip) => chip.dataset.testid));
  expect(new Set(keys).size).toBe(3);
  await tid(page, `${keys[1]}-remove`).click();
  await expect(chips(page)).toHaveCount(2);
  expect(await chips(page).evaluateAll((list) => list.map((chip) => chip.dataset.testid))).toEqual([
    keys[0],
    keys[2],
  ]);
});

test('AC-009: "Senden" waits until every photo is prepared, not only the first', async ({
  page,
}) => {
  // Each photo takes its turn to be drawn; the test lets them finish one by one.
  await page.addInitScript(() => {
    const waiting: (() => void)[] = [];
    (window as unknown as { letPhoto: () => void }).letPhoto = () => waiting.shift()?.();
    const real = FileReader.prototype.readAsDataURL;
    FileReader.prototype.readAsDataURL = function readAsDataURL(blob: Blob) {
      waiting.push(() => real.call(this, blob));
    };
  });
  await openAgent(page);
  await tid(page, 'agent-input').fill('Was ist das?');
  await paste(page, ['1.jpg', '2.jpg', '3.jpg']);
  const next = () =>
    page.evaluate(() => (window as unknown as { letPhoto: () => void }).letPhoto());
  await expect(async () => {
    await next();
    await expect(chips(page)).not.toHaveCount(0, { timeout: 300 });
  }).toPass();
  await expect(tid(page, 'agent-send')).toHaveAttribute('aria-disabled', 'true');
  await expect(async () => {
    await next();
    await expect(chips(page)).toHaveCount(3, { timeout: 300 });
  }).toPass();
  await expect(tid(page, 'agent-send')).not.toHaveAttribute('aria-disabled', 'true');
});

/** A chat of `exchanges` questions with their answers, the ids as Foundry gives them. */
const longStored = (exchanges: number, text = 'Antwort') =>
  Array.from({ length: exchanges }, (_, at) => [
    { ...message('user', `Frage ${at + 1}`), id: `msg_u${at + 1}` },
    message('assistant', `${text} ${at + 1}`),
  ]).flat();

for (const viewport of [undefined, DESKTOP]) {
  const where = viewport ? 'desktop' : 'phone';
  test.describe(`a long chat, ${where}`, () => {
    if (viewport) test.use({ viewport });

    test('spec 0069, AC-037: the newest 20 messages, at the top the 20 before without a jump', async ({
      page,
    }) => {
      const a = chatRow('Lang 0069');
      await openAgent(page);
      await storeChat(page, a, longStored(25));
      await openFromHistory(page, a);
      const turns = page.locator('[data-testid^="agent-turn-"][data-testid$="-text"]:visible');
      await expect(turns).toHaveCount(10);
      await expect(page.getByText('Antwort 25', { exact: true })).toBeInViewport();
      expect(await callsOf(page, 'load')).toHaveLength(1);

      // Up in steps, as a finger does, until the older ones are asked for.
      const top = page.getByText('Frage 16', { exact: true });
      await holdLoads(page);
      await tid(page, 'agent-messages').hover();
      await expect(async () => {
        await page.mouse.wheel(0, -400);
        expect(await callsOf(page, 'load')).toHaveLength(2);
      }).toPass();
      expect((await callsOf(page, 'load'))[1]).toMatchObject({ page: { before: 'msg_u16' } });
      const at = async () => Math.round((await top.boundingBox())?.y ?? -1);
      // The last turn of the wheel may still be on its way: measured once the chat stands still.
      let before = await at();
      await expect(async () => {
        const seen = before;
        await page.waitForTimeout(200);
        before = await at();
        expect(before).toBe(seen);
      }).toPass();
      await releaseLoads(page);
      await expect(turns).toHaveCount(20);
      expect(Math.abs((await at()) - before)).toBeLessThanOrEqual(2);

      await expect(async () => {
        await page.mouse.wheel(0, -1500);
        await expect(turns).toHaveCount(25, { timeout: 300 });
      }).toPass();
      await expect(async () => {
        await page.mouse.wheel(0, -1500);
        await expect(page.getByText('Frage 1', { exact: true })).toBeInViewport({ timeout: 300 });
      }).toPass();
      // At the beginning nothing is left to load.
      await expect(tid(page, 'agent-older')).toHaveCount(0);
      expect(await callsOf(page, 'load')).toHaveLength(3);
    });
  });
}

test('spec 0069, AC-011, REQ-028: "Als Markdown kopieren" takes the whole chat, not only the page shown', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const a = chatRow('Lang 0069');
  await openAgent(page);
  await storeChat(page, a, longStored(25));
  await openFromHistory(page, a);
  await expect(page.getByText('Antwort 25', { exact: true })).toBeVisible();
  await tid(page, 'agent-more').click();
  await tid(page, 'agent-more-markdown').click();
  const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
  await expect.poll(clipboard).toContain('Antwort 25');
  expect((await clipboard()).match(/## Du/g)).toHaveLength(25);
  expect(await clipboard()).toContain('Frage 1\n');
});

test('spec 0069, REQ-028: editing a message of a page names it by its id', async ({ page }) => {
  const a = chatRow('Lang 0069');
  await openAgent(page);
  await storeChat(page, a, longStored(25));
  await openFromHistory(page, a);
  await page.locator('[data-testid^="agent-turn-"][data-testid$="-edit"]:visible').click();
  await expect(tid(page, 'agent-input')).toHaveValue('Frage 25');
  await tid(page, 'agent-send').click();
  await expect.poll(() => callsOf(page, 'send')).toHaveLength(1);
  expect((await callsOf(page, 'send'))[0]).toMatchObject({ editBase: 'msg_u25', editFrom: 0 });
  await pushEvents(page, 0, [{ type: 'text', delta: 'Neu' }, { type: 'done' }]);
  // Its own message has no id yet: counted from the last one that has.
  await page.locator('[data-testid^="agent-turn-"][data-testid$="-edit"]:visible').click();
  await tid(page, 'agent-send').click();
  await expect.poll(() => callsOf(page, 'send')).toHaveLength(2);
  expect((await callsOf(page, 'send'))[1]).toMatchObject({ editBase: 'msg_u24', editFrom: 1 });
});

test('spec 0069, decision 8: 150,000 characters show "Langer Chat" after two messages', async ({
  page,
}) => {
  const a = chatRow('Lang 0069');
  await openAgent(page);
  await storeChat(page, a, [
    { ...message('user', 'x '.repeat(75_000).trim()), id: 'msg_u1' },
    message('assistant', 'Viel Text.'),
  ]);
  await openFromHistory(page, a);
  await expect(page.getByText('Viel Text.')).toBeVisible();
  await expect(tid(page, 'agent-long-hint')).toBeVisible();
});

test('spec 0069, AC-013: after several pictures "Als Foto nehmen" takes the last one chosen, also for a name the agent wrote longer', async ({
  page,
}) => {
  const a = chatRow('Fotos 0069');
  const photo = await readFile(PHOTO);
  await page.route('**/functions/v1/fetch-image', (route) =>
    route.fulfill({ contentType: 'application/octet-stream', body: photo }),
  );
  const loaded: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('fetch-image') && request.method() === 'POST')
      loaded.push((request.postDataJSON() as { url: string }).url);
  });
  await openAgent(page);
  await ask(page, 'Zeig echte Bilder');
  const image = (n: number) => ({
    imageUrl: `https://example.com/${n}.jpg`,
    pageUrl: `https://example.com/${n}`,
    host: 'example.com',
  });
  await pushEvents(page, 0, [
    { type: 'chat', chatId: a, title: 'Fotos' },
    {
      type: 'extra',
      extra: {
        kind: 'images',
        id: 'call_i',
        query: 'Lasagne',
        for: 'recipe',
        name: 'Lasagne (Berlin)',
        images: [image(1), image(2), image(3)],
      },
    },
    { type: 'done' },
  ]);
  const row = 'agent-turn-1-extra-0';
  await tid(page, `${row}-image-0`).click();
  // Not its exact name: the card says which entry the photo goes to.
  await expect(tid(page, `${row}-target`)).toHaveText('Foto für „Lasagne“');
  await tid(page, `${row}-take`).click();
  await expect(tid(page, `${row}-take`)).toHaveText('Übernommen');
  await tid(page, `${row}-image-1`).click();
  await tid(page, `${row}-image-2`).click();
  await expect(tid(page, `${row}-take`)).toHaveText('Als Foto nehmen');
  loaded.length = 0;
  await tid(page, `${row}-take`).click();
  await expect(tid(page, `${row}-take`)).toHaveText('Übernommen');
  expect(loaded).toEqual(['https://example.com/3.jpg']);
  // Back to the one taken before: it can be taken again, it is no longer the entry's photo.
  await tid(page, `${row}-image-0`).click();
  await expect(tid(page, `${row}-take`)).toHaveText('Als Foto nehmen');
});

test('spec 0069, AC-013: a name nobody knows says so under the button instead of only locking it', async ({
  page,
}) => {
  const a = chatRow('Fotos 0069');
  const photo = await readFile(PHOTO);
  await page.route('**/functions/v1/fetch-image', (route) =>
    route.fulfill({ contentType: 'application/octet-stream', body: photo }),
  );
  await openAgent(page);
  await ask(page, 'Zeig echte Bilder');
  await pushEvents(page, 0, [
    { type: 'chat', chatId: a, title: 'Fotos' },
    {
      type: 'extra',
      extra: {
        kind: 'images',
        id: 'call_i',
        query: 'Raumstation',
        for: 'activity',
        name: 'Raumstation',
        images: [
          {
            imageUrl: 'https://example.com/1.jpg',
            pageUrl: 'https://example.com/1',
            host: 'example.com',
          },
        ],
      },
    },
    { type: 'done' },
  ]);
  await expect(tid(page, 'agent-turn-1-extra-0-target')).toHaveText(
    '„Raumstation“ finde ich nicht in euren Daten',
  );
});
