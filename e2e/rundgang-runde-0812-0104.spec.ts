import { randomUUID } from 'node:crypto';

import type { Page } from '@playwright/test';

import {
  accessToken,
  open,
  createTestHousehold,
  day,
  deleteTestHousehold,
  expect,
  only,
  openInHousehold,
  rpc,
  test,
  tid,
  toastMessage,
  unique,
} from './helpers';

// Spec 0104 "Runde 08.12.": on the phone a tap on the stars of "Wie war's?" rates without the
// window flashing open, and back from an entry opened in the "Auswahl" finds the window still open.
// A household of its own, deleted afterwards.

only('phone');
test.use({
  viewport: { width: 390, height: 844 },
  screen: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
});

const SYNC = { timeout: 30_000 };
const household = { id: '', name: `E2E Runde ${unique()}` };
const [mario, first, second, recipe] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];

test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => {
  household.id = await createTestHousehold(household.name);
  const token = await accessToken('enrico');
  const pulled = await rpc<{
    small: { households: { id: string; meal_slots: { id: string }[] }[] };
  }>(token, 'sync_pull', { p_request: { households: {} } });
  const slots = pulled.small.households.find((row) => row.id === household.id)?.meal_slots ?? [];
  const visit = (id: string, offset: number) => ({
    kind: 'insert',
    table: 'meal_plan_entries',
    row: {
      id,
      date: day(offset),
      slot_id: slots.at(-1)?.id,
      kind: 'restaurant',
      restaurant_id: mario,
      eater_ids: [],
      sort: 0,
    },
  });
  await rpc(token, 'apply_changes', {
    p_household_id: household.id,
    p_ops: [
      { kind: 'insert', table: 'restaurants', row: { id: mario, name: 'Mario', tags: [] } },
      visit(first, -2),
      visit(second, -1),
      {
        kind: 'insert',
        table: 'recipes',
        row: { id: recipe, title: 'Linsensuppe Runde', kind: 'recipe', servings: 2 },
      },
      {
        kind: 'insert',
        table: 'selection_items',
        row: { id: randomUUID(), kind: 'recipe', item_id: recipe },
      },
    ],
  });
});
test.afterAll(async () => {
  if (household.id) await deleteTestHousehold(household.id);
});

/** Remembers every element with one of `ids` that was ever in the page, however briefly. */
async function watchFor(page: Page, ids: string[]): Promise<() => Promise<string[]>> {
  await page.evaluate((watched) => {
    const seen = new Set<string>();
    (window as unknown as { seenIds: Set<string> }).seenIds = seen;
    const check = () => {
      for (const id of watched) if (document.querySelector(`[data-testid="${id}"]`)) seen.add(id);
    };
    new MutationObserver(check).observe(document.body, { childList: true, subtree: true });
    check();
  }, ids);
  return () => page.evaluate(() => [...(window as unknown as { seenIds: Set<string> }).seenIds]);
}

/**
 * Every change of where `id` stands, frame by frame, from now on: its top edge while visible, else
 * "hidden". A window that slides in again shows as several tops.
 */
async function trackPlace(page: Page, id: string): Promise<() => Promise<string[]>> {
  await page.evaluate((watched) => {
    const changes: string[] = [];
    (window as unknown as { places: string[] }).places = changes;
    const frame = () => {
      const shown = [...document.querySelectorAll(`[data-testid="${watched}"]`)].find(
        (node) =>
          !node.closest('[inert]') &&
          node.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
      );
      const now = shown ? `top ${Math.round(shown.getBoundingClientRect().top)}` : 'hidden';
      if (changes.at(-1) !== now) changes.push(now);
      requestAnimationFrame(frame);
    };
    frame();
  }, id);
  return () => page.evaluate(() => (window as unknown as { places: string[] }).places);
}

test('AC-003, AC-004: a tap on three stars and on "Nicht gemacht" never opens the window', async ({
  page,
}) => {
  await openInHousehold(page, household);
  await expect(tid(page, `recap-${second}`)).toBeVisible(SYNC);
  const seen = await watchFor(page, ['recap-sheet']);
  await tid(page, `recap-${second}-stars-3`).tap();
  await expect(toastMessage(page)).toHaveText('★ 3 für Mario');
  await expect(tid(page, `recap-${first}`)).toBeVisible(SYNC);
  await tid(page, `recap-${first}-not-done`).tap();
  await expect(tid(page, `recap-${first}`)).toHaveCount(0, SYNC);
  expect(await seen()).toEqual([]);
});

test('AC-005: back from an entry opened in the "Auswahl" finds the window open', async ({
  page,
}) => {
  await openInHousehold(page, household);
  await page.goto('/rezepte');
  await tid(page, 'selection-fab').tap();
  await expect(tid(page, 'selection-sheet')).toBeVisible();
  await tid(page, `selection-${recipe}`).tap();
  await expect(page).toHaveURL(new RegExp(`/rezept/${recipe}`));
  await expect(tid(page, 'selection-sheet')).toHaveCount(0);
  // With the page's own "Zurück" and with the browser's (the swipe on the iPhone).
  const places = await trackPlace(page, 'selection-sheet');
  await tid(page, 'back').first().tap();
  await expect(tid(page, 'selection-sheet')).toBeVisible();
  // It is there at once, in its place: no going and coming back, no sliding in again.
  await page.waitForTimeout(800);
  const seen = await places();
  expect(seen[0]).toBe('hidden');
  expect(seen.slice(1)).toHaveLength(1);
  await expect(tid(page, 'selection-sheet')).toContainText('Linsensuppe Runde');
  await tid(page, `selection-${recipe}`).tap();
  await expect(page).toHaveURL(new RegExp(`/rezept/${recipe}`));
  await page.goBack();
  await expect(tid(page, 'selection-sheet')).toBeVisible();
  // Closing it stays closed; back then leaves the list as usual.
  await tid(page, 'selection-sheet').getByRole('button', { name: 'Schließen' }).first().click();
  await expect(tid(page, 'selection-sheet')).toBeHidden();
  await expect(page).not.toHaveURL(/fenster=auswahl/);
});

test('Enrico 08.12.: on the phone the filter words under the search stand above the chip row', async ({
  page,
}) => {
  await open(page, '/erleben');
  await tid(page, 'recipe-search').fill('sch');
  const first = tid(page, 'filter-words-0');
  await expect(first).toBeVisible();
  // What a finger hits at its centre is the suggestion, not the "Filter" chip under it.
  const covered = await first.evaluate((node) => {
    const box = node.getBoundingClientRect();
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return !hit || !node.contains(hit);
  });
  expect(covered).toBe(false);
});
