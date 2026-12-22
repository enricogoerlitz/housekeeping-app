import { describe, expect, it } from 'vitest';

import {
  axisLabels,
  chartDomain,
  goalBarSegments,
  goalLineY,
  niceMax,
  tickedLabels,
  weekBarsLayout,
} from './chart-layout';
import { trendLinePoints } from './trend-line-layout';

// Spec 0137 (Entscheidung 12): where the lines of several people and the bars per week sit.

describe('chartDomain', () => {
  it('AC-030: two lines share one axis', () => {
    const domain = chartDomain([
      [
        { x: 0, y: 72.5 },
        { x: 10, y: 80 },
      ],
      [
        { x: 5, y: 45 },
        { x: 12, y: 50 },
      ],
    ]);
    expect(domain).toEqual({ minX: 0, maxX: 12, minY: 45, maxY: 80 });
    const placed = trendLinePoints(
      [{ x: 5, y: 45 }],
      { width: 120, height: 100, inset: 0 },
      domain,
    );
    // Nadja's first point: left half, at the bottom.
    expect(placed[0]).toEqual({ x: 50, y: 100 });
  });

  it('no points: no domain', () => {
    expect(chartDomain([[], []])).toBeUndefined();
  });
});

describe('weekBarsLayout', () => {
  it('AC-032: a group per week, a bar per person, the highest reaches the top', () => {
    const bars = weekBarsLayout(
      [
        [0, 140],
        [30, 70],
      ],
      { width: 200, height: 100, max: 140 },
    );
    expect(bars).toHaveLength(4);
    const tallest = bars.find((bar) => bar.series === 0 && bar.week === 1)!;
    expect(tallest.y).toBe(0);
    expect(tallest.height).toBe(100);
    const half = bars.find((bar) => bar.series === 1 && bar.week === 1)!;
    expect(half.height).toBe(50);
    expect(half.x).toBeGreaterThan(tallest.x);
    // The second week starts right of the first.
    const first = bars.find((bar) => bar.series === 1 && bar.week === 0)!;
    expect(first.x + first.width).toBeLessThan(tallest.x);
    // Zero is no bar.
    expect(bars.find((bar) => bar.series === 0 && bar.week === 0)!.height).toBe(0);
  });

  it('all zero: no bar is taller than nothing', () => {
    const bars = weekBarsLayout([[0, 0]], { width: 100, height: 50, max: 0 });
    expect(bars.every((bar) => bar.height === 0)).toBe(true);
  });
});

describe('niceMax and tickedLabels', () => {
  it('rounds the top of the axis up to 1, 2, 2,5 or 5 times a power of ten', () => {
    expect(niceMax(0)).toBe(0);
    expect(niceMax(7)).toBe(10);
    expect(niceMax(140)).toBe(200);
    expect(niceMax(230)).toBe(250);
    expect(niceMax(2100)).toBe(2500);
    expect(niceMax(3)).toBe(5);
    expect(niceMax(1)).toBe(1);
  });

  it('labels at most eight weeks, always the last', () => {
    expect(tickedLabels(['a', 'b', 'c'])).toEqual(['a', 'b', 'c']);
    const many = Array.from({ length: 26 }, (_, index) => String(index));
    const shown = tickedLabels(many);
    expect(shown.filter(Boolean).length).toBeLessThanOrEqual(9);
    expect(shown[25]).toBe('25');
    expect(shown[0]).toBe('0');
  });
});

describe('axisLabels (spec 0201, REQ-012)', () => {
  const count = (value: number) => String(Math.round(value));
  it('AC-030: at most one training a week labels „1“ and „0“, no second „1“', () => {
    expect(axisLabels(1, count)).toEqual(['1', '', '0']);
  });

  it('a middle that differs stays', () => {
    expect(axisLabels(4, count)).toEqual(['4', '2', '0']);
    expect(axisLabels(1, (value) => String(value).replace('.', ','))).toEqual(['1', '0,5', '0']);
  });

  it('no values: no labels but the zero', () => {
    expect(axisLabels(0, count)).toEqual(['', '', '0']);
  });
});

// Spec 0138: the goal line in the chart of an exercise and the bar of a goal.
describe('goal line (REQ-013)', () => {
  it('AC-036: the axis reaches the goal, and the line sits at its value', () => {
    const domain = chartDomain(
      [
        [
          { x: 0, y: 70 },
          { x: 10, y: 80 },
        ],
      ],
      [90],
    );
    expect(domain).toEqual({ minX: 0, maxX: 10, minY: 70, maxY: 90 });
    expect(goalLineY(90, { height: 100, inset: 0 }, domain!)).toBe(0);
    expect(goalLineY(80, { height: 100, inset: 0 }, domain!)).toBe(50);
  });

  it('a goal below the values lowers the axis', () => {
    expect(chartDomain([[{ x: 0, y: 70 }]], [60])?.minY).toBe(60);
  });
});

describe('goalBarSegments (REQ-010)', () => {
  it('AC-030: a part per person side by side, as shares of the target', () => {
    expect(
      goalBarSegments(
        [
          { key: 'enrico', value: 3 },
          { key: 'nadja', value: 2 },
        ],
        10,
      ),
    ).toEqual([
      { key: 'enrico', start: 0, width: 0.3 },
      { key: 'nadja', start: 0.3, width: 0.2 },
    ]);
  });

  it('beyond the target the bar is full and the parts keep their proportion', () => {
    expect(
      goalBarSegments(
        [
          { key: 'a', value: 6 },
          { key: 'b', value: 6 },
        ],
        10,
      ),
    ).toEqual([
      { key: 'a', start: 0, width: 0.5 },
      { key: 'b', start: 0.5, width: 0.5 },
    ]);
    expect(goalBarSegments([{ key: 'a', value: 0 }], 10)).toEqual([]);
    expect(goalBarSegments([{ key: 'a', value: 5 }], 0)).toEqual([]);
  });
});
