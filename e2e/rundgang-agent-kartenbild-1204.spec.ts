import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { AgentExtra } from '@housekeeping/core';
import type { Locator, Page } from '@playwright/test';

import { endStream, fakeAgent, pushEvents } from './agent-fake';
import {
  accessToken,
  createTestHousehold,
  deleteTestHousehold,
  expect,
  goOffline,
  openInHousehold,
  rpc,
  supabaseFetch,
  test,
  tid,
  toastMessage,
  unique,
} from './helpers';

// Spec 0075, REQ-031 (Nachtrag 04.12.2026): a recipe without a photo among the household's entries
// the agent shows (show_entities) gets its AI image with one tap on the placeholder, saved at once.
// A household of its own; the answer is written by the test (agent-fake.ts), the image function is
// stubbed.

const PHOTO = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures/eislaufen-gps.jpg');
const ROW = 'agent-turn-1-extra-0';
const household = { id: '', name: `E2E Kartenbild ${unique()}` };
const carrot = randomUUID();
const ofen = randomUUID();
const dal = randomUUID();
const lasagne = randomUUID();
const suppe = randomUUID();
const eintopf = randomUUID();
const mario = randomUUID();
const zoo = randomUUID();

const recipe = (id: string, title: string, extra: Record<string, unknown> = {}) => ({
  kind: 'insert',
  table: 'recipes',
  row: { id, title, kind: 'recipe', servings: 2, ...extra },
});

test.beforeAll(async ({ browser }) => {
  household.id = await createTestHousehold(household.name);
  const token = await accessToken('enrico');
  // A recipe with its own photo (the bundled sample photo is the seed's only), small enough for
  // the app's check of a downloaded photo.
  const own = `${household.id}/recipes/${lasagne}/${randomUUID()}.jpg`;
  const drawer = await browser.newPage();
  const dataUrl = await drawer.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 300;
    const context = canvas.getContext('2d');
    if (context) {
      context.fillStyle = '#c0583a';
      context.fillRect(0, 0, 400, 300);
    }
    return canvas.toDataURL('image/jpeg');
  });
  await drawer.close();
  const bytes = new Uint8Array(Buffer.from(dataUrl.split(',')[1] ?? '', 'base64'));
  for (const object of [own, own.replace(/\.jpg$/, '.thumb.jpg')]) {
    const response = await supabaseFetch(`/storage/v1/object/household-media/${object}`, {
      method: 'POST',
      token,
      body: bytes,
      headers: { 'content-type': 'image/jpeg' },
    });
    if (!response.ok) throw new Error(`upload failed: ${response.status}`);
  }
  await rpc(token, 'apply_changes', {
    p_household_id: household.id,
    p_ops: [
      {
        kind: 'insert',
        table: 'articles',
        row: {
          id: carrot,
          name: 'Karotte E2E',
          name_key: 'karotte e2e',
          is_pantry: false,
          needs_review: false,
        },
      },
      recipe(ofen, 'Ofengemüse E2E', {
        description: 'Bunt aus dem Ofen.',
        ingredients: [
          {
            id: randomUUID(),
            articleId: carrot,
            amount: { text: '3', qty: 3 },
            shoppingRule: 'recipeAmount',
          },
        ],
      }),
      recipe(dal, 'Dal E2E'),
      recipe(lasagne, 'Lasagne E2E', { photo_path: own }),
      recipe(suppe, 'Suppe E2E'),
      recipe(eintopf, 'Eintopf E2E'),
      {
        kind: 'insert',
        table: 'restaurants',
        row: { id: mario, name: 'Mario E2E', tags: [], cuisine: 'Italienisch' },
      },
      {
        kind: 'insert',
        table: 'activities',
        row: { id: zoo, name: 'Tierpark E2E', name_key: 'tierpark e2e' },
      },
    ],
  });
});
test.afterAll(async () => {
  if (household.id) await deleteTestHousehold(household.id);
});

async function answerWith(page: Page, ids: { kind: string; id: string }[]): Promise<void> {
  await fakeAgent(page);
  await openInHousehold(page, household);
  await page.goto('/ki-agent');
  await tid(page, 'agent-input').fill('Welche Rezepte haben noch kein Titelbild?');
  await tid(page, 'agent-send').click();
  const extra = { kind: 'entities', id: 'call_e', items: ids } as AgentExtra;
  await pushEvents(page, 0, [
    { type: 'chat', chatId: randomUUID(), title: 'Ohne Bild' },
    { type: 'text', delta: 'Diese haben noch kein Bild:' },
    { type: 'extra', extra },
    { type: 'done' },
  ]);
  await endStream(page, 0);
  await expect(tid(page, `${ROW}-0`)).toBeVisible();
}

/** The photo_path of a recipe on the server. */
async function photoPath(id: string): Promise<string | null> {
  const token = await accessToken('enrico');
  const rows = (await (
    await supabaseFetch(`/rest/v1/recipes?id=eq.${id}&select=photo_path`, { token })
  ).json()) as { photo_path: string | null }[];
  return rows[0]?.photo_path ?? null;
}

/** The card shows a picture, not the placeholder (a card in the row loads it once it is seen). */
async function showsPhoto(card: Locator): Promise<void> {
  await card.scrollIntoViewIfNeeded();
  await expect(card.locator('img').first()).toBeAttached();
}

interface Asked {
  prompt: string;
  context?: { kind: string; title: string; ingredients?: string[]; description?: string };
  count?: number;
}

/** Stubs ai-image; each request waits for `release` when `hold` is on, fails when `fail` is on. */
async function stubImages(page: Page) {
  const jpeg = (await readFile(PHOTO)).toString('base64');
  const state = { asked: [] as Asked[], hold: false, fail: false, release: () => {} };
  let gate = Promise.resolve();
  await page.route('**/functions/v1/ai-image*', async (route) => {
    state.asked.push(route.request().postDataJSON() as Asked);
    if (state.hold) await gate;
    if (state.fail) await route.fulfill({ status: 503, json: { error: 'ai_unavailable' } });
    else await route.fulfill({ json: { images: [jpeg], failed: 0 } });
  });
  return {
    state,
    holdAll: () => {
      state.hold = true;
      gate = new Promise((resolve) => (state.release = resolve));
    },
  };
}

test('AC-097, AC-098, AC-099: in der Galerie erzeugt ein Tipp das Bild, speichert es und lässt die Karte zu', async ({
  page,
}) => {
  const images = await stubImages(page);
  page.on('response', (r) => {
    if (r.url().includes('storage')) console.log('DBG', r.status(), r.url());
  });
  await answerWith(page, [
    { kind: 'recipe', id: ofen },
    { kind: 'recipe', id: dal },
    { kind: 'recipe', id: lasagne },
    { kind: 'restaurant', id: mario },
    { kind: 'activity', id: zoo },
  ]);
  await expect(tid(page, `${ROW}-row`)).toBeVisible();

  // AC-097: only the recipes without a photo carry the button; nothing is made unasked.
  const ofenButton = tid(page, `${ROW}-0-make-image`);
  const dalButton = tid(page, `${ROW}-1-make-image`);
  await expect(ofenButton).toHaveAccessibleName('Bild mit KI erzeugen');
  await expect(dalButton).toBeVisible();
  for (const index of [2, 3, 4])
    await expect(tid(page, `${ROW}-${index}-make-image`)).toHaveCount(0);
  await showsPhoto(tid(page, `${ROW}-2`));
  expect(images.state.asked).toEqual([]);

  // AC-098: two at once; each card pulses on its own, the tap opens no recipe.
  images.holdAll();
  await ofenButton.click();
  await dalButton.click();
  for (const index of [0, 1]) {
    await expect(
      tid(page, `${ROW}-${index}`).getByRole('progressbar', { name: 'Bild wird erzeugt' }),
    ).toBeVisible();
    await expect(tid(page, `${ROW}-${index}-make-image`)).toHaveCount(0);
  }
  await expect(page).toHaveURL(/\/ki-agent/);
  expect(images.state.asked).toHaveLength(2);
  // The prompt is the recipe's: title and main ingredients, with its description as context.
  expect(images.state.asked[0]).toMatchObject({
    prompt: 'Ofengemüse E2E mit Karotte E2E',
    count: 1,
    context: {
      kind: 'recipe',
      title: 'Ofengemüse E2E',
      ingredients: ['Karotte E2E'],
      description: 'Bunt aus dem Ofen.',
    },
  });
  images.state.release();

  // AC-099: saved as the recipe's photo; the card shows it and the button is gone.
  await expect.poll(() => photoPath(ofen)).toBeTruthy();
  await expect.poll(() => photoPath(dal)).toBeTruthy();
  for (const index of [0, 1]) {
    await expect(tid(page, `${ROW}-${index}-make-image`)).toHaveCount(0);
    await showsPhoto(tid(page, `${ROW}-${index}`));
  }
  await expect(page).toHaveURL(/\/ki-agent/);
});

test('AC-097, AC-100: in der Liste sagt ein Fehlschlag warum, der Knopf kommt wieder', async ({
  page,
  allowConsoleError,
}) => {
  allowConsoleError(/^Failed to load resource: the server responded with a status of 503/);
  const images = await stubImages(page);
  await answerWith(page, [
    { kind: 'recipe', id: suppe },
    { kind: 'restaurant', id: mario },
  ]);
  await tid(page, `${ROW}-view-list`).click();
  await expect(tid(page, `${ROW}-list`)).toBeVisible();
  const button = tid(page, `${ROW}-0-make-image`);
  await expect(button).toHaveAccessibleName('Bild mit KI erzeugen');
  await expect(tid(page, `${ROW}-1-make-image`)).toHaveCount(0);

  // AC-100: a failure says so; nothing is saved and the button is back.
  images.state.fail = true;
  await button.click();
  await expect(toastMessage(page)).toContainText('nicht gelungen');
  await expect(button).toBeEnabled();
  expect(await photoPath(suppe)).toBeNull();

  images.state.fail = false;
  await button.click();
  await expect.poll(() => photoPath(suppe)).toBeTruthy();
  await expect(button).toHaveCount(0);
  await showsPhoto(tid(page, `${ROW}-0`));
  await expect(page).toHaveURL(/\/ki-agent/);
});

test('AC-101: offline ist der Bildknopf ausgegraut', async ({ page }) => {
  const images = await stubImages(page);
  await answerWith(page, [{ kind: 'recipe', id: eintopf }]);
  await goOffline(page);
  const button = tid(page, `${ROW}-0-make-image`);
  await expect(button).toHaveAttribute('aria-disabled', 'true');
  await button.click({ force: true });
  expect(images.state.asked).toEqual([]);
  expect(await photoPath(eintopf)).toBeNull();
});
