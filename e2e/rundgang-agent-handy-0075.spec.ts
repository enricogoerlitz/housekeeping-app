import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { callsOf, fakeAgent, message, pushEvents, storeChat } from './agent-fake';
import {
  deleteAiChatRow,
  expect,
  insertAiChat,
  open,
  openManaged,
  switchHousehold,
  test,
  tid,
} from './helpers';
import { seedIds } from './seed-ids';

// Spec 0075: what a click-through of the chat on the phone found (03.12.2026).
// Spec 0086 (calm phone header): the header is the fixed bar `agent-title-bar`; the chat title
// stands small in it (`agent-title-compact`), the big title and its subtitle slide away.

const PHOTO = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures/eislaufen-gps.jpg');

const rows: string[] = [];
test.afterEach(() => {
  for (const id of rows.splice(0)) deleteAiChatRow(id);
});

test('AC-006: a second tap while "Verlauf" closes does not leave the chat', async ({ page }) => {
  const id = insertAiChat({
    householdId: seedIds['hh-demo'],
    title: 'Verlauf 0075',
    createdBy: seedIds['m-enrico'],
  });
  rows.push(id);
  await fakeAgent(page);
  await open(page, '/ki-agent');
  await storeChat(page, id, [message('user', 'Hallo'), message('assistant', 'Guten Tag')]);
  await tid(page, 'agent-history-open').click();
  await expect(tid(page, `agent-history-${id}`)).toBeVisible();
  // Both taps before the browser went back; a click of Playwright comes too late for that.
  await page.evaluate((row) => {
    for (const name of [`agent-history-${row}-open`, 'agent-history-scrim'])
      document.querySelector<HTMLElement>(`[data-testid="${name}"]`)?.click();
  }, id);
  await expect(tid(page, 'agent-turn-1-text')).toHaveText('Guten Tag');
  await expect(page).toHaveURL(`/ki-agent?chat=${id}`);
  await tid(page, 'agent-history-open').click();
  await expect(tid(page, `agent-history-${id}`)).toBeVisible();
});

test('AC-021: a link to a chat of another own household switches to it; switching back leaves the chat', async ({
  page,
}) => {
  const id = insertAiChat({
    householdId: seedIds['hh-test'],
    title: 'Teilen 0075',
    createdBy: seedIds['m-enrico'],
  });
  rows.push(id);
  await fakeAgent(page);
  await open(page, '/');
  await switchHousehold(page, seedIds['hh-demo']);
  await page.goto(`/ki-agent?chat=${id}`);
  await expect(page.getByText('Haushalt „Test“ ist jetzt aktiv')).toBeVisible();
  await expect(tid(page, 'agent-title-compact')).toContainText('Teilen 0075');
  await expect(tid(page, 'agent-load-error')).toHaveCount(0);
  const loads = await callsOf(page, 'load');
  expect(loads.map((call) => call.householdId)).toEqual([seedIds['hh-test']]);

  // Whoever changes the household herself leaves the chat: its address does not change it back.
  await tid(page, 'agent-close').click();
  await switchHousehold(page, seedIds['hh-demo']);
  await page.waitForTimeout(500);
  await open(page, '/');
  await openManaged(page, 'members');
  await expect(tid(page, `household-${seedIds['hh-demo']}-active`)).toBeVisible();
});

test('AC-017: with a photo in the field the slash menu stays below the header', async ({
  page,
}) => {
  // As high as the room over an iPhone's keyboard.
  await page.setViewportSize({ width: 402, height: 400 });
  await fakeAgent(page);
  await open(page, '/ki-agent');
  const waiting = page.waitForEvent('filechooser');
  await tid(page, 'agent-attach').click();
  // Spec 0101, REQ-001: "+" opens a menu; its first line is the picker.
  await tid(page, 'agent-attach-files').click();
  await (await waiting).setFiles(PHOTO);
  await expect(page.locator('[data-testid^="agent-attachment-"]').first()).toBeVisible();
  await tid(page, 'agent-input').pressSequentially('/');
  await expect(tid(page, 'agent-slash-menu')).toBeVisible();
  const title = await tid(page, 'agent-title-bar').boundingBox();
  const bottom = (title?.y ?? 0) + (title?.height ?? 0);
  await expect
    .poll(async () => (await tid(page, 'agent-slash-menu').boundingBox())?.y ?? 0)
    .toBeGreaterThanOrEqual(bottom);
});

test('AC-014: a question with a photo and a command goes to the top, though the field shrinks', async ({
  page,
}) => {
  const id = insertAiChat({
    householdId: seedIds['hh-demo'],
    title: 'Foto 0075',
    createdBy: seedIds['m-enrico'],
  });
  rows.push(id);
  await fakeAgent(page);
  await open(page, '/ki-agent');
  await storeChat(page, id, [
    message('user', 'Hallo'),
    message('assistant', 'Guten Tag. '.repeat(120)),
  ]);
  await tid(page, 'agent-history-open').click();
  await tid(page, `agent-history-${id}-open`).click();
  await expect(tid(page, 'agent-turn-1-text')).toBeVisible();
  const waiting = page.waitForEvent('filechooser');
  await tid(page, 'agent-attach').click();
  await tid(page, 'agent-attach-files').click();
  await (await waiting).setFiles(PHOTO);
  await expect(page.locator('[data-testid^="agent-attachment-"]').first()).toBeVisible();
  await tid(page, 'agent-input').fill('Was ist das?');
  // The keyboard takes half the window and goes a moment after sending.
  const full = page.viewportSize() ?? { width: 390, height: 844 };
  await page.setViewportSize({ width: full.width, height: 420 });
  await tid(page, 'agent-messages').evaluate((node) => {
    let area = node.parentElement;
    while (area && !['auto', 'scroll'].includes(getComputedStyle(area).overflowY))
      area = area.parentElement;
    if (area) area.scrollTop = area.scrollHeight;
  });
  await page.waitForTimeout(300);
  await tid(page, 'agent-send').click({ noWaitAfter: true });
  await page.setViewportSize(full);
  await pushEvents(page, 0, [{ type: 'text', delta: 'Ein Foto.' }, { type: 'done' }]);
  const gap = async () => {
    const exchange = await tid(page, 'agent-exchange').boundingBox();
    const title = await tid(page, 'agent-title-bar').boundingBox();
    return (exchange?.y ?? 0) - (title?.y ?? 0) - (title?.height ?? 0);
  };
  // The room between the title and the chat, and 12 px above the question.
  await page.waitForTimeout(1200);
  expect(await gap()).toBeLessThanOrEqual(45);
});

test('AC-018: a note stands above the floating field, not over it', async ({ page }) => {
  await fakeAgent(page);
  await open(page, '/ki-agent');
  await tid(page, 'agent-input').fill('Hallo');
  await tid(page, 'agent-send').click();
  await pushEvents(page, 0, [{ type: 'text', delta: 'Guten Tag' }, { type: 'done' }]);
  await tid(page, 'agent-turn-1-copy').click();
  await expect(tid(page, 'toast')).toBeVisible();
  const bottom = async () => {
    const note = await tid(page, 'toast').boundingBox();
    return (note?.y ?? 0) + (note?.height ?? 0);
  };
  const field = (await tid(page, 'agent-input').boundingBox())?.y ?? 0;
  await expect.poll(bottom).toBeLessThanOrEqual(field - 12);
});

test('AC-028: a file that only calls itself a PDF is refused, a PDF opens as one; its address goes with it', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const own = window as unknown as { previews: Record<string, string> };
    own.previews = {};
    const make = URL.createObjectURL.bind(URL);
    const drop = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (blob: Blob) => {
      const uri = make(blob);
      own.previews[uri] = blob.type;
      return uri;
    };
    URL.revokeObjectURL = (uri) => {
      delete own.previews[uri];
      drop(uri);
    };
  });
  const pdfs = () =>
    page.evaluate(() =>
      Object.values((window as unknown as { previews: Record<string, string> }).previews).filter(
        (type) => !type.startsWith('image/'),
      ),
    );
  const attach = async (name: string, mimeType: string, content: string) => {
    const waiting = page.waitForEvent('filechooser');
    await tid(page, 'agent-attach').click();
    await tid(page, 'agent-attach-files').click();
    await (await waiting).setFiles({ name, mimeType, buffer: Buffer.from(content) });
  };
  const tile = page.locator('[data-testid^="agent-attachment-"][data-testid$="-remove"]');
  await fakeAgent(page);
  await open(page, '/ki-agent');
  await attach('rezept.pdf', 'text/html', '<script>alert(1)</script>');
  await expect(tid(page, 'agent-attach-error')).toHaveText(
    'Dieses Format geht nicht – Fotos und PDF schon',
  );
  await expect(tile).toHaveCount(0);
  expect(await pdfs()).toEqual([]);

  // Removed, and with the message that leaves the page.
  await attach('rezept.pdf', 'text/html', '%PDF-1.4 <script>alert(1)</script>');
  await expect(tile).toHaveCount(1);
  expect(await pdfs()).toEqual(['application/pdf']);
  await tile.click();
  await expect.poll(pdfs).toEqual([]);
  await attach('rezept.pdf', 'application/pdf', '%PDF-1.4 Rezept');
  await expect(tile).toHaveCount(1);
  await tid(page, 'agent-send').click();
  await pushEvents(page, 0, [{ type: 'text', delta: 'Ein Rezept.' }, { type: 'done' }]);
  await expect(tid(page, 'agent-turn-1-copy')).toBeVisible();
  expect(await pdfs()).toEqual(['application/pdf']);
  await tid(page, 'agent-new').click();
  await expect.poll(pdfs).toEqual([]);

  // Another page and back: what the page still shows is still there; signing out frees it.
  await attach('rezept.pdf', 'application/pdf', '%PDF-1.4 Rezept');
  await expect(tile).toHaveCount(1);
  await tid(page, 'agent-close').click();
  await page.getByRole('button', { name: 'AI Agent' }).first().click();
  await expect(tid(page, 'agent-input')).toBeVisible();
  expect((await pdfs()).length).toBe(await tile.count());
  if ((await tile.count()) === 0) await attach('rezept.pdf', 'application/pdf', '%PDF-1.4 Rezept');
  await expect.poll(pdfs).toEqual(['application/pdf']);
  await tid(page, 'agent-close').click();
  await page.getByRole('tab', { name: 'Übersicht' }).first().click();
  await page.getByRole('button', { name: 'Profil und Einstellungen' }).first().click();
  await tid(page, 'settings-sign-out').click();
  await expect(tid(page, 'login-dev-enrico')).toBeVisible();
  await expect.poll(pdfs).toEqual([]);
});
