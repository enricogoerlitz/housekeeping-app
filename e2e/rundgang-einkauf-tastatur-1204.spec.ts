import type { Locator } from '@playwright/test';

import { expect, only, open, test, tid } from './helpers';

// Spec 0025, Nachtrag 04.12.2026 (AC-066): the add field of "Liste" and "Einkaufen" floats at the
// bottom like the agent's, so it rides up and down with the iPhone keyboard (`useKeyboardGlide`,
// spec 0075 REQ-022) instead of jumping ahead of it. The movement itself is checked in the iPhone
// simulator (see the spec's Nachweis); here: the bar floats, and the page still ends above it.

only('phone');
test.use({
  viewport: { width: 390, height: 844 },
  screen: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
});

/**
 * Where the bar around the field lies over the page: the bottom of its nearest ancestor placed
 * absolutely, or "docked" when that is the whole page (the bar then sits below the page).
 */
const floatsAt = (input: Locator) =>
  input.evaluate((node) => {
    for (let box = node.parentElement; box; box = box.parentElement) {
      const style = getComputedStyle(box);
      if (style.position !== 'absolute') continue;
      return box.getBoundingClientRect().height < window.innerHeight / 2 ? style.bottom : 'docked';
    }
    return 'docked';
  });

test('AC-066: the field of Liste floats at the bottom and rides with the keyboard', async ({
  page,
}) => {
  await open(page, '/liste');
  const input = tid(page, 'smart-input');
  await expect(input).toBeVisible();
  expect(await floatsAt(input)).toBe('0px');
});

test('AC-066: "+ Posten hinzufügen" in Einkaufen floats at the bottom and rides with the keyboard', async ({
  page,
}) => {
  await open(page, '/einkaufen');
  const input = tid(page, 'shopping-add-input');
  await expect(input).toBeVisible();
  expect(await floatsAt(input)).toBe('0px');
});
