import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { AgentStreamEvent } from '@housekeeping/core';
import type { Page } from '@playwright/test';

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

// Spec 0082, REQ-005: the one-tap AI image of the agent's cards (spec 0075, REQ-031) on the
// placeholder of the recipe page itself, viewed and edited. A household of its own; the image
// function is stubbed like in rundgang-agent-kartenbild-1204.

const PHOTO = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures/eislaufen-gps.jpg');
const BUTTON = 'recipe-make-image';
const household = { id: '', name: `E2E Rezeptbild ${unique()}` };
const carrot = randomUUID();
const ofen = randomUUID();
const dal = randomUUID();
const lasagne = randomUUID();
const suppe = randomUUID();
const eintopf = randomUUID();
const sammlung = randomUUID();

const recipe = (id: string, title: string, extra: Record<string, unknown> = {}) => ({
  kind: 'insert',
  table: 'recipes',
  row: { id, title, kind: 'recipe', servings: 2, ...extra },
});

test.beforeAll(async ({ browser }) => {
  household.id = await createTestHousehold(household.name);
  const token = await accessToken('enrico');
  // A recipe with its own photo, small enough for the app's check of a downloaded photo.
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
        table: 'recipes',
        row: { id: sammlung, title: 'Sammlung E2E', kind: 'collection', course: null, servings: 2 },
      },
    ],
  });
});
test.afterAll(async () => {
  if (household.id) await deleteTestHousehold(household.id);
});

async function openRecipe(page: Page, id: string): Promise<void> {
  await openInHousehold(page, household);
  await page.goto(`/rezept/${id}`);
  await expect(tid(page, 'recipe-detail')).toBeVisible();
}

/** The photo_path of a recipe on the server. */
async function photoPath(filter: string): Promise<string | null | undefined> {
  const token = await accessToken('enrico');
  const rows = (await (
    await supabaseFetch(`/rest/v1/recipes?${filter}&select=photo_path`, { token })
  ).json()) as { photo_path: string | null }[];
  return rows.length === 0 ? undefined : (rows[0]?.photo_path ?? null);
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

test('AC-010: in der Ansicht erzeugt ein Tipp auf den Platzhalter das Foto des Rezepts', async ({
  page,
}) => {
  const images = await stubImages(page);
  await openRecipe(page, ofen);
  const button = tid(page, BUTTON);
  await expect(button).toHaveAccessibleName('Bild mit KI erzeugen');
  // The button stands on the placeholder: no photo to zoom.
  await expect(tid(page, 'recipe-photo')).toBeVisible();
  await expect(tid(page, 'recipe-photo-zoom')).toHaveCount(0);
  expect(images.state.asked).toEqual([]);

  images.holdAll();
  await button.click();
  await expect(page.getByRole('progressbar', { name: 'Bild wird erzeugt' })).toBeVisible();
  await expect(button).toHaveCount(0);
  // Nothing else overwrites the image while it is made (decision 6).
  await expect(tid(page, 'recipe-photo-change')).toHaveAttribute('aria-disabled', 'true');
  expect(images.state.asked).toHaveLength(1);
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

  await expect.poll(() => photoPath(`id=eq.${ofen}`)).toBeTruthy();
  await expect(tid(page, 'recipe-photo-zoom')).toBeVisible();
  await expect(button).toHaveCount(0);
});

test('AC-011: beim Bearbeiten wird das Bild sofort das Foto, die Änderungen bleiben', async ({
  page,
}) => {
  await stubImages(page);
  await openRecipe(page, dal);
  await tid(page, 'recipe-edit').click();
  await tid(page, 'recipe-head-title').fill('Dal E2E neu');
  await tid(page, BUTTON).click();
  await expect.poll(() => photoPath(`id=eq.${dal}`)).toBeTruthy();
  await expect(tid(page, BUTTON)).toHaveCount(0);
  await expect(tid(page, 'recipe-photo-zoom')).toBeVisible();
  await expect(tid(page, 'recipe-head-title')).toHaveValue('Dal E2E neu');
  await tid(page, 'recipe-edit-save').click();
  await expect(tid(page, 'recipe-title')).toHaveText('Dal E2E neu');
});

test('AC-012: ein Entwurf aus „Prüfen und anlegen“ behält das Bild bis „Speichern“', async ({
  page,
}) => {
  await stubImages(page);
  const title = `Karottenpfanne ${unique()}`;
  await fakeAgent(page);
  await openInHousehold(page, household);
  await page.goto('/ki-agent');
  await tid(page, 'agent-input').fill('Ein Rezept bitte');
  await tid(page, 'agent-send').click();
  const draft: AgentStreamEvent = {
    type: 'extra',
    extra: {
      kind: 'recipe_draft',
      id: 'call_d',
      reply: {
        draft: {
          title,
          description: 'Bunt aus der Pfanne.',
          servings: 2,
          totalMinutes: 20,
          course: 'main',
          tags: [],
          variants: [],
          ingredients: [{ name: 'Karotte E2E', amount: '3' }],
          steps: [{ text: 'Schneiden und braten.' }],
          imagePrompt: 'Carrots in a pan',
        },
        sources: [],
      },
    },
  };
  await pushEvents(page, 0, [
    { type: 'chat', chatId: randomUUID(), title: 'Rezept' },
    { type: 'text', delta: 'Hier ist der Entwurf.' },
    draft,
    { type: 'done' },
  ]);
  await endStream(page, 0);
  await tid(page, 'agent-turn-1-extra-0-check').click();
  await expect(tid(page, 'recipe-head-title')).toHaveValue(title);

  await tid(page, BUTTON).click();
  await expect(tid(page, 'recipe-photo-pending')).toBeVisible();
  await expect(tid(page, BUTTON)).toHaveCount(0);
  expect(await photoPath(`title=eq.${encodeURIComponent(title)}`)).toBeUndefined();

  await tid(page, 'recipe-edit-save').click();
  await expect(tid(page, 'recipe-title')).toHaveText(title);
  await expect.poll(() => photoPath(`title=eq.${encodeURIComponent(title)}`)).toBeTruthy();
});

test('AC-013: mit eigenem Foto und bei einer Sammlung gibt es keinen Knopf', async ({ page }) => {
  await stubImages(page);
  await openRecipe(page, lasagne);
  await expect(tid(page, 'recipe-photo-zoom')).toBeVisible();
  await expect(tid(page, BUTTON)).toHaveCount(0);
  await tid(page, 'recipe-edit').click();
  await expect(tid(page, 'recipe-head-title')).toBeVisible();
  await expect(tid(page, BUTTON)).toHaveCount(0);

  await page.goto(`/rezept/${sammlung}`);
  await expect(tid(page, 'recipe-photo-change')).toBeVisible();
  await expect(tid(page, BUTTON)).toHaveCount(0);
});

test('AC-014: offline ist der Knopf ausgegraut und erzeugt nichts', async ({ page }) => {
  const images = await stubImages(page);
  await openRecipe(page, eintopf);
  await goOffline(page);
  const button = tid(page, BUTTON);
  await expect(button).toHaveAttribute('aria-disabled', 'true');
  await button.click({ force: true });
  expect(images.state.asked).toEqual([]);
  expect(await photoPath(`id=eq.${eintopf}`)).toBeNull();
});

test('AC-015: lehnt die Bild-KI ab, sagt ein Hinweis warum und der Knopf kommt wieder', async ({
  page,
  allowConsoleError,
}) => {
  allowConsoleError(/^Failed to load resource: the server responded with a status of 503/);
  const images = await stubImages(page);
  await openRecipe(page, suppe);
  images.state.fail = true;
  const button = tid(page, BUTTON);
  await button.click();
  await expect(toastMessage(page)).toContainText('nicht gelungen');
  await expect(button).toBeEnabled();
  expect(await photoPath(`id=eq.${suppe}`)).toBeNull();
});
