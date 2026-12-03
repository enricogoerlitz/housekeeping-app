import { randomUUID } from 'node:crypto';

import type { Page } from '@playwright/test';

import {
  accessToken,
  contentReady,
  createTestHousehold,
  deleteTestHousehold,
  expect,
  open,
  openInHousehold,
  rpc,
  settle,
  test,
  tid,
  unique,
} from './helpers';
import { seedIds } from './seed-ids';

// Code review 03.12. (release December), section 3: tabs inside a window change with a swipe
// (`TabSwipeContent`, spec 0055 REQ-002), and what pages with ‹ › pages with a swipe too
// (`SwipeArea`, like the day window of the calendar, spec 0016 REQ-006). Phone with a finger.

const LASAGNE = seedIds['rec-lasagne'];

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

/** The element stands: a window slides in and grows first, a finger would miss it. */
async function standing(page: Page, id: string): Promise<void> {
  let last = '';
  await expect
    .poll(
      async () => {
        const now = JSON.stringify(await tid(page, id).boundingBox());
        const same = now === last;
        last = now;
        return same;
      },
      { intervals: [100] },
    )
    .toBe(true);
}

/** A finger move by `dx` sideways (or `dy` down) from the upper middle of the element `id`. */
async function swipe(page: Page, id: string, dx: number, dy = 0): Promise<void> {
  await standing(page, id);
  const box = await tid(page, id).boundingBox();
  const x = 200;
  const y = (box?.y ?? 400) + Math.min(60, (box?.height ?? 120) / 2);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (const step of [0.1, 0.3, 0.6, 1]) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: x + dx * step, y: y + dy * step }],
    });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await settle(page);
}

test('the photo window: a swipe changes between "Bild wählen" and "KI"', async ({ page }) => {
  await open(page, '/?fenster=neu-eintrag');
  await tid(page, 'add-entry-search').fill(`Zqx ${unique()}`);
  await tid(page, 'add-entry-new-recipe').click();
  await tid(page, 'add-entry-recipe-form-photo').click();
  const window = tid(page, 'add-entry-recipe-form-photo-window');
  await expect(window.getByRole('tab', { name: 'Bild wählen' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await swipe(page, 'add-entry-recipe-form-photo-window-preview', -160);
  await expect(window.getByRole('tab', { name: 'KI' })).toHaveAttribute('aria-selected', 'true');
  await swipe(page, 'add-entry-recipe-form-photo-window-preview', 160);
  await expect(window.getByRole('tab', { name: 'Bild wählen' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

test('the cooking mode: a swipe on the step goes to the next and back', async ({ page }) => {
  await open(page, `/rezept/${LASAGNE}`);
  await contentReady(page);
  await tid(page, 'start-cooking').click();
  await expect(tid(page, 'cook-step-index')).toHaveText(/^Schritt 1 von/);
  await swipe(page, 'cook-step-text', -160);
  await expect(tid(page, 'cook-step-index')).toHaveText(/^Schritt 2 von/);
  await swipe(page, 'cook-step-text', 160);
  await expect(tid(page, 'cook-step-index')).toHaveText(/^Schritt 1 von/);
  // Before the first step there is nothing; the swipe changes nothing.
  await swipe(page, 'cook-step-text', 160);
  await expect(tid(page, 'cook-step-index')).toHaveText(/^Schritt 1 von/);
});

test('"Einplanen": a swipe on the week shows the next one and back', async ({ page }) => {
  await open(page, `/rezept/${LASAGNE}`);
  await contentReady(page);
  await tid(page, 'recipe-plan').click();
  const week = tid(page, 'plan-recipe-week');
  const first = await week.textContent();
  await swipe(page, 'plan-recipe-day', -160);
  await expect(week).not.toHaveText(first ?? '');
  await tid(page, 'plan-recipe-week-prev').click();
  await expect(week).toHaveText(first ?? '');
  await tid(page, 'plan-recipe-week-next').click();
  const next = await week.textContent();
  await swipe(page, 'plan-recipe-day', 160);
  await expect(week).not.toHaveText(next ?? '');
  await expect(week).toHaveText(first ?? '');
});

test.describe('the video of the cooking mode', () => {
  let household: { id: string; name: string };
  test.beforeEach(async ({ page }) => {
    const name = `Video ${unique()}`;
    household = { id: await createTestHousehold(name), name };
    await openInHousehold(page, household);
  });
  test.afterEach(() => deleteTestHousehold(household.id));

  // The full-screen viewer of photos (`PhotoViewer`): pulled down, it goes like a photo does.
  test('plays in the full-screen viewer, which a pull down closes', async ({
    page,
    allowConsoleError,
  }) => {
    // The video file itself does not exist: its download answers 400.
    allowConsoleError(/^Failed to load resource: the server responded with a status of 400/);
    const title = `Suppe ${unique()}`;
    await page.goto('/rezepte');
    await tid(page, 'recipe-new').click();
    await tid(page, 'new-recipe-title').fill(title);
    await tid(page, 'new-recipe-save').click();
    await expect(tid(page, 'recipe-title')).toHaveText(title);
    const recipeId = /\/rezept\/([0-9a-f-]{36})/.exec(page.url())?.[1] ?? '';
    // A stored video, as fetch-video adds it; the file itself is not needed here.
    const added = await rpc<boolean>(await accessToken('enrico'), 'add_recipe_video', {
      p_household_id: household.id,
      p_recipe_id: recipeId,
      p_video: { path: `${household.id}/recipes/${recipeId}/${randomUUID()}.mp4` },
    });
    expect(added).toBe(true);
    await page.goto(`/rezept/${recipeId}/kochen`);
    await tid(page, 'cook-video').click();
    await expect(tid(page, 'recipe-video-player')).toBeVisible();
    await swipe(page, 'recipe-video-player', 0, 300);
    await expect(tid(page, 'recipe-video-player')).toHaveCount(0);
    await expect(tid(page, 'cooking-screen')).toBeVisible();
  });
});
