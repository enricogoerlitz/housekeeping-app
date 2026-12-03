import {
  useActivitiesById,
  useRecipesById,
  useRestaurantsById,
  useSelectionItems,
} from '@housekeeping/api';
import type { AddEntryChoice, AddEntryTab, SelectionItem } from '@housekeeping/core';
import { GroupLabel, Icon, KIND_ICONS, List, ListRow } from '@housekeeping/ui';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { RecipeCover } from '@/features/recipes/recipe-cover';
import { OwnPhoto } from '@/features/shell/own-photo';

const KIND_LABEL: Record<SelectionItem['kind'], string> = {
  recipe: 'Rezept',
  restaurant: 'Restaurant',
  activity: 'Aktivität',
};

interface SelectionRow {
  id: string;
  title: string;
  label: string;
  choice: AddEntryChoice;
  leading: ReactNode;
}

/** Which picks a tab of the add window offers; "Reste" has none. */
const TAB_OF: Record<SelectionItem['kind'], AddEntryTab> = {
  recipe: 'recipes',
  restaurant: 'restaurants',
  activity: 'activities',
};

/**
 * "Aus der Auswahl" (spec 0076, REQ-012): what the household picked in "Erleben", above the
 * suggestions; a tap plans it at once. Nothing while the selection is empty.
 */
export function AddEntrySelection(props: {
  tab: AddEntryTab;
  disabled: boolean;
  onPlan: (choice: AddEntryChoice) => void;
}) {
  const items = useSelectionItems();
  const recipesById = useRecipesById();
  const restaurantsById = useRestaurantsById();
  const activitiesById = useActivitiesById();

  const rows = items.flatMap((item): SelectionRow[] => {
    if (item.kind === 'recipe') {
      const recipe = recipesById[item.itemId];
      if (!recipe) return [];
      const collection = recipe.kind === 'collection';
      const tab = collection ? 'collections' : TAB_OF.recipe;
      if (props.tab !== 'all' && props.tab !== tab) return [];
      const choice: AddEntryChoice = { kind: 'recipe', recipe };
      return [
        {
          id: item.itemId,
          title: recipe.title,
          label: collection ? 'Sammlung' : KIND_LABEL.recipe,
          choice,
          leading: <RecipeCover recipe={recipe} size="thumb" width={48} height={48} />,
        },
      ];
    }
    if (props.tab !== 'all' && props.tab !== TAB_OF[item.kind]) return [];
    const restaurant = item.kind === 'restaurant' ? restaurantsById[item.itemId] : undefined;
    const activity = item.kind === 'activity' ? activitiesById[item.itemId] : undefined;
    const place = restaurant ?? activity;
    const choice: AddEntryChoice | undefined = restaurant
      ? { kind: 'restaurant', restaurant }
      : activity
        ? { kind: 'activity', activity }
        : undefined;
    if (!place || !choice) return [];
    return [
      {
        id: item.itemId,
        title: place.name,
        label: KIND_LABEL[item.kind],
        choice,
        leading: (
          <View style={{ width: 48 }}>
            <OwnPhoto
              photoPath={place.photoPath}
              name={place.name}
              placeholderIcon={KIND_ICONS[item.kind]}
              aspectRatio={1}
              size="thumb"
              testID={`add-entry-selection-photo-${item.itemId}`}
            />
          </View>
        ),
      },
    ];
  });
  if (rows.length === 0) return null;
  return (
    <View testID="add-entry-selection" style={{ marginBottom: 12 }}>
      <GroupLabel>Aus der Auswahl</GroupLabel>
      <List>
        {rows.map((row) => (
          <ListRow
            key={row.id}
            title={row.title}
            subtitle={row.label}
            leading={row.leading}
            trailing={<Icon name="calendar-plus" color="accent" />}
            accessibilityLabel={`${row.title} einplanen`}
            disabled={props.disabled}
            onPress={() => props.onPlan(row.choice)}
            testID={`add-entry-selection-${row.id}`}
          />
        ))}
      </List>
    </View>
  );
}
