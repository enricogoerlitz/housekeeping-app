import { randomUUID } from 'node:crypto';

import type { Page } from '@playwright/test';

import {
  accessToken,
  createTestHousehold,
  day,
  deleteTestHousehold,
  expect,
  only,
  openInHousehold,
  rpc,
  test,
  tid,
  unique,
} from './helpers';

// Spec 0116 "Runde 5 – Blätter und Dialoge": a window hands over to the next one only once it is
// out of sight, "Auf die Liste" is a button with its words, and a deleted comment stays while its
// question leaves. A household of its own, deleted afterwards.

only('phone');
test.use({
  viewport: { width: 390, height: 844 },
  screen: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
});

const SYNC = { timeout: 30_000 };
const household = { id: '', name: `Runde5 E2E Blätter ${unique()}` };
const [pumpkin, risotto, yesterday] = [randomUUID(), randomUUID(), randomUUID()];

test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => {
  household.id = await createTestHousehold(household.name);
  const token = await accessToken('enrico');
  const pulled = await rpc<{
    small: { households: { id: string; meal_slots: { id: string }[] }[] };
  }>(token, 'sync_pull', { p_request: { households: {} } });
  const slots = pulled.small.households.find((row) => row.id === household.id)?.meal_slots ?? [];
  await rpc(token, 'apply_changes', {
    p_household_id: household.id,
    p_ops: [
      {
        kind: 'insert',
        table: 'articles',
        row: {
          id: pumpkin,
          name: 'Runde5 Kürbis',
          name_key: 'runde5 kürbis',
          is_pantry: false,
          needs_review: false,
        },
      },
      {
        kind: 'insert',
        table: 'recipes',
        row: {
          id: risotto,
          title: 'Runde5 Risotto',
          kind: 'recipe',
          servings: 2,
          ingredients: [
            {
              id: randomUUID(),
              articleId: pumpkin,
              amount: { text: '1', qty: 1 },
              shoppingRule: 'recipeAmount',
            },
          ],
        },
      },
      {
        kind: 'insert',
        table: 'meal_plan_entries',
        row: {
          id: yesterday,
          date: day(-1),
          slot_id: slots.at(-1)?.id,
          kind: 'recipe',
          recipe_id: risotto,
          eater_ids: [],
          portions: 2,
          sort: 0,
        },
      },
    ],
  });
});
test.afterAll(async () => {
  if (household.id) await deleteTestHousehold(household.id);
});

/**
 * From the next tap on: how many ms later `id` was first seen (`shown`) and last seen (`gone`),
 * frame by frame, counting only what is visible and not an inert copy.
 */
async function timeAfterTap(
  page: Page,
  id: string,
): Promise<() => Promise<{ shown?: number; gone?: number }>> {
  await page.evaluate((watched) => {
    const state: { tap?: number; shown?: number; gone?: number } = {};
    (window as unknown as { timed: typeof state }).timed = state;
    document.addEventListener('pointerup', () => (state.tap ??= performance.now()), true);
    const frame = (now: number) => {
      const seen = [...document.querySelectorAll(`[data-testid="${watched}"]`)].some(
        (node) =>
          !node.closest('[inert]') &&
          node.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
      );
      if (state.tap !== undefined && seen) {
        state.shown ??= now - state.tap;
        state.gone = now - state.tap;
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }, id);
  return () =>
    page.evaluate(() => {
      const { shown, gone } = (window as unknown as { timed: { shown?: number; gone?: number } })
        .timed;
      return { shown, gone };
    });
}

/** The entry window is visible: the one not hidden behind another page. */
const shownSheet = (page: Page) =>
  page.locator('[data-testid="entry-sheet"]:not([inert] *):visible').first();

async function openEntry(page: Page) {
  await openInHousehold(page, household);
  await page.goto(`/kalender?tag=${day(-1)}&eintrag=${yesterday}`);
  await expect(shownSheet(page)).toBeVisible(SYNC);
}

test.describe('REQ-009: "Auf die Liste" in the entry window (V-43)', () => {
  test('spec 0116 AC-012: a button with its words, like "Rezept öffnen" beside it', async ({
    page,
  }) => {
    await openEntry(page);
    await expect(tid(page, 'entry-to-list')).toHaveText('Auf die Liste');
  });
});

test.describe('REQ-008: back from "Auf die Liste" (V-22)', () => {
  test('spec 0116 AC-011: the entry window comes back only once the check window is gone', async ({
    page,
  }) => {
    await openEntry(page);
    await tid(page, 'entry-to-list').click();
    await expect(tid(page, 'pantry-check-sheet')).toBeVisible();
    const timed = await timeAfterTap(page, 'entry-sheet');
    await tid(page, 'pantry-check-sheet-close').click();
    await expect(shownSheet(page)).toBeVisible();
    await expect.poll(async () => (await timed()).shown, SYNC).toBeGreaterThan(150);
  });
});

test.describe('REQ-010: "Duplizieren" (V-31)', () => {
  test('spec 0116 AC-013: "Hinzufügen" comes only once the entry window is gone', async ({
    page,
  }) => {
    await openEntry(page);
    const timed = await timeAfterTap(page, 'add-entry-sheet');
    await tid(page, 'entry-duplicate').click();
    await expect(tid(page, 'add-entry-sheet')).toBeVisible();
    await expect.poll(async () => (await timed()).shown, SYNC).toBeGreaterThan(150);
  });
});

test.describe('REQ-013: deleting a comment (V-37)', () => {
  test('spec 0116 AC-023: the comment stays while its question leaves, then folds away', async ({
    page,
  }) => {
    await openInHousehold(page, household);
    await page.goto(`/rezept/${risotto}`);
    await tid(page, 'recipe-comments-new-input').fill('Runde5 Kommentar');
    await tid(page, 'recipe-comments-new-send').click();
    await expect(tid(page, 'recipe-comments-0-text')).toHaveText('Runde5 Kommentar', SYNC);
    await tid(page, 'recipe-comments-0-more').click();
    await tid(page, 'recipe-comments-0-more-delete').click();
    const timed = await timeAfterTap(page, 'recipe-comments-0-text');
    await tid(page, 'confirm-delete-comment-confirm').click();
    await expect(tid(page, 'recipe-comments-empty')).toBeVisible();
    await expect(tid(page, 'recipe-comments-0-text')).toHaveCount(0);
    const { gone } = await timed();
    expect(gone).toBeGreaterThan(150);
  });
});
