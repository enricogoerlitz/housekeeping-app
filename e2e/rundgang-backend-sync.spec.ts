import type { BrowserContext, Page } from '@playwright/test';

import {
  accessToken,
  chooseTime,
  expectTime,
  createTestHousehold,
  day,
  doneItem,
  expect,
  itemRows,
  nav,
  only,
  open,
  itemIdOf,
  leaveManaged,
  NADJA,
  openItem,
  openManaged,
  PLAN_ENTRY,
  secondDevice,
  shoppingCheck,
  showDone,
  showPlanWeek,
  supabaseFetch,
  switchHousehold,
  test,
  tid,
  tidPrefix,
  TODAY,
  toastMessage,
  unique,
} from './helpers';
import { seedIds } from './seed-ids';

// Spec 0003 — data in Supabase reaches the other device (REQ-003/004), honest write errors
// (REQ-006) and the offline queue (REQ-007), with two independent browsers: Enrico's (the test's
// page) and Nadja's (a second context). Each two-device test gets its own household with both
// as members (created through the API), so no test sees another's rows. Waiting is done with
// auto-retrying assertions (realtime is a signal that triggers a pull), never with sleeps.

only('phone');

const REJECTED = 'Hat nicht geklappt – bitte noch einmal versuchen';
/** Realtime signal → pull → render on the other device. */
const SYNC = { timeout: 20_000 };

const contexts: BrowserContext[] = [];
test.afterEach(async () => {
  for (const context of contexts.splice(0)) await context.close();
});

interface Devices {
  householdId: string;
  enrico: Page;
  nadja: Page;
}

/** A fresh household of Enrico and Nadja, active on both devices. */
async function twoDevices(
  page: Page,
  browser: Parameters<typeof secondDevice>[0],
): Promise<Devices> {
  const householdId = await createTestHousehold(`Zwei Geräte ${unique()}`, { withNadja: true });
  await open(page, '/');
  await switchHousehold(page, householdId);
  const nadja = await secondDevice(browser, 'nadja');
  contexts.push(nadja.context);
  await switchHousehold(nadja.page, householdId);
  await page.bringToFront();
  return { householdId, enrico: page, nadja: nadja.page };
}

async function addItem(page: Page, text: string): Promise<void> {
  await tid(page, 'smart-input').fill(text);
  await tid(page, 'smart-input').press('Enter');
}

/** Store mode of the default list. */
async function startShopping(page: Page): Promise<void> {
  await tid(page, 'start-shopping').click();
  await expect(tid(page, 'shopping-progress')).toBeVisible();
}

/** The check box of an item in "Einkaufen" ("Im Wagen" must be unfolded for checked ones). */
const smCheck = shoppingCheck;

/** Unfolds "Im Wagen (n)" in "Einkaufen" (it starts folded, spec 0006). */
async function showInCart(page: Page): Promise<void> {
  const rows = tid(page, 'sm-done').locator('[data-testid^="sm-item-"]');
  if ((await rows.count()) === 0) await tid(page, 'sm-done-toggle').click();
  await expect(rows.first()).toBeVisible();
}

/** The entries of the offline queue the app has written to IndexedDB on this device. */
function storedQueueLength(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const request = indexedDB.open('housekeeping');
        request.onsuccess = () => {
          const db = request.result;
          const queue = db.transaction('cache').objectStore('cache').get('queue');
          queue.onsuccess = () => {
            db.close();
            resolve(Array.isArray(queue.result) ? queue.result.length : 0);
          };
        };
      }),
  );
}

/** Whether the household the app has written to IndexedDB on this device holds `text` (a name). */
function storedInCache(page: Page, householdId: string, text: string): Promise<boolean> {
  return page.evaluate(
    ({ key, wanted }) =>
      new Promise<boolean>((resolve) => {
        const request = indexedDB.open('housekeeping');
        request.onsuccess = () => {
          const db = request.result;
          const household = db.transaction('cache').objectStore('cache').get(key);
          household.onsuccess = () => {
            db.close();
            resolve((JSON.stringify(household.result) ?? '').includes(wanted));
          };
        };
      }),
    { key: `household:${householdId}`, wanted: text },
  );
}

/** Items of an article in a household, read through the API as Enrico. */
async function serverItems(
  householdId: string,
  name: string,
): Promise<{ checked: boolean; contributions: number }[]> {
  const token = await accessToken('enrico');
  const articles = (await (
    await supabaseFetch(
      `/rest/v1/articles?select=id&household_id=eq.${householdId}&name=eq.${encodeURIComponent(name)}`,
      { token },
    )
  ).json()) as { id: string }[];
  const ids = articles.map((article) => article.id).join(',');
  if (!ids) return [];
  const items = (await (
    await supabaseFetch(
      `/rest/v1/shopping_items?select=checked,shopping_contributions(id)&article_id=in.(${ids})`,
      { token },
    )
  ).json()) as { checked: boolean; shopping_contributions: unknown[] }[];
  return items.map((item) => ({
    checked: item.checked,
    contributions: item.shopping_contributions.length,
  }));
}

/**
 * Records every toast text shown from now on (to prove that none appeared). A toast still showing
 * from before (e.g. „Milch steht auf der Liste“ of an earlier step) is not one of them.
 */
async function recordToasts(page: Page): Promise<() => Promise<string[]>> {
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { e2eToasts: string[] }).e2eToasts = seen;
    const textNow = () =>
      document.querySelector('[data-testid="toast-message"]')?.textContent ?? '';
    let last = textNow();
    new MutationObserver(() => {
      const text = textNow();
      if (text && last !== text) seen.push(text);
      last = text;
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  return () =>
    page.evaluate(() => (window as unknown as { e2eToasts: string[] }).e2eToasts.slice());
}

test('AC-012: Enrico removes Nadja; the household disappears from her device with its data', async ({
  page,
  browser,
}) => {
  const { householdId, enrico, nadja } = await twoDevices(page, browser);
  // Nadja has it in her local cache, with data: an item on its list.
  await nav(enrico, 'liste');
  await addItem(enrico, 'Milch');
  await nadja.bringToFront();
  await nav(nadja, 'liste');
  await expect(openItem(nadja, 'Milch')).toHaveCount(1, SYNC);
  await openManaged(nadja, 'members');
  await expect(tid(nadja, `household-${householdId}-active`)).toBeVisible();

  await enrico.bringToFront();
  await nav(enrico, 'index');
  await openManaged(enrico, 'members');
  // Spec 0018, AC-010: "Entfernen" asks first; "Abbrechen" sends nothing.
  const removeCalls: string[] = [];
  enrico.on('request', (request) => {
    if (request.url().includes('/rpc/remove_member')) removeCalls.push(request.url());
  });
  await tid(enrico, `household-member-remove-${seedIds['m-nadja']}`).click();
  await expect(tid(enrico, 'member-remove-dialog')).toContainText(`${NADJA} aus „Zwei Geräte`);
  await expect(tid(enrico, 'member-remove-dialog')).toContainText('“ entfernen?');
  await tid(enrico, 'member-remove-dialog-cancel').click();
  await expect(tid(enrico, 'member-remove-dialog')).toHaveCount(0);
  await expect(tid(enrico, `household-member-${seedIds['m-nadja']}`)).toBeVisible();
  expect(removeCalls, 'no server call before the confirmation').toEqual([]);

  await tid(enrico, `household-member-remove-${seedIds['m-nadja']}`).click();
  await tid(enrico, 'member-remove-dialog-confirm').click();
  await expect(toastMessage(enrico)).toContainText('ist entfernt');
  expect(removeCalls).toHaveLength(1);

  await nadja.bringToFront();
  await expect(tid(nadja, `household-${householdId}`)).toHaveCount(0, SYNC);
  // Another of her households is active now, and the removed one's list is gone.
  await expect(tid(nadja, 'household-list').locator('[aria-label*=", aktiv"]')).toHaveCount(1);
  await leaveManaged(nadja);
  await nav(nadja, 'liste');
  await expect(tid(nadja, 'screen-title')).toBeVisible();
  const cached = await nadja.evaluate(
    (id) =>
      new Promise<boolean>((resolve) => {
        const request = indexedDB.open('housekeeping');
        request.onsuccess = () => {
          const db = request.result;
          const all = db.transaction('cache').objectStore('cache').getAll();
          all.onsuccess = () => {
            db.close();
            resolve(JSON.stringify(all.result).includes(id));
          };
        };
      }),
    householdId,
  );
  expect(cached, 'the removed household is still in her local cache').toBe(false);
});

test('AC-013: Enrico creates "Linsen-Dal Test"; it appears at Nadja without a reload', async ({
  page,
  browser,
}) => {
  const { enrico, nadja } = await twoDevices(page, browser);
  const title = `Linsen-Dal Test ${unique()}`;
  await nav(nadja, 'rezepte');
  await enrico.bringToFront();
  await nav(enrico, 'rezepte');
  await tid(enrico, 'recipe-new').click();
  await tid(enrico, 'new-recipe-title').fill(title);
  await tid(enrico, 'new-recipe-save').click();
  await expect(tid(enrico, 'recipe-title')).toHaveText(title);

  await nadja.bringToFront();
  await expect(tidPrefix(nadja, 'recipe-card-').filter({ hasText: title })).toHaveCount(1, SYNC);
});

test('AC-015: Enrico removes "Halloumi-Pfanne" from the plan; it disappears at Nadja', async ({
  page,
  browser,
}) => {
  const { enrico, nadja } = await twoDevices(page, browser);
  await nav(enrico, 'kalender');
  await tid(enrico, `add-${TODAY}`).click();
  // The new household has no recipes: the dish is planned as free text.
  await tid(enrico, 'add-entry-search').fill('Halloumi-Pfanne');
  await tid(enrico, 'add-entry-new-text').click();
  await expect(tid(enrico, 'add-entry-text')).toHaveValue('Halloumi-Pfanne');
  await tid(enrico, 'add-entry-save').click();
  const entry = (p: Page) => p.locator(PLAN_ENTRY).filter({ hasText: 'Halloumi-Pfanne' });
  await expect(entry(enrico)).toHaveCount(1);

  await nadja.bringToFront();
  await nav(nadja, 'kalender');
  await expect(entry(nadja)).toHaveCount(1, SYNC);

  await enrico.bringToFront();
  await entry(enrico).click();
  await tid(enrico, 'entry-remove').click();
  await tid(enrico, 'confirm-remove-entry-confirm').click();
  await expect(entry(enrico)).toHaveCount(0);

  await nadja.bringToFront();
  await expect(entry(nadja)).toHaveCount(0, SYNC);
});

test('AC-011 / AC-027 (0006): a check in "Einkaufen" shows live on the list; an item removed elsewhere closes the open window', async ({
  page,
  browser,
}) => {
  const { enrico, nadja } = await twoDevices(page, browser);
  await nav(enrico, 'liste');
  for (const name of ['Milch', 'Brot']) {
    await addItem(enrico, name);
    await expect(openItem(enrico, name)).toHaveCount(1);
  }
  await nadja.bringToFront();
  await nav(nadja, 'liste');
  await expect(openItem(nadja, 'Brot')).toHaveCount(1, SYNC);

  await enrico.bringToFront();
  await startShopping(enrico);
  await smCheck(enrico, 'Milch').click();
  await nadja.bringToFront();
  // The line carries "Beenden" since spec 0119, REQ-010 (AC-031).
  await expect(tid(nadja, 'list-active-shopper')).toHaveText(
    /^Enrico \(Test\) kauft gerade ein · 1\svon\s2Beenden$/,
    SYNC,
  );
  await expect(tid(nadja, 'list-end-run')).toHaveAccessibleName('Einkauf beenden');
  await showDone(nadja);
  await expect(doneItem(nadja, 'Milch')).toHaveCount(1);

  // AC-027: Nadja has "Brot" open while Enrico removes it.
  await openItem(nadja, 'Brot').click();
  await expect(tid(nadja, 'item-sheet')).toBeVisible();
  await enrico.bringToFront();
  await tid(enrico, 'shopping-close').click();
  await openItem(enrico, 'Brot').click();
  await tid(enrico, 'item-sheet-remove').click();
  await tid(enrico, 'confirm-remove-item-confirm').click();
  await expect(openItem(enrico, 'Brot')).toHaveCount(0);
  await nadja.bringToFront();
  await expect(tid(nadja, 'item-sheet')).toBeHidden(SYNC);
  await expect(toastMessage(nadja)).toHaveText('Brot steht nicht mehr auf der Liste');
});

test('AC-019: the server refuses a recipe change; the old value is back with a calm hint', async ({
  page,
  allowConsoleError,
}) => {
  allowConsoleError(/^Failed to load resource: the server responded with a status of 400/);
  // The change is the ingredient note ("Zusatz") of a recipe, saved with the section's "Fertig"
  // through apply_changes. The server's refusal is forced.
  await open(page, `/rezept/${seedIds['rec-pizza-margherita']}`);
  const note = tidPrefix(page, 'ingredient-shopping-note-');
  await expect(note).toHaveText('(Fior di Latte)');
  const ingredientId = (await note.getAttribute('data-testid'))?.replace(
    'ingredient-shopping-note-',
    '',
  );
  await page.route('**/rest/v1/rpc/save_recipe_page', (route) =>
    route.fulfill({
      status: 400,
      contentType: 'application/json',
      json: {
        code: '23514',
        message: 'new row for relation "recipes" violates check constraint',
        details: null,
        hint: null,
      },
    }),
  );
  await tid(page, 'recipe-edit').click();
  await tid(page, `recipe-row-menu-${ingredientId}`).click();
  await tid(page, `recipe-row-menu-${ingredientId}-edit`).click();
  await tid(page, 'ingredient-shopping-note').fill('Büffelmozzarella');
  await tid(page, 'ingredient-save').click();
  await tid(page, 'recipe-edit-save').click();
  await expect(toastMessage(page)).toHaveText(REJECTED);
  // Spec 0037, AC-004: the edit mode stays open with what was sent, to try again.
  await expect(tid(page, 'recipe-edit-save')).toBeVisible();
  await page.unroute('**/rest/v1/rpc/save_recipe_page');
  await page.reload();
  await expect(tid(page, `ingredient-shopping-note-${ingredientId}`)).toHaveText('(Fior di Latte)');
});

test('AC-020: a server error while taking over the pantry check puts nothing on the list', async ({
  page,
  allowConsoleError,
}) => {
  allowConsoleError(/^Failed to load resource: the server responded with a status of 400/);
  const curryDay = day(2);
  // Earlier files may have put these on the demo list; the failed take-over must add nothing.
  const before = {
    Mango: await serverItems(seedIds['hh-demo'], 'Mango'),
    Kokosmilch: await serverItems(seedIds['hh-demo'], 'Kokosmilch'),
  };
  await open(page, '/kalender');
  await showPlanWeek(page, curryDay);
  await page.route('**/rest/v1/rpc/add_shopping_contributions', (route) =>
    route.fulfill({
      status: 400,
      contentType: 'application/json',
      json: { code: 'P0001', message: 'forced failure', details: null, hint: null },
    }),
  );
  await tid(page, 'plan-to-list').click();
  const curry = `pick-entry-${seedIds['plan-9']}-check`;
  // The rows render after the window: `.all()` takes only what is there.
  await expect(tidPrefix(page, 'pick-entry-').first()).toBeVisible();
  for (const check of await tidPrefix(page, 'pick-entry-')
    .and(page.locator('[role="checkbox"]'))
    .all()) {
    const id = await check.getAttribute('data-testid');
    const selected = (await check.getAttribute('aria-checked')) === 'true';
    if ((id === curry) !== selected) await check.click();
  }
  await expect(tid(page, 'pc-next')).toHaveText('Weiter: 1 Gericht');
  await tid(page, 'pc-next').click();
  const needed = tidPrefix(page, 'pc-row-').and(
    page.locator('[role="checkbox"][aria-checked="true"]'),
  );
  expect(await needed.count()).toBeGreaterThan(1);
  await tid(page, 'pc-apply').click();
  await expect(toastMessage(page)).toHaveText(REJECTED);

  await nav(page, 'liste');
  for (const name of ['Mango', 'Kokosmilch'] as const) {
    await expect(openItem(page, name), name).toHaveCount(
      before[name].filter((item) => !item.checked).length,
    );
    expect(await serverItems(seedIds['hh-demo'], name), name).toEqual(before[name]);
  }
});

test('AC-021: Enrico checks "Milch" offline in store mode; online again, it is checked at Nadja', async ({
  page,
  browser,
  context,
}) => {
  const { householdId, enrico, nadja } = await twoDevices(page, browser);
  await nav(enrico, 'liste');
  await addItem(enrico, 'Milch');
  await expect(openItem(enrico, 'Milch')).toHaveCount(1);
  await startShopping(enrico);

  await context.setOffline(true);
  await smCheck(enrico, 'Milch').click();
  await expect(smCheck(enrico, 'Milch')).toHaveAttribute('aria-checked', 'true');
  await expect(tid(enrico, 'offline-banner')).toBeVisible();

  await nadja.bringToFront();
  await nav(nadja, 'liste');
  await expect(openItem(nadja, 'Milch')).toHaveCount(1);

  await enrico.bringToFront();
  await context.setOffline(false);
  await nadja.bringToFront();
  await expect(tid(nadja, 'done-toggle')).toBeVisible(SYNC);
  await showDone(nadja);
  await expect(doneItem(nadja, 'Milch')).toHaveCount(1);
  expect(await serverItems(householdId, 'Milch')).toEqual([{ checked: true, contributions: 1 }]);
});

test('AC-022: checking wins — Enrico unchecks "Butter" offline, Nadja re-checks it, it stays checked', async ({
  page,
  browser,
  context,
}) => {
  const { householdId, enrico, nadja } = await twoDevices(page, browser);
  await nav(enrico, 'liste');
  // "Einkaufen" needs something still to buy.
  await addItem(enrico, 'Milch');
  await addItem(enrico, 'Butter');
  await expect(openItem(enrico, 'Butter')).toHaveCount(1);
  await startShopping(enrico);
  await smCheck(enrico, 'Butter').click();
  await expect(smCheck(enrico, 'Butter')).toHaveAttribute('aria-checked', 'true');
  await nadja.bringToFront();
  await nav(nadja, 'liste');
  await expect(tid(nadja, 'done-toggle')).toBeVisible(SYNC);
  await showDone(nadja);
  await expect(doneItem(nadja, 'Butter')).toHaveCount(1);

  await enrico.bringToFront();
  await showInCart(enrico);
  // A checked row stays in its area for a moment before it moves to "Im Wagen": take that one.
  const inCart = tid(enrico, 'sm-done').locator('[role="checkbox"][aria-label="Butter"]');
  await expect(
    enrico.locator('[data-testid^="sm-group-"] [role="checkbox"][aria-label="Butter"]'),
  ).toHaveCount(0);
  await context.setOffline(true);
  await inCart.click();
  await expect(smCheck(enrico, 'Butter')).toHaveAttribute('aria-checked', 'false');

  // Nadja takes the check back and sets it again in "Einkaufen", online.
  await nadja.bringToFront();
  const butter = await itemIdOf(doneItem(nadja, 'Butter'));
  await tid(nadja, `item-${butter}-check`).click();
  await expect(openItem(nadja, 'Butter')).toHaveCount(1);
  await startShopping(nadja);
  await smCheck(nadja, 'Butter').click();
  await expect(smCheck(nadja, 'Butter')).toHaveAttribute('aria-checked', 'true');
  await expect
    .poll(() => serverItems(householdId, 'Butter'), SYNC)
    .toEqual([{ checked: true, contributions: 1 }]);

  await enrico.bringToFront();
  await context.setOffline(false);
  // Butter ends checked in "Im Wagen" on Enrico's device, too.
  await expect(
    enrico.locator('[data-testid^="sm-group-"] [role="checkbox"][aria-label="Butter"]'),
  ).toHaveCount(0, SYNC);
  await expect(
    tid(enrico, 'sm-done').locator('[role="checkbox"][aria-label="Butter"]'),
  ).toHaveAttribute('aria-checked', 'true');
  await expect
    .poll(() => serverItems(householdId, 'Butter'), SYNC)
    .toEqual([{ checked: true, contributions: 1 }]);
});

test('AC-023: Enrico (offline) and Nadja both add "Brot": one item with both contributions', async ({
  page,
  browser,
  context,
}) => {
  const { householdId, enrico, nadja } = await twoDevices(page, browser);
  await nav(nadja, 'liste');
  await enrico.bringToFront();
  await nav(enrico, 'liste');
  await expect(itemRows(enrico, 'Brot')).toHaveCount(0);

  await context.setOffline(true);
  await addItem(enrico, 'Brot');
  await expect(openItem(enrico, 'Brot')).toHaveCount(1);

  await nadja.bringToFront();
  await addItem(nadja, 'Brot');
  await expect(openItem(nadja, 'Brot')).toHaveCount(1);

  await enrico.bringToFront();
  await context.setOffline(false);
  await expect
    .poll(() => serverItems(householdId, 'Brot'), SYNC)
    .toEqual([{ checked: false, contributions: 2 }]);
  // One row with 2× on both devices (the offline row took the server's item id).
  // The id is read anew on every try: the row changes it while the sync merges, and a read of the
  // old row must not hold the poll up.
  const count = async (device: Page) => {
    try {
      const id = await itemIdOf(itemRows(device, 'Brot'));
      return await tid(device, `item-${id}-count`).innerText({ timeout: 1_000 });
    } catch {
      return '';
    }
  };
  await expect.poll(() => count(enrico), SYNC).toBe('2×');
  await expect(itemRows(enrico, 'Brot')).toHaveCount(1);
  await nadja.bringToFront();
  await expect.poll(() => count(nadja), SYNC).toBe('2×');
  await expect(itemRows(nadja, 'Brot')).toHaveCount(1);
});

test.describe('with the service worker', () => {
  test.use({ serviceWorkers: 'allow' });

  // Runs in the demo household with three new items, so earlier tests cannot interfere.
  test('AC-024: three offline checks survive a reload without network and are sent afterwards', async ({
    page,
    context,
  }) => {
    const names = ['A', 'B', 'C'].map((letter) => `Neuladen ${letter} ${unique()}`);
    const demo = seedIds['hh-demo'];
    await open(page, '/liste');
    for (const name of names) {
      await addItem(page, name);
      await expect(openItem(page, name)).toHaveCount(1);
    }
    for (const name of names) {
      await expect
        .poll(() => serverItems(demo, name))
        .toEqual([{ checked: false, contributions: 1 }]);
      // The device stores it with the sync after the write; offline before that, the reload would
      // start without it.
      await expect.poll(() => storedInCache(page, demo, name)).toBe(true);
    }
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await expect
      .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
      .toBe(true);
    await startShopping(page);

    await context.setOffline(true);
    for (const name of names) await smCheck(page, name).click();
    for (const name of names) {
      await expect(smCheck(page, name)).toHaveAttribute('aria-checked', 'true');
    }
    // The checks are on the device once the queue is written (IndexedDB is asynchronous; a reload
    // right after the last tap would test the browser, not the app).
    await expect.poll(() => storedQueueLength(page)).toBe(3);
    await page.reload();
    await expect(tid(page, 'shopping-progress')).toBeVisible({ timeout: 20_000 });
    await showInCart(page);
    for (const name of names) {
      await expect(smCheck(page, name)).toHaveAttribute('aria-checked', 'true');
      expect(await serverItems(demo, name), `${name} not yet on the server`).toEqual([
        { checked: false, contributions: 1 },
      ]);
    }

    await context.setOffline(false);
    for (const name of names) {
      await expect
        .poll(() => serverItems(demo, name), SYNC)
        .toEqual([{ checked: true, contributions: 1 }]);
    }
  });
});

test('AC-025: Enrico checks "Eier" offline, Nadja deletes it; online again it is gone without an error', async ({
  page,
  browser,
  context,
}) => {
  const { householdId, enrico, nadja } = await twoDevices(page, browser);
  await nav(enrico, 'liste');
  await addItem(enrico, 'Eier');
  await addItem(enrico, 'Milch');
  await expect(openItem(enrico, 'Eier')).toHaveCount(1);
  await startShopping(enrico);
  await context.setOffline(true);
  await smCheck(enrico, 'Eier').click();
  await expect(smCheck(enrico, 'Eier')).toHaveAttribute('aria-checked', 'true');

  // Nadja removes it in "Posten bearbeiten" (spec 0006, AC-025).
  await nadja.bringToFront();
  await nav(nadja, 'liste');
  await openItem(nadja, 'Eier').click();
  await tid(nadja, 'item-sheet-remove').click();
  await tid(nadja, 'confirm-remove-item-confirm').click();
  await expect(itemRows(nadja, 'Eier')).toHaveCount(0);
  await expect.poll(() => serverItems(householdId, 'Eier'), SYNC).toEqual([]);

  await enrico.bringToFront();
  const toasts = await recordToasts(enrico);
  await context.setOffline(false);
  await expect(smCheck(enrico, 'Eier')).toHaveCount(0, SYNC);
  await expect(smCheck(enrico, 'Milch')).toHaveCount(1);
  expect(await serverItems(householdId, 'Eier')).toEqual([]);
  // Spec 0192, REQ-010: the check was sent; no error about the item gone.
  expect(await toasts(), 'no error after coming back online').toEqual(['Alle Änderungen gesendet']);
});

test('AC-001 (0018): a new recipe keeps its pasted ingredients, also after a reload', async ({
  page,
}) => {
  const householdId = await createTestHousehold(`Zutaten ${unique()}`);
  await open(page, '/');
  await switchHousehold(page, householdId);
  const title = `Dal mit Zutaten ${unique()}`;
  await nav(page, 'rezepte');
  await tid(page, 'recipe-new').click();
  await tid(page, 'new-recipe-title').fill(title);
  await tid(page, 'new-recipe-open-ingredients').click();
  await tid(page, 'new-recipe-ingredients').fill('200 g rote Linsen\n1 Dose Kokosmilch');
  await tid(page, 'new-recipe-save').click();
  await expect(tid(page, 'recipe-title')).toHaveText(title);
  const ingredients = tid(page, 'recipe-ingredients');
  await expect(ingredients).toContainText('Linsen', SYNC);
  await expect(ingredients).toContainText('Kokosmilch');
  await page.reload();
  await expect(tid(page, 'recipe-ingredients')).toContainText('Linsen', SYNC);
  await expect(tid(page, 'recipe-ingredients')).toContainText('Kokosmilch');
});

test('AC-007 / AC-009 (0018): "Fertig" saves the typed Zusatz; refused, the window stays open with the text and only the error hint', async ({
  page,
  allowConsoleError,
}) => {
  allowConsoleError(/^Failed to load resource: the server responded with a status of 400/);
  const householdId = await createTestHousehold(`Fertig ${unique()}`);
  await open(page, '/');
  await switchHousehold(page, householdId);
  const name = `Bouldern ${unique()}`;
  await nav(page, 'kalender');
  await tid(page, `add-${TODAY}`).click();
  await tid(page, 'add-entry-tab-activities').click();
  await tid(page, 'add-entry-new-activity').click();
  await tid(page, 'activity-name').fill(name);
  await tid(page, 'add-entry-new-activity-save').click();
  // Spec 0097, REQ-003: created first, then planned in the second step (spec 0172: no hint).
  await expect(tid(page, 'add-entry-activity-chosen')).toContainText(name);
  await tid(page, 'add-entry-save').click();
  const entry = page.locator(PLAN_ENTRY).filter({ hasText: name });

  // AC-007: typed without "Zusatz speichern", "Fertig" keeps it.
  await entry.click();
  await tid(page, 'entry-note-input').fill('Halle Nord');
  await tid(page, 'entry-done').click();
  await expect(tid(page, 'entry-sheet')).toBeHidden();
  await expect(entry).toContainText('Halle Nord');
  await entry.click();
  await expect(tid(page, 'entry-note-input')).toHaveValue('Halle Nord');

  // AC-009: the server refuses; the window stays open with the text, and no success is claimed.
  await page.route('**/rest/v1/rpc/apply_changes', (route) =>
    route.fulfill({
      status: 400,
      contentType: 'application/json',
      json: {
        code: '23514',
        message: 'new row for relation "meal_plan_entries" violates check constraint',
        details: null,
        hint: null,
      },
    }),
  );
  await tid(page, 'entry-note-input').fill('Halle Süd');
  // Earlier notices are gone, so the record holds only what this "Fertig" shows.
  await expect(toastMessage(page)).toHaveCount(0);
  const toasts = await recordToasts(page);
  await tid(page, 'entry-done').click();
  await expect(toastMessage(page)).toHaveText(REJECTED);
  await expect(tid(page, 'entry-sheet')).toBeVisible();
  await expect(tid(page, 'entry-note-input')).toHaveValue('Halle Süd');
  expect(await toasts(), 'no success before the server confirmed').toEqual([REJECTED]);

  // Online again, the next "Fertig" saves it.
  await page.unroute('**/rest/v1/rpc/apply_changes');
  await tid(page, 'entry-done').click();
  await expect(tid(page, 'entry-sheet')).toBeHidden();
  await expect(entry).toContainText('Halle Süd');
});

test('AC-008 / AC-009 (0018): "Fertig" saves "Reserviert um"; refused, the window stays open with the time and only the error hint', async ({
  page,
  allowConsoleError,
}) => {
  allowConsoleError(/^Failed to load resource: the server responded with a status of 400/);
  const householdId = await createTestHousehold(`Reserviert ${unique()}`);
  await open(page, '/');
  await switchHousehold(page, householdId);
  const name = `Trattoria ${unique()}`;
  await nav(page, 'kalender');
  await tid(page, `add-${TODAY}`).click();
  await tid(page, 'add-entry-tab-restaurants').click();
  await tid(page, 'add-entry-new-restaurant').click();
  await tid(page, 'restaurant-name').fill(name);
  await tid(page, 'add-entry-new-restaurant-save').click();
  // Spec 0097, REQ-003: created first, then planned in the second step (spec 0172: no hint).
  await expect(tid(page, 'add-entry-chosen')).toContainText(name);
  await tid(page, 'add-entry-save').click();
  const entry = page.locator(PLAN_ENTRY).filter({ hasText: name });

  // AC-008: the chosen time is saved (spec 0027: a choice is a finished input).
  await entry.click();
  await chooseTime(page, 'entry-time', '19:30');
  await tid(page, 'entry-done').click();
  await expect(tid(page, 'entry-sheet')).toBeHidden();
  await entry.click();
  await expectTime(page, 'entry-time', '19:30');

  // AC-009: the server refuses; the window stays open with the time, and no success is claimed.
  await page.route('**/rest/v1/rpc/apply_changes', (route) =>
    route.fulfill({
      status: 400,
      contentType: 'application/json',
      json: {
        code: '23514',
        message: 'new row for relation "meal_plan_entries" violates check constraint',
        details: null,
        hint: null,
      },
    }),
  );
  // Choosing changes only the field; "Fertig" saves, and the refusal stands in the window. The
  // toast of creating the restaurant goes first, so it is not taken for a success here.
  await expect(page.locator('[data-testid="toast-message"]')).toHaveCount(0, { timeout: 15_000 });
  const toasts = await recordToasts(page);
  await chooseTime(page, 'entry-time', '20:00');
  await tid(page, 'entry-done').click();
  await expect(tid(page, 'entry-refused')).toHaveText(REJECTED);
  await expect(tid(page, 'entry-sheet')).toBeVisible();
  await expectTime(page, 'entry-time', '20:00');
  expect(
    (await toasts()).filter((message) => message !== REJECTED),
    'no success before the server confirmed',
  ).toEqual([]);

  // Online again, the next "Fertig" saves it.
  await page.unroute('**/rest/v1/rpc/apply_changes');
  await tid(page, 'entry-done').click();
  await expect(tid(page, 'entry-sheet')).toBeHidden();
  await entry.click();
  await expectTime(page, 'entry-time', '20:00');
});

test('REQ-004 (0018): the question to leave closes when its household goes away while it is open', async ({
  page,
  browser,
}) => {
  const { householdId, nadja } = await twoDevices(page, browser);
  await nadja.bringToFront();
  await openManaged(nadja, 'members');
  await expect(tid(nadja, `household-${householdId}-active`)).toBeVisible();
  await tid(nadja, `household-member-remove-${seedIds['m-nadja']}`).click();
  await expect(tid(nadja, 'member-remove-dialog')).toContainText('„Zwei Geräte');
  await expect(tid(nadja, 'member-remove-dialog')).toContainText('verlassen?');

  // Enrico removes her meanwhile: another household becomes active on her device, and a
  // confirmation must not act on it.
  const removed = await supabaseFetch('/rest/v1/rpc/remove_member', {
    method: 'POST',
    token: await accessToken('enrico'),
    body: { household_id: householdId, profile_id: seedIds['m-nadja'] },
  });
  expect(removed.ok, `remove_member answered ${removed.status}`).toBe(true);
  await expect(tid(nadja, 'member-remove-dialog')).toHaveCount(0, SYNC);
  await expect(tid(nadja, `household-${householdId}`)).toHaveCount(0);
  await expect(tid(nadja, `household-member-${seedIds['m-nadja']}`)).toBeVisible();
});
