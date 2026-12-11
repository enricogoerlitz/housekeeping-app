import type { Page } from '@playwright/test';

import { day, expect, isPhone, open, test, tid } from './helpers';

// Spec 0129: "Übersicht" in the tab bar (phone) and the sidebar (desktop) behaves like
// "Kalender" (spec 0114, REQ-015): from another section it opens the day left, on another day it
// goes to today. Only navigation; no data is created.

const overviewTab = (page: Page) => tid(page, isPhone(page) ? 'tab-index' : 'nav-index');
const calendarTab = (page: Page) => tid(page, isPhone(page) ? 'tab-kalender' : 'nav-kalender');

/** The scroll offset of the page that is shown (the scroll area with the biggest offset). */
async function scrolledBy(page: Page): Promise<number> {
  return page.evaluate(() =>
    Math.max(
      0,
      ...[...document.querySelectorAll('div')]
        .filter((d) => d.getClientRects().length > 0 && d.scrollHeight > d.clientHeight + 4)
        .map((d) => d.scrollTop),
    ),
  );
}

async function atToday(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/$/);
  await expect(tid(page, 'today-week-today')).toBeDisabled();
}

test.describe('REQ-001: a tap on "Übersicht" in the overview goes to today', () => {
  test('AC-001 / AC-005: nine days ahead, the tab goes to today', async ({ page }) => {
    await open(page, `/?tag=${day(9)}`);
    await expect(tid(page, 'today-week-today')).toBeEnabled();
    await overviewTab(page).click();
    await atToday(page);
  });

  test("AC-002: tomorrow, within today's seven days, the tab goes to today", async ({ page }) => {
    await open(page, `/?tag=${day(1)}`);
    await expect(tid(page, 'today-week-today')).toBeEnabled();
    await overviewTab(page).click();
    await atToday(page);
  });

  test('AC-003: at today it stays and scrolls to the top', async ({ page }) => {
    await open(page, '/');
    const size = page.viewportSize() ?? { width: 390, height: 844 };
    await page.mouse.move(size.width / 2, size.height / 2);
    await page.mouse.wheel(0, 900);
    await expect.poll(() => scrolledBy(page)).toBeGreaterThan(50);
    await overviewTab(page).click();
    await expect.poll(() => scrolledBy(page)).toBe(0);
    await atToday(page);
  });
});

test.describe('REQ-002: from another section, the day left', () => {
  test('AC-006: the first tap opens the day left, the second goes to today', async ({ page }) => {
    await open(page, `/?tag=${day(9)}`);
    await calendarTab(page).click();
    await expect(page).toHaveURL(/\/kalender/);
    await overviewTab(page).click();
    await expect(page).toHaveURL(new RegExp(`/\\?tag=${day(9)}$`));
    await expect(tid(page, 'today-week-today')).toBeEnabled();
    await overviewTab(page).click();
    await atToday(page);
  });
});
