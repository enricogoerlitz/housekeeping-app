import { E2E_PORT, E2E_SPORT_PORT } from './global-setup';
import { expect, isPhone, test, tid } from './helpers';

// Spec 0110, AC-031: smoke test of the Sport build (global-setup.ts serves `dist-sport` on its own
// port). Signed in as "Enrico (Test)", the start page is "Heute" in Volt, and "Zu Zuhause" in the
// settings opens the Housekeeping address of the suite.

const SPORT = `http://127.0.0.1:${E2E_SPORT_PORT}`;
const HOME = `http://127.0.0.1:${E2E_PORT}`;

test('AC-031: the Sport build shows "Heute" in Volt and links to Zuhause', async ({ page }) => {
  await page.goto(`${SPORT}/`);
  await tid(page, 'login-dev-enrico').click();
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(`${SPORT}/sport`);
  await expect(tid(page, 'sport-today').getByText('Heute', { exact: true }).first()).toBeVisible();

  // Volt, light: the page background of the Sport build.
  const background = await page.evaluate(
    () => getComputedStyle(document.documentElement).backgroundColor,
  );
  expect(background).toBe('rgb(242, 242, 238)');

  await tid(page, 'profile-button').click();
  await expect(page).toHaveURL(`${SPORT}/sport/einstellungen`);
  const link = tid(page, 'settings-other-experience');
  await expect(link).toHaveText(/Zu Zuhause/);
  const [opened] = await Promise.all([page.context().waitForEvent('page'), link.click()]);
  await expect.poll(() => opened.url()).toBe(`${HOME}/`);
  await opened.close();

  // Spec 0152, AC-020: one tap in the head (phones) or beside the name (sidebar).
  await page.goto(`${SPORT}/sport`);
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 30_000 });
  const head = page.locator('[data-testid="experience-switch"]:visible').first();
  await expect(head).toHaveAttribute('aria-label', 'Zu Zuhause');
  const [again] = await Promise.all([page.context().waitForEvent('page'), head.click()]);
  await expect.poll(() => again.url()).toBe(`${HOME}/`);
  await again.close();
});

test('spec 0152, AC-021: „Zu Sport“ in Zuhause', async ({ page }) => {
  await page.goto(`${HOME}/`);
  await tid(page, 'login-dev-enrico').click();
  await expect(tid(page, 'today-screen')).toBeVisible({ timeout: 30_000 });
  if (isPhone(page)) {
    // Phones: on ⊞ Verwalten (the header has no room left, Entscheidung 4).
    await tid(page, 'header-manage').first().click();
    await expect(tid(page, 'manage-screen')).toBeVisible();
  }
  const link = page.locator('[data-testid="experience-switch"]:visible').first();
  await expect(link).toHaveAttribute('aria-label', 'Zu Sport');
  const [opened] = await Promise.all([page.context().waitForEvent('page'), link.click()]);
  await expect.poll(() => opened.url()).toBe(`${SPORT}/sport`);
  await opened.close();
});

test('AC-016: signing out of Sport keeps Housekeeping signed in', async ({ page }) => {
  await page.goto(`${HOME}/`);
  await tid(page, 'login-dev-enrico').click();
  await expect(tid(page, 'today-screen')).toBeVisible({ timeout: 30_000 });

  await page.goto(`${SPORT}/`);
  await tid(page, 'login-dev-enrico').click();
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 30_000 });
  await tid(page, 'profile-button').click();
  await tid(page, 'settings-sign-out').click();
  await expect(tid(page, 'login-dev-enrico')).toBeVisible({ timeout: 30_000 });

  await page.goto(`${HOME}/`);
  await expect(tid(page, 'today-screen')).toBeVisible({ timeout: 30_000 });
});
