import type { Page, Route } from '@playwright/test';

import type { RecipeDraftReply, WebSearchReply } from '@housekeeping/core';

import {
  contentReady,
  createTestHousehold,
  deleteTestHousehold,
  expect,
  nextWeekDay,
  PLAN_ENTRY,
  openInHousehold,
  test,
  tid,
  tidPrefix,
  toastMessage,
  unique,
} from './helpers';

// Spec 0076, REQ-010 to REQ-013: creating with the web search from the calendar, the new articles
// checked in the recipe, two variants on the list and the "Auswahl" in the calendar. Runs in a
// household of its own, deleted afterwards; web search and recipe page are stubbed.

const household = { id: '', name: `Planen ${unique()}` };

test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => {
  household.id = await createTestHousehold(household.name);
});
test.afterAll(async () => {
  if (household.id) await deleteTestHousehold(household.id);
});

const SATURDAY = nextWeekDay(6);
const FRIDAY = nextWeekDay(5);

const start = (page: Page) => openInHousehold(page, household);

/** "Hinzufügen" of a day: phones have one button per day, the desktop grid one per Tageszeit. */
async function openAdd(page: Page, date: string): Promise<void> {
  await page.goto(`/kalender?tag=${date}`);
  await expect(tid(page, 'calendar-screen')).toBeVisible();
  await tidPrefix(page, `add-${date}`).first().click();
  await expect(tid(page, 'add-entry-sheet')).toBeVisible();
}

const CARD = 'https://kueche.example.com/';
async function stubSearch(page: Page, query: string): Promise<void> {
  const reply: WebSearchReply = {
    provider: 'serper',
    query,
    results: [
      {
        url: CARD,
        title: query,
        source: 'kueche.example.com',
        address: 'Karl-Marx-Allee 64, Berlin',
      },
    ],
  };
  await page.route('**/functions/v1/web-search', async (route: Route) => {
    const body = route.request().postDataJSON() as { mode?: string };
    await route.fulfill({ json: body.mode === 'place' ? {} : reply });
  });
  await page.route('**/functions/v1/ai-image*', (route) =>
    route.fulfill({ json: { images: [], failed: 3 } }),
  );
}

const lasagne: RecipeDraftReply = {
  draft: {
    title: 'Lasagne',
    description: 'Geschichtet.',
    servings: 2,
    course: 'main',
    tags: [],
    variants: [{ name: 'Fleisch' }, { name: 'Vegetarisch' }],
    ingredients: [
      { name: 'Lasagneplatten Test', amount: '200 g', diet: 'vegan' },
      { name: 'Rinderhack Test', amount: '300 g', diet: 'meat', variant: 'Fleisch' },
      { name: 'Linsenhack Test', amount: '250 g', diet: 'vegan', variant: 'Vegetarisch' },
    ],
    steps: [{ text: 'Schichten' }],
  },
  sources: [{ url: CARD, kind: 'page', read: true }],
};

test('AC-020: a restaurant found on the web from "Hinzufügen" is planned and in the list', async ({
  page,
}) => {
  const name = `Beef 64 House ${unique()}`;
  await stubSearch(page, name);
  await start(page);
  await openAdd(page, SATURDAY);
  await tid(page, 'add-entry-search').fill(name);
  await tid(page, 'add-entry-new-restaurant').click();
  await expect(tid(page, 'restaurant-name')).toHaveValue(name);
  await tid(page, 'restaurant-web-name-search').click();
  await tid(page, 'restaurant-web-card-0').click();
  await tid(page, 'restaurant-web-take').click();
  await expect(tid(page, 'restaurant-address')).toHaveValue('Karl-Marx-Allee 64, Berlin');
  await tid(page, 'add-entry-new-restaurant-save').click();
  // Spec 0097, REQ-003: created first, then planned in the second step (spec 0172: no hint).
  await expect(tid(page, 'add-entry-chosen')).toContainText(name);
  await tid(page, 'add-entry-save').click();
  await expect(page.locator(PLAN_ENTRY).filter({ hasText: name })).toHaveCount(1);
  await page.goto('/erleben?ansicht=restaurants');
  await expect(page.getByText(name).first()).toBeVisible();
});

test('AC-016, AC-017, AC-020: a recipe from the web with two variants: planned, its articles checked, both on the list', async ({
  page,
}) => {
  await stubSearch(page, 'Lasagne');
  await page.route('**/functions/v1/ai-recipe-draft', (route) => route.fulfill({ json: lasagne }));
  await start(page);
  await openAdd(page, SATURDAY);
  await tid(page, 'add-entry-search').fill('Lasagne');
  await tid(page, 'add-entry-new-recipe').click();
  await tid(page, 'add-entry-recipe-web-name-search').click();
  await tid(page, 'add-entry-recipe-web-card-0').click();
  await tid(page, 'add-entry-recipe-web-take').click();
  await expect(tid(page, 'add-entry-recipe-web-taken')).toContainText('kueche.example.com');
  await tid(page, 'add-entry-new-recipe-save').click();
  // Spec 0097, REQ-003: created first, then planned in the second step (spec 0172: no hint).
  await expect(tid(page, 'add-entry-chosen')).toContainText('Lasagne');
  await tid(page, 'add-entry-save').click();
  await expect(page.locator(PLAN_ENTRY).filter({ hasText: 'Lasagne' })).toHaveCount(1);

  // AC-016: one after the other, without leaving the recipe.
  await page.goto('/erleben');
  await tidPrefix(page, 'recipe-card-').filter({ hasText: 'Lasagne' }).first().click();
  await expect(tid(page, 'recipe-title')).toHaveText('Lasagne');
  const notice = tid(page, 'recipe-needs-review');
  await expect(notice).toContainText('3 Artikel neu aus Rezepten');
  await tid(page, 'recipe-review-articles').click();
  await expect(tid(page, 'article-name')).toHaveValue('Lasagneplatten Test');
  await tid(page, 'article-confirm').click();
  await expect(tid(page, 'article-name')).toHaveValue('Rinderhack Test');
  await tid(page, 'article-confirm').click();
  await expect(tid(page, 'article-name')).toHaveValue('Linsenhack Test');
  await tid(page, 'article-confirm').click();
  await expect(tid(page, 'article-sheet')).toBeHidden();
  await expect(notice).toHaveCount(0);
  await expect(tid(page, 'recipe-title')).toHaveText('Lasagne');

  // AC-017: the shown variant is preset; the other one gets its own counter.
  await tid(page, 'recipe-to-list').click();
  const values = page.locator(
    '[data-testid^="pc-variant-"][data-testid$="-value"]:visible:not([inert] *)',
  );
  await expect(values).toHaveText(['2', '0']);
  const sheet = tid(page, 'pantry-check-sheet');
  await expect(sheet).not.toContainText('Linsenhack Test');
  const plus = page.locator(
    '[data-testid^="pc-variant-"][data-testid$="-plus"]:visible:not([inert] *)',
  );
  await plus.nth(1).click();
  await plus.nth(1).click();
  await expect(values).toHaveText(['2', '2']);
  await expect(sheet.getByText('Lasagneplatten Test', { exact: true })).toHaveCount(1);
  await expect(sheet).toContainText('400 g');
  await expect(sheet).toContainText('300 g');
  await expect(sheet).toContainText('250 g');
  await tid(page, 'pc-apply').click();
  await expect(toastMessage(page)).toHaveText('3 Artikel auf der Liste');
});

test('AC-023: "Rezeptzutaten übernehmen" counts each variant of a chosen recipe', async ({
  page,
}) => {
  await start(page);
  await page.goto('/?fenster=rezeptzutaten');
  const sheet = tid(page, 'pantry-check-sheet');
  await sheet.getByRole('button', { name: /^Lasagne/ }).click();

  // The default variant with the recipe's portions is preset, in step 1 already.
  const chosen = tid(page, 'pick-without-day');
  // Review 03.12., finding 16: from "Neu" only the chosen recipes, no days and no week to page.
  await expect(chosen).toBeVisible();
  await expect(sheet.locator('[data-testid^="pick-kw-"]')).toHaveCount(0);
  await expect(sheet.getByRole('button', { name: 'Vorige sieben Tage' })).toHaveCount(0);
  const counter = (part: 'value' | 'plus' | 'minus') =>
    chosen.locator(`[data-testid*="-variant-"][data-testid$="-${part}"]`);
  await expect(counter('value')).toHaveText(['2', '0']);
  await expect(counter('value').nth(1)).toBeInViewport();
  await expect(chosen).toContainText('Fleisch');
  await expect(chosen).toContainText('Vegetarisch');
  await counter('plus').nth(1).click();
  await counter('plus').nth(1).click();
  await expect(counter('value')).toHaveText(['2', '2']);
  await expect(chosen).toContainText('4 Portionen');

  await tid(page, 'pc-next').click();
  await expect(sheet).toContainText('Was brauchst du wirklich?');
  await expect(sheet.getByText('Lasagneplatten Test', { exact: true })).toHaveCount(1);
  await expect(sheet).toContainText('400 g');
  await expect(sheet).toContainText('300 g');
  await expect(sheet).toContainText('250 g');

  // Back in step 1 the counters are as left; with "Fleisch" at 0 only the vegetarian one remains.
  await tid(page, 'pc-back').click();
  await counter('minus').nth(0).click();
  await counter('minus').nth(0).click();
  await expect(counter('value')).toHaveText(['0', '2']);
  await tid(page, 'pc-next').click();
  await expect(sheet).toContainText('Linsenhack Test');
  await expect(sheet).not.toContainText('Rinderhack Test');

  // No portion at all is no dish; deselected, the recipe shows no counters.
  await tid(page, 'pc-back').click();
  await counter('minus').nth(1).click();
  await counter('minus').nth(1).click();
  await expect(tid(page, 'pc-next')).toBeDisabled();
  await chosen.getByRole('checkbox', { name: /^Lasagne/ }).click();
  await expect(counter('value')).toHaveCount(0);
});

test('AC-018, AC-019: the "Auswahl" in the calendar; a tap plans and takes it out, "Rückgängig" brings it back', async ({
  page,
}) => {
  await start(page);
  // AC-019: empty, neither button nor section.
  await openAdd(page, FRIDAY);
  await expect(tid(page, 'add-entry-selection')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(tid(page, 'add-entry-sheet')).toBeHidden();
  await expect(tid(page, 'selection-fab')).toHaveCount(0);

  // Two picks: the recipe and the restaurant of the tests before.
  for (const [view, prefix] of [
    ['', 'recipe-card-'],
    ['?ansicht=restaurants', 'restaurant-'],
  ] as const) {
    await page.goto(`/erleben${view}`);
    await tid(page, 'selection-mode').click();
    await tidPrefix(page, prefix)
      // Not the filter chip "Auswahl".
      .and(page.locator('[data-testid$="-selection"]:not([data-testid*="-quick-"])'))
      .first()
      .click();
    await tid(page, 'selection-mode').click();
    // The pick is written before the next page loads.
    await contentReady(page);
  }

  await openAdd(page, FRIDAY);
  const rows = tid(page, 'add-entry-selection').getByRole('button');
  await expect(rows).toHaveCount(2);
  await tid(page, 'add-entry-selection').getByRole('button', { name: 'Lasagne einplanen' }).click();
  await expect(tid(page, 'add-entry-sheet')).toBeHidden();
  await expect(toastMessage(page)).toContainText('„Lasagne“');
  await expect(page.locator(PLAN_ENTRY).filter({ hasText: 'Lasagne' })).toHaveCount(2);
  await expect(tid(page, 'selection-fab')).toHaveAttribute('aria-label', 'Auswahl, 1 Eintrag');

  await page.getByRole('button', { name: 'Rückgängig', exact: true }).click();
  await expect(page.locator(PLAN_ENTRY).filter({ hasText: 'Lasagne' })).toHaveCount(1);
  await expect(tid(page, 'selection-fab')).toHaveAttribute('aria-label', 'Auswahl, 2 Einträge');

  // The button opens the window over the calendar.
  await tid(page, 'selection-fab').click();
  await expect(tid(page, 'selection-sheet')).toBeVisible();
  await expect(page).toHaveURL(/\/kalender.*fenster=auswahl/);
});

test('review 03.12., finding 18: "Hinzufügen" starts in the search; on phones "Neu" comes with typing', async ({
  page,
}, info) => {
  await start(page);
  await openAdd(page, FRIDAY);
  await expect(tid(page, 'add-entry-search')).toBeFocused();
  const phone = info.project.name === 'phone';
  await expect(tid(page, 'add-entry-new')).toHaveCount(phone ? 0 : 1);
  await page.keyboard.type('Paella');
  await expect(tid(page, 'add-entry-new-recipe')).toHaveText(/„Paella“ als Rezept anlegen/);
});
