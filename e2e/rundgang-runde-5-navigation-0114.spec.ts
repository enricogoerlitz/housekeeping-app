import { randomUUID } from 'node:crypto';

import type { Page } from '@playwright/test';

import {
  accessToken,
  ACTIVE,
  expect,
  only,
  open,
  rpc,
  settle,
  supabaseFetch,
  test,
  tid,
  TODAY,
  unique,
} from './helpers';
import { seedIds } from './seed-ids';

// Spec 0114 "Runde 5: Navigation": pages, windows and the ways back on a phone. Recipes made here
// are named "Runde5 …" and deleted afterwards.

only('phone');
test.use({
  viewport: { width: 390, height: 844 },
  screen: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
});

/** A recipe of the demo household; `remove` deletes it whatever the test left. */
async function recipe(title: string): Promise<{ id: string; remove: () => Promise<void> }> {
  const token = await accessToken('enrico');
  const created = await supabaseFetch('/rest/v1/recipes', {
    method: 'POST',
    token,
    body: { household_id: seedIds['hh-demo'], title },
    headers: { prefer: 'return=representation' },
  });
  expect(created.ok, `insert answered ${created.status}`).toBe(true);
  const id = ((await created.json()) as { id: string }[])[0]?.id ?? '';
  return {
    id,
    remove: async () => {
      await rpc(token, 'delete_recipe', { recipe_id: id, today: TODAY }).catch(() => undefined);
    },
  };
}

async function deleteShownRecipe(page: Page): Promise<void> {
  await tid(page, 'recipe-more').click();
  await page.locator('[role="menuitem"]').filter({ hasText: 'Löschen' }).click();
  await tid(page, 'confirm-delete-recipe-confirm').click();
  await expect(tid(page, 'recipe-more')).toHaveCount(0);
  await page.waitForTimeout(900);
}

test.describe('REQ-001: a deleted recipe does not come back (R-03)', () => {
  test('AC-001: opened by its address, deleted, Back does not show it', async ({ page }) => {
    const title = `Runde5 Löschtest ${unique()}`;
    const made = await recipe(title);
    try {
      await open(page, '/');
      await page.goto(`/rezept/${made.id}`);
      await expect(tid(page, 'recipe-title')).toHaveText(title);
      await settle(page);
      await deleteShownRecipe(page);
      await page.goBack();
      await page.waitForTimeout(900);
      await expect(page.locator(`[data-testid="recipe-title"]${ACTIVE}`)).toHaveCount(0);
    } finally {
      await made.remove();
    }
  });

  test('AC-002: opened from "Erleben", deleted, Forward shows "gibt es nicht mehr"', async ({
    page,
  }) => {
    const title = `Runde5 Löschtest ${unique()}`;
    const made = await recipe(title);
    try {
      await open(page, `/erleben?suche=${encodeURIComponent(title)}`);
      await page.getByText(title, { exact: true }).first().click();
      await expect(tid(page, 'recipe-title')).toHaveText(title);
      await settle(page);
      await deleteShownRecipe(page);
      await page.goForward();
      await page.waitForTimeout(900);
      await expect(page.locator(`[data-testid="recipe-title"]${ACTIVE}`)).toHaveCount(0);
      await expect(tid(page, 'recipe-not-found')).toBeVisible();
    } finally {
      await made.remove();
    }
  });
});

test('REQ-002, AC-003: deleted, the recipe slides out with its content (R-20)', async ({
  page,
}) => {
  const title = `Runde5 Löschtest ${unique()}`;
  const made = await recipe(title);
  try {
    await open(page, `/erleben?suche=${encodeURIComponent(title)}`);
    await page.getByText(title, { exact: true }).first().click();
    await expect(tid(page, 'recipe-title')).toHaveText(title);
    await settle(page);
    await tid(page, 'recipe-more').click();
    await page.locator('[role="menuitem"]').filter({ hasText: 'Löschen' }).click();
    await page.waitForTimeout(500);
    // A phone's pace: the deletion re-renders the lists while the page leaves.
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
    await watchLefts(page, ['recipe-screen']);
    await tid(page, 'confirm-delete-recipe-confirm').click();
    await expect(tid(page, 'recipes-screen')).toBeVisible();
    const seen = await lefts(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    // The page (or its copy) from where it stood to gone, frame by frame: never a jump of more
    // than a third of the width.
    const path = seen
      .map((frame) => frame.copy ?? frame['recipe-screen'])
      .filter((left): left is number => left !== undefined);
    const steps = path.slice(1).map((left, index) => left - (path[index] ?? 0));
    expect(path.filter((left) => left > 5 && left < 385).length).toBeGreaterThanOrEqual(3);
    expect(steps.filter((step) => step > 130)).toEqual([]);
  } finally {
    await made.remove();
  }
});

/** The entry window of the bell's first notice of a recipe entry, on the Übersicht. */
async function entryFromBell(page: Page): Promise<void> {
  await open(page, '/');
  await tid(page, 'notices-bell').click();
  const notice = page
    .locator(
      '[data-testid="notice-prep"], [data-testid="notice-cook"], [data-testid="notice-entryReminder"]',
    )
    .first();
  await expect(notice).toBeVisible();
  await notice.locator('[data-testid^="notice-open-"]').click();
  await expect(tid(page, 'entry-sheet')).toBeVisible();
  await page.waitForTimeout(400);
}

test("REQ-011, AC-015: Safari's Back from an activity of the calendar moves at once (V-26)", async ({
  page,
}) => {
  for (const key of ['plan-bouldern-1', 'plan-bouldern-2'] as const) {
    await open(page, `/kalender?eintrag=${seedIds[key]}`);
    if (await tid(page, 'entry-open-activity').isVisible()) break;
  }
  await tid(page, 'entry-open-activity').click();
  await expect(tid(page, 'activity-detail')).toBeVisible();
  await settle(page);
  await page.waitForTimeout(600);
  // A phone's pace.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.evaluate(() => {
    const state = window as unknown as { __back: number; __moved: number };
    state.__back = 0;
    state.__moved = 0;
    addEventListener('popstate', () => (state.__back = performance.now()), {
      capture: true,
      once: true,
    });
    const tick = () => {
      const copy = document.querySelector('[data-page-exit]');
      const left = copy ? new DOMMatrixReadOnly(getComputedStyle(copy).transform).m41 : 0;
      if (state.__back > 0 && left > 5) state.__moved = performance.now();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.goBack();
  await expect(tid(page, 'calendar-screen')).toBeVisible();
  await page.waitForTimeout(1200);
  const { back, moved } = await page.evaluate(() => {
    const state = window as unknown as { __back: number; __moved: number };
    return { back: state.__back, moved: state.__moved };
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  expect(moved).toBeGreaterThan(0);
  // Measured with 4× throttling (spec 0114, Nachweis): on the computer before the change 565–776
  // ms, after it 319–453 ms. On the shared CI runners the same build took 511–797 ms (e2e runs
  // 48637400956, 48651855501), so a time bound there only measures the runner. The bound is
  // checked on the computer; CI keeps the check that the page moves at all.
  if (!process.env.CI) expect(moved - back).toBeLessThan(500);
});

test("REQ-003, AC-004: a page opened from a notice's entry window lies over it, back it stands (R-04)", async ({
  page,
}) => {
  await entryFromBell(page);
  await tid(page, 'entry-open-recipe').click();
  await expect(tid(page, 'recipe-title')).toBeVisible();
  await page.waitForTimeout(600);
  await expect(page.locator('[data-testid="entry-sheet"]:visible')).toHaveCount(0);
  await tid(page, 'back').click();
  await expect(tid(page, 'today-screen')).toBeVisible();
  await expect(tid(page, 'entry-sheet')).toBeVisible();
});

test.describe('REQ-007: "Alle Einträge ›" opens the history as a page over it (V-09)', () => {
  test('AC-009: from the Übersicht, "‹ Übersicht" leads back to the open window', async ({
    page,
  }) => {
    await open(page, '/');
    const bad = seedIds['chore-bad'];
    await tid(page, `today-chore-${bad}`).getByText('Bad putzen').click();
    await expect(tid(page, 'chore-sheet')).toBeVisible();
    await page.waitForTimeout(400);
    await tid(page, 'chore-entries').click();
    await expect(page).toHaveURL(new RegExp(`/aufgabe-verlauf\\?aufgabe=${bad}`));
    const history = tid(page, 'chore-history-screen');
    await expect(history).toBeVisible();
    await expect(history.getByText('Bad putzen').first()).toBeVisible();
    await expect(page.locator('[data-testid="chore-sheet"]:visible')).toHaveCount(0);
    await expect(tid(page, 'back')).toContainText('Übersicht');
    await page.waitForTimeout(500);
    await watchLefts(page, ['today-screen']);
    await tid(page, 'back').click();
    await expect(tid(page, 'today-screen')).toBeVisible();
    // Back like "Zurück": the page slides out to the right over the Übersicht standing still.
    const seen = await lefts(page);
    expect(seen.filter((frame) => (frame['today-screen'] ?? 0) > 50)).toEqual([]);
    await expect(tid(page, 'chore-sheet')).toBeVisible();
    await expect(tid(page, 'chore-sheet')).toContainText('Bad putzen');
  });

  test('AC-010: a chore without entries says so', async ({ page }) => {
    await open(page, `/aufgabe-verlauf?aufgabe=${seedIds['chore-matratze']}`);
    await expect(tid(page, 'chore-history-none')).toBeVisible();
    await expect(tid(page, 'chore-history-none')).toContainText('Noch keine Einträge');
  });
});

test.describe('REQ-013: one way out of the editor (R-17)', () => {
  test('AC-017, AC-018: "Abbrechen" left, "Speichern" right, no back; cancelled "‹ Erleben" again', async ({
    page,
  }) => {
    await open(page, '/erleben');
    await open(page, `/rezept/${seedIds['rec-lasagne']}`);
    await expect(tid(page, 'recipe-title')).toHaveText('Lasagne');
    await tid(page, 'recipe-edit').click();
    const cancel = tid(page, 'recipe-edit-cancel');
    const save = tid(page, 'recipe-edit-save');
    await expect(cancel).toBeVisible();
    await expect(page.locator(`[data-testid="back"]${ACTIVE}`)).toHaveCount(0);
    const [left, right] = await Promise.all([cancel.boundingBox(), save.boundingBox()]);
    expect(left?.x ?? 999).toBeLessThan(60);
    expect(right?.x ?? 0).toBeGreaterThan(250);
    await cancel.click();
    await expect(tid(page, 'recipe-edit')).toBeVisible();
    await expect(tid(page, 'back-label')).toHaveText('Erleben');
  });
});

test('REQ-014, AC-019, AC-020: leafing "Wie war\'s?" keeps the card\'s height and ‹ › in their places (V-30)', async ({
  page,
}) => {
  await open(page, '/');
  const next = tid(page, 'today-recap-next');
  const previous = tid(page, 'today-recap-previous');
  const card = tid(page, 'today-recap');
  await next.scrollIntoViewIfNeeded();
  // From the first card with "Übernehmen" (the taller kind) on: at the end of the page a shorter
  // card pulled everything above it down (iPhone, review 4).
  for (let tap = 0; tap < 5 && !(await card.getByText('Übernehmen').isVisible()); tap += 1)
    await next.click();
  const at = async () => {
    const [n, p, c] = await Promise.all([
      next.boundingBox(),
      previous.boundingBox(),
      card.boundingBox(),
    ]);
    return [n?.x, n?.y, p?.x, p?.y, c?.height].map((value) => Math.round(value ?? 0)).join(',');
  };
  const places = new Set([await at()]);
  for (let tap = 0; tap < 10; tap += 1) {
    await next.click();
    await page.waitForTimeout(250);
    places.add(await at());
  }
  await expect(tid(page, 'today-recap-position')).toHaveText(/^1\d von /);
  expect([...places]).toEqual([...places].slice(0, 1));
});

/** Samples every frame: the left edge of the copy of the page left and of the watched elements. */
async function watchLefts(page: Page, ids: string[]): Promise<void> {
  await page.evaluate((watched) => {
    const state = window as unknown as { __lefts: Record<string, number>[]; __stop: boolean };
    state.__lefts = [];
    state.__stop = false;
    const drawn = (element: Element) => {
      const rect = element.getBoundingClientRect();
      if (rect.width === 0) return false;
      for (let node: Element | null = element; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (style.display === 'none' || Number(style.opacity) === 0) return false;
      }
      return true;
    };
    const tick = () => {
      if (state.__stop) return;
      const frame: Record<string, number> = {};
      const copy = document.querySelector('[data-page-exit]');
      if (copy)
        frame.copy = Math.round(new DOMMatrixReadOnly(getComputedStyle(copy).transform).m41);
      for (const id of watched) {
        const element = [...document.querySelectorAll(`[data-testid="${id}"]`)].find(drawn);
        if (element) frame[id] = Math.round(element.getBoundingClientRect().left);
      }
      state.__lefts.push(frame);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, ids);
}

async function lefts(page: Page): Promise<Record<string, number>[]> {
  await page.waitForTimeout(700);
  return page.evaluate(() => {
    const state = window as unknown as { __lefts: Record<string, number>[]; __stop: boolean };
    state.__stop = true;
    return state.__lefts;
  });
}

test.describe('REQ-010: the active tab again leads back like "Zurück" (R-18)', () => {
  test('AC-013: in "Erleben" the recipe slides out to the right, the list does not come from the right', async ({
    page,
  }) => {
    await open(page, '/erleben?suche=Lasagne');
    await page.getByText('Lasagne', { exact: true }).first().click();
    await expect(tid(page, 'recipe-title')).toBeVisible();
    await page.waitForTimeout(500);
    await watchLefts(page, ['recipes-screen']);
    await tid(page, 'tab-rezepte').click();
    await expect(tid(page, 'recipes-screen')).toBeVisible();
    const seen = await lefts(page);
    const sliding = seen.filter(
      (frame) => frame.copy !== undefined && frame.copy > 0 && frame.copy < 390,
    );
    expect(sliding.length).toBeGreaterThanOrEqual(3);
    expect(seen.filter((frame) => (frame['recipes-screen'] ?? 0) > 50)).toEqual([]);
  });

  test('AC-014: from the Übersicht the recipe slides out to the right over it', async ({
    page,
  }) => {
    await open(page, '/');
    await page
      .locator('[data-testid^="today-meal-"]:visible')
      .filter({ hasText: 'Rezept', hasNotText: 'Reste' })
      .first()
      .click();
    await expect(tid(page, 'recipe-title')).toBeVisible();
    await page.waitForTimeout(500);
    await watchLefts(page, ['today-screen']);
    await tid(page, 'tab-index').click();
    await expect(tid(page, 'today-screen')).toBeVisible();
    const seen = await lefts(page);
    const sliding = seen.filter(
      (frame) => frame.copy !== undefined && frame.copy > 0 && frame.copy < 390,
    );
    expect(sliding.length).toBeGreaterThanOrEqual(3);
  });
});

/** One frame of `watchWindowAndPage`. */
interface WindowAndPageFrame {
  page?: number;
  sheet?: number;
  /** The left edge of the copy of a page sliding out on the way back (spec 0186, REQ-004). */
  copy?: number;
  /** With copy and window drawn: whether the copy's layer lies above the window's. */
  copyAbove?: boolean;
}

/**
 * Samples every frame: where the page `page` stands (its left edge, when drawn) and whether the
 * window `sheet` is drawn, with the part of it that is seen (its left edge to the right end of its
 * clip, on the screen), and where the copy of a page leaving stands, above or below the window.
 */
async function watchWindowAndPage(page: Page, sheet: string, screen: string): Promise<void> {
  await page.evaluate(
    ({ sheetId, screenId }) => {
      const state = window as unknown as {
        __seen: WindowAndPageFrame[];
        __stop: boolean;
      };
      state.__seen = [];
      state.__stop = false;
      const drawn = (element: Element) => {
        const rect = element.getBoundingClientRect();
        if (rect.width === 0) return false;
        for (let node: Element | null = element; node; node = node.parentElement) {
          const style = getComputedStyle(node);
          if (style.display === 'none' || style.visibility === 'hidden') return false;
          if (Number(style.opacity) === 0) return false;
        }
        return true;
      };
      const tick = () => {
        if (state.__stop) return;
        const frame: WindowAndPageFrame = {};
        const shown = [...document.querySelectorAll(`[data-testid="${screenId}"]`)].find(drawn);
        if (shown) frame.page = Math.round(shown.getBoundingClientRect().left);
        const panel = [...document.querySelectorAll(`[data-testid="${sheetId}"]`)].find(drawn);
        if (panel) {
          // The right end of what is seen: the layer's clip, else the panel's right edge.
          let right = panel.getBoundingClientRect().right;
          for (let node: Element | null = panel; node; node = node.parentElement) {
            const clip = getComputedStyle(node).clipPath;
            const inset = /^inset\(0px (\d+(?:\.\d+)?)px/.exec(clip);
            if (inset)
              right = Math.min(right, node.getBoundingClientRect().right - Number(inset[1]));
          }
          frame.sheet = Math.round(right);
        }
        // The page left slides out as a copy in a layer of its own (spec 0186, REQ-004): no test
        // ids inside, so it is found by its marker.
        const copy = document.querySelector('[data-page-exit]');
        if (copy && drawn(copy)) {
          frame.copy = Math.round(copy.getBoundingClientRect().left);
          if (panel) {
            const layer = (element: Element) => {
              let node = element;
              while (node.parentElement && node.parentElement !== document.body)
                node = node.parentElement;
              return node;
            };
            const z = (element: Element) => Number(getComputedStyle(element).zIndex) || 0;
            const under = layer(panel);
            // The copy lies in a frame that leaves the tab bar out (spec 0227).
            const over = layer(copy);
            frame.copyAbove =
              z(over) > z(under) ||
              (z(over) === z(under) &&
                (under.compareDocumentPosition(over) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0);
          }
        }
        state.__seen.push(frame);
        requestAnimationFrame(after);
      };
      // Read once every mover of the frame has moved (after its animation frame callbacks).
      const after = () => setTimeout(tick, 0);
      requestAnimationFrame(after);
    },
    { sheetId: sheet, screenId: screen },
  );
}

async function windowAndPage(page: Page): Promise<WindowAndPageFrame[]> {
  await page.waitForTimeout(800);
  return page.evaluate(() => {
    const state = window as unknown as {
      __seen: WindowAndPageFrame[];
      __stop: boolean;
    };
    state.__stop = true;
    return state.__seen;
  });
}

test('REQ-005, AC-006: the entry window stays on the Übersicht until the recipe covers it (V-07)', async ({
  page,
}) => {
  await open(page, '/');
  const card = page
    .locator('[data-testid^="today-meal-"]:visible')
    .filter({ hasText: 'Rezept', hasNotText: 'Reste' })
    .first();
  const entry = ((await card.getAttribute('data-testid')) ?? '').replace('today-meal-', '');
  await tid(page, `today-entry-${entry}`).click();
  await expect(tid(page, 'entry-sheet')).toBeVisible();
  await page.waitForTimeout(500);
  await watchWindowAndPage(page, 'entry-sheet', 'recipe-screen');
  await tid(page, 'entry-open-recipe').click();
  await expect(tid(page, 'recipe-title')).toBeVisible();
  const seen = await windowAndPage(page);
  // Until the recipe stands at the left edge, the window is seen left of it, never right of it.
  const before = seen.filter((frame) => frame.page === undefined || frame.page > 10);
  expect(before.length).toBeGreaterThan(3);
  expect(before.filter((frame) => frame.sheet === undefined)).toEqual([]);
  expect(
    seen.filter((frame) => frame.page !== undefined && (frame.sheet ?? 0) > frame.page + 2),
  ).toEqual([]);
  // Back, it stands again.
  await tid(page, 'back').click();
  await expect(tid(page, 'entry-sheet')).toBeVisible();
});

test.describe('the "Auswahl" under a page (V-07, V-08)', () => {
  const made = { recipe: '', item: '', remove: async () => undefined as void };
  test.beforeAll(async () => {
    const created = await recipe(`Runde5 Auswahl ${unique()}`);
    made.recipe = created.id;
    made.item = randomUUID();
    const token = await accessToken('enrico');
    await rpc(token, 'apply_changes', {
      p_household_id: seedIds['hh-demo'],
      p_ops: [
        {
          kind: 'insert',
          table: 'selection_items',
          row: { id: made.item, kind: 'recipe', item_id: made.recipe },
        },
      ],
    });
    made.remove = async () => {
      await rpc(token, 'apply_changes', {
        p_household_id: seedIds['hh-demo'],
        p_ops: [{ kind: 'delete', table: 'selection_items', id: made.item }],
      }).catch(() => undefined);
      await created.remove();
    };
  });
  test.afterAll(async () => {
    await made.remove();
  });

  test('AC-007, AC-008: the window stays until the page covers it, and back lies under the page leaving', async ({
    page,
  }) => {
    await open(page, '/erleben');
    await tid(page, 'selection-fab').tap();
    await expect(tid(page, 'selection-sheet')).toBeVisible();
    await page.waitForTimeout(500);
    await watchWindowAndPage(page, 'selection-sheet', 'recipe-screen');
    await tid(page, `selection-${made.recipe}`).tap();
    await expect(tid(page, 'recipe-title')).toBeVisible();
    const going = await windowAndPage(page);
    const before = going.filter((frame) => frame.page === undefined || frame.page > 10);
    expect(before.filter((frame) => frame.sheet === undefined)).toEqual([]);
    expect(
      going.filter((frame) => frame.page !== undefined && (frame.sheet ?? 0) > frame.page + 2),
    ).toEqual([]);

    await watchWindowAndPage(page, 'selection-sheet', 'recipe-screen');
    await tid(page, 'back').click();
    await expect(tid(page, 'selection-sheet')).toBeVisible();
    const back = await windowAndPage(page);
    // The page leaving slides out over the window: never a frame with the window over it. Since
    // spec 0186, REQ-004 (N10-04) it leaves as a copy in its own layer, also inside "Erleben".
    expect(
      back.filter((frame) => frame.copy !== undefined && frame.copy < 380).length,
    ).toBeGreaterThan(3);
    expect(back.filter((frame) => frame.copy !== undefined && frame.copyAbove === false)).toEqual(
      [],
    );
    expect(
      back.filter((frame) => frame.page !== undefined && (frame.sheet ?? 0) > frame.page + 2),
    ).toEqual([]);
  });
});

test.describe('REQ-015: "Kalender" in the tab bar leads back to today', () => {
  const awayFromToday = async (page: Page) => {
    await expect(tid(page, 'calendar-today-hint')).toBeVisible();
  };
  const atToday = async (page: Page) => {
    await expect(tid(page, 'calendar-today-hint')).toHaveCount(0);
    await expect(tid(page, 'calendar-title')).toBeVisible();
  };

  test('AC-021: in the calendar two weeks ahead, the tab goes to the week of today', async ({
    page,
  }) => {
    await open(page, '/kalender');
    await atToday(page);
    await tid(page, 'week-next').click();
    await tid(page, 'week-next').click();
    await awayFromToday(page);
    await tid(page, 'tab-kalender').click();
    await atToday(page);
  });

  test('AC-023: in the month view it goes to the month of today', async ({ page }) => {
    await open(page, '/kalender?ansicht=monat');
    await tid(page, 'week-prev').click();
    await awayFromToday(page);
    await tid(page, 'tab-kalender').click();
    await atToday(page);
    await expect(page).toHaveURL(/ansicht=monat/);
  });

  test('AC-024: from another tab the first tap opens the week left, the second goes to today', async ({
    page,
  }) => {
    await open(page, '/kalender');
    await tid(page, 'week-next').click();
    await awayFromToday(page);
    const left = await tid(page, 'calendar-title').textContent();
    await tid(page, 'tab-index').click();
    await expect(tid(page, 'tab-index')).toHaveAttribute('aria-current', 'page');
    await tid(page, 'tab-kalender').click();
    await awayFromToday(page);
    await expect(tid(page, 'calendar-title')).toHaveText(left ?? '');
    await tid(page, 'tab-kalender').click();
    await atToday(page);
  });
});
