import type { Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import { expect, isPhone, setNetwork, test, tid } from './helpers';

// Spec 0145 on the Sport build: „Kacheln“ or „Liste“ on „Geräte“ with the switch of Zuhause, and
// the head of a running training on phones. The training is named „Sport0145 …“ and deleted at the
// end, so the walk-through runs on a shared local database too; the catalogue is only read.

const SPORT = process.env.E2E_SPORT_URL ?? `http://127.0.0.1:${E2E_SPORT_PORT}`;
const PREFIX = 'Sport0145';

async function signIn(page: Page): Promise<void> {
  await page.goto(`${SPORT}/`);
  await tid(page, 'login-dev-nadja').click();
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
}

const group = (page: Page, label: string) =>
  page.locator('[data-testid^="sport-equipment-group-"]').filter({ hasText: label }).first();
const device = (page: Page, label: string, name: string) =>
  group(page, label)
    .locator('[data-testid^="sport-equipment-row-"]')
    .filter({ hasText: name })
    .first();

async function openEquipment(page: Page): Promise<void> {
  await page.goto(`${SPORT}/sport/geraete`);
  await expect(tid(page, 'sport-equipment')).toBeVisible({ timeout: 60_000 });
}

test('AC-001 to AC-006: Geräte as Kacheln or Liste, remembered on the device', async ({
  page,
  context,
}) => {
  await signIn(page);
  await openEquipment(page);

  // AC-001: without a choice, tiles.
  await expect(tid(page, 'sport-equipment-view-tiles')).toHaveAttribute('aria-checked', 'true');
  await expect(tid(page, 'sport-equipment-view-list')).toHaveAttribute('aria-checked', 'false');
  await expect(group(page, 'Maschine Beine').getByTestId('sport-equipment-tiles')).toBeVisible();
  await expect(device(page, 'Maschine Beine', 'Beinpresse 45°')).toBeVisible();

  // AC-002: „Liste“ shows rows with a small picture or the symbol; a tap opens the device.
  await tid(page, 'sport-equipment-view-list').click();
  await expect(tid(page, 'sport-equipment-view-list')).toHaveAttribute('aria-checked', 'true');
  await expect(group(page, 'Maschine Beine').getByTestId('sport-equipment-list')).toBeVisible();
  const row = device(page, 'Maschine Beine', 'Beinpresse 45°');
  await expect(row).toBeVisible();
  await expect(
    row.locator('[data-testid$="-photo"], [data-testid$="-placeholder"]').first(),
  ).toBeVisible();
  const box = await row.boundingBox();
  expect(box?.height ?? 0).toBeLessThan(isPhone(page) ? 100 : 140);
  await row.click();
  await expect(tid(page, 'equipment-sheet')).toBeVisible();
  await expect(tid(page, 'equipment-name')).toHaveValue('Beinpresse 45°');
  await tid(page, 'equipment-sheet-close').click();
  await expect(tid(page, 'equipment-sheet')).toHaveCount(0);

  // AC-003: the Körperteil filter and the count in the list.
  const all = await tid(page, 'sport-equipment-count').innerText();
  await tid(page, 'sport-equipment-filter-legs').click();
  await expect(device(page, 'Maschine Beine', 'Beinpresse 45°')).toBeVisible();
  await expect(page.getByText('Latzug', { exact: true })).toHaveCount(0);
  await expect(tid(page, 'sport-equipment-count')).not.toHaveText(all);
  await expect(group(page, 'Maschine Beine').getByTestId('sport-equipment-list')).toBeVisible();

  // Searching works in the list too (the hits of „Suchen oder anlegen“).
  await tid(page, 'sport-equipment-search-input').fill('beinpresse 45');
  await expect(tid(page, 'sport-equipment-search')).toContainText('Beinpresse 45°');
  await tid(page, 'sport-equipment-search-input').fill('');

  // AC-004: after reloading still „Liste“.
  await page.reload();
  await expect(tid(page, 'sport-equipment')).toBeVisible({ timeout: 60_000 });
  await expect(tid(page, 'sport-equipment-view-list')).toHaveAttribute('aria-checked', 'true');
  await expect(group(page, 'Maschine Beine').getByTestId('sport-equipment-list')).toBeVisible();

  // AC-006: offline the list, the filter and the switch work.
  await setNetwork(context, false);
  await tid(page, 'sport-equipment-filter-legs').click();
  await expect(device(page, 'Maschine Beine', 'Beinpresse 45°')).toBeVisible();
  await tid(page, 'sport-equipment-view-tiles').click();
  await expect(group(page, 'Maschine Beine').getByTestId('sport-equipment-tiles')).toBeVisible();
  await setNetwork(context, true);

  // Back to the default for the next run.
  await expect(tid(page, 'sport-equipment-view-tiles')).toHaveAttribute('aria-checked', 'true');
});

const trainingRow = (page: Page, name: string) =>
  tid(page, 'sport-trainings')
    .locator('[data-testid^="workout-"]')
    .filter({ hasText: name })
    .first();

async function removeLeftovers(page: Page): Promise<void> {
  await page.goto(`${SPORT}/sport/trainings`);
  await expect(tid(page, 'sport-trainings')).toBeVisible({ timeout: 60_000 });
  const leftovers = tid(page, 'sport-trainings')
    .locator('[data-testid^="workout-"]')
    .filter({ hasText: PREFIX });
  for (let round = 0; round < 10 && (await leftovers.count()) > 0; round += 1) {
    await leftovers.first().click();
    await tid(page, 'workout-page-delete').click();
    await expect(tid(page, 'sport-trainings')).toBeVisible();
  }
  await expect(leftovers).toHaveCount(0, { timeout: 30_000 });
}

test('AC-007, AC-008: the head of a running training shows „Weiter trainieren“ whole', async ({
  page,
}) => {
  await signIn(page);
  await removeLeftovers(page);
  await page.goto(`${SPORT}/sport`);
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
  // The deletions are applied (no running training of mine left) before starting a new one.
  await expect(tid(page, 'sport-training-bar')).toHaveCount(0, { timeout: 30_000 });

  const name = `${PREFIX} Kopf`;
  // Phones: ⊕ in the tab bar; wider: „Training starten“ top right of „Heute“.
  await tid(page, isPhone(page) ? 'tab-starten' : 'sport-add').click();
  await expect(tid(page, 'training-start-sheet')).toBeVisible();
  await tid(page, 'training-start-sport-strength').click();
  await tid(page, 'training-start-name').fill(name);
  await tid(page, 'training-start').click();
  await expect(tid(page, 'training-title')).toHaveText(name);
  await tid(page, 'training-leave').click();
  await expect(tid(page, 'sport-today')).toBeVisible();

  await page.goto(`${SPORT}/sport/trainings`);
  await expect(tid(page, 'sport-trainings')).toBeVisible({ timeout: 60_000 });
  await trainingRow(page, name).click();
  const go = tid(page, 'workout-page-continue');
  await expect(go).toBeVisible();
  // AC-007: the whole button lies inside the window, its label not cut.
  const width = page.viewportSize()?.width ?? 0;
  // Polled: the page slides in on phones.
  await expect
    .poll(async () => {
      const box = await go.boundingBox();
      return box ? box.x + box.width : Number.POSITIVE_INFINITY;
    })
    .toBeLessThanOrEqual(width);
  await expect(go).toContainText('Weiter trainieren');
  const fits = await go.evaluate((node) =>
    [node, ...Array.from(node.querySelectorAll('*'))].every(
      (el) => el.scrollWidth <= el.clientWidth + 1,
    ),
  );
  expect(fits).toBe(true);

  const edit = tid(page, 'workout-page-edit');
  if (isPhone(page)) {
    // The pencil, named „Bearbeiten“.
    await expect(edit).toHaveAccessibleName('Bearbeiten');
    await expect(edit).not.toContainText('Bearbeiten');
  } else {
    // AC-008: labelled on wide screens.
    await expect(edit).toContainText('Bearbeiten');
  }
  await edit.click();
  await expect(tid(page, 'workout-sheet')).toBeVisible();
  await tid(page, 'workout-sheet-close').click();
  await expect(tid(page, 'workout-sheet')).toHaveCount(0);

  // Cleaning up: the deleted training leaves the list.
  await tid(page, 'workout-page-delete').click();
  await expect(tid(page, 'sport-trainings')).toBeVisible();
  await expect(trainingRow(page, name)).toHaveCount(0, { timeout: 30_000 });
});
