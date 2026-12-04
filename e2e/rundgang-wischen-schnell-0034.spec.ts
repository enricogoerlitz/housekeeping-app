import type { Page } from '@playwright/test';

import { ACTIVE, contentReady, day, expect, open, test } from './helpers';

// Spec 0034, Nachtrag 04.12.2026 — swiping quickly one after the other: each swipe moves exactly
// one page, and the next swipe counts at once, also while the page before still glides into
// place. Read-only.

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

/** `count` quick swipes to the left, each starting right after the one before lifted. */
async function quickSwipes(page: Page, count: number, x: number, y: number) {
  const cdp = await page.context().newCDPSession(page);
  for (let swipe = 0; swipe < count; swipe += 1) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (const dx of [-8, -20, -40, -70, -110, -150, -190, -230]) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: x + dx, y }],
      });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
}

test('AC-028: six quick swipes on the overview show the sixth day after today', async ({
  page,
}) => {
  await open(page, '/');
  await contentReady(page);
  await quickSwipes(page, 6, 320, 640);
  await expect(page).toHaveURL(new RegExp(`tag=${day(6)}`));
  // And it stays there: no swipe arrives late.
  await page.waitForTimeout(1500);
  await expect(page).toHaveURL(new RegExp(`tag=${day(6)}`));
});

test('AC-029: four quick swipes on a recipe open the fourth recipe after it in the list', async ({
  page,
}) => {
  await open(page, '/rezepte');
  await contentReady(page);
  const links = page.locator(`[data-testid="recipe-list"]${ACTIVE} a[href^="/rezept/"]`);
  await expect(links.nth(4)).toBeAttached();
  const paths = await links.evaluateAll((nodes) =>
    nodes.map((node) => (node.getAttribute('href') ?? '').split('?')[0]),
  );
  const shown = () => new URL(page.url()).pathname;
  await links.first().click();
  await expect.poll(shown).toBe(paths[0]);
  await contentReady(page);
  await quickSwipes(page, 4, 320, 620);
  await expect.poll(shown).toBe(paths[4]);
  await page.waitForTimeout(1500);
  expect(shown()).toBe(paths[4]);
});
