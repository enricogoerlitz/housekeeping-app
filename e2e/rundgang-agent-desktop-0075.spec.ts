import type { AgentStreamEvent } from '@housekeeping/core';
import type { Page } from '@playwright/test';

import { endStream, fakeAgent, pushEvents } from './agent-fake';
import { expect, open, test, tid } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0075, REQ-016 and decision 11: the entry beside the chat — "Neuer Chat" closes it, the handle
// between them — and one common line for messages, cards and the input.

const CHAT = 'cccccccc-0000-4000-8000-00000000f016';
const LASAGNE = seedIds['rec-lasagne'];
test.use({ viewport: { width: 1600, height: 900 } });

const answer: AgentStreamEvent[] = [
  { type: 'chat', chatId: CHAT, title: 'Lasagne' },
  { type: 'text', delta: `${'Ein Satz, der eine ganze Zeile füllt und weiterläuft. '.repeat(8)}` },
  {
    type: 'extra',
    extra: { kind: 'entities', id: 'call_e', items: [{ kind: 'recipe', id: LASAGNE }] },
  },
  { type: 'done' },
];

async function openRecipe(page: Page): Promise<void> {
  await fakeAgent(page);
  await open(page, '/ki-agent');
  await tid(page, 'agent-input').fill('Zeig mir die Lasagne');
  await tid(page, 'agent-send').click();
  await pushEvents(page, 0, answer);
  await endStream(page, 0);
  await tid(page, 'agent-turn-1-extra-0-0').click();
  await expect(tid(page, 'agent-open-panel')).toBeVisible();
}

const box = async (page: Page, id: string) => {
  const found = await tid(page, id).boundingBox();
  if (!found) throw new Error(`${id} is not on the page`);
  return found;
};

/** The chat's own width: from the sidebar to the panel. */
const chatWidth = async (page: Page) => Math.round((await box(page, 'agent-chat-pane')).width);

async function drag(page: Page, dx: number): Promise<void> {
  const handle = await box(page, 'agent-split');
  const x = handle.x + handle.width / 2;
  await page.mouse.move(x, 450);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, 450);
  await page.mouse.move(x + dx, 450);
  await page.mouse.up();
}

async function expectOneLine(page: Page): Promise<void> {
  const field = await page.getByTestId('agent-composer-field').boundingBox();
  const text = await box(page, 'agent-messages');
  const question = await box(page, 'agent-turn-0');
  expect(Math.abs(text.x - (field?.x ?? 0))).toBeLessThanOrEqual(1);
  expect(
    Math.abs(text.x + text.width - ((field?.x ?? 0) + (field?.width ?? 0))),
  ).toBeLessThanOrEqual(1);
  expect(Math.abs(question.x + question.width - (text.x + text.width))).toBeLessThanOrEqual(1);
}

test('AC-029: "Neuer Chat" closes the entry beside it', async ({ page }) => {
  await openRecipe(page);
  await tid(page, 'agent-new').click();
  await expect(tid(page, 'agent-open-panel')).toHaveCount(0);
});

test('AC-030: dragged to the left the chat stays 400 px wide, also after a reload; a double click is 560 px', async ({
  page,
}) => {
  await openRecipe(page);
  expect(Math.round((await box(page, 'agent-open-panel')).width)).toBe(560);
  await drag(page, -1500);
  expect(await chatWidth(page)).toBe(400);
  await openRecipe(page);
  expect(await chatWidth(page)).toBe(400);
  await drag(page, 1500);
  expect(Math.round((await box(page, 'agent-open-panel')).width)).toBe(420);
  await tid(page, 'agent-split').dblclick();
  expect(Math.round((await box(page, 'agent-open-panel')).width)).toBe(560);
});

test('decision 11: messages and input share their edges, alone, beside an entry and at 400 px', async ({
  page,
}) => {
  await openRecipe(page);
  await expectOneLine(page);
  await drag(page, -1500);
  await expectOneLine(page);
  // The header's buttons stay inside the narrow chat.
  const pane = await box(page, 'agent-chat-pane');
  for (const id of ['agent-more', 'agent-new', 'agent-history-open']) {
    const button = await box(page, id);
    expect(button.x).toBeGreaterThan(pane.x);
    expect(button.x + button.width).toBeLessThanOrEqual(pane.x + pane.width);
  }
  await tid(page, 'recipe-close').click();
  await expect(tid(page, 'agent-open-panel')).toHaveCount(0);
  await expectOneLine(page);
});
