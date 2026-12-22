// Spec 0187, AC-022 (C10-10): first of the component tests' setup, before react-native-web picks
// its idle callback. Without one in jsdom it falls back to a timer of its own that a test cannot
// cancel; a list's (InteractionManager) then ran after the teardown ("window is not defined").
import { afterEach } from 'vitest';

const pending = new Set<ReturnType<typeof setTimeout>>();

// Writable: `vi.useFakeTimers()` puts its own in place for a test.
Object.defineProperty(window, 'requestIdleCallback', {
  configurable: true,
  writable: true,
  value: (callback: IdleRequestCallback) => {
    const id = setTimeout(() => {
      pending.delete(id);
      callback({ didTimeout: false, timeRemaining: () => 50 });
    }, 1);
    pending.add(id);
    return id;
  },
});
Object.defineProperty(window, 'cancelIdleCallback', {
  configurable: true,
  writable: true,
  value: (id: ReturnType<typeof setTimeout>) => {
    pending.delete(id);
    clearTimeout(id);
  },
});

// Registered first, so it runs after `cleanup()` (hooks run in reverse): an unmount may ask too.
afterEach(() => {
  for (const id of pending) clearTimeout(id);
  pending.clear();
});
