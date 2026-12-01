import type { AgentStreamEvent } from '@housekeeping/core';
import type { Page, Route } from '@playwright/test';

import { expect, open, test, tid } from './helpers';

// Spec 0069, AG4 — the input of the agent: long links break inside the bubble (AC-021), on a
// phone Return is a new line and sending puts the keyboard away (AC-022, REQ-023), the text can be
// marked in parts (AC-025), and 300,000 characters is the limit (AC-026, AC-027). ai-agent is
// answered here (page.route).

const CHAT = 'cccccccc-0000-4000-8000-00000000f021';
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
};

async function stubAgent(page: Page, sent: Record<string, unknown>[]): Promise<void> {
  const events: AgentStreamEvent[] = [
    { type: 'chat', chatId: CHAT, title: 'Links' },
    { type: 'text', delta: 'Danke, schaue ich mir an.' },
    { type: 'done' },
  ];
  await page.route('**/functions/v1/ai-agent', async (route: Route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: CORS });
      return;
    }
    const body = JSON.parse(route.request().postData() ?? '{}') as Record<string, unknown>;
    sent.push(body);
    if (body.action === 'status') {
      await route.fulfill({ headers: CORS, json: { answering: false } });
      return;
    }
    await route.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'text/event-stream' },
      body: events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''),
    });
  });
}

const LINKS = Array.from(
  { length: 5 },
  (_, index) =>
    `https://www.pinterest.de/pin/1234567890123456${index}/sehr-langer-pfad-ohne-leerzeichen-damit-er-umbrechen-muss`,
).join(' ');

test.describe('on a touch phone', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    screen: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test('AC-022, REQ-023: Return is a new line; sending puts the keyboard away', async ({
    page,
  }) => {
    const sent: Record<string, unknown>[] = [];
    await stubAgent(page, sent);
    await open(page, '/ki-agent');
    const input = tid(page, 'agent-input');
    await input.fill('Erste Zeile');
    await input.press('Enter');
    await input.pressSequentially('Zweite');
    await expect(input).toHaveValue('Erste Zeile\nZweite');
    expect(sent.filter((body) => body.action === 'send')).toHaveLength(0);
    await tid(page, 'agent-send').tap();
    await expect(tid(page, 'agent-turn-1-text')).toHaveText('Danke, schaue ich mir an.');
    await expect(input).not.toBeFocused();
  });
});

test('AC-021, AC-025, AC-004: long links break inside the bubble; the text can be marked; the cursor stays', async ({
  page,
}) => {
  await stubAgent(page, []);
  await open(page, '/ki-agent');
  const input = tid(page, 'agent-input');
  await input.fill(LINKS);
  await tid(page, 'agent-send').click();
  await expect(tid(page, 'agent-turn-1-text')).toHaveText('Danke, schaue ich mir an.');
  // AC-004: with a mouse the cursor stays in the field after sending.
  await expect(input).toBeFocused();

  // AC-021: the bubble stays inside the chat; nothing scrolls sideways.
  const bubble = await tid(page, 'agent-turn-0').boundingBox();
  const chat = await tid(page, 'agent-messages').boundingBox();
  expect((bubble?.x ?? 0) + (bubble?.width ?? 0)).toBeLessThanOrEqual(
    (chat?.x ?? 0) + (chat?.width ?? 0) + 1,
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );

  // AC-025: the text of both messages can be marked.
  for (const id of ['agent-turn-0', 'agent-turn-1-text']) {
    const select = await tid(page, id)
      .locator('div[dir], span, div')
      .last()
      .evaluate((element) => getComputedStyle(element).userSelect);
    expect(select).not.toBe('none');
  }
});

test('AC-027: over 300,000 characters the hint shows and sending waits', async ({ page }) => {
  await stubAgent(page, []);
  await open(page, '/ki-agent');
  await tid(page, 'agent-input').fill('x'.repeat(300_001));
  await expect(tid(page, 'agent-too-long')).toHaveText('Höchstens 300.000 Zeichen');
  await expect(tid(page, 'agent-send')).toBeDisabled();
  await tid(page, 'agent-input').fill('x'.repeat(20_000));
  await expect(tid(page, 'agent-too-long')).toHaveCount(0);
  await expect(tid(page, 'agent-send')).toBeEnabled();
});
