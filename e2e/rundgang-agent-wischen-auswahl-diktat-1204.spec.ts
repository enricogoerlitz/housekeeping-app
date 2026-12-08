import { randomUUID } from 'node:crypto';

import type { Locator, Page } from '@playwright/test';

import { fakeAgent } from './agent-fake';
import {
  accessToken,
  createTestHousehold,
  deleteTestHousehold,
  expect,
  fakeSpeech,
  only,
  openInHousehold,
  rpc,
  test,
  tid,
  unique,
} from './helpers';

// Spec 0075, Nachtrag 04.12.2026 (REQ-023, REQ-024), and spec 0068, Nachtrag 04.12.2026 (REQ-004):
// Enrico on his iPhone — a swipe in the chat brought back "Verlauf", the "Auswahl" had no button
// in the chat, and the field could not be edited while dictating. A household of its own with a
// recipe in its "Auswahl", deleted afterwards; the agent and the speech recognition are faked.

only('phone');
test.use({
  viewport: { width: 390, height: 844 },
  screen: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
});

const household = { id: '', name: `E2E Chat ${unique()}` };
const recipe = randomUUID();

test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => {
  household.id = await createTestHousehold(household.name);
  await rpc(await accessToken('enrico'), 'apply_changes', {
    p_household_id: household.id,
    p_ops: [
      {
        kind: 'insert',
        table: 'recipes',
        row: { id: recipe, title: 'Linsensuppe Auswahl', kind: 'recipe', servings: 2 },
      },
    ],
  });
});
test.afterAll(async () => {
  if (household.id) await deleteTestHousehold(household.id);
});

async function openAgent(page: Page): Promise<Locator> {
  await fakeAgent(page);
  await openInHousehold(page, household);
  await page.goto('/ki-agent');
  const input = tid(page, 'agent-input');
  await expect(input).toBeVisible();
  return input;
}

const caret = (input: Locator) =>
  input.evaluate((node) => (node as HTMLTextAreaElement).selectionStart);
/** Enrico taps into the field and puts the cursor there (or selects a word). */
const putCaret = (input: Locator, start: number, end = start) =>
  input.evaluate(
    (node, [from, to]) => {
      const field = node as HTMLTextAreaElement;
      field.focus();
      field.setSelectionRange(from!, to!);
    },
    [start, end],
  );

test.describe('REQ-023: a swipe in the chat changes nothing', () => {
  test('AC-078: forward after closing "Verlauf" does not open it again', async ({ page }) => {
    await openAgent(page);
    for (const close of ['scrim', 'back'] as const) {
      await tid(page, 'agent-history-open').tap();
      await expect(tid(page, 'agent-history')).toBeVisible();
      if (close === 'scrim')
        await tid(page, 'agent-history-scrim').click({ position: { x: 20, y: 20 } });
      else await page.goBack();
      await expect(tid(page, 'agent-history')).toBeHidden();
      // The swipe from the right edge of the installed iPhone app is the browser's Forward.
      await page.evaluate(() => history.forward());
      // The page has time to show what Forward would bring.
      await page.waitForTimeout(600);
      await expect(tid(page, 'agent-history')).toBeHidden();
      await expect(page).toHaveURL(/\/ki-agent$/);
      await expect(tid(page, 'agent-input')).toBeVisible();
    }
  });
});

test.describe('REQ-024: the "Auswahl" in the chat', () => {
  test('AC-080: an empty "Auswahl" shows no button in the chat', async ({ page }) => {
    await openAgent(page);
    await expect(tid(page, 'agent-composer-field')).toBeVisible();
    await expect(tid(page, 'selection-fab')).toHaveCount(0);
  });

  test('AC-079: with a pick, the button stands above the field and opens the "Auswahl"', async ({
    page,
  }) => {
    await rpc(await accessToken('enrico'), 'apply_changes', {
      p_household_id: household.id,
      p_ops: [
        {
          kind: 'insert',
          table: 'selection_items',
          row: { id: randomUUID(), kind: 'recipe', item_id: recipe },
        },
      ],
    });
    await openAgent(page);
    const fab = tid(page, 'selection-fab');
    await expect(fab).toHaveAttribute('aria-label', 'Auswahl, 1 Eintrag');
    const button = (await fab.boundingBox())!;
    const field = (await tid(page, 'agent-composer-field').boundingBox())!;
    // Above the field and above the place of "Nach unten" (60 px over the field), at the right.
    expect(button.y + button.height).toBeLessThanOrEqual(field.y - 60);
    expect(button.x + button.width).toBeGreaterThan(390 - 40);
    await fab.tap();
    await expect(tid(page, 'selection-sheet')).toBeVisible();
    await expect(tid(page, 'selection-sheet')).toContainText('Linsensuppe Auswahl');
    await expect(page).toHaveURL(/\/ki-agent\?.*fenster=auswahl/);
    // Closing the window brings the button back.
    await tid(page, 'selection-sheet').getByRole('button', { name: 'Schließen' }).first().click();
    await expect(tid(page, 'selection-sheet')).toBeHidden();
    await expect(fab).toBeVisible();
  });
});

test.describe('REQ-004 (spec 0068): typing while dictating', () => {
  test('AC-019, AC-020: text typed before the live words stays, the words go on behind it', async ({
    page,
  }) => {
    const speech = await fakeSpeech(page, 'Zwei Rezepte', {
      finalOnStop: 'Zwei Rezepte mit Linsen und Reis',
    });
    const input = await openAgent(page);
    await input.fill('Bitte');
    await tid(page, 'agent-input-mic').tap();
    await expect(input).toHaveValue('Bitte Zwei Rezepte');
    await expect(input).toBeEditable();
    await putCaret(input, 0);
    await page.keyboard.type('Hallo, ');
    await expect(input).toHaveValue('Hallo, Bitte Zwei Rezepte');
    await speech.hear('Zwei Rezepte mit Linsen');
    await expect(input).toHaveValue('Hallo, Bitte Zwei Rezepte mit Linsen');
    // The cursor stays where Enrico types.
    expect(await caret(input)).toBe(7);
    await page.keyboard.type('du ');
    await expect(input).toHaveValue('Hallo, du Bitte Zwei Rezepte mit Linsen');
    await tid(page, 'agent-input-mic').tap();
    await expect(input).toHaveValue('Hallo, du Bitte Zwei Rezepte mit Linsen und Reis');
  });

  test('AC-021: a corrected word stays corrected and comes only once', async ({ page }) => {
    const speech = await fakeSpeech(page, 'Zwei Rezepte', {
      finalOnStop: 'Zwei Rezepte mit Linsen und Reis',
    });
    const input = await openAgent(page);
    await tid(page, 'agent-input-mic').tap();
    await expect(input).toHaveValue('Zwei Rezepte');
    await putCaret(input, 0, 4);
    await page.keyboard.type('Drei');
    await expect(input).toHaveValue('Drei Rezepte');
    await speech.hear('Zwei Rezepte mit Linsen');
    await expect(input).toHaveValue('Drei Rezepte mit Linsen');
    expect(await caret(input)).toBe(4);
    await tid(page, 'agent-input-mic').tap();
    await expect(input).toHaveValue('Drei Rezepte mit Linsen und Reis');
  });
});
