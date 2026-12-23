/**
 * "Ist alle" on an ingredient puts it on the shopping list. Named by that action, so it reads
 * right for plurals too ("Gehackte Tomaten ist alle", Spec 0194, REQ-010, Y11-16).
 */
export function ingredientEmptyLabel(name: string): string {
  return `${name}: alle, auf die Einkaufsliste setzen`;
}
