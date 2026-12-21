import { expect, freshSeed, open, test, tid } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0074, REQ-001: „Monatlich“ also on the n-th weekday — „Shakshuka“ on the first Friday of
// every month stands on the first Friday of the next month too. The series is new, so the file
// starts from a fresh seed.

const SYNC = { timeout: 30_000 };

freshSeed();

/** The first Friday of the month `ahead` months from now, as ISO date. */
function firstFriday(ahead: number): string {
  const now = new Date();
  const day = new Date(Date.UTC(now.getFullYear(), now.getMonth() + ahead, 1));
  while (day.getUTCDay() !== 5) day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

test('AC-001: „Monatlich“ → „am ersten Freitag“ plans Shakshuka on every first Friday', async ({
  page,
}) => {
  const start = firstFriday(1);
  const next = firstFriday(2);
  await open(page, `/kalender?tag=${start}`);
  await tid(page, `add-${start}`).click();
  await tid(page, 'add-entry-search').fill('Shakshuka');
  await tid(page, `add-entry-recipe-${seedIds['rec-shakshuka']}`).click();
  await tid(page, 'repeat-kind-monthly').click();
  await expect(tid(page, 'repeat-month-by-day')).toBeVisible();
  await tid(page, 'repeat-month-by-1').click();
  await expect(tid(page, 'repeat-summary')).toContainText('monatlich am ersten Freitag');
  await tid(page, 'add-entry-save').click();
  // Spec 0172, REQ-001: planned without a hint; the window closes and the Termine stand there.
  await expect(tid(page, 'add-entry-sheet')).toBeHidden();

  await open(page, `/kalender?tag=${next}`);
  await expect(
    page
      .locator(`[data-testid^="entry-"][data-testid$=":${next}"]`)
      .filter({ hasText: 'Shakshuka' })
      .first(),
  ).toBeVisible(SYNC);
});
