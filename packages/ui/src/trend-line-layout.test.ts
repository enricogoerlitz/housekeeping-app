import { describe, expect, it } from 'vitest';

import { trendLinePoints } from './trend-line-layout';

// Spec 0133, REQ-004 (AC-015, AC-016): where the points of the weight line sit.

describe('trendLinePoints', () => {
  it('AC-015: the time runs left to right, the highest value is on top', () => {
    const points = trendLinePoints(
      [
        { x: 0, y: 83 },
        { x: 35, y: 82.4 },
        { x: 65, y: 81.9 },
      ],
      { width: 200, height: 100, inset: 10 },
    );
    expect(points[0]).toEqual({ x: 10, y: 10 });
    expect(points[2]).toEqual({ x: 190, y: 90 });
    expect(points[1]?.x).toBeCloseTo(10 + (180 * 35) / 65);
    expect(points[1]?.y).toBeCloseTo(10 + (80 * 0.6) / 1.1);
  });

  it('the same value everywhere and the same day: a flat line in the middle', () => {
    const points = trendLinePoints(
      [
        { x: 5, y: 80 },
        { x: 5, y: 80 },
      ],
      { width: 100, height: 60, inset: 0 },
    );
    expect(points).toEqual([
      { x: 50, y: 30 },
      { x: 50, y: 30 },
    ]);
  });

  it('AC-016: one or no point is no line', () => {
    expect(trendLinePoints([], { width: 100, height: 60, inset: 0 })).toEqual([]);
    expect(trendLinePoints([{ x: 1, y: 2 }], { width: 100, height: 60, inset: 0 })).toEqual([
      { x: 50, y: 30 },
    ]);
  });
});
