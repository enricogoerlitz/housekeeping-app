// Spec 0187, AC-022 (C10-10): what a test leaves scheduled does not run after it. A list's idle
// callback (react-native-web's InteractionManager) fired after the teardown and failed with
// "window is not defined" (tab-swipe-area.test.tsx); the keyboard hand-over kept its 1.5 s timer
// and its hold on `HTMLElement.prototype.focus` into the next test.
import { describe, expect, it } from 'vitest';

import { openKeyboardNow } from './keyboard-proxy';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15';
const nativeFocus = HTMLElement.prototype.focus;
const ran = { idle: false };

describe('a test ends with nothing of its own still to run (spec 0187, C10-10)', () => {
  it('AC-022: an idle callback and a keyboard hand-over are still pending at the end', () => {
    // react-native-web's InteractionManager takes the window's idle callback when there is one.
    window.requestIdleCallback(() => {
      ran.idle = true;
    });
    const userAgent = Object.getOwnPropertyDescriptor(window.navigator, 'userAgent');
    Object.defineProperty(window.navigator, 'userAgent', { configurable: true, value: IPHONE });
    openKeyboardNow();
    if (userAgent) Object.defineProperty(window.navigator, 'userAgent', userAgent);
    else Reflect.deleteProperty(window.navigator, 'userAgent');
    expect(HTMLElement.prototype.focus).not.toBe(nativeFocus);
  });

  it('AC-022: the next test finds neither run nor held', async () => {
    // Real time on purpose (spec 0198, C11-05): what the last test left ran on the real clock, and
    // only real time shows it does not run. Load can only make this pass, never fail.
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(ran.idle).toBe(false);
    expect(HTMLElement.prototype.focus).toBe(nativeFocus);
  });
});
