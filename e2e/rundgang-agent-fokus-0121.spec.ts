import type { Locator, Page } from '@playwright/test';

import { fakeAgent, pushEvents } from './agent-fake';
import { expect, only, open, test, tid } from './helpers';

// Spec 0121 (Enrico 10.12., point 19): on a phone, a tap that leads into a new chat of the agent
// focuses nothing – no keyboard rises while the page slides in, no cursor is left mid-slide, and
// the way back has no keyboard to take along. "Neuer Chat" inside the agent keeps the keyboard of
// its tap. The computer keeps the cursor (`rundgang-agent-fokus-0117.spec.ts`, AC-018). What only
// iOS shows (the keyboard, the caret, the edge swipe) was checked in the simulator.

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';
const ANDROID =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36';

only('phone');

const touch = { hasTouch: true, isMobile: true, screen: { width: 390, height: 844 } };

/**
 * Taps `target` and returns what took the focus within the tap: from the finger's lift to the end
 * of the click's dispatch ("keyboard" for the hidden field of `openKeyboardNow`, else the test id).
 */
async function focusInTap(page: Page, target: Locator): Promise<string[]> {
  await page.evaluate(() => {
    const state = window as { focusInTap?: string[] };
    state.focusInTap = [];
    const record = (event: FocusEvent) => {
      const field = event.target;
      if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
      state.focusInTap?.push(
        field.name === 'hksearchkeyboard' ? 'keyboard' : (field.dataset.testid ?? field.name),
      );
    };
    window.addEventListener(
      'pointerup',
      () => {
        window.addEventListener('focusin', record, true);
        // A timer runs after the whole dispatch of the tap's events.
        setTimeout(() => window.removeEventListener('focusin', record, true), 0);
      },
      { capture: true, once: true },
    );
  });
  await target.click();
  return page.evaluate(() => (window as { focusInTap?: string[] }).focusInTap ?? []);
}

/** Whether a text field (not the hidden one of `openKeyboardNow`) has the cursor. */
const textFieldFocused = (page: Page) =>
  page.evaluate(() => {
    const active = document.activeElement;
    return (
      (active instanceof HTMLInputElement && active.name !== 'hksearchkeyboard') ||
      active instanceof HTMLTextAreaElement
    );
  });

/** After the page slid in and anything late (a hand-over, a timer) had its chance. */
async function arrived(page: Page) {
  await expect(tid(page, 'agent-screen')).toBeVisible();
  await page.waitForTimeout(800);
}

test.describe('iPhone', () => {
  test.use({ userAgent: IPHONE, ...touch });

  test('AC-001: "AI Agent" in the bar of "AI First 1" focuses nothing, in the tap or after', async ({
    page,
  }) => {
    // The view is per person and shared by every test on this database: only this page sees
    // "AI First 1" (the reply of the pull); the stored view stays as it is.
    await page.route('**/rest/v1/rpc/sync_pull', async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace(
        /"app_view"\s*:\s*"normal"/g,
        '"app_view": "ai_first"',
      );
      await route.fulfill({ response, body });
    });
    await fakeAgent(page);
    await open(page, '/');
    await expect(tid(page, 'tab-agent')).toBeVisible();
    expect(await focusInTap(page, tid(page, 'tab-agent'))).toEqual([]);
    await arrived(page);
    expect(await textFieldFocused(page)).toBe(false);
  });

  test('AC-002, AC-003: "AI Agent" under "Verwalten" focuses nothing; a tap into the field does', async ({
    page,
  }) => {
    await fakeAgent(page);
    await open(page, '/verwalten');
    expect(await focusInTap(page, tid(page, 'manage-entry-agent'))).toEqual([]);
    await arrived(page);
    expect(await textFieldFocused(page)).toBe(false);
    await tid(page, 'agent-input').click();
    await expect(tid(page, 'agent-input')).toBeFocused();
  });

  test('AC-006: "Neuer Chat" still brings the keyboard with the tap, the field has the cursor', async ({
    page,
  }) => {
    await fakeAgent(page);
    await open(page, '/ki-agent');
    await tid(page, 'agent-input').fill('Hallo');
    await tid(page, 'agent-send').click();
    await pushEvents(page, 0, [{ type: 'text', delta: 'Guten Tag' }, { type: 'done' }]);
    await expect(tid(page, 'agent-turn-1-text')).toHaveText('Guten Tag');
    await tid(page, 'agent-input').blur();
    const inTap = await focusInTap(page, tid(page, 'agent-new'));
    expect(inTap.length).toBeGreaterThan(0);
    await expect(tid(page, 'agent-input')).toBeFocused();
  });
});

test.describe('Android', () => {
  test.use({ userAgent: ANDROID, ...touch });

  test('AC-005: "AI Agent" under "Verwalten" leaves the field without the cursor', async ({
    page,
  }) => {
    await fakeAgent(page);
    await open(page, '/verwalten');
    await tid(page, 'manage-entry-agent').click();
    await arrived(page);
    expect(await textFieldFocused(page)).toBe(false);
  });
});
