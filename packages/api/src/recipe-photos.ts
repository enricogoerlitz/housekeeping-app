// Further own photos of a recipe besides its cover (spec 0071, REQ-004). "Weiteres Foto" uploads
// the prepared JPEG (with its preview) into the recipe's folder, then add_recipe_photo appends it;
// a refusal deletes the file again. "Entfernen" takes it out of the list with remove_recipe_photo,
// then deletes the file. "Als Titelbild" swaps it with the cover (set_recipe_cover). Online only.
import {
  canAddRecipePhoto,
  withCover,
  withoutRecipePhoto,
  withRecipePhoto,
  type Id,
  type Recipe,
} from '@housekeeping/core';

import { WRITE_REJECTED_MESSAGE } from './backend';
import { removeQuietly, uploadPhoto } from './photos-remote';
import { commitConfirmed, getData, getState, isOffline, OfflineError, updateData } from './store';
import { TransportError } from './transport';

export const RECIPE_PHOTOS_FULL_MESSAGE = 'Ein Rezept hat höchstens 10 weitere Fotos';
const NOT_FOUND = 'Rezept nicht gefunden';

function recipeOf(recipeId: Id): Recipe {
  const recipe = getData().recipes.find((candidate) => candidate.id === recipeId);
  if (!recipe) throw new Error(NOT_FOUND);
  return recipe;
}

function patchRecipe(recipeId: Id, change: (recipe: Recipe) => Partial<Recipe>): void {
  updateData((data) => ({
    ...data,
    recipes: data.recipes.map((recipe) =>
      recipe.id === recipeId ? { ...recipe, ...change(recipe) } : recipe,
    ),
  }));
}

/** False from the server: the change did not happen (another device was faster). */
const refused = () => new TransportError('permanent', 'not_changed');

/**
 * "Weiteres Foto": uploads `photo` (a JPEG from preparePhoto) and appends it to the recipe's
 * further photos. OfflineError offline; RECIPE_PHOTOS_FULL_MESSAGE with ten; German photo
 * messages from the upload; WRITE_REJECTED_MESSAGE when the server refused (the file is gone again).
 */
export async function addRecipePhoto(recipeId: Id, photo: Blob): Promise<void> {
  if (isOffline()) throw new OfflineError();
  const recipe = recipeOf(recipeId);
  if (!canAddRecipePhoto(recipe)) throw new Error(RECIPE_PHOTOS_FULL_MESSAGE);
  const householdId = getState().activeHouseholdId;
  const path = await uploadPhoto(householdId, 'recipes', recipeId, photo);
  try {
    await commitConfirmed(
      {
        path: 'rpc',
        send: async (transport) => {
          if (!(await transport.addRecipePhoto(householdId, recipeId, path))) throw refused();
        },
      },
      () => patchRecipe(recipeId, (current) => ({ photos: withRecipePhoto(current, path) })),
    );
  } catch (error) {
    await removeQuietly(path);
    throw error instanceof OfflineError ? error : new Error(WRITE_REJECTED_MESSAGE);
  }
}

/** "Entfernen": takes the photo out of the list, then deletes its file (and preview). */
export async function removeRecipeExtraPhoto(recipeId: Id, path: string): Promise<void> {
  if (isOffline()) throw new OfflineError();
  recipeOf(recipeId);
  const householdId = getState().activeHouseholdId;
  const outcome = { removed: false };
  await commitConfirmed(
    {
      path: 'rpc',
      send: async (transport) => {
        outcome.removed = await transport.removeRecipePhoto(householdId, recipeId, path);
      },
    },
    () =>
      patchRecipe(recipeId, (current) => ({ photos: withoutRecipePhoto(current.photos, path) })),
  );
  // Nothing deleted when another device took it out first: its file is that device's to delete.
  if (outcome.removed) await removeQuietly(path);
}

/** "Als Titelbild": the photo becomes the cover, the old cover takes its place in the list. */
export async function makeRecipeCover(recipeId: Id, path: string): Promise<void> {
  if (isOffline()) throw new OfflineError();
  recipeOf(recipeId);
  const householdId = getState().activeHouseholdId;
  await commitConfirmed(
    {
      path: 'rpc',
      send: async (transport) => {
        if (!(await transport.setRecipeCover(householdId, recipeId, path))) throw refused();
      },
    },
    () => patchRecipe(recipeId, (current) => withCover(current, path)),
  );
}
