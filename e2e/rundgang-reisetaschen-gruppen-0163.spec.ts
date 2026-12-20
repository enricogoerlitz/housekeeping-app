import type { Locator, Page } from '@playwright/test';

import {
  expect,
  freshSeed,
  only,
  open,
  openManaged,
  setNetwork,
  test,
  tid,
  tidPrefix,
  toastMessage,
} from './helpers';
import { seedIds } from './seed-ids';

// Spec 0163 — Gruppen in Reisetaschen. Seed: "Strand" with "Buch" and "Kartenspiel" without a
// group, "Kleidung" (Badehose, T-Shirts, Shorts; "Kleidung/Schuhe": Flip-Flops), "Am Strand"
// (Strandtuch, Strandtasche, Taucherbrille) and "Sonnenschutz" (Sonnenbrille, Sonnenhut,
// After-Sun); "Urlaub Mallorca" (today + 12) carries the same groups, Badehose, Strandtuch,
// Sonnenbrille and Buch packed. The tests change the demo, so the file starts from a fresh seed
// and runs in order.

only('phone');
freshSeed();

const STRAND = seedIds['bag-strand'];
const MALLORCA = seedIds['trip-mallorca'];

/** A group of the Reisetasche (`bag-group-<path>`). */
const bagGroup = (page: Page, path: string) => tid(page, `bag-group-${path}`);
/** The tappable rows of the Reisetasche, in the order shown. */
const bagRows = (page: Page) => tidPrefix(page, 'bag-item-open-');

async function openStrand(page: Page): Promise<void> {
  await open(page, '/');
  await openManaged(page, 'packing-bags');
  await tid(page, `bag-${STRAND}`).click();
  await expect(tid(page, 'bag-screen-title')).toHaveText('Strand');
}

async function groupAction(page: Page, path: string, action: string): Promise<void> {
  await tid(page, `bag-group-menu-${path}`).click();
  await tid(page, `bag-group-menu-${path}-${action}`).click();
}

/** The section of "Strand" in the trip window of "Urlaub Mallorca". */
function tripStrand(page: Page): Locator {
  return tidPrefix(page, 'trip-bag-')
    .filter({ has: page.locator('[data-testid$="-counter"]') })
    .filter({ hasText: 'Strand' });
}

async function openMallorca(page: Page): Promise<void> {
  await open(page, '/');
  await openManaged(page, 'trips');
  await tid(page, `trip-${MALLORCA}`).click();
  await expect(tid(page, 'trip-window-title')).toHaveText('Urlaub Mallorca');
}

test('AC-006 / AC-007 / AC-008: Strand in groups, those without first; folding is kept', async ({
  page,
}) => {
  await openStrand(page);
  await expect(bagRows(page).first()).toContainText('Buch');
  await expect(bagGroup(page, 'Kleidung')).toContainText('Badehose 2×');
  await expect(bagGroup(page, 'Kleidung/Schuhe')).toContainText('Flip-Flops');
  await expect(bagGroup(page, 'Am Strand')).toContainText('Taucherbrille');

  await tid(page, 'bag-group-Sonnenschutz-toggle').click();
  await expect(tid(page, 'bag-group-Sonnenschutz-body')).toHaveCount(0);
  await expect(tid(page, 'bag-group-Sonnenschutz-toggle')).toContainText('3 Packstücke');
  await page.reload();
  await expect(tid(page, 'bag-group-Sonnenschutz-toggle')).toBeVisible();
  await expect(tid(page, 'bag-group-Sonnenschutz-body')).toHaveCount(0);
  await tid(page, 'bag-group-Sonnenschutz-toggle').click();
  await expect(bagGroup(page, 'Sonnenschutz')).toContainText('After-Sun');

  // AC-008: a bag without groups looks as before.
  await open(page, '/');
  await openManaged(page, 'packing-bags');
  await tid(page, `bag-${seedIds['bag-wintersport']}`).click();
  await expect(bagRows(page).first()).toContainText('Skijacke');
  await expect(tidPrefix(page, 'bag-group-')).toHaveCount(0);
});

test('AC-001 / AC-002 / AC-003 / AC-004: the field "Gruppe" with suggestions and its limits', async ({
  page,
}) => {
  await openStrand(page);
  await bagRows(page).filter({ hasText: 'Buch' }).click();
  await expect(tid(page, 'bag-item-sheet')).toBeVisible();
  await expect(tid(page, 'bag-item-sheet')).toContainText(
    '„/“ macht Untergruppen, z. B. Kleidung/Warm',
  );
  await tid(page, 'bag-item-group').fill('a/b/c/d');
  await expect(tid(page, 'bag-item-group-error')).toHaveText(
    'Höchstens drei Ebenen, getrennt mit „/“',
  );
  await expect(tid(page, 'bag-item-save')).toBeDisabled();
  await tid(page, 'bag-item-group').fill('');
  await tid(page, 'bag-item-group-Am Strand').click();
  await expect(tid(page, 'bag-item-group')).toHaveValue('Am Strand');
  await tid(page, 'bag-item-save').click();
  await expect(bagGroup(page, 'Am Strand')).toContainText('Buch');
  await expect(bagRows(page).first()).toContainText('Kartenspiel');

  // AC-004: an emptied group puts it back on top without a heading.
  await bagRows(page).filter({ hasText: 'Buch' }).click();
  await tid(page, 'bag-item-group').fill('');
  await tid(page, 'bag-item-save').click();
  await expect(bagGroup(page, 'Am Strand')).not.toContainText('Buch');
  await expect(bagRows(page).first()).toContainText('Buch');
});

test('AC-015: a Packstück moves within its group, the groups keep their order', async ({
  page,
}) => {
  await openStrand(page);
  const strandtuch = tidPrefix(page, 'bag-item-row-').filter({ hasText: 'Strandtuch' });
  await strandtuch.locator('[data-testid^="bag-item-move-"]').first().click();
  await page.locator('[data-testid^="bag-item-move-"][data-testid$="-down"]').click();
  await expect(
    bagGroup(page, 'Am Strand').locator('[data-testid^="bag-item-open-"]').first(),
  ).toContainText('Strandtasche');
  const toggles = page.locator('[data-testid^="bag-group-"][data-testid$="-toggle"]');
  await expect(toggles).toHaveText([/^Kleidung/, /^Schuhe/, /^Am Strand/, /^Sonnenschutz/]);
});

test('AC-009 / AC-011 / AC-012 / AC-013 / AC-014: ⋯ of a group', async ({ page }) => {
  await openStrand(page);
  // AC-009: renaming takes the subgroup along.
  await groupAction(page, 'Kleidung', 'rename');
  await tid(page, 'bag-group-rename-sheet-input').fill('Anziehsachen');
  await tid(page, 'bag-group-rename-sheet-apply').click();
  await expect(bagGroup(page, 'Anziehsachen')).toContainText('Badehose 2×');
  await expect(bagGroup(page, 'Anziehsachen/Schuhe')).toContainText('Flip-Flops');
  await expect(bagGroup(page, 'Kleidung')).toHaveCount(0);

  // AC-013: "Packstück hinzufügen" lands in the group.
  await groupAction(page, 'Anziehsachen', 'add');
  await tid(page, 'bag-group-add-sheet-input').fill('2 Socken');
  await tid(page, 'bag-group-add-sheet-apply').click();
  await expect(bagGroup(page, 'Anziehsachen')).toContainText('Socken 2×');

  // AC-014: "Untergruppe hinzufügen", then its first Packstück; AC-011 on the third level.
  await groupAction(page, 'Anziehsachen/Schuhe', 'subgroup');
  await tid(page, 'bag-group-subgroup-sheet-input').fill('Wandern');
  await tid(page, 'bag-group-subgroup-sheet-apply').click();
  await tid(page, 'bag-group-add-sheet-input').fill('Wanderschuhe');
  await tid(page, 'bag-group-add-sheet-apply').click();
  await expect(bagGroup(page, 'Anziehsachen/Schuhe/Wandern')).toContainText('Wanderschuhe');
  await tid(page, 'bag-group-menu-Anziehsachen/Schuhe/Wandern').click();
  await expect(tid(page, 'bag-group-menu-Anziehsachen/Schuhe/Wandern-subgroup')).toBeDisabled();
  await page.keyboard.press('Escape');

  // AC-012: "Gruppe löschen" asks with the count.
  await groupAction(page, 'Sonnenschutz', 'remove');
  await expect(tid(page, 'confirm-remove-bag-group')).toContainText('3 Packstücke löschen?');
  await tid(page, 'confirm-remove-bag-group-confirm').click();
  await expect(toastMessage(page)).toHaveText('Sonnenschutz gelöscht');
  await expect(bagGroup(page, 'Sonnenschutz')).toHaveCount(0);
  await expect(bagGroup(page, 'Am Strand')).toBeVisible();
});

test('AC-018: the renamed group is adopted into the packing list of "Urlaub Mallorca"', async ({
  page,
}) => {
  await openStrand(page);
  await tid(page, `bag-deviation-${MALLORCA}-adopt`).click();
  await tid(page, 'bag-adopt-dialog-confirm').click();
  await openMallorca(page);
  await expect(tripStrand(page).locator('[data-testid$="-group-Anziehsachen"]')).toContainText(
    'T-Shirts',
  );
  // Badehose was packed: it keeps its old group and stays in "Gepackt".
  await expect(tripStrand(page).locator('[data-testid$="-group-Kleidung"]')).toHaveCount(0);
});

test('AC-021 / AC-022 / AC-024: the packing list in groups; packing offline; a group by hand', async ({
  page,
}) => {
  await openMallorca(page);
  const strand = tripStrand(page);
  const open = strand.locator('[data-testid$="-open"]').first();
  await expect(
    open.locator('[data-testid^="trip-item-"][data-testid$="-check"]').first(),
  ).toHaveAttribute('aria-label', /^Kartenspiel/);
  const amStrand = strand.locator('[data-testid$="-group-Am Strand"]');
  await expect(amStrand).toContainText('Strandtasche');

  // AC-022: packing works offline; the group goes once nothing in it is open.
  await setNetwork(page.context(), false);
  for (const name of ['Strandtasche', 'Taucherbrille']) {
    await strand
      .locator(`[data-testid^="trip-item-"][data-testid$="-check"][aria-label^="${name}"]`)
      .click();
  }
  await expect(amStrand).toHaveCount(0, { timeout: 6_000 });
  await setNetwork(page.context(), true);

  // AC-024: a Packstück added by hand gets a group in its window.
  await strand.locator('[data-testid$="-add"]').click();
  await tid(page, 'trip-add-item-name').fill('Ladekabel');
  await tid(page, 'trip-add-item-save').click();
  await tid(page, 'trip-add-item-done').click();
  const check = await strand
    .locator('[data-testid^="trip-item-"][data-testid$="-check"][aria-label^="Ladekabel"]')
    .getAttribute('data-testid');
  const item = (check ?? '').replace(/-check$/, '');
  await tid(page, `${item}-more`).click();
  await tid(page, `${item}-more-edit`).click();
  await tid(page, 'trip-item-group').fill('Technik');
  await tid(page, 'trip-item-save').click();
  await expect(strand.locator('[data-testid$="-group-Technik"]')).toContainText('Ladekabel');
});
