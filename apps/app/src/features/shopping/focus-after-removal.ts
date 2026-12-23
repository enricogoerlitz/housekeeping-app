/**
 * After a row disappears from a list (Spec 0194, REQ-001, Y11-01): the index, in the list without
 * it, of the row that gets the keyboard focus - the next row (it slides into the place), else the
 * one before. `undefined`: no row is left.
 */
export function rowToFocusAfterRemoval(index: number, lengthBefore: number): number | undefined {
  if (index < lengthBefore - 1) return index;
  return index > 0 ? index - 1 : undefined;
}

/**
 * Spec 0220, REQ-003 (Y15-01): a row moved to another place of the page („doch da“, „Ein
 * andermal“, „doch heute“, „wieder offen“). The focus stays where the person works: on the row
 * that slides into its place, else the one before; the last row of its place takes the focus
 * along. `ids` are the rows of the place it left, itself included.
 */
export function rowToFocusAfterMove(ids: readonly string[], id: string): string {
  const index = ids.indexOf(id);
  if (index < 0) return id;
  const at = rowToFocusAfterRemoval(index, ids.length);
  return at === undefined ? id : (ids.filter((other) => other !== id)[at] ?? id);
}
