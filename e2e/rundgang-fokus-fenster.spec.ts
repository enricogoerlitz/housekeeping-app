import type { Page } from '@playwright/test';

import type { WebSearchReply } from '@housekeeping/core';

import {
  contentReady,
  createTestHousehold,
  deleteTestHousehold,
  expect,
  open,
  openInHousehold,
  openManaged,
  test,
  tid,
  unique,
} from './helpers';
import { seedIds } from './seed-ids';

const LASAGNE = seedIds['rec-lasagne'];
const MALLORCA = seedIds['trip-mallorca'];
const KOKOSMILCH = seedIds['art-kokosmilch'];
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';

// Code review 03.12. (release December), section 3: a field that appears after a step change in a
// window that is already open gets the cursor within the tap (`focusAfterChange`, spec 0055
// REQ-001; spec 0033 REQ-006). iOS opens the keyboard only for a focus inside the tap; the window
// hands the cursor out only when it opens, so `autoFocus` alone left these fields without one, or
// gave it a moment later, without the keyboard.

/**
 * Taps `button` and returns the test id of the last element that took the focus while the tap's
 * events were dispatched (from the finger's lift to the end of the click), i.e. within the tap.
 */
async function focusAfterTap(page: Page, button: string): Promise<string | null> {
  await page.evaluate(() => {
    const state = window as { focusInTap?: string | null };
    state.focusInTap = null;
    const record = (event: FocusEvent) => {
      const target = event.target;
      state.focusInTap = target instanceof HTMLElement ? (target.dataset.testid ?? null) : null;
    };
    window.addEventListener(
      'pointerup',
      () => {
        window.addEventListener('focusin', record, true);
        // A timer runs after the whole dispatch of the tap's events.
        setTimeout(() => window.removeEventListener('focusin', record, true), 0);
      },
      { capture: true, once: true },
    );
  });
  await tid(page, button).click();
  return page.evaluate(() => (window as { focusInTap?: string | null }).focusInTap ?? null);
}

test.describe('"+ Hinzufügen" → "Neu"', () => {
  for (const [kind, field] of [
    ['recipe', 'new-recipe-title'],
    ['collection', 'new-recipe-title'],
    ['restaurant', 'restaurant-name'],
    ['activity', 'activity-name'],
  ] as const) {
    test(`"Neu → ${kind}" puts the cursor into its name within the tap`, async ({ page }) => {
      await open(page, '/?fenster=neu-eintrag');
      // A name typed first, so "Neu" offers every kind.
      await tid(page, 'add-entry-search').fill(`Zqx ${unique()}`);
      expect(await focusAfterTap(page, `add-entry-new-${kind}`)).toBe(field);
      await expect(tid(page, field)).toBeFocused();
    });
  }
});

/**
 * A composer that stays open after sending: the field the person types in keeps the cursor and
 * stays the same field (no new one mounted with \`autoFocus\`, so the keyboard does not go and
 * come back on the iPhone).
 */
async function keepsField(page: Page, field: string, button: string): Promise<void> {
  await tid(page, field).evaluate((element) => {
    element.dataset.kept = 'yes';
  });
  expect(await focusAfterTap(page, button)).toBe(field);
  await expect(tid(page, field)).toBeFocused();
  await expect(tid(page, field)).toHaveAttribute('data-kept', 'yes');
}

test('"Zur Sammlung" → "Neue Sammlung" puts the cursor into its name within the tap', async ({
  page,
}) => {
  await open(page, `/rezept/${LASAGNE}?fenster=sammlung`);
  expect(await focusAfterTap(page, 'add-to-collection-new')).toBe('add-to-collection-title');
});

test.describe('Reisetaschen of a trip', () => {
  test('"Neue Reise" → "Neue" puts the cursor into the bag name within the tap', async ({
    page,
  }) => {
    await open(page, '/');
    await openManaged(page, 'trips');
    await tid(page, 'trips-new').click();
    expect(await focusAfterTap(page, 'trip-bag-new')).toBe('trip-bag-new-name');
  });

  test('"Reisetasche hinzufügen" → "Neue Reisetasche" puts the cursor into its name within the tap', async ({
    page,
  }) => {
    await open(page, '/');
    await openManaged(page, 'trips');
    await tid(page, `trip-${MALLORCA}`).click();
    await tid(page, `trip-add-bag-open-${MALLORCA}`).click();
    expect(await focusAfterTap(page, 'trip-add-bag-new')).toBe('trip-add-bag-new-name');
  });
});

test('"Zusammenführen mit …" puts the cursor into the article search within the tap', async ({
  page,
}) => {
  await open(page, `/artikel?artikel=${KOKOSMILCH}`);
  expect(await focusAfterTap(page, 'article-merge')).toBe('article-merge-search-input');
});

test('"Zutaten einfügen": a line of the preview opens its article search with the cursor', async ({
  page,
}) => {
  await open(page, '/?fenster=neu-rezept');
  await tid(page, 'new-recipe-open-ingredients').click();
  await tid(page, 'new-recipe-ingredients').fill('200 g Mehl');
  await expect(tid(page, 'new-recipe-ingredients-preview-0')).toBeVisible();
  expect(await focusAfterTap(page, 'new-recipe-ingredients-preview-0')).toBe(
    'new-recipe-ingredients-preview-0-pick-input',
  );
});

test.describe('on an iPhone', () => {
  test.use({ userAgent: IPHONE, hasTouch: true, isMobile: true });

  // The hidden field of `openKeyboardNow` (packages/ui) takes the focus within the tap: the
  // keyboard comes. A focus a frame later moved the window up for a keyboard that never came.
  test('the ingredient\'s "Ändern" brings the keyboard and the cursor with the tap', async ({
    page,
  }) => {
    await open(page, `/rezept/${LASAGNE}`);
    await contentReady(page);
    // One "+ Zutat" below the list; its window asks for the group (review 03.12., finding 20).
    await tid(page, 'recipe-read-add-ingredient').click();
    await tid(page, 'ingredient-article-search-input').fill('Oregano');
    await page.keyboard.press('Enter');
    await expect(tid(page, 'ingredient-article-chosen')).toBeVisible();
    await page.evaluate(() => {
      const state = window as { keyboardInTap?: boolean };
      state.keyboardInTap = false;
      const record = (event: FocusEvent) => {
        if ((event.target as HTMLInputElement).name === 'hksearchkeyboard')
          state.keyboardInTap = true;
      };
      window.addEventListener('focusin', record, true);
      window.addEventListener(
        'pointerup',
        () => setTimeout(() => window.removeEventListener('focusin', record, true), 0),
        { capture: true, once: true },
      );
    });
    await tid(page, 'ingredient-article-change').click();
    expect(await page.evaluate(() => (window as { keyboardInTap?: boolean }).keyboardInTap)).toBe(
      true,
    );
    await expect(tid(page, 'ingredient-article-search-input')).toBeFocused();
  });
});

test('"Nichts dabei? Suche ändern" puts the cursor back into the search field within the tap', async ({
  page,
}) => {
  const reply: WebSearchReply = {
    provider: 'serper',
    query: 'Lasagne',
    results: [{ url: 'https://example.org/lasagne', title: 'Lasagne', source: 'example.org' }],
  };
  await page.route('**/functions/v1/web-search', (route) => route.fulfill({ json: reply }));
  await open(page, `/rezept/${LASAGNE}`);
  await contentReady(page);
  await tid(page, 'recipe-ai-change-open').click();
  await tid(page, 'recipe-ai-change-tab-web').click();
  await tid(page, 'recipe-ai-change-web-query').fill('Lasagne');
  await tid(page, 'recipe-ai-change-web-submit').click();
  await expect(tid(page, 'recipe-ai-change-web-card-0')).toBeVisible();
  expect(await focusAfterTap(page, 'recipe-ai-change-web-edit')).toBe('recipe-ai-change-web-query');
  await expect(tid(page, 'recipe-ai-change-web-query')).toHaveValue('Lasagne');
});

test.describe('composers that stay open', () => {
  let household: { id: string; name: string };
  test.beforeEach(async ({ page }) => {
    const name = `Fokus ${unique()}`;
    household = { id: await createTestHousehold(name), name };
    await openInHousehold(page, household);
  });
  test.afterEach(() => deleteTestHousehold(household.id));

  test('"Was fehlt?": "+" keeps the cursor in the same field', async ({ page }) => {
    await page.goto('/liste');
    await tid(page, 'smart-input').fill(`Zqx ${unique()}`);
    await keepsField(page, 'smart-input', 'smart-submit');
    await expect(tid(page, 'smart-input')).toHaveValue('');
  });

  test('a Reisetasche: "+" keeps the cursor in the same field', async ({ page }) => {
    await openManaged(page, 'packing-bags');
    await tid(page, 'bag-new').click();
    await tid(page, 'bag-new-sheet-name').fill('Camping');
    await tid(page, 'bag-new-sheet-save').click();
    await tid(page, 'bag-item-input').fill('2 Badehose');
    await keepsField(page, 'bag-item-input', 'bag-item-add');
    await expect(tid(page, 'bag-item-input')).toHaveValue('');
  });
});
