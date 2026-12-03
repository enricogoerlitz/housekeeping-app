import type { Page } from '@playwright/test';

import { expect, open, test, tid } from './helpers';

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
      expect(await focusAfterTap(page, `add-entry-new-${kind}`)).toBe(field);
      await expect(tid(page, field)).toBeFocused();
    });
  }

  test('"Freier Text" puts the cursor into "Was gibt es?" within the tap', async ({ page }) => {
    await open(page, '/?fenster=neu-eintrag');
    expect(await focusAfterTap(page, 'add-entry-new-text')).toBe('add-entry-text');
    await expect(tid(page, 'add-entry-text')).toBeFocused();
  });
});
