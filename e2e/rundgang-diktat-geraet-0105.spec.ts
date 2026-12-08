import type { Locator, Page } from '@playwright/test';

import { fakeAgent } from './agent-fake';
import { expect, fakeDeviceSpeech, fakeSpeech, only, open, test, tid } from './helpers';

// Spec 0105 — the microphone hears through the device's own speech recognition (Web Speech API;
// Apple's dictation on the iPhone). The recognition is faked in the page (helpers.ts
// `fakeDeviceSpeech`); the real one on iPhone and Mac is checked by Enrico (see the spec).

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

/** Requests for the Azure speech token from now on. */
function speechTokens(page: Page): string[] {
  const seen: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/functions/v1/speech-token')) seen.push(request.url());
  });
  return seen;
}

test('AC-001, AC-002: the agent hears through the device, live, without the speech token', async ({
  page,
}) => {
  const tokens = speechTokens(page);
  const speech = await fakeDeviceSpeech(page);
  const input = await openAgent(page);
  await tid(page, 'agent-input-mic').tap();
  await expect(tid(page, 'agent-input-mic')).toHaveAccessibleName('Diktat beenden');
  await expect(page.locator('html')).toHaveAttribute('data-speech-engine', 'device');
  await speech.say('Zwei Rezepte');
  await expect(input).toHaveValue('Zwei Rezepte');
  await speech.say('Zwei Rezepte mit Linsen', true);
  await tid(page, 'agent-input-mic').tap();
  await expect(input).toHaveValue('Zwei Rezepte mit Linsen');
  await expect(tid(page, 'agent-input-mic')).toHaveAccessibleName('Diktieren');
  expect(tokens).toEqual([]);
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

test('AC-009: device recognition not available here — dictation goes on through Azure', async ({
  page,
}) => {
  const tokens = speechTokens(page);
  await fakeSpeech(page, 'Zwei Rezepte mit Linsen');
  // After fakeSpeech: puts a device recognition back that reports "not available".
  await fakeDeviceSpeech(page, { startError: 'service-not-allowed' });
  const input = await openAgent(page);
  await tid(page, 'agent-input-mic').tap();
  await expect(tid(page, 'agent-input-mic')).toHaveAccessibleName('Diktat beenden');
  await expect(page.locator('html')).toHaveAttribute('data-speech-engine', 'azure');
  await tid(page, 'agent-input-mic').tap();
  await expect(input).toHaveValue('Zwei Rezepte mit Linsen');
  expect(tokens.length).toBeGreaterThan(0);
});
