import { useActivities, useRecipes, useRestaurants } from '@housekeeping/api';
import { matchSearchOrCreate, type ActivitySeries, type Id } from '@housekeeping/core';
import { Button, focusAfterChange, Row, SearchOrCreate, Stack, Text } from '@housekeeping/ui';
import { useRef, useState, type ComponentRef } from 'react';
import type { TextInput } from 'react-native';

const MAX_HITS = 8;

/** What a series is about: the field's name in "Serie bearbeiten". */
function kindWord(series: ActivitySeries, collection: boolean): string {
  if (series.restaurantId) return 'Restaurant';
  if (series.activityId) return 'Aktivität';
  return collection ? 'Sammlung' : 'Rezept';
}

export const targetIdOf = (series: ActivitySeries): Id | undefined =>
  series.restaurantId ?? series.activityId ?? series.recipeId;

/**
 * The restaurant, activity or recipe of a series with "Ändern", which shows the search in its place
 * (spec 0239, REQ-003). Only others of the same kind; new ones are made on their own page.
 */
export function SeriesTargetField(props: {
  series: ActivitySeries;
  value: Id | undefined;
  onChange: (id: Id) => void;
  disabled: boolean;
  hint: string | undefined;
}) {
  const { series } = props;
  const restaurants = useRestaurants();
  const activities = useActivities();
  const recipes = useRecipes();
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const recipeKind = recipes.find((recipe) => recipe.id === series.recipeId)?.kind;
  const items: { id: Id; name: string }[] = series.restaurantId
    ? restaurants
    : series.activityId
      ? activities
      : recipes
          .filter((recipe) => recipe.kind === recipeKind)
          .map((recipe) => ({ id: recipe.id, name: recipe.title }));
  const word = kindWord(series, recipeKind === 'collection');
  const hits = matchSearchOrCreate(query, items, { limit: MAX_HITS }).matches;
  return (
    <Stack gap={6}>
      <Text variant="smallStrong">{word}</Text>
      <Row gap={10}>
        <Text style={{ flex: 1 }} testID="series-edit-target">
          {items.find((item) => item.id === props.value)?.name ?? '–'}
        </Text>
        <Button
          label={searching ? 'Abbrechen' : 'Ändern'}
          variant="link"
          size="sm"
          disabled={props.disabled}
          hint={props.hint}
          onPress={() => {
            setQuery('');
            if (searching) setSearching(false);
            else
              focusAfterChange(
                () => setSearching(true),
                () => input.current,
              );
          }}
          accessibilityLabel={searching ? `${word} nicht ändern` : `${word} ändern`}
          testID="series-edit-target-change"
        />
      </Row>
      {searching ? (
        <SearchOrCreate
          query={query}
          onQueryChange={setQuery}
          label={`${word} suchen`}
          placeholder={`${word} suchen`}
          clearLabel="Suche leeren"
          hits={hits.map(({ item }) => ({ key: item.id, title: item.name }))}
          onSelect={(id) => {
            props.onChange(id);
            setSearching(false);
            setQuery('');
          }}
          createOptions={[]}
          onCreate={() => undefined}
          enterSelects
          inputRef={input}
          testID="series-edit-target-search"
        />
      ) : null}
      {searching && query.trim() !== '' && hits.length === 0 ? (
        <Text variant="small" color="muted" testID="series-edit-target-none">
          Nichts gefunden. Neues legst du zuerst im eigenen Bereich an.
        </Text>
      ) : null}
    </Stack>
  );
}
