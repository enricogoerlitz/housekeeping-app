import type { ChartDomain, TrendPoint } from './trend-line-layout';

// The charts of „Fortschritt“ (spec 0137, Entscheidung 12): several lines on one axis, and bars per
// week with one bar per person side by side.

/**
 * The smallest and largest x and y over all lines; undefined without a point. Spec 0138: the y of
 * goal lines (`extraY`) widens the axis, so the goal is in the picture.
 */
export function chartDomain(
  series: readonly (readonly TrendPoint[])[],
  extraY: readonly number[] = [],
): ChartDomain | undefined {
  const points = series.flat();
  if (points.length === 0) return undefined;
  const xs = points.map((point) => point.x);
  const ys = [...points.map((point) => point.y), ...extraY];
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  };
}

/** Spec 0138, REQ-013: the height of a goal line, the highest value on top. */
export function goalLineY(
  value: number,
  box: { height: number; inset: number },
  domain: ChartDomain,
): number {
  const inner = box.height - 2 * box.inset;
  if (domain.maxY === domain.minY) return box.inset + inner / 2;
  return box.height - (box.inset + ((value - domain.minY) / (domain.maxY - domain.minY)) * inner);
}

export interface PlacedSegment {
  key: string;
  /** Share of the bar's width, 0…1. */
  start: number;
  width: number;
}

/**
 * Spec 0138, REQ-010: the parts of a goal's bar side by side as shares of the target; beyond the
 * target the bar is full and the parts keep their proportion. Empty parts are left out.
 */
export function goalBarSegments(
  segments: readonly { key: string; value: number }[],
  max: number,
): PlacedSegment[] {
  const total = segments.reduce((sum, segment) => sum + Math.max(0, segment.value), 0);
  if (max <= 0 || total <= 0) return [];
  const scale = 1 / Math.max(max, total);
  const placed: PlacedSegment[] = [];
  let start = 0;
  for (const segment of segments) {
    if (segment.value <= 0) continue;
    const width = Math.round(segment.value * scale * 1e6) / 1e6;
    placed.push({ key: segment.key, start: Math.round(start * 1e6) / 1e6, width });
    start += width;
  }
  return placed;
}

/** The top of a bar axis: 1, 2, 2.5 or 5 times a power of ten, at least the value. */
export function niceMax(value: number): number {
  if (value <= 0) return 0;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find((factor) => factor * power >= value) ?? 10;
  return step * power;
}

/**
 * The labels of a bar axis from the top: max, middle, 0 (spec 0201, REQ-012). A middle that reads
 * like the top or the bottom (0,5 rounded to „1“) stays empty, so no number stands twice.
 */
export function axisLabels(
  max: number,
  format: (value: number) => string,
): [top: string, middle: string, bottom: string] {
  if (max <= 0) return ['', '', '0'];
  const top = format(max);
  const middle = format(max / 2);
  return [top, middle === top || middle === format(0) ? '' : middle, '0'];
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
