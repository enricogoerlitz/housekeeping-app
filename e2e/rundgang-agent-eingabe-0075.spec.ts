import type { AgentStreamEvent } from '@housekeeping/core';
import type { Page } from '@playwright/test';

import { callsOf, endStream, fakeAgent, message, pushEvents, storeChat } from './agent-fake';
import { deleteAiChatRow, expect, insertAiChat, open, test, tid } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0075, REQ-005 to REQ-011: the agent's input and look — the cursor stays in the field, a
// slash command stays chosen, its menu scrolls, the field floats over the chat, the order of the
// header, the calm start page. The keyboard itself is checked in the iPhone simulator.

const PHONE = {
  viewport: { width: 390, height: 844 },
  screen: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
};
const DESKTOP = { width: 1440, height: 900 };
const CHAT = 'cccccccc-0000-4000-8000-00000000f075';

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

async function openAgent(page: Page, address = '/ki-agent'): Promise<void> {
  await fakeAgent(page);
  await open(page, address);
  await expect(tid(page, 'agent-input')).toBeVisible();
}

async function answer(page: Page, at: number, text: string): Promise<void> {
  const events: AgentStreamEvent[] = [
    ...(at === 0 ? [{ type: 'chat', chatId: CHAT, title: 'Eingabe' } as const] : []),
    { type: 'text', delta: text },
    { type: 'done' },
  ];
  await pushEvents(page, at, events);
  await endStream(page, at);
  await expect(tid(page, `agent-turn-${at * 2 + 1}-text`)).toHaveText(text);
}

async function pickCommand(page: Page, typed: string, slug: string): Promise<void> {
  await tid(page, 'agent-input').pressSequentially(typed);
  await tid(page, `agent-slash-${slug}`).click();
  await expect(tid(page, `agent-badge-${slug}`)).toBeVisible();
}

/** A long chat that fills more than the screen. */
const longChat = Array.from({ length: 12 }, (_, index) =>
  index % 2
    ? message('assistant', `Antwort ${index}: ${'Etwas längerer Text. '.repeat(14)}`)
    : message('user', `Frage ${index}`),
);

test.describe('on a touch phone', () => {
  test.use(PHONE);

  test('AC-011: ✕ at the photo and at the command leave the cursor in the field', async ({
    page,
  }) => {
    await openAgent(page);
    const input = tid(page, 'agent-input');
    const chooser = page.waitForEvent('filechooser');
    await tid(page, 'agent-attach').tap();
    // Spec 0101, REQ-001: "+" opens a menu; its first line is the picker.
    await tid(page, 'agent-attach-files').tap();
    await (
      await chooser
    ).setFiles({ name: 'a.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
    await expect(page.locator('[data-testid^="agent-attachment-"]').first()).toBeVisible();
    await input.tap();
    await input.pressSequentially('/re');
    await tid(page, 'agent-slash-rezepte').tap();
    await expect(input).toBeFocused();
    const blurs = await input.evaluateHandle((node) => {
      const seen = { count: 0 };
      node.addEventListener('blur', () => (seen.count += 1));
      return seen;
    });
    await page.locator('[data-testid^="agent-attachment-"][data-testid$="-remove"]').tap();
    await tid(page, 'agent-badge-rezepte').tap();
    await expect(tid(page, 'agent-badge-rezepte')).toHaveCount(0);
    await expect(page.locator('[data-testid^="agent-attachment-"]')).toHaveCount(0);
    expect(await blurs.evaluate((seen) => seen.count)).toBe(0);
    await expect(input).toBeFocused();
  });

  test('AC-010: after choosing a file the cursor is back in the field', async ({ page }) => {
    await openAgent(page);
    const input = tid(page, 'agent-input');
    await input.tap();
    const chooser = page.waitForEvent('filechooser');
    await tid(page, 'agent-attach').tap();
    await tid(page, 'agent-attach-files').tap();
    // iOS takes the cursor for its picker.
    await input.evaluate((node) => (node as HTMLElement).blur());
    await (
      await chooser
    ).setFiles({ name: 'a.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
    await expect(input).toBeFocused();
  });

  test('AC-020, AC-086: a new chat shows one line, two topics and the three searches', async ({
    page,
  }) => {
    await openAgent(page);
    await expect(tid(page, 'agent-greeting')).toBeVisible();
    await expect(tid(page, 'agent-start')).toHaveText(/^Hi Enrico, .*\?AusgehenRezepte$/);
    await expect(page.locator('[data-testid^="agent-start-search-"]')).toHaveCount(3);
  });

  test('AC-019, REQ-011: ⋯ · Neuer Chat · Verlauf · ✕; small buttons keep 44 pt to tap', async ({
    page,
  }) => {
    const id = chatRow('Kopf 0075');
    await fakeAgent(page);
    await open(page, '/ki-agent');
    await storeChat(page, id, [message('user', 'Frage'), message('assistant', 'Antwort')]);
    await tid(page, 'agent-history-open').click();
    await tid(page, `agent-history-${id}-open`).click();
    await expect(tid(page, 'agent-turn-1-text')).toHaveText('Antwort');
    const lefts = [];
    for (const name of ['agent-more', 'agent-new', 'agent-history-open', 'agent-close'])
      lefts.push((await tid(page, name).boundingBox())?.x ?? -1);
    expect(lefts).toEqual([...lefts].sort((a, b) => a - b));
    expect(lefts[0]).toBeGreaterThan(0);
    const copy = await tid(page, 'agent-turn-0-copy').boundingBox();
    const edit = await tid(page, 'agent-turn-0-edit').boundingBox();
    expect(copy?.width).toBeGreaterThanOrEqual(44);
    expect(copy?.height).toBeGreaterThanOrEqual(44);
    // Their areas lie side by side, never over each other.
    expect(Math.round(edit?.x ?? 0)).toBeGreaterThanOrEqual(
      Math.round((copy?.x ?? 0) + (copy?.width ?? 0)),
    );
    const icon = await tid(page, 'agent-turn-0-copy').locator('svg').boundingBox();
    expect(icon?.width).toBe(16);
  });

  for (const start of ['a new chat', 'a long chat']) {
    test(`AC-014: after sending in ${start} the own message stands whole under the header, also at the end`, async ({
      page,
    }) => {
      await fakeAgent(page);
      await open(page, '/ki-agent');
      if (start === 'a long chat') {
        const id = chatRow('Oben 0075');
        await storeChat(page, id, longChat);
        await tid(page, 'agent-history-open').click();
        await tid(page, `agent-history-${id}-open`).click();
        await expect(tid(page, 'agent-turn-11-text')).toBeVisible();
      }
      await tid(page, 'agent-input').fill('Meine neue Frage');
      await tid(page, 'agent-send').tap();
      await pushEvents(page, 0, [
        { type: 'chat', chatId: CHAT, title: 'Meine neue Frage' },
        { type: 'text', delta: 'Kurz.' },
        { type: 'done' },
      ]);
      const own = tid(page, start === 'a long chat' ? 'agent-turn-12' : 'agent-turn-0');
      const gap = async () => {
        const header = await tid(page, 'agent-close').evaluate((node) => {
          // The header bar is the opaque layer over the chat.
          let bar = node.parentElement;
          while (bar && getComputedStyle(bar).position !== 'absolute') bar = bar.parentElement;
          return bar?.getBoundingClientRect().bottom ?? 0;
        });
        return Math.round(((await own.boundingBox())?.y ?? 0) - header);
      };
      await expect.poll(gap).toBeLessThanOrEqual(16);
      expect(await gap()).toBeGreaterThanOrEqual(8);
      await tid(page, 'agent-messages').evaluate((node) => {
        let area = node.parentElement;
        while (area && !['auto', 'scroll'].includes(getComputedStyle(area).overflowY))
          area = area.parentElement;
        if (area) area.scrollTop = area.scrollHeight;
      });
      await page.waitForTimeout(400);
      expect(await gap()).toBeGreaterThanOrEqual(8);
      expect(await gap()).toBeLessThanOrEqual(16);
    });
  }
});

test('AC-015, AC-016: a chosen command stays for the chat and stands at each message with its "/"', async ({
  page,
}) => {
  await openAgent(page);
  await pickCommand(page, '/re', 'rezepte');
  for (const [at, text] of ['Erste Frage', 'Zweite Frage'].entries()) {
    await tid(page, 'agent-input').fill(text);
    await tid(page, 'agent-send').click();
    await answer(page, at, `Antwort ${at}`);
    await expect(tid(page, `agent-turn-${at * 2}-meta`)).toHaveText('/Rezepte');
    await expect(tid(page, 'agent-badge-rezepte')).toContainText('/Rezepte');
  }
  const sent = await callsOf(page, 'send');
  expect(sent.map((body) => body.badges)).toEqual([['rezepte'], ['rezepte']]);

  // Loaded again: at the message and at the field; a chat without one has none, "Neuer Chat" too.
  const a = chatRow('Mit Befehl 0075');
  const b = chatRow('Ohne Befehl 0075');
  await storeChat(page, a, [
    { ...message('user', 'Alte Frage'), badges: ['rezepte'] },
    message('assistant', 'Alte Antwort'),
  ]);
  await storeChat(page, b, [message('user', 'Andere Frage'), message('assistant', 'Ja')]);
  const show = async (id: string, text: string) => {
    await tid(page, 'agent-history-open').click();
    await tid(page, `agent-history-${id}-open`).click();
    await expect(tid(page, 'agent-turn-0')).toHaveText(text);
  };
  await show(b, 'Andere Frage');
  await expect(tid(page, 'agent-badge-rezepte')).toHaveCount(0);
  await show(a, 'Alte Frage');
  await expect(tid(page, 'agent-turn-0-meta')).toHaveText('/Rezepte');
  await expect(tid(page, 'agent-badge-rezepte')).toBeVisible();
  await tid(page, 'agent-badge-rezepte').click();
  await expect(tid(page, 'agent-badge-rezepte')).toHaveCount(0);
  await show(b, 'Andere Frage');
  await show(a, 'Alte Frage');
  await tid(page, 'agent-new').click();
  await expect(tid(page, 'agent-badge-rezepte')).toHaveCount(0);
});

test('AC-017: the slash menu scrolls where there is little room and takes the arrow keys', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 320 });
  await openAgent(page);
  const input = tid(page, 'agent-input');
  await input.pressSequentially('/');
  const menu = tid(page, 'agent-slash-menu');
  await expect(menu).toBeVisible();
  const top = async () => (await menu.boundingBox())?.y ?? -1;
  expect(await top()).toBeGreaterThanOrEqual(0);
  const row = tid(page, 'agent-slash-haushalt');
  const inMenu = async () => {
    const outer = await menu.boundingBox();
    const inner = await row.boundingBox();
    if (!outer || !inner) return false;
    return inner.y >= outer.y - 1 && inner.y + inner.height <= outer.y + outer.height + 1;
  };
  expect(await inMenu()).toBe(false);
  for (let press = 0; press < 4; press += 1) await input.press('ArrowDown');
  await expect.poll(inMenu).toBe(true);
  await expect(row).toHaveAttribute('aria-selected', 'true');
  await input.press('Enter');
  await expect(tid(page, 'agent-badge-haushalt')).toBeVisible();
  await expect(input).toBeFocused();
});

for (const viewport of [PHONE.viewport, DESKTOP]) {
  test.describe(`${viewport.width} px`, () => {
    test.use({ viewport });
    test('AC-018: the chat runs to the bottom edge under the field; the last line can stand above it', async ({
      page,
    }) => {
      const id = chatRow('Lang 0075');
      await fakeAgent(page);
      await open(page, '/ki-agent');
      await storeChat(page, id, longChat);
      await tid(page, 'agent-history-open').click();
      await tid(page, `agent-history-${id}-open`).click();
      const last = tid(page, 'agent-turn-11-text');
      await expect(last).toBeVisible();
      const area = await tid(page, 'agent-messages').evaluate((node) => {
        let found = node.parentElement;
        while (found && !['auto', 'scroll'].includes(getComputedStyle(found).overflowY))
          found = found.parentElement;
        return found?.getBoundingClientRect().bottom ?? 0;
      });
      expect(area).toBe(viewport.height);
      // Nothing around the field is painted.
      const painted = await tid(page, 'agent-composer').evaluate((node) => {
        const found: string[] = [];
        for (let at: Element | null = node; at; at = at.parentElement) {
          if (at.contains(document.querySelector('[data-testid="agent-messages"]'))) break;
          found.push(getComputedStyle(at).backgroundColor);
        }
        return found.filter((color) => color !== 'rgba(0, 0, 0, 0)');
      });
      expect(painted).toEqual([]);
      const field = await tid(page, 'agent-input').boundingBox();
      const line = await last.boundingBox();
      expect((line?.y ?? 0) + (line?.height ?? 0)).toBeLessThan(field?.y ?? 0);
    });
  });
}
