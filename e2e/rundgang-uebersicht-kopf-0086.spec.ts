import type { Locator, Page } from '@playwright/test';

import { addDays } from '@housekeeping/core';

import { TODAY, expect, open, settle, test, tid } from './helpers';

// Spec 0086 — "Ruhiger Kopf der Übersicht": on the phone the bar keeps its height, the big date
// slides with the content, the small date blurs into the bar once the big one is under it, and a
// new day blurs in at the same place. Read-only.

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

/** The day's own planned block, not the one of a neighbour drawn beside it. */
const pageMeals = (page: Page) =>
  page.locator('[data-testid="today-meals"]:not([data-testid^="tab-swipe-preview"] *)').first();

/** Scrolls the overview's scroll area to `y` (as far as it goes) and returns where it stands. */
async function scrollTo(page: Page, y: number): Promise<number> {
  const top = await pageMeals(page).evaluate((element, distance) => {
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      const { overflowY } = getComputedStyle(parent);
      if (overflowY === 'auto' || overflowY === 'scroll') {
        parent.scrollTop = distance;
        return parent.scrollTop;
      }
    }
    return -1;
  }, y);
  await settle(page);
  return top;
}

async function topOf(locator: Locator): Promise<number> {
  const box = await locator.boundingBox();
  if (!box) throw new Error('not laid out');
  return box.y;
}

async function heightOf(locator: Locator): Promise<number> {
  const box = await locator.boundingBox();
  if (!box) throw new Error('not laid out');
  return box.height;
}

/** Opacity and filter of the small date in the bar, once its transition is over. */
async function compactLook(page: Page): Promise<{ opacity: string; filter: string }> {
  await page.waitForTimeout(350);
  return tid(page, 'today-header-compact').evaluate((node) => {
    const style = getComputedStyle(node.parentElement as Element);
    return { opacity: style.opacity, filter: style.filter };
  });
}

const tomorrow = addDays(TODAY, 1);

test.describe('REQ-001: only day, household and buttons', () => {
  test('AC-001, AC-003: no greeting on the phone; the household, if any, stands in the bar', async ({
    page,
  }) => {
    await open(page, '/');
    await expect(tid(page, 'today-header')).toHaveText(/^(Mo|Di|Mi|Do|Fr|Sa|So)\., \d{1,2}\. /);
    await expect(page.locator('[data-testid="today-header-subtitle"]')).toHaveCount(0);
    await expect(page.getByText(/^Guten (Morgen|Tag|Abend)/)).toHaveCount(0);
    const bar = tid(page, 'today-header-bar');
    await expect(bar.getByRole('button', { name: 'Profil und Einstellungen' })).toBeVisible();
    // The big date is below the bar, not in it.
    await expect(bar.getByTestId('today-header')).toHaveCount(0);
    expect(await topOf(tid(page, 'today-header'))).toBeGreaterThanOrEqual(
      (await topOf(bar)) + (await heightOf(bar)) - 1,
    );
    // With more than one household the switch is the bar's left part (one tap, AC-002).
    const household = page.locator('[data-testid="overview-household"]');
    if ((await household.count()) > 0) {
      await expect(bar.getByTestId('overview-household')).toBeVisible();
      await household.first().click();
      await expect(tid(page, 'overview-household-sheet')).toBeVisible();
    }
  });

  test('AC-004: the desktop keeps day and greeting', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, '/');
    await expect(tid(page, 'today-header-subtitle')).toBeVisible();
    await expect(tid(page, 'today-header-bar')).toHaveCount(0);
  });
});

test.describe('REQ-002, REQ-003: scrolling without jumps', () => {
  test('AC-005, AC-006, AC-007, AC-008: the content moves exactly with the scroll, the bar keeps its height, the small date comes and goes', async ({
    page,
  }) => {
    await open(page, '/');
    const bar = tid(page, 'today-header-bar');
    const barHeight = await heightOf(bar);
    const meals = pageMeals(page);
    const start = await topOf(meals);
    expect(await compactLook(page)).toMatchObject({ opacity: '0' });

    let reached = 0;
    for (let y = 0; y <= 240; y += 20) {
      reached = await scrollTo(page, y);
      expect(Math.abs((await topOf(meals)) - (start - reached))).toBeLessThanOrEqual(1);
      expect(await heightOf(bar)).toBe(barHeight);
    }
    expect(reached).toBeGreaterThan(100);
    // The big date is under the bar: the small one stands there, sharp.
    expect(await compactLook(page)).toEqual({ opacity: '1', filter: 'blur(0px)' });
    await expect(tid(page, 'today-header-compact')).toHaveText(
      (await tid(page, 'today-header').textContent()) ?? '',
    );

    for (let y = 220; y >= 0; y -= 20) {
      reached = await scrollTo(page, y);
      expect(Math.abs((await topOf(meals)) - (start - reached))).toBeLessThanOrEqual(1);
      expect(await heightOf(bar)).toBe(barHeight);
    }
    expect(await compactLook(page)).toMatchObject({ opacity: '0' });
    expect(await topOf(meals)).toBeCloseTo(start, 0);
  });
});

test.describe('REQ-004: a new day blurs in', () => {
  test('AC-010: tapping tomorrow: the big date changes in place, through a blur', async ({
    page,
  }) => {
    await open(page, '/');
    const title = tid(page, 'today-header');
    const before = await title.textContent();
    const place = await topOf(title);
    await tid(page, `today-week-${tomorrow}`).click();
    // The old value is still there for its way out, then gone.
    await expect(page.locator('[data-swap="old"]').first()).toBeAttached();
    await expect(title).not.toHaveText(before ?? '');
    await expect(page.locator('[data-swap="old"]')).toHaveCount(0);
    expect(await topOf(title)).toBeCloseTo(place, 0);
  });

  test('AC-011: scrolled down, the small date in the bar changes to the new day', async ({
    page,
  }) => {
    await open(page, '/');
    await scrollTo(page, 240);
    expect(await compactLook(page)).toMatchObject({ opacity: '1' });
    // A little back up: the Tagesleiste returns under the bar (spec 0071).
    await scrollTo(page, 100);
    await tid(page, `today-week-${tomorrow}`).click();
    await expect(page).toHaveURL(new RegExp(`tag=${tomorrow}`));
    await expect(tid(page, 'today-header-compact')).toHaveText(
      (await tid(page, 'today-header').textContent()) ?? '',
    );
  });
});
