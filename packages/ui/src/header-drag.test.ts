import { describe, expect, it } from 'vitest';

import { GLIDE_STOP, dragAxis, glide, releaseVelocity, rubberBand } from './header-drag';

describe('dragAxis (spec 0092, REQ-002)', () => {
  it('undecided within the slop, so a tap stays a tap', () => {
    expect(dragAxis(0, 0)).toBeUndefined();
    expect(dragAxis(3, -4)).toBeUndefined();
  });

  it('AC-004: mostly up or down is a scroll of the page', () => {
    expect(dragAxis(2, -12)).toBe('vertical');
    expect(dragAxis(-5, 9)).toBe('vertical');
  });

  it('mostly sideways stays with the day strip or the chips', () => {
    expect(dragAxis(-12, 4)).toBe('horizontal');
    expect(dragAxis(9, 9)).toBe('horizontal');
  });
});

describe('releaseVelocity (spec 0092, REQ-002)', () => {
  it('AC-005: the finger’s speed over its last moves, in px/ms', () => {
    const samples = [
      { t: 0, y: 400 },
      { t: 16, y: 380 },
      { t: 32, y: 350 },
      { t: 48, y: 310 },
    ];
    expect(releaseVelocity(samples, 50)).toBeCloseTo(-90 / 48, 5);
  });

  it('only the last 100 ms count', () => {
    const samples = [
      { t: 0, y: 900 },
      { t: 200, y: 400 },
      { t: 250, y: 350 },
    ];
    expect(releaseVelocity(samples, 252)).toBeCloseTo(-1, 5);
  });

  it('a finger that stood still before lifting throws nothing', () => {
    const samples = [
      { t: 0, y: 400 },
      { t: 16, y: 300 },
    ];
    expect(releaseVelocity(samples, 120)).toBe(0);
    expect(releaseVelocity([{ t: 0, y: 1 }], 5)).toBe(0);
  });
});

describe('glide (spec 0092, REQ-002)', () => {
  it('AC-005: slows as iOS does (0.998 per ms) and travels the integral of its speed', () => {
    const step = glide(2, 16);
    expect(step.velocity).toBeCloseTo(2 * 0.998 ** 16, 6);
    expect(step.distance).toBeGreaterThan(step.velocity * 16);
    expect(step.distance).toBeLessThan(2 * 16);
  });

  it('a throw of 2 px/ms carries about a screen and a half, then stops', () => {
    let velocity = 2;
    let travelled = 0;
    let frames = 0;
    while (Math.abs(velocity) >= GLIDE_STOP && frames < 1000) {
      const step = glide(velocity, 16);
      velocity = step.velocity;
      travelled += step.distance;
      frames += 1;
    }
    expect(travelled).toBeGreaterThan(900);
    expect(travelled).toBeLessThan(1000);
    expect(frames).toBeLessThan(200);
  });

  it('upwards the same, with the sign', () => {
    expect(glide(-1, 10).distance).toBeCloseTo(-glide(1, 10).distance, 9);
  });
});

describe('rubberBand (spec 0092, REQ-011)', () => {
  it('AC-021: pulled past the top the page follows less the further it goes, like iOS', () => {
    expect(rubberBand(0, 844)).toBe(0);
    const small = rubberBand(20, 844);
    const big = rubberBand(200, 844);
    expect(small).toBeGreaterThan(10);
    expect(small).toBeLessThan(20);
    expect(big).toBeLessThan(200 * 0.55);
    expect(big - rubberBand(180, 844)).toBeLessThan(small);
    expect(rubberBand(5000, 844)).toBeLessThan(844);
  });
});
