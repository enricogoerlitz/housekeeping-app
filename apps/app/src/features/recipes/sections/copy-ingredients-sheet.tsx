import { useArticlesById, useRecipes } from '@housekeeping/api';
import {
  copyIngredientsFrom,
  searchRecipes,
  servingsLabel,
  sortRecipes,
  storedVariants,
  type IngredientsDraft,
  type PortionState,
  type Recipe,
} from '@housekeeping/core';
import { List, ListRow, Sheet, Stack, Text, TextField } from '@housekeeping/ui';
import { useState } from 'react';

import { PortionFields } from '@/features/meal-plan/plan-fields';
import { ingredientCountLabel } from '@/features/recipes/ingredient-group-tree';
import { variantSplit } from '@/features/shopping/list-picker';

import { newRowKey } from './ingredient-handover';

/**
 * "Aus Rezept übernehmen" in the edit mode (spec 0037, REQ-003): a recipe chosen here gives its
 * ingredients as copies into a group named like it, with its own groups below (spec 0077,
 * REQ-004), scaled to the portions of this page
 * (AC-010, AC-011); a recipe without ingredients says so (AC-012). One with variants asks first how
 * many portions of each, with the counters of "Auf die Liste" (spec 0077, AC-011 to AC-014). Nothing is saved before
 * "Speichern" of the page.
 */
export function CopyIngredientsSheet(props: {
  draft: IngredientsDraft;
  /** The portions of the page as edited. */
  servings: number;
  onApply: (draft: IngredientsDraft) => void;
  onClose: () => void;
}) {
  const recipes = useRecipes();
  const articlesById = useArticlesById();
  const [query, setQuery] = useState('');
  const [problem, setProblem] = useState<string | undefined>();
  const [split, setSplit] = useState<{ recipe: Recipe; state: PortionState }>();
  const own = recipes.filter((recipe) => recipe.kind === 'recipe');
  const hits = query.trim() ? searchRecipes(query, own, articlesById) : sortRecipes(own, 'title');

  const choose = (recipe: Recipe) => {
    const state = variantSplit(recipe, props.servings);
    if (state && recipe.ingredients.length > 0) setSplit({ recipe, state });
    else copy(recipe);
  };
  const copy = (recipe: Recipe, state?: PortionState) => {
    const copied = copyIngredientsFrom(
      props.draft,
      recipe,
      props.servings,
      newRowKey,
      state && storedVariants(state),
    );
    if ('problem' in copied) {
      setProblem(copied.problem);
      return;
    }
    props.onApply(copied.draft);
  };

  if (split) {
    return (
      <Sheet
        visible
        size="m"
        title={split.recipe.title}
        onClose={props.onClose}
        testID="copy-ingredients-sheet"
        actions={{
          cancel: {
            label: 'Zurück',
            onPress: () => setSplit(undefined),
            testID: 'copy-ingredients-back',
          },
          primary: {
            label: 'Übernehmen',
            icon: 'check',
            disabled: split.state.portions === 0,
            hint: split.state.portions === 0 ? 'Wähle mindestens eine Portion' : undefined,
            onPress: () => copy(split.recipe, split.state),
            testID: 'copy-ingredients-apply',
          },
        }}
      >
        <Stack gap={12}>
          <PortionFields
            recipe={split.recipe}
            state={split.state}
            onChange={(state) => setSplit({ ...split, state })}
            misfits={[]}
            testID="copy-ingredients"
          />
          <Text variant="small" color="muted">
            Gemeinsame Zutaten kommen einmal für alle Portionen. Bei mehreren Varianten bekommt jede
            eine Untergruppe.
          </Text>
        </Stack>
      </Sheet>
    );
  }

  return (
    // Searching and choosing: the large window, so its height stays while the hits change.
    <Sheet
      visible
      size="l"
      title="Aus Rezept übernehmen"
      onClose={props.onClose}
      testID="copy-ingredients-sheet"
    >
      <Stack gap={12}>
        <Text variant="small" color="muted">
          {`Die Zutaten kommen als Kopie in eine Gruppe mit dem Namen des Rezepts, seine Gruppen darunter, umgerechnet auf ${servingsLabel(props.servings)}.`}
        </Text>
        <TextField
          accessibilityLabel="Rezept suchen"
          placeholder="Rezept suchen"
          value={query}
          onChangeText={(text) => {
            setQuery(text);
            setProblem(undefined);
          }}
          autoFocus
          round
          testID="copy-ingredients-search"
        />
        {problem ? (
          <Text variant="small" color="warn" testID="copy-ingredients-problem">
            {problem}
          </Text>
        ) : null}
        {hits.length === 0 ? (
          <Text color="muted">Kein Rezept gefunden.</Text>
        ) : (
          <List>
            {hits.map((recipe) => (
              <ListRow
                key={recipe.id}
                title={recipe.title}
                subtitle={`${ingredientCountLabel(recipe.ingredients.length)} · ${servingsLabel(recipe.servings)}`}
                onPress={() => choose(recipe)}
                testID={`copy-ingredients-hit-${recipe.id}`}
              />
            ))}
          </List>
        )}
      </Stack>
    </Sheet>
  );
}
