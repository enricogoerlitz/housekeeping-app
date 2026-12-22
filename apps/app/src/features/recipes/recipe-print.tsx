import type { Id, Recipe } from '@housekeeping/core';

// Spec 0197, REQ-009: only the web prints a page (recipe-print.web.tsx).

export function RecipePrint(_props: { recipe: Recipe; variantId?: Id; servings: number }) {
  return null;
}
