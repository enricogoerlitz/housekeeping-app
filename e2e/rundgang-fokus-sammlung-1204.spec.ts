import type { Page } from '@playwright/test';

import { expect, open, test, tid } from './helpers';

// Final walk-through 04.12. (release December): "Neu → Rezept" and then "Sammlung" turns the
// window into "Sammlung anlegen" with a new "Titel". On the iPhone the keyboard went and the field
// stayed without a cursor: its `autoFocus` came after the tap. Like the other step changes
// (`focusAfterChange`, spec 0055 REQ-001) the field takes the cursor within the tap.

/** Taps `button` and returns the test id of the last element focused within the tap's events. */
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
        setTimeout(() => window.removeEventListener('focusin', record, true), 0);
      },
      { capture: true, once: true },
    );
  });
  await tid(page, button).click();
  return page.evaluate(() => (window as { focusInTap?: string | null }).focusInTap ?? null);
}

test('"Neu → Rezept" → "Sammlung" puts the cursor into the collection\'s title within the tap', async ({
  page,
}) => {
  await open(page, '/?fenster=neu-rezept');
  await expect(tid(page, 'new-recipe-title')).toBeFocused();
  expect(await focusAfterTap(page, 'new-recipe-open-collection')).toBe('new-recipe-title');
  await expect(tid(page, 'new-recipe-kind')).toBeVisible();
  await expect(tid(page, 'new-recipe-title')).toBeFocused();
});
