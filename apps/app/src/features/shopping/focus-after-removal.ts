/**
 * After a row disappears from a list (Spec 0194, REQ-001, Y11-01): the index, in the list without
 * it, of the row that gets the keyboard focus - the next row (it slides into the place), else the
 * one before. `undefined`: no row is left.
 */
export function rowToFocusAfterRemoval(index: number, lengthBefore: number): number | undefined {
  if (index < lengthBefore - 1) return index;
  return index > 0 ? index - 1 : undefined;
}
