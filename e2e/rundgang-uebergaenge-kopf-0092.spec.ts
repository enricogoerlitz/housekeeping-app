import type { Locator, Page } from '@playwright/test';

import { addDays } from '@housekeeping/core';

import { TODAY, dayBlock, expect, open, settle, test, tid } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0092 — "Übergänge: Kopf, Scrollen, Laden": on the phone the header belongs to the content
// (a drag on it scrolls the page), the toolbar never stays half under the bar, a day tapped while
// scrolled begins at its top, the recipe's heart blurs out with its title coming in, the calendar's
// day heads stay in sight, and signing in never flashes "no household". Read-only.

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

const tomorrow = addDays(TODAY, 1);

/** The scroll area around `inside` on the shown page. */
async function scroller(inside: Locator): Promise<void> {
  await inside.evaluate((element) => {
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      const { overflowY } = getComputedStyle(parent);
      if (overflowY === 'auto' || overflowY === 'scroll') {
        (window as unknown as { pageScroller: Element }).pageScroller = parent;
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

/** The day's own block on the overview, not the neighbour drawn beside it. */
const pageMeals = (page: Page) =>
  page.locator('[data-testid="today-meals"]:not([data-testid^="tab-swipe-preview"] *)').first();

async function centre(locator: Locator): Promise<{ x: number; y: number }> {
  const box = await locator.boundingBox();
  if (!box) throw new Error('not laid out');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** A finger from `from` straight up or down by `dy`, in `steps` moves of 16 ms. */
async function drag(page: Page, from: { x: number; y: number }, dy: number, steps = 12) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
  for (let step = 1; step <= steps; step += 1) {
    if (step > 1) await page.waitForTimeout(16);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: from.x, y: from.y + (dy * step) / steps }],
    });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

/** The overview's toolbar ("Heute ‹ ›" and the Tagesleiste): how far it is moved up. */
const toolbarShift = (page: Page) =>
  tid(page, 'today-week-swipe').evaluate((strip) => {
    for (let node = strip.parentElement; node; node = node.parentElement) {
      if (node.style.position === 'absolute' && node.style.transform) {
        return -Number(/translateY\((-?[\d.]+)px\)/.exec(node.style.transform)?.[1] ?? 0);
      }
    }
    return 0;
  });

test.describe('REQ-001: the splash stays until the households are known', () => {
  test('AC-001: signing in never shows "Du gehörst noch zu keinem Haushalt"', async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({
      baseURL,
      locale: 'de-DE',
      timezoneId: 'Europe/Berlin',
      serviceWorkers: 'block',
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();
    // Watches every change of the page from its first frame on.
    await page.addInitScript(() => {
      const seen = { noHousehold: false };
      (window as unknown as { seen: typeof seen }).seen = seen;
      new MutationObserver(() => {
        if (document.body?.innerText.includes('keinem Haushalt')) seen.noHousehold = true;
      }).observe(document, { childList: true, subtree: true, characterData: true });
    });
    await page.goto('/');
    await tid(page, 'login-dev-enrico').click();
    await expect(tid(page, 'today-screen')).toBeVisible({ timeout: 30_000 });
    expect(
      await page.evaluate(() => (window as unknown as { seen: { noHousehold: boolean } }).seen),
    ).toEqual({ noHousehold: false });
    await context.close();
  });
});

test.describe('REQ-002: the header belongs to the content', () => {
  test('AC-004: a drag up on the big date scrolls the page with it', async ({ page }) => {
    await open(page, '/');
    await scroller(pageMeals(page));
    const title = tid(page, 'today-header');
    const before = (await title.boundingBox())?.y ?? 0;
    await drag(page, await centre(title), -120);
    await page.waitForTimeout(400);
    expect(await scrollTop(page)).toBeGreaterThan(100);
    // It went with the page until it lay under the bar.
    expect((await title.boundingBox())?.y ?? 0).toBeLessThan(before - 40);
  });

  test('AC-005: thrown up from the Tagesleiste, the page glides on; the day stays', async ({
    page,
  }) => {
    await open(page, '/');
    await scroller(pageMeals(page));
    await drag(page, await centre(tid(page, `today-week-${TODAY}`)), -150, 6);
    const released = await scrollTop(page);
    expect(released).toBeGreaterThan(100);
    await page.waitForTimeout(600);
    expect(await scrollTop(page)).toBeGreaterThan(released + 20);
    await expect(page).not.toHaveURL(/tag=/);
  });

  test('AC-006: a drag that starts on "›" does not page the week', async ({ page }) => {
    await open(page, '/');
    await scroller(pageMeals(page));
    const range = await tid(page, 'today-range').textContent();
    await drag(page, await centre(tid(page, 'today-week-next')), -80);
    await page.waitForTimeout(400);
    expect(await scrollTop(page)).toBeGreaterThan(40);
    await expect(tid(page, 'today-range')).toHaveText(range ?? '');
    await expect(page).not.toHaveURL(/tag=/);
  });

  test('AC-007: the wheel over the big date scrolls the page', async ({ page }) => {
    await open(page, '/');
    await scroller(pageMeals(page));
    const at = await centre(tid(page, 'today-header'));
    await page.mouse.move(at.x, at.y);
    await page.mouse.wheel(0, 150);
    await expect.poll(() => scrollTop(page)).toBeGreaterThan(100);
  });
});

test.describe('REQ-004, REQ-005: the Tagesleiste', () => {
  test('AC-009: a day tapped while scrolled begins at its top, the Tagesleiste under the date', async ({
    page,
  }) => {
    await open(page, '/');
    await scroller(pageMeals(page));
    await scrollTo(page, 500);
    // Back up by more than half of it: the Tagesleiste comes out and settles whole (AC-011; spec
    // 0104: less goes back under).
    await scrollTo(page, 300);
    await page.waitForTimeout(500);
    const shown = await toolbarShift(page);
    await tid(page, `today-week-${tomorrow}`).click();
    await expect(page).toHaveURL(new RegExp(`tag=${tomorrow}`));
    expect(await scrollTop(page)).toBe(0);
    await page.waitForTimeout(500);
    expect(Math.abs(await toolbarShift(page))).toBe(0);
    expect(shown).toBeGreaterThan(0);
  });

  test('AC-011, AC-012, AC-013: left partly under the bar, the toolbar settles the way the page went', async ({
    page,
  }) => {
    await open(page, '/');
    await scroller(pageMeals(page));
    const end = await page.evaluate(() => {
      const area = (window as unknown as { pageScroller: Element }).pageScroller;
      return area.scrollHeight - area.clientHeight;
    });
    await scrollTo(page, end);
    await page.waitForTimeout(400);
    const gone = await toolbarShift(page);
    // 80 back up: more than half of it is out; it comes out whole (spec 0104: less goes back).
    await scrollTo(page, end - 80);
    await page.waitForTimeout(500);
    const out = await toolbarShift(page);
    expect(out).toBeLessThan(gone - 80);
    // 20 down again: it goes under whole.
    await scrollTo(page, end - 60);
    await page.waitForTimeout(500);
    expect(await toolbarShift(page)).toBe(gone);
    // At rest, whole: nothing moves.
    await page.waitForTimeout(400);
    expect(await toolbarShift(page)).toBe(gone);
  });

  test('spec 0104, AC-001: a few pixels back up (a resting finger) leave the toolbar under the bar', async ({
    page,
  }) => {
    await open(page, '/');
    await scroller(pageMeals(page));
    const end = await page.evaluate(() => {
      const area = (window as unknown as { pageScroller: Element }).pageScroller;
      return area.scrollHeight - area.clientHeight;
    });
    await scrollTo(page, end);
    await page.waitForTimeout(400);
    const gone = await toolbarShift(page);
    await scrollTo(page, end - 6);
    await page.waitForTimeout(500);
    expect(await toolbarShift(page)).toBe(gone);
  });
});

test.describe('REQ-006: heart and ✨ blur with the recipe title', () => {
  test('AC-014, AC-015: out of sight and untouchable while the name stands in the bar, back at the top', async ({
    page,
  }) => {
    await open(page, `/rezept/${seedIds['rec-lasagne']}`);
    const heart = tid(page, 'recipe-favorite');
    await expect(heart).toBeVisible();
    await scroller(tid(page, 'recipe-detail'));
    await scrollTo(page, 600);
    const look = () =>
      heart.evaluate((node) => {
        const wrapper = node.closest('[aria-hidden]') as HTMLElement | null;
        return wrapper
          ? {
              hidden: wrapper.getAttribute('aria-hidden'),
              opacity: getComputedStyle(wrapper).opacity,
              touch: getComputedStyle(wrapper).pointerEvents,
            }
          : null;
      });
    await expect.poll(look).toEqual({ hidden: 'true', opacity: '0', touch: 'none' });
    await scrollTo(page, 0);
    await expect.poll(async () => (await look())?.hidden ?? 'false').not.toBe('true');
    await expect(heart).toBeVisible();
  });
});

test.describe('REQ-007: day heads stay in sight', () => {
  test('AC-016: the head of the first day stands whole below the week line', async ({ page }) => {
    await open(page, '/kalender');
    const block = dayBlock(page, TODAY);
    await expect(block).toBeVisible();
    await scroller(block);
    // The day's block begins 40 above the week line's lower edge: its head has to stick there.
    const nav = await tid(page, 'calendar-phone-nav').boundingBox();
    const navBottom = (nav?.y ?? 0) + (nav?.height ?? 0);
    await scrollTo(
      page,
      (await scrollTop(page)) + ((await block.boundingBox())?.y ?? 0) - navBottom + 40,
    );
    // The sticky head of the day: where it stands, and whether a tap there would reach it (not
    // the tabs and the week line over it).
    const head = await block.evaluate((day) => {
      const sticky = [...day.querySelectorAll<HTMLElement>('div')].find(
        (node) => getComputedStyle(node).position === 'sticky',
      );
      if (!sticky) return null;
      const box = sticky.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + 20, box.top + box.height / 2);
      return { top: box.top, reachable: hit !== null && sticky.contains(hit) };
    });
    expect(head?.reachable).toBe(true);
    expect(head?.top ?? 0).toBeGreaterThanOrEqual(navBottom - 1);
  });
});

test.describe('Runde 2: REQ-008, REQ-011', () => {
  test('AC-017: scrolled down a little from the top, the page scrolls on until the Tagesleiste is gone', async ({
    page,
  }) => {
    await open(page, '/');
    await scroller(pageMeals(page));
    await scrollTo(page, 100);
    await page.waitForTimeout(1200);
    // The page went on to where the Tagesleiste is whole under the bar; it did not come back.
    const at = await scrollTop(page);
    expect(at).toBeGreaterThan(100);
    expect(await toolbarShift(page)).toBeGreaterThanOrEqual(at - 1);
  });

  test('AC-021: pulled down on the Tagesleiste at the top, date and content give way and spring back', async ({
    page,
  }) => {
    await open(page, '/');
    await scroller(pageMeals(page));
    const title = tid(page, 'today-header');
    const before = (await title.boundingBox())?.y ?? 0;
    const meals = (await pageMeals(page).boundingBox())?.y ?? 0;
    const cdp = await page.context().newCDPSession(page);
    const from = await centre(tid(page, `today-week-${TODAY}`));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    for (let step = 1; step <= 8; step += 1) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: from.x, y: from.y + step * 20 }],
      });
    }
    await page.waitForTimeout(100);
    const pulledTitle = (await title.boundingBox())?.y ?? 0;
    const pulledMeals = (await pageMeals(page).boundingBox())?.y ?? 0;
    expect(pulledTitle).toBeGreaterThan(before + 30);
    expect(Math.abs(pulledMeals - meals - (pulledTitle - before))).toBeLessThanOrEqual(1);
    expect(await scrollTop(page)).toBe(0);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
    await expect.poll(async () => (await title.boundingBox())?.y ?? 0).toBeCloseTo(before, 0);
  });
});
