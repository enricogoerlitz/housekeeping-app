import type { Page } from '@playwright/test';

import { day, expect, open, secondDevice, test, tid, tidPrefix, unique } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0238: PDFs at a calendar entry – attached by one, seen by the other, opened in the app,
// removed and brought back.

const SYNC = { timeout: 30_000 };

/** A PDF of one empty page, as small as pdf.js accepts it. */
const ONE_PAGE = Buffer.from(
  [
    '%PDF-1.4',
    '1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj',
    '2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj',
    '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 400]>>endobj',
    'trailer<</Root 1 0 R>>',
    '%%EOF',
  ].join('\n'),
);

async function attach(page: Page, files: { name: string; buffer: Buffer }[]): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await tid(page, 'entry-files-add').click();
  await (await chooser).setFiles(files.map((file) => ({ ...file, mimeType: 'application/pdf' })));
}

test('0238 AC-001, AC-003, AC-007, AC-008, AC-013, AC-017: a ticket at an entry', async ({
  page,
  browser,
}) => {
  const date = day(1);
  const text = `Konzert ${unique()}`;
  await open(page, `/kalender?tag=${date}`);
  await tid(page, `add-${date}`).click();
  await tid(page, 'add-entry-search').fill('Shakshuka');
  await tid(page, `add-entry-recipe-${seedIds['rec-shakshuka']}`).click();
  await tid(page, 'add-entry-note').fill(text);
  await tid(page, 'add-entry-save').click();
  const entry = (on: Page) => tidPrefix(on, 'entry-').filter({ hasText: text }).first();
  await entry(page).click();

  await attach(page, [
    { name: 'Ticket.pdf', buffer: ONE_PAGE },
    { name: 'Notiz.pdf', buffer: Buffer.from('kein PDF') },
  ]);
  const ticket = (on: Page) => tid(on, 'entry-files-list').getByText('Ticket', { exact: true });
  await expect(ticket(page)).toBeVisible(SYNC);
  await expect(tid(page, 'entry-files-problem')).toHaveText('„Notiz“ ist keine PDF.');

  await ticket(page).click();
  await expect(tid(page, 'pdf-viewer').locator('canvas').first()).toBeVisible(SYNC);
  await page.goBack();
  await expect(tid(page, 'pdf-viewer')).toHaveCount(0);
  await expect(tid(page, 'entry-sheet')).toBeVisible();

  const nadja = await secondDevice(browser, 'nadja');
  await nadja.page.goto(`/kalender?tag=${date}`);
  await expect(entry(nadja.page).locator('[data-testid$="-files"]')).toBeVisible(SYNC);
  await nadja.context.close();
  await page.bringToFront();

  await page.getByRole('button', { name: '„Ticket“ entfernen' }).click();
  await expect(ticket(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(ticket(page)).toBeVisible(SYNC);
});
