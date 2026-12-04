import { randomUUID } from 'node:crypto';

import type { AgentSurvey, AgentStreamEvent } from '@housekeeping/core';
import type { Page } from '@playwright/test';

import { callsOf, endStream, fakeAgent, message, pushEvents } from './agent-fake';
import {
  createTestHousehold,
  deleteTestHousehold,
  expect,
  openInHousehold,
  test,
  tid,
  unique,
} from './helpers';

// Spec 0069, REQ-027: the agent asks back with a survey; the answers go as a message, afterwards and
// after a reload the survey only shows them at its place. A household of its own, the answer is
// written by the test (agent-fake.ts).

const household = { id: '', name: `E2E Umfrage ${unique()}` };
const CHAT = randomUUID();

test.beforeAll(async () => {
  household.id = await createTestHousehold(household.name);
});
test.afterAll(async () => {
  if (household.id) await deleteTestHousehold(household.id);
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
const QUESTION = 'plan mir ein Abendessen für Freitag';
const ANSWERS =
  'Wie viele?\n- 4\n- vielleicht kommt noch wer\nErnährung?\n- vegetarisch\n- ohne Nüsse';
const CARD = 'agent-turn-1-extra-0';

const asking: AgentStreamEvent[] = [
  { type: 'chat', chatId: CHAT, title: 'Abendessen' },
  { type: 'text', delta: 'Gern, zwei Fragen:' },
  { type: 'extra', extra: { kind: 'survey', survey } },
  { type: 'done' },
];

async function ask(page: Page): Promise<void> {
  await fakeAgent(page);
  await openInHousehold(page, household);
  await page.goto('/ki-agent');
  await tid(page, 'agent-input').fill(QUESTION);
  await tid(page, 'agent-send').click();
  await pushEvents(page, 0, asking);
  await endStream(page, 0);
  await expect(tid(page, CARD)).toContainText('Abendessen am Freitag');
}

async function fill(page: Page): Promise<void> {
  await tid(page, `${CARD}-question-0-1`).click();
  await tid(page, `${CARD}-text-0`).fill('vielleicht kommt noch wer');
  await tid(page, `${CARD}-question-1-2`).click();
  await tid(page, `${CARD}-question-1-0`).click();
}

async function expectAnswered(page: Page): Promise<void> {
  await expect(tid(page, `${CARD}-answer-0`)).toHaveText('4, vielleicht kommt noch wer');
  await expect(tid(page, `${CARD}-answer-1`)).toHaveText('vegetarisch, ohne Nüsse');
  await expect(tid(page, `${CARD}-send`)).toHaveCount(0);
  await expect(tid(page, `${CARD}-question-0`)).toHaveCount(0);
}

test('AC-032, AC-033: filled in and sent, the agent answers; after a reload the answers stand in their place', async ({
  page,
}) => {
  await ask(page);
  expect((await callsOf(page, 'send'))[0]).toMatchObject({ surveys: true });
  const sendButton = tid(page, `${CARD}-send`);
  await expect(sendButton).toBeDisabled();
  // What stands in the field below stays there.
  await tid(page, 'agent-input').fill('Entwurf');
  await fill(page);
  await sendButton.click();
  await expect.poll(async () => (await callsOf(page, 'send'))[1]?.message).toBe(ANSWERS);
  await expectAnswered(page);
  await expect(tid(page, 'agent-input')).toHaveValue('Entwurf');
  await pushEvents(page, 1, [
    { type: 'text', delta: 'Dann passt Linsen-Dal für vier.' },
    { type: 'done' },
  ]);
  await endStream(page, 1);
  await expect(tid(page, 'agent-turn-3-text')).toHaveText('Dann passt Linsen-Dal für vier.');

  // As `load` answers it: the survey from its call, the answers only in the message.
  const asked = {
    ...message('assistant', 'Gern, zwei Fragen:'),
    extras: [{ kind: 'survey' as const, survey }],
    blocks: [
      { type: 'text' as const, text: 'Gern, zwei Fragen:' },
      { type: 'extra' as const, index: 0 },
    ],
  };
  const stored = [
    message('user', QUESTION),
    asked,
    message('user', ANSWERS),
    message('assistant', 'Dann passt Linsen-Dal für vier.'),
  ];
  // The fake starts empty with the page: what is stored has to be there before the chat loads.
  await page.addInitScript(
    ({ id, value }) => {
      const own = window as unknown as { agentFake: { chats: Record<string, unknown> } };
      own.agentFake.chats[id] = value;
    },
    { id: CHAT, value: stored },
  );
  await page.reload();
  await expectAnswered(page);
  expect((await callsOf(page, 'load'))[0]).toMatchObject({ surveys: true });
});

test('spec 0075, AC-062: editing the answers shows the short line; unchanged it sends the fixed form', async ({
  page,
}) => {
  await ask(page);
  await fill(page);
  await tid(page, `${CARD}-send`).click();
  await pushEvents(page, 1, [{ type: 'text', delta: 'Dann passt Linsen-Dal.' }, { type: 'done' }]);
  await endStream(page, 1);
  await expect(tid(page, 'agent-turn-3-text')).toHaveText('Dann passt Linsen-Dal.');
  const SHORT = '4, vielleicht kommt noch wer · vegetarisch, ohne Nüsse';
  await expect(tid(page, 'agent-turn-2')).toHaveText(SHORT);

  await tid(page, 'agent-turn-2-edit').click();
  await expect(tid(page, 'agent-input')).toHaveValue(SHORT);
  await tid(page, 'agent-send').click();
  await expect.poll(async () => (await callsOf(page, 'send'))[2]?.message).toBe(ANSWERS);
  await pushEvents(page, 2, [{ type: 'text', delta: 'Linsen-Dal für vier.' }, { type: 'done' }]);
  await endStream(page, 2);
  await expectAnswered(page);

  // Changed, it is her own message.
  await tid(page, 'agent-turn-2-edit').click();
  await tid(page, 'agent-input').fill('6 · vegetarisch');
  await tid(page, 'agent-send').click();
  await expect.poll(async () => (await callsOf(page, 'send'))[3]?.message).toBe('6 · vegetarisch');
  await expect(tid(page, `${CARD}-elsewhere`)).toHaveText('In deiner Nachricht beantwortet');
});

test('AC-033: a message typed instead takes the place of the answers', async ({ page }) => {
  await ask(page);
  await tid(page, 'agent-input').fill('Such du was aus');
  await tid(page, 'agent-send').click();
  await expect(tid(page, `${CARD}-elsewhere`)).toHaveText('In deiner Nachricht beantwortet');
  await expect(tid(page, `${CARD}-send`)).toHaveCount(0);
});

for (const viewport of [
  { width: 390, height: 740 },
  { width: 360, height: 740 },
  { width: 1440, height: 700 },
])
  test(`AC-077: at ${viewport.width} px "Nach unten" stands apart from "Absenden"`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await ask(page);
    // At its place beside the round button, as far as the chat can stand.
    await tid(page, 'agent-messages').hover();
    await page.mouse.wheel(0, -3000);
    await expect(tid(page, 'agent-to-bottom')).toBeVisible();
    const down = await tid(page, 'agent-to-bottom').boundingBox();
    const sending = await page.getByTestId(`${CARD}-send`).boundingBox();
    const field = await page.getByTestId('agent-composer-field').boundingBox();
    const right = (box: typeof down) => (box?.x ?? 0) + (box?.width ?? 0);
    expect((down?.x ?? 0) - right(sending)).toBeGreaterThanOrEqual(80);
    expect(right(field) - right(down)).toBeGreaterThanOrEqual(0);
  });

test('keyboard and screen reader: groups have the question as name, arrows choose, Enter sends', async ({
  page,
}) => {
  await ask(page);
  const card = tid(page, CARD);
  await expect(card.getByRole('radiogroup', { name: 'Wie viele?' })).toBeVisible();
  await expect(card.getByRole('group', { name: 'Ernährung?' })).toBeVisible();
  await expect(card.getByRole('textbox', { name: 'Eigene Angabe: Wie viele?' })).toBeVisible();
  await tid(page, `${CARD}-question-0-0`).focus();
  await page.keyboard.press('ArrowDown');
  await expect(card.getByRole('radio', { name: '4' })).toBeChecked();
  await page.keyboard.press('Tab');
  await expect(tid(page, `${CARD}-text-0`)).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  await expect(card.getByRole('checkbox', { name: 'vegetarisch' })).toBeChecked();
  for (let step = 0; step < 3; step += 1) await page.keyboard.press('Tab');
  await expect(tid(page, `${CARD}-send`)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect
    .poll(async () => (await callsOf(page, 'send'))[1]?.message)
    .toBe('Wie viele?\n- 4\nErnährung?\n- vegetarisch');
});

test.describe('on a touch phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 780 } });

  test('AC-076: 44 pt to tap; the field with the cursor moves once above the keyboard, nothing covers it', async ({
    page,
  }) => {
    // Chromium has no on-screen keyboard: the visual viewport a phone reports with one.
    await page.addInitScript(() => {
      const fake = Object.assign(new EventTarget(), {
        width: 360,
        height: 780,
        offsetTop: 0,
        offsetLeft: 0,
        scale: 1,
      });
      Object.defineProperty(window, 'visualViewport', { value: fake });
    });
    await ask(page);
    for (const id of [`${CARD}-question-0-0`, `${CARD}-question-1-2`, `${CARD}-send`]) {
      const box = await tid(page, id).boundingBox();
      expect(box?.height, id).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);

    await tid(page, `${CARD}-text-0`).tap();
    const tops = await page.evaluate(async (id) => {
      const field = document.querySelector(`[data-testid="${id}"]`);
      const viewport = window.visualViewport as unknown as EventTarget & { height: number };
      viewport.height = 430;
      viewport.dispatchEvent(new Event('resize'));
      const seen: number[] = [];
      for (let frame = 0; frame < 70; frame += 1) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        seen.push(Math.round(field?.getBoundingClientRect().top ?? 0));
      }
      return seen;
    }, `${CARD}-text-0`);
    // One way only: up to its place or not at all, never down again.
    const moves = tops.slice(1).map((top, at) => top - (tops[at] ?? top));
    expect(Math.max(...moves)).toBeLessThanOrEqual(1);
    const last = tops.at(-1) ?? 0;
    expect(last).toBeGreaterThan(40);
    expect(last).toBeLessThan(430 - 60);
    // The field for messages does not lie over the survey while the cursor is in it.
    await expect(page.getByTestId('agent-composer-field')).toHaveCSS('opacity', '0');
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await expect(page.getByTestId('agent-composer-field')).toHaveCSS('opacity', '1');
  });
});
