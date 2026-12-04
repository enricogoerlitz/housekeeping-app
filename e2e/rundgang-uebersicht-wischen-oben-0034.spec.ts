import type { Locator, Page } from '@playwright/test';

import { contentReady, day, expect, open, settle, test, tid } from './helpers';

// Spec 0034, Nachtrag 04.12.2026 (REQ-015) — scrolled down on the overview, a swipe to the next
// (or previous) day shows that day from its top while the finger moves it, and the page then
// stands there: no jump, no frame at the old scroll position. Read-only.

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

/** A finger on (x, y) that moves sideways along `path` and stays down until the returned call. */
async function hold(page: Page, x: number, y: number, path: number[]) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (const dx of path) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: x + dx, y }],
    });
  }
  return async () => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
}

const HALF_LEFT = [-6, -14, -30, -60, -100, -140, -170, -195];
const HALF_RIGHT = HALF_LEFT.map((dx) => -dx);

/** The scroll area around `node`: its nearest ancestor that scrolls vertically. */
function scrollerOf(node: Locator): Promise<number> {
  return node.evaluate((element) => {
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      const { overflowY } = getComputedStyle(parent);
      if (overflowY === 'auto' || overflowY === 'scroll') return parent.scrollTop;
    }
    return -1;
  });
}

/** The day's own planned block on the page, not the one in a neighbour beside it. */
const pageMeals = (page: Page) =>
  page.locator('[data-testid="today-meals"]:not([data-testid^="tab-swipe-preview"] *)');

/** Scrolls the overview down by `by` and returns where it stands. */
async function scrollDown(page: Page, by: number): Promise<number> {
  await pageMeals(page).evaluate((element, distance) => {
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      const { overflowY } = getComputedStyle(parent);
      if (overflowY === 'auto' || overflowY === 'scroll') {
        parent.scrollTop = distance;
        return;
      }
    }
  }, by);
  await settle(page);
  return scrollerOf(pageMeals(page));
}

/**
 * From now on, every frame notes the shown day (address) and how far the page stands scrolled,
 * until the returned call hands the frames back.
 */
async function recordFrames(page: Page): Promise<() => Promise<{ search: string; top: number }[]>> {
  await page.evaluate(() => {
    const frames: { search: string; top: number }[] = [];
    const store = window as unknown as { __frames?: typeof frames; __recording?: boolean };
    store.__frames = frames;
    store.__recording = true;
    const tick = () => {
      if (!store.__recording) return;
      const meals = document.querySelectorAll('[data-testid="today-meals"]');
      for (const node of meals) {
        if (node.closest('[data-testid^="tab-swipe-preview"]')) continue;
        for (let parent = node.parentElement; parent; parent = parent.parentElement) {
          const { overflowY } = getComputedStyle(parent);
          if (overflowY === 'auto' || overflowY === 'scroll') {
            frames.push({ search: location.search, top: parent.scrollTop });
            break;
          }
        }
        break;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  return () =>
    page.evaluate(() => {
      const store = window as unknown as {
        __frames?: { search: string; top: number }[];
        __recording?: boolean;
      };
      store.__recording = false;
      return store.__frames ?? [];
    });
}

/**
 * Scrolled down, a half swipe that holds: the neighbour stands beside the day from its top; on
 * release the page shows that day where the neighbour showed it, from the first frame on.
 */
async function swipeScrolled(page: Page, path: number[], side: 'next' | 'prev', to: string) {
  expect(await scrollDown(page, 600)).toBeGreaterThan(100);
  const release = await hold(page, side === 'next' ? 300 : 90, 520, path);
  const neighbour = tid(page, `tab-swipe-preview-${side}`);
  await expect(neighbour).toBeVisible();
  const previewMeals = neighbour.getByTestId('today-meals');
  await expect(previewMeals).toBeAttached();
  // The neighbour is drawn from its top.
  expect(await scrollerOf(previewMeals)).toBe(0);
  const besideY = (await previewMeals.boundingBox())?.y ?? NaN;

  const frames = await recordFrames(page);
  await release();
  await expect(page).toHaveURL(new RegExp(to));
  await page.waitForTimeout(600);
  const seen = await frames();
  await expect(page.locator('[data-testid^="tab-swipe-preview"]')).toHaveCount(0);

  // Every frame of the new day stands at the top: none at the old scroll position.
  const arrived = seen.filter((frame) => new RegExp(to).test(frame.search));
  expect(arrived.length).toBeGreaterThan(0);
  expect(Math.max(...arrived.map((frame) => frame.top))).toBe(0);
  // The day stands where it stood beside the content: nothing jumps.
  expect(await scrollerOf(pageMeals(page))).toBe(0);
  const landedY = (await pageMeals(page).boundingBox())?.y ?? NaN;
  expect(Math.abs(landedY - besideY)).toBeLessThanOrEqual(1);
}

test.describe('REQ-015: a swiped day starts at its top', () => {
  test('AC-035: scrolled down, the next day slides in from its top and stays there', async ({
    page,
  }) => {
    await open(page, '/');
    await contentReady(page);
    await swipeScrolled(page, HALF_LEFT, 'next', `tag=${day(1)}`);
  });

  test('AC-036: scrolled down on the next day, swiping back shows today from its top', async ({
    page,
  }) => {
    await open(page, `/?tag=${day(1)}`);
    await contentReady(page);
    await swipeScrolled(page, HALF_RIGHT, 'prev', '^(?!.*tag=)');
  });
});
