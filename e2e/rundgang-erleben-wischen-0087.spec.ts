import type { Page } from '@playwright/test';

import { contentReady, expect, open, settle, test, tid } from './helpers';

// Spec 0087 — in "Erleben" the search and filter row belongs to its view: it slides with the list
// while the finger swipes, the neighbour beside it shows its own row, and nothing jumps once the
// swipe lands. Read-only; the feel of the gesture is checked on the iPhone.

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

/** A finger on (x, y) that moves sideways along `path` and stays down until `release`. */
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

/** Starts writing down, every frame, where the search fields with this test id stand. */
async function recordSearch(page: Page, id: string) {
  await page.evaluate((testId) => {
    const frames: { x: number; y: number }[][] = [];
    (window as unknown as { __searchFrames: typeof frames }).__searchFrames = frames;
    const loop = () => {
      frames.push(
        [...document.querySelectorAll(`[data-testid="${testId}"]`)]
          // Spec 0169, AC-017: the neighbour beside the swipe is an inert picture, still drawn.
          .filter((node) => {
            const hidden = node.closest('[inert]');
            return !hidden || /^tab-swipe-preview/.test(hidden.getAttribute('data-testid') ?? '');
          })
          .map((node) => node.getBoundingClientRect())
          .filter((rect) => rect.width > 0 && rect.height > 0)
          .map((rect) => ({ x: Math.round(rect.x), y: Math.round(rect.y) })),
      );
      if (frames.length < 600) requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }, id);
  return () =>
    page.evaluate(
      () => (window as unknown as { __searchFrames: { x: number; y: number }[][] }).__searchFrames,
    );
}

test.describe('REQ-001: the row belongs to its view', () => {
  test('AC-001: held half way, the restaurants stand beside the recipes with their own search field', async ({
    page,
  }) => {
    await open(page, '/erleben');
    await contentReady(page);
    const before = await tid(page, 'recipe-search').boundingBox();
    const release = await hold(page, 300, 560, HALF_LEFT);
    const neighbour = tid(page, 'tab-swipe-preview-next');
    await expect(neighbour).toBeVisible();
    const search = neighbour.getByTestId('restaurant-search');
    await expect(search).toBeVisible();
    await expect(search).toHaveAttribute('placeholder', 'Restaurants suchen …');
    // The neighbour's field stands at the height of the recipes' field, right of it.
    const beside = await search.boundingBox();
    expect(Math.abs((beside?.y ?? 0) - (before?.y ?? 0))).toBeLessThanOrEqual(1);
    expect(beside?.x ?? 0).toBeGreaterThan(150);
    // The recipes' field went along with the list.
    const moved = await page.locator('[data-testid="recipe-search"]').first().boundingBox();
    expect(moved?.x ?? 0).toBeLessThan((before?.x ?? 0) - 100);
    await release();
    await expect(page).toHaveURL(/\/erleben\?ansicht=restaurants/);
  });

  test('AC-002: the neighbour shows its search as it was left', async ({ page }) => {
    await open(page, '/erleben?ansicht=restaurants');
    await contentReady(page);
    await tid(page, 'restaurant-search').fill('Pho');
    await tid(page, 'food-switch-recipes').click();
    await expect(page).toHaveURL(/\/erleben(\?(?!.*ansicht=restaurants).*)?$/);
    await contentReady(page);
    const release = await hold(page, 300, 560, HALF_LEFT);
    await expect(tid(page, 'tab-swipe-preview-next').getByTestId('restaurant-search')).toHaveValue(
      'Pho',
    );
    await release();
  });
});

test.describe('REQ-002: nothing jumps on release', () => {
  test('AC-004: the restaurants’ search field stays where the swipe left it, in every frame', async ({
    page,
  }) => {
    await open(page, '/erleben');
    await contentReady(page);
    const release = await hold(page, 300, 560, HALF_LEFT);
    await expect(
      tid(page, 'tab-swipe-preview-next').getByTestId('restaurant-search'),
    ).toBeVisible();
    await settle(page);
    const frames = await recordSearch(page, 'restaurant-search');
    await release();
    await expect(page).toHaveURL(/\/erleben\?ansicht=restaurants/);
    await expect(page.locator('[data-testid^="tab-swipe-preview"]')).toHaveCount(0);
    await page.waitForTimeout(600);
    const seen = await frames();
    const end = seen[seen.length - 1]?.[0];
    expect(end).toBeDefined();
    // In no frame is the field gone, and it never stands higher or lower than at the end.
    for (const frame of seen) {
      expect(frame.length).toBeGreaterThan(0);
      for (const place of frame) expect(Math.abs(place.y - end!.y)).toBeLessThanOrEqual(1);
    }
    // Once the glide brought it to its place, it stays there (no jump when the page swaps).
    const landed = seen.findIndex((frame) =>
      frame.some((place) => Math.abs(place.x - end!.x) <= 1),
    );
    expect(landed).toBeGreaterThanOrEqual(0);
    for (const frame of seen.slice(landed)) {
      expect(frame.some((place) => Math.abs(place.x - end!.x) <= 1)).toBe(true);
    }
  });

  test('AC-005: released short, the recipes’ search field springs back to its place', async ({
    page,
  }) => {
    await open(page, '/erleben');
    await contentReady(page);
    const before = await tid(page, 'recipe-search').boundingBox();
    const release = await hold(page, 300, 560, [-6, -14, -24, -36]);
    await expect(tid(page, 'tab-swipe-preview-next')).toBeVisible();
    await release();
    await expect(page.locator('[data-testid^="tab-swipe-preview"]')).toHaveCount(0);
    await expect(page).toHaveURL(/\/erleben$/);
    expect(await tid(page, 'recipe-search').boundingBox()).toEqual(before);
  });
});
