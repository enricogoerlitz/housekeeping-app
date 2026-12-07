/** How many chips a filter group shows besides the chosen ones before "Mehr anzeigen" (spec 0095). */
export const CHIP_LIMIT = 20;

export interface ShownChips<T> {
  /** The chips to show, in this order. */
  shown: T[];
  /** How many stay behind "Mehr anzeigen (n)"; 0 when unfolded. */
  hidden: number;
  /** Whether the group has the button at all ("Mehr anzeigen" or "Weniger anzeigen"). */
  collapsible: boolean;
}

/**
 * The chips of a long filter group (spec 0095, REQ-005): beyond `limit` values that are not
 * chosen, the chosen ones stand in front and only the first `limit` others follow, in their order
 * (most used first); unfolded, all others follow. A group within the limit stays as it is.
 */
export function shownChips<T>(
  values: readonly T[],
  isChosen: (value: T) => boolean,
  expanded: boolean,
  limit: number = CHIP_LIMIT,
): ShownChips<T> {
  const chosen = values.filter(isChosen);
  const others = values.filter((value) => !isChosen(value));
  if (others.length <= limit) return { shown: [...values], hidden: 0, collapsible: false };
  if (expanded) return { shown: [...chosen, ...others], hidden: 0, collapsible: true };
  return {
    shown: [...chosen, ...others.slice(0, limit)],
    hidden: others.length - limit,
    collapsible: true,
  };
}
