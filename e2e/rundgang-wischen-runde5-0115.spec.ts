import type { Page } from '@playwright/test';

import { addDays, isoWeekday, startOfWeek } from '@housekeeping/core';

import { TODAY, contentReady, expect, open, settle, test, tid } from './helpers';

// Spec 0115 — round 5, swiping on the phone: what stands beside a swipe stands as it will once it
// arrived, and coming back finds the place it left. Read-only.

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

const ACTIVE = ':not([inert] *)';
const BESIDE = '[data-testid="tab-swipe-preview-next"]';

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
const QUICK_LEFT = [-8, -20, -40, -70, -110, -150, -190, -230];
const QUICK_RIGHT = QUICK_LEFT.map((dx) => -dx);

/** Waits the given number of frames. */
async function frames(page: Page, count: number) {
  await page.evaluate(
    (left) =>
      new Promise<void>((resolve) => {
        const next = (n: number) => (n <= 0 ? resolve() : requestAnimationFrame(() => next(n - 1)));
        next(left);
      }),
    count,
  );
}

/**
 * Writes down every frame the top of the element `selector` (with `text` in it) beside the swipe
 * and outside it, until the returned call stops and reads.
 */
async function recordTops(page: Page, selector: string, text = '') {
  await page.evaluate(
    ([sel, words]) => {
      const store = window as unknown as {
        __tops: { beside: number | null; own: number | null }[];
        __on: boolean;
      };
      store.__tops = [];
      store.__on = true;
      const top = (beside: boolean) => {
        const node = [...document.querySelectorAll(sel)].find(
          (element) =>
            // Spec 0169, AC-017: the picture beside the swipe is inert, but drawn.
            (beside || !element.closest('[inert]')) &&
            (element.textContent ?? '').includes(words) &&
            !!element.closest('[data-testid^="tab-swipe-preview"]') === beside,
        );
        return node ? node.getBoundingClientRect().top : null;
      };
      const loop = () => {
        store.__tops.push({ beside: top(true), own: top(false) });
        if (store.__on && store.__tops.length < 600) requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    },
    [selector, text] as const,
  );
  return () =>
    page.evaluate(() => {
      const store = window as unknown as {
        __tops: { beside: number | null; own: number | null }[];
        __on: boolean;
      };
      store.__on = false;
      return store.__tops;
    });
}

/**
 * The tops the element showed beside the swipe until it arrived, and every top once it arrived (the
 * picture beside it may stay a frame longer, out of sight).
 */
function tops(shots: { beside: number | null; own: number | null }[]) {
  const first = shots.findIndex((shot) => shot.own !== null);
  const beside = shots
    .slice(0, first < 0 ? shots.length : first)
    .flatMap((shot) => (shot.beside === null ? [] : [shot.beside]));
  const arrived = shots.flatMap((shot) => (shot.own === null ? [] : [shot.own]));
  return { beside, arrived };
}

/** The scroll offset of the scroll area around the element with the test id. */
const scrollOf = (page: Page, testId: string) =>
  page
    .locator(`[data-testid="${testId}"]${ACTIVE}`)
    .first()
    .evaluate((node) => {
      for (let at = node.parentElement; at; at = at.parentElement) {
        const { overflowY } = getComputedStyle(at);
        if (overflowY === 'auto' || overflowY === 'scroll') return at.scrollTop;
      }
      return 0;
    });

const thisMonday = startOfWeek(TODAY);
const nextMonday = addDays(thisMonday, 7);

test.describe('REQ-002 (R-05): the neighbouring week beside the grid', () => {
  test.skip(isoWeekday(TODAY) === 1, 'on a Monday the week opens at its top');

  test('AC-003: each day head stands at the top of its day', async ({ page }) => {
    await open(page, '/kalender');
    await contentReady(page);
    await settle(page);
    const release = await hold(page, 320, 560, HALF_LEFT);
    await frames(page, 10);
    const offsets = await page
      .locator(`${BESIDE} [data-testid^="day-block-"]`)
      .evaluateAll((blocks) =>
        blocks.map(
          (block) =>
            (block.firstElementChild as HTMLElement).getBoundingClientRect().top -
            block.getBoundingClientRect().top,
        ),
      );
    await release();
    expect(offsets.length).toBe(7);
    // Only the block's padding above its head.
    for (const offset of offsets) expect(offset).toBeLessThanOrEqual(12);
  });

  test('AC-004: Monday stands where it stood beside the grid once it arrived', async ({ page }) => {
    await open(page, '/kalender');
    await contentReady(page);
    await settle(page);
    // Monday's head: beside the grid it must stand where it stands once the week arrived.
    const read = await recordTops(page, `[data-testid="day-${nextMonday}"]`);
    const release = await hold(page, 320, 560, HALF_LEFT);
    await frames(page, 6);
    await release();
    await expect(page).toHaveURL(new RegExp(`tag=${nextMonday}`));
    await frames(page, 60);
    const { beside, arrived } = tops(await read());
    expect(beside.length).toBeGreaterThan(0);
    expect(arrived.length).toBeGreaterThan(0);
    const place = beside[beside.length - 1] as number;
    for (const top of arrived) expect(Math.abs(top - place)).toBeLessThanOrEqual(2);
  });
});

test.describe('REQ-003 (R-06): the whole year swipes', () => {
  test('AC-005: in the grid the year’s trips glide along, the next year’s stand beside', async ({
    page,
  }) => {
    await open(page, '/kalender?ansicht=jahr');
    await contentReady(page);
    await settle(page);
    const year = Number(TODAY.slice(0, 4));
    const trips = page.locator(`[data-testid="year-trips"]${ACTIVE}`).first();
    const before = await trips.boundingBox();
    const month = await tid(page, `year-month-${Number(TODAY.slice(5, 7))}`).boundingBox();
    if (!before || !month) throw new Error('no year');
    const release = await hold(page, 320, Math.round(month.y + month.height / 2), HALF_LEFT);
    await frames(page, 10);
    const moved = await page
      .locator(`[data-testid="year-trips"]:not(${BESIDE} *)${ACTIVE}`)
      .first()
      .boundingBox();
    await expect(page.locator(`${BESIDE} [data-testid="year-trips"]`)).toContainText(
      `Urlaub & Reisen ${year + 1}`,
    );
    await release();
    expect((moved?.x ?? 0) - before.x).toBeLessThan(-100);
  });

  test('AC-006: on the trips the neighbour is the same year, no whole calendar', async ({
    page,
  }) => {
    await open(page, '/kalender?ansicht=jahr');
    await contentReady(page);
    await settle(page);
    // Early in the year the page stands at its top, with the trips below the screen.
    const section = page.locator(`[data-testid="year-trips"]${ACTIVE}`).first();
    await section.evaluate((node) => node.scrollIntoView({ block: 'center' }));
    await frames(page, 4);
    const trips = await section.boundingBox();
    if (!trips) throw new Error('no trips');
    const y = Math.min(780, Math.round(trips.y + 20));
    const release = await hold(page, 320, y, HALF_LEFT);
    await frames(page, 10);
    // The year's own swipe area takes it, with the year beside it, as in the grid.
    await expect(page.locator(`[data-testid="calendar-swipe"] ${BESIDE}`)).toHaveCount(1);
    await expect(page.locator(`${BESIDE} [data-testid="year-trips"]`)).toHaveCount(1);
    await release();
  });

  test('AC-007: below the grid the next year shows beside it, and stays so once it arrived', async ({
    page,
  }) => {
    await open(page, '/kalender?ansicht=jahr');
    await contentReady(page);
    await settle(page);
    const month = await tid(page, `year-month-${Number(TODAY.slice(5, 7))}`).boundingBox();
    const trips = await page.locator(`[data-testid="year-trips"]${ACTIVE}`).first().boundingBox();
    if (!month || !trips) throw new Error('no year');
    const next = Number(TODAY.slice(0, 4)) + 1;
    // Where „Urlaub & Reisen“ stood: the month that shows there, beside the swipe or not. The
    // picture beside takes no touch (no `elementFromPoint`); a month cut off by an area around it
    // does not show.
    const y = Math.min(800, Math.round(trips.y + 10));
    const shownAt = (x: number, beside: boolean) =>
      page.evaluate(
        ([px, py, inPreview]) => {
          const inside = (rect: DOMRect) =>
            px >= rect.left && px <= rect.right && py >= rect.top && py <= rect.bottom;
          const clipped = (node: Element) => {
            for (let at = node.parentElement; at; at = at.parentElement) {
              const style = getComputedStyle(at);
              const cuts = (value: string) => value === 'clip' || value === 'hidden';
              const rect = at.getBoundingClientRect();
              if (cuts(style.overflowY) && (py < rect.top || py > rect.bottom)) return true;
              if (cuts(style.overflowX) && (px < rect.left || px > rect.right)) return true;
            }
            return false;
          };
          const node = [...document.querySelectorAll('[data-testid^="year-month-"]')].find(
            (element) =>
              /^year-month-\d+$/.test(element.getAttribute('data-testid') ?? '') &&
              // Spec 0169, AC-017: the picture beside the swipe is inert, but drawn.
              (inPreview || !element.closest('[inert]')) &&
              !!element.closest('[data-testid^="tab-swipe-preview"]') === inPreview &&
              inside(element.getBoundingClientRect()) &&
              !clipped(element),
          );
          return node?.getAttribute('data-testid') ?? null;
        },
        [x, y, beside] as const,
      );
    const release = await hold(page, 320, Math.round(month.y + month.height / 2), HALF_LEFT);
    await frames(page, 10);
    const during = await shownAt(300, true);
    await release();
    await expect(page).toHaveURL(new RegExp(`tag=${next}-01-01`));
    await frames(page, 60);
    // The content moved 195 px to the left: that place is now 195 px further left.
    const after = await shownAt(105, false);
    expect(during).not.toBeNull();
    expect(after).toBe(during);
  });
});

test('REQ-004 (R-15), AC-008: the month’s title stays at its height with and without „Heute ›“', async ({
  page,
}) => {
  await open(page, '/kalender?ansicht=monat');
  await contentReady(page);
  await settle(page);
  const title = () => page.locator(`[data-testid="calendar-title"]${ACTIVE}`).first().boundingBox();
  const before = await title();
  await expect(tid(page, 'calendar-today-hint')).toHaveCount(0);
  await (
    await hold(page, 320, 450, QUICK_LEFT)
  )();
  await expect(tid(page, 'calendar-today-hint')).toBeVisible();
  const after = await title();
  expect(Math.abs((after?.y ?? 0) - (before?.y ?? 0))).toBeLessThanOrEqual(1);
});

test.describe('REQ-005 (V-10): „Anstehend“ keeps its place', () => {
  test('AC-009: scrolled down, swiped to „Alle“ and back, it stands where it was', async ({
    page,
  }) => {
    await open(page, '/haushalt');
    await contentReady(page);
    await settle(page);
    const placed = await page
      .locator(`[data-testid="chores-screen"]${ACTIVE}`)
      .first()
      .evaluate((screen) => {
        const scroller = [...screen.querySelectorAll('div')].find((node) => {
          const { overflowY } = getComputedStyle(node);
          return (
            (overflowY === 'auto' || overflowY === 'scroll') &&
            node.scrollHeight > node.clientHeight
          );
        });
        if (!scroller) return 0;
        scroller.scrollTop = scroller.scrollHeight;
        return scroller.scrollTop;
      });
    expect(placed).toBeGreaterThan(50);
    await page.waitForTimeout(500);
    await (
      await hold(page, 320, 450, QUICK_LEFT)
    )();
    await expect(page).toHaveURL(/ansicht=alle/);
    await page.waitForTimeout(500);
    await (
      await hold(page, 60, 450, QUICK_RIGHT)
    )();
    await expect(page).not.toHaveURL(/ansicht=alle/);
    await page.waitForTimeout(500);
    expect(Math.abs((await scrollOf(page, 'chores-points')) - placed)).toBeLessThanOrEqual(2);
  });
});

test('REQ-006 (V-23), AC-011: the neighbouring week shows the same avatars as once it arrived', async ({
  page,
}) => {
  await open(page, '/kalender');
  await contentReady(page);
  await settle(page);
  const release = await hold(page, 320, 560, HALF_LEFT);
  await frames(page, 10);
  const beside = await page.locator(`${BESIDE} [data-testid="week-list"] [role="img"]`).count();
  await release();
  await expect(page).toHaveURL(new RegExp(`tag=${nextMonday}`));
  await frames(page, 30);
  const arrived = await page
    .locator(`[data-testid="week-list"]:not(${BESIDE} *)${ACTIVE} [role="img"]`)
    .count();
  expect(beside).toBe(arrived);
});

test('REQ-007 (V-24), AC-012: the month’s weekday row stands still and once', async ({ page }) => {
  await open(page, '/kalender?ansicht=monat');
  await contentReady(page);
  await settle(page);
  const heads = page.locator(`[data-testid="month-weekday-heads"]${ACTIVE}`);
  const before = await heads.first().boundingBox();
  // On the grid: below it (a month of five weeks, nothing "Vorgemerkt") the whole calendar pages
  // (spec 0106), its weekdays too.
  const grid = await tid(page, 'month-phone').boundingBox();
  if (!grid) throw new Error('no month');
  const release = await hold(page, 320, Math.round(grid.y + grid.height / 2), HALF_LEFT);
  await frames(page, 10);
  const count = await heads.count();
  const during = await heads.first().boundingBox();
  await release();
  expect(count).toBe(1);
  expect(during?.x).toBe(before?.x);
});

test.describe('REQ-008 (V-25): today’s card shows whole', () => {
  test.skip(isoWeekday(TODAY) === 1, 'on a Monday the week opens at its top');

  test('AC-013: today’s block stands as far below „Abende frei“ as Monday at the top', async ({
    page,
  }) => {
    // Sunday is the week's last day: the list cannot scroll it up to the top.
    test.skip(isoWeekday(TODAY) === 7, 'today is the last day of the week');
    await open(page, '/kalender');
    await contentReady(page);
    await settle(page);
    await page.waitForTimeout(500);
    const line = page.locator(`[data-testid="week-menu-line"]${ACTIVE}`).first();
    const gapOf = async (date: string) => {
      const block = await tid(page, `day-block-${date}`).boundingBox();
      const below = await line.boundingBox();
      return (block?.y ?? 0) - ((below?.y ?? 0) + (below?.height ?? 0));
    };
    const today = await gapOf(TODAY);
    expect(await scrollOf(page, `day-block-${TODAY}`)).toBeGreaterThan(0);
    await tid(page, `day-block-${thisMonday}`).evaluate((node) => {
      for (let at = node.parentElement; at; at = at.parentElement) {
        const { overflowY } = getComputedStyle(at);
        if (overflowY === 'auto' || overflowY === 'scroll') at.scrollTop = 0;
      }
    });
    await frames(page, 4);
    const monday = await gapOf(thisMonday);
    expect(Math.abs(today - monday)).toBeLessThanOrEqual(2);
  });
});
