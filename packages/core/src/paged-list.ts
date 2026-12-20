/** A long list shows this many rows at first and this many more per "Mehr anzeigen" (spec 0162). */
export const PAGE_STEP = 5;

/** The rows of a list after `taps` of "Mehr anzeigen", and whether more are left behind it. */
export function pagedList<T>(
  items: readonly T[],
  taps: number,
  step: number = PAGE_STEP,
): { shown: T[]; hasMore: boolean } {
  const count = step * (taps + 1);
  return { shown: items.slice(0, count), hasMore: items.length > count };
}
