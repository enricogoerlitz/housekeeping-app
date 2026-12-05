import type { WebSearchReply } from '@housekeeping/core';
import type { Page } from '@playwright/test';

import { ACTIVE, expect, only, open, test, tid, tidPrefix } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0076, tasks 1–3 on the desktop: rows and cards answer to the mouse, equally tall rows,
// tiles that open beside themselves, no line under the header, and dragging that lands where the
// gap shows. Nothing here changes the demo: the areas go back to their order.

only('desktop');

const AREAS = [
  { route: '/erleben', view: 'recipe-view', link: '/rezept/' },
  { route: '/erleben?ansicht=restaurants', view: 'restaurant-view', link: '/restaurant/' },
  { route: '/erleben?ansicht=aktivitaeten', view: 'activity-view', link: '/aktivitaet/' },
] as const;

const HITS: WebSearchReply = {
  provider: 'serper',
  query: 'Spaghetti',
  results: [
    { url: 'https://www.chefkoch.de/rezepte/1', title: 'Spaghetti', source: 'chefkoch.de' },
  ],
};

const links = (page: Page, href: string) => page.locator(`a[href^="${href}"]${ACTIVE}`);
/** The colour of the card's surface, the first child of its press area. */
const surface = (page: Page, selector: string) =>
  page
    .locator(`${selector}${ACTIVE}`)
    .first()
    .evaluate((node) => getComputedStyle(node.firstElementChild!).backgroundColor);

test('AC-005: today’s planned cards and the rows of the lists change their surface under the mouse', async ({
  page,
}) => {
  await open(page, '/');
  const meal = '[data-testid^="today-meal-"]';
  const before = await surface(page, meal);
  await page.locator(`${meal}${ACTIVE}`).first().hover();
  await expect.poll(() => surface(page, meal)).not.toBe(before);

  for (const { route, view, link } of AREAS) {
    await open(page, route);
    await tid(page, `${view}-list`).click();
    const row = `a[href^="${link}"]`;
    await page.mouse.move(5, 5);
    const rest = await surface(page, row);
    await links(page, link).first().hover();
    await expect.poll(() => surface(page, row)).not.toBe(rest);
  }
});

test('AC-005: a hit of the web search changes its surface under the mouse', async ({ page }) => {
  await page.route('**/functions/v1/web-search', (route) => route.fulfill({ json: HITS }));
  await open(page, '/erleben?fenster=neu');
  await tid(page, 'new-recipe-title').fill('Spaghetti');
  await tid(page, 'new-recipe-title').press('Enter');
  const card = tid(page, 'new-recipe-web-card-0');
  const colour = () => card.evaluate((node) => getComputedStyle(node).backgroundColor);
  await expect(card).toBeVisible();
  await page.mouse.move(5, 5);
  const rest = await colour();
  await card.hover();
  await expect.poll(colour).not.toBe(rest);
});

test('AC-006: the rows of all three lists are equally tall (≥ 104 px) with a photo of 80 px', async ({
  page,
}) => {
  const heights = new Set<number>();
  for (const { route, view, link } of AREAS) {
    await open(page, route);
    await tid(page, `${view}-list`).click();
    await expect(links(page, link).first()).toBeVisible();
    const rows = await links(page, link).evaluateAll((nodes) =>
      nodes.map((node) => {
        const card = node.firstElementChild!;
        return {
          height: Math.round(card.getBoundingClientRect().height),
          photo: card.firstElementChild!.getBoundingClientRect().width,
        };
      }),
    );
    for (const row of rows) {
      heights.add(row.height);
      expect(row.photo).toBe(80);
    }
  }
  expect(heights.size).toBe(1);
  expect([...heights][0]).toBeGreaterThanOrEqual(104);
});

test('AC-007 / AC-008: the window button opens a tile beside the tiles, then every tile does, until it is closed', async ({
  page,
}) => {
  const lasagne = `recipe-card-${seedIds['rec-lasagne']}`;
  const salad = `recipe-card-${seedIds['rec-gemischter-salat']}`;
  await open(page, '/erleben');
  await tid(page, 'recipe-view-tiles').click();
  await tid(page, `${lasagne}-beside`).click();
  await expect(tid(page, 'recipe-title')).toHaveText('Lasagne');
  await expect(tid(page, lasagne)).toHaveAttribute('aria-selected', 'true');
  await expect(tid(page, lasagne)).toBeInViewport();
  await expect(page.locator(`[data-testid$="-beside"]${ACTIVE}`)).toHaveCount(0);

  const scrollTop = () => tid(page, 'recipe-list').evaluate((node) => node.scrollTop);
  await tid(page, 'recipe-list').evaluate((node) => {
    node.scrollTop += 40;
  });
  const place = await scrollTop();
  // The mouse presses where the tile shows: Playwright's click() would first scroll a tile that the
  // list cuts at its edge (the order "Zuletzt gekocht" follows the weekday of the seed) fully into
  // view itself, which is not the list moving.
  const tile = await tid(page, salad).boundingBox();
  const view = await tid(page, 'recipe-list').boundingBox();
  if (!tile || !view) throw new Error('the tile or the list has no box');
  const top = Math.max(tile.y, view.y);
  const bottom = Math.min(tile.y + tile.height, view.y + view.height);
  expect(bottom - top).toBeGreaterThan(40);
  await page.mouse.click(tile.x + tile.width / 2, (top + bottom) / 2);
  await expect(tid(page, 'recipe-title')).toHaveText('Gemischter Salat');
  await expect(page).toHaveURL(/\/erleben\?.*rezept=/);
  expect(await scrollTop()).toBe(place);

  // Spec 0074, AC-007 stays: Cmd or Ctrl opens the page in a new tab, also while something is open.
  const tab = page.context().waitForEvent('page');
  await tid(page, lasagne).click({ modifiers: ['ControlOrMeta'] });
  await (await tab).close();
  await expect(tid(page, 'recipe-title')).toHaveText('Gemischter Salat');

  await tid(page, 'recipe-close').click();
  await expect(tid(page, 'recipes-split')).toHaveCount(0);
  await tid(page, salad).click();
  await expect(page).toHaveURL(/\/rezept\//);
});

test('AC-007: restaurants and activities open beside their tiles too', async ({ page }) => {
  for (const [route, view, split] of [
    ['/erleben?ansicht=restaurants', 'restaurant-view', 'restaurants-split'],
    ['/erleben?ansicht=aktivitaeten', 'activity-view', 'activities-split'],
  ] as const) {
    await open(page, route);
    await tid(page, `${view}-tiles`).click();
    await page.locator(`[data-testid$="-beside"]${ACTIVE}`).first().click();
    await expect(tid(page, split)).toBeVisible();
    await expect(page.locator(`[data-testid$="-beside"]${ACTIVE}`)).toHaveCount(0);
  }
});

test('AC-009: scrolled, no line stands under the header', async ({ page }) => {
  for (const [route, list] of [
    ['/erleben', 'recipe-list'],
    ['/artikel', 'articles-list'],
  ] as const) {
    await open(page, route);
    await tid(page, list).evaluate((node) => {
      node.scrollTop = 300;
    });
    const lines = await page.evaluate(
      () =>
        [...document.querySelectorAll('div')].filter((node) => {
          const rect = node.getBoundingClientRect();
          return (
            rect.height === 1 &&
            rect.width > 600 &&
            !node.closest('[inert]') &&
            getComputedStyle(node).opacity !== '0'
          );
        }).length,
    );
    expect(lines).toBe(0);
  }
});

test.describe('areas', () => {
  const order = (page: Page) =>
    tidPrefix(page, 'areas-handle-').evaluateAll((nodes) =>
      nodes.map((node) => (node as HTMLElement).dataset.testid!.replace('areas-handle-', '')),
    );
  const middle = async (page: Page, key: string) => {
    const box = (await tid(page, `areas-handle-${key}`).boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  /** Takes the row to `y` and holds it there; lets go with `page.mouse.up()`. */
  const pull = async (page: Page, key: string, y: number) => {
    const from = await middle(page, key);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x, y, { steps: 10 });
  };
  const moveTo = async (page: Page, key: string, index: number) => {
    const shown = await order(page);
    const at = shown.indexOf(key);
    if (at === index) return;
    const target = await middle(page, shown[index]!);
    await pull(page, key, target.y + (index < at ? -4 : 4));
    // The row is under the pointer, not beside it.
    expect(Math.abs((await middle(page, key)).y - target.y)).toBeLessThan(6);
    await page.mouse.up();
    await expect.poll(async () => (await order(page)).indexOf(key)).toBe(index);
  };

  test('AC-021 / AC-022: 12th, 9th and 7th to the top land there; at the edge the list scrolls along', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1600 });
    await open(page, '/maerkte?ansicht=bereiche');
    await expect(tidPrefix(page, 'areas-handle-').nth(11)).toBeVisible();
    const before = await order(page);
    for (const position of [12, 9, 7]) {
      await moveTo(page, (await order(page))[position - 1]!, 0);
    }

    await page.setViewportSize({ width: 1440, height: 600 });
    const last = (await order(page)).at(-1)!;
    await tid(page, `areas-handle-${last}`).scrollIntoViewIfNeeded();
    const first = tid(page, `areas-row-${(await order(page))[0]!}`);
    await expect(first).not.toBeInViewport();
    await pull(page, last, 170);
    await expect(first).toBeInViewport();
    await expect.poll(async () => Math.round((await middle(page, last)).y)).toBe(170);
    await page.mouse.up();
    await expect.poll(async () => (await order(page)).indexOf(last)).toBeLessThan(2);

    await page.setViewportSize({ width: 1440, height: 1600 });
    for (const [index, key] of before.entries()) await moveTo(page, key, index);
    expect(await order(page)).toEqual(before);
  });
});
