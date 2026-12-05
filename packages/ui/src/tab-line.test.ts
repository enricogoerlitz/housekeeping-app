import { describe, expect, it } from 'vitest';

import { tabLine } from './tab-line';

const SPOTS = [
  { x: 0, width: 60 },
  { x: 100, width: 80 },
  { x: 220, width: 40 },
];

describe('tabLine (spec 0089, REQ-004)', () => {
  it('AC-009: at a tab the line is the width of its word', () => {
    expect(tabLine(0, SPOTS)).toEqual({ x: 0, width: 60 });
    expect(tabLine(1, SPOTS)).toEqual({ x: 100, width: 80 });
    expect(tabLine(2, SPOTS)).toEqual({ x: 220, width: 40 });
  });

  it('with the finger half way it stretches between both tabs, the leading edge ahead', () => {
    const half = tabLine(0.5, SPOTS);
    // Left edge a quarter of the way, right edge three quarters.
    expect(half.x).toBe(25);
    expect(half.x + half.width).toBe(60 + 120 * 0.75);
    expect(half.width).toBeGreaterThan(80);
  });

  it('moves steadily: a little more finger is a little more line', () => {
    let previous = tabLine(0, SPOTS);
    for (let place = 0.1; place <= 2; place += 0.1) {
      const now = tabLine(place, SPOTS);
      expect(now.x).toBeGreaterThanOrEqual(previous.x - 1e-9);
      expect(now.x + now.width).toBeGreaterThanOrEqual(previous.x + previous.width - 1e-9);
      previous = now;
    }
  });

  it('past the first or last tab (rubber band) it stays there', () => {
    expect(tabLine(-0.2, SPOTS)).toEqual({ x: 0, width: 60 });
    expect(tabLine(2.3, SPOTS)).toEqual({ x: 220, width: 40 });
  });

  it('without measured tabs there is no line', () => {
    expect(tabLine(0, [])).toEqual({ x: 0, width: 0 });
  });
});
