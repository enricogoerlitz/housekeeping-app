import type { AgentCard, AgentLoadReply, AgentStreamEvent } from '@housekeeping/core';
import type { Page, Route } from '@playwright/test';

import { expect, open, openManaged, test, tid } from './helpers';

// Spec 0069, REQ-026: text and cards stand in the chat in the order the agent sent them — while
// the answer streams and after a reload (the server's `load` with `blocks`). ai-agent is answered
// here (page.route), so no paid call runs.

const CHAT = 'cccccccc-0000-4000-8000-00000000f031';
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
};
const card = (kind: AgentCard['kind'], name: string): AgentCard => ({
  index: 0,
  kind,
  name,
  why: 'Passt gut zum Samstag.',
  tags: [],
});
const ACTIVITY = card('activity', 'Kletterwald E2E');
const RESTAURANT = card('restaurant', 'Trattoria Lucia E2E');

const events: AgentStreamEvent[] = [
  { type: 'chat', chatId: CHAT, title: 'Samstag' },
  { type: 'text', delta: 'Zwei Ideen zum Rausgehen:' },
  { type: 'cards_pending' },
  { type: 'cards', cards: [ACTIVITY], followUps: [] },
  { type: 'text', delta: 'Und hier ein Restaurant in der Nähe:' },
  { type: 'cards', cards: [RESTAURANT], followUps: [] },
  { type: 'text', delta: 'Wann wollt ihr los?' },
  { type: 'done' },
];

const loaded: AgentLoadReply = {
  messages: [
    {
      role: 'user',
      text: 'Samstag?',
      cards: [],
      followUps: [],
      sources: [],
      steps: [],
      extras: [],
    },
    {
      role: 'assistant',
      text: 'Zwei Ideen zum Rausgehen:\n\nUnd hier ein Restaurant in der Nähe:\n\nWann wollt ihr los?',
      cards: [RESTAURANT],
      followUps: [],
      sources: [],
      steps: [],
      extras: [],
      blocks: [
        { type: 'text', text: 'Zwei Ideen zum Rausgehen:' },
        { type: 'cards', cards: [ACTIVITY] },
        { type: 'text', text: 'Und hier ein Restaurant in der Nähe:' },
        { type: 'cards', cards: [RESTAURANT] },
        { type: 'text', text: 'Wann wollt ihr los?' },
      ],
    },
  ],
};

async function stubAgent(page: Page, sent: Record<string, unknown>[]): Promise<void> {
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
    if (body.action === 'load') {
      await route.fulfill({ headers: CORS, json: loaded });
      return;
    }
    await route.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'text/event-stream' },
      body: events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''),
    });
  });
}

/** The answer's parts from top to bottom: the text, or the first card's name. */
async function order(page: Page): Promise<string[]> {
  const answer = tid(page, 'agent-turn-1');
  return answer
    .locator('[data-testid^="agent-turn-1-text"], [data-testid$="-card-0-name"]')
    .allInnerTexts();
}

test('AC-031: text, activities, text, restaurants, question — streamed and after a reload', async ({
  page,
}) => {
  const sent: Record<string, unknown>[] = [];
  await stubAgent(page, sent);
  await open(page, '/');
  await openManaged(page, 'agent');
  await tid(page, 'agent-input').fill('Samstag?');
  await tid(page, 'agent-send').click();
  await expect(tid(page, 'agent-turn-1-text-2')).toHaveText('Wann wollt ihr los?');
  const expected = [
    'Zwei Ideen zum Rausgehen:',
    'Kletterwald E2E',
    'Und hier ein Restaurant in der Nähe:',
    'Trattoria Lucia E2E',
    'Wann wollt ihr los?',
  ];
  expect(await order(page)).toEqual(expected);

  await expect(page).toHaveURL(new RegExp(`chat=${CHAT}`));
  await page.reload();
  await expect(tid(page, 'agent-turn-1-text-2')).toHaveText('Wann wollt ihr los?');
  expect(await order(page)).toEqual(expected);
  expect(sent.find((body) => body.action === 'load')).toMatchObject({ blocks: true });
});
