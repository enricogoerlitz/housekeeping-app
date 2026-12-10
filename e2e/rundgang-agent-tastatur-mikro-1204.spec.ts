import type { Locator, Page } from '@playwright/test';

import { fakeAgent } from './agent-fake';
import { expect, fakeDeviceSpeech, only, open, test, tid } from './helpers';

// Spec 0075, Nachtrag 04.12.2026 (REQ-022): "+" keeps the focus as it is, and the field of the
// agent shows by a ring when the microphone really listens. The keyboard's own movement and iOS's
// picker are checked in the iPhone simulator (see the spec's Nachweis).

only('phone');
test.use({
  viewport: { width: 390, height: 844 },
  screen: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
});

/** `listening` of Markthalle hell, the theme of the e2e runs (packages/ui/src/themes/markthalle.ts). */
const LISTENING = 'rgb(176, 92, 0)';

const PDF = { name: 'a.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') };

async function openAgent(page: Page): Promise<Locator> {
  await fakeAgent(page);
  await open(page, '/ki-agent');
  const input = tid(page, 'agent-input');
  await expect(input).toBeVisible();
  return input;
}

/** The colour of the frame around the agent's text (the nearest ancestor with a border). */
const ring = (input: Locator) =>
  input.evaluate((node) => {
    for (let frame = node.parentElement; frame; frame = frame.parentElement) {
      const style = getComputedStyle(frame);
      if (style.borderTopWidth !== '0px') return style.borderTopColor;
    }
    return 'none';
  });

/** Counts the blurs of the field from now on. */
async function blurs(input: Locator) {
  const seen = await input.evaluateHandle((node) => {
    const count = { value: 0 };
    node.addEventListener('blur', () => (count.value += 1));
    return count;
  });
  return () => seen.evaluate((count) => count.value);
}

test('AC-067: "+" with the cursor in the field keeps it there while the picker is open and after', async ({
  page,
}) => {
  const input = await openAgent(page);
  await input.tap();
  await expect(input).toBeFocused();
  const blurred = await blurs(input);
  const chooser = page.waitForEvent('filechooser');
  await tid(page, 'agent-attach').tap();
  // Spec 0101, REQ-001: "+" opens a menu; its first line is the picker.
  await tid(page, 'agent-attach-files').tap();
  const picker = await chooser;
  await expect(input).toBeFocused();
  await picker.setFiles(PDF);
  await expect(page.locator('[data-testid^="agent-attachment-"]').first()).toBeVisible();
  await expect(input).toBeFocused();
  expect(await blurred()).toBe(0);
});

test('AC-068: "+" without the cursor in the field never puts it there', async ({ page }) => {
  const input = await openAgent(page);
  // A new chat gives its field the cursor (spec 0117, REQ-012); this case starts without it.
  await expect(input).toBeFocused();
  await input.blur();
  await expect(input).not.toBeFocused();
  const chooser = page.waitForEvent('filechooser');
  await tid(page, 'agent-attach').tap();
  await tid(page, 'agent-attach-files').tap();
  const picker = await chooser;
  await expect(input).not.toBeFocused();
  await picker.setFiles(PDF);
  await expect(page.locator('[data-testid^="agent-attachment-"]').first()).toBeVisible();
  await expect(input).not.toBeFocused();
  // A second file: the field stays without the cursor.
  const again = page.waitForEvent('filechooser');
  await tid(page, 'agent-attach').tap();
  await tid(page, 'agent-attach-files').tap();
  await (await again).setFiles({ ...PDF, name: 'b.pdf' });
  await expect(
    page.locator('[data-testid^="agent-attachment-"][data-testid$="-remove"]'),
  ).toHaveCount(2);
  await expect(input).not.toBeFocused();
});

test('AC-070, AC-071: the ring comes when the microphone really listens and goes with it', async ({
  page,
}) => {
  // The device's recognition waits with the microphone: the dictation is still starting.
  const speech = await fakeDeviceSpeech(page, {
    holdAudio: true,
    transcript: 'Zwei Rezepte mit Linsen',
  });
  const input = await openAgent(page);
  // Without the cursor (spec 0117, REQ-012 gives a new chat one): its ring is the calm one.
  await expect(input).toBeFocused();
  await input.blur();
  const calm = await ring(input);
  expect(calm).not.toBe(LISTENING);
  await tid(page, 'agent-input-mic').tap();
  await expect(tid(page, 'agent-input-mic')).toHaveAttribute('aria-disabled', 'true');
  expect(await ring(input)).not.toBe(LISTENING);
  await speech.audio();
  await expect(tid(page, 'agent-input-mic')).toHaveAccessibleName('Diktat beenden');
  await expect.poll(() => ring(input)).toBe(LISTENING);
  await tid(page, 'agent-input-mic').tap();
  await expect(input).toHaveValue('Zwei Rezepte mit Linsen');
  await expect.poll(() => ring(input)).not.toBe(LISTENING);
});
