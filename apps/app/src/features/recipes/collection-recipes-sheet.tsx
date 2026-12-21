import {
  addRecipesToCollection,
  createRecipe,
  OfflineError,
  useArticlesById,
  useCollectionRecipes,
  useRecipes,
} from '@housekeeping/api';
import {
  COLLECTION_FULL,
  matchSearchOrCreate,
  recipePickerRows,
  sortRecipes,
  takeOverLabel,
  type Id,
  type Recipe,
} from '@housekeeping/core';
import { List, SearchOrCreate, SelectRow, Sheet, Text } from '@housekeeping/ui';
import { useMemo, useState } from 'react';

import { createUnlessKnown } from '@/features/shell/known-entries';
import { OFFLINE_EDIT_HINT, useOnlineOnly } from '@/features/shell/offline';
import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';

/**
 * The window "Rezepte zu „Grillabend“" (spec 0009, E16, AC-006, AC-007, AC-010): a search over the
 * recipes (no collections, AC-009), ticked with a tap or the space bar; contained ones say "schon
 * enthalten" and cannot be ticked. "„…“ als neues Rezept" creates the recipe at once and ticks it.
 * "n Rezepte übernehmen" puts the ticked ones in at the end, in the order they were ticked, as one
 * write. At most 50 recipes per collection (E15).
 */
export function CollectionRecipesSheet(props: {
  collection: Recipe;
  /** `taken`: "Übernehmen" put recipes in; false for "Abbrechen", ✕ and the like (spec 0171). */
  onClose: (taken: boolean) => void;
}) {
  const { collection } = props;
  const online = useOnlineOnly();
  const recipes = useRecipes();
  const collectionRecipes = useCollectionRecipes();
  const articlesById = useArticlesById();
  const [query, setQuery] = useState('');
  // Insertion order is the order they go in.
  const [selected, setSelected] = useState<ReadonlySet<Id>>(() => new Set());
  const [error, setError] = useState<string | undefined>();

  const byTitle = useMemo(() => sortRecipes([...recipes], 'title'), [recipes]);
  const picker = recipePickerRows(
    collection,
    byTitle,
    collectionRecipes,
    query,
    articlesById,
    selected,
  );
  const plainItems = useMemo(
    () =>
      recipes
        .filter((recipe) => recipe.kind === 'recipe')
        .map((recipe) => ({ id: recipe.id, name: recipe.title })),
    [recipes],
  );
  const canCreate = matchSearchOrCreate(query, plainItems).canCreate;
  // A ticked recipe another device put in meanwhile shows "schon enthalten" and is not counted.
  const contained = new Set(
    collectionRecipes
      .filter((row) => row.collectionId === collection.id)
      .map((row) => row.recipeId),
  );
  const chosen = [...selected].filter((id) => !contained.has(id));
  const count = chosen.length;

  const toggle = (id: Id) => {
    setError(undefined);
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const failure = (cause: unknown) =>
    cause instanceof OfflineError ? OFFLINE_EDIT_HINT : errorMessage(cause, FAILED_MESSAGE);

  // AC-007: the recipe exists before anything is taken over, and is ticked in the window.
  const create = () => {
    try {
      const id = createRecipe({ title: query, kind: 'recipe' });
      setSelected((current) => new Set(current).add(id));
      setError(undefined);
    } catch (cause) {
      setError(failure(cause));
    }
  };
  // Spec 0076, REQ-008: the existing one is ticked instead.
  const createAndTick = () =>
    createUnlessKnown({
      kind: 'recipe',
      name: query,
      onCreate: create,
      onOpen: (id) => setSelected((current) => new Set(current).add(id)),
      openLabel: 'Auswählen',
    });

  const takeOver = () => {
    try {
      addRecipesToCollection(collection.id, chosen);
      props.onClose(true);
    } catch (cause) {
      setError(failure(cause));
    }
  };

  return (
    <Sheet
      visible
      size="l"
      title={`Rezepte zu „${collection.title}“`}
      onClose={() => props.onClose(false)}
      testID="collection-recipes-sheet"
      header={
        <SearchOrCreate
          query={query}
          onQueryChange={setQuery}
          label="Rezept suchen"
          placeholder="Rezept suchen"
          clearLabel="Suche leeren"
          hits={[]}
          onSelect={() => undefined}
          createOptions={
            canCreate ? [{ key: 'recipe', label: `„${query.trim()}“ als neues Rezept` }] : []
          }
          onCreate={createAndTick}
          createDisabledHint={online.hint ?? (picker.limitReached ? COLLECTION_FULL : undefined)}
          autoFocus
          testID="collection-recipes-search"
        />
      }
      actions={{
        primary: {
          label: takeOverLabel(count),
          icon: 'check',
          onPress: takeOver,
          disabled: online.disabled || count === 0,
          hint: online.hint,
          testID: 'collection-recipes-save',
        },
      }}
      footer={
        error ? (
          <Text variant="small" color="warn" testID="collection-recipes-error">
            {error}
          </Text>
        ) : picker.limitReached ? (
          <Text variant="small" color="muted" testID="collection-recipes-full">
            {COLLECTION_FULL}
          </Text>
        ) : undefined
      }
    >
      {picker.rows.length > 0 ? (
        <List testID="collection-recipes-list">
          {picker.rows.map((row) => (
            <SelectRow
              key={row.recipe.id}
              title={row.recipe.title}
              selected={selected.has(row.recipe.id)}
              onToggle={() => toggle(row.recipe.id)}
              disabled={!row.selectable}
              hint={row.note}
              testID={`collection-recipes-row-${row.recipe.id}`}
            />
          ))}
        </List>
      ) : query.trim() ? null : (
        <Text color="muted" testID="collection-recipes-none">
          Noch keine Rezepte.
        </Text>
      )}
    </Sheet>
  );
}
