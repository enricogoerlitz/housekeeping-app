import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { Page } from '@playwright/test';

import { callsOf, endStream, fakeAgent, message, pushEvents, storeChat } from './agent-fake';
import { deleteAiChatRow, expect, fulfilError, insertAiChat, open, test, tid } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0075, REQ-012 to REQ-015: a chat is shared as its address, an answer is made anew with its
// photo and command, up to ten files in one go, and what is attached shows itself.

const here = path.dirname(fileURLToPath(import.meta.url));
const PHOTO = path.join(here, 'fixtures/eislaufen-gps.jpg');
const CHAT = 'cccccccc-0000-4000-8000-00000000f076';
const PHONE = {
  viewport: { width: 390, height: 844 },
  screen: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
};

const rows: string[] = [];
test.afterEach(() => {
  for (const id of rows.splice(0)) deleteAiChatRow(id);
});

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

const tiles = (page: Page) =>
  page.locator('[data-testid^="agent-attachment-"][data-testid$="-open"]');

async function choose(page: Page, names: string[], button = 'agent-attach') {
  const buffer = await readFile(PHOTO);
  const waiting = page.waitForEvent('filechooser');
  await tid(page, button).click();
  // On a touch phone "+" opens the app's small menu first (spec 0075, AC-091).
  const touch = await page.evaluate(() => !matchMedia('(pointer: fine)').matches);
  if (button === 'agent-attach' && touch) await tid(page, 'agent-attach-files').click();
  const chooser = await waiting;
  await chooser.setFiles(
    names.map((name) =>
      name.endsWith('.pdf')
        ? { name, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 x') }
        : { name, mimeType: 'image/jpeg', buffer },
    ),
  );
  return chooser;
}

const photos = (count: number) => Array.from({ length: count }, (_, at) => `${at + 1}.jpg`);

async function loadChat(page: Page, id: string): Promise<void> {
  await storeChat(page, id, [
    { ...message('user', 'Was ist das?'), id: 'msg_u1', attachments: 1, badges: ['rezepte'] },
    message('assistant', 'Alte Antwort'),
  ]);
  await tid(page, 'agent-history-open').click();
  await tid(page, `agent-history-${id}-open`).click();
  await expect(tid(page, 'agent-turn-1-text')).toHaveText('Alte Antwort');
}

test('AC-021: "Teilen" copies the address of the chat where there is no share menu', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const id = chatRow('Teilen 0075');
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
  });
  await openAgent(page);
  await loadChat(page, id);
  await tid(page, 'agent-more').click();
  await tid(page, 'agent-more-share').click();
  await expect(page.getByText('Link kopiert')).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(new URL(link).pathname + new URL(link).search).toBe(`/ki-agent?chat=${id}`);
});

test('AC-022: a link to a chat of another household says "Chat nicht gefunden", without its title', async ({
  page,
  allowConsoleError,
}) => {
  allowConsoleError(/^Failed to load resource: the server responded with a status of 403/);
  await page.route('**/functions/v1/ai-agent', (route) => fulfilError(route, 'forbidden'));
  await open(page, `/ki-agent?chat=${CHAT}`);
  await expect(tid(page, 'agent-load-error')).toHaveText('Chat nicht gefunden');
  await expect(page.locator('[data-testid^="agent-turn-"]')).toHaveCount(0);
  await expect(tid(page, 'agent-title-subtitle')).toHaveCount(0);
});

test('AC-023: ⟳ asks the question again with its photo and command; the old answer goes', async ({
  page,
}) => {
  await openAgent(page);
  await choose(page, ['1.jpg']);
  await expect(tiles(page)).toHaveCount(1);
  await tid(page, 'agent-input').pressSequentially('/re');
  await tid(page, 'agent-slash-rezepte').click();
  await tid(page, 'agent-input').fill('Was ist das?');
  await tid(page, 'agent-send').click();
  await pushEvents(page, 0, [
    { type: 'chat', chatId: CHAT, title: 'Was ist das?' },
    { type: 'text', delta: 'Alte Antwort' },
    { type: 'done' },
  ]);
  await endStream(page, 0);
  await tid(page, 'agent-turn-1-again').click();
  await expect(page.getByText('Alte Antwort')).toHaveCount(0);
  await pushEvents(page, 1, [{ type: 'text', delta: 'Neue Antwort' }, { type: 'done' }]);
  await expect(tid(page, 'agent-turn-1-text')).toHaveText('Neue Antwort');
  await expect(page.locator('[data-testid="agent-turn-2"]')).toHaveCount(0);
  const [first, second] = await callsOf(page, 'send');
  expect(second).toMatchObject({ message: 'Was ist das?', badges: ['rezepte'], editFrom: 0 });
  expect(second?.attachments).toEqual(first?.attachments);
  await expect(tid(page, 'agent-turn-0-files')).toBeVisible();
});

test('AC-023: after a reload ⟳ leaves the question with its photo at the server', async ({
  page,
}) => {
  const id = chatRow('Neu 0075');
  await openAgent(page);
  await loadChat(page, id);
  await tid(page, 'agent-turn-1-again').click();
  await pushEvents(page, 0, [{ type: 'text', delta: 'Neue Antwort' }, { type: 'done' }]);
  await expect(tid(page, 'agent-turn-1-text')).toHaveText('Neue Antwort');
  await expect(tid(page, 'agent-turn-0-meta')).toHaveText('/Rezepte · 1 Anhang');
  expect((await callsOf(page, 'send'))[0]).toMatchObject({
    chatId: id,
    regenerate: true,
    editFrom: 0,
    editBase: 'msg_u1',
    attachments: [],
  });
});

test('AC-024: ⟳ at an error brings an answer without typing again', async ({ page }) => {
  await openAgent(page);
  await tid(page, 'agent-input').fill('Hallo');
  await tid(page, 'agent-send').click();
  await pushEvents(page, 0, [
    { type: 'chat', chatId: CHAT, title: 'Hallo' },
    { type: 'error', error: 'ai_overloaded' },
  ]);
  await expect(tid(page, 'agent-turn-1-error')).toHaveText(
    'Der KI-Dienst ist gerade ausgelastet – versuch es gleich noch einmal',
  );
  await tid(page, 'agent-turn-1-again').click();
  await pushEvents(page, 1, [{ type: 'text', delta: 'Da bin ich' }, { type: 'done' }]);
  await expect(tid(page, 'agent-turn-1-text')).toHaveText('Da bin ich');
});

test.describe('on a touch phone', () => {
  test.use(PHONE);

  test('AC-025: ten photos chosen at once are attached and sent', async ({ page }) => {
    await openAgent(page);
    const chooser = await choose(page, photos(10));
    expect(chooser.isMultiple()).toBe(true);
    await expect(tiles(page)).toHaveCount(10);
    await tid(page, 'agent-send').tap();
    await expect.poll(async () => (await callsOf(page, 'send')).length).toBe(1);
    const sent = (await callsOf(page, 'send'))[0]?.attachments as { dataUrl: string }[];
    expect(sent).toHaveLength(10);
    for (const photo of sent) expect(photo.dataUrl.length).toBeLessThanOrEqual(750_000);
  });

  test('AC-027: "Noch eins" opens the camera again, the first photo stays', async ({ page }) => {
    await openAgent(page);
    await choose(page, ['1.jpg']);
    await expect(tiles(page)).toHaveCount(1);
    const chooser = await choose(page, ['2.jpg'], 'agent-attach-more');
    expect(await chooser.element().getAttribute('capture')).toBe('environment');
    await expect(tiles(page)).toHaveCount(2);
  });
});

test('AC-026: of twelve files ten are attached and the hint names the other two', async ({
  page,
}) => {
  await openAgent(page);
  await choose(page, photos(12));
  await expect(tiles(page)).toHaveCount(10);
  await expect(tid(page, 'agent-attach-error')).toHaveText(
    'Höchstens 10 Anhänge – 2 nicht übernommen',
  );
});

test('AC-028: a photo shows itself, a PDF its symbol and name, in the field and at the message', async ({
  page,
}) => {
  await openAgent(page);
  await choose(page, ['1.jpg', 'rezept.pdf']);
  await expect(tiles(page)).toHaveCount(2);
  await expect(tiles(page).first().locator('img')).toBeVisible();
  await expect(tiles(page).nth(1)).toContainText('rezept.pdf');
  await tiles(page).first().click();
  await expect(tid(page, 'agent-attachment-viewer')).toBeVisible();
  // The window listens to Escape once it has the focus.
  await expect(
    tid(page, 'agent-attachment-viewer').getByRole('button', { name: 'Schließen' }),
  ).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(tid(page, 'agent-attachment-viewer')).toHaveCount(0);
  await tid(page, 'agent-send').click();
  await expect(tid(page, 'agent-turn-0-files').locator('img')).toBeVisible();
  await expect(tid(page, 'agent-turn-0-files')).toContainText('rezept.pdf');
});
