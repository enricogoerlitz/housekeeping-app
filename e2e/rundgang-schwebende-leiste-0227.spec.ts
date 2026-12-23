import type { Page } from '@playwright/test';

import { expect, only, open, test, tid } from './helpers';

// Spec 0227: on phones the navigation floats over the page. Only navigation; no data is created.

test.describe('Schwebende Leiste (spec 0227)', () => {
  only('phone');

  /** The bar, and the lowest button, link or text the shown page draws, scrolled to its end. */
  async function atEnd(page: Page): Promise<{ bar: number; lowest: number; area: number }> {
    return page.evaluate(async () => {
      const shown = (element: Element) =>
        element.getClientRects().length > 0 && !element.closest('[inert]');
      const areas = [...document.querySelectorAll<HTMLElement>('[role="main"] div')].filter(
        (div) => shown(div) && /auto|scroll/.test(getComputedStyle(div).overflowY),
      );
      const area = areas.find((div) => div.clientHeight > innerHeight / 2);
      if (!area) throw new Error('no scroll area');
      // A long list draws more as it scrolls, later on a slow machine: until its end stood still at
      // the bottom for ten looks, at least the 12 rounds, at most 12 s.
      let still = 0;
      let height = 0;
      for (let round = 0; round < 100 && (round < 12 || still < 10); round += 1) {
        const atBottom = area.scrollTop + area.clientHeight >= area.scrollHeight - 1;
        still = atBottom && area.scrollHeight === height ? still + 1 : 0;
        height = area.scrollHeight;
        area.scrollTop = area.scrollHeight;
        await new Promise((done) => setTimeout(done, 120));
      }
      const bar = [...document.querySelectorAll('[role="navigation"]')].find(shown);
      const texts = [...area.querySelectorAll('[dir="auto"], [role="button"], a')].filter(shown);
      return {
        bar: bar?.getBoundingClientRect().top ?? 0,
        lowest: Math.max(...texts.map((text) => text.getBoundingClientRect().bottom)),
        area: area.getBoundingClientRect().bottom,
      };
    });
  }

  for (const route of ['/', '/rezepte', '/haushalt', '/verwalten', '/artikel', '/einstellungen'])
    test(`AC-008: "${route}" runs on under the bar and ends above it`, async ({ page }) => {
      await open(page, route);
      const { bar, lowest, area } = await atEnd(page);
      // A list reaches a little further, for the focus ring of its items.
      expect(area).toBeGreaterThanOrEqual(page.viewportSize()?.height ?? 0);
      expect(lowest).toBeLessThanOrEqual(bar);
    });

  test('AC-001: at 360 px every target is at least 44 pt wide and high', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await open(page, '/');
    for (const key of ['index', 'rezepte', 'kalender', 'liste', 'haushalt']) {
      const box = await tid(page, `tab-${key}`).boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeGreaterThanOrEqual(44);
    }
  });

  test('AC-003: holding "Erleben" shows its name and stays on the page', async ({ page }) => {
    await open(page, '/');
    const box = await tid(page, 'tab-rezepte').boundingBox();
    const cdp = await page.context().newCDPSession(page);
    const point = { x: (box?.x ?? 0) + 20, y: (box?.y ?? 0) + 20 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await expect(page.getByRole('tooltip')).toHaveText('Erleben');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.getByRole('tooltip')).toHaveCount(0);
    await expect(tid(page, 'today-screen')).toBeVisible();
  });

  test('AC-014, AC-001: "Was fehlt?" is the upper row of the bar’s glass, as wide as the rows', async ({
    page,
  }) => {
    await open(page, '/liste');
    const dock = await tid(page, 'bar-dock').boundingBox();
    const field = await tid(page, 'smart-input').boundingBox();
    const tab = await tid(page, 'tab-liste').boundingBox();
    const row = await page.locator('[data-testid^="item-"]:visible').first().boundingBox();
    if (!dock || !field || !tab || !row) throw new Error('not laid out');
    expect(dock.y).toBeLessThan(field.y);
    expect(field.y + field.height).toBeLessThanOrEqual(tab.y);
    expect(tab.y + tab.height).toBeLessThan(dock.y + dock.height);
    expect(Math.abs(dock.x - row.x)).toBeLessThanOrEqual(1);
    // One pane: the bar draws no glass of its own.
    await expect(tid(page, 'bar-glass')).toHaveCSS('opacity', '0');
  });
});
