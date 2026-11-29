// Spec 0071, REQ-004: further own photos of a recipe besides its cover — adding (upload, then
// add_recipe_photo), removing (remove_recipe_photo, then the file goes), making one the cover
// (set_recipe_cover), and the photos going with a deleted recipe — against the in-memory server.
import { describe, expect, it } from 'vitest';

import { H, withBackend } from './backend-test-helpers';
import { deleteRecipe, discardRecipePhoto } from './commands-recipes';
import { setRecipePhoto, thumbPath } from './photos-remote';
import {
  addRecipePhoto,
  makeRecipeCover,
  RECIPE_PHOTOS_FULL_MESSAGE,
  removeRecipeExtraPhoto,
} from './recipe-photos';
import { NADJA } from './seed/demo';
import { getData, OfflineError } from './store';
import { TransportError } from './transport';

const fx = withBackend();
const RECIPE = 'rec-lasagne';
const jpeg = (fill = 1) =>
  new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), new Uint8Array(512).fill(fill)], {
    type: 'image/jpeg',
  });
const recipe = () => getData().recipes.find((entry) => entry.id === RECIPE);
const PATH = new RegExp(`^${H}/recipes/${RECIPE}/[0-9a-f-]{36}\\.jpg$`);

async function added(fill = 1): Promise<string> {
  const done = addRecipePhoto(RECIPE, jpeg(fill));
  await fx.settle();
  await done;
  const photos = recipe()?.photos ?? [];
  const path = photos[photos.length - 1];
  if (!path) throw new Error('no photo');
  return path;
}

describe('Weiteres Foto (spec 0071, REQ-004)', () => {
  it('REQ-004: the photo is uploaded into the recipe folder and appended; Nadja sees it after her pull', async () => {
    await fx.startEnrico();
    const first = await added(1);
    const second = await added(2);
    expect(first).toMatch(PATH);
    expect(recipe()?.photos).toEqual([first, second]);
    expect(fx.calls.map((call) => call.fn)).toEqual([
      'uploadMedia',
      'addRecipePhoto',
      'uploadMedia',
      'addRecipePhoto',
    ]);
    const nadja = await fx.startNadja();
    expect(fx.nadjaData(nadja).recipes.find((entry) => entry.id === RECIPE)?.photos).toEqual([
      first,
      second,
    ]);
  });

  it('REQ-004: a refusal deletes the uploaded file again and leaves the list as it was', async () => {
    await fx.startEnrico();
    fx.server.failNext('add_recipe_photo', new TransportError('permanent', '23514', 400));
    // Caught at once: the refusal comes while the timers run.
    const done = addRecipePhoto(RECIPE, jpeg()).then(
      () => undefined,
      (error: unknown) => error,
    );
    await fx.settle();
    expect(await done).toBeInstanceOf(Error);
    const uploaded = String(fx.calls.find((call) => call.fn === 'uploadMedia')?.args[0]);
    expect(fx.server.media(uploaded)).toBeUndefined();
    expect(recipe()?.photos).toEqual([]);
  });

  it('REQ-004: offline nothing is uploaded', async () => {
    await fx.startEnrico();
    fx.environment.setOnline(false);
    await expect(addRecipePhoto(RECIPE, jpeg())).rejects.toBeInstanceOf(OfflineError);
    expect(fx.calls).toEqual([]);
  });

  it('REQ-004: with ten photos an eleventh is refused before anything is uploaded', async () => {
    await fx.startEnrico();
    for (let n = 0; n < 10; n += 1) await added(n);
    fx.clearCalls();
    await expect(addRecipePhoto(RECIPE, jpeg())).rejects.toThrow(RECIPE_PHOTOS_FULL_MESSAGE);
    expect(fx.calls).toEqual([]);
  });
});

describe('Foto entfernen und Als Titelbild (spec 0071, REQ-004)', () => {
  it('REQ-004: removing takes it out of the list, then deletes the file and its preview', async () => {
    await fx.startEnrico();
    const first = await added(1);
    const second = await added(2);
    fx.clearCalls();
    const done = removeRecipeExtraPhoto(RECIPE, first);
    await fx.settle();
    await done;
    expect(recipe()?.photos).toEqual([second]);
    expect(fx.calls.map((call) => call.fn)).toEqual(['removeRecipePhoto', 'removeMedia']);
    expect(fx.calls[1]?.args).toEqual([[first, thumbPath(first)]]);
    expect(fx.server.media(first)).toBeUndefined();
  });

  it('REQ-004: removing what another device removed already deletes no file', async () => {
    await fx.startEnrico();
    const first = await added(1);
    await fx.server.transport(NADJA).removeRecipePhoto(H, RECIPE, first);
    fx.clearCalls();
    const done = removeRecipeExtraPhoto(RECIPE, first);
    await fx.settle();
    await done;
    expect(fx.calls.map((call) => call.fn)).toEqual(['removeRecipePhoto']);
  });

  it('REQ-004: "Als Titelbild" swaps the photo with the cover; no file is deleted', async () => {
    await fx.startEnrico();
    const first = await added(1);
    const cover = recipe()?.photoPath;
    fx.clearCalls();
    const done = makeRecipeCover(RECIPE, first);
    await fx.settle();
    await done;
    expect(recipe()?.photoPath).toBe(first);
    expect(recipe()?.photos).toEqual(cover ? [cover] : []);
    expect(fx.calls.map((call) => call.fn)).toEqual(['setRecipeCover']);
  });

  it('security check 0071: a device that did not see "Als Titelbild" changes the cover and deletes no photo still listed', async () => {
    await fx.startEnrico();
    const doneCover = setRecipePhoto(RECIPE, jpeg(7));
    await fx.settle();
    await doneCover;
    const cover = recipe()?.photoPath;
    const extra = await added(8);
    if (!cover) throw new Error('no cover');
    // Nadja's device: the further photo becomes the cover, the old cover goes into the list.
    await fx.server.transport(NADJA).setRecipeCover(H, RECIPE, extra);
    // Enrico's device has not pulled yet and still shows `cover` as the cover.
    expect(recipe()?.photoPath).toBe(cover);
    const done = setRecipePhoto(RECIPE, jpeg(9));
    await fx.settle();
    await done;
    expect(fx.server.media(cover)).toBeDefined();
    expect(recipe()?.photos).toContain(cover);
  });

  it('Risiken: a foreign household cannot change the list (not_member)', async () => {
    await fx.startEnrico();
    const foreign = fx.server.transport('00000000-0000-4000-8000-0000000000ff');
    await expect(
      foreign.addRecipePhoto(H, RECIPE, `${H}/recipes/${RECIPE}/x.jpg`),
    ).rejects.toThrow();
  });
});

describe('with a deleted recipe (spec 0071, REQ-004)', () => {
  it('REQ-004: after the deletion went through the further photos are deleted too', async () => {
    await fx.startEnrico();
    const first = await added(1);
    const deletion = deleteRecipe(RECIPE);
    if (!deletion) throw new Error('no deletion');
    await fx.settle();
    fx.clearCalls();
    await discardRecipePhoto(deletion);
    const removed = fx.calls
      .filter((call) => call.fn === 'removeMedia')
      .flatMap((call) => call.args[0] as string[]);
    expect(removed).toContain(first);
  });
});
