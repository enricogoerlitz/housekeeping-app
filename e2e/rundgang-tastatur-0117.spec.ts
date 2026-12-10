import { randomUUID } from 'node:crypto';

import type { Locator, Page } from '@playwright/test';

import { fakeAgent, pushEvents } from './agent-fake';
import {
  accessToken,
  createTestHousehold,
  day,
  deleteTestHousehold,
  expect,
  only,
  open,
  openInHousehold,
  rpc,
  supabaseFetch,
  test,
  tid,
  unique,
} from './helpers';
import { seedIds } from './seed-ids';

// Spec 0117 "Runde 5 – Tastatur und Fokus": on an iPhone the keyboard only comes for a focus inside
// the tap. The hidden field of `openKeyboardNow` (packages/ui, name "hksearchkeyboard") or the
// field itself takes the focus within the tap; a focus a moment later shows a cursor without a
// keyboard. What only iOS shows (the keyboard itself, sliding) was checked in the simulator.

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';

only('phone');
test.use({
  userAgent: IPHONE,
  hasTouch: true,
  isMobile: true,
  screen: { width: 390, height: 844 },
});

const HOUSEHOLD = seedIds['hh-demo'];
const LASAGNE = seedIds['rec-lasagne'];

/**
 * Taps `target` and returns what took the focus within the tap: from the finger's lift to the end
 * of the click's dispatch ("keyboard" for the hidden field, else the test id).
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

const textFieldFocused = (page: Page) =>
  page.evaluate(() => {
    const active = document.activeElement;
    return (
      (active instanceof HTMLInputElement && active.name !== 'hksearchkeyboard') ||
      active instanceof HTMLTextAreaElement
    );
  });

test.describe('saved prompts of the AI Agent', () => {
  const created: string[] = [];
  test.afterAll(async () => {
    const token = await accessToken('enrico');
    for (const id of created.splice(0)) {
      await supabaseFetch(`/rest/v1/saved_prompts?id=eq.${id}`, { method: 'DELETE', token });
    }
  });

  async function insertPrompt(title: string, prompt: string): Promise<string> {
    const id = randomUUID();
    const response = await supabaseFetch('/rest/v1/saved_prompts', {
      method: 'POST',
      token: await accessToken('enrico'),
      body: { id, household_id: HOUSEHOLD, title, prompt },
    });
    expect(response.ok, await response.text()).toBe(true);
    created.push(id);
    return id;
  }

  async function openPrompts(page: Page) {
    await tid(page, 'agent-attach').click();
    await tid(page, 'agent-attach-prompts').click();
    await expect(tid(page, 'agent-prompts')).toBeVisible();
  }

  test('AC-001: "Als Prompt speichern" brings the keyboard with the tap, the title has the cursor', async ({
    page,
  }) => {
    await fakeAgent(page);
    await open(page, '/ki-agent');
    await tid(page, 'agent-input').fill('Runde5 drei Abende');
    await tid(page, 'agent-send').click();
    await pushEvents(page, 0, [{ type: 'text', delta: 'Gern.' }, { type: 'done' }]);
    await tid(page, 'agent-input').blur();
    expect(await focusInTap(page, tid(page, 'agent-turn-0-save-prompt'))).toContain('keyboard');
    await expect(tid(page, 'agent-prompt-form-title')).toBeFocused();
  });

  test('AC-002: "Neuer Prompt" puts the cursor into "Titel" within the tap', async ({ page }) => {
    await insertPrompt(`Runde5 ${unique()}`, 'Runde5 Text');
    await fakeAgent(page);
    await open(page, '/ki-agent');
    await openPrompts(page);
    const inTap = await focusInTap(page, tid(page, 'agent-prompts-new'));
    expect(inTap.at(-1)).toBe('agent-prompt-form-title');
    await expect(tid(page, 'agent-prompt-form-title')).toBeFocused();
  });

  test('AC-003: "Bearbeiten" of a prompt puts the cursor into "Titel" within the tap', async ({
    page,
  }) => {
    const id = await insertPrompt(`Runde5 ${unique()}`, 'Runde5 Text');
    await fakeAgent(page);
    await open(page, '/ki-agent');
    await openPrompts(page);
    await tid(page, `agent-prompt-${id}-more`).click();
    const inTap = await focusInTap(page, page.getByRole('menuitem', { name: 'Bearbeiten' }));
    expect(inTap.at(-1)).toBe('agent-prompt-form-title');
    await expect(tid(page, 'agent-prompt-form-title')).toBeFocused();
  });

  test('AC-004: a prompt tapped in the list goes into the field with the cursor at its end', async ({
    page,
  }) => {
    const text = 'Runde5 plane die Woche';
    const id = await insertPrompt(`Runde5 ${unique()}`, text);
    await fakeAgent(page);
    await open(page, '/ki-agent');
    await openPrompts(page);
    const inTap = await focusInTap(page, tid(page, `agent-prompt-${id}`));
    expect(inTap.at(-1)).toBe('agent-input');
    await expect(tid(page, 'agent-prompts')).toBeHidden();
    const input = tid(page, 'agent-input');
    await expect(input).toHaveValue(text);
    await expect(input).toBeFocused();
    expect(await input.evaluate((field: HTMLTextAreaElement) => field.selectionStart)).toBe(
      text.length,
    );
  });
});

test('AC-005: "Kommentar" at the own stars puts the cursor into the field within the tap', async ({
  page,
}) => {
  const household = { id: '', name: `Runde5 ${unique()}` };
  household.id = await createTestHousehold(household.name);
  const token = await accessToken('enrico');
  const [recipe, cooked] = [randomUUID(), randomUUID()];
  try {
    const pulled = await rpc<{
      small: { households: { id: string; meal_slots: { id: string }[] }[] };
    }>(token, 'sync_pull', { p_request: { households: {} } });
    const slots = pulled.small.households.find((row) => row.id === household.id)?.meal_slots ?? [];
    await rpc(token, 'apply_changes', {
      p_household_id: household.id,
      p_ops: [
        { kind: 'insert', table: 'recipes', row: { id: recipe, title: 'Runde5 Suppe', tags: [] } },
        {
          kind: 'insert',
          table: 'meal_plan_entries',
          row: {
            id: cooked,
            date: day(-1),
            slot_id: slots.at(-1)?.id,
            eater_ids: [],
            sort: 0,
            kind: 'recipe',
            recipe_id: recipe,
            portions: 2,
          },
        },
      ],
    });
    await openInHousehold(page, household);
    // V-33: in the entry's window, which is already open when "Kommentar" is tapped.
    await page.goto(`/kalender?eintrag=${cooked}`);
    await expect(tid(page, 'entry-visit-stars-4')).toBeVisible({ timeout: 30_000 });
    await tid(page, 'entry-visit-stars-4').click();
    const inTap = await focusInTap(page, tid(page, 'entry-visit-comment'));
    expect(inTap.at(-1)).toBe('entry-visit-comment-field-input');
    await expect(tid(page, 'entry-visit-comment-field-input')).toBeFocused();
  } finally {
    await deleteTestHousehold(household.id);
  }
});

test('AC-006: a tap on an ingredient in the read view opens its window without the keyboard', async ({
  page,
}) => {
  await open(page, `/rezept/${LASAGNE}`);
  const ingredient = page.locator('[data-testid^="ingredient-"][data-testid$="-open"]').first();
  expect(await focusInTap(page, ingredient)).toEqual([]);
  await expect(tid(page, 'ingredient-sheet')).toBeVisible();
  await expect(tid(page, 'ingredient-amount')).toBeVisible();
  // The window has slid in and handed out its focus: no field has the cursor.
  await page.waitForTimeout(800);
  expect(await textFieldFocused(page)).toBe(false);
  await tid(page, 'ingredient-sheet-close').click();
  await expect(tid(page, 'ingredient-sheet')).toBeHidden();
});

test('AC-016: "AI Agent" tapped under "Verwalten" brings the keyboard with the tap, the new chat has the cursor', async ({
  page,
}) => {
  await fakeAgent(page);
  await open(page, '/verwalten');
  expect(await focusInTap(page, tid(page, 'manage-entry-agent'))).toContain('keyboard');
  await expect(tid(page, 'agent-input')).toBeFocused();
});

test('AC-017: an iPhone opening a new chat without a tap (the browser’s Back) leaves the field without the cursor', async ({
  page,
}) => {
  // iOS opens no keyboard for it, and a cursor without one lets Safari push the page on the next
  // tap: that tap brings the keyboard as before.
  await fakeAgent(page);
  await open(page, '/ki-agent');
  await expect(tid(page, 'agent-screen')).toBeVisible();
  await tid(page, 'agent-close').click();
  await expect(tid(page, 'agent-screen')).toBeHidden();
  await page.goBack();
  await expect(tid(page, 'agent-screen')).toBeVisible();
  await page.waitForTimeout(500);
  expect(await textFieldFocused(page)).toBe(false);
  await tid(page, 'agent-input').click();
  await expect(tid(page, 'agent-input')).toBeFocused();
});
