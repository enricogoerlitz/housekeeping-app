import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { holdRenderTree } from './render-tree-hold';

const holds = () => document.body.querySelectorAll('[data-render-tree-hold]');

function page(elements: number): void {
  document.body.innerHTML = '';
  for (let index = 0; index < elements; index++)
    document.body.appendChild(document.createElement('span'));
}

describe('the page left by the iOS edge swipe stays in the render tree a moment (spec 0082, REQ-004)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
  });
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('AC-009: holds one box for each element of the page left, out of sight, touch and screen readers', () => {
    page(40);
    holdRenderTree(document);
    const [hold] = holds();
    expect(holds()).toHaveLength(1);
    expect(hold?.children).toHaveLength(40);
    expect(hold?.getAttribute('aria-hidden')).toBe('true');
    expect(hold?.hasAttribute('inert')).toBe(true);
    const style = (hold as HTMLElement).style;
    expect(style.visibility).toBe('hidden');
    expect(style.pointerEvents).toBe('none');
    expect(style.position).toBe('fixed');
    expect(style.width).toBe('0px');
    expect(style.height).toBe('0px');
  });

  it('AC-009: lets the boxes go once the browser has drawn the page shown twice', () => {
    page(10);
    holdRenderTree(document);
    vi.advanceTimersToNextFrame();
    expect(holds()).toHaveLength(1);
    vi.advanceTimersToNextFrame();
    expect(holds()).toHaveLength(0);
    expect(document.body.children).toHaveLength(10);
  });
});
