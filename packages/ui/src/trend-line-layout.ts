// Where the points of a TrendLine sit (spec 0133, REQ-004): x is time, left to right; y the value,
// the highest on top. `inset` keeps the dots inside the drawing. A range of zero (one day, one
// value) sits in the middle.

export interface TrendPoint {
  x: number;
  y: number;
}

export function trendLinePoints(
  points: readonly TrendPoint[],
  box: { width: number; height: number; inset: number },
): TrendPoint[] {
  if (points.length === 0) return [];
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const [minX, maxX, minY, maxY] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...ys),
    Math.max(...ys),
  ];
  const innerWidth = box.width - 2 * box.inset;
  const innerHeight = box.height - 2 * box.inset;
  const place = (value: number, min: number, max: number, size: number) =>
    max === min ? box.inset + size / 2 : box.inset + ((value - min) / (max - min)) * size;
  return points.map((point) => ({
    x: place(point.x, minX, maxX, innerWidth),
    y: box.height - place(point.y, minY, maxY, innerHeight),
  }));
}
