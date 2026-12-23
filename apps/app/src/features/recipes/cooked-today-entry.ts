/**
 * The entry "Heute gekocht eintragen" adds (spec 0056, REQ-008): today, in the Tageszeit and with
 * the eaters "Einplanen" opens with, the portions and variant cooked. Whoever finishes the cooking
 * mode cooked it (spec 0208, REQ-006, L13-06).
 */
export function cookedTodayEntry(input: {
  today: string;
  slotId: string;
  eaterIds: string[];
  recipeId: string;
  servings: number;
  variantId: string | undefined;
  cookId: string | undefined;
}) {
  return {
    date: input.today,
    slotId: input.slotId,
    kind: 'recipe' as const,
    recipeId: input.recipeId,
    eaterIds: input.eaterIds,
    guests: 0,
    portions: input.servings,
    variants: input.variantId
      ? [{ variantId: input.variantId, portions: input.servings }]
      : undefined,
    cookId: input.cookId,
  };
}
