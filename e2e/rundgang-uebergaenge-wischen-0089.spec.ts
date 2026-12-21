import type { Page } from '@playwright/test';

import { periodStart, shiftPeriod } from '@housekeeping/core';

import { TODAY, contentReady, day, expect, open, settle, test, tid } from './helpers';

// Spec 0089 — "Übergänge: Wischen": once the finger lets go, everything that names the target
// changes while the content still glides, and what glided in stays as it was. Every check reads
// the page frame by frame (requestAnimationFrame) while a finger swipes. Read-only.

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

/** What one frame shows of one element: found by a CSS selector, outside inert screens. */
interface Probe {
  selector: string;
  /** Inside the neighbour drawn beside a swipe instead of outside it. */
  beside?: boolean;
}
type Shot = {
  top: number;
  left: number;
  width: number;
  text: string;
  opacity: number;
  scroll: number;
} | null;
interface Frame {
  t: number;
  url: string;
  release: boolean;
  shots: Record<string, Shot>;
}

/** Starts writing down every frame what the probes show; the returned call stops and reads. */
async function record(page: Page, probes: Record<string, Probe>): Promise<() => Promise<Frame[]>> {
  await page.evaluate((all) => {
    const store = window as unknown as { __frames: unknown[]; __recording: boolean };
    const frames: unknown[] = [];
    store.__frames = frames;
    store.__recording = true;
    let released = false;
    document.addEventListener('touchend', () => (released = true), { capture: true });
    // Opacity as painted: the product of the element's and its ancestors'.
    const seen = (node: Element) => {
      let opacity = 1;
      for (let at: Element | null = node; at; at = at.parentElement) {
        opacity *= Number(getComputedStyle(at).opacity);
      }
      return opacity;
    };
    const loop = () => {
      const shots: Record<string, unknown> = {};
      for (const [name, probe] of Object.entries(all)) {
        const node = [...document.querySelectorAll(probe.selector)].find(
          (element) =>
            // Spec 0169, AC-017: the neighbour beside the swipe is an inert picture, still drawn.
            (probe.beside ? true : !element.closest('[inert]')) &&
            !!element.closest('[data-testid^="tab-swipe-preview"]') === !!probe.beside,
        );
        if (!node) {
          shots[name] = null;
          continue;
        }
        const rect = node.getBoundingClientRect();
        shots[name] = {
          top: rect.top,
          left: rect.left,
          width: rect.width,
          text: (node.textContent ?? '').trim(),
          opacity: seen(node),
          scroll: node.scrollTop,
        };
      }
      frames.push({ t: performance.now(), url: location.href, release: released, shots });
      released = false;
      if (store.__recording && frames.length < 900) requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }, probes);
  return async () =>
    page.evaluate(() => {
      const store = window as unknown as { __frames: Frame[]; __recording: boolean };
      store.__recording = false;
      return store.__frames;
    });
}

/** A finger on (x, y) that moves sideways along `path`, stays down until the returned call. */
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

const QUICK = [-8, -20, -40, -70, -110, -150, -190, -230];
const HALF_LEFT = [-6, -14, -30, -60, -100, -140, -170, -195];
const SHORT = [-6, -12, -20];

/** The first frame (index) from `from` on that `test` holds for. */
function firstFrame(frames: Frame[], test: (frame: Frame) => boolean, from = 0): number {
  for (let index = from; index < frames.length; index += 1) {
    if (test(frames[index] as Frame)) return index;
  }
  return -1;
}
const releaseOf = (frames: Frame[]) => firstFrame(frames, (frame) => frame.release);

/** Waits for the given number of frames to pass. */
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

/** The height of the line "Abende frei" under the calendar's week navigation (0 without it). */
const lineHeight = (page: Page) =>
  page
    .locator('[data-testid="week-menu-line"]:not([inert] *)')
    .first()
    .evaluate((node) => node.getBoundingClientRect().height);

/** A point on the overview's day, below the Tagesleiste, away from the carousel. */
async function onDay(page: Page) {
  await settle(page);
  const box = await tid(page, 'today-week').boundingBox();
  if (!box) throw new Error('no Tagesleiste');
  return { x: 320, y: Math.round(box.y + box.height + 30) };
}

test.describe('REQ-001, REQ-002: the overview names the new day when the finger lets go', () => {
  test('AC-001, AC-002: the date, "Heute" and the mark change before the content stands', async ({
    page,
  }) => {
    await open(page, '/');
    await contentReady(page);
    const { x, y } = await onDay(page);
    const read = await record(page, {
      title: { selector: '[data-testid="today-header"]' },
      blur: { selector: '[data-swap="old"]' },
    });
    await (
      await hold(page, x, y, QUICK)
    )();
    await expect(page).toHaveURL(new RegExp(`tag=${day(1)}`));
    await frames(page, 30);
    const shots = await read();
    const release = releaseOf(shots);
    const arrived = firstFrame(shots, (frame) => frame.url.includes(`tag=${day(1)}`));
    const blurred = firstFrame(shots, (frame) => frame.shots.blur !== null);
    expect(release).toBeGreaterThanOrEqual(0);
    // The old date blurs out while the content still glides, before the new day is drawn.
    expect(blurred).toBeGreaterThanOrEqual(release);
    expect(blurred).toBeLessThan(arrived);
    // "Heute" can be tapped (it leads back) before the new day is drawn.
    await expect(tid(page, 'today-week-today')).toBeEnabled();
    // And 100 ms after it stands, the new date is there, sharp.
    const sharp = firstFrame(shots, (frame) => frame.shots.blur === null, blurred);
    expect((shots[sharp] as Frame).t - (shots[arrived] as Frame).t).toBeLessThanOrEqual(300);
  });

  test('AC-003: a short swipe that springs back leaves the date alone', async ({ page }) => {
    await open(page, '/');
    await contentReady(page);
    const { x, y } = await onDay(page);
    const title = await tid(page, 'today-header').textContent();
    const read = await record(page, { blur: { selector: '[data-swap="old"]' } });
    await (
      await hold(page, x, y, SHORT)
    )();
    await frames(page, 40);
    const shots = await read();
    expect(shots.every((frame) => frame.shots.blur === null)).toBe(true);
    await expect(tid(page, 'today-header')).toHaveText(title ?? '');
    expect(page.url()).not.toContain('tag=');
  });

  test('AC-005, AC-006: on the Tagesleiste the range changes on release, the day fades in', async ({
    page,
  }) => {
    await open(page, '/');
    await contentReady(page);
    await settle(page);
    const box = await tid(page, 'today-week').boundingBox();
    if (!box) throw new Error('no Tagesleiste');
    const range = await tid(page, 'today-range').textContent();
    const read = await record(page, {
      range: { selector: '[data-testid="today-range"]' },
      meals: { selector: '[data-testid="today-meals"]' },
    });
    await (
      await hold(page, 320, Math.round(box.y + box.height / 2), QUICK)
    )();
    await expect(page).toHaveURL(new RegExp(`tag=${day(7)}`));
    await frames(page, 30);
    const shots = await read();
    const arrived = firstFrame(shots, (frame) => frame.url.includes(`tag=${day(7)}`));
    const renamed = firstFrame(shots, (frame) => frame.shots.range?.text !== range);
    expect(renamed).toBeGreaterThanOrEqual(releaseOf(shots));
    expect(renamed).toBeLessThan(arrived);
    // The new day comes through a fade: frames in which it is half there.
    const fading = shots.slice(arrived).filter((frame) => {
      const opacity = frame.shots.meals?.opacity ?? 1;
      return opacity > 0.05 && opacity < 0.95;
    });
    expect(fading.length).toBeGreaterThanOrEqual(2);
  });

  test('AC-007: far down, the head glides back beside the content and stands 350 ms after release', async ({
    page,
  }) => {
    await open(page, '/');
    await contentReady(page);
    const titleAtRest = (await tid(page, 'today-header').boundingBox())?.y ?? 0;
    await page
      .locator('[data-testid="today-meals"]')
      .first()
      .evaluate((element) => {
        for (let parent = element.parentElement; parent; parent = parent.parentElement) {
          const { overflowY } = getComputedStyle(parent);
          if (overflowY === 'auto' || overflowY === 'scroll') {
            parent.scrollTop = 600;
            return;
          }
        }
      });
    await frames(page, 10);
    const read = await record(page, { title: { selector: '[data-testid="today-header"]' } });
    await (
      await hold(page, 320, 600, QUICK)
    )();
    await expect(page).toHaveURL(new RegExp(`tag=${day(1)}`));
    await frames(page, 30);
    const shots = await read();
    const release = shots[releaseOf(shots)] as Frame;
    const home = firstFrame(
      shots,
      (frame) => Math.abs((frame.shots.title?.top ?? -999) - titleAtRest) <= 1,
      releaseOf(shots),
    );
    expect(home).toBeGreaterThan(0);
    expect((shots[home] as Frame).t - release.t).toBeLessThanOrEqual(350);
  });
});

test.describe('REQ-004: the line of the view tabs', () => {
  const line = { selector: '[data-testid="food-switch-line"]' };

  test('AC-008: held half way, the line stands between both tabs; the new tab is marked before the list stands', async ({
    page,
  }) => {
    await open(page, '/erleben');
    await contentReady(page);
    const recipes = await tid(page, 'food-switch-recipes').boundingBox();
    const restaurants = await tid(page, 'food-switch-restaurants').boundingBox();
    const listAtRest = (await tid(page, 'recipe-search').boundingBox())?.x ?? 0;
    const release = await hold(page, 300, 600, HALF_LEFT);
    await frames(page, 5);
    const half = await tid(page, 'food-switch-line').boundingBox();
    // It moved towards "Restaurants" with the finger and spans part of both.
    expect(half?.x ?? 0).toBeGreaterThan((recipes?.x ?? 0) + 4);
    expect((half?.x ?? 0) + (half?.width ?? 0)).toBeGreaterThan(restaurants?.x ?? 0);
    const read = await record(page, { line, list: { selector: '[data-testid="recipe-search"]' } });
    await release();
    await expect(page).toHaveURL(/ansicht=restaurants/);
    await frames(page, 30);
    const shots = await read();
    const at = shots[shots.length - 1]?.shots.line;
    expect(Math.abs((at?.left ?? 0) - (restaurants?.x ?? 0))).toBeLessThanOrEqual(2);
    expect(Math.abs((at?.width ?? 0) - (restaurants?.width ?? 0))).toBeLessThanOrEqual(2);
    // On its way the line keeps pace with the list: its left edge leads by the square of the way.
    const from = recipes?.x ?? 0;
    const to = restaurants?.x ?? 0;
    for (const frame of shots) {
      if (frame.url.includes('ansicht=restaurants') || !frame.shots.line || !frame.shots.list)
        break;
      const content = Math.min(1, Math.max(0, (listAtRest - frame.shots.list.left) / 390));
      const way = Math.sqrt(Math.max(0, (frame.shots.line.left - from) / (to - from)));
      expect(Math.abs(way - content)).toBeLessThanOrEqual(0.1);
    }
  });

  test('AC-009: a tap glides the line over several frames', async ({ page }) => {
    await open(page, '/erleben');
    await contentReady(page);
    const read = await record(page, { line });
    await tid(page, 'food-switch-restaurants').click();
    await expect(page).toHaveURL(/ansicht=restaurants/);
    await frames(page, 30);
    const shots = await read();
    const places = new Set(shots.map((frame) => Math.round(frame.shots.line?.left ?? -1)));
    // Start, end and at least two places between them.
    expect(places.size).toBeGreaterThanOrEqual(4);
  });

  test('AC-010: two quick swipes mark "Restaurants" on the way and end on "Aktivitäten"', async ({
    page,
  }) => {
    await open(page, '/erleben');
    await contentReady(page);
    const restaurants = await tid(page, 'food-switch-restaurants').boundingBox();
    const read = await record(page, { line });
    await (
      await hold(page, 320, 600, QUICK)
    )();
    await (
      await hold(page, 320, 600, QUICK)
    )();
    await expect(page).toHaveURL(/ansicht=aktivitaeten/);
    await frames(page, 30);
    const shots = await read();
    const passed = shots.some(
      (frame) => Math.abs((frame.shots.line?.left ?? 0) - (restaurants?.x ?? 0)) <= 8,
    );
    expect(passed).toBe(true);
    const end = await tid(page, 'food-switch-activities').boundingBox();
    const last = shots[shots.length - 1]?.shots.line;
    expect(Math.abs((last?.left ?? 0) - (end?.x ?? 0))).toBeLessThanOrEqual(2);
  });
});

test.describe('REQ-005: a calendar period glides in as it will stand', () => {
  const nextMonday = shiftPeriod('week', periodStart('week', TODAY), 1);

  test('AC-011, AC-012, AC-014: the next week stands in the preview where it stands after the halt; the range changes on release', async ({
    page,
  }) => {
    await open(page, '/kalender');
    await contentReady(page);
    await frames(page, 20);
    const range = await tid(page, 'calendar-title').textContent();
    const grid = await tid(page, 'calendar-swipe').boundingBox();
    if (!grid) throw new Error('no calendar grid');
    const y = Math.round(Math.max(grid.y, 300) + 60);
    const release = await hold(page, 320, y, HALF_LEFT);
    await frames(page, 5);
    const preview = page.locator(
      `[data-testid="tab-swipe-preview-next"] [data-testid="day-block-${nextMonday}"]`,
    );
    await expect(preview).toBeAttached();
    const beside = await preview.boundingBox();
    const lineBefore = await lineHeight(page);
    const read = await record(page, {
      monday: { selector: `[data-testid="day-block-${nextMonday}"]` },
      range: { selector: '[data-testid="calendar-title"]' },
    });
    await release();
    await expect(page).toHaveURL(new RegExp(`tag=${nextMonday}`));
    await frames(page, 40);
    const shots = await read();
    const arrived = firstFrame(shots, (frame) => frame.url.includes(`tag=${nextMonday}`));
    expect(firstFrame(shots, (frame) => frame.shots.range?.text !== range)).toBeLessThan(arrived);
    // After the halt Monday stands where the preview showed it, below the line "Abende frei" of
    // the new week, which glided open or shut meanwhile …
    const lineAfter = await lineHeight(page);
    const landed = shots[shots.length - 1]?.shots.monday;
    expect(
      Math.abs((landed?.top ?? 0) - (beside?.y ?? 0) - (lineAfter - lineBefore)),
    ).toBeLessThanOrEqual(2);
    // … and on its way there nothing jumped.
    for (let index = arrived + 1; index < shots.length; index += 1) {
      const before = shots[index - 1]?.shots.monday;
      const now = shots[index]?.shots.monday;
      if (before && now) expect(Math.abs(now.top - before.top)).toBeLessThanOrEqual(4);
    }
  });

  test('AC-013: the next year stands in the preview with its January where it lands', async ({
    page,
  }) => {
    await open(page, '/kalender?ansicht=jahr');
    await contentReady(page);
    await frames(page, 20);
    const nextYear = shiftPeriod('year', periodStart('year', TODAY), 1).slice(0, 4);
    const grid = await tid(page, 'calendar-swipe').boundingBox();
    if (!grid) throw new Error('no year grid');
    const release = await hold(page, 320, Math.round(Math.max(grid.y, 300) + 40), HALF_LEFT);
    await frames(page, 5);
    const january = `[data-testid="year-day-${nextYear}-01-15"]`;
    const beside = await page
      .locator(`[data-testid="tab-swipe-preview-next"] ${january}`)
      .boundingBox();
    // January is in sight beside the grid, right below the tabs, not scrolled away above them.
    expect(beside?.y ?? 0).toBeGreaterThan(150);
    expect(beside?.y ?? 0).toBeLessThan(450);
    const read = await record(page, { january: { selector: january } });
    await release();
    await expect(page).toHaveURL(new RegExp(`tag=${nextYear}-01-01`));
    await frames(page, 40);
    const shots = await read();
    // From the first frame it is drawn, the landed January stands where the preview showed it.
    const drawn = shots.filter((frame) => frame.shots.january !== null);
    expect(drawn.length).toBeGreaterThan(10);
    for (const frame of drawn) {
      expect(Math.abs((frame.shots.january?.top ?? 0) - (beside?.y ?? 0))).toBeLessThanOrEqual(2);
    }
  });
});

test.describe('REQ-006: a tab reached by a swipe keeps its place (Enrico, 05.12.)', () => {
  test('AC-015: back to the scrolled recipes, preview and page stand at the remembered place, the search row slid away, nothing changes when it lands', async ({
    page,
  }) => {
    await open(page, '/erleben');
    await contentReady(page);
    const searchAtRest = (await tid(page, 'recipe-search').boundingBox())?.y ?? 0;
    const tabsAtRest = (await tid(page, 'food-switch').boundingBox())?.y ?? 0;
    // Scrolled like a finger does it, so the row slides away and the place is remembered.
    for (const dy of [-120, -120, -120, -120]) {
      await page.mouse.move(200, 600);
      await page.mouse.wheel(0, -dy);
      await frames(page, 4);
    }
    await frames(page, 20);
    const remembered = await tid(page, 'recipe-list').evaluate((element) => element.scrollTop);
    expect(remembered).toBeGreaterThan(300);
    await (
      await hold(page, 320, 600, QUICK)
    )();
    await expect(page).toHaveURL(/ansicht=restaurants/);
    await frames(page, 20);
    const back = [6, 14, 30, 60, 100, 140, 170, 195];
    const release = await hold(page, 100, 600, back);
    await frames(page, 5);
    const read = await record(page, {
      besideList: { selector: '[data-testid="recipe-list"]', beside: true },
      besideSearch: { selector: '[data-testid="recipe-search"]', beside: true },
      list: { selector: '[data-testid="recipe-list"]' },
      search: { selector: '[data-testid="recipe-search"]' },
      tabs: { selector: '[data-testid="food-switch"]' },
    });
    await frames(page, 3);
    await release();
    await expect(page).not.toHaveURL(/ansicht=restaurants/);
    await frames(page, 40);
    const shots = await read();
    const arrived = firstFrame(shots, (frame) => !frame.url.includes('ansicht=restaurants'));
    expect(arrived).toBeGreaterThan(0);
    // Beside the content: the list at its place, the row slid away under the tabs.
    for (const frame of shots.slice(0, arrived)) {
      if (!frame.shots.besideList) continue;
      expect(Math.abs(frame.shots.besideList.scroll - remembered)).toBeLessThanOrEqual(1);
      expect(frame.shots.besideSearch?.top ?? 0).toBeLessThan(searchAtRest - 30);
    }
    // Arrived: the same place and the row still away, from the first frame on; the tabs never move.
    for (const frame of shots.slice(arrived)) {
      if (!frame.shots.list || frame.shots.besideList) continue;
      expect(Math.abs(frame.shots.list.scroll - remembered)).toBeLessThanOrEqual(1);
      expect(frame.shots.search?.top ?? 0).toBeLessThan(searchAtRest - 30);
    }
    for (const frame of shots) {
      expect(Math.abs((frame.shots.tabs?.top ?? tabsAtRest) - tabsAtRest)).toBeLessThanOrEqual(1);
    }
  });
});

test.describe('REQ-007: no empty frame', () => {
  test('AC-017: from "Restaurants" to "Rezepte" by tap, every frame shows a search row under the tabs', async ({
    page,
  }) => {
    await open(page, '/erleben?ansicht=restaurants');
    await contentReady(page);
    const read = await record(page, {
      recipes: { selector: '[data-testid="recipe-search"]' },
      restaurants: { selector: '[data-testid="restaurant-search"]' },
    });
    await tid(page, 'food-switch-recipes').click();
    await expect(page).not.toHaveURL(/ansicht=restaurants/);
    await frames(page, 20);
    const shots = await read();
    const shown = (shot: Shot | undefined) =>
      !!shot && shot.opacity > 0.9 && shot.top > 60 && shot.top < 400;
    for (const frame of shots) {
      expect(shown(frame.shots.recipes) || shown(frame.shots.restaurants)).toBe(true);
    }
  });

  test('AC-018: on reload the Tagesleiste stands below the bar in the first frame', async ({
    page,
  }) => {
    await open(page, '/');
    await contentReady(page);
    await page.addInitScript(() => {
      const store = window as unknown as { __first?: { bar: number; strip: number } };
      const loop = () => {
        const bar = document.querySelector('[data-testid="today-header-bar"]');
        const strip = document.querySelector('[data-testid="today-week"]');
        if (bar && strip && !store.__first) {
          store.__first = {
            bar: bar.getBoundingClientRect().bottom,
            strip: strip.getBoundingClientRect().top,
          };
        }
        if (!store.__first) requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    });
    await page.reload();
    await contentReady(page);
    const first = await page.evaluate(
      () => (window as unknown as { __first?: { bar: number; strip: number } }).__first,
    );
    expect(first).toBeDefined();
    expect(first?.strip ?? 0).toBeGreaterThan((first?.bar ?? 0) + 20);
  });
});

test.describe('REQ-009: reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('AC-021: the next day fades in over several frames and does not slide', async ({ page }) => {
    await open(page, '/');
    await contentReady(page);
    const { x, y } = await onDay(page);
    const read = await record(page, { meals: { selector: '[data-testid="today-meals"]' } });
    await (
      await hold(page, x, y, QUICK)
    )();
    await expect(page).toHaveURL(new RegExp(`tag=${day(1)}`));
    await frames(page, 30);
    const shots = await read();
    // Runde 2 (U-36): the new day itself fades in over several frames, and no frame is empty.
    const arrived = firstFrame(shots, (frame) => frame.url.includes(`tag=${day(1)}`));
    const half = shots.slice(arrived).filter((frame) => {
      const opacity = frame.shots.meals?.opacity ?? 1;
      return opacity > 0.05 && opacity < 0.95;
    });
    expect(half.length).toBeGreaterThanOrEqual(3);
    for (const frame of shots.slice(releaseOf(shots))) {
      expect(frame.shots.meals?.opacity ?? 0).toBeGreaterThan(0.2);
    }
    const lefts = new Set(shots.map((frame) => Math.round(frame.shots.meals?.left ?? 0)));
    expect(lefts.size).toBe(1);
  });
});

// ---------- Runde 2 (UX-Review 2, 05.12.2026) ----------

test.describe('REQ-010: the calendar opens at today; only a swipe lands at the start', () => {
  test('AC-025 (N-01): from the tab bar the week shows today right under the navigation', async ({
    page,
  }) => {
    const weekday = new Date(`${TODAY}T12:00:00`).getDay();
    // A Monday is the week's first day anyway; a Sunday may not scroll that far.
    test.skip(weekday === 1 || weekday === 0, 'today is the first or last day of the week');
    await open(page, '/');
    await contentReady(page);
    await tid(page, 'tab-kalender').click();
    await settle(page);
    const nav = await tid(page, 'calendar-phone-nav').boundingBox();
    await expect
      .poll(async () => (await tid(page, `day-${TODAY}`).boundingBox())?.y ?? 9999)
      .toBeLessThan((nav?.y ?? 0) + (nav?.height ?? 0) + 80);
  });
});

test.describe('REQ-011: the overview names the shown day after every way back', () => {
  test('AC-026 (N-02): swiped to tomorrow and tapped back to today, title and Tagesleiste show today', async ({
    page,
  }) => {
    await open(page, '/');
    await contentReady(page);
    const title = (await tid(page, 'today-header').textContent()) ?? '';
    const { x, y } = await onDay(page);
    await (
      await hold(page, x, y, QUICK)
    )();
    await expect(page).toHaveURL(new RegExp(`tag=${day(1)}`));
    await frames(page, 20);
    await tid(page, `today-week-${TODAY}`).click();
    await expect(page).not.toHaveURL(/tag=/);
    await frames(page, 30);
    await expect(tid(page, 'today-header')).toHaveText(title);
    await expect(tid(page, 'today-week-today')).toBeDisabled();
  });

  test('AC-027 (N-03): a day reached by a day swipe does not fade, even if a week swipe reached it before', async ({
    page,
  }) => {
    await open(page, '/');
    await contentReady(page);
    await settle(page);
    const strip = await tid(page, 'today-week').boundingBox();
    if (!strip) throw new Error('no Tagesleiste');
    const onStrip = Math.round(strip.y + strip.height / 2);
    const RIGHT = QUICK.map((dx) => -dx);
    await (
      await hold(page, 320, onStrip, QUICK)
    )();
    await expect(page).toHaveURL(new RegExp(`tag=${day(7)}`));
    await frames(page, 20);
    await (
      await hold(page, 60, onStrip, RIGHT)
    )();
    await expect(page).not.toHaveURL(/tag=/);
    await frames(page, 20);
    const { x, y } = await onDay(page);
    await (
      await hold(page, x, y, QUICK)
    )();
    await expect(page).toHaveURL(new RegExp(`tag=${day(1)}`));
    await frames(page, 20);
    const read = await record(page, { meals: { selector: '[data-testid="today-meals"]' } });
    await (
      await hold(page, 60, y, RIGHT)
    )();
    await expect(page).not.toHaveURL(/tag=/);
    await frames(page, 30);
    const shots = await read();
    for (const frame of shots) {
      if (frame.shots.meals) expect(frame.shots.meals.opacity).toBeGreaterThan(0.95);
    }
  });

  test('AC-028 (U-04): on the Tagesleiste the old day starts to fade on release and the page is never empty', async ({
    page,
  }) => {
    await open(page, '/');
    await contentReady(page);
    await settle(page);
    const strip = await tid(page, 'today-week').boundingBox();
    if (!strip) throw new Error('no Tagesleiste');
    const read = await record(page, { meals: { selector: '[data-testid="today-meals"]' } });
    await (
      await hold(page, 320, Math.round(strip.y + strip.height / 2), QUICK)
    )();
    await expect(page).toHaveURL(new RegExp(`tag=${day(7)}`));
    await frames(page, 30);
    const shots = await read();
    const release = releaseOf(shots);
    const arrived = firstFrame(shots, (frame) => frame.url.includes(`tag=${day(7)}`));
    const fading = firstFrame(shots, (frame) => (frame.shots.meals?.opacity ?? 1) < 0.95, release);
    expect(fading).toBeGreaterThanOrEqual(release);
    // Dimming by the time the new day is drawn at the latest: it never comes in at full strength.
    expect(fading).toBeLessThanOrEqual(arrived);
    for (const frame of shots.slice(release)) {
      expect(frame.shots.meals?.opacity ?? 0).toBeGreaterThan(0.2);
    }
  });
});

test.describe('REQ-012: months swipe as calmly as weeks (Enrico, 05.12.)', () => {
  test('AC-029, AC-031 (N-04): the weekday heads stay in place while a month swipes, and nothing moves after the halt', async ({
    page,
  }) => {
    await open(page, '/kalender?ansicht=monat');
    await contentReady(page);
    await frames(page, 20);
    const nextMonth = shiftPeriod('month', periodStart('month', TODAY), 1);
    const day15 = `${nextMonth.slice(0, 8)}15`;
    const heads = (await tid(page, 'month-weekday-heads').boundingBox())?.y ?? 0;
    const grid = await tid(page, 'calendar-swipe').boundingBox();
    if (!grid) throw new Error('no month grid');
    const read = await record(page, {
      heads: { selector: '[data-testid="month-weekday-heads"]' },
      besideHeads: { selector: '[data-testid="month-weekday-heads"]', beside: true },
      day: { selector: `[data-testid="month-day-${day15}"]` },
      besideDay: { selector: `[data-testid="month-day-${day15}"]`, beside: true },
    });
    const release = await hold(page, 320, Math.round(grid.y + 120), HALF_LEFT);
    await frames(page, 5);
    await release();
    await expect(page).toHaveURL(new RegExp(`tag=${nextMonth}`));
    await frames(page, 40);
    const shots = await read();
    // The weekday heads of the month and of its neighbour stand where they stood at rest.
    for (const frame of shots) {
      for (const shot of [frame.shots.heads, frame.shots.besideHeads]) {
        if (shot) expect(Math.abs(shot.top - heads)).toBeLessThanOrEqual(1);
      }
    }
    // The next month's 15th stands where its neighbour drew it, from the first frame on (AC-030).
    const beside = [...shots].reverse().find((frame) => frame.shots.besideDay)?.shots.besideDay;
    expect(beside).toBeTruthy();
    for (const frame of shots) {
      if (frame.shots.day) {
        expect(Math.abs(frame.shots.day.top - (beside?.top ?? 0))).toBeLessThanOrEqual(2);
      }
    }
  });

  test('AC-032: on the desktop › pages the month without the weekday heads moving', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, '/kalender?ansicht=monat');
    await contentReady(page);
    await frames(page, 20);
    const heads = (await tid(page, 'month-weekday-heads').boundingBox())?.y ?? 0;
    const read = await record(page, { heads: { selector: '[data-testid="month-weekday-heads"]' } });
    await tid(page, 'week-next').click();
    await frames(page, 30);
    const shots = await read();
    for (const frame of shots) {
      if (frame.shots.heads) expect(Math.abs(frame.shots.heads.top - heads)).toBeLessThanOrEqual(1);
    }
  });
});
