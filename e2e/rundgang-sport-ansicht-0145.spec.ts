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
  await page.goto(`${SPORT}/sport/uebungen?reiter=geraete`);
  await expect(tid(page, 'sport-equipment')).toBeVisible({ timeout: 60_000 });
}

// Spec 0152, REQ-008 (replaces AC-001 here): Geräte are a list until a device has a photo; only
// then is there the switch „Kacheln/Liste“. The seed has no photos, so this walk sees the list.
test('0152 AC-022, AC-024; 0145 AC-002, AC-003, AC-006: Geräte as a list', async ({
  page,
  context,
}) => {
  await signIn(page);
  await openEquipment(page);

  // AC-022: no photo, no switch, a list.
  await expect(tid(page, 'sport-equipment-view-tiles')).toHaveCount(0);
  await expect(group(page, 'Maschine Beine').getByTestId('sport-equipment-list')).toBeVisible();
  const row = device(page, 'Maschine Beine', 'Beinpresse 45°');
  await expect(row).toBeVisible();
  // Without any photo the rows carry no placeholder picture.
  await expect(row.locator('[data-testid$="-placeholder"]')).toHaveCount(0);
  const box = await row.boundingBox();
  expect(box?.height ?? 0).toBeLessThan(isPhone(page) ? 100 : 140);

  // AC-024: „Gerät bearbeiten“ starts with the name, the picture small beside it.
  await row.click();
  await expect(tid(page, 'equipment-sheet')).toBeVisible();
  await expect(tid(page, 'equipment-name')).toHaveValue('Beinpresse 45°');
  // Measured together and polled: while the sheet slides in, two boxes read one after the other
  // come from different frames.
  await expect
    .poll(async () => {
      const [picture, name] = await Promise.all([
        tid(page, 'equipment-image-photo').boundingBox(),
        tid(page, 'equipment-name').boundingBox(),
      ]);
      return (
        picture !== null &&
        name !== null &&
        picture.height <= 80 &&
        Math.abs(picture.y + picture.height - (name.y + name.height)) < 40
      );
    })
    .toBe(true);
  await tid(page, 'equipment-sheet-close').click();
  await expect(tid(page, 'equipment-sheet')).toHaveCount(0);

  // AC-003: the Körperteil filter and the count in the list.
  const all = await tid(page, 'sport-equipment-count').innerText();
  await tid(page, 'sport-equipment-filter-legs').click();
  await expect(device(page, 'Maschine Beine', 'Beinpresse 45°')).toBeVisible();
  await expect(page.getByText('Latzug', { exact: true })).toHaveCount(0);
  await expect(tid(page, 'sport-equipment-count')).not.toHaveText(all);

  // Searching works in the list too (the hits of „Suchen oder anlegen“).
  await tid(page, 'sport-equipment-search-input').fill('beinpresse 45');
  await expect(tid(page, 'sport-equipment-search')).toContainText('Beinpresse 45°');
  await tid(page, 'sport-equipment-search-input').fill('');

  // AC-006: offline the list and the filter work.
  await setNetwork(context, false);
  await tid(page, 'sport-equipment-filter-legs').click();
  await expect(device(page, 'Maschine Beine', 'Beinpresse 45°')).toBeVisible();
  await setNetwork(context, true);
});
