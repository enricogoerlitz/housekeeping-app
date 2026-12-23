import { describe, expect, it, vi } from 'vitest';

import { createSwipeGlide, easedPath, pathKeyframes, springPath } from './swipe-glide';

// Spec 0236: after the finger let go the content glides on by a compositor animation, which goes on
// at the display's rate while the page's frames come only 30 times a second (Low Power Mode).

describe('springPath (spec 0236, REQ-001)', () => {
  it('AC-001: starts where the finger let go, with its speed, and ends on its place', () => {
    // 0.7 px/ms to the left, as a finger does.
    const path = springPath(-200, -400, -700);
    expect(path.at(0)).toBe(-200);
    expect((path.at(1) - path.at(0)) / 1).toBeCloseTo(-0.77, 1);
    expect(path.at(path.duration)).toBe(-400);
    expect(Math.abs(path.at(300) + 400)).toBeLessThan(1);
  });

  it('AC-001: never goes past its place, also thrown hard', () => {
    const path = springPath(-380, -400, -6000);
    for (let ms = 0; ms <= path.duration; ms += 4) expect(path.at(ms)).toBeGreaterThanOrEqual(-400);
  });

  it('AC-001: a speed away from the place does not carry it off first', () => {
    expect(springPath(-40, 0, -900).at(16)).toBeGreaterThan(-40);
  });
});

describe('pathKeyframes (spec 0236, REQ-001)', () => {
  it('AC-001: samples the way evenly and ends exactly on the place', () => {
    const path = easedPath(0, -400, 160, (t) => t);
    const frames = pathKeyframes(path, (place) => ({ transform: `translateX(${place}px)` }));
    expect(frames).toHaveLength(11);
    expect(frames[5]).toEqual({ transform: 'translateX(-200px)' });
    expect(frames.at(-1)).toEqual({ transform: 'translateX(-400px)' });
  });
});

/** A page whose frames the test draws. */
function page() {
  let time = 1000;
  let frame: ((now: number) => void) | undefined;
  const animation = { startTime: 0 as number | null, cancel: vi.fn() };
  const animate = vi.fn((_frames: Keyframe[], _options: KeyframeAnimationOptions) => animation);
  const places: number[] = [];
  const done = vi.fn();
  let later: (() => void) | undefined;
  const glide = createSwipeGlide((place) => places.push(place), {
    frame: (next) => {
      frame = next;
      return () => {
        frame = undefined;
      };
    },
    painted: (next) => {
      later = next;
      return () => {
        later = undefined;
      };
    },
    now: () => time,
  });
  return {
    animation,
    animate,
    places,
    done,
    glide,
    node: { animate } as unknown as HTMLElement,
    draw: (ms: number) => {
      time += ms;
      const now = frame;
      frame = undefined;
      now?.(time);
    },
    wait: (ms: number) => {
      time += ms;
    },
    waiting: () => frame !== undefined,
    /** The frame is on the screen: what waited for it runs. */
    paint: () => {
      const run = later;
      later = undefined;
      run?.();
    },
  };
}
const slide = (place: number) => ({ transform: `translateX(${place}px)` });

describe('createSwipeGlide (spec 0236, REQ-001, REQ-002)', () => {
  it('AC-001: animates from the moment of the release and keeps the value on the same clock', () => {
    const p = page();
    const path = easedPath(0, -100, 100, (t) => t);
    p.glide.run(path, [{ node: () => p.node, style: slide }], p.done);
    expect(p.animate).toHaveBeenCalledTimes(1);
    expect(p.animation.startTime).toBe(1000);
    // One page frame in 33 ms: no time is held back, unlike a frame-driven glide.
    p.draw(33);
    expect(p.places.at(-1)).toBeCloseTo(-33);
    p.draw(33);
    expect(p.places.at(-1)).toBeCloseTo(-66);
    expect(p.done).not.toHaveBeenCalled();
    p.draw(40);
    expect(p.places.at(-1)).toBe(-100);
    expect(p.animation.cancel).toHaveBeenCalledTimes(1);
    expect(p.done).toHaveBeenCalledTimes(1);
  });

  it('AC-002: a finger catches it where it is drawn, not where the last page frame put it', () => {
    const p = page();
    p.glide.run(
      easedPath(0, -100, 100, (t) => t),
      [{ node: () => p.node, style: slide }],
      p.done,
    );
    p.draw(33);
    p.wait(20);
    p.glide.stop();
    expect(p.places.at(-1)).toBeCloseTo(-53);
    expect(p.animation.cancel).toHaveBeenCalledTimes(1);
    expect(p.waiting()).toBe(false);
    p.glide.stop();
    expect(p.places).toHaveLength(2);
    expect(p.done).not.toHaveBeenCalled();
  });

  it('AC-001: without Web Animations the page draws it by its frames', () => {
    const p = page();
    p.glide.run(
      easedPath(0, 10, 10, (t) => t),
      [{ node: () => null, style: slide }],
      p.done,
    );
    p.draw(20);
    expect(p.places).toEqual([10]);
    expect(p.done).toHaveBeenCalledTimes(1);
  });

  it('AC-002: a new glide replaces the one before', () => {
    const p = page();
    const part = { node: () => p.node, style: slide };
    p.glide.run(
      easedPath(0, -100, 100, (t) => t),
      [part],
      p.done,
    );
    p.wait(50);
    const next = vi.fn();
    p.glide.run(
      easedPath(-50, 0, 10, (t) => t),
      [part],
      next,
    );
    p.draw(20);
    expect(p.done).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    expect(p.places.at(-1)).toBe(0);
  });

  it('AC-004: the work that comes with a release waits until the glide is on the screen', () => {
    const p = page();
    const begun = vi.fn();
    const part = { node: () => p.node, style: slide };
    p.glide.run(
      easedPath(0, -100, 100, (t) => t),
      [part],
      p.done,
      begun,
    );
    p.draw(16);
    expect(begun).not.toHaveBeenCalled();
    p.paint();
    expect(begun).toHaveBeenCalledTimes(1);
    p.draw(200);
    expect(begun).toHaveBeenCalledTimes(1);
  });

  it('AC-004: a new tab reported before that work ran gets it first, once', () => {
    const p = page();
    const begun = vi.fn();
    p.glide.begin();
    p.glide.run(
      easedPath(0, -100, 100, (t) => t),
      [],
      p.done,
      begun,
    );
    // The page stood still: its first frame is already almost at the end.
    p.draw(99);
    p.glide.begin();
    expect(begun).toHaveBeenCalledTimes(1);
    p.glide.stop();
    p.paint();
    expect(begun).toHaveBeenCalledTimes(1);
  });

  it('AC-004: a finger or the end that comes first still finds that work done', () => {
    const p = page();
    const order: string[] = [];
    const part = { node: () => p.node, style: slide };
    const path = easedPath(0, -100, 100, (t) => t);
    p.glide.run(path, [part], p.done, () => order.push('begun'));
    p.glide.stop();
    expect(order).toEqual(['begun']);
    p.glide.run(
      path,
      [part],
      () => order.push('done'),
      () => order.push('begun again'),
    );
    p.draw(500);
    p.paint();
    expect(order).toEqual(['begun', 'begun again', 'done']);
  });
});
