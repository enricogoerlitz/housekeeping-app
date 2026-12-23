import { visitCommentCount } from './place-deletion';
import type { CollectionRecipe, Id, ISODate, ItemComment, MealPlanEntry, Recipe } from './types';

// What deleting a recipe does to the meal plan (spec 0008, E3). The server's delete_recipe applies
// the same rules in one transaction; the device uses this to show the deletion at once.

export interface RecipeDeletionEffect {
  /** Entries of the recipe up to and including today, now free text; everything else kept. */
  converted: MealPlanEntry[];
  /**
   * Entries of the recipe on a later day or without a day (vorgemerkt), and leftovers without a
   * recipe of their own that point to a removed entry (also leftovers of those).
   */
  removedIds: Id[];
  /** Rows "Enthaltenes Rezept" of the deleted collection or recipe (spec 0009, E11). */
  removedCollectionRecipeIds: Id[];
  /** How many collections the deleted recipe is taken out of; 0 for a collection. */
  collections: number;
}

/**
 * Entries of the recipe up to and including `today` (the device's date; today counts as history)
 * become free text: kind "text", no recipe, no variant split, and as text the title, for
 * leftovers "Reste von <Titel>". Eaters, guests, portions, cook and "nicht gekocht" stay. Entries
 * on a later day and those without a day are removed, and with them leftovers that name no recipe
 * and point to a removed entry, on any day and also leftovers of those: without dish and recipe
 * they would mean nothing (meal_plan_entries_kind_complete). Other entries are not touched.
 */
export function recipeDeletionEffect(
  entries: readonly MealPlanEntry[],
  recipe: Pick<Recipe, 'id' | 'title'>,
  today: ISODate,
  collectionRecipes: readonly CollectionRecipe[],
): RecipeDeletionEffect {
  const converted: MealPlanEntry[] = [];
  const removedIds: Id[] = [];
  for (const entry of entries) {
    if (entry.recipeId !== recipe.id) continue;
    if (entry.date === null || entry.date > today) {
      removedIds.push(entry.id);
      continue;
    }
    converted.push({
      ...entry,
      kind: 'text',
      recipeId: undefined,
      variants: [],
      text: entry.kind === 'leftovers' ? `Reste von ${recipe.title}` : recipe.title,
    });
  }
  const removed = new Set(removedIds);
  for (let index = 0; index < removedIds.length; index++) {
    const source = removedIds[index];
    for (const entry of entries) {
      if (
        entry.kind === 'leftovers' &&
        entry.recipeId === undefined &&
        entry.leftoversOfEntryId === source &&
        !removed.has(entry.id)
      ) {
        removed.add(entry.id);
        removedIds.push(entry.id);
      }
    }
  }
  const rows = collectionRecipes.filter(
    (row) => row.collectionId === recipe.id || row.recipeId === recipe.id,
  );
  const collections = new Set(
    rows.filter((row) => row.recipeId === recipe.id).map((row) => row.collectionId),
  );
  return {
    converted,
    removedIds,
    removedCollectionRecipeIds: rows.map((row) => row.id),
    collections: collections.size,
  };
}

/**
 * The notice after deleting a recipe, a collection, a restaurant or an activity (spec 0023,
 * REQ-012; spec 0024, REQ-010), before "Rückgängig": "Lasagne gelöscht", then the planned entries
 * that go ("· 1 geplanter Eintrag entfällt", "· 2 geplante Einträge entfallen": later days, noted
 * ones and leftovers depending on them), then for a recipe in collections "· auch aus 2 Sammlungen
 * entfernt" (spec 0009, AC-033); between them the ingredients taken off the list ("· 3 Zutaten von der
 * Liste genommen", spec 0023, Decision 15). Parts at 0 are left out.
 */
export function deletedNotice(
  title: string,
  counts: { entries?: number; ingredients?: number; collections?: number },
): string {
  const parts = [`${title} gelöscht`];
  const entries = counts.entries ?? 0;
  if (entries === 1) parts.push('1 geplanter Eintrag entfällt');
  else if (entries > 1) parts.push(`${entries} geplante Einträge entfallen`);
  const ingredients = counts.ingredients ?? 0;
  if (ingredients > 0) parts.push(`${zutaten(ingredients)} von der Liste genommen`);
  const collections = counts.collections ?? 0;
  if (collections > 0) {
    parts.push(
      `auch aus ${collections === 1 ? '1 Sammlung' : `${collections} Sammlungen`} entfernt`,
    );
  }
  return parts.join(' · ');
}

const zutaten = (count: number) => (count === 1 ? '1 Zutat' : `${count} Zutaten`);

/**
 * The question before deleting a recipe or collection whose entries that go have ingredients on
 * the list (spec 0023, Decision 15): "Für 2 geplante Einträge stehen 3 Zutaten auf der
 * Einkaufsliste."
 */
export function deletionListQuestion(counts: { entries: number; ingredients: number }): string {
  const entries =
    counts.entries === 1 ? '1 geplanten Eintrag' : `${counts.entries} geplante Einträge`;
  const verb = counts.ingredients === 1 ? 'steht' : 'stehen';
  return `Für ${entries} ${verb} ${zutaten(counts.ingredients)} auf der Einkaufsliste.`;
}

/**
 * Spec 0215, REQ-013 (L14-03): what the question before deleting a recipe says it does: "1
 * geplanter Eintrag entfällt. 2 Einträge bis heute bleiben als Text im Kalender. 1 Bewertung und 1
 * Kommentar werden gelöscht." Parts at 0 are left out; undefined when nothing else changes.
 */
export function recipeDeletionQuestion(counts: {
  removed: number;
  kept: number;
  ratings: number;
  comments: number;
}): string | undefined {
  const { removed, kept, ratings, comments } = counts;
  const lost = [
    ratings > 0 ? (ratings === 1 ? '1 Bewertung' : `${ratings} Bewertungen`) : undefined,
    comments > 0 ? (comments === 1 ? '1 Kommentar' : `${comments} Kommentare`) : undefined,
  ].filter((part): part is string => part !== undefined);
  const sentences = [
    removed === 1 ? '1 geplanter Eintrag entfällt.' : undefined,
    removed > 1 ? `${removed} geplante Einträge entfallen.` : undefined,
    kept === 1 ? '1 Eintrag bis heute bleibt als Text im Kalender.' : undefined,
    kept > 1 ? `${kept} Einträge bis heute bleiben als Text im Kalender.` : undefined,
    lost.length > 0
      ? `${lost.join(' und ')} ${ratings + comments === 1 ? 'wird' : 'werden'} gelöscht.`
      : undefined,
  ].filter(Boolean);
  return sentences.length > 0 ? sentences.join(' ') : undefined;
}

/** What `recipeDeletionQuestion` names, counted for one recipe (spec 0215, REQ-013). */
export function recipeDeletionCounts(input: {
  recipe: Pick<Recipe, 'id' | 'title' | 'ratings'>;
  entries: readonly MealPlanEntry[];
  today: ISODate;
  collectionRecipes: readonly CollectionRecipe[];
  comments: readonly ItemComment[];
}): { removed: number; kept: number; ratings: number; comments: number } {
  const effect = recipeDeletionEffect(
    input.entries,
    input.recipe,
    input.today,
    input.collectionRecipes,
  );
  return {
    removed: effect.removedIds.length,
    kept: effect.converted.length,
    ratings: Object.keys(input.recipe.ratings).length,
    // Spec 0218, REQ-004 (L15-07): the comments of its visits go with their stars.
    comments:
      input.comments.filter((comment) => comment.recipeId === input.recipe.id).length +
      visitCommentCount(input.entries.filter((entry) => entry.recipeId === input.recipe.id)),
  };
}
