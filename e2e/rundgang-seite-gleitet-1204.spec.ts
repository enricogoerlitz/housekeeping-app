import type { Page } from '@playwright/test';

import { expect, nav, open, settle, test, tid } from './helpers';

// Spec 0034, Nachtrag 04.12.2026 (AC-027): a page outside the tab bar ("Verwalten", the agent)
// slides in over the page it was opened from. Enrico saw the shopping list flash behind it on his
// iPhone: every tab opened before stays laid out, and during the slide the one later in the tab
// order showed instead of the page left behind.

/** The head of the shopping list: on screen whenever its page is. */
const LIST = '[data-testid="list-headline"]';
/** The Übersicht, the page the others are opened from here. */
const OVERVIEW = '[data-testid="today-screen"]';

interface Frames {
  count: number;
  /** Frames in which the selector's element was painted inside the window. */
  shown: Record<string, number>;
}

/**
 * Records, on every animation frame, which of `selectors` are painted inside the window: laid
 * out, not hidden, not fully transparent and overlapping the window. Runs until `stop` is called.
 */
async function watchFrames(page: Page, selectors: string[]): Promise<void> {
  await page.evaluate((watched) => {
    const painted = (element: Element): boolean => {
      const box = element.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) return false;
      if (box.right <= 0 || box.left >= innerWidth || box.bottom <= 0 || box.top >= innerHeight)
        return false;
      for (let node: Element | null = element; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
        if (Number(style.opacity) === 0) return false;
      }
      return true;
    };
    const frames = { count: 0, shown: Object.fromEntries(watched.map((s) => [s, 0])) };
    const state = window as unknown as { __frames: Frames; __stopFrames: boolean };
    state.__frames = frames;
    state.__stopFrames = false;
    const tick = () => {
      if (state.__stopFrames) return;
      frames.count += 1;
      for (const selector of watched) {
        if ([...document.querySelectorAll(selector)].some(painted))
          frames.shown[selector] = (frames.shown[selector] ?? 0) + 1;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, selectors);
}

async function stopFrames(page: Page): Promise<Frames> {
  return page.evaluate(() => {
    const state = window as unknown as { __frames: Frames; __stopFrames: boolean };
    state.__stopFrames = true;
    return state.__frames;
  });
}

/** Signed in on the Übersicht with the shopping list opened once before (as on a used phone). */
async function overviewAfterList(page: Page): Promise<void> {
  await open(page, '/');
  await nav(page, 'liste');
  await expect(page.locator(LIST).first()).toBeVisible();
  await nav(page, 'index');
  await expect(tid(page, 'today-screen')).toBeVisible();
  // Past the instant switch of the tabs.
  await page.waitForTimeout(400);
}

test.describe('on a touch phone', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    screen: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test('AC-027: ⊞ → "Verwalten" slides in over the Übersicht, the list never shows', async ({
    page,
  }) => {
    await overviewAfterList(page);
    await watchFrames(page, [LIST, OVERVIEW]);
    await tid(page, 'header-manage').click();
    await expect(tid(page, 'manage-screen')).toBeVisible();
    await page.waitForTimeout(500);
    const frames = await stopFrames(page);
    expect(frames.count).toBeGreaterThan(10);
    expect(frames.shown[LIST]).toBe(0);
    // The page left behind is the one under the sliding page.
    expect(frames.shown[OVERVIEW]).toBeGreaterThan(0);

    // "‹ Übersicht" leads back without the list either.
    await watchFrames(page, [LIST]);
    await tid(page, 'back').click();
    await expect(tid(page, 'today-screen')).toBeVisible();
    await page.waitForTimeout(500);
    expect((await stopFrames(page)).shown[LIST]).toBe(0);
  });

  test('AC-027: "Verwalten" → "AI Agent" slides in, the list never shows', async ({ page }) => {
    await overviewAfterList(page);
    await tid(page, 'header-manage').click();
    await expect(tid(page, 'manage-screen')).toBeVisible();
    await settle(page);
    await page.waitForTimeout(400);
    await watchFrames(page, [LIST]);
    await tid(page, 'manage-entry-agent').click();
    await expect(tid(page, 'agent-screen')).toBeVisible();
    await page.waitForTimeout(500);
    const frames = await stopFrames(page);
    expect(frames.count).toBeGreaterThan(10);
    expect(frames.shown[LIST]).toBe(0);
    await expect(page).toHaveURL(/\/ki-agent/);
  });

  test('AC-027: in "AI First" the agent tab slides the agent over the Übersicht, the list never shows', async ({
    page,
  }) => {
    // The view is per person and shared by every test on this database: this page only sees
    // "AI First" (the reply of the pull), the stored view stays "Standard".
    await page.route('**/rest/v1/rpc/sync_pull', async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace(
        /"app_view"\s*:\s*"normal"/g,
        '"app_view": "ai_first"',
      );
      await route.fulfill({ response, body });
    });
    await overviewAfterList(page);
    await expect(tid(page, 'tab-agent')).toBeVisible();
    await watchFrames(page, [LIST, OVERVIEW]);
    await tid(page, 'tab-agent').click();
    await expect(tid(page, 'agent-screen')).toBeVisible();
    await page.waitForTimeout(500);
    const frames = await stopFrames(page);
    expect(frames.count).toBeGreaterThan(10);
    expect(frames.shown[LIST]).toBe(0);
    expect(frames.shown[OVERVIEW]).toBeGreaterThan(0);
  });
});
