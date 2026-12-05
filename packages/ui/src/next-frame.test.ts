import { afterEach, describe, expect, it, vi } from 'vitest';

import { startNextFrame } from './next-frame';

// Spec 0091, round 2 (N-12): a glide started while the page is busy right after a tap is held at
// its start until the next frame drawn, instead of having run most of its time unseen.

function fakeAnimation() {
  const animation = {
    playState: 'running' as AnimationPlayState,
    pause: vi.fn(() => {
      animation.playState = 'paused';
    }),
    play: vi.fn(() => {
      animation.playState = 'running';
    }),
  };
  return animation;
}

describe('startNextFrame', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  /** A frame every 16 ms, on fake timers (the logic tests run without a browser). */
  const frames = () => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => setTimeout(callback, 16));
  };

  it('AC-023 (N-12): holds the glide at its start and plays it with the next frame', () => {
    frames();
    const animation = fakeAnimation();
    startNextFrame(animation as unknown as Animation);
    expect(animation.pause).toHaveBeenCalled();
    expect(animation.play).not.toHaveBeenCalled();
    vi.advanceTimersByTime(20);
    expect(animation.play).toHaveBeenCalledTimes(1);
  });

  it('a glide cancelled meanwhile is not started again', () => {
    frames();
    const animation = fakeAnimation();
    startNextFrame(animation as unknown as Animation);
    animation.playState = 'idle';
    vi.advanceTimersByTime(20);
    expect(animation.play).not.toHaveBeenCalled();
  });
});
