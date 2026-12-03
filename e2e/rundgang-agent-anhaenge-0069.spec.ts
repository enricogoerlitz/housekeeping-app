import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { Page, Route } from '@playwright/test';

import { expect, open, test, tid } from './helpers';

// Spec 0069, REQ-013: files dropped onto or pasted into the chat become attachments like those of
// "+": several photos and a PDF at once, a copied image, the address of a picture (loaded by
// fetch-image) and an image dragged out of a web page. A page link stays text.

const here = path.dirname(fileURLToPath(import.meta.url));
const PHOTO = path.join(here, 'fixtures/eislaufen-gps.jpg');

/** The attachment chips over the field (not their buttons). */
const chips = (page: Page) =>
  tid(page, 'agent-input-files').locator(
    '[data-testid^="agent-attachment-"]:not([data-testid$="-open"]):not([data-testid$="-remove"])',
  );

/** Drops or pastes files (base64) or text on the page, as the browser would. */
async function hand(
  page: Page,
  kind: 'drop' | 'paste',
  content: {
    files?: { name: string; type: string; base64: string }[];
    text?: Record<string, string>;
  },
): Promise<void> {
  await page.evaluate(
    ({ kind, content }) => {
      const data = new DataTransfer();
      for (const file of content.files ?? []) {
        const bytes = Uint8Array.from(atob(file.base64), (char) => char.charCodeAt(0));
        data.items.add(new File([bytes], file.name, { type: file.type }));
      }
      for (const [type, value] of Object.entries(content.text ?? {})) data.setData(type, value);
      const target = document.activeElement ?? document.body;
      if (kind === 'paste') {
        target.dispatchEvent(
          new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
        );
        return;
      }
      for (const type of ['dragenter', 'dragover', 'drop'])
        document.body.dispatchEvent(
          new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true }),
        );
    },
    { kind, content },
  );
}

test('REQ-013: several dropped files and a copied image become attachments', async ({ page }) => {
  const photo = (await readFile(PHOTO)).toString('base64');
  await open(page, '/ki-agent');
  await expect(tid(page, 'agent-input')).toBeVisible();
  // Two photos and a PDF dropped at once.
  await hand(page, 'drop', {
    files: [
      { name: 'eins.jpg', type: 'image/jpeg', base64: photo },
      { name: 'zwei.jpg', type: 'image/jpeg', base64: photo },
      { name: 'rezept.pdf', type: 'application/pdf', base64: btoa('%PDF-1.4 Rezept') },
    ],
  });
  await expect(chips(page)).toHaveCount(3);
  // A copied image (Copy Image) pasted into the field.
  await tid(page, 'agent-input').focus();
  await hand(page, 'paste', { files: [{ name: 'kopie.png', type: 'image/jpeg', base64: photo }] });
  await expect(chips(page)).toHaveCount(4);
});

test('REQ-013: a pasted picture address and an image out of a web page go as images', async ({
  page,
}) => {
  const photo = await readFile(PHOTO);
  const loaded: string[] = [];
  await page.route('**/functions/v1/fetch-image', async (route: Route) => {
    loaded.push((route.request().postDataJSON() as { url: string }).url);
    await route.fulfill({ contentType: 'application/octet-stream', body: photo });
  });
  await open(page, '/ki-agent');
  await tid(page, 'agent-input').focus();
  await hand(page, 'paste', { text: { 'text/plain': 'https://example.com/fotos/teller.jpg' } });
  await expect(chips(page)).toHaveCount(1);
  expect(loaded).toEqual(['https://example.com/fotos/teller.jpg']);
  await expect(tid(page, 'agent-input')).toHaveValue('');
  // An image dragged out of a web page arrives as its address and as HTML.
  await hand(page, 'drop', {
    text: {
      'text/uri-list': 'https://example.com/bild',
      'text/html': '<img src="https://example.com/bild">',
    },
  });
  await expect(chips(page)).toHaveCount(2);
  expect(loaded).toEqual(['https://example.com/fotos/teller.jpg', 'https://example.com/bild']);
  // Any other link only becomes text: loading it would use up a one-time link.
  await hand(page, 'drop', { text: { 'text/uri-list': 'https://example.com/einmal/abc' } });
  await expect(tid(page, 'agent-input')).toHaveValue('https://example.com/einmal/abc');
  await expect(chips(page)).toHaveCount(2);
  expect(loaded).toHaveLength(2);
});

test('REQ-013: a pasted page link stays text with its chip', async ({ page }) => {
  await open(page, '/ki-agent');
  const input = tid(page, 'agent-input');
  await input.focus();
  await page.keyboard.insertText('https://www.chefkoch.de/rezepte/1/lasagne.html');
  await expect(input).toHaveValue('https://www.chefkoch.de/rezepte/1/lasagne.html');
  await expect(chips(page)).toHaveCount(0);
});
