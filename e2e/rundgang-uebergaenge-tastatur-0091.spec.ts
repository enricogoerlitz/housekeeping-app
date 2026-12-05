import type { Locator, Page } from '@playwright/test';

import { fakeAgent } from './agent-fake';
import { contentReady, expect, only, open, test, TODAY, tid } from './helpers';

// Spec 0091 — the keyboard and typing on the phone. What Playwright can measure: the search icon
// keeps its size, dragging the results of "Hinzufügen" puts the keyboard away, and the agent's
// field shrinks again. The iOS keyboard itself (Safari pushing the page, the glide, the capital
// at the start) is checked in the iPhone simulator (see the spec's Nachweis). Read-only.

only('phone');
test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

/** Width of the icon left of the field and where the field's text starts. */
async function fieldStart(input: Locator) {
  return input.evaluate((node) => {
    const row = node.parentElement;
    const icon = row?.querySelector('svg')?.getBoundingClientRect();
    return { icon: Math.round(icon?.width ?? 0), text: Math.round(node.getBoundingClientRect().x) };
  });
}

/** A finger on (x, y) moving vertically by `dy` in small steps; the result lifts it. */
async function drag(page: Page, x: number, y: number, dy: number) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  const steps = Math.max(1, Math.round(Math.abs(dy) / 4));
  for (let step = 1; step <= steps; step += 1) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: y + (dy * step) / steps }],
    });
  }
  return async (how: 'touchEnd' | 'touchCancel' = 'touchEnd') => {
    await cdp.send('Input.dispatchTouchEvent', { type: how, touchPoints: [] });
  };
}

const typing = (page: Page) =>
  page.evaluate(() => {
    const active = document.activeElement;
    return active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement;
  });

test('REQ-010, AC-019: the magnifier keeps its size and the text starts where the placeholder did (U-24)', async ({
  page,
}) => {
  await open(page, '/erleben');
  await contentReady(page);
  const search = page.locator('[data-testid="recipe-search"]:visible').first();
  const before = await fieldStart(search);
  expect(before.icon).toBeGreaterThanOrEqual(18);
  await search.fill('La');
  await expect(tid(page, 'recipe-search-clear')).toBeVisible();
  const after = await fieldStart(search);
  expect(after.icon).toBe(before.icon);
  expect(Math.abs(after.text - before.text)).toBeLessThanOrEqual(1);
});

test.describe('REQ-008: dragging the results of "Hinzufügen" puts the keyboard away (U-41)', () => {
  async function openAdd(page: Page) {
    await open(page, '/kalender');
    await contentReady(page);
    await tid(page, `add-${TODAY}`).click();
    await expect(tid(page, 'add-entry-sheet')).toBeVisible();
    const search = tid(page, 'add-entry-search');
    await search.fill('a');
    await search.focus();
    await expect(tid(page, 'add-entry-hits')).toBeVisible();
    expect(await typing(page)).toBe(true);
    // The window glides in (spec 0090): measured mid-way the finger landed elsewhere.
    const hits = tid(page, 'add-entry-hits');
    let last = -1;
    await expect
      .poll(async () => {
        const y = Math.round((await hits.boundingBox())?.y ?? 0);
        const still = y === last;
        last = y;
        return still;
      })
      .toBe(true);
    const box = await hits.boundingBox();
    return { x: (box?.x ?? 0) + 120, y: (box?.y ?? 0) + 60 };
  }

  test('AC-015: a drag of 40 px on the results takes the cursor away', async ({ page }) => {
    const at = await openAdd(page);
    const lift = await drag(page, at.x, at.y, -40);
    await expect.poll(() => typing(page)).toBe(false);
    await lift();
  });

  test('AC-016: a finger that hardly moves keeps the cursor', async ({ page }) => {
    const at = await openAdd(page);
    // Still down (a lifted finger would tap the row): it has not dragged the list.
    const lift = await drag(page, at.x, at.y, -4);
    expect(await typing(page)).toBe(true);
    await lift('touchCancel');
  });
});

test('REQ-011, AC-020: the agent field is one line again once a second line is deleted (U-45)', async ({
  page,
}) => {
  await fakeAgent(page);
  await open(page, '/ki-agent');
  const input = tid(page, 'agent-input');
  await expect(input).toBeVisible();
  const oneLine = (await input.boundingBox())?.height ?? 0;
  await input.fill('Was kochen wir heute?\nEtwas mit Linsen');
  await expect.poll(async () => (await input.boundingBox())?.height ?? 0).toBeGreaterThan(oneLine);
  await input.fill('Was kochen wir heute?');
  await expect.poll(async () => (await input.boundingBox())?.height ?? 0).toBe(oneLine);
});
