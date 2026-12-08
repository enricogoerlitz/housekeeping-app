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
  RowTransition,
  Sheet,
  Text,
  toast,
  useCheckWindow,
} from '@housekeeping/ui';
import { useEffect, useState } from 'react';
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
import { useListView } from '@/features/shell/list-view';
import { OwnPhoto } from '@/features/shell/own-photo';
import { useSettings } from '@/lib/settings';
import { afterWindowClosed } from '@/lib/url-state';

import { useTakeFromSelection } from './use-take-from-selection';

const KIND_LABEL: Record<SelectionItem['kind'], string> = {
  recipe: 'Rezept',
  restaurant: 'Restaurant',
  activity: 'Aktivität',
};

/**
 * The "Auswahl" of "Erleben" (spec 0070, REQ-002, AC-037) as a window over whatever page is open,
 * so closing it returns there: everything the household picked, mixed, newest last; a tap opens
 * it. ✓ strikes a row through and takes it out 2 s after the last tap, a second tap keeps it, like
 * checking on the list (AC-038); "Einplanen" plans it and takes it out (AC-031); "Auswahl leeren"
 * with "Rückgängig". Once empty the window closes.
 */
export function SelectionSheet(props: {
  onClose: () => void;
  /** Another page stands above (spec 0104, REQ-003): hidden at once, back at once. */
  suspended?: boolean;
}) {
  const online = useOnlineOnly();
  const items = useSelectionItems();
  const remove = useTakeFromSelection();
  const recipesById = useRecipesById();
  const restaurantsById = useRestaurantsById();
  const activitiesById = useActivitiesById();
  const openRecipe = useOpenRecipe();
  const openRestaurant = useOpenRestaurant();
  const openActivity = useOpenActivity();
  const restaurantsQuick = useListView('restaurants').quick;
  const activitiesQuick = useListView('activities').quick;
  // Spec 0104, REQ-003 (Enrico: „will dann genau da weitermachen“): an entry that opens as a page
  // of its own leaves the window open underneath, so "Zurück" finds it as it was. An entry shown in
  // the page itself (the quick view of "Erleben") closes it first.
  const leaveTo = (go: () => void, inPage: boolean) => {
    if (!inPage) return go();
    props.onClose();
    afterWindowClosed(go);
  };
  const household = useHousehold();
  const settings = useSettings();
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
              plan: (
                <PlanRecipeSheet
                  recipe={recipe}
                  onClose={() => setPlanning(undefined)}
                  onPlanned={() => remove([item])}
                />
              ),
              leading: <RecipeCover recipe={recipe} size="thumb" width={48} height={48} />,
              open: () => leaveTo(() => openRecipe(recipe.id), false),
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
          <PlanPlaceSheet
            kind={item.kind}
            place={place}
            onClose={() => setPlanning(undefined)}
            onPlanned={() => remove([item])}
          />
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
        open: () =>
          item.kind === 'restaurant'
            ? leaveTo(() => openRestaurant(place.id), restaurantsQuick)
            : leaveTo(() => openActivity(place.id), activitiesQuick),
      },
    ];
  });

  // "Auswahl leeren" ends the "Auswahlmodus" too; "Rückgängig" brings both back (AC-044).
  const clearAll = () => {
    const modeWasOn = settings.selectionMode;
    void clearSelection().then(
      (undo) => {
        settings.update({ selectionMode: false });
        toast.show({
          message: 'Auswahl geleert',
          actionLabel: 'Rückgängig',
          onAction: undoAction(() => {
            void undo();
            if (modeWasOn) settings.update({ selectionMode: true });
          }),
        });
      },
      (caught: unknown) => toast.show({ message: errorMessage(caught, FAILED_MESSAGE) }),
    );
  };

  const check = useCheckWindow({
    items: rows,
    getId: (row) => row.item.id,
    isChecked: () => false,
    onSettle: (ids) =>
      remove(rows.filter((row) => ids.includes(row.item.id)).map((row) => row.item)),
    announce: (row, checked) => `${row.title} ${checked ? 'aus der Auswahl' : 'bleibt'}`,
  });

  // AC-038: an emptied selection closes its window.
  const empty = rows.length === 0;
  const { onClose } = props;
  useEffect(() => {
    if (empty) onClose();
  }, [empty, onClose]);

  const planned = rows.find((row) => row.item.id === planning?.id);
  if (planned) return planned.plan;
  return (
    <Sheet
      visible
      suspended={props.suspended}
      onClose={props.onClose}
      title="Auswahl"
      size="m"
      testID="selection-sheet"
    >
      {empty ? (
        <EmptyState
          icon="clipboard-list"
          title="Nichts mehr in der Auswahl"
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
            {check.rows.map((row) => (
              <RowTransition key={row.item.id}>
                <ListRow
                  title={row.title}
                  strike={check.isChecked(row)}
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
                      <IconButton
                        icon={check.isChecked(row) ? 'undo' : 'circle-check'}
                        label={
                          check.isChecked(row)
                            ? `${row.title} behalten`
                            : `${row.title} aus der Auswahl nehmen`
                        }
                        color="accent"
                        disabled={online.disabled}
                        hint={online.hint}
                        onPress={() => check.toggle(row)}
                        testID={`selection-${row.item.itemId}-toggle`}
                      />
                    </View>
                  }
                  testID={`selection-${row.item.itemId}`}
                />
              </RowTransition>
            ))}
          </List>
        </View>
      )}
    </Sheet>
  );
}
