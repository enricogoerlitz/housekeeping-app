import { describe, expect, it } from 'vitest';

import {
  canAddRecipePhoto,
  RECIPE_PHOTO_LIMIT,
  withCover,
  withoutRecipePhoto,
  withRecipePhoto,
} from './recipe-photos';
import { galleryItems } from './recipe-video';
import type { RecipeVideo } from './types';

const p = (n: number) => `h/recipes/r/${n}.jpg`;
const v1: RecipeVideo = { path: 'h/recipes/r/1.mp4' };

describe('the further photos of a recipe (spec 0071, REQ-004)', () => {
  it('REQ-004: the gallery shows the cover, then the further photos, then the videos', () => {
    expect(galleryItems({ videos: [v1], photos: [p(1), p(2)] }, true)).toEqual([
      { kind: 'photo', key: 'photo' },
      { kind: 'extra', key: p(1), path: p(1), index: 0 },
      { kind: 'extra', key: p(2), path: p(2), index: 1 },
      { kind: 'video', key: v1.path, video: v1, index: 0 },
    ]);
  });

  it('REQ-004: without a cover the further photos still show, after the cover’s placeholder', () => {
    expect(galleryItems({ videos: [], photos: [p(1)] }, false)).toEqual([
      { kind: 'photo', key: 'photo' },
      { kind: 'extra', key: p(1), path: p(1), index: 0 },
    ]);
  });

  it('REQ-004: adding appends once, never the cover, at most ten', () => {
    expect(withRecipePhoto({ photos: [p(1)], photoPath: p(9) }, p(2))).toEqual([p(1), p(2)]);
    expect(withRecipePhoto({ photos: [p(1)], photoPath: p(9) }, p(1))).toEqual([p(1)]);
    expect(withRecipePhoto({ photos: [], photoPath: p(9) }, p(9))).toEqual([]);
    const full = Array.from({ length: RECIPE_PHOTO_LIMIT }, (_, n) => p(n));
    expect(withRecipePhoto({ photos: full }, p(99))).toEqual(full);
    expect(canAddRecipePhoto({ kind: 'recipe', photos: full })).toBe(false);
    expect(canAddRecipePhoto({ kind: 'recipe', photos: [] })).toBe(true);
    expect(canAddRecipePhoto({ kind: 'collection', photos: [] })).toBe(false);
  });

  it('REQ-004: removing keeps the others in order', () => {
    expect(withoutRecipePhoto([p(1), p(2), p(3)], p(2))).toEqual([p(1), p(3)]);
    expect(withoutRecipePhoto([p(1)], p(7))).toEqual([p(1)]);
  });

  it('REQ-004: "Als Titelbild" swaps the photo with the cover, in its place', () => {
    expect(withCover({ photos: [p(1), p(2)], photoPath: p(9) }, p(2))).toEqual({
      photoPath: p(2),
      photos: [p(1), p(9)],
    });
    expect(withCover({ photos: [p(1), p(2)] }, p(1))).toEqual({ photoPath: p(1), photos: [p(2)] });
    expect(withCover({ photos: [p(1)], photoPath: p(9) }, p(7))).toEqual({
      photoPath: p(9),
      photos: [p(1)],
    });
  });
});
