import {
  clearSelection,
  useActivitiesById,
  useHousehold,
  useRecipesById,
  useRestaurantsById,
  useSelectionItems,
  useToday,
} from '@housekeeping/api';
import { addDays, selectionPlannedLabel, type SelectionItem } from '@housekeeping/core';
import {
  Button,
  EmptyState,
  IconButton,
  KIND_ICONS,
  List,
  ListRow,
  Sheet,
  Text,
  toast,
} from '@housekeeping/ui';
import { useState } from 'react';
import { View } from 'react-native';

import { useOpenActivity } from '@/features/activities/navigation';
import { PlanPlaceSheet } from '@/features/meal-plan/plan-place-sheet';
import { PlanRecipeSheet } from '@/features/meal-plan/plan-recipe-sheet';
import { usePlanEntriesWithSeries } from '@/features/meal-plan/series-entries';
import { RecipeCover } from '@/features/recipes/recipe-cover';
import { useOpenRecipe } from '@/features/recipes/navigation';
import { useOpenRestaurant } from '@/features/restaurants/navigation';
import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';
import { undoAction, useOnlineOnly } from '@/features/shell/offline';
import { OwnPhoto } from '@/features/shell/own-photo';
import { SelectionToggle } from '@/features/shell/selection-toggle';
import { afterWindowClosed } from '@/lib/url-state';

const KIND_LABEL: Record<SelectionItem['kind'], string> = {
  recipe: 'Rezept',
  restaurant: 'Restaurant',
  activity: 'Aktivität',
};

/**
 * The "Auswahl" of "Erleben" (spec 0070, REQ-002, AC-036) as a window over whatever list is open,
 * so closing it returns there: everything the household picked, mixed, newest last; a tap opens
 * it, the symbol takes it out; "Auswahl leeren" with "Rückgängig". "Einplanen" in each row plans
 * it right away and comes back here; the pick stays and shows its next day (AC-031, Decision 2).
 */
export function SelectionSheet(props: { onClose: () => void }) {
  const online = useOnlineOnly();
  const items = useSelectionItems();
  const recipesById = useRecipesById();
  const restaurantsById = useRestaurantsById();
  const activitiesById = useActivitiesById();
  const openRecipe = useOpenRecipe();
  const openRestaurant = useOpenRestaurant();
  const openActivity = useOpenActivity();
  const household = useHousehold();
  const today = useToday();
  const planEntries = usePlanEntriesWithSeries(today, addDays(today, 62));
  const [planning, setPlanning] = useState<SelectionItem | undefined>();
  const canPlan = household.mealSlots.length > 0;

  // A pick whose item is not on the device (deleted meanwhile) is left out (Risiken).
  const rows = items.flatMap((item) => {
    if (item.kind === 'recipe') {
      const recipe = recipesById[item.itemId];
      return recipe
        ? [
            {
              item,
              title: recipe.title,
              plan: <PlanRecipeSheet recipe={recipe} onClose={() => setPlanning(undefined)} />,
              leading: <RecipeCover recipe={recipe} size="thumb" width={48} height={48} />,
              open: () => {
                props.onClose();
                afterWindowClosed(() => openRecipe(recipe.id));
              },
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
        plan: (
          <PlanPlaceSheet kind={item.kind} place={place} onClose={() => setPlanning(undefined)} />
        ),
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
        open: () => {
          props.onClose();
          afterWindowClosed(() =>
            item.kind === 'restaurant' ? openRestaurant(place.id) : openActivity(place.id),
          );
        },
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

  const planned = rows.find((row) => row.item.id === planning?.id);
  if (planned) return planned.plan;
  return (
    <Sheet visible onClose={props.onClose} title="Auswahl" size="m" testID="selection-sheet">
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
                subtitle={[
                  KIND_LABEL[row.item.kind],
                  selectionPlannedLabel(planEntries, row.item, today),
                ]
                  .filter(Boolean)
                  .join(' · ')}
                leading={row.leading}
                onPress={row.open}
                controls={
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <IconButton
                      icon="calendar-plus"
                      label={`${row.title} einplanen`}
                      disabled={online.disabled || !canPlan}
                      hint={online.hint}
                      onPress={() => setPlanning(row.item)}
                      testID={`selection-${row.item.itemId}-plan`}
                    />
                    <SelectionToggle
                      kind={row.item.kind}
                      itemId={row.item.itemId}
                      testID={`selection-${row.item.itemId}-toggle`}
                    />
                  </View>
                }
                testID={`selection-${row.item.itemId}`}
              />
            ))}
          </List>
        </View>
      )}
    </Sheet>
  );
}
