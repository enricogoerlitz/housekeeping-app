import type { Page } from '@playwright/test';

import {
  createTestHousehold,
  deleteTestHousehold,
  expect,
  only,
  openInHousehold,
  settle,
  test,
  tid,
  toastMessage,
  unique,
} from './helpers';

// Findings of the iPhone click-through for the December release, in a household of its own:
// windows with a field bring the keyboard with the tap, forms ask before they discard, the photo
// of a recipe planned from the calendar. What only iOS shows was checked in the simulator.

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';

only('phone');
test.use({
  userAgent: IPHONE,
  hasTouch: true,
  isMobile: true,
  screen: { width: 390, height: 844 },
});

let household: { id: string; name: string };
test.beforeEach(async ({ page }) => {
  const name = `iPhone ${unique()}`;
  household = { id: await createTestHousehold(name), name };
  // The hidden field of `openKeyboardNow` (packages/ui) takes the focus within the tap.
  await page.addInitScript(() => {
    const counter = window as unknown as { keyboards: number };
    counter.keyboards = 0;
    document.addEventListener(
      'focusin',
      (event) => {
        if ((event.target as HTMLInputElement).name === 'hksearchkeyboard') counter.keyboards += 1;
      },
      true,
    );
  });
  await openInHousehold(page, household);
});
test.afterEach(() => deleteTestHousehold(household.id));

/** Opens a window with `tap`: the keyboard comes with the tap, then `field` has the cursor. */
async function opensWithKeyboard(page: Page, tap: () => Promise<void>, field: string) {
  const count = () => page.evaluate(() => (window as unknown as { keyboards: number }).keyboards);
  const before = await count();
  await tap();
  await expect(tid(page, field)).toBeFocused();
  expect(await count(), `${field}: no keyboard with the tap`).toBeGreaterThan(before);
}

test('windows that start with a field bring the keyboard with the tap', async ({ page }) => {
  const tap = (id: string) => () => tid(page, id).click();
  await opensWithKeyboard(page, tap('today-spontaneous'), 'chore-done-search-input');
  await page.goto('/?fenster=neu');
  await opensWithKeyboard(page, tap('today-new-rezeptzutaten'), 'pick-recipe-search');
  // Opened with the search there is no step to go back to.
  await expect(tid(page, 'pick-recipe-back')).toHaveCount(0);
  await tid(page, 'pantry-check-sheet-close').click();
  await expect(tid(page, 'pantry-check-sheet')).toBeHidden();

  await page.goto('/mitglieder');
  await opensWithKeyboard(page, tap('household-rename'), 'household-rename-input');
});

test('"+ Schritt": the keyboard comes with the tap, and the step is there once taken over', async ({
  page,
}) => {
  await page.goto('/?fenster=neu-rezept');
  await tid(page, 'new-recipe-title').fill(`Suppe ${unique()}`);
  await tid(page, 'new-recipe-save').click();
  await tid(page, 'toast-action').click();
  await tid(page, 'recipe-edit').click();
  await opensWithKeyboard(
    page,
    () => tid(page, 'recipe-steps-add').click(),
    'recipe-step-sheet-input',
  );
  const steps = page.locator('[data-testid^="recipe-step-menu-"]');
  await expect(steps).toHaveCount(0);
  await tid(page, 'recipe-step-sheet-input').fill('Umrühren');
  await tid(page, 'recipe-step-sheet-close').click();
  await tid(page, 'confirm-discard-cancel').click();
  await tid(page, 'recipe-step-sheet-apply').click();
  await expect(steps).toHaveCount(1);
  await expect(page.getByText('Umrühren').first()).toBeVisible();

  await steps.first().click();
  await opensWithKeyboard(
    page,
    () => page.getByRole('menuitem', { name: 'Bearbeiten' }).click(),
    'recipe-step-sheet-input',
  );
  // One goes on writing at the end.
  expect(
    await tid(page, 'recipe-step-sheet-input').evaluate(
      (node) => (node as HTMLTextAreaElement).selectionStart,
    ),
  ).toBe('Umrühren'.length);
});

test('"Restaurant anlegen" and "Aktivität anlegen" ask before they discard', async ({ page }) => {
  for (const [entry, field, close] of [
    ['neu-restaurant', 'restaurant-name', 'restaurant-sheet-close'],
    ['neu-aktivitaet', 'activity-name', 'activity-sheet-close'],
  ] as const) {
    await page.goto(`/?fenster=${entry}`);
    await tid(page, field).fill('Waldhütte');
    await tid(page, close).click();
    await tid(page, 'confirm-discard-cancel').click();
    await expect(tid(page, field)).toHaveValue('Waldhütte');
    await tid(page, close).click();
    await tid(page, 'confirm-discard-confirm').click();
    await expect(tid(page, field)).toHaveCount(0);
    // Untouched it just closes.
    await page.goto(`/?fenster=${entry}`);
    await tid(page, close).click();
    await expect(tid(page, field)).toHaveCount(0);
  }
});

test('a recipe created in the calendar takes a photo along', async ({ page }) => {
  const title = `Auflauf ${unique()}`;
  await page.goto('/?fenster=neu-eintrag');
  // On phones "Neu" of "Alle" comes with the first letter (review 03.12., finding 18).
  await tid(page, 'add-entry-search').fill('Auflauf');
  await tid(page, 'add-entry-new-recipe').click();
  await tid(page, 'new-recipe-title').fill(title);
  await tid(page, 'add-entry-recipe-form-photo').click();
  const chooser = page.waitForEvent('filechooser');
  // A tap like the iPhone's: the window came with the keyboard, its address field has the
  // cursor (spec 0116, REQ-004). A mouse click moves the focus before it lets go, the window then
  // gives the keyboard's room back under the pointer, and the release lands beside the button; a
  // finger lets go first.
  await tid(page, 'add-entry-recipe-form-photo-window-file').tap();
  await (await chooser).setFiles(new URL('fixtures/eislaufen-gps.jpg', import.meta.url).pathname);
  await expect(tid(page, 'add-entry-recipe-form-photo-window-preview-new')).toBeVisible({
    timeout: 15_000,
  });
  await tid(page, 'add-entry-recipe-form-photo-window-apply').click();
  const uploaded = page.waitForResponse(
    (response) => response.url().includes('/storage/v1/object/') && response.ok(),
  );
  await tid(page, 'add-entry-new-recipe-save').click();
  await expect(toastMessage(page)).toContainText('angelegt');
  await uploaded;
  await settle(page);
  await expect(tid(page, 'add-entry-new-recipe-save')).toHaveCount(0);
});
