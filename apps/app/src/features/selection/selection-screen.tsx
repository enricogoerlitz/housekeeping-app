import {
  clearSelection,
  useActivitiesById,
  useRecipesById,
  useRestaurantsById,
  useSelectionItems,
} from '@housekeeping/api';
import type { SelectionItem } from '@housekeeping/core';
import {
  Button,
  EmptyState,
  KIND_ICONS,
  List,
  ListRow,
  Screen,
  ScreenHeader,
  Text,
  toast,
  type TabSwipe,
} from '@housekeeping/ui';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useOpenActivity } from '@/features/activities/navigation';
import { RecipeCover } from '@/features/recipes/recipe-cover';
import { useOpenRecipe } from '@/features/recipes/navigation';
import { useOpenRestaurant } from '@/features/restaurants/navigation';
import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';
import { undoAction, useOnlineOnly } from '@/features/shell/offline';
import { OwnPhoto } from '@/features/shell/own-photo';
import { StartPageActions } from '@/features/shell/profile-button';
import { SelectionToggle } from '@/features/shell/selection-toggle';

const KIND_LABEL: Record<SelectionItem['kind'], string> = {
  recipe: 'Rezept',
  restaurant: 'Restaurant',
  activity: 'Aktivität',
};

/**
 * The view "Auswahl" of "Erleben" (spec 0070, REQ-002): everything the household picked, mixed,
 * newest last; a tap opens it, the symbol takes it out; "Auswahl leeren" with "Rückgängig".
 */
export function SelectionScreen(props: { switcher: ReactNode; swipe: TabSwipe }) {
  const online = useOnlineOnly();
  const items = useSelectionItems();
  const recipesById = useRecipesById();
  const restaurantsById = useRestaurantsById();
  const activitiesById = useActivitiesById();
  const openRecipe = useOpenRecipe();
  const openRestaurant = useOpenRestaurant();
  const openActivity = useOpenActivity();

  // A pick whose item is not on the device (deleted meanwhile) is left out (Risiken).
  const rows = items.flatMap((item) => {
    if (item.kind === 'recipe') {
      const recipe = recipesById[item.itemId];
      return recipe
        ? [
            {
              item,
              title: recipe.title,
              leading: <RecipeCover recipe={recipe} size="thumb" width={48} height={48} />,
              open: () => openRecipe(recipe.id),
            },
          ]
        : [];
    }
    const place =
      item.kind === 'restaurant' ? restaurantsById[item.itemId] : activitiesById[item.itemId];
    if (!place) return [];
    return [
      {
        item,
        title: place.name,
        leading: (
          <View style={{ width: 48 }}>
            <OwnPhoto
              photoPath={place.photoPath}
              name={place.name}
              placeholderIcon={KIND_ICONS[item.kind]}
              aspectRatio={1}
              size="thumb"
              testID={`selection-photo-${item.itemId}`}
            />
          </View>
        ),
        open: () =>
          item.kind === 'restaurant' ? openRestaurant(place.id) : openActivity(place.id),
      },
    ];
  });

  const clearAll = () => {
    void clearSelection().then(
      (undo) =>
        toast.show({
          message: 'Auswahl geleert',
          actionLabel: 'Rückgängig',
          onAction: undoAction(() => void undo()),
        }),
      (caught: unknown) => toast.show({ message: errorMessage(caught, FAILED_MESSAGE) }),
    );
  };

  const header = <ScreenHeader title="Erleben" right={<StartPageActions />} />;
  return (
    <Screen
      testID="selection-screen"
      tone="essen"
      header={header}
      tabs={props.switcher}
      tabSwipe={props.swipe}
    >
      {rows.length === 0 ? (
        <EmptyState
          icon="circle-plus"
          title="Noch nichts in der Auswahl"
          text="Tipp bei einem Rezept, Restaurant oder einer Aktivität auf ⊕, um es für die Planung zu sammeln."
          testID="selection-empty"
        />
      ) : (
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Text variant="small" color="muted" style={{ flex: 1 }} testID="selection-count">
              {rows.length === 1 ? '1 Eintrag' : `${rows.length} Einträge`}
            </Text>
            <Button
              label="Auswahl leeren"
              icon="trash"
              variant="link"
              quiet
              disabled={online.disabled}
              hint={online.hint}
              onPress={clearAll}
              testID="selection-clear"
            />
          </View>
          <List>
            {rows.map((row) => (
              <ListRow
                key={row.item.id}
                title={row.title}
                subtitle={KIND_LABEL[row.item.kind]}
                leading={row.leading}
                onPress={row.open}
                controls={
                  <SelectionToggle
                    kind={row.item.kind}
                    itemId={row.item.itemId}
                    testID={`selection-${row.item.itemId}-toggle`}
                  />
                }
                testID={`selection-${row.item.itemId}`}
              />
            ))}
          </List>
        </View>
      )}
    </Screen>
  );
}
