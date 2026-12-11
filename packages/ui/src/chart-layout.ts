import type { ChartDomain, TrendPoint } from './trend-line-layout';

// The charts of „Fortschritt“ (spec 0137, Entscheidung 12): several lines on one axis, and bars per
// week with one bar per person side by side.

/** The smallest and largest x and y over all lines; undefined without a point. */
export function chartDomain(series: readonly (readonly TrendPoint[])[]): ChartDomain | undefined {
  const points = series.flat();
  if (points.length === 0) return undefined;
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  };
}

/** The top of a bar axis: 1, 2, 2.5 or 5 times a power of ten, at least the value. */
export function niceMax(value: number): number {
  if (value <= 0) return 0;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find((factor) => factor * power >= value) ?? 10;
  return step * power;
}

/** The week labels a narrow axis keeps: at most about `most`, always the first and the last. */
export function tickedLabels(labels: readonly string[], most = 8): string[] {
  const every = Math.max(1, Math.ceil(labels.length / most));
  return labels.map((label, index) =>
    index % every === 0 || index === labels.length - 1 ? label : '',
  );
}

export interface PlacedBar {
  series: number;
  week: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** `values[series][week]`: a group per week, its bars side by side, zero at the bottom. */
export function weekBarsLayout(
  values: readonly (readonly number[])[],
  box: { width: number; height: number; max: number },
): PlacedBar[] {
  const weeks = Math.max(0, ...values.map((row) => row.length));
  if (weeks === 0) return [];
  const slot = box.width / weeks;
  const groupGap = Math.min(12, slot * 0.25);
  const barGap = values.length > 1 ? Math.min(3, slot * 0.05) : 0;
  const barWidth = Math.max(1, (slot - groupGap - barGap * (values.length - 1)) / values.length);
  const bars: PlacedBar[] = [];
  values.forEach((row, series) => {
    for (let week = 0; week < weeks; week += 1) {
      const value = row[week] ?? 0;
      const height = box.max > 0 ? Math.max(0, (value / box.max) * box.height) : 0;
      bars.push({
        series,
        week,
        x: week * slot + groupGap / 2 + series * (barWidth + barGap),
        y: box.height - height,
        width: barWidth,
        height,
      });
    }
  });
  return bars;
}
