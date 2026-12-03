import { draftImageContext, newRecipe, type Id } from '@housekeeping/core';

import { createUnlessKnown } from '@/features/shell/known-entries';
import type { WebTake } from '@/features/web-search/web-search-panel';

import { handOverNewRecipe, rememberAskedTitle, startPhotoSuggestions } from './ai-draft';
import { useDraftInput } from './ai-fill';

/**
 * "Übernehmen" of a recipe found on the web, in "Neu" and in the AI Agent (spec 0049, AC-014;
 * spec 0069, REQ-005): it opens like an AI draft, with the page's photo and the page as its link;
 * nothing is saved before "Speichern". "Gibt es das schon?" is asked first (spec 0076, REQ-008).
 */
export function useTakeWebRecipe() {
  const draftInput = useDraftInput();
  return (
    taken: WebTake,
    options: {
      /** Chosen in "Neu"; it stays where the hit's photo is not taken. */
      photo?: Blob;
      onTaken: (recipeId: Id) => void;
      onOpenExisting: (recipeId: Id) => void;
    },
  ) => {
    const reply = taken.recipe;
    if (!reply) return;
    const input = draftInput(reply);
    const recipe = newRecipe({
      id: crypto.randomUUID(),
      kind: 'recipe',
      title: input.title ?? reply.draft.title,
      servings: reply.draft.servings,
      createdAt: new Date().toISOString(),
    });
    createUnlessKnown({
      kind: 'recipe',
      name: recipe.title,
      onCreate: () => {
        rememberAskedTitle(recipe.id, recipe.title);
        // REQ-010 (spec 0049): the photo chosen in the preview — the page's, three made by the AI
        // (with the wish or the title), or none (a photo chosen in "Neu" stays then).
        const pagePhoto = taken.photoChoice === 'source' ? taken.photo : options.photo;
        handOverNewRecipe(recipe, input, taken.photoChoice === 'ai' ? undefined : pagePhoto);
        if (taken.photoChoice === 'ai') {
          startPhotoSuggestions(recipe.id, {
            // Spec 0052: the raw wish (or the title) with what the photo is for.
            prompt: taken.imageWish ?? recipe.title,
            context: draftImageContext(reply.draft),
          });
        }
        options.onTaken(recipe.id);
      },
      onOpen: options.onOpenExisting,
    });
  };
}
