import type { AgentStreamEvent } from '@housekeeping/core';
import type { Page, Route } from '@playwright/test';

import { expect, freshSeed, open, openSettings, test, tid } from './helpers';

// Spec 0069, AG10 (REQ-001, REQ-004, REQ-010): the agent as a focus view on the phone, five views
// of the tab bar. The views are per person, so the file starts and ends with "Standard".

freshSeed();

type View = 'normal' | 'ai_first' | 'ai_first_2' | 'ai_second_1' | 'ai_second_2';

async function chooseView(page: Page, view: View): Promise<void> {
  await open(page, '/');
  await openSettings(page);
  await tid(page, `app-view-${view}`).click();
  await expect(tid(page, `app-view-${view}`)).toHaveAttribute('aria-checked', 'true');
}

const tabIds = (page: Page) =>
  page
    .locator('[data-testid^="tab-"]:visible')
    .evaluateAll((tabs) => tabs.map((tab) => tab.getAttribute('data-testid')));

/**
 * The tabs a person sees: those on top at their own centre. Since spec 0088 (AC-005) the page left
 * keeps an inert, hidden copy of the bar (`aria-hidden`, no pointer events) that slid out with it
 * under the agent; it is still in the DOM, so `:visible` alone counts it.
 */
const shownTabs = (page: Page) =>
  page.locator('[data-testid^="tab-"]:visible').evaluateAll(
    (tabs) =>
      tabs.filter((tab) => {
        const box = tab.getBoundingClientRect();
        const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        return hit !== null && tab.contains(hit);
      }).length,
  );

test.describe('on a touch phone', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    screen: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test.afterEach(async ({ page }) => {
    await chooseView(page, 'normal');
  });

  test('AC-034, AC-001: from ⊞ the agent opens without the tab bar, ✕ leads back to ⊞', async ({
    page,
  }) => {
    await chooseView(page, 'normal');
    await open(page, '/verwalten');
    // The probe sees a bar that is there.
    await expect.poll(() => shownTabs(page)).toBe(5);
    await tid(page, 'manage-entry-agent').click();
    await expect(tid(page, 'agent-screen')).toBeVisible();
    await expect.poll(() => shownTabs(page)).toBe(0);
    await tid(page, 'agent-close').click();
    await expect(tid(page, 'manage-screen')).toBeVisible();
    await expect(page).toHaveURL(/\/verwalten/);
  });

  test('AC-002: in "AI First 1" the agent tab opens the focus view, ✕ leads to the page shown last', async ({
    page,
  }) => {
    await chooseView(page, 'ai_first');
    await open(page, '/kalender');
    const calendar = page.getByTestId('calendar-screen');
    const before = (await calendar.boundingBox())?.height;
    await tid(page, 'tab-agent').click();
    // Enrico 01.12.: the page behind keeps its layout while the agent slides in over it (before,
    // the bar went at the tap and the page grew by its height).
    await page.waitForTimeout(60);
    expect((await calendar.boundingBox())?.height).toBe(before);
    await expect(tid(page, 'agent-screen')).toBeVisible();
    await expect.poll(() => shownTabs(page)).toBe(0);
    await tid(page, 'agent-close').click();
    await expect(tid(page, 'tab-kalender')).toHaveAttribute('aria-current', 'page');
  });

  test('AC-007, AC-035: "AI First 2", "AI Second 1" and "AI Second 2" order the bar, the rest is under ⊞', async ({
    page,
  }) => {
    await chooseView(page, 'ai_first_2');
    await open(page, '/');
    await expect
      .poll(() => tabIds(page))
      .toEqual(['tab-index', 'tab-rezepte', 'tab-agent', 'tab-kalender', 'tab-haushalt']);
    await open(page, '/verwalten');
    await expect(page.locator('[data-testid^="manage-entry-"]').first()).toHaveAttribute(
      'data-testid',
      'manage-entry-list',
    );

    await chooseView(page, 'ai_second_1');
    await open(page, '/');
    await expect
      .poll(() => tabIds(page))
      .toEqual(['tab-index', 'tab-rezepte', 'tab-kalender', 'tab-liste', 'tab-agent']);
    await open(page, '/verwalten');
    await expect(page.locator('[data-testid^="manage-entry-"]').first()).toHaveAttribute(
      'data-testid',
      'manage-entry-household',
    );

    await chooseView(page, 'ai_second_2');
    await open(page, '/');
    await expect
      .poll(() => tabIds(page))
      .toEqual(['tab-index', 'tab-rezepte', 'tab-kalender', 'tab-haushalt', 'tab-agent']);
    await open(page, '/verwalten');
    await expect(page.locator('[data-testid^="manage-entry-"]').first()).toHaveAttribute(
      'data-testid',
      'manage-entry-list',
    );
    await tid(page, 'manage-entry-list').click();
    await expect(page).toHaveURL(/\/liste/);
  });
});

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
};
const ANSWER: AgentStreamEvent[] = [
  { type: 'chat', chatId: 'cccccccc-0000-4000-8000-00000000a011', title: 'Abendessen' },
  { type: 'text', delta: 'Wie wäre es mit **Mango-Curry**?' },
  { type: 'done' },
];

async function stubAgent(page: Page): Promise<void> {
  await page.route('**/functions/v1/ai-agent', async (route: Route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: CORS });
      return;
    }
    await route.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'text/event-stream' },
      body: ANSWER.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''),
    });
  });
}

test('AC-011: "Kopieren" under each message, the whole chat as Markdown from ⋯', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await stubAgent(page);
  await open(page, '/ki-agent');
  await tid(page, 'agent-input').fill('Was essen wir heute?');
  await tid(page, 'agent-send').click();
  await expect(tid(page, 'agent-turn-1-text')).toContainText('Mango-Curry');
  const clipboard = () => page.evaluate(() => navigator.clipboard.readText());

  await tid(page, 'agent-turn-0-copy').click();
  await expect.poll(clipboard).toBe('Was essen wir heute?');
  await tid(page, 'agent-turn-1-copy').click();
  // Spec 0193, REQ-012: plain text; the menu below keeps the Markdown.
  await expect.poll(clipboard).toBe('Wie wäre es mit Mango-Curry?');

  await tid(page, 'agent-more').click();
  await tid(page, 'agent-more-markdown').click();
  await expect
    .poll(clipboard)
    .toBe(
      '# Abendessen\n\n## Du\n\nWas essen wir heute?\n\n## Agent\n\nWie wäre es mit **Mango-Curry**?\n',
    );
});
