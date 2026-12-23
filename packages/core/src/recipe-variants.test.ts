import { describe, expect, it } from 'vitest';

import {
  chooseVariant,
  defaultVariantId,
  ingredientsForVariant,
  recipeInVariant,
  shownVariantId,
} from './recipe-variants';
import type { Recipe } from './types';
import { deriveRecipeDiet, recipeFitsPreference } from './diet';
import { articlesById, bolognese, mangoCurry } from './test-fixtures';

describe('recipe variants', () => {
  it('takes the variant marked as default, else the first, none without variants', () => {
    expect(defaultVariantId(mangoCurry)).toBe('v-tofu');
    const swapped = {
      ...mangoCurry,
      variants: mangoCurry.variants.map((variant) => ({
        ...variant,
        isDefault: variant.id === 'v-haehnchen',
      })),
    };
    expect(defaultVariantId(swapped)).toBe('v-haehnchen');
    const unmarked = {
      ...mangoCurry,
      variants: mangoCurry.variants.map((variant) => ({ ...variant, isDefault: false })),
    };
    expect(defaultVariantId(unmarked)).toBe('v-tofu');
    expect(defaultVariantId(bolognese)).toBeUndefined();
  });

  it('AC-020: "mit Hähnchen" lists Hähnchenbrust instead of Räuchertofu', () => {
    const names = ingredientsForVariant(mangoCurry, 'v-haehnchen').map((i) => i.articleId);
    expect(names).toContain('art-haehnchen');
    expect(names).not.toContain('art-tofu');
    expect(names).toContain('art-kokosmilch');
  });

  it('uses the default variant when none is given and all ingredients without variants', () => {
    const names = ingredientsForVariant(mangoCurry).map((i) => i.articleId);
    expect(names).toContain('art-tofu');
    expect(names).not.toContain('art-haehnchen');
    expect(ingredientsForVariant(bolognese)).toEqual(bolognese.ingredients);
  });

  describe('the variant shown on the recipe page (AC-033)', () => {
    const withGarnelen: Recipe = {
      ...mangoCurry,
      variants: [
        { id: 'v-tofu', name: 'mit Tofu', isDefault: false },
        { id: 'v-haehnchen', name: 'mit Hähnchen', isDefault: false },
        { id: 'v-garnelen', name: 'mit Garnelen', isDefault: true },
      ],
    };

    it('starts with the default variant and keeps a chosen one', () => {
      const choice = chooseVariant(mangoCurry);
      expect(shownVariantId(mangoCurry, choice)).toBe('v-tofu');
      const chosen = chooseVariant(mangoCurry, 'v-haehnchen');
      expect(shownVariantId(mangoCurry, chosen)).toBe('v-haehnchen');
      expect(shownVariantId({ ...mangoCurry, title: 'Curry' }, chosen)).toBe('v-haehnchen');
    });

    it('AC-033: after a new default ("Als Standard", "Fertig") the new default is preselected', () => {
      expect(shownVariantId(withGarnelen, chooseVariant(mangoCurry))).toBe('v-garnelen');
      expect(shownVariantId(withGarnelen, chooseVariant(mangoCurry, 'v-haehnchen'))).toBe(
        'v-garnelen',
      );
    });

    it('AC-033: when the chosen variant is removed, the default is shown', () => {
      const withoutHaehnchen: Recipe = {
        ...mangoCurry,
        variants: mangoCurry.variants.filter((variant) => variant.id !== 'v-haehnchen'),
      };
      expect(shownVariantId(withoutHaehnchen, chooseVariant(mangoCurry, 'v-haehnchen'))).toBe(
        'v-tofu',
      );
    });

    it('none without variants, also after the last one is removed', () => {
      expect(shownVariantId(bolognese, chooseVariant(bolognese))).toBeUndefined();
      expect(
        shownVariantId({ ...mangoCurry, variants: [] }, chooseVariant(mangoCurry, 'v-tofu')),
      ).toBeUndefined();
    });
  });
});

describe('recipeInVariant (spec 0210, AC-007, K13-06)', () => {
  it('AC-007: the named variant is the standard of the card, and its title names it', () => {
    const shown = recipeInVariant(mangoCurry, 'mit Hähnchen');
    expect(shown.title).toBe('Mango-Curry · mit Hähnchen');
    expect(defaultVariantId(shown)).toBe('v-haehnchen');
    expect(deriveRecipeDiet(shown, undefined, articlesById)).toBe('meat');
    expect(deriveRecipeDiet(mangoCurry, undefined, articlesById)).toBe('vegan');
  });

  it('AC-007: spelt otherwise it is found; the standard variant or an unknown one changes nothing', () => {
    expect(recipeInVariant(mangoCurry, 'MIT HAEHNCHEN').title).toBe('Mango-Curry · mit Hähnchen');
    expect(recipeInVariant(mangoCurry, 'mit Tofu')).toBe(mangoCurry);
    expect(recipeInVariant(mangoCurry, 'mit Lachs')).toBe(mangoCurry);
    expect(recipeInVariant(mangoCurry, undefined)).toBe(mangoCurry);
    expect(recipeInVariant(bolognese, 'vegan')).toBe(bolognese);
  });

  it('AC-024 (K14-05): a card in a variant is that variant only, so no „vegan möglich“ of another', () => {
    const shown = recipeInVariant(mangoCurry, 'mit Hähnchen');
    expect(shown.variants.map((variant) => variant.id)).toEqual(['v-haehnchen']);
    expect(recipeFitsPreference(shown, 'vegan', articlesById)).toBe(false);
    expect(recipeFitsPreference(shown, 'vegetarian', articlesById)).toBe(false);
    const ids = shown.ingredients.map((ingredient) => ingredient.articleId);
    expect(ids).toContain('art-haehnchen');
    expect(ids).not.toContain('art-tofu');
    expect(ids).toContain('art-kokosmilch');
    // The recipe of the household is untouched; the card opens it whole.
    expect(recipeFitsPreference(mangoCurry, 'vegan', articlesById)).toBe(true);
  });
});
