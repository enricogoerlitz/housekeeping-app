import { describe, expect, it, vi } from 'vitest';

import { glideClamped } from './clamp-glide';

// Spec 0091, round 2 (N-17): a window growing as the keyboard goes cuts its scroll position (the
// browser clamps it), which threw its list down by ~270 pt in one frame. The content glides there.

function area(scrollTop: number) {
  const animate = vi.fn(() => ({ pause: vi.fn(), play: vi.fn(), playState: 'running' }));
  const content = { animate };
  const node = { scrollTop, firstElementChild: content };
  return { node: node as unknown as HTMLElement, animate };
}

describe('glideClamped', () => {
  it('AC-029 (N-17): content the browser moved down by clamping glides there from where it was', () => {
    const { node, animate } = area(30);
    glideClamped(node, 300, false);
    const [frames, timing] = animate.mock.calls[0] as unknown as [
      Keyframe[],
      KeyframeAnimationOptions,
    ];
    expect(frames).toEqual([{ transform: 'translateY(-270px)' }, { transform: 'translateY(0px)' }]);
    expect(timing.duration).toBe(250);
  });

  it('nothing clamped, nothing glides; reduced motion stands at once', () => {
    const still = area(300);
    glideClamped(still.node, 300, false);
    expect(still.animate).not.toHaveBeenCalled();
    const reduced = area(30);
    glideClamped(reduced.node, 300, true);
    expect(reduced.animate).not.toHaveBeenCalled();
  });
});
