import type { Page } from '@playwright/test';

import { contentReady, day, expect, open, settle, test, tid } from './helpers';

// Spec 0034, Nachtrag 04.12.2026 (REQ-014) — the Tagesleiste of the overview swipes by seven days
// like ‹ ›, with the neighbouring seven days beside it while the finger moves it; quick swipes
// each move one step. The day below keeps its own swipe. Read-only.

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

/** The middle of the Tagesleiste, away from the screen's edges. */
async function onStrip(page: Page): Promise<{ x: number; y: number }> {
  await settle(page);
  const box = await tid(page, 'today-week').boundingBox();
  if (!box) throw new Error('no Tagesleiste');
  return { x: 320, y: Math.round(box.y + box.height / 2) };
}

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
    await settle(page);
  };
}

const QUICK = [-8, -20, -40, -70, -110, -150, -190, -230];
const HALF_LEFT = [-6, -14, -30, -60, -100, -140, -170, -195];

test('AC-033: six quick swipes on the Tagesleiste show the day six weeks on', async ({ page }) => {
  await open(page, '/');
  await contentReady(page);
  const { x, y } = await onStrip(page);
  for (let swipe = 0; swipe < 6; swipe += 1) await (await hold(page, x, y, QUICK))();
  await expect(page).toHaveURL(new RegExp(`tag=${day(42)}`));
  await page.waitForTimeout(1500);
  await expect(page).toHaveURL(new RegExp(`tag=${day(42)}`));
});

test('AC-034: held half way, the next seven days stand beside the Tagesleiste, the day below stays', async ({
  page,
}) => {
  await open(page, '/');
  await contentReady(page);
  const { x, y } = await onStrip(page);
  const release = await hold(page, x, y, HALF_LEFT);
  const neighbour = page.locator(
    '[data-testid="today-week-swipe"] [data-testid="tab-swipe-preview-next"]',
  );
  await expect(neighbour).toBeVisible();
  await expect(neighbour.getByTestId(`today-week-${day(7)}`)).toBeAttached();
  const box = await neighbour.boundingBox();
  expect(box?.x ?? 0).toBeGreaterThan(100);
  expect(box?.x ?? 0).toBeLessThan(300);
  // Only the Tagesleiste moves: the day below shows no neighbour.
  await expect(page.locator('[data-testid^="tab-swipe-preview"]')).toHaveCount(1);
  await release();
  await expect(page).toHaveURL(new RegExp(`tag=${day(7)}`));
  await expect(page.locator('[data-testid^="tab-swipe-preview"]')).toHaveCount(0);
});
