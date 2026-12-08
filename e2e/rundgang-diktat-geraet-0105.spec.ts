import type { Locator, Page } from '@playwright/test';

import { fakeAgent } from './agent-fake';
import { expect, fakeDeviceSpeech, only, open, test, tid } from './helpers';

// Spec 0105 — the microphone hears through the device's own speech recognition (Web Speech API;
// Apple's dictation on the iPhone), since the Nachtrag 08.12.2026 only through it. The
// recognition is faked in the page (helpers.ts `fakeDeviceSpeech`); the real one on iPhone and Mac
// was checked by Enrico (see the spec).

only('phone');
test.use({
  viewport: { width: 390, height: 844 },
  screen: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
});

async function openAgent(page: Page): Promise<Locator> {
  await fakeAgent(page);
  await open(page, '/ki-agent');
  const input = tid(page, 'agent-input');
  await expect(input).toBeVisible();
  return input;
}

test('AC-001, AC-002: the agent hears through the device, live', async ({ page }) => {
  const speech = await fakeDeviceSpeech(page);
  const input = await openAgent(page);
  await tid(page, 'agent-input-mic').tap();
  await expect(tid(page, 'agent-input-mic')).toHaveAccessibleName('Diktat beenden');
  await speech.say('Zwei Rezepte');
  await expect(input).toHaveValue('Zwei Rezepte');
  await speech.say('Zwei Rezepte mit Linsen', true);
  await tid(page, 'agent-input-mic').tap();
  await expect(input).toHaveValue('Zwei Rezepte mit Linsen');
  await expect(tid(page, 'agent-input-mic')).toHaveAccessibleName('Diktieren');
});

test('AC-004: after a pause the device recognition goes on and nothing doubles', async ({
  page,
}) => {
  const speech = await fakeDeviceSpeech(page);
  const input = await openAgent(page);
  await tid(page, 'agent-input-mic').tap();
  await expect(tid(page, 'agent-input-mic')).toHaveAccessibleName('Diktat beenden');
  await speech.say('Milch', true);
  await expect(input).toHaveValue('Milch');
  await speech.pause();
  await expect.poll(() => speech.starts()).toBe(2);
  await expect(tid(page, 'agent-input-mic')).toHaveAccessibleName('Diktat beenden');
  await speech.say('und Eier', true);
  await expect(input).toHaveValue('Milch und Eier');
  await tid(page, 'agent-input-mic').tap();
  await expect(input).toHaveValue('Milch und Eier');
  expect(await speech.starts()).toBe(2);
});

test('AC-008: without a speech recognition in the browser the field offers no microphone', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const scope = window as unknown as Record<string, unknown>;
    for (const name of ['SpeechRecognition', 'webkitSpeechRecognition']) {
      delete scope[name];
      if (scope[name]) scope[name] = undefined;
    }
  });
  const input = await openAgent(page);
  await input.fill('Zwei Rezepte mit Linsen');
  await expect(tid(page, 'agent-send')).toBeEnabled();
  await expect(page.locator('[data-testid="agent-input-mic"]')).toHaveCount(0);
});

test('AC-009: dictation switched off on the device says so calmly under the field', async ({
  page,
}) => {
  await fakeDeviceSpeech(page, { startError: 'service-not-allowed' });
  const input = await openAgent(page);
  await tid(page, 'agent-input-mic').tap();
  await expect(tid(page, 'agent-input-mic-error')).toHaveText(
    'Spracheingabe ist auf diesem Gerät ausgeschaltet',
  );
  await expect(tid(page, 'agent-input-mic')).toHaveAccessibleName('Diktieren');
  await input.fill('Zwei Rezepte');
  await expect(tid(page, 'agent-input-mic-error')).toHaveCount(0);
});
