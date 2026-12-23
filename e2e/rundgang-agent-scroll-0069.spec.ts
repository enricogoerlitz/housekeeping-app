import type { AgentLoadReply, AgentMessage, AgentStreamEvent } from '@housekeeping/core';
import type { Page, Route } from '@playwright/test';

import { expect, open, test, tid } from './helpers';

// Spec 0069, AC-030 and REQ-015: after sending, the question stands at the top of the chat and
// the answer grows below it; scrolled up, "Nach unten" leads back to the end. ai-agent is
// answered here (page.route), so no paid call runs.

const CHAT = 'cccccccc-0000-4000-8000-00000000f030';
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
};
const message = (role: AgentMessage['role'], text: string): AgentMessage => ({
  role,
  text,
  cards: [],
  followUps: [],
  sources: [],
  steps: [],
  extras: [],
});
const history: AgentLoadReply = {
  messages: Array.from({ length: 20 }, (_, index) =>
    index % 2
      ? message('assistant', `Antwort ${index}: ${'Etwas längerer Text. '.repeat(12)}`)
      : message('user', `Frage ${index}`),
  ),
};
const answer: AgentStreamEvent[] = [
  { type: 'text', delta: 'Kurze Antwort auf die neue Frage.' },
  { type: 'done' },
];

async function stubAgent(page: Page): Promise<void> {
  await page.route('**/functions/v1/ai-agent', async (route: Route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: CORS });
      return;
    }
    const body = JSON.parse(route.request().postData() ?? '{}') as Record<string, unknown>;
    if (body.action === 'status') {
      await route.fulfill({ headers: CORS, json: { answering: false } });
      return;
    }
    if (body.action === 'load') {
      await route.fulfill({ headers: CORS, json: history });
      return;
    }
    await route.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'text/event-stream' },
      body: answer.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''),
    });
  });
}

/** The top of the chat's scroll area, in window coordinates. */
function areaTop(page: Page): Promise<number> {
  return tid(page, 'agent-messages').evaluate((element) => {
    let area = element.parentElement;
    while (area && !['auto', 'scroll'].includes(getComputedStyle(area).overflowY))
      area = area.parentElement;
    return area?.getBoundingClientRect().top ?? 0;
  });
}

test('AC-030, REQ-015: the question goes to the top, the answer below; "Nach unten" after scrolling up', async ({
  page,
}) => {
  await stubAgent(page);
  await open(page, `/ki-agent?chat=${CHAT}`);
  await expect(tid(page, 'agent-turn-19')).toBeVisible();
  // A chat from "Verlauf" opens at its end.
  await expect(tid(page, 'agent-to-bottom')).toHaveCount(0);

  await tid(page, 'agent-input').fill('Neue Frage?');
  await tid(page, 'agent-send').click();
  await expect(tid(page, 'agent-turn-21-text')).toHaveText('Kurze Antwort auf die neue Frage.');
  await expect
    .poll(async () => {
      const box = await tid(page, 'agent-turn-20').boundingBox();
      return Math.round((box?.y ?? 0) - (await areaTop(page)));
    })
    .toBeLessThan(40);

  await tid(page, 'agent-messages').hover();
  await page.mouse.wheel(0, -2000);
  await expect(tid(page, 'agent-to-bottom')).toBeVisible();
  // It steps aside over a button of the chat ("Kopieren") until the chat has scrolled on.
  await expect(async () => {
    if ((await page.getByTestId('agent-to-bottom-aside').count()) > 0) {
      await page.mouse.wheel(0, -40);
    }
    await expect(page.getByTestId('agent-to-bottom-aside')).toHaveCount(0, { timeout: 500 });
  }).toPass();
  await tid(page, 'agent-to-bottom').click();
  await expect(tid(page, 'agent-to-bottom')).toHaveCount(0);
});
