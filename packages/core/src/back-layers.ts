// Spec 0190: the browser's Back closes the top layer first (a window, menu, question or the edit
// mode of a page), like Escape or ✕, and only then leaves the page (A11-01, D11-01). Each layer
// without an address of its own gets an entry in the browser history: a copy of its page's entry,
// told apart from it only by the browser's key and index (Navigation API). These are the decisions
// about those entries; the app connects them to the browser in `url-state.ts`.

export interface LayerEntry {
  /** The browser's key of the entry. */
  key: string;
  /** Its place in the browser history. */
  index: number;
  /**
   * The layer it belongs to; none once that layer closed while a page stood over its entry, so the
   * entry could not be left at once: a Back from it then passes on to the page below.
   */
  layer: number | undefined;
}

/**
 * The layer entry a Back left: the top one, when the browser went from it to an entry below. A
 * Back from another entry (a page opened over a layer) belongs to the router, a Forward too.
 */
export function layerLeftByBack(
  entries: readonly LayerEntry[],
  fromKey: string | undefined,
  toIndex: number,
): LayerEntry | undefined {
  const top = entries[entries.length - 1];
  return top && top.key === fromKey && toIndex < top.index ? top : undefined;
}

/** The entries after the browser dropped those at and after `index` (a push there). */
export function withoutEntriesFrom(
  entries: readonly LayerEntry[],
  index: number,
): readonly LayerEntry[] {
  return entries.some((one) => one.index >= index)
    ? entries.filter((one) => one.index < index)
    : entries;
}

/** The entries with `entry` pushed: it takes the place of every entry at or after its index. */
export function withLayerEntry(entries: readonly LayerEntry[], entry: LayerEntry): LayerEntry[] {
  return [...withoutEntriesFrom(entries, entry.index), entry];
}

/**
 * How many entries of the app's layers and windows (their history indexes) an in-app Back passes
 * before its own step (AC-005): those stacked without a gap from the current entry down, and above
 * `above` (a window's own entry, for its ✕). "‹" and leaving a deleted entry then go where they
 * mean in one step, instead of only closing a question left over the page.
 */
export function entriesToPass(
  indexes: readonly number[],
  current: number,
  above = Number.NEGATIVE_INFINITY,
): number {
  const own = new Set(indexes);
  let count = 0;
  while (current - count > above && own.has(current - count)) count += 1;
  return count;
}
