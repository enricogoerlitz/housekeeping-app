// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';

import { installMarginWheel } from './margin-wheel';
import { registerTopScroller } from './scroll-top';

describe('installMarginWheel (spec 0074, AC-006)', () => {
  let stop: (() => void) | undefined;
  afterEach(() => {
    stop?.();
    document.body.innerHTML = '';
  });

  function page() {
    const list = document.createElement('div');
    const margin = document.createElement('div');
    document.body.append(margin, list);
    Object.defineProperty(list, 'getClientRects', { value: () => [{}] });
    const unregister = registerTopScroller({ node: () => list, toTop: () => undefined });
    return { list, margin, unregister };
  }

  it('AC-006: the wheel over the free margin scrolls the shown list', () => {
    const { list, margin, unregister } = page();
    stop = installMarginWheel();
    margin.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true }));
    expect(list.scrollTop).toBe(120);
    unregister();
  });

  it('AC-006: over the list itself or another scroll area the browser scrolls as before', () => {
    const { list, unregister } = page();
    stop = installMarginWheel();
    const row = document.createElement('div');
    list.append(row);
    row.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true }));
    expect(list.scrollTop).toBe(0);
    unregister();
  });

  it('spec 0101, AC-013: the wheel in an open window or on its scrim never scrolls the page behind', () => {
    const { list, unregister } = page();
    stop = installMarginWheel();
    const modal = document.createElement('div');
    modal.setAttribute('aria-modal', 'true');
    const scrim = document.createElement('div');
    const dialog = document.createElement('div');
    modal.append(scrim, dialog);
    document.body.append(modal);
    scrim.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true }));
    dialog.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, deltaX: 40, bubbles: true }));
    expect(list.scrollTop).toBe(0);
    unregister();
  });
});
