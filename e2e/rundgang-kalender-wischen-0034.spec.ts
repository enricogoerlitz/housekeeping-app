import type { Page } from '@playwright/test';

import { periodStart, shiftPeriod, type CalendarView } from '@housekeeping/core';

import { TODAY, contentReady, expect, open, settle, test, tid } from './helpers';

// Spec 0034, Nachtrag 04.12.2026 (REQ-013) — paging the calendar by swiping on the phone: the
// neighbouring week, month or year stands beside the grid while the finger moves it, and quick
// swipes one after the other each move one period. Read-only.

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

const SLUGS: Record<CalendarView, string> = { week: 'woche', month: 'monat', year: 'jahr' };

/** The period `steps` away from today's, as the address names it. */
const periodAhead = (view: CalendarView, steps: number) =>
  shiftPeriod(view, periodStart(view, TODAY), steps);

/** The view stays: the week is the default and stands in the address without `ansicht`. */
async function expectView(page: Page, view: CalendarView) {
  if (view === 'week') await expect(page).not.toHaveURL(/ansicht=(monat|jahr)/);
  else await expect(page).toHaveURL(new RegExp(`ansicht=${SLUGS[view]}`));
}

/** A point in the visible part of the swiping grid, away from the screen's edges. */
async function inGrid(page: Page): Promise<{ x: number; y: number }> {
  await settle(page);
  const box = await tid(page, 'calendar-swipe').boundingBox();
  if (!box) throw new Error('no calendar grid');
  const top = Math.max(box.y, 260);
  const bottom = Math.min(box.y + box.height, 800);
  expect(bottom - top).toBeGreaterThan(60);
  return { x: 320, y: Math.round((top + bottom) / 2) };
}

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

/** A finger on (x, y) that moves along `path` and stays down until the returned call. */
async function hold(page: Page, x: number, y: number, path: { dx: number; dy: number }[]) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (const { dx, dy } of path) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: x + dx, y: y + dy }],
    });
  }
  return async () => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await settle(page);
  };
}

const HALF_LEFT = [-6, -14, -30, -60, -100, -140, -170, -195].map((dx) => ({ dx, dy: 0 }));

for (const view of ['week', 'month', 'year'] as const) {
  test(`AC-030: six quick swipes in the ${view} grid show the sixth ${view} after it`, async ({
    page,
  }) => {
    await open(page, `/kalender?ansicht=${SLUGS[view]}`);
    await contentReady(page);
    const { x, y } = await inGrid(page);
    await quickSwipes(page, 6, x, y);
    const target = new RegExp(`tag=${periodAhead(view, 6)}`);
    await expect(page).toHaveURL(target);
    // And it stays there, in the same view: no swipe arrives late, none changed the view.
    await page.waitForTimeout(1500);
    await expect(page).toHaveURL(target);
    await expectView(page, view);
  });
}

// The neighbour period beside the grid, by a day only it shows.
const NEIGHBOUR_DAY: Record<CalendarView, string> = {
  week: `day-block-${periodAhead('week', 1)}`,
  month: `month-day-${periodAhead('month', 1).slice(0, 8)}15`,
  year: `year-day-${periodAhead('year', 1).slice(0, 4)}-06-15`,
};

for (const view of ['week', 'month', 'year'] as const) {
  test(`AC-031: held half way in the ${view} grid, the next ${view} stands beside it`, async ({
    page,
  }) => {
    await open(page, `/kalender?ansicht=${SLUGS[view]}`);
    await contentReady(page);
    const { x, y } = await inGrid(page);
    const release = await hold(page, x, y, HALF_LEFT);
    const neighbour = page.locator(
      '[data-testid="calendar-swipe"] [data-testid="tab-swipe-preview-next"]',
    );
    await expect(neighbour).toBeVisible();
    await expect(neighbour.getByTestId(NEIGHBOUR_DAY[view])).toBeAttached();
    const box = await neighbour.boundingBox();
    // Its left edge lies inside the screen, about half way.
    expect(box?.x ?? 0).toBeGreaterThan(100);
    expect(box?.x ?? 0).toBeLessThan(300);
    await release();
    await expect(page).toHaveURL(new RegExp(`tag=${periodAhead(view, 1)}`));
    await expectView(page, view);
    await expect(page.locator('[data-testid^="tab-swipe-preview"]')).toHaveCount(0);
  });
}

test('AC-032: a vertical move in the week grid scrolls the page, the week stays', async ({
  page,
}) => {
  await open(page, '/kalender?ansicht=woche');
  await contentReady(page);
  const { x, y } = await inGrid(page);
  const url = page.url();
  const before = await tid(page, 'week-list').boundingBox();
  // The week opens at today: on a Sunday the page is already at its end and only scrolls back.
  const atEnd = await tid(page, 'week-list').evaluate((element) => {
    let area = element.parentElement;
    while (area && !/(auto|scroll)/.test(getComputedStyle(area).overflowY)) {
      area = area.parentElement;
    }
    return !area || area.scrollTop + area.clientHeight >= area.scrollHeight - 40;
  });
  const sign = atEnd ? 1 : -1;
  const move = [8, 20, 40, 70, 110, 150].map((dy, index) => ({ dx: -index, dy: sign * dy }));
  const release = await hold(page, x, y, move);
  await release();
  await expect
    .poll(async () => (await tid(page, 'week-list').boundingBox())?.y)
    .not.toBe(before?.y);
  await page.waitForTimeout(600);
  expect(page.url()).toBe(url);
  await expect(page.locator('[data-testid^="tab-swipe-preview"]')).toHaveCount(0);
});
