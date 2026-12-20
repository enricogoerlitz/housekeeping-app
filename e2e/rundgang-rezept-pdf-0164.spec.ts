import { readFile } from 'node:fs/promises';

import type { Page } from '@playwright/test';

import { expect, open, test, tid, toastMessage } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0164 — the recipe as PDF from its ⋯: download, share with a file, and the fallback to a
// download where the device cannot share files. The share menu of the device is faked per test.

const LASAGNE = seedIds['rec-lasagne'];

interface SharedFile {
  name: string;
  type: string;
  size: number;
  title?: string;
}

/** Makes the browser able to share files; `outcome` decides what the share menu does. */
async function fakeFileShare(page: Page, outcome: 'share' | 'abort'): Promise<void> {
  await page.addInitScript((mode) => {
    const shared: unknown[] = [];
    const state = window as unknown as { sharedFiles: unknown[]; shareCalls: number };
    state.sharedFiles = shared;
    state.shareCalls = 0;
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: (data: { files?: File[] }) => Array.isArray(data.files),
    });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data: { files?: File[]; title?: string }) => {
        state.shareCalls += 1;
        if (mode === 'abort') throw new DOMException('cancelled', 'AbortError');
        for (const file of data.files ?? []) {
          shared.push({ name: file.name, type: file.type, size: file.size, title: data.title });
        }
      },
    });
  }, outcome);
}

/** A browser that cannot share at all, as most desktops. */
async function noShare(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: undefined });
  });
}

async function openMenu(page: Page): Promise<void> {
  await open(page, `/rezept/${LASAGNE}`);
  await tid(page, 'recipe-more').click();
}

test('AC-001: the recipe ⋯ offers "Als PDF herunterladen" and "Als PDF teilen" before "Löschen"', async ({
  page,
}) => {
  await openMenu(page);
  await expect(page.locator('[role="menuitem"]')).toHaveText([
    'Zur Auswahl hinzufügen',
    'Rezept importieren',
    'Zu Sammlung hinzufügen',
    'Als PDF herunterladen',
    'Als PDF teilen',
    'Löschen',
  ]);
});

test('AC-003 / AC-015: "Als PDF herunterladen" downloads "Lasagne.pdf" with its photo', async ({
  page,
}) => {
  await openMenu(page);
  const download = page.waitForEvent('download');
  await tid(page, 'recipe-more-pdf-download').click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('Lasagne.pdf');
  const bytes = await readFile(await file.path());
  expect(bytes.length).toBeGreaterThan(1000);
  expect(bytes.subarray(0, 4).toString('latin1')).toBe('%PDF');
  // The main photo is embedded as an image.
  expect(bytes.toString('latin1')).toContain('/Subtype /Image');
});

test('AC-017: "Als PDF teilen" hands "Lasagne.pdf" to the share menu', async ({ page }) => {
  await fakeFileShare(page, 'share');
  await openMenu(page);
  await tid(page, 'recipe-more-pdf-share').click();
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { sharedFiles: SharedFile[] }).sharedFiles),
    )
    .toEqual([
      { name: 'Lasagne.pdf', type: 'application/pdf', size: expect.any(Number), title: 'Lasagne' },
    ]);
  await expect(toastMessage(page)).toHaveCount(0);
});

test('AC-018: without file sharing "Als PDF teilen" downloads and says so', async ({ page }) => {
  await noShare(page);
  await openMenu(page);
  const download = page.waitForEvent('download');
  await tid(page, 'recipe-more-pdf-share').click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('Lasagne.pdf');
  await expect(toastMessage(page)).toHaveText('Teilen geht hier nicht – PDF heruntergeladen');
});

test('AC-019: cancelling the share menu shows nothing', async ({ page }) => {
  await fakeFileShare(page, 'abort');
  await openMenu(page);
  let downloaded = false;
  page.on('download', () => {
    downloaded = true;
  });
  await tid(page, 'recipe-more-pdf-share').click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { shareCalls: number }).shareCalls))
    .toBe(1);
  await expect(toastMessage(page)).toHaveCount(0);
  expect(downloaded).toBe(false);
});
