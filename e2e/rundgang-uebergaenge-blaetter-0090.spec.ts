import type { Page } from '@playwright/test';

import { contentReady, expect, open, openItem, test, tid, TODAY, uprightTouch } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0090 — windows, dialogs, toasts and the photo viewer come and go in frames: sampled with
// requestAnimationFrame, one value per frame. Nothing here changes data: the windows are opened
// and closed, the toast is the showroom's example action. On the iPhone the same was recorded in
// the simulator (tmp/0090/).

const LASAGNE = seedIds['rec-lasagne'];

interface Sample {
  t: number;
  value: number | null;
}

/**
 * Starts writing down, every frame, `measure` (a function body over `document`, returning a
 * number, or null when nothing is shown). Read the frames with `frames`.
 */
async function sample(page: Page, measure: string): Promise<void> {
  await page.evaluate((body) => {
    const read = new Function(body) as () => number | null;
    const state = window as unknown as { __samples: Sample[]; __stopSamples: boolean };
    state.__samples = [];
    state.__stopSamples = false;
    const tick = (t: number) => {
      if (state.__stopSamples) return;
      state.__samples.push({ t, value: read() });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, measure);
}

async function frames(page: Page, ms = 900): Promise<Sample[]> {
  await page.waitForTimeout(ms);
  return page.evaluate(() => {
    const state = window as unknown as { __samples: Sample[]; __stopSamples: boolean };
    state.__stopSamples = true;
    return state.__samples;
  });
}

/** The top of the (topmost) element with this test id, or null when none is drawn in the window. */
const topOf = (testId: string) => `
  const nodes = [...document.querySelectorAll('[data-testid="${testId}"]')];
  const tops = nodes
    .map((node) => node.getBoundingClientRect())
    .filter((box) => box.height > 0 && box.top < innerHeight)
    .map((box) => box.top);
  return tops.length ? Math.min(...tops) : null;`;

/** Opacity of the first element with this test id (with its ancestors), or null without one. */
const opacityOf = (testId: string) => `
  const node = document.querySelector('[data-testid="${testId}"]');
  if (!node) return null;
  let value = 1;
  for (let at = node; at; at = at.parentElement) value *= Number(getComputedStyle(at).opacity);
  return value;`;

/** The frames between the first that changed and the last before it settled or went. */
function moving(samples: Sample[], start: number): Sample[] {
  const first = samples.findIndex((entry) => entry.value !== start);
  const shown = samples.slice(first).filter((entry) => entry.value !== null);
  const end = shown.at(-1)?.value;
  return shown.filter((entry) => entry.value !== end);
}

test.describe('on a phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test.beforeEach(() => {
    test.skip(test.info().project.name !== 'phone', 'phone windows');
  });

  test('AC-001, AC-002: "Neu" closed with ✕ glides down over at least 8 frames, evenly', async ({
    page,
  }) => {
    await open(page, '/');
    await tid(page, 'today-new').click();
    const sheet = tid(page, 'today-new-menu');
    await expect(sheet).toBeVisible();
    await page.waitForTimeout(400);
    const openTop = (await sheet.boundingBox())?.y ?? 0;
    await sample(page, topOf('today-new-menu'));
    // Taken on the page's clock as the tap lands: the window moves on the compositor from there,
    // also while a frame of the page is late.
    await page.evaluate(() => {
      document.addEventListener(
        'pointerdown',
        () => {
          (window as unknown as { __tapAt: number }).__tapAt = performance.now();
        },
        { capture: true, once: true },
      );
    });
    await tid(page, 'today-new-menu-close').click();
    const tapAt = await page.evaluate(() => (window as unknown as { __tapAt: number }).__tapAt);
    const glide = moving(await frames(page), openTop);
    expect(glide.length).toBeGreaterThanOrEqual(8);
    const way = 844 - openTop;
    for (let i = 1; i < glide.length; i++) {
      expect(glide[i]!.value!).toBeGreaterThanOrEqual(glide[i - 1]!.value!);
    }
    for (const entry of glide.filter((frame) => frame.t - tapAt <= 50)) {
      expect((entry.value! - openTop) / way).toBeLessThanOrEqual(0.25);
    }
  });

  test('AC-028: at ✕ the window moves in the next frame, before the page closes it', async ({
    page,
  }) => {
    await open(page, '/');
    await tid(page, 'today-new').click();
    const sheet = tid(page, 'today-new-menu');
    await expect(sheet).toBeVisible();
    await page.waitForTimeout(400);
    await sample(
      page,
      `const node = document.querySelector('[data-testid="today-new-menu"]');
       if (!node) return null;
       // 1 while the address still names the window and it already slides on the compositor.
       const sliding = node.getAnimations().some((animation) => animation.playState === 'running');
       return location.search.includes('fenster=neu') && sliding ? 1 : 0;`,
    );
    await tid(page, 'today-new-menu-close').click();
    const seen = (await frames(page)).filter((entry) => entry.value !== null);
    expect(seen.some((entry) => entry.value === 1)).toBe(true);
    await expect(page).not.toHaveURL(/fenster=neu/);
  });

  test('AC-027: the ⓘ text glides open over at least 5 frames', async ({ page }) => {
    await open(page, '/liste');
    await openItem(page, 'Möhren').first().click();
    await expect(tid(page, 'item-sheet')).toBeVisible();
    await page.waitForTimeout(400);
    await sample(
      page,
      `const text = document.querySelector('[data-testid="item-sheet-units-text"]');
       return text ? text.parentElement.parentElement.getBoundingClientRect().height : null;`,
    );
    await tid(page, 'item-sheet-units-toggle').click();
    const heights = (await frames(page, 700)).filter((entry) => entry.value !== null);
    const final = heights.at(-1)?.value ?? 0;
    expect(final).toBeGreaterThan(0);
    expect(
      heights.filter((entry) => entry.value! > 0 && entry.value! < final).length,
    ).toBeGreaterThanOrEqual(5);
  });

  test('AC-025: a window slides in as a Web Animation on the compositor, over at least 4 frames', async ({
    page,
  }) => {
    await open(page, '/');
    await sample(
      page,
      `const node = document.querySelector('[data-testid="today-new-menu"]');
       if (!node) return null;
       const moving = node.getAnimations().some((animation) => animation.playState === 'running');
       return moving ? node.getBoundingClientRect().top : -node.getBoundingClientRect().top;`,
    );
    await tid(page, 'today-new').click();
    const entering = (await frames(page, 700)).filter(
      (entry) => entry.value !== null && entry.value > 0,
    );
    expect(entering.length).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < entering.length; i++) {
      expect(entering[i]!.value!).toBeLessThanOrEqual(entering[i - 1]!.value!);
    }
  });

  test('AC-006, AC-023: dragged away it flies on over at least 6 frames; the row lets go of its press', async ({
    page,
  }) => {
    await open(page, '/');
    await contentReady(page);
    const cdp = await uprightTouch(page);
    await tid(page, 'today-new').click();
    const sheet = tid(page, 'today-new-menu');
    await expect(sheet).toBeVisible();
    await page.waitForTimeout(400);
    const row = await tid(page, 'today-new-neu-restaurant').boundingBox();
    const x = (row?.x ?? 0) + 40;
    let y = (row?.y ?? 0) + (row?.height ?? 0) / 2;
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: number) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: at === undefined ? [] : [{ x, y: at, id: 1 }],
      });
    await touch('touchStart', y);
    for (let step = 0; step < 18; step++) {
      y += 20;
      await touch('touchMove', y);
    }
    // The row is no longer grey while the window is pulled (AC-023).
    const pressed = await tid(page, 'today-new-neu-restaurant').evaluate(
      (node) => getComputedStyle(node).backgroundColor,
    );
    const plain = await tid(page, 'today-new-neu-aktivitaet').evaluate(
      (node) => getComputedStyle(node).backgroundColor,
    );
    expect(pressed).toBe(plain);
    const released = (await sheet.boundingBox())?.y ?? 0;
    await sample(page, topOf('today-new-menu'));
    await touch('touchEnd');
    const flight = moving(await frames(page), released);
    expect(flight.length).toBeGreaterThanOrEqual(6);
    for (let i = 1; i < flight.length; i++) {
      const before = flight[i - 1]!.value!;
      expect(flight[i]!.value!).toBeGreaterThanOrEqual(before);
      // No frame jumps more than half of what was left (a few px of frame jitter at the end).
      expect(flight[i]!.value! - before).toBeLessThanOrEqual((844 - before) / 2 + 10);
    }
    // Nothing opened from the row.
    await expect(tid(page, 'today-new-menu')).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);
  });

  test('AC-009, AC-010: the toast fades in over at least 4 frames and out over at least 3', async ({
    page,
  }) => {
    await open(page, '/showroom');
    await sample(page, opacityOf('toast'));
    await tid(page, 'showroom-action').click();
    const arriving = (await frames(page, 600)).filter((entry) => entry.value !== null);
    const rising = arriving.filter((entry) => entry.value! > 0 && entry.value! < 1);
    expect(rising.length).toBeGreaterThanOrEqual(3);
    expect(arriving.at(-1)?.value).toBe(1);
    await expect(tid(page, 'toast')).toBeVisible();
    // It ends after 5 s: fading, no longer the alert.
    await page.waitForTimeout(3800);
    await sample(page, opacityOf('toast-leaving'));
    const leaving = (await frames(page, 1500)).filter((entry) => entry.value !== null);
    expect(leaving.filter((entry) => entry.value! < 1).length).toBeGreaterThanOrEqual(3);
    await expect(tid(page, 'toast-leaving')).toHaveCount(0);
  });

  test('AC-012, AC-013, AC-014: the photo viewer fades its stage in and out; pulled, it grows see-through', async ({
    page,
  }) => {
    await open(page, `/rezept/${LASAGNE}`);
    // The dark stage carries the fade (the photo and ✕ have their own, N-19).
    await sample(page, opacityOf('recipe-photo-viewer-backdrop'));
    await tid(page, 'recipe-photo-zoom').click();
    const appear = (await frames(page, 600)).filter((entry) => entry.value !== null);
    expect(
      appear.filter((entry) => entry.value! > 0 && entry.value! < 1).length,
    ).toBeGreaterThanOrEqual(3);
    // Pulled down a quarter of the height and held (AC-014).
    const cdp = await uprightTouch(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: y === undefined ? [] : [{ x: 195, y, id: 1 }],
      });
    await touch('touchStart', 300);
    for (let y = 320; y <= 520; y += 20) await touch('touchMove', y);
    const stage = await tid(page, 'recipe-photo-viewer-backdrop').evaluate((node) =>
      Number(getComputedStyle(node).opacity),
    );
    expect(stage).toBeLessThanOrEqual(0.8);
    await touch('touchMove', 300);
    await touch('touchEnd');
    await page.waitForTimeout(500);
    // ✕ fades it out before it goes (AC-013).
    await sample(page, opacityOf('recipe-photo-viewer-backdrop'));
    await tid(page, 'recipe-photo-viewer-close').click();
    const leave = (await frames(page, 600)).filter((entry) => entry.value !== null);
    expect(
      leave.filter((entry) => entry.value! > 0 && entry.value! < 1).length,
    ).toBeGreaterThanOrEqual(3);
    await expect(tid(page, 'recipe-photo-viewer')).toHaveCount(0);
  });

  test('AC-018, AC-019, AC-020: the day window follows the finger, glides to the next day, a short swipe springs back', async ({
    page,
  }) => {
    await open(page, '/kalender');
    await tid(page, 'calendar-view-month').click();
    await tid(page, `month-day-${TODAY}`).click();
    const area = tid(page, 'day-panel-swipe');
    await expect(area).toBeVisible();
    await page.waitForTimeout(400);
    const title = await tid(page, 'day-panel-title').textContent();
    const box = await area.boundingBox();
    const y = (box?.y ?? 0) + 60;
    const cdp = await uprightTouch(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: x === undefined ? [] : [{ x, y, id: 1 }],
      });
    const shift = () =>
      tid(page, 'day-panel-swipe-content').evaluate(
        (node) => new DOMMatrix(getComputedStyle(node).transform).m41,
      );
    // A short slow swipe: back, same day (AC-020).
    await touch('touchStart', 300);
    for (const x of [290, 284, 280]) await touch('touchMove', x);
    await page.waitForTimeout(300);
    await touch('touchEnd');
    await page.waitForTimeout(400);
    expect(await shift()).toBe(0);
    await expect(tid(page, 'day-panel-title')).toHaveText(title ?? '');
    // Held 90 px to the left: the content stands with the finger from where the swipe was taken
    // (AC-018); then let go (AC-019).
    await touch('touchStart', 300);
    for (const x of [290, 270, 250, 230, 210]) await touch('touchMove', x);
    const held = await shift();
    expect(held).toBeLessThan(-20);
    // It goes on with the finger (the browser may still deliver an earlier move first).
    await touch('touchMove', 170);
    await expect.poll(shift).toBeLessThan(held - 15);
    await sample(
      page,
      `const node = document.querySelector('[data-testid="day-panel-swipe-content"]');
       return node ? new DOMMatrix(getComputedStyle(node).transform).m41 : null;`,
    );
    await touch('touchEnd');
    const glide = (await frames(page, 800)).filter((entry) => entry.value !== null);
    expect(glide.filter((entry) => entry.value !== 0).length).toBeGreaterThanOrEqual(4);
    expect(glide.at(-1)?.value).toBe(0);
    await expect(tid(page, 'day-panel-title')).not.toHaveText(title ?? '');
  });
});

test.describe('on the desktop', () => {
  test.beforeEach(() => {
    test.skip(test.info().project.name !== 'desktop', 'centred dialogs');
  });

  test('AC-003: a dialog fades out calmly: at 80 ms still at least half there, gone by 400 ms', async ({
    page,
  }) => {
    await open(page, '/showroom');
    await tid(page, 'showroom-open-sheet').click();
    const dialog = tid(page, 'showroom-sheet');
    await expect(dialog).toBeVisible();
    await page.waitForTimeout(400);
    await sample(page, opacityOf('showroom-sheet'));
    await page.keyboard.press('Escape');
    const fade = (await frames(page, 700)).filter((entry) => entry.value !== null);
    const start = fade.find((entry) => entry.value! < 1)?.t ?? 0;
    for (const entry of fade.filter((frame) => frame.t - start <= 80)) {
      expect(entry.value!).toBeGreaterThanOrEqual(0.5);
    }
    expect(fade.filter((entry) => entry.t - start > 400)).toHaveLength(0);
    await expect(dialog).toHaveCount(0);
  });
});
