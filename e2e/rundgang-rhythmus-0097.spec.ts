import { day, expect, freshSeed, open, test, tid, toastMessage } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0097: the rhythm of a planned entry is saved on closing like every field, a series becomes
// single again from "Serie bearbeiten", and something created in "Hinzufügen" can repeat at once.

freshSeed();

const SYNC = { timeout: 30_000 };
const EISLAUFEN = seedIds['plan-eislaufen-1'];

/** The Termine of a series on `date` with this text (their test ids end in ":<day>"). */
const terminOn = (page: Parameters<typeof tid>[0], date: string, text: string) =>
  page.locator(`[data-testid^="entry-"][data-testid$=":${date}"]`).filter({ hasText: text });

test('AC-001, AC-002, then AC-005/AC-006: "Eislaufen" becomes weekly on closing; "Einmalig" makes it single again', async ({
  page,
}) => {
  await open(page, `/kalender?tag=${day(0)}`);
  await tid(page, `entry-${EISLAUFEN}`).click();
  await tid(page, 'entry-time-hour').selectOption('10');
  await tid(page, 'repeat-kind-weekly').click();
  await expect(tid(page, 'entry-repeat-hint')).toHaveText(
    'Wird beim Schließen zur Serie ab diesem Tag.',
  );
  await tid(page, 'entry-done').click();
  await expect(tid(page, 'entry-sheet')).toBeHidden();
  await expect(toastMessage(page)).toContainText('wöchentlich');

  await open(page, `/kalender?tag=${day(7)}`);
  await expect(terminOn(page, day(7), 'Eislaufen').first()).toContainText('10:00', SYNC);

  // AC-006: the series starts today; "Einmalig" on today's Termin leaves only a single entry.
  await open(page, `/kalender?tag=${day(0)}`);
  await terminOn(page, day(0), 'Eislaufen').first().click();
  await expect(tid(page, 'occurrence-sheet')).toBeVisible();
  await tid(page, 'series-edit').click();
  await tid(page, 'repeat-kind-none').click();
  await expect(tid(page, 'series-edit-save')).toContainText('Als Einzeltermin speichern');
  await tid(page, 'series-edit-save').click();
  await expect(toastMessage(page)).toContainText('Als Einzeltermin gespeichert');
  await expect(
    page
      .locator('[data-testid^="entry-"]:not([data-testid*=":"])')
      .filter({ hasText: 'Eislaufen' }),
  ).not.toHaveCount(0, SYNC);
  await open(page, `/kalender?tag=${day(7)}`);
  await expect(terminOn(page, day(7), 'Eislaufen')).toHaveCount(0);
});

test('AC-009: a new activity is created first, then planned weekly in the second step', async ({
  page,
}) => {
  await open(page, `/kalender?tag=${day(0)}`);
  await tid(page, `add-${day(0)}`).click();
  await tid(page, 'add-entry-search').fill('Yoga im Park');
  await tid(page, 'add-entry-new-activity').first().click();
  await expect(tid(page, 'activity-name')).toHaveValue('Yoga im Park');
  await expect(tid(page, 'repeat-kind')).toHaveCount(0);
  await expect(tid(page, 'add-entry-new-activity-save')).toHaveText('Anlegen');
  await tid(page, 'add-entry-new-activity-save').click();
  await expect(toastMessage(page)).toContainText('„Yoga im Park“ angelegt – jetzt einplanen');
  await expect(tid(page, 'add-entry-activity-chosen')).toHaveText('Yoga im Park');
  await tid(page, 'add-entry-time-hour').selectOption('7');
  await tid(page, 'repeat-kind-weekly').click();
  await tid(page, 'add-entry-save').click();
  await expect(toastMessage(page)).toContainText('wöchentlich');
  await expect(terminOn(page, day(0), 'Yoga im Park').first()).toContainText('7:00', SYNC);
  await open(page, `/kalender?tag=${day(7)}`);
  await expect(terminOn(page, day(7), 'Yoga im Park').first()).toBeVisible(SYNC);
});
