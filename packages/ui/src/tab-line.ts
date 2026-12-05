// Where the underline of the view tabs stands (spec 0089, REQ-004). Pure, so it is tested in Node;
// the component feeds in the measured tabs and the swipe's place.

/** A measured tab: its left edge and width inside the row. */
export interface TabSpot {
  x: number;
  width: number;
}

/**
 * The line at `place`, a tab index that may lie between two tabs while a finger moves the
 * content (1.5: half way from the second to the third). Between two tabs the edge in front leads
 * and the one behind follows, so the line stretches on its way and is the width of the word at
 * each tab. Outside the tabs it stays at the first or last one.
 */
export function tabLine(place: number, spots: readonly TabSpot[]): TabSpot {
  'worklet';
  const last = spots.length - 1;
  if (last < 0) return { x: 0, width: 0 };
  const at = Math.min(Math.max(place, 0), last);
  const from = Math.floor(at);
  const to = Math.min(from + 1, last);
  const a = spots[from] as TabSpot;
  const b = spots[to] as TabSpot;
  const t = at - from;
  const left = a.x + (b.x - a.x) * t * t;
  const right = a.x + a.width + (b.x + b.width - a.x - a.width) * (1 - (1 - t) * (1 - t));
  return { x: left, width: Math.max(0, right - left) };
}
