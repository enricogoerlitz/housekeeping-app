import type { AgentStreamEvent } from '@housekeeping/core';
import type { Page } from '@playwright/test';

import { fakeAgent, pushEvents } from './agent-fake';
import {
  accessToken,
  ACTIVE,
  expect,
  open,
  rpc,
  supabaseFetch,
  test,
  TODAY,
  tid,
  unique,
} from './helpers';

// Spec 0082, REQ-004: "Zurück" from the recipe editor opened with "Prüfen und anlegen" in the chat
// brings the chat in from the left, like every way back, with the chat where it was. Enrico saw it
// come in from the right on his phone. The answer is written by the test (agent-fake.ts).

const CARD = 'agent-turn-1-extra-0';
/** Enough answer text above the draft that the chat scrolls. */
const LONG_TEXT = Array.from(
  { length: 30 },
  (_, index) => `Absatz ${index + 1}: Ein paar Gedanken zum Gericht.`,
).join('\n\n');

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
        },
        sources: [],
      },
    },
  };
  await pushEvents(page, 0, [
    { type: 'chat', chatId: 'cccccccc-0000-4000-8000-000000008204', title: 'Rezept' },
    { type: 'text', delta: LONG_TEXT },
    draft,
    { type: 'done' },
  ]);
  await expect(tid(page, `${CARD}-title`)).toHaveText(title);
}

/** The chat's scroll position, read from its scroll area. */
function chatScroll(page: Page): Promise<number> {
  return tid(page, 'agent-messages').evaluate((element) => {
    let area = element.parentElement;
    while (area && !['auto', 'scroll'].includes(getComputedStyle(area).overflowY))
      area = area.parentElement;
    return area?.scrollTop ?? -1;
  });
}

/** Scrolls the chat so the draft's buttons are in view, a bit above its end. */
async function scrollToCard(page: Page): Promise<number> {
  await tid(page, `${CARD}-check`).scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const at = await chatScroll(page);
  expect(at).toBeGreaterThan(200);
  return at;
}

/**
 * Records, on every animation frame, the left edge of the chat while it is painted in the window,
 * until `stopFrames`.
 */
async function watchChat(page: Page): Promise<void> {
  await page.evaluate(() => {
    const lefts: number[] = [];
    const state = window as unknown as { __lefts: number[]; __stop: boolean };
    state.__lefts = lefts;
    state.__stop = false;
    const painted = (element: Element): boolean => {
      const box = element.getBoundingClientRect();
      if (box.width === 0 || box.right <= 0 || box.left >= innerWidth) return false;
      for (let node: Element | null = element; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
        if (Number(style.opacity) === 0) return false;
      }
      return true;
    };
    const tick = () => {
      if (state.__stop) return;
      const chat = document.querySelector('[data-testid="agent-screen"]');
      if (chat && painted(chat)) lefts.push(Math.round(chat.getBoundingClientRect().left));
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

async function stopFrames(page: Page): Promise<number[]> {
  return page.evaluate(() => {
    const state = window as unknown as { __lefts: number[]; __stop: boolean };
    state.__stop = true;
    return state.__lefts;
  });
}

/**
 * Leaves the recipe with `leave` (and "Verwerfen" of the draft, when asked) and returns the left
 * edges of the chat while it came back.
 */
async function backToChat(page: Page, leave: string, discard = false): Promise<number[]> {
  await watchChat(page);
  await tid(page, leave).click();
  if (discard) await page.getByRole('button', { name: 'Verwerfen', exact: true }).click();
  await expect(tid(page, `${CARD}-title`)).toBeVisible();
  await page.waitForTimeout(600);
  return stopFrames(page);
}

/** The chat slid in from the left: several frames on the way, none right of its place. */
function cameFromLeft(lefts: number[]): void {
  expect(lefts.filter((left) => left < -5).length).toBeGreaterThan(3);
  expect(lefts.filter((left) => left > 5)).toEqual([]);
  expect(lefts.at(-1)).toBe(0);
}

async function deleteRecipe(title: string): Promise<void> {
  const token = await accessToken('enrico');
  const found = (await (
    await supabaseFetch(
      `/rest/v1/recipes?title=eq.${encodeURIComponent(title)}&select=id,photo_path`,
      { token },
    )
  ).json()) as { id: string; photo_path: string | null }[];
  for (const recipe of found) {
    await rpc(token, 'delete_recipe', { recipe_id: recipe.id, today: TODAY });
    if (recipe.photo_path)
      await supabaseFetch('/storage/v1/object/household-media', {
        method: 'DELETE',
        token,
        body: { prefixes: [recipe.photo_path] },
      });
  }
}

test.describe('on a touch phone', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    screen: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test('AC-006: after "Anlegen" the chat comes back from the left, at its old place', async ({
    page,
  }) => {
    const title = `Ofenkarotten ${unique()}`;
    try {
      await answerWithDraft(page, title);
      const before = await scrollToCard(page);
      await tid(page, `${CARD}-check`).click();
      await expect(tid(page, 'recipe-head-title')).toHaveValue(title);
      await tid(page, 'recipe-edit-save').click();
      await expect(tid(page, 'recipe-title')).toHaveText(title);
      await page.waitForTimeout(400);

      cameFromLeft(await backToChat(page, 'back'));
      await expect(page).toHaveURL(/\/ki-agent/);
      expect(Math.abs((await chatScroll(page)) - before)).toBeLessThan(4);
      await expect(tid(page, `${CARD}-open`)).toBeVisible();
    } finally {
      await deleteRecipe(title);
    }
  });

  test('AC-007: after "Abbrechen" the chat comes back from the left too', async ({ page }) => {
    const title = `Ofenkarotten ${unique()}`;
    await answerWithDraft(page, title);
    const before = await scrollToCard(page);
    await tid(page, `${CARD}-check`).click();
    await expect(tid(page, 'recipe-head-title')).toHaveValue(title);
    await page.waitForTimeout(400);

    cameFromLeft(await backToChat(page, 'recipe-edit-cancel', true));
    await expect(tid(page, `${CARD}-check`)).toBeVisible();
    await expect(page).toHaveURL(/\/ki-agent/);
    expect(Math.abs((await chatScroll(page)) - before)).toBeLessThan(4);

    // Opened again: the draft is in the edit mode, whose bar has "Abbrechen" as its only way out
    // and no "‹ Agent" (spec 0114, REQ-013, AC-017).
    await tid(page, `${CARD}-check`).click();
    await expect(tid(page, 'recipe-head-title')).toHaveValue(title);
    await expect(tid(page, 'recipe-edit-cancel')).toBeVisible();
    await expect(page.locator(`[data-testid="back"]${ACTIVE}`)).toHaveCount(0);
  });

  // Safari's own edge swipe shows its picture of the chat taken when the recipe opened, and keeps
  // it until the page's render tree has half the size it had then; that picture counted the editor
  // too. Without the editor the chat alone stayed below, and the old picture (draft not yet saved)
  // stood for 3 s until WebKit's watchdog (simulator, WebKit log "Swipe Snapshot Removal").
  test('AC-009: swiped back from the left edge, the chat is live at once like after "‹ Agent"', async ({
    page,
  }) => {
    const title = `Ofenkarotten ${unique()}`;
    try {
      await answerWithDraft(page, title);
      const before = await scrollToCard(page);
      await tid(page, `${CARD}-check`).click();
      await expect(tid(page, 'recipe-head-title')).toHaveValue(title);
      await tid(page, 'recipe-edit-save').click();
      await expect(tid(page, 'recipe-title')).toHaveText(title);
      await page.waitForTimeout(400);
      const recipePage = await page.evaluate(() => document.body.getElementsByTagName('*').length);

      await watchChat(page);
      await page.evaluate(() => {
        const state = window as unknown as { __firstFrame: { elements: number; open: boolean } };
        window.addEventListener('popstate', () =>
          requestAnimationFrame(() => {
            state.__firstFrame = {
              elements: document.body.getElementsByTagName('*').length,
              open: !!document.querySelector('[data-testid="agent-turn-1-extra-0-open"]'),
            };
          }),
        );
      });
      // What Safari lets the page see of its edge swipe: a touch at the left edge that moves and is
      // taken over (cancelled), then the history goes back.
      const cdp = await page.context().newCDPSession(page);
      const at = (x: number) => [{ x, y: 420 }];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(3) });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(60) });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
      await page.evaluate(() => window.history.back());
      await expect(tid(page, `${CARD}-open`)).toBeVisible();
      await page.waitForTimeout(600);
      const lefts = await stopFrames(page);

      // iOS animated the way back: no slide of our own (spec 0034, AC-007).
      expect(lefts.filter((left) => left !== 0)).toEqual([]);
      const first = await page.evaluate(
        () =>
          (window as unknown as { __firstFrame: { elements: number; open: boolean } }).__firstFrame,
      );
      // The first picture after the way back shows the saved recipe and still holds as much as the
      // page left, so WebKit takes its old picture away with it.
      expect(first.open).toBe(true);
      expect(first.elements).toBeGreaterThanOrEqual(recipePage);
      // Then only the chat is left, at its old place, and it takes a tap at once.
      await expect(page.locator('[data-render-tree-hold]')).toHaveCount(0);
      await expect(page).toHaveURL(/\/ki-agent/);
      expect(Math.abs((await chatScroll(page)) - before)).toBeLessThan(4);
      await tid(page, 'agent-input').click();
      await expect(tid(page, 'agent-input')).toBeFocused();
    } finally {
      await deleteRecipe(title);
    }
  });
});

test.describe('on a desktop', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('AC-006: "‹ Agent" after "Anlegen" returns to the chat at its old place', async ({
    page,
  }) => {
    const title = `Ofenkarotten ${unique()}`;
    try {
      await answerWithDraft(page, title);
      const before = await scrollToCard(page);
      await tid(page, `${CARD}-check`).click();
      await expect(tid(page, 'recipe-head-title')).toHaveValue(title);
      await tid(page, 'recipe-edit-save').click();
      await expect(tid(page, 'recipe-title')).toHaveText(title);
      await tid(page, 'back').click();
      await expect(tid(page, `${CARD}-open`)).toBeVisible();
      await expect(page).toHaveURL(/\/ki-agent/);
      expect(Math.abs((await chatScroll(page)) - before)).toBeLessThan(4);
    } finally {
      await deleteRecipe(title);
    }
  });
});
