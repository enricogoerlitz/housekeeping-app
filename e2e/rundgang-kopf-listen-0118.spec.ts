import type { Locator, Page } from '@playwright/test';

import { back, expect, nav, open, openManaged, settle, test, tid } from './helpers';

// Spec 0118 — "Runde 5: Kopf, Leisten, Listen, Start": on the phone nothing of the header stays
// half under the bar once the scrolling rests, never under a resting finger, and a list opened
// again at its remembered place shows its small title. Read-only.

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

/** The scroll area around `inside` on the shown page, kept for `scrollTop` and `scrollTo`. */
async function scroller(inside: Locator): Promise<void> {
  await inside.evaluate((element) => {
    for (let node: HTMLElement | null = element as HTMLElement; node; node = node.parentElement) {
      const { overflowY } = getComputedStyle(node);
      if (
        (overflowY === 'auto' || overflowY === 'scroll') &&
        node.scrollHeight > node.clientHeight
      ) {
        (window as unknown as { pageScroller: Element }).pageScroller = node;
        return;
      }
    }
    throw new Error('no scroll area');
  });
}

const scrollTop = (page: Page) =>
  page.evaluate(() => (window as unknown as { pageScroller: Element }).pageScroller.scrollTop);

async function scrollTo(page: Page, y: number): Promise<void> {
  await page.evaluate((top) => {
    (window as unknown as { pageScroller: Element }).pageScroller.scrollTop = top;
  }, y);
  await settle(page);
}

/** The overview's own day block, not the neighbour drawn beside it. */
const pageMeals = (page: Page) =>
  page.locator('[data-testid="today-meals"]:not([data-testid^="tab-swipe-preview"] *)').first();

async function centre(locator: Locator): Promise<{ x: number; y: number }> {
  const box = await locator.boundingBox();
  if (!box) throw new Error('not laid out');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** A finger on `at`, moved by `dy` in steps; it stays down until the returned lift. */
async function fingerDown(page: Page, at: { x: number; y: number }, dy: number) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
  for (let step = 1; step <= 8; step += 1) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: at.x, y: at.y + (dy * step) / 8 }],
    });
    await page.waitForTimeout(16);
  }
  return async () => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  };
}

/** Whether the small title of the header `base` shows in the bar. */
const compactShown = (scope: Locator, base: string) =>
  scope
    .getByTestId(`${base}-compact`)
    .evaluate((node) => getComputedStyle(node.parentElement as Element).opacity);

test.describe('REQ-001: no big title stays half under the bar', () => {
  test('AC-001: the big date left 20 pt under the bar goes under it, the small one shows', async ({
    page,
  }) => {
    await open(page, '/');
    await scroller(pageMeals(page));
    await scrollTo(page, 20);
    await page.waitForTimeout(1200);
    expect(await scrollTop(page)).toBeGreaterThan(30);
    await expect.poll(() => compactShown(page.locator('body'), 'today-header')).toBe('1');
  });
});

test.describe('REQ-003: a short list springs back', () => {
  // Small enough that the restaurants of the shared database always scroll; resized below.
  test.use({ viewport: { width: 390, height: 480 } });
  test('AC-005: Restaurants scrolled 20 pt springs back to its top, search whole in sight', async ({
    page,
  }) => {
    await open(page, '/erleben');
    await tid(page, 'food-switch-restaurants').click();
    await settle(page);
    await scroller(page.getByText(/^\d+ Restaurants$/));
    // As on the iPhone 17e with five restaurants: the list is only 60 pt longer than the window,
    // less than the toolbar it hides; whatever the household holds today.
    const end = () =>
      page.evaluate(() => {
        const area = (window as unknown as { pageScroller: Element }).pageScroller;
        return area.scrollHeight - area.clientHeight;
      });
    const size = page.viewportSize() ?? { width: 390, height: 844 };
    await page.setViewportSize({ width: size.width, height: size.height + (await end()) - 60 });
    await settle(page);
    expect(await end()).toBeGreaterThan(40);
    expect(await end()).toBeLessThan(100);
    await scrollTo(page, 20);
    await page.waitForTimeout(1200);
    expect(await scrollTop(page)).toBe(0);
  });
});

test.describe('REQ-004: never under a resting finger', () => {
  test('AC-006: dragged up on the Tagesleiste and held, nothing settles; lifted, the page settles', async ({
    page,
  }) => {
    await open(page, '/');
    await scroller(pageMeals(page));
    const strip = page.locator('[data-testid="today-week-swipe"]').first();
    const lift = await fingerDown(page, await centre(strip), -30);
    const held = await scrollTop(page);
    expect(held).toBeGreaterThan(10);
    await page.waitForTimeout(800);
    expect(await scrollTop(page)).toBe(held);
    await lift();
    await page.waitForTimeout(1200);
    expect(await scrollTop(page)).not.toBe(held);
  });
});

test.describe('REQ-005: a list opened again at its place', () => {
  test('AC-007: „Artikel“ opened again shows the small title, the big one lies under the bar', async ({
    page,
  }) => {
    await open(page, '/');
    await openManaged(page, 'articles');
    const screen = tid(page, 'articles-screen');
    await expect(screen).toBeVisible();
    await scroller(tid(page, 'articles-list'));
    await scrollTo(page, 600);
    await page.waitForTimeout(400);
    await back(page);
    await openManaged(page, 'articles');
    await expect(screen).toBeVisible();
    await page.waitForTimeout(800);
    await expect.poll(() => compactShown(screen, 'articles-title')).toBe('1');
    const big = await screen.getByTestId('articles-title-big').boundingBox();
    const bar = await screen.getByTestId('articles-title-bar').boundingBox();
    expect((big?.y ?? 0) + (big?.height ?? 0)).toBeLessThanOrEqual(
      (bar?.y ?? 0) + (bar?.height ?? 0) + 1,
    );
  });
});

test.describe('REQ-006: the tab bar leaves with the list', () => {
  test('AC-008: opening „Einkaufen“, the field „Was fehlt?“ of the list stays where it is', async ({
    page,
  }) => {
    await open(page, '/');
    await nav(page, 'liste');
    const field = page.getByPlaceholder(/Was fehlt/).first();
    const before = (await field.boundingBox())?.y ?? 0;
    expect(before).toBeGreaterThan(0);
    await tid(page, 'start-shopping').click();
    // The first frames of the slide: the list beneath keeps its place.
    await settle(page);
    const during = await field.evaluate((node) => node.getBoundingClientRect().y);
    expect(during).toBeCloseTo(before, 0);
  });
});

/** What a start shows in each animation frame, recorded from the first script of the page on. */
type StartFrame = { boot: boolean; leaving: boolean; own: boolean; ownText: boolean; app: boolean };

async function recordStart(page: Page): Promise<void> {
  // A phone starts slower than this machine: the steps of the start become frames of their own.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  await page.addInitScript(() => {
    const frames: StartFrame[] = [];
    (window as unknown as { startFrames: StartFrame[] }).startFrames = frames;
    const look = () => {
      const boot = document.getElementById('boot-splash');
      const own = document.querySelector('[data-testid="auth-splash"]');
      frames.push({
        boot: boot !== null,
        leaving: boot?.classList.contains('boot-leave') === true,
        own: own !== null,
        ownText: (own?.textContent ?? '').trim() !== '',
        app: document.querySelector('[data-testid="today-screen"]') !== null,
      });
      if (frames.length < 600) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
}

const startFrames = (page: Page) =>
  page.evaluate(() => (window as unknown as { startFrames: StartFrame[] }).startFrames);

test.describe('REQ-009: one picture from the start to the overview', () => {
  test('AC-009: signed in, the static splash stays until the overview; the own splash never shows its name', async ({
    page,
  }) => {
    await open(page, '/');
    await recordStart(page);
    await page.reload();
    await expect(tid(page, 'today-screen')).toBeVisible();
    await expect(page.locator('#boot-splash')).toHaveCount(0);
    const frames = await startFrames(page);
    expect(frames.some((frame) => frame.own && frame.ownText)).toBe(false);
    // From the first frame on, either the static splash or the overview stands.
    expect(frames.every((frame) => frame.boot || frame.app)).toBe(true);
  });

  test('AC-010: the static splash fades out over the overview instead of a hard cut', async ({
    page,
  }) => {
    await open(page, '/');
    await recordStart(page);
    await page.reload();
    await expect(page.locator('#boot-splash')).toHaveCount(0);
    const frames = await startFrames(page);
    // The overview stands beneath while the splash still covers it, and then it leaves (its
    // opacity glides on the compositor, so the frames sampled here do not show every step).
    expect(frames.some((frame) => frame.app && frame.boot && !frame.leaving)).toBe(true);
    expect(frames.some((frame) => frame.app && frame.leaving)).toBe(true);
  });

  test('AC-011: the name and the bar fade in, they never stand in the first frames', async ({
    page,
    allowConsoleError,
  }) => {
    allowConsoleError(/Failed to load resource|ERR_|aborted/i);
    await page.route('**/_expo/static/js/web/entry-*.js', () => new Promise(() => undefined));
    await page.addInitScript(() => {
      const seen: number[] = [];
      (window as unknown as { nameOpacity: number[] }).nameOpacity = seen;
      const look = () => {
        const name = document.querySelector('#boot-splash > div');
        if (name) seen.push(Number(getComputedStyle(name).opacity));
        if (seen.length < 120) requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await page.goto('/', { waitUntil: 'commit' });
    const seen = () =>
      page.evaluate(() => (window as unknown as { nameOpacity: number[] }).nameOpacity);
    await expect.poll(async () => (await seen()).at(-1)).toBe(1);
    expect((await seen())[0]).toBe(0);
    // AC-010: its leave is a fade, not a cut.
    const splash = page.locator('#boot-splash');
    expect(await splash.evaluate((node) => getComputedStyle(node).transitionDuration)).toBe('0.2s');
  });
});
