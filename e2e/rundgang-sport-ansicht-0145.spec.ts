import type { Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import { expect, isPhone, setNetwork, test, tid } from './helpers';

// Spec 0145 on the Sport build: „Kacheln“ or „Liste“ on „Geräte“ with the switch of Zuhause. The
// catalogue is only read. The second part of the spec (the head of a running training with „Weiter
// trainieren“, AC-007/AC-008) is gone with the Trainingsmodus (spec 0148, REQ-004).

const SPORT = process.env.E2E_SPORT_URL ?? `http://127.0.0.1:${E2E_SPORT_PORT}`;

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
