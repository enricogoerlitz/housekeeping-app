import { randomUUID } from 'node:crypto';

import type { Page } from '@playwright/test';

import { periodStart, shiftPeriod } from '@housekeeping/core';

import {
  TODAY,
  accessToken,
  createTestHousehold,
  day,
  deleteTestHousehold,
  expect,
  goOffline,
  only,
  openInHousehold,
  rpc,
  settle,
  test,
  tid,
  toastMessage,
  unique,
} from './helpers';
import { seedIds } from './seed-ids';

// Spec 0106 "Runde 10.12.": "Eintrag öffnen" in "Wie war's?", the entry window stays open while
// its recipe is on top, "Auf die Liste" in the entry window and the phone calendar paging on every
// swipe. A household of its own, deleted afterwards.

only('phone');
test.use({
  viewport: { width: 390, height: 844 },
  screen: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
});

const SYNC = { timeout: 30_000 };
const household = { id: '', name: `E2E Runde 1012 ${unique()}` };
const [pumpkin, risotto, yesterday, parked, mallorca] = [
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
];

test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => {
  household.id = await createTestHousehold(household.name);
  const token = await accessToken('enrico');
  const pulled = await rpc<{
    small: { households: { id: string; meal_slots: { id: string }[] }[] };
  }>(token, 'sync_pull', { p_request: { households: {} } });
  const slots = pulled.small.households.find((row) => row.id === household.id)?.meal_slots ?? [];
  const slotId = slots.at(-1)?.id;
  const entry = (id: string, date: string | null) => ({
    kind: 'insert',
    table: 'meal_plan_entries',
    row: {
      id,
      date,
      slot_id: slotId,
      kind: 'recipe',
      recipe_id: risotto,
      eater_ids: [],
      portions: 2,
      sort: 0,
    },
  });
  await rpc(token, 'apply_changes', {
    p_household_id: household.id,
    p_ops: [
      {
        kind: 'insert',
        table: 'articles',
        row: {
          id: pumpkin,
          name: 'Kürbis E2E',
          name_key: 'kürbis e2e',
          is_pantry: false,
          needs_review: false,
        },
      },
      {
        kind: 'insert',
        table: 'recipes',
        row: {
          id: risotto,
          title: 'Kürbis-Risotto',
          kind: 'recipe',
          servings: 2,
          ingredients: [
            {
              id: randomUUID(),
              articleId: pumpkin,
              amount: { text: '1', qty: 1 },
              shoppingRule: 'recipeAmount',
            },
          ],
        },
      },
      entry(yesterday, day(-1)),
      entry(parked, null),
      {
        kind: 'insert',
        table: 'trips',
        row: { id: mallorca, from_on: day(-6), to_on: day(-2), note: 'Mallorca', draft: false },
      },
      {
        kind: 'insert',
        table: 'trip_members',
        row: { id: randomUUID(), trip_id: mallorca, member_id: seedIds['m-enrico'] },
      },
    ],
  });
});
test.afterAll(async () => {
  if (household.id) await deleteTestHousehold(household.id);
});

/** Remembers every element with one of `ids` that was ever in the page, however briefly. */
async function watchFor(page: Page, ids: string[]): Promise<() => Promise<string[]>> {
  await page.evaluate((watched) => {
    const seen = new Set<string>();
    (window as unknown as { seenIds: Set<string> }).seenIds = seen;
    const check = () => {
      for (const id of watched) if (document.querySelector(`[data-testid="${id}"]`)) seen.add(id);
    };
    new MutationObserver(check).observe(document.body, { childList: true, subtree: true });
    check();
  }, ids);
  return () => page.evaluate(() => [...(window as unknown as { seenIds: Set<string> }).seenIds]);
}

/**
 * Every change of where `id` stands, frame by frame, from now on: its top edge while visible, else
 * "hidden". A window that slides in again shows as several tops.
 */
async function trackPlace(page: Page, id: string): Promise<() => Promise<string[]>> {
  await page.evaluate((watched) => {
    const changes: string[] = [];
    (window as unknown as { places: string[] }).places = changes;
    const frame = () => {
      const shown = [...document.querySelectorAll(`[data-testid="${watched}"]`)].find(
        (node) =>
          !node.closest('[inert]') &&
          node.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
      );
      const now = shown ? `top ${Math.round(shown.getBoundingClientRect().top)}` : 'hidden';
      if (changes.at(-1) !== now) changes.push(now);
      requestAnimationFrame(frame);
    };
    frame();
  }, id);
  return () => page.evaluate(() => (window as unknown as { places: string[] }).places);
}

/** The entry window is visible: the one not hidden behind another page. */
const shownSheet = (page: Page) =>
  page.locator('[data-testid="entry-sheet"]:not([inert] *):visible').first();

/**
 * Back as iOS's edge swipe does it: a touch from the left edge that the system takes over
 * (touchcancel), then the history goes back. The app then slides nothing itself (spec 0034,
 * REQ-003), so a window that mounts anew would slide in.
 */
async function systemSwipeBack(page: Page): Promise<void> {
  await page.evaluate(() => {
    const touch = (x: number) =>
      new Touch({ identifier: 1, target: document.body, clientX: x, clientY: 400 });
    const send = (type: string, x?: number) =>
      document.body.dispatchEvent(
        new TouchEvent(type, {
          bubbles: true,
          touches: x === undefined ? [] : [touch(x)],
          changedTouches: [touch(x ?? 60)],
        }),
      );
    send('touchstart', 4);
    send('touchmove', 30);
    send('touchmove', 60);
    send('touchcancel');
    history.back();
  });
}

/** Opens "Rezept öffnen" from the open window, goes back, and returns the window's places. */
async function roundTrip(page: Page): Promise<string[]> {
  await tid(page, 'entry-open-recipe').last().tap();
  await expect(page).toHaveURL(new RegExp(`/rezept/${risotto}`));
  await expect(tid(page, 'recipe-detail')).toBeVisible();
  // While the recipe is on top the window is not to be seen (AC-007).
  await expect(shownSheet(page)).toHaveCount(0);
  const places = await trackPlace(page, 'entry-sheet');
  await systemSwipeBack(page);
  await expect(shownSheet(page)).toBeVisible();
  await page.waitForTimeout(800);
  return places();
}

test.describe('REQ-001: "Eintrag öffnen" in "Wie war\'s?"', () => {
  test('AC-001: the icon on the card opens the entry window, never the rating window', async ({
    page,
  }) => {
    await openInHousehold(page, household);
    await expect(tid(page, `recap-${yesterday}`)).toBeVisible(SYNC);
    const seen = await watchFor(page, ['recap-sheet']);
    await tid(page, `recap-${yesterday}-entry`).tap();
    await expect(shownSheet(page)).toBeVisible();
    await expect(tid(page, 'entry-done')).toBeVisible();
    expect(await seen()).toEqual([]);
  });

  test('AC-002: from the rating window it closes that one and opens the entry window', async ({
    page,
  }) => {
    await openInHousehold(page, household);
    await expect(tid(page, `recap-${yesterday}`)).toBeVisible(SYNC);
    await tid(page, `recap-${yesterday}-open`).tap();
    await expect(tid(page, 'recap-sheet')).toBeVisible();
    await tid(page, 'recap-sheet-entry').tap();
    await expect(tid(page, 'recap-sheet')).toBeHidden();
    await expect(shownSheet(page)).toBeVisible();
  });

  test('AC-003: a trip opens its trip window', async ({ page }) => {
    await openInHousehold(page, household);
    const row = `recap-trip:${mallorca}`;
    // The trip stands after yesterday's recipe in the stack.
    await expect(tid(page, `recap-${yesterday}`)).toBeVisible(SYNC);
    await tid(page, 'today-recap-next').tap();
    await expect(tid(page, row)).toBeVisible();
    await tid(page, `${row}-entry`).tap();
    await expect(tid(page, 'trip-window')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`reise=${mallorca}`));
  });

  test('AC-005: offline the icon still opens the entry window, its changes greyed out', async ({
    page,
  }) => {
    await openInHousehold(page, household);
    await expect(tid(page, `recap-${yesterday}`)).toBeVisible(SYNC);
    await goOffline(page);
    await tid(page, `recap-${yesterday}-entry`).tap();
    await expect(shownSheet(page)).toBeVisible();
    await expect(shownSheet(page)).toContainText('Offline – zum Bearbeiten brauchst du Netz');
  });
});

test.describe('REQ-002: the entry window stays open under its recipe', () => {
  test('AC-006, AC-008: in the calendar back finds it at once in its place; "Fertig" closes it', async ({
    page,
  }) => {
    await openInHousehold(page, household);
    await page.goto(`/kalender?tag=${day(-1)}&eintrag=${yesterday}`);
    await expect(shownSheet(page)).toBeVisible(SYNC);
    const places = await roundTrip(page);
    expect(places[0]).toBe('hidden');
    expect(places.slice(1)).toHaveLength(1);
    await tid(page, 'entry-done').last().tap();
    await expect(shownSheet(page)).toHaveCount(0);
    await expect(page).not.toHaveURL(/eintrag=/);
  });

  test('AC-007: on the Übersicht it is not over the recipe and back at once', async ({ page }) => {
    await openInHousehold(page, household);
    await expect(tid(page, `recap-${yesterday}`)).toBeVisible(SYNC);
    await tid(page, `recap-${yesterday}-entry`).tap();
    await expect(shownSheet(page)).toBeVisible();
    const places = await roundTrip(page);
    expect(places[0]).toBe('hidden');
    expect(places.slice(1)).toHaveLength(1);
  });
});

test.describe('REQ-003: "Auf die Liste" in the entry window', () => {
  test('AC-009: the pantry check of the recipe, then back in the entry window', async ({
    page,
  }) => {
    await openInHousehold(page, household);
    await page.goto(`/kalender?tag=${day(-1)}&eintrag=${yesterday}`);
    await expect(shownSheet(page)).toBeVisible(SYNC);
    const button = tid(page, 'entry-to-list');
    await expect(button).toHaveAccessibleName('Auf die Liste');
    await button.tap();
    const check = tid(page, 'pantry-check-sheet');
    await expect(check).toBeVisible();
    await expect(check).toContainText('Kürbis E2E');
    await tid(page, 'pc-apply').tap();
    await expect(toastMessage(page)).toHaveText('1 Artikel auf der Liste');
    await expect(shownSheet(page)).toBeVisible();
    await expect(shownSheet(page)).toContainText('Kürbis-Risotto');
  });

  test('AC-010: offline it is greyed out with the hint', async ({ page }) => {
    await openInHousehold(page, household);
    await page.goto(`/kalender?tag=${day(-1)}&eintrag=${yesterday}`);
    await expect(shownSheet(page)).toBeVisible(SYNC);
    await goOffline(page);
    await expect(tid(page, 'entry-to-list')).toBeDisabled();
  });
});

/** A finger on (x, y) that moves sideways by `dx` in steps and lifts. */
async function swipe(page: Page, x: number, y: number, dx: number) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let step = 1; step <= 10; step += 1) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: x + (dx * step) / 10, y }],
    });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
  await settle(page);
}

/** Swipes on the element `id` (scrolled into view), away from the screen's edges. */
async function swipeOn(page: Page, id: string, dx: number) {
  const target = tid(page, id);
  await target.scrollIntoViewIfNeeded();
  await settle(page);
  const box = await target.boundingBox();
  if (!box) throw new Error(id);
  await swipe(page, dx < 0 ? 300 : 90, box.y + Math.min(box.height / 2, 20), dx);
}

/** The line of the view tabs stands under the tab `slug` (week, month, year). */
async function expectLineUnder(page: Page, slug: 'week' | 'month' | 'year') {
  await expect(async () => {
    const line = await tid(page, 'calendar-view-line').boundingBox();
    const tab = await tid(page, `calendar-view-${slug}`).boundingBox();
    if (!line || !tab) throw new Error('no line or tab');
    const middle = line.x + line.width / 2;
    expect(middle).toBeGreaterThan(tab.x);
    expect(middle).toBeLessThan(tab.x + tab.width);
  }).toPass({ timeout: 5_000 });
}

test.describe('REQ-004: on the phone every swipe pages, the view stays', () => {
  test('AC-012: under the month grid ("Vorgemerkt") a swipe left shows the next month', async ({
    page,
  }) => {
    await openInHousehold(page, household);
    await page.goto('/kalender?ansicht=monat');
    await expect(tid(page, 'planned-later-strip')).toBeVisible(SYNC);
    await swipeOn(page, 'planned-later-strip', -220);
    const next = shiftPeriod('month', periodStart('month', TODAY), 1);
    await expect(page).toHaveURL(new RegExp(`tag=${next}`));
    await expect(page).toHaveURL(/ansicht=monat/);
  });

  test('AC-013: on "Vorgemerkt" of the week a swipe left shows the next week', async ({ page }) => {
    await openInHousehold(page, household);
    await page.goto('/kalender');
    await expect(tid(page, 'planned-later')).toBeVisible(SYNC);
    await swipeOn(page, 'planned-later', -220);
    const next = shiftPeriod('week', periodStart('week', TODAY), 1);
    await expect(page).toHaveURL(new RegExp(`tag=${next}`));
    await expect(page).not.toHaveURL(/ansicht=/);
    // The line of the tabs stays under "Woche" (it took the swipe's middle for "Monat").
    await expect(tid(page, 'calendar-view-week')).toHaveAttribute('aria-selected', 'true');
    await expectLineUnder(page, 'week');
  });

  test('AC-014: on "Reisen" of the year a swipe right shows the year before', async ({ page }) => {
    await openInHousehold(page, household);
    await page.goto('/kalender?ansicht=jahr');
    await expect(tid(page, 'year-trips')).toBeVisible(SYNC);
    await swipeOn(page, 'year-trips', 220);
    const before = shiftPeriod('year', periodStart('year', TODAY), -1);
    await expect(page).toHaveURL(new RegExp(`tag=${before}`));
    await expect(page).toHaveURL(/ansicht=jahr/);
    await expectLineUnder(page, 'year');
  });

  test('AC-015: the tabs still change the view', async ({ page }) => {
    await openInHousehold(page, household);
    await page.goto('/kalender');
    await tid(page, 'calendar-view-month').tap();
    await expect(page).toHaveURL(/ansicht=monat/);
  });
});
