import {
  generateImagesAsync,
  preparePhoto,
  setRecipePhoto,
  useArticlesById,
} from '@housekeeping/api';
import {
  defaultImagePrompt,
  mainIngredientNames,
  recipeImageContext,
  type Article,
  type Id,
  type Recipe,
} from '@housekeeping/core';
import { toast } from '@housekeeping/ui';
import { useSyncExternalStore } from 'react';

import { errorMessage } from '@/features/shell/error-message';

import { IMAGE_FAILED } from './make-image-button';

// Spec 0075, REQ-031: a recipe without a photo among the agent's cards gets its AI image with one
// tap, saved at once as its photo; spec 0082, REQ-005: on the placeholder of the recipe page too.
// The prompt is the one the recipe's photo window starts with (title and main ingredients) and its
// context (title, ingredients, description), which ai-image turns into the image prompt. The recipes being made are kept here, not in a card, so a card that
// mounts again (gallery ↔ list) still pulses and nothing is made twice.

const making = new Set<Id>();
const listeners = new Set<() => void>();

function setMaking(id: Id, on: boolean): void {
  if (on) making.add(id);
  else making.delete(id);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

async function generate(recipe: Recipe, articlesById: Record<Id, Article>): Promise<Blob> {
  const prompt = defaultImagePrompt(recipe.title, mainIngredientNames(recipe, articlesById));
  const { images } = await generateImagesAsync({
    prompt: prompt.slice(0, 1000),
    styles: [],
    count: 1,
    context: recipeImageContext(recipe, articlesById),
  });
  const [image] = images;
  if (!image) throw new Error('no image');
  return preparePhoto(image);
}

async function makeImage(
  recipe: Recipe,
  articlesById: Record<Id, Article>,
  keep: ((photo: Blob) => void) | undefined,
): Promise<void> {
  if (making.has(recipe.id)) return;
  setMaking(recipe.id, true);
  try {
    let photo: Blob;
    try {
      photo = await generate(recipe, articlesById);
    } catch {
      toast.show({ message: IMAGE_FAILED });
      return;
    }
    if (keep) {
      keep(photo);
      return;
    }
    try {
      await setRecipePhoto(recipe.id, photo);
    } catch (error) {
      toast.show({ message: errorMessage(error) });
    }
  } finally {
    setMaking(recipe.id, false);
  }
}

/**
 * The image button of a recipe card: undefined unless it is a recipe without a photo (the
 * `has_photo` of `list_recipes`: neither sample nor own photo), or while its image is made.
 */
export function useRecipeImageMaker(
  recipe: Recipe | undefined,
  options: {
    /**
     * Spec 0082, REQ-005: a recipe that exists only as a draft keeps the image for "Speichern"
     * like a chosen photo (spec 0071, REQ-006) instead of saving it now.
     */
    keep?: (photo: Blob) => void;
  } = {},
): { making: boolean; make: () => void } | undefined {
  const articlesById = useArticlesById();
  const busy = useSyncExternalStore(subscribe, () => (recipe ? making.has(recipe.id) : false));
  if (!recipe || recipe.kind !== 'recipe' || recipe.photo || recipe.photoPath) return undefined;
  return { making: busy, make: () => void makeImage(recipe, articlesById, options.keep) };
}
