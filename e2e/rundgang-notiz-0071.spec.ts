import { expect, freshSeed, isPhone, open, test, tid } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0071, REQ-011: a Notiz on a calendar entry, next to the Zusatz: the entry window writes it,
// the calendar shows a note symbol and, with a mouse, the Notiz in the tooltip.

// Spec 0166: the shards no longer run files in name order; the seeded calendar must be pristine.
freshSeed();

test('AC-007 – AC-009: "Lasagne" gets a Notiz; the symbol shows, the tooltip names it, removing clears it', async ({
  page,
}) => {
  await open(page, '/kalender');
  const lasagne = tid(page, `entry-${seedIds['plan-2']}`);
  await expect(lasagne).toBeVisible();
  await expect(tid(page, `entry-${seedIds['plan-2']}-note`)).toHaveCount(0);

  await lasagne.click();
  await tid(page, 'entry-notes-input').fill('Teig am Vorabend machen');
  await tid(page, 'entry-done').click();
  await expect(tid(page, 'entry-sheet')).toBeHidden();
  await expect(tid(page, `entry-${seedIds['plan-2']}-note`)).toBeVisible();

  if (!isPhone(page)) {
    await lasagne.hover();
    // Spec 0096: the Notiz renders as Markdown under its own label.
    const tooltip = tid(page, `entry-${seedIds['plan-2']}-tooltip`);
    await expect(tooltip).toContainText('Notiz');
    await expect(tooltip).toContainText('Teig am Vorabend machen');
    await page.mouse.move(0, 0);
  }

  await lasagne.click();
  await expect(tid(page, 'entry-notes-input')).toHaveValue('Teig am Vorabend machen');
  await tid(page, 'entry-notes-input').fill('');
  await tid(page, 'entry-done').click();
  await expect(tid(page, 'entry-sheet')).toBeHidden();
  await expect(tid(page, `entry-${seedIds['plan-2']}-note`)).toHaveCount(0);
});
