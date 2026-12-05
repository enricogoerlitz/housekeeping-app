import type { Page } from '@playwright/test';

import {
  createAccount,
  deleteAccount,
  expect,
  login,
  only,
  signInAs,
  test,
  tid,
  unique,
} from './helpers';

// Spec 0093 — the app opens from the cache at once, never stays on the splash, and index.html
// shows a static splash until the app's first frame. Uses the seed's "Lasagne" today (read only).

only('phone');

const SUPABASE = 'http://127.0.0.1:54321';

/** The stored session's access token counts as expired, as after a night without the app. */
async function expireSession(page: Page): Promise<void> {
  await page.evaluate(() => {
    const raw = window.localStorage.getItem('housekeeping.auth');
    if (!raw) throw new Error('no stored session');
    const session = JSON.parse(raw) as { expires_at: number };
    session.expires_at = Math.floor(Date.now() / 1000) - 60;
    window.localStorage.setItem('housekeeping.auth', JSON.stringify(session));
  });
}

/** Milliseconds from the page's start until `testId` first showed `text` (polled every 25 ms). */
async function shownAfter(page: Page, testId: string, text: string, limit: number) {
  return page.evaluate(
    ([id, wanted, max]) =>
      new Promise<number | null>((resolve) => {
        const check = () => {
          const element = document.querySelector(`[data-testid="${id}"]`);
          if (element?.textContent?.includes(wanted)) return resolve(Math.round(performance.now()));
          if (performance.now() > max) return resolve(null);
          setTimeout(check, 25);
        };
        check();
      }),
    [testId, text, limit] as const,
  );
}

/** When the page's own `load` event happened (ms since its start). */
async function loadedAt(page: Page): Promise<number> {
  return page.evaluate(() => {
    const [navigation] = performance.getEntriesByType(
      'navigation',
    ) as PerformanceNavigationTiming[];
    return Math.round(navigation?.loadEventEnd ?? 0);
  });
}

test.describe('REQ-001/REQ-002: the stored session opens the cache', () => {
  test('AC-001: an expired session whose refresh never answers shows "Lasagne" within 1 s after load', async ({
    page,
    context,
    allowConsoleError,
  }) => {
    allowConsoleError(/Failed to load resource|ERR_|aborted/i);
    await login(page);
    await expect(tid(page, 'today-meals')).toContainText('Lasagne');
    await expireSession(page);
    await context.route('**/auth/v1/token**', () => new Promise(() => undefined));
    await page.reload({ waitUntil: 'load' });
    const shown = await shownAfter(page, 'today-meals', 'Lasagne', 20_000);
    expect(shown, 'Lasagne shown').not.toBeNull();
    expect((shown ?? Infinity) - (await loadedAt(page))).toBeLessThan(1_000);
    await context.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('AC-013: Supabase not answering at all never keeps the splash longer than 15 s', async ({
    page,
    context,
    allowConsoleError,
  }) => {
    allowConsoleError(/Failed to load resource|ERR_|aborted/i);
    await login(page);
    await expireSession(page);
    await context.route(`${SUPABASE}/**`, () => new Promise(() => undefined));
    await page.reload({ waitUntil: 'load' });
    await expect(tid(page, 'auth-splash')).toHaveCount(0, { timeout: 15_000 });
    await expect(tid(page, 'today-meals')).toContainText('Lasagne');
    await context.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('AC-004: a deleted account with an expired session ends on the login with the reason', async ({
    page,
    allowConsoleError,
  }) => {
    allowConsoleError(/status of 4\d\d/);
    const email = `schnell-${unique()}@example.com`.toLowerCase();
    const id = createAccount(email, 'Schnell');
    await signInAs(page, email);
    await expireSession(page);
    deleteAccount(id);
    await page.reload();
    await expect(tid(page, 'login-screen')).toBeVisible({ timeout: 20_000 });
    const keys = await page.evaluate(() => Object.keys(window.localStorage));
    expect(keys.filter((key) => key.startsWith('housekeeping.auth'))).toEqual([]);
  });

  test('AC-012: without a household and a first pull that never answers, "Willkommen" shows after 15 s', async ({
    page,
    context,
    allowConsoleError,
  }) => {
    allowConsoleError(/Failed to load resource|ERR_|aborted/i);
    const email = `leer-${unique()}@example.com`.toLowerCase();
    const id = createAccount(email, 'Leer');
    try {
      await context.route('**/rest/v1/rpc/sync_pull**', () => new Promise(() => undefined));
      await signInAs(page, email);
      await expect(tid(page, 'no-household')).toBeVisible({ timeout: 16_000 });
    } finally {
      await context.unrouteAll({ behavior: 'ignoreErrors' });
      deleteAccount(id);
    }
  });
});

test.describe('REQ-004: the static splash of index.html', () => {
  test('AC-019 / AC-021: before the app runs "Housekeeping" and a bar show, dark in a dark system', async ({
    page,
    allowConsoleError,
  }) => {
    allowConsoleError(/Failed to load resource|ERR_|aborted/i);
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.route('**/_expo/static/js/web/entry-*.js', () => new Promise(() => undefined));
    // The bundle is a deferred script: DOMContentLoaded waits for it, so only the commit is awaited.
    await page.goto('/', { waitUntil: 'commit' });
    const splash = page.locator('#boot-splash');
    await expect(splash).toBeVisible();
    await expect(splash).toContainText('Housekeeping');
    await expect(page.locator('#boot-splash .boot-bar')).toBeVisible();
    expect(await splash.evaluate((element) => getComputedStyle(element).color)).toBe(
      'rgb(181, 166, 145)',
    );
    expect(
      await page
        .locator('#boot-splash .boot-bar span')
        .evaluate((element) => getComputedStyle(element).backgroundColor),
    ).toBe('rgb(236, 138, 102)');
  });

  test('AC-020: the splash is gone once the app shows its first frame and never catches a tap', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(tid(page, 'login-screen').or(tid(page, 'today-screen'))).toBeVisible();
    await expect(page.locator('#boot-splash')).toHaveCount(0);
  });
});

test.describe('REQ-003: with the service worker', () => {
  test.use({ serviceWorkers: 'allow' });

  test('AC-005 / AC-015: offline with an expired session the page and the cache show at once', async ({
    page,
    context,
    allowConsoleError,
  }) => {
    allowConsoleError(/Failed to load resource|ERR_|aborted/i);
    await login(page);
    await expect(tid(page, 'today-meals')).toContainText('Lasagne');
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await expect
      .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
      .toBe(true);
    await expireSession(page);
    await context.setOffline(true);
    await page.reload({ waitUntil: 'load' });
    const shown = await shownAfter(page, 'today-meals', 'Lasagne', 20_000);
    expect(shown, 'Lasagne shown').not.toBeNull();
    expect((shown ?? Infinity) - (await loadedAt(page))).toBeLessThan(1_000);
    await expect(tid(page, 'offline-banner')).toBeVisible();
    await context.setOffline(false);
  });
});
