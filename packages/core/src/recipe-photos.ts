import type { Recipe } from './types';

// The further own photos of a recipe besides its cover (spec 0071, REQ-004): the order they were
// added, each once, never the cover, at most ten (the database checks the same,
// recipes_photos_valid). Written only through the server functions add_recipe_photo,
// remove_recipe_photo and set_recipe_cover; these give the same result locally.

export const RECIPE_PHOTO_LIMIT = 10;

/** "Weiteres Foto" is offered: a recipe (not a collection) with room left. */
export function canAddRecipePhoto(recipe: Pick<Recipe, 'kind' | 'photos'>): boolean {
  return recipe.kind === 'recipe' && recipe.photos.length < RECIPE_PHOTO_LIMIT;
}

/** The list with `path` appended; unchanged when it is there, is the cover, or the list is full. */
export function withRecipePhoto(
  recipe: Pick<Recipe, 'photos' | 'photoPath'>,
  path: string,
): string[] {
  const { photos } = recipe;
  if (photos.includes(path) || recipe.photoPath === path || photos.length >= RECIPE_PHOTO_LIMIT) {
    return [...photos];
  }
  return [...photos, path];
}

/** The list without `path`, the rest in order. */
export function withoutRecipePhoto(photos: readonly string[], path: string): string[] {
  return photos.filter((photo) => photo !== path);
}

/**
 * "Als Titelbild": `path` of the list becomes the cover and the old cover takes its place (or it
 * just leaves the list without a cover). Unchanged when `path` is not in the list.
 */
export function withCover(
  recipe: Pick<Recipe, 'photos' | 'photoPath'>,
  path: string,
): { photoPath?: string; photos: string[] } {
  const { photos, photoPath } = recipe;
  if (!photos.includes(path)) return { ...(photoPath ? { photoPath } : {}), photos: [...photos] };
  const next = photoPath
    ? photos.map((photo) => (photo === path ? photoPath : photo))
    : withoutRecipePhoto(photos, path);
  return { photoPath: path, photos: next };
}
