import type { Page } from '@playwright/test';

import { fakeAgent, pushEvents } from './agent-fake';
import {
  accessToken,
  expect,
  nav,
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

// Spec 0088 "Übergänge: hinein und zurück": on phones a page opened from another section or
// outside the tab bar slides in over the page it was opened from, and a way back slides it out
// over the page it goes back to. Every animation frame is sampled: where each tab's scene is drawn,
// and the still copy of the page left (`[data-page-exit]`) while it slides out.

const WIDTH = 390;

interface Box {
  left: number;
  right: number;
  /** Opacity through all ancestors; 0 when not drawn at all. */
  opacity: number;
}
interface Frame {
  scenes: Record<string, Box>;
  /** The copy of the page left on a way back. */
  copy?: Box;
  /** Elements watched by test id. */
  ids: Record<string, Box>;
  /** Tab bar buttons drawn inside a scene (the bar leaving with its page). */
  barInScene: string[];
}

async function watch(page: Page, ids: string[] = []): Promise<void> {
  await page.evaluate((watched) => {
    const box = (element: Element): { left: number; right: number; opacity: number } => {
      const rect = element.getBoundingClientRect();
      let opacity = rect.width === 0 ? 0 : 1;
      for (let node: Element | null = element; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (style.display === 'none' || style.visibility === 'hidden') opacity = 0;
        opacity *= Number(style.opacity);
      }
      return { left: Math.round(rect.left), right: Math.round(rect.right), opacity };
    };
    const state = window as unknown as { __frames: Frame[]; __stop: boolean };
    state.__frames = [];
    state.__stop = false;
    const tick = () => {
      if (state.__stop) return;
      const scenes: Record<string, Box> = {};
      for (const scene of document.querySelectorAll('[data-testid^="scene-"]'))
        scenes[(scene.getAttribute('data-testid') ?? '').slice(6)] = box(scene);
      const copyElement = document.querySelector('[data-page-exit]');
      const found: Record<string, Box> = {};
      for (const id of watched) {
        const element = document.querySelector(`[data-testid="${id}"]`);
        if (element) found[id] = box(element);
      }
      const barInScene = [
        ...document.querySelectorAll('[data-testid^="scene-"] [data-testid^="tab-"]'),
      ]
        .filter((element) => box(element).opacity > 0)
        .map((element) => element.getAttribute('data-testid') ?? '');
      state.__frames.push({
        scenes,
        ...(copyElement ? { copy: box(copyElement) } : {}),
        ids: found,
        barInScene,
      });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, ids);
}

async function frames(page: Page): Promise<Frame[]> {
  await page.waitForTimeout(600);
  return page.evaluate(() => {
    const state = window as unknown as { __frames: Frame[]; __stop: boolean };
    state.__stop = true;
    return state.__frames;
  });
}

const drawn = (box: Box | undefined): box is Box => box !== undefined && box.opacity > 0.01;

/** Signed in on the Übersicht with "Erleben" opened once before, as on a phone in use. */
async function overviewAfterErleben(page: Page): Promise<void> {
  await open(page, '/');
  await nav(page, 'rezepte');
  await expect(tid(page, 'recipes-screen')).toBeVisible();
  await nav(page, 'index');
  await expect(tid(page, 'today-screen')).toBeVisible();
  await page.waitForTimeout(400);
}

/** The first planned card of "Heute geplant" and the screen it opens. */
async function openPlannedCard(page: Page): Promise<string> {
  const card = page.locator('[data-testid^="today-meal-"]:visible').first();
  await expect(card).toBeVisible();
  await card.click();
  const shown = page.locator(
    '[data-testid="recipe-screen"]:visible, [data-testid="activity-screen"]:visible, [data-testid="restaurant-screen"]:visible',
  );
  await expect(shown.first()).toBeVisible();
  return (await shown.first().getAttribute('data-testid')) ?? '';
}

test.describe('on a touch phone', () => {
  test.use({
    viewport: { width: WIDTH, height: 844 },
    screen: { width: WIDTH, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test('AC-001, AC-002: a page of another section slides in over the Übersicht, never over the Erleben list', async ({
    page,
  }) => {
    await overviewAfterErleben(page);
    await watch(page, ['recipe-screen', 'activity-screen', 'restaurant-screen']);
    const screen = await openPlannedCard(page);
    const all = await frames(page);
    const moving = all.filter((frame) => {
      const essen = frame.scenes['(essen)'];
      return drawn(essen) && essen.left > 0;
    });
    // It slides: several frames on the way in from the right.
    expect(moving.length).toBeGreaterThan(3);
    for (const frame of all) {
      const essen = frame.scenes['(essen)'];
      const detail = frame.ids[screen];
      // The page comes with its section: the list of "Erleben" under it never shows.
      if (drawn(essen) && essen.left < WIDTH - 1 && drawn(detail))
        expect(Math.abs(detail.left - essen.left)).toBeLessThan(2);
      // Until it has arrived, the Übersicht is beside it, a third to the left at most.
      if (drawn(essen) && essen.left > 0) {
        const overview = frame.scenes.index;
        expect(drawn(overview)).toBe(true);
        expect(overview?.left).toBeLessThanOrEqual(0);
        expect(overview?.left).toBeGreaterThanOrEqual(-0.35 * WIDTH);
        expect(overview?.right).toBeGreaterThanOrEqual(essen.left - 1);
      }
    }
    expect(all.at(-1)?.scenes['(essen)']?.left).toBe(0);
  });

  test('AC-006: "‹ Übersicht" slides the page out over the Übersicht, no frame without content', async ({
    page,
  }) => {
    await overviewAfterErleben(page);
    await openPlannedCard(page);
    await settle(page);
    await page.waitForTimeout(400);
    await watch(page);
    await tid(page, 'back').click();
    await expect(tid(page, 'today-screen')).toBeVisible();
    const all = await frames(page);
    const sliding = all.filter((frame) => frame.copy && frame.copy.left > 0);
    expect(sliding.length).toBeGreaterThan(3);
    let last = 0;
    for (const frame of all) {
      const overview = frame.scenes.index;
      if (!frame.copy) continue;
      // The page left moves only to the right, and left of its edge the Übersicht is drawn.
      expect(frame.copy.left).toBeGreaterThanOrEqual(last);
      last = frame.copy.left;
      if (frame.copy.left > 1) {
        expect(drawn(overview)).toBe(true);
        expect(overview?.left).toBeLessThanOrEqual(0);
        expect(overview?.right).toBeGreaterThanOrEqual(frame.copy.left - 1);
      }
    }
    expect(all.at(-1)?.copy).toBeUndefined();
    expect(all.at(-1)?.scenes.index?.left).toBe(0);
    // The copy is no page of its own: nothing finds a screen twice.
    await expect(page.locator('[data-page-exit]')).toHaveCount(0);
  });

  test('AC-004, AC-005, AC-007: the agent slides in over "Verwalten" with the bar, and out again', async ({
    page,
  }) => {
    await open(page, '/');
    await tid(page, 'header-manage').click();
    await expect(tid(page, 'manage-screen')).toBeVisible();
    await settle(page);
    await page.waitForTimeout(400);

    await watch(page);
    await tid(page, 'manage-entry-agent').click();
    await expect(tid(page, 'agent-screen')).toBeVisible();
    const opening = await frames(page);
    const coming = opening.filter((frame) => (frame.scenes['ki-agent']?.left ?? 0) > 0);
    expect(coming.length).toBeGreaterThan(3);
    for (const frame of coming) {
      const manage = frame.scenes.verwalten;
      expect(drawn(manage)).toBe(true);
      // A third to the left at most, not edge to edge with the agent (U-26).
      expect(manage?.left).toBeGreaterThanOrEqual(-0.35 * WIDTH);
      // The tab bar leaves with "Verwalten", under the agent.
      expect(frame.barInScene.length).toBeGreaterThan(0);
    }

    await page.waitForTimeout(300);
    await watch(page);
    await tid(page, 'agent-close').click();
    await expect(tid(page, 'manage-screen')).toBeVisible();
    const closing = await frames(page);
    expect(closing.filter((frame) => frame.copy && frame.copy.left > 0).length).toBeGreaterThan(3);
    for (const frame of closing) {
      const manage = frame.scenes.verwalten;
      // "Verwalten" stands under the agent leaving, never right of its place.
      if (drawn(manage)) expect(manage.left).toBeLessThanOrEqual(0);
      if (frame.copy && frame.copy.left > 1) {
        expect(drawn(manage)).toBe(true);
        expect(manage?.right).toBeGreaterThanOrEqual(frame.copy.left - 1);
      }
    }
  });

  test('AC-008: Safari’s Back from "Verwalten" slides it out over the Übersicht', async ({
    page,
  }) => {
    await open(page, '/');
    await tid(page, 'header-manage').click();
    await expect(tid(page, 'manage-screen')).toBeVisible();
    await settle(page);
    await page.waitForTimeout(400);
    await watch(page);
    await page.goBack();
    await expect(tid(page, 'today-screen')).toBeVisible();
    const all = await frames(page);
    expect(all.filter((frame) => frame.copy && frame.copy.left > 0).length).toBeGreaterThan(3);
    for (const frame of all) {
      if (frame.copy && frame.copy.left > 1) expect(drawn(frame.scenes.index)).toBe(true);
    }
  });

  test('AC-010: Back between two start pages of the tab bar is a cut', async ({ page }) => {
    await open(page, '/');
    await nav(page, 'kalender');
    await expect(tid(page, 'calendar-screen')).toBeVisible();
    await page.waitForTimeout(400);
    await watch(page);
    await page.goBack();
    await expect(tid(page, 'today-screen')).toBeVisible();
    const all = await frames(page);
    expect(all.filter((frame) => frame.copy).length).toBe(0);
    for (const frame of all) {
      const overview = frame.scenes.index;
      if (drawn(overview)) expect(overview.left).toBe(0);
    }
  });

  test('AC-017, AC-018: a recipe opened from a collection names it in "Zurück"', async ({
    page,
  }) => {
    const collection = seedIds['rec-grillabend'];
    const salad = seedIds['rec-nudelsalat'];
    await open(page, `/rezept/${collection}`);
    await tid(page, `collection-content-${salad}`).click();
    await expect(tid(page, 'recipe-title')).toHaveText('Nudelsalat');
    await expect(tid(page, 'back')).toHaveText(/Grillabend/);
    await tid(page, 'back').click();
    await expect(page).toHaveURL(new RegExp(`/rezept/${collection}`));

    await open(page, '/erleben');
    await page.goto(`/rezept/${salad}`);
    await expect(tid(page, 'recipe-title')).toHaveText('Nudelsalat');
    await expect(tid(page, 'back')).toHaveText(/Erleben/);
  });

  test('AC-012: a recipe opened in the chat slides down with its content, the chat stays under it', async ({
    page,
  }) => {
    await fakeAgent(page);
    await open(page, '/ki-agent');
    await tid(page, 'agent-input').fill('Zeig mir die Lasagne');
    await tid(page, 'agent-send').click();
    await pushEvents(page, 0, [
      { type: 'chat', chatId: 'cccccccc-0000-4000-8000-000000008801', title: 'Lasagne' },
      {
        type: 'extra',
        extra: {
          kind: 'entities',
          id: 'call_e',
          items: [{ kind: 'recipe', id: seedIds['rec-lasagne'] }],
        },
      },
      { type: 'done' },
    ]);
    await tid(page, 'agent-turn-1-extra-0-0').click();
    await expect(tid(page, 'recipe-title')).toHaveText('Lasagne');
    await page.waitForTimeout(500);
    await page.evaluate(() => {
      const state = window as unknown as { __window: string[]; __stop: boolean };
      state.__window = [];
      state.__stop = false;
      const tick = () => {
        if (state.__stop) return;
        const shown = document.querySelector('[data-testid="agent-open-window"]');
        const chat = document.querySelector('[data-testid="agent-messages"]');
        state.__window.push(
          `${shown ? (shown.textContent?.includes('Lasagne') ? 'recipe' : 'empty') : 'gone'}|${chat ? 'chat' : 'nochat'}`,
        );
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await tid(page, 'agent-open-window-close').click();
    await expect(page.locator('[data-testid="agent-open-window"]')).toHaveCount(0);
    await page.waitForTimeout(200);
    const seen = await page.evaluate(() => {
      const state = window as unknown as { __window: string[]; __stop: boolean };
      state.__stop = true;
      return state.__window;
    });
    // It went down with the recipe in it, over several frames, and the chat was there all along.
    expect(seen.filter((frame) => frame.startsWith('recipe')).length).toBeGreaterThan(3);
    expect(seen.filter((frame) => frame.startsWith('empty'))).toEqual([]);
    expect(seen.filter((frame) => frame.endsWith('nochat'))).toEqual([]);
  });

  test('AC-015, AC-016: a notice of an entry opens its window over the Übersicht, „Fertig“ leads back to the notices there (spec 0169, AC-026)', async ({
    page,
  }) => {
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
    await expect(page).toHaveURL(/\/$/);
    await tid(page, 'entry-done').click();
    await expect(tid(page, 'entry-sheet')).toBeHidden();
    await expect(tid(page, 'notices-sheet')).toBeVisible();
    await expect(tid(page, 'today-screen')).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
  });

  test('AC-013, AC-014: editing and cancelling keep "Zutaten" where it was', async ({ page }) => {
    await open(page, `/rezept/${seedIds['rec-lasagne']}`);
    const heading = tid(page, 'recipe-ingredients');
    await heading.evaluate((element) => {
      element.scrollIntoView({ block: 'start' });
      let area = element.parentElement;
      while (area && !['auto', 'scroll'].includes(getComputedStyle(area).overflowY))
        area = area.parentElement;
      area?.scrollBy(0, -250);
    });
    await page.waitForTimeout(400);
    // The heading itself, as one reads it (review 2: the section stood, "Zutaten" moved 7 pt).
    const title = heading.getByRole('heading', { name: 'Zutaten', exact: true });
    // The letters themselves (a range around the text), as the eye sees them.
    const top = async () =>
      title.evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return range.getBoundingClientRect().top;
      });
    const before = await top();
    expect(before).toBeGreaterThan(100);
    await tid(page, 'recipe-edit').click();
    await expect(tid(page, 'recipe-edit-cancel')).toBeVisible();
    await page.waitForTimeout(500);
    expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(2);
    await tid(page, 'recipe-edit-cancel').click();
    await expect(tid(page, 'recipe-edit')).toBeVisible();
    await page.waitForTimeout(500);
    await tid(page, 'recipe-edit').click();
    await expect(tid(page, 'recipe-edit-cancel')).toBeVisible();
    await page.waitForTimeout(500);
    await tid(page, 'recipe-edit-cancel').click();
    await expect(tid(page, 'recipe-edit')).toBeVisible();
    await page.waitForTimeout(500);
    expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(2);
  });
});

test.describe('on a touch phone with reduced motion', () => {
  test.use({
    viewport: { width: WIDTH, height: 844 },
    screen: { width: WIDTH, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });

  test('AC-009: ✕ in the agent fades it out over "Verwalten", never an empty frame', async ({
    page,
  }) => {
    await open(page, '/');
    await tid(page, 'header-manage').click();
    await expect(tid(page, 'manage-screen')).toBeVisible();
    await settle(page);
    await tid(page, 'manage-entry-agent').click();
    await expect(tid(page, 'agent-screen')).toBeVisible();
    await settle(page);
    await page.waitForTimeout(400);
    await watch(page);
    await tid(page, 'agent-close').click();
    await expect(tid(page, 'manage-screen')).toBeVisible();
    const all = await frames(page);
    const fading = all.filter((frame) => frame.copy && frame.copy.opacity < 0.99);
    expect(fading.length).toBeGreaterThan(2);
    for (const frame of all) {
      const copyFull = (frame.copy?.opacity ?? 0) > 0.99;
      const manage = frame.scenes.verwalten;
      const agent = frame.scenes['ki-agent'];
      // Something is fully drawn in every frame: the agent, its copy or "Verwalten".
      expect(copyFull || (drawn(manage) && manage.opacity > 0.99) || drawn(agent)).toBe(true);
      if (frame.copy) expect(frame.copy.left).toBe(0);
    }
  });
});

// Round 2 (review 2 of 05.12.): what was still seen on the iPhone.
test.describe('round 2, on a touch phone', () => {
  test.use({
    viewport: { width: WIDTH, height: 844 },
    screen: { width: WIDTH, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test('AC-020: after "Löschen" the recipe leaves with its content, no frame shows an empty page', async ({
    page,
  }) => {
    const title = `Löschprobe ${unique()}`;
    const token = await accessToken('enrico');
    const created = await supabaseFetch('/rest/v1/recipes', {
      method: 'POST',
      token,
      body: { household_id: seedIds['hh-demo'], title },
      headers: { prefer: 'return=representation' },
    });
    expect(created.ok, `insert answered ${created.status}`).toBe(true);
    const id = ((await created.json()) as { id: string }[])[0]?.id ?? '';
    try {
      await open(page, `/erleben?suche=${encodeURIComponent(title)}`);
      await page.getByText(title, { exact: true }).first().click();
      await expect(tid(page, 'recipe-title')).toHaveText(title);
      await settle(page);
      await tid(page, 'recipe-more').click();
      await page.locator('[role="menuitem"]').filter({ hasText: 'Löschen' }).click();
      await page.evaluate(() => {
        const state = window as unknown as { __empty: number; __frames: number; __stop: boolean };
        state.__empty = 0;
        state.__frames = 0;
        state.__stop = false;
        const tick = () => {
          if (state.__stop) return;
          state.__frames += 1;
          // A page of the recipe drawn without its title is the empty page.
          for (const screen of document.querySelectorAll('[data-testid="recipe-screen"]')) {
            const box = screen.getBoundingClientRect();
            if (box.width === 0 || box.left >= innerWidth) continue;
            let shown = true;
            for (let node: Element | null = screen; node; node = node.parentElement)
              if (Number(getComputedStyle(node).opacity) === 0) shown = false;
            if (shown && !screen.querySelector('[data-testid="recipe-title"]')) state.__empty += 1;
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      await tid(page, 'confirm-delete-recipe-confirm').click();
      await expect(tid(page, 'recipe-more')).toHaveCount(0);
      await page.waitForTimeout(600);
      const seen = await page.evaluate(() => {
        const state = window as unknown as { __empty: number; __frames: number; __stop: boolean };
        state.__stop = true;
        return { empty: state.__empty, frames: state.__frames };
      });
      expect(seen.frames).toBeGreaterThan(10);
      expect(seen.empty).toBe(0);
    } finally {
      await rpc(token, 'delete_recipe', { recipe_id: id, today: TODAY }).catch(() => undefined);
    }
  });

  test('AC-021: the copy of the page left shows the place it was scrolled to', async ({ page }) => {
    await overviewAfterErleben(page);
    await page
      .locator('[data-testid^="today-meal-"]:visible')
      .filter({ hasText: 'Mango-Curry' })
      .first()
      .click();
    await settle(page);
    const section = tid(page, 'recipe-ingredients');
    await section.evaluate((element) => element.scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(400);
    const before = (
      await section.getByRole('heading', { name: 'Zutaten', exact: true }).boundingBox()
    )?.y;
    expect(before).toBeDefined();
    await page.evaluate(() => {
      const state = window as unknown as { __tops: number[]; __stop: boolean };
      state.__tops = [];
      state.__stop = false;
      const tick = () => {
        if (state.__stop) return;
        const host = document.querySelector('[data-page-exit]');
        const heading = [...(host?.shadowRoot?.querySelectorAll('[role="heading"]') ?? [])].find(
          (element) => element.textContent === 'Zutaten',
        );
        if (heading) state.__tops.push(Math.round(heading.getBoundingClientRect().top));
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await tid(page, 'back').click();
    await expect(tid(page, 'today-screen')).toBeVisible();
    await page.waitForTimeout(600);
    const tops = await page.evaluate(() => {
      const state = window as unknown as { __tops: number[]; __stop: boolean };
      state.__stop = true;
      return state.__tops;
    });
    expect(tops.length).toBeGreaterThan(2);
    for (const top of tops) expect(Math.abs(top - (before ?? 0))).toBeLessThanOrEqual(2);
  });

  test('AC-022: on a busy phone the way back still glides from its start', async ({ page }) => {
    await overviewAfterErleben(page);
    await openPlannedCard(page);
    await settle(page);
    await page.waitForTimeout(400);
    // The iPhone in the review: four times slower than this machine.
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    try {
      await watch(page);
      await tid(page, 'back').click();
      await expect(tid(page, 'today-screen')).toBeVisible();
      const all = await frames(page);
      const lefts = all.flatMap((frame) => (frame.copy ? [frame.copy.left] : []));
      const moving = lefts.filter((left) => left > 0 && left < WIDTH);
      // Seen on its way, the first step small, not only its end.
      expect(moving.length).toBeGreaterThan(5);
      expect(moving[0]).toBeLessThan(0.35 * WIDTH);
    } finally {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    }
  });

  test('AC-023: a notice opens its entry window at the top', async ({ page }) => {
    await open(page, '/');
    await tid(page, 'notices-bell').click();
    const notice = page
      .locator(
        '[data-testid="notice-prep"], [data-testid="notice-cook"], [data-testid="notice-entryReminder"]',
      )
      .first();
    await notice.locator('[data-testid^="notice-open-"]').click();
    await expect(tid(page, 'entry-sheet')).toBeVisible();
    await page.waitForTimeout(1200);
    const scrolled = await tid(page, 'entry-sheet').evaluate((sheet) =>
      Math.max(0, ...[...sheet.querySelectorAll('*')].map((element) => element.scrollTop)),
    );
    expect(scrolled).toBe(0);
    // The window's focus trap did not run to its last control (on the iPhone that scrolled it to
    // its end, N-10): the focus is outside the window or on its first part.
    expect(
      await page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? ''),
    ).not.toBe('entry-sheet-content');
    await tid(page, 'entry-done').click();
  });

  test('AC-024: in the editor a phone bar shows no cut title (no back: spec 0114, AC-017)', async ({
    page,
  }) => {
    await open(page, `/rezept/${seedIds['rec-nudelsalat']}`);
    const section = tid(page, 'recipe-ingredients');
    await section.evaluate((element) => element.scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(400);
    await expect(tid(page, 'recipe-bar-title')).toHaveText('Nudelsalat');
    // Every frame from the tap on: no title cut to "Nud…" or shrunk (review 2, N-15).
    await page.evaluate(() => {
      const state = window as unknown as { __bars: string[]; __stop: boolean };
      state.__bars = [];
      state.__stop = false;
      const tick = () => {
        if (state.__stop) return;
        for (const title of document.querySelectorAll<HTMLElement>(
          '[data-testid="recipe-bar-title"]',
        )) {
          if (title.getBoundingClientRect().width === 0 || !title.textContent) continue;
          if (title.scrollWidth > title.clientWidth + 1) state.__bars.push('cut');
          if (getComputedStyle(title).fontSize !== '19px') state.__bars.push('shrunk');
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await tid(page, 'recipe-edit').click();
    await expect(tid(page, 'recipe-edit-cancel')).toBeVisible();
    await page.waitForTimeout(500);
    expect(
      await page.evaluate(() => {
        const state = window as unknown as { __bars: string[]; __stop: boolean };
        state.__stop = true;
        return state.__bars;
      }),
    ).toEqual([]);
    // Spec 0114, REQ-013 (R-17): no back beside "Abbrechen" any more, it stands in its place.
    await expect(page.locator('[data-testid="back"]:visible')).toHaveCount(0);
    await tid(page, 'recipe-edit-cancel').click();
    await expect(tid(page, 'recipe-edit')).toBeVisible();
  });

  test('AC-025: Safari’s Back from the calendar shows the Übersicht in its place from the first frame', async ({
    page,
  }) => {
    await open(page, '/');
    const heading = tid(page, 'today-screen');
    await page.waitForTimeout(400);
    const place = async () =>
      page.evaluate(() => {
        const title = document.querySelector('[data-testid="today-screen"] [role="heading"]');
        return title ? Math.round(title.getBoundingClientRect().top) : null;
      });
    const before = await place();
    expect(before).not.toBeNull();
    await nav(page, 'kalender');
    await expect(tid(page, 'calendar-screen')).toBeVisible();
    await page.waitForTimeout(400);
    await page.evaluate(() => {
      const state = window as unknown as { __places: number[]; __stop: boolean };
      state.__places = [];
      state.__stop = false;
      const tick = () => {
        if (state.__stop) return;
        const screen = document.querySelector('[data-testid="today-screen"]');
        const title = screen?.querySelector('[role="heading"]');
        let shown = Boolean(screen);
        for (let node: Element | null = screen; node; node = node.parentElement)
          if (Number(getComputedStyle(node).opacity) === 0) shown = false;
        if (shown && title) state.__places.push(Math.round(title.getBoundingClientRect().top));
        // Neither page drawn: an empty frame in the cut (simulator, round 2).
        const calendar = document.querySelector('[data-testid="calendar-screen"]');
        let calendarShown = Boolean(calendar);
        for (let node: Element | null = calendar; node; node = node.parentElement)
          if (Number(getComputedStyle(node).opacity) === 0) calendarShown = false;
        if (!shown && !calendarShown) state.__places.push(-1);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await page.goBack();
    await expect(heading).toBeVisible();
    await page.waitForTimeout(600);
    const places = await page.evaluate(() => {
      const state = window as unknown as { __places: number[]; __stop: boolean };
      state.__stop = true;
      return state.__places;
    });
    expect(places.length).toBeGreaterThan(5);
    expect(places.filter((top) => Math.abs(top - (before ?? 0)) > 2)).toEqual([]);
  });
});
