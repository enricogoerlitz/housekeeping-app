import { expect, nextWeekDay, open, test, tid, toastMessage } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0071, REQ-007: a recipe planned every week like an activity series; "Übernehmen" makes one
// Termin a normal entry (it then opens the entry window, not the Termin of the series).

const SYNC = { timeout: 30_000 };

test('REQ-007: "Shakshuka" every Friday stands in the calendar; "Übernehmen" makes one Termin a normal entry', async ({
  page,
}) => {
  const friday = nextWeekDay(5);
  await open(page, `/kalender?tag=${friday}`);
  await tid(page, `add-${friday}`).click();
  await tid(page, 'add-entry-search').fill('Shakshuka');
  await tid(page, `add-entry-recipe-${seedIds['rec-shakshuka']}`).click();
  await tid(page, 'repeat-kind-weekly').click();
  await tid(page, 'add-entry-save').click();
  // Spec 0172, REQ-001: planned without a hint; the Termin below shows it.
  await expect(tid(page, 'add-entry-sheet')).toBeHidden();

  const termin = page
    .locator(`[data-testid^="entry-"][data-testid$=":${friday}"]`)
    .filter({ hasText: 'Shakshuka' })
    .first();
  await expect(termin).toBeVisible(SYNC);
  await termin.click();
  await expect(tid(page, 'occurrence-sheet')).toBeVisible();
  await expect(tid(page, 'occurrence-open-recipe')).toBeVisible();
  await tid(page, 'occurrence-adopt').click();
  await expect(toastMessage(page)).toContainText('übernommen');

  const entry = page
    .locator('[data-testid^="entry-"]:not([data-testid*=":"])')
    .filter({ hasText: 'Shakshuka' })
    .first();
  await expect(entry).toBeVisible(SYNC);
  await expect(termin).toHaveCount(0);
  await entry.click();
  await expect(tid(page, 'entry-sheet')).toBeVisible();
});
