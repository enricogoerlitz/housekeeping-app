import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { AgentStreamEvent } from '@housekeeping/core';
import type { Page } from '@playwright/test';

import { fakeAgent, pushEvents } from './agent-fake';
import {
  accessToken,
  expect,
  goOffline,
  open,
  rpc,
  supabaseFetch,
  test,
  TODAY,
  tid,
  unique,
} from './helpers';

// Spec 0075, REQ-030 (Nachtrag 04.12.2026): every unsaved recipe draft in the chat has an AI
// image button on its preview; the image goes along with "Prüfen und anlegen". The answer is
// written by the test (agent-fake.ts), the image function is stubbed.

const CHAT = 'cccccccc-0000-4000-8000-0000000000c4';
const PHOTO = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures/eislaufen-gps.jpg');
const CARD = 'agent-turn-1-extra-0';

/** A draft without an image wish, its one ingredient in the seed's catalogue. */
async function answerWithDraft(page: Page, title: string): Promise<void> {
  await fakeAgent(page);
  await open(page, '/ki-agent');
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
          description: 'Bunt aus dem Ofen.',
          servings: 2,
          totalMinutes: 30,
          course: 'main',
          tags: [],
          variants: [],
          ingredients: [{ name: 'Karotte', amount: '3' }],
          steps: [{ text: 'Schneiden und backen.' }],
          imagePrompt: 'Roasted carrots on a plate',
        },
        sources: [],
      },
    },
  };
  await pushEvents(page, 0, [
    { type: 'chat', chatId: CHAT, title: 'Rezept' },
    { type: 'text', delta: 'Hier ist der Entwurf.' },
    draft,
    { type: 'done' },
  ]);
  await expect(tid(page, `${CARD}-title`)).toHaveText(title);
}

test('AC-092, AC-093, AC-094, AC-095: Bild auf der Vorschau erzeugen, neu erzeugen und mit „Prüfen und anlegen“ übernehmen', async ({
  page,
  allowConsoleError,
}) => {
  allowConsoleError(/^Failed to load resource: the server responded with a status of 503/);
  const asked: string[] = [];
  const jpeg = (await readFile(PHOTO)).toString('base64');
  let fail = false;
  await page.route('**/functions/v1/ai-image*', async (route) => {
    asked.push((route.request().postDataJSON() as { prompt: string }).prompt);
    if (fail) await route.fulfill({ status: 503, json: { error: 'ai_unavailable' } });
    else await route.fulfill({ json: { images: [jpeg], failed: 0 } });
  });
  const title = `Ofenkarotten ${unique()}`;
  await answerWithDraft(page, title);

  // AC-092: the button sits on the preview although no image was wished; nothing is made unasked
  // and the old link under the card is gone.
  const button = tid(page, `${CARD}-make-image`);
  await expect(button).toHaveAccessibleName('Bild mit KI erzeugen');
  await expect(tid(page, `${CARD}-preview`).getByTestId(`${CARD}-make-image`)).toBeVisible();
  await expect(page.getByText('Bild erzeugen', { exact: true })).toHaveCount(0);
  expect(asked).toEqual([]);

  // AC-093: a tap makes the image from the description, in place in the thumbnail.
  await button.click();
  const image = tid(page, CARD).getByAltText('Foto zum Entwurf');
  await expect(image).toBeVisible();
  expect(asked).toEqual(['Roasted carrots on a plate']);
  const first = await image.getAttribute('src');

  // AC-094: tapping again makes a new one; a failure says so and the image and button stay.
  await expect(button).toHaveAccessibleName('Neues Bild mit KI erzeugen');
  fail = true;
  await button.click();
  await expect(tid(page, `${CARD}-image-failed`)).toContainText('nicht gelungen');
  await expect(image).toBeVisible();
  await expect(button).toBeEnabled();
  fail = false;
  await button.click();
  await expect(tid(page, `${CARD}-image-failed`)).toHaveCount(0);
  await expect.poll(() => image.getAttribute('src')).not.toBe(first);
  expect(asked).toHaveLength(3);

  // AC-095: "Prüfen und anlegen" hands the image to the editor, "Anlegen" saves it on the recipe.
  await tid(page, `${CARD}-check`).click();
  await expect(tid(page, 'recipe-head-title')).toHaveValue(title);
  await expect(tid(page, 'recipe-photo-pending')).toBeVisible();
  await tid(page, 'recipe-edit-save').click();
  await expect(tid(page, 'recipe-title')).toHaveText(title);
  const token = await accessToken('enrico');
  const stored = async () =>
    (await (
      await supabaseFetch(
        `/rest/v1/recipes?title=eq.${encodeURIComponent(title)}&select=id,photo_path`,
        { token },
      )
    ).json()) as { id: string; photo_path: string | null }[];
  await expect.poll(async () => (await stored())[0]?.photo_path ?? null).toBeTruthy();
  const [recipe] = await stored();
  await rpc(token, 'delete_recipe', { recipe_id: recipe!.id, today: TODAY });
  await supabaseFetch('/storage/v1/object/household-media', {
    method: 'DELETE',
    token,
    body: { prefixes: [recipe!.photo_path] },
  });
  expect(await stored()).toEqual([]);
});

test('AC-096: offline ist der Bildknopf ausgegraut', async ({ page }) => {
  const asked: string[] = [];
  await page.route('**/functions/v1/ai-image*', async (route) => {
    asked.push(route.request().url());
    await route.abort();
  });
  await answerWithDraft(page, `Offline-Karotten ${unique()}`);
  await goOffline(page);
  const button = tid(page, `${CARD}-make-image`);
  await expect(button).toHaveAttribute('aria-disabled', 'true');
  await button.click({ force: true });
  expect(asked).toEqual([]);
});
